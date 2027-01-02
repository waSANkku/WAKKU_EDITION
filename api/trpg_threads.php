<?php
// TRPG 세션타래: X(트위터) 타래를 가져와 글에 딸린 기록으로 저장해요. PHP 7.4 호환.
// 타래 내용은 공개 API인 FxTwitter(https://docs.fxembed.com)로 읽어요. X 로그인·API 키는 필요 없고, 공개 계정의 트윗만 가져올 수 있어요.
// 글은 가져온 때의 내용을 DB에 저장하고, 이미지는 기본으로 X 서버 주소를 쓰며 원하면 uploads/에 사본을 저장해요.
declare(strict_types=1);

const TRPG_THREAD_MAX = 20;            // 글 하나에 달 수 있는 타래 수
const TRPG_THREAD_TWEETS = 500;        // 타래 하나에 저장하는 트윗 수
const TRPG_THREAD_PAGES = 12;          // 긴 타래를 이어서 읽는 최대 횟수
const TRPG_THREAD_MEDIA_BATCH = 4;     // 요청 한 번에 저장하는 이미지 수(호스팅 시간 제한 대비)

// 트윗 주소에서 번호만 꺼내요. 서버는 이 번호로 정해진 API 주소만 부르고, 입력한 주소로는 접속하지 않아요.
function trpg_tweet_id($v): string
{
    if (!is_string($v) || !preg_match('~^(?:https?://)?(?:www\.|mobile\.)?(?:twitter|x|fxtwitter|vxtwitter|fixupx)\.com/(?:i/web|i|\w{1,20})/status(?:es)?/(\d{2,20})(?:[/?#]\S*)?$~iD', trim($v), $m)) {
        fail('트윗 주소를 확인해 주세요. (예: https://x.com/아이디/status/숫자)');
    }
    return $m[1];
}

// 정해진 https 주소를 읽어요. [HTTP 상태, 내용]. 연결하지 못했으면 상태가 0이에요.
function trpg_thread_http(string $url, int $limit, int $timeout): array
{
    if (!function_exists('curl_init')) { fail('서버에 cURL이 없어 타래를 가져올 수 없어요.', 501); }
    $buf = '';
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_FOLLOWLOCATION => false, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_USERAGENT => 'WakkuHome/1.0', CURLOPT_ENCODING => '',
        CURLOPT_WRITEFUNCTION => function ($c, $chunk) use (&$buf, $limit) {
            $buf .= $chunk;
            return strlen($buf) > $limit ? 0 : strlen($chunk);
        },
    ]);
    $done = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return [$done === false ? 0 : $code, $buf];
}

// X 이미지 서버 주소만 받아요. 원본(orig) 대신 2048px 이하(large)를 써요.
function trpg_thread_img($v): string
{
    if (!is_string($v) || strlen($v) > 500 || !preg_match('#^https://pbs\.twimg\.com/[A-Za-z0-9_\-./%]+(?:\?[A-Za-z0-9_\-=&]*)?$#D', $v)) { return ''; }
    return str_replace('name=orig', 'name=large', $v);
}

function trpg_thread_text($v, int $max): string
{
    return is_string($v) ? mb_substr(trim((string) preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $v)), 0, $max, 'UTF-8') : '';
}

function trpg_thread_handle($v): string
{
    return is_string($v) && preg_match('/^\w{1,20}$/D', $v) ? $v : '';
}

function trpg_thread_media_list($media): array
{
    $out = [];
    $all = is_array($media) && is_array($media['all'] ?? null) ? $media['all'] : [];
    foreach ($all as $m) {
        if (!is_array($m)) { continue; }
        $type = (string) ($m['type'] ?? '');
        $video = !empty($m['thumbnail_url']) || $type === 'video';
        if (!$video && !in_array($type, ['photo', 'gif'], true)) { continue; }
        $src = trpg_thread_img($video ? ($m['thumbnail_url'] ?? '') : ($m['url'] ?? ''));
        if ($src === '') { continue; }
        $out[] = ['type' => $video ? 'video' : 'photo', 'src' => $src, 'alt' => trpg_thread_text($m['altText'] ?? '', 1000),
            'w' => max(0, (int) ($m['width'] ?? 0)), 'h' => max(0, (int) ($m['height'] ?? 0))];
        if (count($out) >= 8) { break; }
    }
    return $out;
}

