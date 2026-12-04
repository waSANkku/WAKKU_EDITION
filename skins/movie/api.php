<?php
declare(strict_types=1);

if (!defined('NH_SKIN_API')) { http_response_code(404); exit; }

function movie_ensure_table(PDO $pdo): void
{
    $sqlite = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
    try {
        $pdo->query('SELECT id FROM movie_entries WHERE 1 = 0');
        $exists = true;
    } catch (PDOException $e) {
        $missing = $sqlite ? strpos($e->getMessage(), 'no such table: movie_entries') !== false
            : (string) $e->getCode() === '42S02';
        if (!$missing) { throw $e; }
        $exists = false;
    }
    if ($exists) {
        movie_ensure_viewing_columns($pdo, $sqlite);
        return;
    }
    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
    $ref = $sqlite ? 'INTEGER' : 'INT UNSIGNED';
    $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $pdo->exec("CREATE TABLE IF NOT EXISTS movie_entries (
        id $pk, board_id $ref NOT NULL, tmdb_id INT NULL, title VARCHAR(250) NOT NULL,
        release_year VARCHAR(4) NOT NULL, director VARCHAR(250) NOT NULL, poster VARCHAR(100) NOT NULL,
        status VARCHAR(8) NOT NULL, watched_on VARCHAR(10) NOT NULL, companions VARCHAR(160) NOT NULL,
        rating INT NOT NULL, review VARCHAR(300) NOT NULL,
        watched_dates TEXT NULL, rating_half INT NULL,
        UNIQUE (board_id, tmdb_id), FOREIGN KEY (board_id) REFERENCES boards(id)
    )$tail");
    movie_ensure_viewing_columns($pdo, $sqlite);
}

function movie_ensure_viewing_columns(PDO $pdo, bool $sqlite): void
{
    $sql = $sqlite ? 'PRAGMA table_info(movie_entries)' : 'SHOW COLUMNS FROM movie_entries';
    $columns = array_column($pdo->query($sql)->fetchAll(), $sqlite ? 'name' : 'Field');
    foreach (['watched_dates' => 'TEXT NULL', 'rating_half' => 'INT NULL', 'backdrop' => 'VARCHAR(100) NULL'] as $column => $type) {
        if (in_array($column, $columns, true)) { continue; }
        try {
            $pdo->exec("ALTER TABLE movie_entries ADD COLUMN $column $type");
        } catch (PDOException $e) {
            $duplicate = $sqlite ? strpos($e->getMessage(), 'duplicate column name: ' . $column) !== false
                : (string) $e->getCode() === '42S21';
            if (!$duplicate) { throw $e; }
        }
    }
}

function movie_board(): array
{
    $board = instance('board');
    if ($board['skin'] !== 'movie') { fail('영화 게시판을 찾을 수 없어요.', 404); }
    movie_ensure_table(db());
    return $board;
}

function movie_tmdb(string $path, array $query): array
{
    $token = api_key('tmdb_token');
    if ($token === '') { fail('관리자 설정의 API 키에 TMDB 읽기 토큰을 등록해 주세요.', 503); }
    if (!preg_match('/^[A-Za-z0-9._~-]+$/D', $token)) { fail('TMDB 읽기 토큰 형식을 확인해 주세요.', 503); }
    if (!function_exists('curl_init')) { fail('영화 검색에는 서버의 PHP cURL 확장이 필요해요.', 503); }
    $url = 'https://api.themoviedb.org/3' . $path . '?' . http_build_query(['language' => 'ko-KR'] + $query);
    $curl = curl_init($url);
    curl_setopt_array($curl, [
        CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $token, 'Accept: application/json'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 4,
        CURLOPT_TIMEOUT => 8,
    ]);
    $raw = curl_exec($curl);
    $status = curl_getinfo($curl, CURLINFO_HTTP_CODE);
    curl_close($curl);
    if ($status === 401 || $status === 403) { fail('관리자 설정의 TMDB 읽기 토큰을 확인해 주세요.', 503); }
    if ($status === 404) { fail('TMDB에서 영화를 찾을 수 없어요.', 404); }
    $data = is_string($raw) ? json_decode($raw, true) : null;
    if ($status !== 200 || !is_array($data)) { fail('TMDB에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.', 502); }
    return $data;
}

// TMDB 이미지 경로(/abc123.jpg)만 받아요. 화면에서는 image.tmdb.org 주소 뒤에 붙여서 써요.
function movie_image_path($path): string
{
    return is_string($path) && preg_match('~^/[A-Za-z0-9]+\.(?:jpg|png|webp)$~D', $path) ? $path : '';
}

