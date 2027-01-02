<?php
// 앨범 게시판: 이미지는 내 Google Drive의 카테고리별 폴더에 저장하고, DB에는 파일 ID와 메타데이터만 둬요. PHP 7.4 호환.
//  · 인증은 OAuth refresh token(관리자 → 사이트 설정 → API 키). 키는 secrets.php가 암호화해 보관하고 브라우저로 보내지 않아요.
//  · 업로드는 관리자만. 올린 파일은 "링크가 있는 누구나 보기"로 공개해 <img>에서 바로 쓸 수 있게 해요.
//  · 글을 지워도 Drive의 원본은 남겨요(백업 용도). 대신 공개 링크만 거둬요.
declare(strict_types=1);

const ALBUM_PER_PAGE = 24;
const ALBUM_PDF = 'application/pdf';
const ALBUM_TYPES = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/gif' => 'gif', 'image/webp' => 'webp', ALBUM_PDF => 'pdf'];
const ALBUM_MAX_FILES = 30;      // 한 글(묶음)에 올릴 수 있는 파일 수

function album_kind(string $mime): string
{
    return $mime === ALBUM_PDF ? 'pdf' : 'image';      // mime이 비어 있는 예전 글은 이미지
}

// 실제 Google 주소. config.php에 'gdrive_test_base'를 넣으면 테스트용 가짜 서버로 바꿔요(운영에서는 쓰지 않아요).
function gdrive_url(string $kind): string
{
    $base = (string) cfg('gdrive_test_base', '');
    if ($base !== '') { return rtrim($base, '/') . ['token' => '/token', 'api' => '/drive/v3', 'upload' => '/upload/drive/v3'][$kind]; }
    return ['token' => 'https://oauth2.googleapis.com/token', 'api' => 'https://www.googleapis.com/drive/v3', 'upload' => 'https://www.googleapis.com/upload/drive/v3'][$kind];
}

// ------------------------------------------------------------------ Google Drive 클라이언트 (cURL, SDK 없이)
function gdrive_call(string $method, string $url, ?string $body = null, array $headers = [], int $timeout = 60): array
{
    if (!function_exists('curl_init')) { fail('서버에 cURL이 없어 Google Drive를 쓸 수 없어요.', 501); }
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout,
        CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_HTTPHEADER => $headers]);
    if ($body !== null) { curl_setopt($ch, CURLOPT_POSTFIELDS, $body); }
    $raw = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $json = is_string($raw) && $raw !== '' ? json_decode($raw, true) : null;
    return [$code, is_array($json) ? $json : []];
}

// 요청 안에서 한 번만 토큰을 받아요. 키가 없거나 거절당하면 사용자에게 보일 안내와 함께 끝내요.
function gdrive_token(): string
{
    static $token = null;
    if ($token !== null) { return $token; }
    $id = api_key('gdrive_client_id');
    $secret = api_key('gdrive_client_secret');
    $refresh = api_key('gdrive_refresh_token');
    if ($id === '' || $secret === '' || $refresh === '') {
        fail('Google Drive 연결 정보가 아직 없어요. 관리자 → 사이트 설정 → API 키에서 Client ID·Secret·Refresh Token을 등록해 주세요.', 501);
    }
    list($code, $j) = gdrive_call('POST', gdrive_url('token'),
        http_build_query(['client_id' => $id, 'client_secret' => $secret, 'refresh_token' => $refresh, 'grant_type' => 'refresh_token']),
        ['Content-Type: application/x-www-form-urlencoded'], 20);
    if ($code !== 200 || empty($j['access_token']) || !is_string($j['access_token'])) {
        error_log('[album] token HTTP ' . $code . ' ' . (string) ($j['error'] ?? ''));
        fail('Google 인증에 실패했어요. 연결 정보가 맞는지, 테스트 상태 앱의 토큰이 만료되지 않았는지 확인해 주세요.', 502);
    }
    return $token = $j['access_token'];
}

function gdrive_json(string $method, string $path, ?array $body = null, int $timeout = 30): array
{
    $headers = ['Authorization: Bearer ' . gdrive_token(), 'Accept: application/json'];
    if ($body !== null) { $headers[] = 'Content-Type: application/json; charset=UTF-8'; }
    return gdrive_call($method, gdrive_url('api') . $path, $body === null ? null : ($body === [] ? '{}' : json_encode($body, JSON_UNESCAPED_UNICODE)), $headers, $timeout);
}

function gdrive_fail(string $what, int $code): void
{
    error_log("[album] drive $what HTTP $code");
    fail("Google Drive에서 $what 중 오류가 났어요. (HTTP $code)", 502);
}

// 폴더 ID 또는 폴더 주소를 받아 ID만 돌려줘요.
function gdrive_folder_id(string $v): string
{
    $v = trim($v);
    if (preg_match('#/folders/([A-Za-z0-9_-]{10,})#', $v, $m)) { return $m[1]; }
    if (preg_match('/^[A-Za-z0-9_-]{10,}$/D', $v)) { return $v; }
    fail('드라이브 폴더 ID나 폴더 주소(…/folders/…)를 입력해 주세요.');
}

function gdrive_check_folder(string $id): string
{
    list($code, $j) = gdrive_json('GET', '/files/' . rawurlencode($id) . '?supportsAllDrives=true&fields=id,name,mimeType');
    if ($code === 404) { fail('그 폴더를 찾을 수 없어요. 연결한 Google 계정의 폴더인지 확인해 주세요.', 404); }
    if ($code !== 200) { gdrive_fail('폴더를 확인하는', $code); }
    if (($j['mimeType'] ?? '') !== 'application/vnd.google-apps.folder') { fail('폴더가 아니라 파일의 ID예요. 폴더를 열었을 때 주소의 ID를 넣어 주세요.'); }
    return (string) ($j['name'] ?? '');
}

function gdrive_create_folder(string $name, string $parentId = ''): string
{
    $meta = ['name' => $name, 'mimeType' => 'application/vnd.google-apps.folder'];
    if ($parentId !== '') { $meta['parents'] = [$parentId]; }
    list($code, $j) = gdrive_json('POST', '/files?supportsAllDrives=true&fields=id', $meta);
    if ($code !== 200 || empty($j['id'])) { gdrive_fail('폴더를 만드는', $code); }
    return (string) $j['id'];
}

function gdrive_public(string $fileId): bool
{
    list($code) = gdrive_json('POST', '/files/' . rawurlencode($fileId) . '/permissions?supportsAllDrives=true', ['role' => 'reader', 'type' => 'anyone']);
    return $code === 200;
}

// 이미지 바이트를 폴더에 올리고 공개해요. 실패하면 올라간 파일을 지우고 fail()로 끝내요.
function gdrive_upload_image(string $bytes, string $mime, string $name, string $folderId): string
{
    $b = bin2hex(random_bytes(12));
    $meta = json_encode(['name' => $name, 'parents' => [$folderId]], JSON_UNESCAPED_UNICODE);
    $body = "--$b\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n$meta\r\n--$b\r\nContent-Type: $mime\r\n\r\n$bytes\r\n--$b--";
    list($code, $j) = gdrive_call('POST', gdrive_url('upload') . '/files?uploadType=multipart&supportsAllDrives=true&fields=id',
        $body, ['Authorization: Bearer ' . gdrive_token(), 'Content-Type: multipart/related; boundary=' . $b], 180);
    if ($code !== 200 || empty($j['id'])) {
        if ($code === 404) { fail('이 카테고리의 드라이브 폴더를 찾을 수 없어요. 폴더가 지워졌거나 접근 권한이 없어요.', 404); }
        gdrive_fail('이미지를 올리는', $code);
    }
    $fileId = (string) $j['id'];
    if (!gdrive_public($fileId)) {
        gdrive_json('DELETE', '/files/' . rawurlencode($fileId) . '?supportsAllDrives=true');
        fail('올린 이미지를 공개로 바꾸지 못해 취소했어요. Drive 공유 정책(외부 공유 허용)을 확인해 주세요.', 502);
    }
    return $fileId;
}

