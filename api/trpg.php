<?php
// TRPG 세션 로그 스킨 API: 메타데이터 저장, 목록/단건, 비밀번호 열람, 썸네일 외부 호스팅 업로드. PHP 7.4 호환.
declare(strict_types=1);

const TRPG_LIST_LIMIT = 500;
const TRPG_BODY_MAX = 12 * 1024 * 1024;     // 가져오기로 이어 붙인 로그의 최대 크기와 같아요
const TRPG_REQ_MAX = 26 * 1024 * 1024;      // JSON 이스케이프(따옴표·줄바꿈) 여유분 포함

function post_locked(string $hash, int $id): bool
{
    return $hash !== '' && !is_admin() && empty($_SESSION['unlocked'][$id]);
}

function trpg_clean(array $in, string $key, int $max): string
{
    $v = $in[$key] ?? '';
    if (!is_string($v)) { fail('입력 형식이 올바르지 않아요.'); }
    $v = trim((string) preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $v));
    if (mb_strlen($v, 'UTF-8') > $max) { fail("글자 수 제한을 넘었어요. (최대 {$max}자)"); }
    return $v;
}

function trpg_date(string $v, string $label): string
{
    if ($v === '') { return ''; }
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $v, $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
        fail("$label 형식이 올바르지 않아요.");
    }
    return $v;
}

function trpg_url(string $v, string $label): string
{
    if ($v === '') { return ''; }
    if (strlen($v) > 2048 || !preg_match('#^https?://[^\s<>"\']+$#iD', $v)) { fail("$label 주소는 http(s)로 시작해야 해요."); }
    return $v;
}

function trpg_thumb(string $v): string
{
    if ($v === '') { return ''; }
    if (preg_match('#^\.\./uploads/[a-f0-9]{32}\.(jpg|png|gif|webp)$#D', $v)) { return $v; }
    return trpg_url($v, '썸네일');
}

// 썸네일에서 보일 위치 "가로%,세로%,확대%". 빈 값이면 가운데·100%예요.
function trpg_thumb_pos($v, string $thumb): string
{
    if ($thumb === '' || $v === null || $v === '') { return ''; }
    if (!is_string($v) || !preg_match('/^(\d{1,3}),(\d{1,3}),(\d{3})$/D', $v, $m) || (int) $m[1] > 100 || (int) $m[2] > 100 || (int) $m[3] < 100 || (int) $m[3] > 300) {
        fail('썸네일 위치 값이 올바르지 않아요.');
    }
    $pos = (int) $m[1] . ',' . (int) $m[2] . ',' . (int) $m[3];
    return $pos === '50,50,100' ? '' : $pos;
}

// 나중에 생긴 칸(썸네일 위치 thumb_pos, 카피라이트 credits)이 없던 DB면 한 번만 추가해요.
function trpg_pos_ensure(PDO $pdo): void
{
    $need = [['posts', 'thumb_pos', "VARCHAR(16) NOT NULL DEFAULT ''"], ['posts', 'credits', 'TEXT NULL'], ['trpg_campaigns', 'thumb_pos', "VARCHAR(16) NOT NULL DEFAULT ''"]];
    try { $pdo->query('SELECT thumb_pos, credits FROM posts LIMIT 1')->fetchAll(); $pdo->query('SELECT thumb_pos FROM trpg_campaigns LIMIT 1')->fetchAll(); return; } catch (PDOException $e) { /* 아래에서 추가 */ }
    foreach ($need as [$table, $col, $type]) {
        try { $pdo->query("SELECT $col FROM $table LIMIT 1")->fetchAll(); continue; } catch (PDOException $e) { /* 아래에서 추가 */ }
        try { $pdo->exec("ALTER TABLE $table ADD COLUMN $col $type"); }
        catch (PDOException $e) { $pdo->query("SELECT $col FROM $table LIMIT 1")->fetchAll(); }   // 동시에 들어온 다른 요청이 먼저 추가했으면 괜찮아요
    }
}

// 스포일러 제목은 관리자 외에 글자(공백 제외)를 ■로 바꿔서 내보내요.
function spoiler_title(string $title, $flag): string
{
    return !empty($flag) && !is_admin() ? (string) preg_replace('/\S/u', '■', $title) : $title;
}