// API의 트윗 하나를 저장할 모양으로 바꿔요. 지워졌거나 볼 수 없는 트윗(tombstone)은 null이에요.
function trpg_thread_tweet($t, array &$authors): ?array
{
    if (!is_array($t) || ($t['type'] ?? '') !== 'status') { return null; }
    $id = (string) ($t['id'] ?? '');
    $user = is_array($t['author'] ?? null) ? $t['author'] : [];
    $handle = trpg_thread_handle($user['screen_name'] ?? '');
    if (!preg_match('/^\d{2,20}$/D', $id) || $handle === '') { return null; }
    $authors[$handle] = ['name' => trpg_thread_text($user['name'] ?? '', 100), 'avatar' => trpg_thread_img($user['avatar_url'] ?? '')];
    $out = ['id' => $id, 'author' => $handle, 'at' => max(0, (int) ($t['created_timestamp'] ?? 0)),
        'text' => trpg_thread_text($t['text'] ?? '', 30000), 'media' => trpg_thread_media_list($t['media'] ?? null)];
    $q = $t['quote'] ?? null;
    if (is_array($q) && ($q['type'] ?? '') === 'status') {
        $who = is_array($q['author'] ?? null) ? $q['author'] : [];
        $qh = trpg_thread_handle($who['screen_name'] ?? '');
        $qid = (string) ($q['id'] ?? '');
        if ($qh !== '' && preg_match('/^\d{2,20}$/D', $qid)) {
            $out['quote'] = ['id' => $qid, 'author' => $qh, 'name' => trpg_thread_text($who['name'] ?? '', 100),
                'text' => trpg_thread_text($q['text'] ?? '', 30000), 'media' => trpg_thread_media_list($q['media'] ?? null)];
        }
    }
    return $out;
}

// 타래 전체를 읽어요. 긴 타래는 한 번에 다 오지 않을 수 있어서, 마지막 트윗부터 새 트윗이 없을 때까지 이어서 읽어요.
function trpg_thread_fetch(string $id): array
{
    @set_time_limit(180);
    $tweets = []; $authors = []; $next = $id;
    for ($page = 0; $page < TRPG_THREAD_PAGES; $page++) {
        list($code, $raw) = trpg_thread_http('https://api.fxtwitter.com/2/thread/' . $next, 8 * 1024 * 1024, 25);
        $j = json_decode($raw, true);
        if ($code !== 200 || !is_array($j)) {
            if ($tweets) { break; }                 // 앞부분은 읽었으니 읽은 데까지 저장해요
            if ($code === 401 || $code === 403) { fail('비공개 계정이거나 볼 수 없는 트윗이에요.', 422); }
            if ($code === 404) { fail('트윗을 찾을 수 없어요. 삭제됐거나 비공개일 수 있어요.', 422); }
            if ($code === 429) { fail('요청이 많아 잠시 막혔어요. 몇 분 뒤에 다시 시도해 주세요.', 502); }
            error_log('[trpg_thread] HTTP ' . $code);
            fail('타래를 가져오는 서버(FxTwitter)에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.', 502);
        }
        $before = count($tweets);
        $rows = is_array($j['thread'] ?? null) && $j['thread'] ? $j['thread'] : [$j['status'] ?? null];
        foreach ($rows as $t) {
            $clean = trpg_thread_tweet($t, $authors);
            if ($clean !== null && count($tweets) < TRPG_THREAD_TWEETS) { $tweets['t' . $clean['id']] = $clean; }
        }
        if (!$tweets) { fail('볼 수 있는 트윗이 없어요. 삭제됐거나 비공개일 수 있어요.', 422); }
        $last = end($tweets)['id'];
        if (count($tweets) === $before || count($rows) < 2 || $last === $next || count($tweets) >= TRPG_THREAD_TWEETS) { break; }
        $next = $last;
    }
    return ['tweets' => trpg_thread_sort(array_values($tweets)), 'authors' => $authors];
}