function gdrive_move(string $fileId, string $fromFolder, string $toFolder): void
{
    list($code) = gdrive_json('PATCH', '/files/' . rawurlencode($fileId) . '?supportsAllDrives=true&addParents=' . rawurlencode($toFolder) . '&removeParents=' . rawurlencode($fromFolder), []);
    if ($code !== 200) { gdrive_fail('파일을 다른 폴더로 옮기는', $code); }
}

// 글을 지울 때 쓰는 최선 시도: 공개 링크만 거두고 파일은 Drive에 남겨요. 실패해도 글 삭제는 진행해요.
function gdrive_unshare(string $fileId): void
{
    if (api_key('gdrive_refresh_token') === '') { return; }
    gdrive_json('DELETE', '/files/' . rawurlencode($fileId) . '/permissions/anyoneWithLink?supportsAllDrives=true');
}

// ------------------------------------------------------------------ 카테고리
function album_title(array $in): string
{
    $t = $in['title'] ?? '';
    if (!is_string($t)) { fail('제목 형식이 올바르지 않아요.'); }
    $t = trim((string) preg_replace('/[\x00-\x1F\x7F]/', '', $t));
    if ($t === '' || mb_strlen($t, 'UTF-8') > 100) { fail('제목은 1~100자로 입력해 주세요.'); }
    return $t;
}

function album_category(PDO $pdo, int $boardId, $id): array
{
    $st = $pdo->prepare('SELECT * FROM album_categories WHERE id = ? AND board_id = ?');
    $st->execute([(int) $id, $boardId]);
    $row = $st->fetch();
    if (!$row) { fail('카테고리를 찾을 수 없어요.', 404); }
    return $row;
}

function album_categories(PDO $pdo, int $boardId, bool $admin): array
{
    $st = $pdo->prepare('SELECT c.id, c.name, c.folder_id, (SELECT COUNT(*) FROM album_photos p WHERE p.category_id = c.id) AS n
        FROM album_categories c WHERE c.board_id = ? ORDER BY c.position, c.id');
    $st->execute([$boardId]);
    $out = [];
    foreach ($st->fetchAll() as $r) {
        $row = ['id' => (int) $r['id'], 'name' => $r['name'], 'count' => (int) $r['n']];
        if ($admin) { $row['folder_id'] = $r['folder_id']; }
        $out[] = $row;
    }
    return $out;
}

function route_album_cats(): void
{
    $board = instance('album');
    admin_read();
    ok(album_categories(db(), (int) $board['id'], true));
}

// {id?, name, folder?}  ·  folder를 비우면 새 카테고리는 내 Drive 최상위에 같은 이름의 폴더를 만들어요.
function route_album_cat_save(): void
{
    $board = instance('album');
    require_admin();
    $in = json_body();
    $pdo = db();
    $bid = (int) $board['id'];
    $id = (int) ($in['id'] ?? 0);
    $name = $in['name'] ?? '';
    if (!is_string($name)) { fail('이름 형식이 올바르지 않아요.'); }
    $name = trim((string) preg_replace('/\s+/u', ' ', $name));
    if ($name === '' || mb_strlen($name, 'UTF-8') > 40 || preg_match('/[\x00-\x1F\x7F<>]/', $name)) { fail('카테고리 이름은 1~40자로 입력해 주세요.'); }
    $dup = $pdo->prepare('SELECT id FROM album_categories WHERE board_id = ? AND name = ? AND id <> ?');
    $dup->execute([$bid, $name, $id]);
    if ($dup->fetch()) { fail('이미 있는 카테고리 이름이에요.', 409); }
    $folder = $in['folder'] ?? '';
    if (!is_string($folder)) { fail('폴더 형식이 올바르지 않아요.'); }
    $folder = trim($folder);

    if ($id > 0) {
        $old = album_category($pdo, $bid, $id);
        $folderId = (string) $old['folder_id'];
        if ($folder !== '') {
            $folderId = gdrive_folder_id($folder);
            if ($folderId !== $old['folder_id']) {
                $used = $pdo->prepare('SELECT COUNT(*) FROM album_photos WHERE category_id = ?');
                $used->execute([$id]);
                if ((int) $used->fetchColumn() > 0) { fail('사진이 있는 카테고리는 드라이브 폴더를 바꿀 수 없어요. 사진을 다른 카테고리로 옮긴 뒤 바꿔 주세요.', 409); }
                gdrive_check_folder($folderId);
            }
        }
        $pdo->prepare('UPDATE album_categories SET name = ?, folder_id = ? WHERE id = ? AND board_id = ?')->execute([$name, $folderId, $id, $bid]);
        ok(['id' => $id]);
    }
    if ($folder !== '') { $folderId = gdrive_folder_id($folder); gdrive_check_folder($folderId); }
    else { $folderId = gdrive_create_folder($name); }
    $pos = $pdo->prepare('SELECT COALESCE(MAX(position), 0) + 1 FROM album_categories WHERE board_id = ?');
    $pos->execute([$bid]);
    $pdo->prepare('INSERT INTO album_categories (board_id, name, folder_id, position) VALUES (?, ?, ?, ?)')->execute([$bid, $name, $folderId, (int) $pos->fetchColumn()]);
    ok(['id' => (int) $pdo->lastInsertId()]);
}

function route_album_cat_delete(): void
{
    $board = instance('album');
    require_admin();
    $pdo = db();
    $cat = album_category($pdo, (int) $board['id'], json_body()['id'] ?? 0);
    $used = $pdo->prepare('SELECT COUNT(*) FROM album_photos WHERE category_id = ?');
    $used->execute([$cat['id']]);
    if ((int) $used->fetchColumn() > 0) { fail('사진이 있는 카테고리는 삭제할 수 없어요. 사진을 먼저 옮기거나 삭제해 주세요.', 409); }
    $pdo->prepare('DELETE FROM album_categories WHERE id = ?')->execute([$cat['id']]);   // Drive 폴더는 그대로 둬요.
    ok(['id' => (int) $cat['id']]);
}

// 연결 확인: 어떤 Google 계정으로 연결됐는지만 알려줘요(토큰은 내보내지 않아요).
function route_gdrive_test(): void
{
    admin_read();
    list($code, $j) = gdrive_json('GET', '/about?fields=user(emailAddress,displayName)', null, 20);
    if ($code !== 200) { gdrive_fail('연결을 확인하는', $code); }
    ok(['email' => (string) ($j['user']['emailAddress'] ?? ''), 'name' => (string) ($j['user']['displayName'] ?? '')]);
}

// ------------------------------------------------------------------ 사진
// $files = 이 글의 전체 파일 [{fid, kind, w, h}]. 한 장짜리는 대표 파일 한 개만 있어요.
function album_public(array $r, array $files): array
{
    return ['id' => (int) $r['id'], 'title' => $r['title'], 'category_id' => (int) $r['category_id'], 'spoiler' => !empty($r['spoiler']),
        'fid' => $r['file_id'], 'kind' => album_kind((string) $r['mime']), 'w' => (int) $r['width'], 'h' => (int) $r['height'],
        'big' => (int) ($r['big'] ?? -1), 'n' => max(1, count($files)), 'files' => $files, 'created_at' => $r['created_at']];
}

// 묶음 글(folder_id가 있는 글)의 파일 목록. 한 번의 쿼리로 목록 페이지 전체를 가져와요.
function album_files_of(PDO $pdo, array $rows): array
{
    $sets = [];
    foreach ($rows as $r) { if ((string) $r['folder_id'] !== '') { $sets[] = (int) $r['id']; } }
    $byPhoto = [];
    if ($sets) {
        $st = $pdo->prepare('SELECT photo_id, file_id, mime, width, height FROM album_files WHERE photo_id IN (' . implode(',', array_fill(0, count($sets), '?')) . ') ORDER BY photo_id, position, id');
        $st->execute($sets);
        foreach ($st->fetchAll() as $f) {
            $byPhoto[(int) $f['photo_id']][] = ['fid' => $f['file_id'], 'kind' => album_kind((string) $f['mime']), 'w' => (int) $f['width'], 'h' => (int) $f['height']];
        }
    }
    $out = [];
    foreach ($rows as $r) {
        $out[(int) $r['id']] = $byPhoto[(int) $r['id']] ?? [['fid' => $r['file_id'], 'kind' => album_kind((string) $r['mime']), 'w' => (int) $r['width'], 'h' => (int) $r['height']]];
    }
    return $out;
}

function route_album(): void
{
    $board = instance('album');
    $pdo = db();
    $bid = (int) $board['id'];
    $cat = (int) ($_GET['category'] ?? 0);
    $page = max(1, (int) ($_GET['page'] ?? 1));
    $where = 'board_id = ?' . ($cat > 0 ? ' AND category_id = ?' : '');
    $args = $cat > 0 ? [$bid, $cat] : [$bid];
    $count = $pdo->prepare("SELECT COUNT(*) FROM album_photos WHERE $where");
    $count->execute($args);
    $total = (int) $count->fetchColumn();
    $st = $pdo->prepare("SELECT id, title, category_id, spoiler, file_id, mime, folder_id, width, height, big, created_at FROM album_photos WHERE $where ORDER BY id DESC LIMIT ? OFFSET ?");
    foreach ($args as $i => $v) { $st->bindValue($i + 1, $v, PDO::PARAM_INT); }
    $st->bindValue(count($args) + 1, ALBUM_PER_PAGE, PDO::PARAM_INT);
    $st->bindValue(count($args) + 2, ($page - 1) * ALBUM_PER_PAGE, PDO::PARAM_INT);
    $st->execute();
    $all = $pdo->prepare('SELECT COUNT(*) FROM album_photos WHERE board_id = ?');
    $all->execute([$bid]);
    $rows = $st->fetchAll();
    $files = album_files_of($pdo, $rows);
    ok(array_map(function ($r) use ($files) { return album_public($r, $files[(int) $r['id']]); }, $rows), ['total' => $total, 'page' => $page, 'limit' => ALBUM_PER_PAGE,
        'all' => (int) $all->fetchColumn(), 'categories' => album_categories($pdo, $bid, false)]);
}

function album_upload_error(int $err): string
{
    if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) { return '서버의 업로드 용량 제한(upload_max_filesize / post_max_size)을 넘었어요.'; }
    if ($err === UPLOAD_ERR_NO_FILE) { return '올릴 파일을 선택해 주세요.'; }
    return '업로드에 실패했어요. 다시 시도해 주세요.';
}