function movie_metadata(array $item): array
{
    $directors = [];
    foreach ($item['credits']['crew'] ?? [] as $person) {
        if (($person['job'] ?? '') === 'Director' && !empty($person['name'])) { $directors[] = $person['name']; }
    }
    return [
        'tmdb_id' => (int) $item['id'],
        'title' => mb_substr(($item['title'] ?? '') ?: ($item['original_title'] ?? ''), 0, 250),
        'release_year' => substr($item['release_date'] ?? '', 0, 4),
        'director' => mb_substr(implode(', ', array_unique($directors)), 0, 250),
        'poster' => movie_image_path($item['poster_path'] ?? ''),
        'backdrop' => movie_image_path($item['backdrop_path'] ?? ''),
    ];
}

// 등록 화면에서 고를 스틸컷 목록 (TMDB /movie/{id}/images 의 backdrops)
function route_movie_stills(): void
{
    admin_read();
    movie_board();
    $tmdbId = (int) ($_GET['tmdb_id'] ?? 0);
    if ($tmdbId < 1) { fail('영화를 다시 선택해 주세요.'); }
    $data = movie_tmdb('/movie/' . $tmdbId . '/images', ['include_image_language' => 'null,ko,en']);
    $paths = array_filter(array_map(static fn($image) => movie_image_path($image['file_path'] ?? ''), $data['backdrops'] ?? []));
    ok(array_slice(array_values(array_unique($paths)), 0, 30));
}

function route_movie_search(): void
{
    admin_read();
    movie_board();
    $query = trim((string) ($_GET['q'] ?? ''));
    if ($query === '' || mb_strlen($query) > 100) { fail('영화 제목을 1~100자로 입력해 주세요.'); }
    $data = movie_tmdb('/search/movie', ['query' => $query, 'include_adult' => 'false']);
    ok(array_map('movie_metadata', array_slice($data['results'] ?? [], 0, 20)));
}

function route_movies(): void
{
    $board = movie_board();
    $status = $_GET['status'] ?? 'watched';
    if (!in_array($status, ['watched', 'want'], true)) { fail('관람 상태를 확인해 주세요.'); }
    $page = max(1, min(1000000, (int) ($_GET['page'] ?? 1)));
    $offset = ($page - 1) * 24;
    $st = db()->prepare("SELECT id, tmdb_id, title, release_year, director, poster, backdrop, status, watched_on, watched_dates, companions, rating, review, rating_half
        FROM movie_entries WHERE board_id = ? AND status = ? ORDER BY watched_on DESC, id DESC LIMIT 25 OFFSET $offset");
    $st->execute([$board['id'], $status]);
    $rows = $st->fetchAll();
    $entries = array_map(static function (array $row): array {
        $row['views'] = count(movie_row_dates($row));   // 회차: 관람일 개수
        unset($row['watched_dates']);
        return movie_public_rating($row);
    }, array_slice($rows, 0, 24));
    ok(['entries' => $entries, 'more' => count($rows) > 24]);
}

// 예전 기록은 watched_dates가 비어 있고 watched_on 하나만 있어요.
function movie_row_dates(array $row): array
{
    if ($row['watched_dates'] === null) { return $row['watched_on'] === '' ? [] : [$row['watched_on']]; }
    $dates = json_decode((string) $row['watched_dates'], true);
    return is_array($dates) ? $dates : [];
}

function movie_entry(int $boardId, int $id): array
{
    $st = db()->prepare('SELECT * FROM movie_entries WHERE board_id = ? AND id = ?');
    $st->execute([$boardId, $id]);
    $row = $st->fetch();
    if (!$row) { fail('영화 기록을 찾을 수 없어요.', 404); }
    return $row;
}

function route_movie_entry(): void
{
    admin_read();
    $board = movie_board();
    $row = movie_entry((int) $board['id'], (int) ($_GET['id'] ?? 0));
    $row['watched_dates'] = movie_row_dates($row);
    ok(movie_public_rating($row));
}

function movie_public_rating(array $row): array
{
    $row['rating'] = $row['rating_half'] === null ? (int) $row['rating'] : (int) $row['rating_half'] / 2;
    unset($row['rating_half']);
    return $row;
}

function movie_watched_dates(array $input): array
{
    $dates = $input['watched_dates'] ?? [$input['watched_on'] ?? ''];
    if (!is_array($dates) || count($dates) > 200) { fail('관람일은 최대 200개까지 기록할 수 있어요.'); }
    $valid = [];
    foreach ($dates as $date) {
        if ($date === '') { continue; }
        if (!is_string($date) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $date, $m) ||
            !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) { fail('관람일을 확인해 주세요.'); }
        $valid[$date] = true;
    }
    $dates = array_keys($valid);
    sort($dates, SORT_STRING);
    return $dates;
}

function movie_text(array $input, string $key, int $max): string
{
    $value = $input[$key] ?? '';
    if (!is_string($value) || mb_strlen($value) > $max) { fail('입력한 값의 길이와 형식을 확인해 주세요.'); }
    return trim($value);
}