// 트윗 번호는 시간 순서라 번호로 정렬해요(32비트 PHP에서도 맞게 글자로 비교).
function trpg_thread_sort(array $tweets): array
{
    usort($tweets, function ($a, $b) { return strlen($a['id']) - strlen($b['id']) ?: strcmp($a['id'], $b['id']); });
    return $tweets;
}

// 타래 안의 모든 이미지 칸(프로필·첨부·인용 첨부)에 함수를 적용해요.
function trpg_thread_each_image(array &$data, callable $fn): void
{
    foreach ($data['authors'] as &$a) { if (($a['avatar'] ?? '') !== '') { $fn($a, 'avatar'); } }
    unset($a);
    foreach ($data['tweets'] as &$t) {
        foreach ($t['media'] as &$m) { $fn($m, 'src'); }
        unset($m);
        if (isset($t['quote'])) { foreach ($t['quote']['media'] as &$m) { $fn($m, 'src'); } unset($m); }
    }
    unset($t);
}

// 다시 가져오기: 새 내용으로 바꾸되, 그새 X에서 지워진 트윗과 이미 저장한 이미지 사본은 남겨요.
function trpg_thread_merge(array $old, array $new): array
{
    $known = [];
    trpg_thread_each_image($old, function ($slot, $key) use (&$known) { $known[$slot[$key]] = ['file' => $slot['file'] ?? '', 'gone' => !empty($slot['gone'])]; });
    $map = [];
    foreach ($old['tweets'] as $t) { $map['t' . $t['id']] = $t; }
    foreach ($new['tweets'] as $t) { $map['t' . $t['id']] = $t; }
    $authors = $new['authors'] + $old['authors'];
    foreach ($authors as $handle => &$a) {        // 새 프로필을 아직 저장하지 않았으면 저장해 둔 예전 프로필을 계속 써요
        if (isset($old['authors'][$handle]['file']) && ($known[$a['avatar']]['file'] ?? '') === '') { $a = ['name' => $a['name']] + $old['authors'][$handle]; }
    }
    unset($a);
    $data = ['tweets' => trpg_thread_sort(array_values($map)), 'authors' => $authors];
    trpg_thread_each_image($data, function (&$slot, $key) use ($known) {
        $k = $known[$slot[$key]] ?? null;
        if ($k && $k['file'] !== '') { $slot['file'] = $k['file']; }
        if ($k && $k['gone']) { $slot['gone'] = true; }
    });
    return $data;
}

function trpg_thread_files(array $data): array
{
    $files = [];
    trpg_thread_each_image($data, function ($slot) use (&$files) { if (($slot['file'] ?? '') !== '') { $files[] = $slot['file']; } });
    return array_values(array_unique($files));
}

function trpg_thread_unlink(array $files): void
{
    foreach ($files as $f) {
        if (is_string($f) && preg_match('/^[a-f0-9]{32}\.(?:jpg|png|gif|webp)$/D', $f)) { @unlink(upload_dir() . '/' . $f); }
    }
}

// 글을 지우기 전에 불러요: 그 글들의 타래가 저장한 이미지 파일 목록. $where는 posts 기준 조건이에요.
function trpg_thread_post_files(PDO $pdo, string $where, array $params): array
{
    $st = $pdo->prepare("SELECT data FROM trpg_threads WHERE save_images = 1 AND post_id IN (SELECT id FROM posts WHERE $where)");
    $st->execute($params);
    $files = [];
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $raw) { $files = array_merge($files, trpg_thread_files(trpg_thread_decode((string) $raw))); }
    return $files;
}