// 올라온 파일 하나를 검사해 [바이트, mime, 가로, 세로]로 돌려줘요. 이미지(JPG·PNG·GIF·WEBP)와 PDF만 받고, PDF의 크기는 0이에요.
function album_read_upload(): array
{
    $f = $_FILES['file'] ?? null;
    $err = is_array($f) ? (int) ($f['error'] ?? UPLOAD_ERR_NO_FILE) : UPLOAD_ERR_NO_FILE;
    if ($err !== UPLOAD_ERR_OK) { fail(album_upload_error($err), $err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE ? 413 : 400); }
    if (!is_uploaded_file($f['tmp_name'])) { fail('업로드에 실패했어요.'); }
    $max = (int) cfg('album_max', 15 * 1024 * 1024);
    if ((int) $f['size'] > $max) { fail('파일이 너무 커요. (최대 ' . round($max / 1048576) . 'MB)', 413); }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);      // 클라이언트가 보낸 형식은 믿지 않아요.
    $bytes = file_get_contents($f['tmp_name']);
    if ($bytes === false) { fail('업로드한 파일을 읽지 못했어요.', 500); }
    if ($mime === ALBUM_PDF) {
        if (strpos(substr($bytes, 0, 1024), '%PDF-') === false) { fail('올바른 PDF 파일이 아니에요.', 415); }
        return [$bytes, $mime, 0, 0];
    }
    $dim = @getimagesizefromstring($bytes);
    if (!isset(ALBUM_TYPES[$mime]) || $dim === false) { fail('JPG, PNG, GIF, WEBP 이미지나 PDF만 올릴 수 있어요.', 415); }
    return [$bytes, $mime, (int) $dim[0], (int) $dim[1]];
}

// Drive에 남는 이름: 사용자가 정한 제목(+ 묶음이면 " (번호)") + 확장자
function album_safe_name(string $title): string
{
    $safe = trim(str_replace(['/', '\\'], '', $title));
    return $safe !== '' ? $safe : date('Ymd-His');
}

function album_file_name(string $title, string $mime, int $no = 0): string
{
    return album_safe_name($title) . ($no > 0 ? " ($no)" : '') . '.' . ALBUM_TYPES[$mime];
}