// 목록용 공개 필드. 비밀번호 글도 목록에선 일반 글처럼 보여요.
function trpg_public(array $r): array
{
    $locked = post_locked((string) $r['pw_hash'], (int) $r['id']);
    $out = ['id' => (int) $r['id'], 'title' => spoiler_title((string) $r['title'], $r['spoiler']), 'spoiler' => !empty($r['spoiler']), 'spoiler_thumb' => !empty($r['spoiler_thumb']), 'spoiler_syn' => !empty($r['spoiler_syn']), 'rule' => $r['rule'], 'campaign' => $r['campaign'], 'ep_no' => (int) $r['ep_no'],
        'date_start' => $r['date_start'], 'date_end' => $r['date_end'], 'views' => (int) $r['views'],
        'created_at' => $r['created_at'], 'locked' => $locked, 'has_password' => (string) $r['pw_hash'] !== ''];
    foreach (['writer', 'gm', 'pcs', 'thumb', 'thumb_pos', 'synopsis'] as $k) { $out[$k] = $r[$k]; }
    // 개요 스포일러면 글자만 ■로 바꿔서 보내요(줄바꿈 유지 → 화면에서 블러). 썸네일은 그대로 보내고 화면에서 블러해요.
    if (!empty($r['spoiler_syn']) && !is_admin()) { $out['synopsis'] = (string) preg_replace('/\S/u', '■', (string) $out['synopsis']); }
    $out['pcs'] = $out['pcs'] === '' ? [] : array_values(array_filter(explode("\n", $out['pcs']), 'strlen'));
    return $out;
}