function trpg_thread_decode(string $raw): array
{
    $d = json_decode($raw, true);
    return ['tweets' => is_array($d['tweets'] ?? null) ? $d['tweets'] : [], 'authors' => is_array($d['authors'] ?? null) ? $d['authors'] : []];
}

function trpg_thread_encode(array $data): string
{
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    if ($json === false) { fail('타래 내용을 저장할 수 없어요.', 500); }
    return $json;
}

// 아직 저장하지 않은 이미지 수
function trpg_thread_left(array $data): int
{
    $seen = [];
    trpg_thread_each_image($data, function ($slot, $key) use (&$seen) { if (($slot['file'] ?? '') === '' && empty($slot['gone'])) { $seen[$slot[$key]] = 1; } });
    return count($seen);
}

// 화면에 보낼 모양: 저장한 이미지는 내 홈페이지 주소로 바꿔요.
function trpg_thread_present(array $row): array
{
    $data = trpg_thread_decode((string) $row['data']);
    $save = !empty($row['save_images']);
    $left = trpg_thread_left($data);
    trpg_thread_each_image($data, function (&$slot, $key) {
        if (($slot['file'] ?? '') !== '') { $slot[$key] = '../uploads/' . $slot['file']; unset($slot['gone']); }
        unset($slot['file']);
    });
    return ['id' => (int) $row['id'], 'url' => (string) $row['url'], 'save_images' => $save, 'images_left' => $save ? $left : 0,
        'fetched_at' => (string) $row['fetched_at'], 'tweets' => $data['tweets'], 'authors' => (object) $data['authors']];
}

function route_trpg_threads(): void
{
    $id = (int) ($_GET['id'] ?? 0);
    trpg_review_parent($id);              // 없는 글·잠긴 글이면 여기서 끝나요
    $st = db()->prepare('SELECT id, url, save_images, data, fetched_at FROM trpg_threads WHERE post_id = ? ORDER BY id');
    $st->execute([$id]);
    ok(array_map('trpg_thread_present', $st->fetchAll()));
}

// 관리자 요청의 타래 한 줄. 지금 게시판의 글에 달린 타래만 돌려줘요.
function trpg_thread_row(int $id): array
{
    $board = instance('board');
    $st = db()->prepare('SELECT t.* FROM trpg_threads t JOIN posts p ON p.id = t.post_id WHERE t.id = ? AND p.board_id = ?');
    $st->execute([$id, $board['id']]);
    $row = $st->fetch();
    if (!$row) { fail('타래를 찾을 수 없어요.', 404); }
    return $row;
}

function route_trpg_thread_add(): void
{
    require_admin();
    $in = json_body();
    $post = (int) ($in['post_id'] ?? 0);
    trpg_review_parent($post);
    $tweet = trpg_tweet_id($in['url'] ?? '');
    $pdo = db();
    $st = $pdo->prepare('SELECT root_id, data FROM trpg_threads WHERE post_id = ?');
    $st->execute([$post]);
    $rows = $st->fetchAll();
    if (count($rows) >= TRPG_THREAD_MAX) { fail('타래는 글 하나에 ' . TRPG_THREAD_MAX . '개까지 달 수 있어요.'); }
    $data = trpg_thread_fetch($tweet);
    $root = $data['tweets'][0];
    foreach ($rows as $r) { if ($r['root_id'] === $root['id']) { fail('이미 추가한 타래예요. 새 트윗은 「다시 가져오기」로 불러올 수 있어요.', 409); } }
    $pdo->prepare('INSERT INTO trpg_threads (post_id, root_id, url, save_images, data, fetched_at) VALUES (?, ?, ?, ?, ?, ?)')
        ->execute([$post, $root['id'], 'https://x.com/' . $root['author'] . '/status/' . $root['id'], !empty($in['save_images']) ? 1 : 0, trpg_thread_encode($data), date('Y-m-d H:i:s')]);
    ok(['id' => (int) $pdo->lastInsertId(), 'tweets' => count($data['tweets'])]);
}