// 첫 파일. count가 2 이상이면 카테고리 폴더 안에 제목 이름의 하위 폴더를 만들어 묶고, 나머지는 album_file_add로 하나씩 더해요.
function route_album_upload(): void
{
    $board = instance('album');
    require_admin();
    $pdo = db();
    $bid = (int) $board['id'];
    $title = album_title($_POST);
    $cat = album_category($pdo, $bid, $_POST['category_id'] ?? 0);
    $spoiler = !empty($_POST['spoiler']) && $_POST['spoiler'] !== '0' && $_POST['spoiler'] !== 'false' ? 1 : 0;
    $count = max(1, min(ALBUM_MAX_FILES, (int) ($_POST['count'] ?? 1)));
    list($bytes, $mime, $w, $h) = album_read_upload();
    if (function_exists('set_time_limit')) { @set_time_limit(240); }

    $set = $count > 1;
    $folderId = $set ? gdrive_create_folder(album_safe_name($title), (string) $cat['folder_id']) : '';
    $fileId = gdrive_upload_image($bytes, $mime, album_file_name($title, $mime, $set ? 1 : 0), $set ? $folderId : (string) $cat['folder_id']);
    $og = $mime === ALBUM_PDF ? null : album_og_make($bytes, (bool) $spoiler, true);      // PDF는 공유 카드 이미지를 만들지 않아요. 이미지는 못 만들면 null: 처음 요청될 때 다시 시도해요.
    unset($bytes);
    $newId = activity_insert('INSERT INTO album_photos (board_id, category_id, title, file_id, width, height, spoiler, created_at, og_thumb, mime, folder_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [$bid, (int) $cat['id'], $title, $fileId, $w, $h, $spoiler, date('Y-m-d H:i:s'), $og, $mime, $folderId], 8);   // 8번째 값은 BLOB
    if ($set) {
        $pdo->prepare('INSERT INTO album_files (photo_id, position, file_id, mime, width, height) VALUES (?, 0, ?, ?, ?, ?)')->execute([$newId, $fileId, $mime, $w, $h]);
    }
    ok(['id' => $newId, 'fid' => $fileId]);
}

// 묶음 글에 파일 하나를 더해요(순서대로 한 번에 하나씩 호출).
function route_album_file_add(): void
{
    $board = instance('album');
    require_admin();
    $pdo = db();
    $photo = album_photo($pdo, (int) $board['id'], $_POST['photo_id'] ?? 0);
    if ((string) $photo['folder_id'] === '') { fail('여러 장으로 올린 글에만 파일을 더할 수 있어요.', 409); }
    if ((string) $photo['folder_id'] === ALBUM_VIRTUAL) { fail('합쳐서 만든 글에는 파일을 더 올릴 수 없어요.', 409); }
    $n = (int) $photo['n'];
    if ($n >= ALBUM_MAX_FILES) { fail('한 글에는 파일을 ' . ALBUM_MAX_FILES . '개까지 올릴 수 있어요.', 409); }
    list($bytes, $mime, $w, $h) = album_read_upload();
    if (function_exists('set_time_limit')) { @set_time_limit(240); }
    $fileId = gdrive_upload_image($bytes, $mime, album_file_name((string) $photo['title'], $mime, $n + 1), (string) $photo['folder_id']);
    unset($bytes);
    $pdo->prepare('INSERT INTO album_files (photo_id, position, file_id, mime, width, height) VALUES (?, ?, ?, ?, ?, ?)')->execute([$photo['id'], $n, $fileId, $mime, $w, $h]);
    $pdo->prepare('UPDATE album_photos SET n = n + 1 WHERE id = ?')->execute([$photo['id']]);
    ok(['id' => (int) $photo['id'], 'n' => $n + 1]);
}

function album_photo(PDO $pdo, int $bid, $id): array
{
    $st = $pdo->prepare('SELECT id, board_id, category_id, title, file_id, mime, folder_id, n, width, height, spoiler, created_at FROM album_photos WHERE id = ? AND board_id = ?');
    $st->execute([(int) $id, $bid]);
    $row = $st->fetch();
    if (!$row) { fail('사진을 찾을 수 없어요.', 404); }
    return $row;
}

// 제목·카테고리·스포일러 수정. 카테고리를 바꾸면 Drive에서도 파일을 새 폴더로 옮겨요.
function route_album_save(): void
{
    $board = instance('album');
    require_admin();
    $in = json_body();
    $pdo = db();
    $bid = (int) $board['id'];
    $photo = album_photo($pdo, $bid, $in['id'] ?? 0);
    $title = album_title($in);
    $cat = album_category($pdo, $bid, $in['category_id'] ?? 0);
    if ((int) $cat['id'] !== (int) $photo['category_id']) {
        $from = album_category($pdo, $bid, $photo['category_id']);
        if ($from['folder_id'] !== $cat['folder_id'] && (string) $photo['folder_id'] !== ALBUM_VIRTUAL) {      // 묶음 글은 하위 폴더를 통째로, 한 장짜리는 파일을 옮겨요.
            $moving = (string) $photo['folder_id'] !== '' ? (string) $photo['folder_id'] : (string) $photo['file_id'];
            gdrive_move($moving, (string) $from['folder_id'], (string) $cat['folder_id']);
        }
    }
    $spoiler = !empty($in['spoiler']) ? 1 : 0;
    $pdo->prepare('UPDATE album_photos SET title = ?, category_id = ?, spoiler = ? WHERE id = ? AND board_id = ?')
        ->execute([$title, $cat['id'], $spoiler, $photo['id'], $bid]);
    if ($spoiler !== (int) !empty($photo['spoiler'])) {       // 스포일러를 켜고 끄면 공유 카드 이미지도 새로 만들어야 해요(원본이 새지 않게 즉시 비워요).
        $pdo->prepare('UPDATE album_photos SET og_thumb = NULL WHERE id = ?')->execute([$photo['id']]);
    }
    ok(['id' => (int) $photo['id']]);
}

function route_album_delete(): void
{
    $board = instance('album');
    require_admin();
    $pdo = db();
    $photo = album_photo($pdo, (int) $board['id'], json_body()['id'] ?? 0);
    $fileIds = [(string) $photo['file_id']];
    if ((string) $photo['folder_id'] !== '') {
        $st = $pdo->prepare('SELECT file_id FROM album_files WHERE photo_id = ?');
        $st->execute([$photo['id']]);
        $fileIds = array_values(array_unique(array_merge($fileIds, array_column($st->fetchAll(), 'file_id'))));
    }
    album_skip($pdo, array_merge($fileIds, (string) $photo['folder_id'] !== '' && $photo['folder_id'] !== ALBUM_VIRTUAL ? [(string) $photo['folder_id']] : []), (string) $photo['title']);
    $pdo->prepare('DELETE FROM comments WHERE album_photo_id = ?')->execute([$photo['id']]);
    $pdo->prepare('DELETE FROM album_files WHERE photo_id = ?')->execute([$photo['id']]);
    $pdo->prepare('DELETE FROM album_photos WHERE id = ?')->execute([$photo['id']]);
    if (function_exists('set_time_limit')) { @set_time_limit(120); }
    foreach ($fileIds as $fid) { gdrive_unshare($fid); }      // 묶음이면 모든 파일의 공개 링크를 거둬요. Drive 파일·하위 폴더는 남겨요.
    ok(['id' => (int) $photo['id']]);
}

// {photo_id, file_id}: 묶음 글에서 사진 한 장을 빼요. 앨범에서만 빼고 Drive 파일은 남겨요(공개 링크만 거둬요). 표지를 빼면 다음 사진이 표지가 돼요.
function route_album_file_remove(): void
{
    $board = instance('album');
    require_admin();
    $pdo = db();
    $in = json_body();
    $photo = album_photo($pdo, (int) $board['id'], $in['photo_id'] ?? 0);
    $fid = is_string($in['file_id'] ?? null) ? $in['file_id'] : '';
    if ((string) $photo['folder_id'] === '') { fail('여러 장으로 올린 글에서만 사진을 뺄 수 있어요.', 409); }
    $st = $pdo->prepare('SELECT file_id, mime, width, height FROM album_files WHERE photo_id = ? ORDER BY position, id');
    $st->execute([$photo['id']]);
    $rows = $st->fetchAll();
    $left = array_values(array_filter($rows, function ($r) use ($fid) { return $r['file_id'] !== $fid; }));
    if (count($left) === count($rows)) { fail('그 사진을 찾을 수 없어요.', 404); }
    if (!$left) { fail('마지막 한 장은 뺄 수 없어요. 글을 삭제해 주세요.', 409); }
    $pdo->beginTransaction();
    try {
        $pdo->prepare('DELETE FROM album_files WHERE photo_id = ?')->execute([$photo['id']]);
        $ins = $pdo->prepare('INSERT INTO album_files (photo_id, position, file_id, mime, width, height) VALUES (?, ?, ?, ?, ?, ?)');
        foreach ($left as $i => $r) { $ins->execute([$photo['id'], $i, $r['file_id'], $r['mime'], $r['width'], $r['height']]); }
        $c = $left[0];
        if ($photo['file_id'] === $fid) {      // 표지가 바뀌면 공유 카드 이미지도 다시 만들어요.
            $pdo->prepare('UPDATE album_photos SET file_id = ?, mime = ?, width = ?, height = ?, og_thumb = NULL, n = ? WHERE id = ?')->execute([$c['file_id'], $c['mime'], $c['width'], $c['height'], count($left), $photo['id']]);
        } else {
            $pdo->prepare('UPDATE album_photos SET n = ? WHERE id = ?')->execute([count($left), $photo['id']]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        error_log('[album] file_remove ' . $e->getMessage());
        fail('사진을 빼지 못했어요.', 500);
    }
    album_skip($pdo, [$fid], (string) $photo['title']);
    gdrive_unshare($fid);
    ok(['id' => (int) $photo['id'], 'n' => count($left)]);
}

// {photo_id, file_id}: 묶음 글의 대표(표지) 사진을 바꿔요. 공유 카드 이미지는 다시 만들어요.
function route_album_cover(): void
{
    $board = instance('album');
    require_admin();
    $pdo = db();
    $in = json_body();
    $photo = album_photo($pdo, (int) $board['id'], $in['photo_id'] ?? 0);
    $fid = is_string($in['file_id'] ?? null) ? $in['file_id'] : '';
    $st = $pdo->prepare('SELECT file_id, mime, width, height FROM album_files WHERE photo_id = ? AND file_id = ?');
    $st->execute([$photo['id'], $fid]);
    $f = $st->fetch();
    if (!$f) { fail('그 사진을 찾을 수 없어요.', 404); }
    $pdo->prepare('UPDATE album_photos SET file_id = ?, mime = ?, width = ?, height = ?, og_thumb = NULL WHERE id = ?')->execute([$f['file_id'], $f['mime'], $f['width'], $f['height'], $photo['id']]);
    ok(['id' => (int) $photo['id']]);
}

// {id, big}: 목록에서 크게(1) 또는 작게(0) 보일지 지정해요. 지정하지 않은 글(-1)은 번호로 정한 무작위를 따라요.
function route_album_big(): void
{
    $board = instance('album');
    require_admin();
    $in = json_body();
    $photo = album_photo(db(), (int) $board['id'], $in['id'] ?? 0);
    db()->prepare('UPDATE album_photos SET big = ? WHERE id = ?')->execute([!empty($in['big']) ? 1 : 0, $photo['id']]);
    ok(['id' => (int) $photo['id']]);
}

// ------------------------------------------------------------------ 드라이브에서 불러오기 · 글 합치기 (관리자)
// 불러오기: 모든 카테고리 폴더에서 아직 앨범에 없는 이미지를 등록해요. 폴더 바로 아래 이미지는 한 장짜리 글로, 하위 폴더는 폴더 이름을 제목으로 한 묶음 글로 만들어요.
// Drive 파일은 옮기거나 지우지 않고 공개 링크만 열어요. 한 번에 ALBUM_IMPORT_BUDGET장까지 처리하고 남으면 more=true로 알려요(화면이 이어서 다시 불러요).
const ALBUM_IMPORT_BUDGET = 8;
const ALBUM_VIRTUAL = 'virtual';      // 글 합치기로 만든 묶음: 실제 Drive 폴더가 없다는 표시(folder_id)

function gdrive_children(string $folderId, bool $folders): array
{
    $mime = $folders ? "mimeType = 'application/vnd.google-apps.folder'" : "(mimeType = 'image/jpeg' or mimeType = 'image/png' or mimeType = 'image/gif' or mimeType = 'image/webp' or mimeType = 'application/pdf')";
    $q = "'" . $folderId . "' in parents and trashed = false and " . $mime;
    $out = [];
    $tok = '';
    for ($i = 0; $i < 10; $i++) {
        $path = '/files?supportsAllDrives=true&includeItemsFromAllDrives=true&pageSize=1000&orderBy=name&q=' . rawurlencode($q)
            . '&fields=' . rawurlencode('nextPageToken,files(id,name,mimeType,imageMediaMetadata(width,height))') . ($tok !== '' ? '&pageToken=' . rawurlencode($tok) : '');
        list($code, $j) = gdrive_json('GET', $path, null, 30);
        if ($code !== 200) { gdrive_fail('폴더 내용을 불러오는', $code); }
        $out = array_merge($out, is_array($j['files'] ?? null) ? $j['files'] : []);
        $tok = (string) ($j['nextPageToken'] ?? '');
        if ($tok === '') { break; }
    }
    return $out;
}

// {IN}을 ids 개수만큼의 ?로 바꿔 실행하고 첫 열만 돌려줘요(UNION이면 ids를 두 번 바인딩).
function album_in_list(PDO $pdo, string $sql, array $ids): array
{
    if (!$ids) { return []; }
    $in = implode(',', array_fill(0, count($ids), '?'));
    $st = $pdo->prepare(str_replace('{IN}', $in, $sql));
    $st->execute(array_merge($ids, strpos($sql, 'UNION') !== false ? $ids : []));
    return array_column($st->fetchAll(PDO::FETCH_NUM), 0);
}

// 앨범에서 지운 파일·폴더 ID를 기억해 둬요(다시 불러오지 않도록). 이미 있는 ID는 건너뛰어요.
function album_skip(PDO $pdo, array $ids, string $label): void
{
    $have = album_in_list($pdo, 'SELECT ref_id FROM album_skipped WHERE ref_id IN ({IN})', $ids);
    $ins = $pdo->prepare('INSERT INTO album_skipped (ref_id, label) VALUES (?, ?)');
    foreach (array_diff(array_unique($ids), $have) as $id) { $ins->execute([$id, mb_substr($label, 0, 200, 'UTF-8')]); }
}

// 제외 목록 보기 / 목록에서 빼기(다음 불러오기 때 다시 들어와요). 관리자만.
function route_album_skipped(): void
{
    instance('album');
    require_admin();
    ok(db()->query('SELECT ref_id, label FROM album_skipped ORDER BY label, ref_id')->fetchAll());
}

function route_album_skipped_remove(): void
{
    instance('album');
    require_admin();
    $id = json_body()['ref_id'] ?? '';
    if (is_string($id) && $id !== '') { db()->prepare('DELETE FROM album_skipped WHERE ref_id = ?')->execute([$id]); }
    ok(['ref_id' => $id]);
}

// 앨범에 아직 없고 지운 적도 없는 이미지만 남겨요.
function album_unregistered(PDO $pdo, array $files): array
{
    $have = [];
    foreach (array_chunk(array_column($files, 'id'), 200) as $chunk) {
        $have = array_merge($have, album_in_list($pdo, 'SELECT ref_id FROM album_skipped WHERE ref_id IN ({IN})', $chunk));
        $have = array_merge($have, album_in_list($pdo, 'SELECT file_id FROM album_photos WHERE file_id IN ({IN}) UNION SELECT file_id FROM album_files WHERE file_id IN ({IN})', $chunk));
    }
    return array_values(array_filter($files, function ($f) use ($have) { return !in_array($f['id'], $have, true); }));
}

// $folderId가 비어 있으면 한 장짜리, 있으면 그 폴더의 묶음 글이에요.
function album_insert_post(int $bid, int $catId, string $title, array $files, string $folderId): void
{
    $title = mb_substr(trim((string) preg_replace('/[\x00-\x1F\x7F]/u', '', $title)), 0, 100, 'UTF-8');
    $first = $files[0];
    $id = activity_insert('INSERT INTO album_photos (board_id, category_id, title, file_id, width, height, spoiler, created_at, og_thumb, mime, folder_id, n) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [$bid, $catId, $title !== '' ? $title : date('Ymd-His'), $first['id'], (int) ($first['imageMediaMetadata']['width'] ?? 0), (int) ($first['imageMediaMetadata']['height'] ?? 0),
         0, date('Y-m-d H:i:s'), null, (string) $first['mimeType'], $folderId, count($files)], 8);
    if ($folderId === '') { return; }
    $ins = db()->prepare('INSERT INTO album_files (photo_id, position, file_id, mime, width, height) VALUES (?, ?, ?, ?, ?, ?)');
    foreach ($files as $i => $f) {
        $ins->execute([$id, $i, $f['id'], (string) $f['mimeType'], (int) ($f['imageMediaMetadata']['width'] ?? 0), (int) ($f['imageMediaMetadata']['height'] ?? 0)]);
    }
}

// 이름 비교용: 확장자를 떼고 대소문자·한글 조합 방식(맥에서 올린 파일) 차이를 없애요.
function album_name_key(string $name): string
{
    $name = (string) preg_replace('/\.(jpe?g|png|gif|webp|pdf)$/i', '', trim($name));
    if (class_exists('Normalizer')) { $n = Normalizer::normalize($name); if (is_string($n)) { $name = $n; } }
    return mb_strtolower(mb_substr($name, 0, 200, 'UTF-8'), 'UTF-8');
}

// 여러 폴더의 파일을 한 번에 물어봐요(하위 폴더가 많아도 Drive 호출이 적어요). [폴더 ID => 파일들]
function gdrive_files_by_folder(array $folderIds): array
{
    $mime = "(mimeType = 'image/jpeg' or mimeType = 'image/png' or mimeType = 'image/gif' or mimeType = 'image/webp' or mimeType = 'application/pdf')";
    $out = [];
    foreach (array_chunk($folderIds, 20) as $chunk) {
        $q = '(' . implode(' or ', array_map(function ($id) { return "'" . $id . "' in parents"; }, $chunk)) . ') and trashed = false and ' . $mime;
        $tok = '';
        for ($i = 0; $i < 10; $i++) {
            $path = '/files?supportsAllDrives=true&includeItemsFromAllDrives=true&pageSize=1000&orderBy=name&q=' . rawurlencode($q)
                . '&fields=' . rawurlencode('nextPageToken,files(id,name,mimeType,parents,thumbnailLink)') . ($tok !== '' ? '&pageToken=' . rawurlencode($tok) : '');
            list($code, $j) = gdrive_json('GET', $path, null, 30);
            if ($code !== 200) { gdrive_fail('폴더 내용을 불러오는', $code); }
            foreach (is_array($j['files'] ?? null) ? $j['files'] : [] as $f) {
                foreach (is_array($f['parents'] ?? null) ? $f['parents'] : [] as $parent) { if (in_array($parent, $chunk, true)) { $out[$parent][] = $f; } }
            }
            $tok = (string) ($j['nextPageToken'] ?? '');
            if ($tok === '') { break; }
        }
    }
    return $out;
}

// 불러오기 전에 새로 찾은 항목만 보여줘요(아무것도 등록하거나 공개하지 않아요). 전에 제외한 것과 이름이 같으면 seen=true예요.
function route_album_drive_scan(): void
{
    $board = instance('album');
    require_admin();
    $pdo = db();
    if (function_exists('set_time_limit')) { @set_time_limit(120); }
    $only = (int) (json_body()['cat'] ?? 0);
    $cats = $pdo->prepare('SELECT id, name, folder_id FROM album_categories WHERE board_id = ?' . ($only ? ' AND id = ?' : '') . ' ORDER BY position, id');
    $cats->execute($only ? [(int) $board['id'], $only] : [(int) $board['id']]);
    $seen = [];
    foreach ($pdo->query('SELECT label FROM album_skipped')->fetchAll(PDO::FETCH_COLUMN) as $label) { $seen[album_name_key((string) $label)] = true; }
    unset($seen['']);
    $thumb = function (array $f): string { $u = (string) ($f['thumbnailLink'] ?? ''); return preg_match('#^https://[a-z0-9.-]+\.googleusercontent\.com/#', $u) ? $u : ''; };
    $out = [];
    foreach ($cats->fetchAll() as $cat) {
        $root = (string) $cat['folder_id'];
        $subs = gdrive_children($root, true);
        $known = album_in_list($pdo, 'SELECT folder_id FROM album_photos WHERE folder_id IN ({IN}) UNION SELECT ref_id FROM album_skipped WHERE ref_id IN ({IN})', array_column($subs, 'id'));
        $subs = array_values(array_filter($subs, function ($s) use ($known) { return !in_array($s['id'], $known, true); }));
        $files = gdrive_files_by_folder(array_merge([$root], array_column($subs, 'id')));
        foreach ($subs as $s) {
            $in = array_slice(album_unregistered($pdo, $files[$s['id']] ?? []), 0, ALBUM_MAX_FILES);
            if ($in) { $out[] = ['id' => $s['id'], 'name' => (string) $s['name'], 'cat' => $cat['name'], 'n' => count($in), 'folder' => true, 'thumb' => $thumb($in[0]), 'seen' => isset($seen[album_name_key((string) $s['name'])])]; }
        }
        foreach (album_unregistered($pdo, $files[$root] ?? []) as $f) {
            $out[] = ['id' => $f['id'], 'name' => (string) $f['name'], 'cat' => $cat['name'], 'n' => 1, 'folder' => false, 'thumb' => $thumb($f), 'seen' => isset($seen[album_name_key((string) $f['name'])])];
        }
    }
    ok($out);
}

// {items: [{id, name}]}: 불러오기 창에서 뺀 항목을 제외 목록에 넣어요.
function route_album_skip_add(): void
{
    instance('album');
    require_admin();
    $items = json_body()['items'] ?? null;
    if (!is_array($items) || count($items) > 5000) { fail('제외할 항목을 확인해 주세요.'); }
    $names = [];
    foreach ($items as $it) {
        $id = is_array($it) ? ($it['id'] ?? '') : '';
        if (!is_string($id) || !preg_match('/^[A-Za-z0-9_-]{5,100}$/', $id)) { fail('제외할 항목을 확인해 주세요.'); }
        $names[$id] = is_string($it['name'] ?? null) ? $it['name'] : '';
    }
    $pdo = db();
    $pdo->beginTransaction();
    try {
        foreach ($names as $id => $name) { album_skip($pdo, [(string) $id], $name); }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        error_log('[album] skip_add ' . $e->getMessage());
        fail('제외 목록에 넣지 못했어요.', 500);
    }
    ok(['n' => count($names)]);
}

function route_album_drive_import(): void
{
    $board = instance('album');
    require_admin();
    $pdo = db();
    $bid = (int) $board['id'];
    if (function_exists('set_time_limit')) { @set_time_limit(280); }
    $in = json_body();
    $only = (int) ($in['cat'] ?? 0);      // 0이면 전체, 아니면 그 카테고리 폴더에서만 불러와요
    $pick = is_array($in['ids'] ?? null) ? $in['ids'] : null;      // 불러오기 창에서 고른 파일·하위 폴더 ID. 없으면 새 항목 전부
    $cats = $pdo->prepare('SELECT id, folder_id FROM album_categories WHERE board_id = ?' . ($only ? ' AND id = ?' : '') . ' ORDER BY position, id');
    $cats->execute($only ? [$bid, $only] : [$bid]);
    $budget = ALBUM_IMPORT_BUDGET;
    $made = 0;
    $more = false;
    foreach ($cats->fetchAll() as $cat) {
        $subs = gdrive_children((string) $cat['folder_id'], true);
        $known = album_in_list($pdo, 'SELECT folder_id FROM album_photos WHERE folder_id IN ({IN}) UNION SELECT ref_id FROM album_skipped WHERE ref_id IN ({IN})', array_column($subs, 'id'));
        foreach ($subs as $s) {
            if (in_array($s['id'], $known, true) || ($pick !== null && !in_array($s['id'], $pick, true))) { continue; }
            $files = array_slice(album_unregistered($pdo, gdrive_children((string) $s['id'], false)), 0, ALBUM_MAX_FILES);
            if (!$files) { continue; }
            if ($budget <= 0) { $more = true; break 2; }
            $files = array_values(array_filter($files, function ($f) { return gdrive_public((string) $f['id']); }));
            $budget -= max(1, count($files));
            if ($files) { album_insert_post($bid, (int) $cat['id'], (string) $s['name'], $files, (string) $s['id']); $made++; }
        }
        foreach (album_unregistered($pdo, gdrive_children((string) $cat['folder_id'], false)) as $f) {
            if ($pick !== null && !in_array($f['id'], $pick, true)) { continue; }
            if ($budget <= 0) { $more = true; break 2; }
            $budget--;
            if (!gdrive_public((string) $f['id'])) { continue; }
            album_insert_post($bid, (int) $cat['id'], (string) preg_replace('/\.[^.]+$/', '', (string) $f['name']), [$f], '');
            $made++;
        }
    }
    ok(['made' => $made, 'more' => $more]);
}

// {from, to}: from 글의 사진을 to 글 뒤에 붙이고 from 글은 없애요. Drive는 건드리지 않아요(파일은 제자리, DB의 묶음만 바뀌어요).
function route_album_merge(): void
{
    $board = instance('album');
    require_admin();
    $pdo = db();
    $bid = (int) $board['id'];
    $in = json_body();
    $from = album_photo($pdo, $bid, $in['from'] ?? 0);
    $to = album_photo($pdo, $bid, $in['to'] ?? 0);
    if ((int) $from['id'] === (int) $to['id']) { fail('같은 글끼리는 합칠 수 없어요.'); }
    $rows = function (array $p) use ($pdo): array {
        $r = [];
        if ((string) $p['folder_id'] !== '') {
            $st = $pdo->prepare('SELECT file_id, mime, width, height FROM album_files WHERE photo_id = ? ORDER BY position, id');
            $st->execute([$p['id']]);
            $r = $st->fetchAll();
        }
        return $r ?: [['file_id' => $p['file_id'], 'mime' => $p['mime'], 'width' => $p['width'], 'height' => $p['height']]];
    };
    $all = array_merge($rows($to), $rows($from));
    if (count($all) > ALBUM_MAX_FILES) { fail('한 글에는 사진을 ' . ALBUM_MAX_FILES . '장까지 담을 수 있어요.', 409); }
    $pdo->beginTransaction();
    try {
        $pdo->prepare('DELETE FROM album_files WHERE photo_id IN (?, ?)')->execute([$from['id'], $to['id']]);
        $ins = $pdo->prepare('INSERT INTO album_files (photo_id, position, file_id, mime, width, height) VALUES (?, ?, ?, ?, ?, ?)');
        foreach ($all as $i => $r) { $ins->execute([$to['id'], $i, $r['file_id'], $r['mime'], $r['width'], $r['height']]); }
        $folder = (string) $to['folder_id'] !== '' ? (string) $to['folder_id'] : ALBUM_VIRTUAL;
        $pdo->prepare('UPDATE album_photos SET folder_id = ?, n = ? WHERE id = ?')->execute([$folder, count($all), $to['id']]);
        $pdo->prepare('DELETE FROM comments WHERE album_photo_id = ?')->execute([$from['id']]);
        $pdo->prepare('DELETE FROM album_photos WHERE id = ?')->execute([$from['id']]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        error_log('[album] merge ' . $e->getMessage());
        fail('글을 합치지 못했어요.', 500);
    }
    ok(['id' => (int) $to['id'], 'n' => count($all)]);
}

// ------------------------------------------------------------------ 공유 (링크 카드 + 썸네일)
const ALBUM_OG_W = 1200;
const ALBUM_OG_H = 630;

// GD가 이 이미지를 안전하게 열 수 있는지: 픽셀 수 상한과 남은 메모리를 확인해요(메모리 부족은 잡을 수 없는 치명 오류라서 미리 막아요).
function album_gd_ok(int $w, int $h): bool
{
    if (!function_exists('imagecreatefromstring') || $w < 1 || $h < 1 || $w * $h > 16000000) { return false; }
    $limit = trim((string) ini_get('memory_limit'));
    if ($limit === '-1') { return true; }
    $n = (int) $limit; $unit = strtolower(substr($limit, -1));
    if ($unit === 'g') { $n *= 1073741824; } elseif ($unit === 'm') { $n *= 1048576; } elseif ($unit === 'k') { $n *= 1024; }
    return $n <= 0 || memory_get_usage() + $w * $h * 6 + ALBUM_OG_W * ALBUM_OG_H * 5 < $n;
}

// 일반 사진: 비율을 지킨 채 1200×630 어두운 카드 안에 맞춰 넣어요(세로로 긴 그림도 잘리지 않아요).
function album_og_fit(string $bytes): ?string
{
    $info = @getimagesizefromstring($bytes);
    if (!$info || !album_gd_ok((int) $info[0], (int) $info[1])) { return null; }
    $src = @imagecreatefromstring($bytes);
    if (!$src) { return null; }
    $sw = imagesx($src); $sh = imagesy($src);
    $scale = min(ALBUM_OG_W / $sw, ALBUM_OG_H / $sh, 1.0);
    $w = max(1, (int) round($sw * $scale)); $h = max(1, (int) round($sh * $scale));
    $out = imagecreatetruecolor(ALBUM_OG_W, ALBUM_OG_H);
    imagefill($out, 0, 0, imagecolorallocate($out, 8, 12, 30));
    imagecopyresampled($out, $src, intdiv(ALBUM_OG_W - $w, 2), intdiv(ALBUM_OG_H - $h, 2), 0, 0, $w, $h, $sw, $sh);
    ob_start(); imagejpeg($out, null, 82);
    return (string) ob_get_clean();
}

// 공유 카드 이미지 바이트. 스포일러는 블러본(못 만들면 단색 카드)만 만들고 원본은 절대 내보내지 않아요.
// $store=true는 저장용: 만들지 못했을 때 단색 카드를 저장하지 않도록 null을 돌려줘요.
function album_og_make(string $bytes, bool $spoiler, bool $store = false): ?string
{
    if ($spoiler) {
        $info = @getimagesizefromstring($bytes);
        $blur = $info && album_gd_ok((int) $info[0], (int) $info[1]) ? fuse_blur_jpeg($bytes) : null;
        return $blur !== null ? $blur : ($store ? null : fuse_placeholder_jpeg());
    }
    return album_og_fit($bytes);
}

// 원본을 Drive에서 내려받아요(공유 카드를 처음 요청받을 때만). 실패하면 null.
function gdrive_download(string $fileId, int $limit = 25 * 1024 * 1024): ?string
{
    $buf = '';
    $ch = curl_init(gdrive_url('api') . '/files/' . rawurlencode($fileId) . '?alt=media&supportsAllDrives=true');
    curl_setopt_array($ch, [CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . gdrive_token()], CURLOPT_TIMEOUT => 60, CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_WRITEFUNCTION => function ($c, $chunk) use (&$buf, $limit) { $buf .= $chunk; return strlen($buf) > $limit ? 0 : strlen($chunk); }]);
    $okc = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return $okc !== false && $code === 200 && $buf !== '' ? $buf : null;
}

function album_share_id(): int
{
    $id = filter_var($_GET['id'] ?? null, FILTER_VALIDATE_INT);
    return $id && $id > 0 ? (int) $id : 0;
}

// 공유 링크로 들어왔을 때 사진이 지금 몇 페이지에 있는지(새 사진이 올라오면 밀리므로 그때그때 계산해요).
function route_album_photo(): void
{
    $board = instance('album');
    $photo = album_photo(db(), (int) $board['id'], album_share_id());
    $n = db()->prepare('SELECT COUNT(*) FROM album_photos WHERE board_id = ? AND id > ?');
    $n->execute([$board['id'], $photo['id']]);
    ok(['id' => (int) $photo['id'], 'page' => intdiv((int) $n->fetchColumn(), ALBUM_PER_PAGE) + 1]);
}

// 링크 카드용 페이지: 크롤러는 메타 태그를 읽고, 사람은 곧바로 앨범의 그 사진으로 이동해요.
function route_album_share(): void
{
    $board = instance('album');
    $pdo = db();
    $photo = album_photo($pdo, (int) $board['id'], album_share_id());
    $cat = album_category($pdo, (int) $board['id'], $photo['category_id']);
    $base = fuse_base_url();
    $slug = rawurlencode((string) $board['slug']);
    $id = (int) $photo['id'];
    $target = $base . '/album/index.html?album=' . $slug . '&photo=' . $id;
    $self = $base . '/api/index.php?r=album_share&album=' . $slug . '&id=' . $id;
    $spoiler = !empty($photo['spoiler']);
    $site = (string) (json_decode((string) $pdo->query("SELECT value FROM settings WHERE name='site'")->fetchColumn(), true)['title'] ?? '');
    $suffix = $board['title'] . ($site !== '' ? ' · ' . $site : '');
    $title = $spoiler ? $suffix : $photo['title'] . ' · ' . $suffix;       // 스포일러는 제목도 내보내지 않아요.
    $desc = $spoiler ? '스포일러가 포함된 사진이에요.' : $cat['name'] . ' · ' . substr((string) $photo['created_at'], 0, 10);
    $driveThumb = 'https://drive.google.com/thumbnail?id=' . rawurlencode((string) $photo['file_id']) . '&sz=w1200';
    if (album_kind((string) $photo['mime']) === 'pdf') { $image = $spoiler ? '' : $driveThumb; }      // PDF는 GD로 못 만들어서 Drive가 만든 첫 장 썸네일을 써요.
    elseif (function_exists('imagecreatefromstring')) { $image = $base . '/api/index.php?r=album_og_image&album=' . $slug . '&id=' . $id; }
    else { $image = $spoiler ? '' : 'https://drive.google.com/thumbnail?id=' . rawurlencode((string) $photo['file_id']) . '&sz=w1200'; }
    if ($image === '') { $image = site_default_og_image($base); }
    $meta = [['og:type', 'article'], ['og:site_name', $site], ['og:title', $title], ['og:description', $desc], ['og:url', $self]];
    if ($image !== '') { $meta[] = ['og:image', $image]; }
    $tw = [['twitter:card', $image !== '' ? 'summary_large_image' : 'summary'], ['twitter:title', $title], ['twitter:description', $desc]];
    if ($image !== '') { $tw[] = ['twitter:image', $image]; }

    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: public, max-age=300');
    header('X-Content-Type-Options: nosniff');
    header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'");
    echo "<!doctype html>\n<html lang=\"ko\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n";
    echo '<title>' . fuse_h($title) . "</title>\n<meta name=\"robots\" content=\"noindex\">\n";
    foreach ($meta as $m) { echo '<meta property="' . $m[0] . '" content="' . fuse_h((string) $m[1]) . "\">\n"; }
    foreach ($tw as $m) { echo '<meta name="' . $m[0] . '" content="' . fuse_h((string) $m[1]) . "\">\n"; }
    echo '<meta http-equiv="refresh" content="0;url=' . fuse_h($target) . "\"></head>\n";
    echo '<body><a href="' . fuse_h($target) . '">' . fuse_h((string) $board['title']) . ' 사진 보기</a></body></html>';
    exit;
}

// 공유 카드 이미지. 저장된 썸네일이 없으면(예전에 올린 사진·스포일러 전환 직후) Drive에서 받아 한 번 만들어 저장해요.
function route_album_og_image(): void
{
    $board = instance('album');
    $id = album_share_id();
    $st = db()->prepare('SELECT id, file_id, mime, spoiler, og_thumb FROM album_photos WHERE id = ? AND board_id = ?');
    $st->execute([$id, $board['id']]);
    $row = $st->fetch();
    if (!$row) { fail('이미지를 찾을 수 없어요.', 404); }
    $spoiler = !empty($row['spoiler']);
    $jpeg = $row['og_thumb'];
    if (is_resource($jpeg)) { $jpeg = stream_get_contents($jpeg); }
    if (album_kind((string) $row['mime']) === 'pdf') { $jpeg = fuse_placeholder_jpeg(); }      // PDF는 Drive에서 받아 변환하지 않아요(매번 큰 파일을 받는 일 방지).
    elseif (!is_string($jpeg) || $jpeg === '') {
        if (function_exists('set_time_limit')) { @set_time_limit(120); }
        $src = gdrive_download((string) $row['file_id']);
        $jpeg = $src !== null ? album_og_make($src, $spoiler, true) : null;
        unset($src);
        if ($jpeg !== null) {
            $up = db()->prepare('UPDATE album_photos SET og_thumb = ? WHERE id = ?');
            $up->bindValue(1, $jpeg, PDO::PARAM_LOB);
            $up->bindValue(2, (int) $row['id'], PDO::PARAM_INT);
            $up->execute();
        }
        elseif ($spoiler) { $jpeg = fuse_placeholder_jpeg(); }      // 스포일러는 실패해도 원본 대신 단색 카드
        if (!is_string($jpeg) || $jpeg === '') { fail('이미지를 찾을 수 없어요.', 404); }
    }
    header('Content-Type: image/jpeg');
    header('Content-Length: ' . strlen($jpeg));
    header('Cache-Control: public, max-age=3600');
    header('X-Content-Type-Options: nosniff');
    header("Content-Security-Policy: default-src 'none'; sandbox");
    header('Cross-Origin-Resource-Policy: cross-origin');
    echo $jpeg;
    exit;
}