function route_trpg_posts(): void
{
    $board = instance('board');
    trpg_pos_ensure(db());
    $st = db()->prepare('SELECT id, title, spoiler, spoiler_thumb, spoiler_syn, synopsis, rule, campaign, ep_no, writer, gm, pcs, date_start, date_end, thumb, thumb_pos, views, created_at, pw_hash
        FROM posts WHERE board_id = ? ORDER BY id DESC LIMIT ' . TRPG_LIST_LIMIT);
    $st->execute([$board['id']]);
    ok(array_map('trpg_public', $st->fetchAll()));
}

// ------------------------------------------------------------ 본문 저장 위치
// 코드로 입력한 본문은 DB(posts.body)에, 파일로 첨부한 본문은 data/trpg-body/에 파일로만 저장해요(posts.file에 파일 이름, body는 빈칸).
// 닷홈 같은 공용 DB는 몇 MB짜리 본문을 읽을 때 10초 넘게 멈추기도 해서 큰 로그는 파일 첨부가 빨라요.
// data/는 웹에서 못 열고, 잠금 확인은 항상 PHP가 먼저 해요.
function trpg_body_dir(): string { return dirname(__DIR__) . '/data/trpg-body'; }

function trpg_body_is_file($name): bool
{
    return is_string($name) && preg_match('/^trpg-[a-f0-9]{32}\.(gz|html)$/D', $name) === 1;
}

// 새 파일을 만들고 이름을 돌려줘요. DB에 사본이 없으니 저장에 실패하면 글도 저장하지 않아요.
function trpg_body_store(string $body): string
{
    $dir = trpg_body_dir();
    if (!is_dir($dir) && !@mkdir($dir, 0755) && !is_dir($dir)) { fail('본문 파일을 둘 폴더를 만들지 못했어요. data 폴더 쓰기 권한을 확인해 주세요.', 500); }
    $gz = function_exists('gzencode') && function_exists('gzdecode') ? gzencode($body, 6) : false;
    $bytes = $gz !== false ? $gz : $body;
    $name = 'trpg-' . bin2hex(random_bytes(16)) . ($gz !== false ? '.gz' : '.html');
    if (@file_put_contents($dir . '/' . $name, $bytes, LOCK_EX) !== strlen($bytes)) {
        @unlink($dir . '/' . $name);
        fail('본문 파일을 저장하지 못했어요. data 폴더 쓰기 권한과 남은 용량을 확인해 주세요.', 500);
    }
    return $name;
}

function trpg_body_load(string $name): ?string
{
    $path = trpg_body_dir() . '/' . $name;
    $raw = trpg_body_is_file($name) && is_file($path) ? @file_get_contents($path) : false;
    if ($raw !== false && substr($name, -3) === '.gz') { $raw = function_exists('gzdecode') ? @gzdecode($raw) : false; }
    return $raw === false ? null : $raw;
}

function trpg_body_drop($name): void
{
    if (trpg_body_is_file($name)) { @unlink(trpg_body_dir() . '/' . $name); }
}

function trpg_body_drop_all(): void
{
    foreach (glob(trpg_body_dir() . '/trpg-*') ?: [] as $f) { @unlink($f); }
}

function route_trpg_post(): void
{
    $board = instance('board');
    $id = (int) ($_GET['id'] ?? 0);
    $pdo = db();
    trpg_pos_ensure($pdo);
    $st = $pdo->prepare('SELECT id, title, spoiler, spoiler_thumb, spoiler_syn, synopsis, file, rule, campaign, ep_no, writer, gm, pcs, date_start, date_end, thumb, thumb_pos, credits, session_url, views, created_at, updated_at, pw_hash, pw_plain
        FROM posts WHERE id = ? AND board_id = ?');
    $st->execute([$id, $board['id']]);
    $row = $st->fetch();
    if (!$row) { fail('글을 찾을 수 없어요.', 404); }
    $out = trpg_public($row);
    if ($out['locked']) { ok($out); }                   // 잠긴 글은 큰 본문을 아예 읽지 않아요.
    if (!is_admin() && empty($_SESSION['seen'][$id])) {
        $_SESSION['seen'][$id] = true;
        $pdo->prepare('UPDATE posts SET views = views + 1 WHERE id = ?')->execute([$id]);
        $out['views']++;
    }
    $out['title'] = $row['title'];                      // 열람 가능한 글은 원제를 보내고, 화면이 클릭 전까지 가려요.
    $out['synopsis'] = $row['synopsis'];                // 개요도 같아요(상세에서 제목을 누르면 함께 보여요).
    if (session_status() === PHP_SESSION_ACTIVE) { session_write_close(); }   // 본문을 읽는 동안 같은 사람의 다른 요청이 기다리지 않게 해요.
    if (trpg_body_is_file($row['file'])) {
        $body = trpg_body_load($row['file']);
        $out['body_src'] = 'file';
        $out['body_missing'] = $body === null;
        $out['body'] = (string) $body;
    } else {
        $st = $pdo->prepare('SELECT body FROM posts WHERE id = ? AND board_id = ?');
        $st->execute([$id, $board['id']]);
        $out['body_src'] = 'code';
        $out['body'] = (string) $st->fetchColumn();
    }
    $out['session_url'] = $row['session_url'];
    $out['credits'] = (string) $row['credits'];
    $out['updated_at'] = $row['updated_at'];
    if (is_admin()) { $out['password'] = (string) $row['pw_plain']; }   // 관리자 편집폼에만 현재 비밀번호를 보여요.
    ok($out);
}

function route_trpg_unlock(): void
{
    $board = instance('board');
    $in = json_body();
    $id = filter_var($in['id'] ?? null, FILTER_VALIDATE_INT);
    $pw = $in['password'] ?? '';
    if (!$id || $id < 1 || !is_string($pw) || strlen($pw) > 72) { fail('입력을 확인해 주세요.'); }
    comment_limit('post_unlock_rate', 10);
    $st = db()->prepare('SELECT pw_hash FROM posts WHERE id = ? AND board_id = ?');
    $st->execute([$id, $board['id']]);
    $hash = $st->fetchColumn();
    if ($hash === false) { fail('글을 찾을 수 없어요.', 404); }
    if ($hash !== '' && !password_verify($pw, (string) $hash)) { usleep(300000); fail('비밀번호가 맞지 않아요.', 403); }
    $_SESSION['unlocked'][$id] = true;
    ok(['id' => $id]);
}

// 예전 trpg-editor.js 호환용 이름. 실제 처리는 lib.php의 공용 조각 업로드가 해요.
function trpg_chunk_path(string $up): string { return upload_chunk_path($up); }
function route_trpg_chunk(): void { route_upload_chunk(); }

function route_trpg_save(): void
{
    $board = instance('board');
    require_admin();
    $in = json_body(TRPG_REQ_MAX);   // 가져온 큰 로그(최대 12MB)도 다시 저장할 수 있게 요청 한도를 넉넉히 둬요.
    $id = (int) ($in['id'] ?? 0);
    $title = trpg_clean($in, 'title', 200);
    $rule = trpg_clean($in, 'rule', 40);
    if ($title === '') { fail('시나리오 명을 입력해 주세요.'); }
    if ($rule === '') { fail('룰 종류를 입력해 주세요.'); }
    $campaign = !empty($in['is_campaign']) ? trpg_clean($in, 'campaign', 80) : '';
    if (!empty($in['is_campaign']) && $campaign === '') { fail('캠페인 이름을 입력해 주세요.'); }
    $pcs = [];
    foreach ((is_array($in['pcs'] ?? null) ? $in['pcs'] : []) as $name) {
        $name = is_string($name) ? trim(str_replace(["\n", "\r"], ' ', $name)) : '';
        if ($name !== '') { $pcs[] = mb_substr($name, 0, 40, 'UTF-8'); }
    }
    $pcs = implode("\n", array_slice(array_values(array_unique($pcs)), 0, 12));
    $start = trpg_date(trpg_clean($in, 'date_start', 10), '시작 날짜');
    $end = trpg_date(trpg_clean($in, 'date_end', 10), '종료 날짜');
    if ($end !== '' && ($start === '' || $end < $start)) { fail('종료 날짜는 시작 날짜 이후여야 해요.'); }
    $body = $in['body'] ?? '';
    // 웹방화벽·요청 크기 제한(닷홈 등) 대응: 본문은 gzip+base64로 오고, 크면 trpg_chunk로 미리 나눠 올린 뒤 upload id만 와요.
    if (isset($in['body_upload'])) {
        $path = trpg_chunk_path((string) $in['body_upload']);
        $b64 = is_file($path) ? file_get_contents($path) : false;
        @unlink($path);
        if ($b64 === false) { fail('나눠 올린 본문을 찾을 수 없어요. 다시 저장해 주세요.'); }
        $in['body_b64'] = $b64;
    }
    if (isset($in['body_b64'])) {
        $body = is_string($in['body_b64']) ? base64_decode($in['body_b64'], true) : false;
        if ($body !== false && !empty($in['body_gz'])) {
            if (!function_exists('gzdecode')) { fail('서버에 zlib 확장이 없어 압축 본문을 풀 수 없어요.'); }
            $body = @gzdecode($body, TRPG_BODY_MAX + 1);
        }
        if ($body === false || !mb_check_encoding($body, 'UTF-8')) { fail('본문 형식이 올바르지 않아요.'); }
    }
    if (!is_string($body)) { fail('본문 형식이 올바르지 않아요.'); }
    if (strlen($body) > TRPG_BODY_MAX) { fail('본문이 너무 커요. (최대 12MB)', 413); }
    $spoiler = !empty($in['spoiler']) ? 1 : 0;                  // 시나리오 명
    $spoilerThumb = !empty($in['spoiler_thumb']) ? 1 : 0;
    $spoilerSyn = !empty($in['spoiler_syn']) ? 1 : 0;
    $synopsis = trpg_clean($in, 'synopsis', 1500);
    $epNo = $campaign === '' ? 0 : max(0, min(9999, (int) ($in['ep_no'] ?? 0)));   // 캠페인 글만. 0이면 날짜 순서로 번호를 매겨요.
    $asFile = ($in['body_src'] ?? '') === 'file';               // 파일 첨부 탭으로 저장한 글
    $thumb = trpg_thumb(trpg_clean($in, 'thumb', 2048));
    $thumbPos = trpg_thumb_pos($in['thumb_pos'] ?? '', $thumb);
    $credits = array_key_exists('credits', $in) ? trpg_clean($in, 'credits', 6000) : null;   // 카피라이트(선택). 한 줄에 '무엇 | 작가 | 링크'. 예전 편집기가 안 보내면 있던 내용을 그대로 둬요.
    $vals = [$title, $asFile ? '' : $body, $rule, $campaign, trpg_clean($in, 'writer', 80), trpg_clean($in, 'gm', 80), $pcs,
        $start, $end, $thumb, $thumbPos, trpg_url(trpg_clean($in, 'session_url', 2048), '세션룸'), $epNo];

    $pdo = db();
    trpg_pos_ensure($pdo);
    trpg_rule_ensure($pdo, (int) $board['id'], $rule);
    $now = date('Y-m-d H:i:s');
    $pw = $in['password'] ?? '';
    if (!is_string($pw) || strlen($pw) > 72 || strpos($pw, "\0") !== false) { fail('비밀번호는 72바이트 이하로 입력해 주세요.'); }
    if ($id > 0) {
        $st = $pdo->prepare('SELECT pw_hash, pw_plain, file, credits FROM posts WHERE id = ? AND board_id = ?');
        $st->execute([$id, $board['id']]);
        $old = $st->fetch();
        if (!$old) { fail('글을 찾을 수 없어요.', 404); }
        if ($pw !== '') { $hash = password_hash($pw, PASSWORD_DEFAULT); $plain = $pw; }
        elseif (!empty($in['clear_password'])) { $hash = ''; $plain = ''; }
        else { $hash = (string) $old['pw_hash']; $plain = (string) $old['pw_plain']; }
        $file = $asFile ? trpg_body_store($body) : null;
        try {
            $pdo->prepare("UPDATE posts SET kind='html', file=?, title=?, body=?, rule=?, campaign=?, writer=?, gm=?, pcs=?, date_start=?, date_end=?,
            thumb=?, thumb_pos=?, session_url=?, ep_no=?, credits=?, synopsis=?, spoiler=?, spoiler_thumb=?, spoiler_syn=?, pw_hash=?, pw_plain=?, updated_at=? WHERE id=? AND board_id=?")
                ->execute(array_merge([$file], $vals, [$credits ?? (string) $old['credits'], $synopsis, $spoiler, $spoilerThumb, $spoilerSyn, $hash, $plain, $now, $id, $board['id']]));
        } catch (Throwable $e) { trpg_body_drop($file); throw $e; }
        trpg_body_drop($old['file']);                          // 바뀐 뒤에 옛 본문 파일을 지워요.
    } else {
        $hash = $pw !== '' ? password_hash($pw, PASSWORD_DEFAULT) : '';
        $plain = $pw;
        $file = $asFile ? trpg_body_store($body) : null;
        try {
            $pdo->prepare("INSERT INTO posts (kind, file, views, title, body, rule, campaign, writer, gm, pcs, date_start, date_end, thumb, thumb_pos, session_url, ep_no, credits, synopsis, spoiler, spoiler_thumb, spoiler_syn, pw_hash, pw_plain, created_at, updated_at, board_id)
            VALUES ('html', ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                ->execute(array_merge([$file], $vals, [$credits ?? '', $synopsis, $spoiler, $spoilerThumb, $spoilerSyn, $hash, $plain, $now, $now, $board['id']]));
        } catch (Throwable $e) { trpg_body_drop($file); throw $e; }
        $id = (int) $pdo->lastInsertId();
    }
    ok(['id' => $id]);
}

// 캠페인 설정(대표 썸네일·소개). 캠페인 이름이 같은 글을 묶는 기준이라 이름으로 저장해요.
function route_trpg_campaigns(): void
{
    $board = instance('board');
    trpg_pos_ensure(db());
    $st = db()->prepare('SELECT name, thumb, thumb_pos, synopsis FROM trpg_campaigns WHERE board_id = ?');
    $st->execute([$board['id']]);
    ok($st->fetchAll());
}

function route_trpg_campaign_save(): void
{
    $board = instance('board');
    require_admin();
    $in = json_body();
    $name = trpg_clean($in, 'name', 80);
    if ($name === '') { fail('캠페인 이름이 없어요.'); }
    $thumb = trpg_thumb(trpg_clean($in, 'thumb', 2048));
    $thumbPos = trpg_thumb_pos($in['thumb_pos'] ?? '', $thumb);
    $synopsis = trpg_clean($in, 'synopsis', 1500);
    $pdo = db();
    trpg_pos_ensure($pdo);
    $pdo->prepare('DELETE FROM trpg_campaigns WHERE board_id = ? AND name = ?')->execute([$board['id'], $name]);
    if ($thumb !== '' || $synopsis !== '') {      // 둘 다 비면 설정을 지우고 글에서 자동으로 고르는 예전 방식으로 돌아가요.
        $pdo->prepare('INSERT INTO trpg_campaigns (board_id, name, thumb, thumb_pos, synopsis) VALUES (?, ?, ?, ?, ?)')->execute([$board['id'], $name, $thumb, $thumbPos, $synopsis]);
    }
    ok(['name' => $name]);
}

// 이미지를 Imgur / ImgBB에 서버에서 대신 올려요. API 키는 api/config.php에만 두고 브라우저로 보내지 않아요.
function route_thumb_upload(): void
{
    require_admin();
    $host = (string) ($_GET['host'] ?? '');
    if (!in_array($host, ['imgur', 'imgbb'], true)) { fail('올릴 곳이 올바르지 않아요.'); }
    $f = $_FILES['file'] ?? null;
    if (!$f || !is_array($f) || ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) {
        fail('업로드에 실패했어요. 파일 크기 제한을 확인해 주세요.');
    }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);
    if (!in_array($mime, ['image/jpeg', 'image/png', 'image/gif', 'image/webp'], true) || @getimagesize($f['tmp_name']) === false) {
        fail('JPG, PNG, GIF, WEBP 이미지만 올릴 수 있어요.', 415);
    }
    if ((int) $f['size'] > (int) cfg('max_img', 5 * 1024 * 1024)) { fail('이미지가 너무 커요.', 413); }
    ok(['url' => image_host_upload($host, (string) file_get_contents($f['tmp_name']))]);
}

// 이미지 바이트를 Imgur/ImgBB에 올리고 https 주소를 돌려줘요. 실패하면 fail()로 끝내요.
function image_host_upload(string $host, string $bytes): string
{
    $cfgKey = $host === 'imgur' ? 'imgur_client_id' : 'imgbb_key';
    $label = $host === 'imgur' ? 'IMGUR' : 'IMGBB';
    $key = api_key($cfgKey);
    if ($key === '') { fail("$label API 키가 아직 없어요. 관리자 → 사이트 설정 → API 키에서 등록해 주세요.", 501); }
    if (!function_exists('curl_init')) { fail('서버에 cURL이 없어 외부 업로드를 쓸 수 없어요.', 501); }
    $b64 = base64_encode($bytes);
    $ch = curl_init($host === 'imgur' ? 'https://api.imgur.com/3/image' : 'https://api.imgbb.com/1/upload?key=' . rawurlencode($key));
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 40, CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_POSTFIELDS => ['image' => $b64],
        CURLOPT_HTTPHEADER => $host === 'imgur' ? ['Authorization: Client-ID ' . $key] : []]);
    $raw = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $j = is_string($raw) ? json_decode($raw, true) : null;
    $url = $host === 'imgur' ? ($j['data']['link'] ?? '') : ($j['data']['url'] ?? '');
    if ($code < 200 || $code >= 300 || !is_string($url) || strncmp($url, 'https://', 8) !== 0) {
        error_log("[thumb_upload] $host HTTP $code");
        fail("$label 업로드에 실패했어요. API 키와 네트워크를 확인해 주세요.", 502);
    }
    return $url;
}

// ---------------------------------------------------------------- 룰 종류(게시판별 목록)
function trpg_rule_name(string $v): string
{
    $v = trim((string) preg_replace('/\s+/u', ' ', $v));
    if ($v === '' || mb_strlen($v, 'UTF-8') > 40) { fail('룰 이름은 1~40자로 입력해 주세요.'); }
    return $v;
}

function trpg_rule_ensure(PDO $pdo, int $boardId, string $name): bool
{
    $st = $pdo->prepare('SELECT id FROM trpg_rules WHERE board_id = ? AND name = ?');
    $st->execute([$boardId, $name]);
    if ($st->fetch()) { return false; }
    $pos = $pdo->prepare('SELECT COALESCE(MAX(position), 0) + 1 FROM trpg_rules WHERE board_id = ?');
    $pos->execute([$boardId]);
    $pdo->prepare('INSERT INTO trpg_rules (board_id, name, position) VALUES (?, ?, ?)')->execute([$boardId, $name, (int) $pos->fetchColumn()]);
    return true;
}

function trpg_rules_list(PDO $pdo, int $boardId): array
{
    $used = $pdo->prepare("SELECT DISTINCT rule FROM posts WHERE board_id = ? AND rule <> ''");   // 기존 글의 룰도 목록에 편입
    $used->execute([$boardId]);
    foreach ($used->fetchAll(PDO::FETCH_COLUMN) as $r) { trpg_rule_ensure($pdo, $boardId, (string) $r); }
    $st = $pdo->prepare('SELECT r.id, r.name, (SELECT COUNT(*) FROM posts p WHERE p.board_id = r.board_id AND p.rule = r.name) AS uses
        FROM trpg_rules r WHERE r.board_id = ? ORDER BY r.position, r.id');
    $st->execute([$boardId]);
    return array_map(function ($r) { return ['id' => (int) $r['id'], 'name' => $r['name'], 'uses' => (int) $r['uses']]; }, $st->fetchAll());
}

function route_trpg_rules(): void
{
    $board = instance('board');
    admin_read();
    ok(trpg_rules_list(db(), (int) $board['id']));
}

// 일괄 추가: {names:[...]}  ·  이름 변경: {id, name}
function route_trpg_rule_save(): void
{
    $board = instance('board');
    require_admin();
    $in = json_body();
    $pdo = db();
    $bid = (int) $board['id'];
    if (isset($in['names']) && is_array($in['names'])) {
        $added = 0;
        foreach (array_slice($in['names'], 0, 100) as $n) {
            if (is_string($n) && trim($n) !== '' && trpg_rule_ensure($pdo, $bid, trpg_rule_name($n))) { $added++; }
        }
        ok(['added' => $added]);
    }
    $id = (int) ($in['id'] ?? 0);
    $name = trpg_rule_name((string) ($in['name'] ?? ''));
    $st = $pdo->prepare('SELECT name FROM trpg_rules WHERE id = ? AND board_id = ?');
    $st->execute([$id, $bid]);
    $old = $st->fetchColumn();
    if ($old === false) { fail('룰을 찾을 수 없어요.', 404); }
    $dup = $pdo->prepare('SELECT id FROM trpg_rules WHERE board_id = ? AND name = ? AND id <> ?');
    $dup->execute([$bid, $name, $id]);
    if ($dup->fetch()) { fail('이미 있는 룰 이름이에요.', 409); }
    $pdo->beginTransaction();
    $pdo->prepare('UPDATE trpg_rules SET name = ? WHERE id = ?')->execute([$name, $id]);
    $pdo->prepare('UPDATE posts SET rule = ? WHERE board_id = ? AND rule = ?')->execute([$name, $bid, $old]);
    $pdo->commit();
    ok(['id' => $id]);
}

function route_trpg_rule_delete(): void
{
    $board = instance('board');
    require_admin();
    $id = (int) (json_body()['id'] ?? 0);
    $pdo = db();
    $st = $pdo->prepare('SELECT name FROM trpg_rules WHERE id = ? AND board_id = ?');
    $st->execute([$id, $board['id']]);
    $name = $st->fetchColumn();
    if ($name === false) { fail('룰을 찾을 수 없어요.', 404); }
    $use = $pdo->prepare('SELECT COUNT(*) FROM posts WHERE board_id = ? AND rule = ?');
    $use->execute([$board['id'], $name]);
    if ((int) $use->fetchColumn() > 0) { fail('이 룰을 쓰는 글이 있어 삭제할 수 없어요. 글의 룰을 먼저 바꿔 주세요.', 409); }
    $pdo->prepare('DELETE FROM trpg_rules WHERE id = ?')->execute([$id]);
    ok(['id' => $id]);
}

// ------------------------------------------------------------ 세션 로그 후기 (글 하나에 딸린 별개의 글)
const TRPG_REVIEW_BODY_MAX = 200 * 1024;

// 후기를 다는 원글을 확인해요. 없는 글·꺼진 게시판·잠긴 글은 후기도 볼 수 없어요.
function trpg_review_parent(int $id): void
{
    $board = instance('board');
    $st = db()->prepare('SELECT pw_hash FROM posts WHERE id = ? AND board_id = ?');
    $st->execute([$id, $board['id']]);
    $hash = $st->fetchColumn();
    if ($hash === false || post_locked((string) $hash, $id)) { fail('원글을 찾을 수 없어요.', 404); }
}

function route_trpg_reviews(): void
{
    $id = (int) ($_GET['id'] ?? 0);
    trpg_review_parent($id);
    $st = db()->prepare('SELECT id, nick, title, body, created_at FROM trpg_reviews WHERE post_id = ? ORDER BY id DESC LIMIT 200');
    $st->execute([$id]);
    $rows = $st->fetchAll();
    foreach ($rows as &$r) { $r['id'] = (int) $r['id']; }
    unset($r);
    ok($rows);
}

function route_trpg_review_save(): void
{
    $in = json_body(TRPG_REVIEW_BODY_MAX * 2);
    foreach (['nick', 'title', 'body', 'password', 'website'] as $k) {
        if (isset($in[$k]) && !is_string($in[$k])) { fail('입력 형식이 올바르지 않아요.'); }
    }
    if (($in['website'] ?? '') !== '') { fail('자동 작성 요청은 등록할 수 없어요.'); }
    $id = filter_var($in['post_id'] ?? null, FILTER_VALIDATE_INT);
    if (!$id || $id < 1) { fail('원글 번호가 올바르지 않아요.'); }
    trpg_review_parent($id);
    $editId = filter_var($in['id'] ?? 0, FILTER_VALIDATE_INT);
    if ($editId === false || $editId < 0) { fail('후기 번호가 올바르지 않아요.'); }
    $existing = null;
    if ($editId) {
        if (is_admin()) require_admin();
        else comment_limit('comment_delete_rate', 5);
        $st = db()->prepare('SELECT password_hash FROM trpg_reviews WHERE id = ? AND post_id = ?');
        $st->execute([$editId, $id]); $existing = $st->fetchColumn();
        if ($existing === false) fail('후기를 찾을 수 없어요.', 404);
        $password = $in['password'] ?? '';
        if (!is_admin() && (!is_string($password) || strlen($password) > 72 || !password_verify($password, (string) $existing))) fail('수정 비밀번호가 맞지 않아요.', 403);
    }
    $nick = trim((string) ($in['nick'] ?? ''));
    $title = trim((string) ($in['title'] ?? ''));
    $pw = (string) ($in['password'] ?? '');
    if ($nick === '' || mb_strlen($nick, 'UTF-8') > 20) { fail('닉네임은 1~20자로 입력해 주세요.'); }
    if ($title === '' || mb_strlen($title, 'UTF-8') > 200) { fail('제목은 1~200자로 입력해 주세요.'); }
    if (!$editId && ($pw === '' || strlen($pw) > 72 || strpos($pw, "\0") !== false || trim($pw) === '')) {
        fail('삭제 비밀번호는 1자 이상, 72바이트 이하로 입력해 주세요.');
    }
    $body = sanitize_html((string) ($in['body'] ?? ''));
    if (trim(strip_tags($body, '<img><hr>')) === '') { fail('후기 내용을 입력해 주세요.'); }
    if (strlen($body) > TRPG_REVIEW_BODY_MAX) { fail('후기가 너무 길어요. (최대 200KB)', 413); }
    comment_limit('trpg_review_rate', 5);
    $pdo = db();
    if ($editId) {
        $pdo->prepare('UPDATE trpg_reviews SET nick = ?, title = ?, body = ? WHERE id = ? AND post_id = ?')->execute([$nick, $title, $body, $editId, $id]);
        ok(['id' => $editId]);
    }
    $pdo->prepare('INSERT INTO trpg_reviews (post_id, nick, title, body, password_hash, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        ->execute([$id, $nick, $title, $body, password_hash($pw, PASSWORD_DEFAULT), comment_ip(), date('Y-m-d H:i:s')]);
    ok(['id' => (int) $pdo->lastInsertId()]);
}

function route_trpg_review_delete(): void
{
    $in = json_body();
    $id = filter_var($in['id'] ?? null, FILTER_VALIDATE_INT);
    if (!$id || $id < 1) { fail('후기 번호가 올바르지 않아요.'); }
    if (is_admin()) { require_admin(); } else { comment_limit('comment_delete_rate', 5); }
    $st = db()->prepare('SELECT password_hash FROM trpg_reviews WHERE id = ?');
    $st->execute([$id]);
    $hash = $st->fetchColumn();
    if ($hash === false) { fail('후기를 찾을 수 없어요.', 404); }
    if (!is_admin()) {
        $pw = $in['password'] ?? '';
        if (!is_string($pw) || strlen($pw) > 72 || !password_verify($pw, (string) $hash)) { fail('삭제 비밀번호가 맞지 않아요.', 403); }
    }
    db()->prepare('DELETE FROM trpg_reviews WHERE id = ?')->execute([$id]);
    ok(['id' => $id]);
}
