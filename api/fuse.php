<?php
// 후세터 스킨(방명록): 스포일러 표시, 외부 이미지, 트위터 등 링크 카드용 공유 페이지와 블러 썸네일. PHP 7.4 호환.
declare(strict_types=1);

const FUSE_OG_W = 960;
const FUSE_OG_H = 504;

function fuse_flag(array $in, string $key): int
{
    $value = $in[$key] ?? false;
    if (!in_array($value, [true, false, 0, 1, '0', '1'], true)) { fail('설정 값이 올바르지 않아요.'); }
    return (int) (bool) $value;
}

// 접은 글(최대 5000자). 비어 있으면 화면에 표시되지 않아요.
function fuse_extra(array $in): string
{
    $v = $in['extra'] ?? '';
    if (!is_string($v)) { fail('접은 글 형식이 올바르지 않아요.'); }
    $clean = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', '', $v);
    if ($clean === null) { fail('접은 글을 처리하지 못했어요. 입력 내용을 확인해 주세요.'); }
    $v = trim($clean);
    if (mb_strlen($v, 'UTF-8') > 5000) { fail('접은 글은 5000자까지 쓸 수 있어요.'); }
    return $v;
}

// 비밀글 열람 비밀번호: 이 비밀번호를 아는 사람만 숨김표 안 글과 접은 글을 볼 수 있어요. 관리자는 비워 두면 관리자 전용 비밀글이 돼요.
function fuse_secret_pw(array $in): string
{
    $v = $in['secret_pw'] ?? '';
    if (!is_string($v)) { fail('비밀번호 형식이 올바르지 않아요.'); }
    if ($v === '') {
        if (is_admin()) { return ''; }
        fail('비밀글 비밀번호를 입력해 주세요.');
    }
    if (mb_strlen($v, 'UTF-8') < 1 || strlen($v) > 72) { fail('비밀글 비밀번호는 1자 이상(72바이트 이하)으로 입력해 주세요.'); }
    return password_hash($v, PASSWORD_DEFAULT);
}

// 비밀번호 비밀글 열기: 맞으면 이 세션에서 원문(숨김표 안 글·접은 글·댓글)을 볼 수 있게 하고, 원문이 담긴 글을 돌려줘요.
function route_fuse_unlock(): void
{
    $book = instance('guestbook');
    $in = json_body();
    $id = filter_var($in['id'] ?? null, FILTER_VALIDATE_INT);
    $pw = $in['password'] ?? '';
    if (!$id || $id < 1 || !is_string($pw) || $pw === '' || strlen($pw) > 72) { fail('비밀번호를 입력해 주세요.'); }
    $st = db()->prepare('SELECT id, nick, msg, created_at, is_secret, secret_pw, delete_pw, is_spoiler, ext_image, extra, LENGTH(image) AS has_image, (SELECT COUNT(*) FROM comments c WHERE c.guestbook_id=guestbook.id) AS comment_count FROM guestbook WHERE id = ? AND board_id = ?');
    $st->execute([$id, $book['id']]);
    $row = $st->fetch();
    if (!$row || empty($row['is_secret']) || (string) $row['secret_pw'] === '') { fail('글을 찾을 수 없어요.', 404); }
    if (!is_admin() && !guestbook_unlocked((int) $id)) {
        comment_limit('post_unlock_rate', 10);       // 같은 IP는 10분에 10번까지만 시도할 수 있어요
        if (!password_verify($pw, (string) $row['secret_pw'])) { usleep(300000); fail('비밀번호가 맞지 않아요.', 403); }
        $_SESSION['gb_unlocked'][(int) $id] = true;
        // 글 비밀번호로도 맞으면 작성자 본인이에요. 후세터처럼 열람 비밀번호를 따로 둔 글은 열람 비밀번호만으로는 본인이 아니에요.
        if ((string) $row['delete_pw'] !== '' && password_verify($pw, (string) $row['delete_pw'])) { $_SESSION['gb_owner'][(int) $id] = true; }
    }
    unset($row['delete_pw']);      // 해시는 응답에 넣지 않아요
    ok(activity_present($row, 'guestbook'));
}