function movie_manual_metadata(array $input): array
{
    $title = movie_text($input, 'title', 250);
    $year = movie_text($input, 'release_year', 4);
    if ($title === '') { fail('영화 제목을 입력해 주세요.'); }
    if ($year !== '' && !preg_match('/^[1-9][0-9]{3}$/D', $year)) { fail('개봉연도를 네 자리 숫자로 입력해 주세요.'); }
    return [$title, $year, movie_text($input, 'director', 250)];
}

function route_movie_save(): void
{
    require_admin();
    $board = movie_board();
    $in = json_body(8192);
    $id = (int) ($in['id'] ?? 0);
    $status = $in['status'] ?? '';
    if (!in_array($status, ['want', 'watched'], true)) { fail('관람 상태를 선택해 주세요.'); }
    $dates = $status === 'watched' ? movie_watched_dates($in) : [];
    $date = $dates ? $dates[count($dates) - 1] : '';
    $rating = $status === 'watched' ? ($in['rating'] ?? 0) : 0;
    if ((!is_int($rating) && !is_float($rating)) || $rating < 0 || $rating > 5 || floor($rating * 2) !== (float) ($rating * 2)) {
        fail('별점은 0.5점 단위로 5점까지 입력해 주세요.');
    }
    $companions = $status === 'watched' ? movie_text($in, 'companions', 160) : '';
    $review = $status === 'watched' ? movie_text($in, 'review', 300) : '';
    // 고른 스틸컷. 키가 없으면(예전 화면) null로 두고 기존 값을 그대로 써요.
    $backdrop = null;
    if (array_key_exists('backdrop', $in)) {
        $backdrop = movie_image_path($in['backdrop']);
        if ($in['backdrop'] !== '' && $backdrop === '') { fail('스틸컷을 다시 선택해 주세요.'); }
    }
    $pdo = db();
    $notes = [$status, $date, $companions, (int) $rating, $review, json_encode($dates), (int) ($rating * 2)];
    if ($id) {
        $existing = movie_entry((int) $board['id'], $id);
        if ($existing['tmdb_id'] === null) {
            $pdo->prepare('UPDATE movie_entries SET title=?, release_year=?, director=?, status=?, watched_on=?, companions=?, rating=?, review=?, watched_dates=?, rating_half=? WHERE board_id=? AND id=?')
                ->execute(array_merge(movie_manual_metadata($in), $notes, [$board['id'], $id]));
            ok(['id' => $id]);
        }
        $pdo->prepare('UPDATE movie_entries SET status=?, watched_on=?, companions=?, rating=?, review=?, watched_dates=?, rating_half=?, backdrop=COALESCE(?, backdrop) WHERE board_id=? AND id=?')
            ->execute(array_merge($notes, [$backdrop, $board['id'], $id]));
        ok(['id' => $id]);
    }

    $tmdbId = $in['tmdb_id'] ?? 0;
    if (!is_int($tmdbId) || $tmdbId < 0 || $tmdbId > 2147483647) { fail('영화를 다시 선택해 주세요.'); }
    if ($tmdbId) {
        $data = movie_tmdb('/movie/' . $tmdbId, ['append_to_response' => 'credits']);
        if (($data['id'] ?? null) !== $tmdbId || !empty($data['adult'])) { fail('영화 정보를 확인할 수 없어요.'); }
        $movie = movie_metadata($data);
        if ($backdrop !== null) { $movie['backdrop'] = $backdrop; }
    } else {
        [$title, $year, $director] = movie_manual_metadata($in);
        $movie = ['tmdb_id' => null, 'title' => $title, 'release_year' => $year, 'director' => $director, 'poster' => '', 'backdrop' => ''];
    }
    if ($movie['title'] === '') { fail('영화 제목을 입력해 주세요.'); }
    try {
        $pdo->prepare('INSERT INTO movie_entries (board_id,tmdb_id,title,release_year,director,poster,backdrop,status,watched_on,companions,rating,review,watched_dates,rating_half)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')->execute(array_merge([$board['id']], array_values($movie), $notes));
    } catch (PDOException $e) {
        if ($tmdbId && (string) $e->getCode() === '23000') { fail('이미 등록한 영화예요. 기존 티켓에서 관람 상태를 바꿔 주세요.', 409); }
        throw $e;
    }
    ok(['id' => (int) $pdo->lastInsertId()]);
}

function route_movie_delete(): void
{
    require_admin();
    $board = movie_board();
    $st = db()->prepare('DELETE FROM movie_entries WHERE board_id = ? AND id = ?');
    $st->execute([$board['id'], (int) (json_body(1024)['id'] ?? 0)]);
    if (!$st->rowCount()) { fail('영화 기록을 찾을 수 없어요.', 404); }
    ok();
}

return [
    'list' => [false, 'route_movies'],
    'search' => [false, 'route_movie_search'],
    'stills' => [false, 'route_movie_stills'],
    'entry' => [false, 'route_movie_entry'],
    'save' => [true, 'route_movie_save'],
    'delete' => [true, 'route_movie_delete'],
];