function route_trpg_thread_refresh(): void
{
    require_admin();
    $row = trpg_thread_row((int) (json_body()['id'] ?? 0));
    $old = trpg_thread_decode((string) $row['data']);
    $last = $old['tweets'] ? end($old['tweets'])['id'] : $row['root_id'];
    $new = trpg_thread_fetch((string) $row['root_id']);
    $ids = array_column($new['tweets'], 'id');
    $data = trpg_thread_merge($old, $new);
    db()->prepare('UPDATE trpg_threads SET data = ?, fetched_at = ? WHERE id = ?')->execute([trpg_thread_encode($data), date('Y-m-d H:i:s'), $row['id']]);
    trpg_thread_unlink(array_diff(trpg_thread_files($old), trpg_thread_files($data)));
    ok(['id' => (int) $row['id'], 'added' => count($data['tweets']) - count($old['tweets']), 'last_seen' => in_array($last, $ids, true)]);
}

// 이미지를 몇 장씩 내 홈페이지에 저장해요. 화면이 left가 0이 될 때까지 되풀이해서 불러요.
function route_trpg_thread_media(): void
{
    require_admin();
    $row = trpg_thread_row((int) (json_body()['id'] ?? 0));
    $data = trpg_thread_decode((string) $row['data']);
    $todo = [];
    trpg_thread_each_image($data, function ($slot, $key) use (&$todo) { if (($slot['file'] ?? '') === '' && empty($slot['gone'])) { $todo[$slot[$key]] = 1; } });
    $done = []; $gone = []; $failed = 0;
    foreach (array_slice(array_keys($todo), 0, TRPG_THREAD_MEDIA_BATCH) as $src) {
        if (trpg_thread_img($src) === '') { $gone[$src] = 1; continue; }
        list($code, $bytes) = trpg_thread_http($src, 10 * 1024 * 1024, 15);
        if ($code === 404 || $code === 410) { $gone[$src] = 1; continue; }      // X에서 이미 지워진 이미지
        $info = $code === 200 ? @getimagesizefromstring($bytes) : false;
        $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/gif' => 'gif', 'image/webp' => 'webp'][$info['mime'] ?? ''] ?? '';
        if ($ext === '') { $failed++; continue; }
        $name = bin2hex(random_bytes(16)) . '.' . $ext;
        if (@file_put_contents(upload_dir() . '/' . $name, $bytes, LOCK_EX) !== strlen($bytes)) {
            @unlink(upload_dir() . '/' . $name);
            trpg_thread_unlink($done);
            fail('이미지를 저장하지 못했어요. uploads 폴더 쓰기 권한과 남은 용량을 확인해 주세요.', 500);
        }
        $done[$src] = $name;
    }
    trpg_thread_each_image($data, function (&$slot, $key) use ($done, $gone) {
        if (isset($done[$slot[$key]])) { $slot['file'] = $done[$slot[$key]]; }
        elseif (isset($gone[$slot[$key]]) && ($slot['file'] ?? '') === '') { $slot['gone'] = true; }
    });
    try { db()->prepare('UPDATE trpg_threads SET save_images = 1, data = ? WHERE id = ?')->execute([trpg_thread_encode($data), $row['id']]); }
    catch (Throwable $e) { trpg_thread_unlink($done); throw $e; }
    ok(['saved' => count($done), 'gone' => count($gone), 'failed' => $failed, 'left' => trpg_thread_left($data)]);
}

function route_trpg_thread_delete(): void
{
    require_admin();
    $row = trpg_thread_row((int) (json_body()['id'] ?? 0));
    db()->prepare('DELETE FROM trpg_threads WHERE id = ?')->execute([$row['id']]);
    trpg_thread_unlink(trpg_thread_files(trpg_thread_decode((string) $row['data'])));
    ok(['id' => (int) $row['id']]);
}