// 외부 이미지 주소: https만 허용해요(주소창이 https인 페이지에서 섞인 콘텐츠로 막히지 않게).
function fuse_image_url(array $in): string
{
    $v = $in['image_url'] ?? '';
    if (!is_string($v)) { fail('이미지 주소 형식이 올바르지 않아요.'); }
    $v = trim($v);
    if ($v === '') { return ''; }
    if (strlen($v) > 2048 || !preg_match('#^https://[^\s<>"\']+$#iD', $v)) { fail('이미지 주소는 https://로 시작해야 해요.'); }
    return $v;
}

function fuse_public_ip(string $ip): bool
{
    return filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false;
}

// 서버가 직접 받아오는 경우(스포일러 + 외부 링크)만 쓰는 함수. 내부망 접근(SSRF)을 막고 크기·시간을 제한해요.
function fuse_fetch_image(string $url): ?string
{
    if (!function_exists('curl_init')) { return null; }
    $p = parse_url($url);
    if (!$p || ($p['scheme'] ?? '') !== 'https' || empty($p['host']) || isset($p['user']) || isset($p['pass']) || (isset($p['port']) && (int) $p['port'] !== 443)) { return null; }
    $host = (string) $p['host'];
    $ips = [];
    if (filter_var($host, FILTER_VALIDATE_IP)) { $ips = [$host]; }
    else {
        $records = @dns_get_record($host, DNS_A);
        foreach (is_array($records) ? $records : [] as $r) { if (!empty($r['ip'])) { $ips[] = $r['ip']; } }
    }
    if (!$ips) { return null; }
    foreach ($ips as $ip) { if (!fuse_public_ip($ip)) { return null; } }
    $limit = 5 * 1024 * 1024; $buf = '';
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_FOLLOWLOCATION => false, CURLOPT_TIMEOUT => 10, CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_USERAGENT => 'WakkuHome-OG/1.0',
        CURLOPT_RESOLVE => [$host . ':443:' . $ips[0]],       // 검사한 주소로만 접속(DNS 재바인딩 방지)
        CURLOPT_WRITEFUNCTION => function ($c, $chunk) use (&$buf, $limit) {
            $buf .= $chunk;
            return strlen($buf) > $limit ? 0 : strlen($chunk);
        },
    ]);
    $okc = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return $okc !== false && $code === 200 && $buf !== '' ? $buf : null;
}

function fuse_jpeg($img): string
{
    ob_start(); imagejpeg($img, null, 72); return (string) ob_get_clean();
}

// 스포일러 이미지는 48픽셀로 줄였다가 다시 키워 흐려요. 원본 내용을 알아볼 수 없는 수준이에요.
function fuse_blur_jpeg(string $bytes): ?string
{
    if (!function_exists('imagecreatefromstring')) { return null; }
    $info = @getimagesizefromstring($bytes);
    if (!$info || $info[0] < 1 || $info[1] < 1 || $info[0] * $info[1] > 16000000) { return null; }
    $src = @imagecreatefromstring($bytes);
    if (!$src) { return null; }
    $sw = imagesx($src); $sh = imagesy($src);
    $ratio = FUSE_OG_W / FUSE_OG_H;
    if ($sw / $sh > $ratio) { $cw = (int) round($sh * $ratio); $ch = $sh; $cx = (int) (($sw - $cw) / 2); $cy = 0; }
    else { $cw = $sw; $ch = (int) round($sw / $ratio); $cx = 0; $cy = (int) (($sh - $ch) / 2); }
    $small = imagecreatetruecolor(48, 25);
    imagefill($small, 0, 0, imagecolorallocate($small, 255, 255, 255));
    imagecopyresampled($small, $src, 0, 0, $cx, $cy, 48, 25, $cw, $ch);
    for ($i = 0; $i < 3; $i++) { imagefilter($small, IMG_FILTER_GAUSSIAN_BLUR); }    // 작은 상태에서 먼저 번지게 해야 경계가 부드러워요
    $out = imagecreatetruecolor(FUSE_OG_W, FUSE_OG_H);
    imagecopyresampled($out, $small, 0, 0, 0, 0, FUSE_OG_W, FUSE_OG_H, 48, 25);
    for ($i = 0; $i < 2; $i++) { imagefilter($out, IMG_FILTER_GAUSSIAN_BLUR); }
    return fuse_jpeg($out);
}

// 이미지를 읽지 못했을 때도 원본 대신 단색 카드를 써서 스포일러가 새지 않게 해요.
function fuse_placeholder_jpeg(): ?string
{
    if (!function_exists('imagecreatetruecolor')) { return null; }
    $img = imagecreatetruecolor(FUSE_OG_W, FUSE_OG_H);
    imagefill($img, 0, 0, imagecolorallocate($img, 52, 70, 112));
    return fuse_jpeg($img);
}

// 저장 직전에 호출: 스포일러 글의 공유 카드용 블러 이미지를 만들어요. 이미지가 없으면 null.
function fuse_make_thumb(?string $bytes, string $extUrl): ?string
{
    if ($bytes === null && $extUrl === '') { return null; }
    if ($bytes === null) { $bytes = fuse_fetch_image($extUrl); }
    $thumb = $bytes !== null ? fuse_blur_jpeg($bytes) : null;
    return $thumb !== null ? $thumb : fuse_placeholder_jpeg();
}

function fuse_base_url(): string
{
    $set = (string) cfg('base_url', '');
    if ($set !== '') { return rtrim($set, '/'); }
    $host = (string) ($_SERVER['HTTP_HOST'] ?? '');
    if (!preg_match('/^[A-Za-z0-9.\-]+(:\d{1,5})?$/D', $host)) { $host = 'localhost'; }
    $dir = rtrim(str_replace('\\', '/', dirname(dirname((string) ($_SERVER['SCRIPT_NAME'] ?? '/api/index.php')))), '/');
    return (!empty($_SERVER['HTTPS']) ? 'https://' : 'http://') . $host . $dir;
}

function fuse_entry(array $book, int $id): ?array
{
    $st = db()->prepare('SELECT id, nick, msg, created_at, is_secret, is_spoiler, ext_image, (image IS NOT NULL) AS has_image, (og_thumb IS NOT NULL) AS has_thumb FROM guestbook WHERE id = ? AND board_id = ?');
    $st->execute([$id, $book['id']]);
    $row = $st->fetch();
    return $row ?: null;
}

// 후세터식 숨김표: [글] → ○○○ (공백 포함, 줄바꿈 유지, 대괄호 제거). 화면(fuse.js)과 같은 규칙이에요.
function fuse_mask(string $text): string
{
    return (string) preg_replace_callback('/\[([^\[\]]+)\]/u', function ($m) {
        return implode('', array_map(function ($c) { return $c === "
" ? $c : '○'; }, preg_split('//u', $m[1], -1, PREG_SPLIT_NO_EMPTY) ?: []));
    }, $text);
}

function fuse_h(string $s): string { return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }

// 링크 카드 미리보기용 페이지. 크롤러는 메타 태그를 읽고, 사람은 곧바로 방명록 글로 이동해요.
function route_fuse_share(): void
{
    $book = instance('guestbook');
    $id = filter_var($_GET['id'] ?? null, FILTER_VALIDATE_INT);
    $row = $id && $id > 0 ? fuse_entry($book, (int) $id) : null;
    if (!$row) { fail('글을 찾을 수 없어요.', 404); }
    $base = fuse_base_url();
    $st = db()->prepare('SELECT COUNT(*) FROM guestbook WHERE board_id = ? AND id > ?');
    $st->execute([$book['id'], $id]);
    $page = intdiv((int) $st->fetchColumn(), 10) + 1;
    $target = $base . '/guestbook/index.html?book=' . rawurlencode((string) $book['slug']) . '&entry=' . (int) $id . '#/p/' . $page;
    $self = $base . '/api/index.php?r=fuse_share&book=' . rawurlencode((string) $book['slug']) . '&id=' . (int) $id;

    $secret = !empty($row['is_secret']); $spoiler = !empty($row['is_spoiler']);
    $site = (string) (json_decode((string) db()->query("SELECT value FROM settings WHERE name='site'")->fetchColumn(), true)['title'] ?? '');
    $title = $book['title'] . ($site !== '' ? ' · ' . $site : '');
    if ($secret) { $desc = '비밀글입니다.'; }
    elseif ($spoiler) { $desc = '스포일러가 포함된 글이에요.'; }
    else { $desc = trim((string) preg_replace('/\s+/u', ' ', fuse_mask((string) $row['msg']))); if (mb_strlen($desc, 'UTF-8') > 120) { $desc = mb_substr($desc, 0, 120, 'UTF-8') . '…'; } }
    if (!$secret && !$spoiler) { $title = $row['nick'] . ' · ' . $title; }
    $image = '';
    if (!$secret) {
        $mine = $base . '/api/index.php?r=fuse_og_image&book=' . rawurlencode((string) $book['slug']) . '&id=' . (int) $id;
        if ($spoiler) { $image = ($row['has_thumb'] ? $mine : ''); }             // 스포일러는 블러 이미지만 내보내요
        elseif ((string) $row['ext_image'] !== '') { $image = (string) $row['ext_image']; }
        elseif ($row['has_image']) { $image = $mine; }
    }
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
    echo '<body><a href="' . fuse_h($target) . '">' . fuse_h($book['title']) . ' 글 보기</a></body></html>';
    exit;
}

// 공유 카드 이미지: 스포일러 글은 블러본만, 일반 글은 첨부 원본을 내보내요. 비밀글은 항상 404.
function route_fuse_og_image(): void
{
    $book = instance('guestbook');
    $id = filter_var($_GET['id'] ?? null, FILTER_VALIDATE_INT);
    if (!$id || $id < 1) { fail('이미지를 찾을 수 없어요.', 404); }
    $st = db()->prepare('SELECT is_secret, secret_pw, is_spoiler, image, image_mime, og_thumb FROM guestbook WHERE id = ? AND board_id = ?');
    $st->execute([$id, $book['id']]);
    $row = $st->fetch();
    $secret = $row && !empty($row['is_secret']);
    // 비밀글은 관리자나 비밀번호를 맞힌 세션만 볼 수 있어요(공유 카드에는 쓰지 않아요).
    if (!$row || guestbook_locked($secret, (string) $row['secret_pw'], (int) $id)) { fail('이미지를 찾을 수 없어요.', 404); }
    if (!empty($row['is_spoiler'])) { $bytes = $row['og_thumb']; $mime = 'image/jpeg'; }
    else { $bytes = $row['image']; $mime = (string) $row['image_mime']; }
    if (is_resource($bytes)) { $bytes = stream_get_contents($bytes); }
    if (!is_string($bytes) || $bytes === '' || !in_array($mime, ['image/jpeg', 'image/png', 'image/gif', 'image/webp'], true)) { fail('이미지를 찾을 수 없어요.', 404); }
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . strlen($bytes));
    header($secret ? 'Cache-Control: private, no-store' : 'Cache-Control: public, max-age=3600');
    header('X-Content-Type-Options: nosniff');
    header("Content-Security-Policy: default-src 'none'; sandbox");
    header('Cross-Origin-Resource-Policy: cross-origin');
    echo $bytes;
    exit;
}
