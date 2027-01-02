<?php
// 후세터 스킨(방명록): 스포일러 표시, 외부 이미지, 트위터 등 링크 카드용 공유 페이지와 블러 썸네일. PHP 7.4 호환.
declare(strict_types=1);

const FUSE_OG_W = 960;
const FUSE_OG_H = 504;
const FUSE_IMAGES_MAX = 4;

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
    $st = db()->prepare('SELECT g.id, g.nick, g.msg, g.created_at, g.is_secret, g.secret_pw, g.delete_pw, g.is_spoiler, g.ext_image, g.extra, g.is_notice, g.member_id, g.ip, m.avatar AS member_avatar, LENGTH(g.delete_pw) AS can_delete, LENGTH(g.image) AS has_image, (SELECT COUNT(*) FROM comments c WHERE c.guestbook_id=g.id) AS comment_count FROM guestbook g LEFT JOIN members m ON m.id = g.member_id AND g.member_id > 0 WHERE g.id = ? AND g.board_id = ?');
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
    $site = function_exists('site_settings') ? site_settings() : [];
    ok(activity_present($row, 'guestbook', true, [
        'admin_avatar' => (string) ($site['admin_avatar'] ?? ''),
        'admin_nick' => (string) ($site['admin_nick'] ?? '관리자'),
        'extra_images' => fuse_extra_images([(int) $id]),
    ]));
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

// 첨부 이미지 목록(최대 4장). images는 순서대로 {url} 또는 {file: 번호, host: '' | 'imgur'}이고, 파일은 image_0, image_1…로 와요.
function fuse_images($raw): array
{
    if (is_string($raw)) { $raw = json_decode($raw, true); }
    if (!is_array($raw) || count($raw) > FUSE_IMAGES_MAX) { fail('이미지는 ' . FUSE_IMAGES_MAX . '장까지 첨부할 수 있어요.'); }
    $out = [];
    foreach (array_values($raw) as $item) {
        if (!is_array($item)) { fail('첨부 형식이 올바르지 않아요.'); }
        if (isset($item['url'])) {
            $url = fuse_image_url(['image_url' => $item['url']]);
            if ($url === '') { fail('이미지 주소를 확인해 주세요.'); }
            $out[] = ['image' => null, 'mime' => null, 'ext' => $url, 'host' => ''];
            continue;
        }
        $n = $item['file'] ?? null; $host = $item['host'] ?? '';
        if (!is_int($n) || $n < 0 || $n >= FUSE_IMAGES_MAX || !in_array($host, ['', 'imgur'], true)) { fail('첨부 형식이 올바르지 않아요.'); }
        list($image, $mime) = activity_upload('image_' . $n);
        if ($image === null) { fail('이미지를 올리지 못했어요. 다시 선택해 주세요.'); }
        $out[] = ['image' => $image, 'mime' => $mime, 'ext' => '', 'host' => $host];
    }
    return $out;
}

// 글 번호마다 2번째 이후 이미지의 주소 목록
function fuse_extra_images(array $ids): array
{
    if (!$ids) { return []; }
    $st = db()->prepare('SELECT guestbook_id, position, ext_image FROM guestbook_images WHERE guestbook_id IN (' . implode(',', array_fill(0, count($ids), '?')) . ') ORDER BY guestbook_id, position');
    $st->execute(array_map('intval', $ids));
    $out = [];
    foreach ($st->fetchAll() as $r) {
        $id = (int) $r['guestbook_id'];
        $out[$id][] = (string) $r['ext_image'] !== '' ? $r['ext_image'] : '../api/index.php?r=activity_image&type=guestbook&id=' . $id . '&n=' . (int) $r['position'];
    }
    return $out;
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

function fuse_draw_blind_overlay($img, int $w, int $h): void
{
    imagealphablending($img, true);
    $veil = imagecolorallocatealpha($img, 12, 16, 28, 52);
    imagefilledrectangle($img, 0, 0, $w - 1, $h - 1, $veil);

    $cx = (int) ($w / 2);
    $cy = (int) ($h / 2);
    $badgeBg = imagecolorallocatealpha($img, 16, 22, 40, 34);
    $badgeBorder = imagecolorallocatealpha($img, 255, 255, 255, 68);
    imagefilledellipse($img, $cx, $cy, 136, 136, $badgeBg);
    imageellipse($img, $cx, $cy, 136, 136, $badgeBorder);

    $white = imagecolorallocatealpha($img, 255, 255, 255, 8);
    $dark = imagecolorallocate($img, 20, 27, 48);
    imagesetthickness($img, 5);
    imagearc($img, $cx, $cy - 10, 34, 34, 180, 360, $white);
    imageline($img, $cx - 17, $cy - 10, $cx - 17, $cy - 2, $white);
    imageline($img, $cx + 17, $cy - 10, $cx + 17, $cy - 2, $white);
    imagesetthickness($img, 1);
    imagefilledrectangle($img, $cx - 24, $cy - 4, $cx + 24, $cy + 30, $white);
    imagefilledellipse($img, $cx, $cy + 10, 9, 9, $dark);
    imagefilledrectangle($img, $cx - 2, $cy + 12, $cx + 2, $cy + 22, $dark);
}

// 스포일러·비밀글 이미지는 32픽셀로 줄였다가 다시 키워 흐린 뒤 어두운 가림막과 자물쇠 아이콘을 씌워요.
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
    $small = imagecreatetruecolor(32, 17);
    imagefill($small, 0, 0, imagecolorallocate($small, 255, 255, 255));
    imagecopyresampled($small, $src, 0, 0, $cx, $cy, 32, 17, $cw, $ch);
    for ($i = 0; $i < 3; $i++) { imagefilter($small, IMG_FILTER_GAUSSIAN_BLUR); }    // 작은 상태에서 먼저 번지게 해야 경계가 부드러워요
    $out = imagecreatetruecolor(FUSE_OG_W, FUSE_OG_H);
    imagecopyresampled($out, $small, 0, 0, 0, 0, FUSE_OG_W, FUSE_OG_H, 32, 17);
    for ($i = 0; $i < 2; $i++) { imagefilter($out, IMG_FILTER_GAUSSIAN_BLUR); }
    fuse_draw_blind_overlay($out, FUSE_OG_W, FUSE_OG_H);
    $jpeg = fuse_jpeg($out);
    @imagedestroy($src);
    @imagedestroy($small);
    @imagedestroy($out);
    return $jpeg;
}

// 이미지를 읽지 못했을 때도 원본 대신 단색 블라인드 카드를 써서 내용이 새지 않게 해요.
function fuse_placeholder_jpeg(): ?string
{
    if (!function_exists('imagecreatetruecolor')) { return null; }
    $img = imagecreatetruecolor(FUSE_OG_W, FUSE_OG_H);
    imagefill($img, 0, 0, imagecolorallocate($img, 32, 43, 68));
    fuse_draw_blind_overlay($img, FUSE_OG_W, FUSE_OG_H);
    $jpeg = fuse_jpeg($img);
    @imagedestroy($img);
    return $jpeg;
}

// 저장 직전에 호출: 스포일러·비밀글의 공유 카드용 블러 이미지를 만들어요. 이미지가 없으면 null.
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
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    return ($https ? 'https://' : 'http://') . $host . $dir;
}

function site_default_og_image(string $base): string
{
    if (!function_exists('site_settings')) { return ''; }
    $raw = (string) (site_settings()['og_image'] ?? '');
    $path = function_exists('valid_upload_image_path') ? valid_upload_image_path($raw) : '';
    return $path !== '' ? rtrim($base, '/') . '/' . $path : '';
}

function site_og_meta(string $src, array $site, string $base, string $url): array
{
    $baseSlash = rtrim($base, '/') . '/';
    $siteTitle = (string) ($site['title'] ?? '');
    $defaultImg = site_default_og_image($baseSlash);
    $og = ['title' => $siteTitle, 'desc' => '', 'image' => $defaultImg, 'url' => $url];
    try {
        $pdo = db();
        if (preg_match('~^board/(?:index\.html)?\?(?:[\w=&%.\-]*&)?board=([\w-]+)[\w=&%.\-]*#/post/(\d+)~', $src, $m)) {
            $st = $pdo->prepare("SELECT p.title, p.spoiler, p.spoiler_thumb, p.spoiler_syn, p.synopsis, p.thumb, b.skin FROM posts p JOIN boards b ON b.id = p.board_id
                WHERE b.slug = ? AND b.type = 'board' AND b.enabled = 1 AND COALESCE(b.read_policy, 'public') = 'public' AND p.id = ?");
            $st->execute([$m[1], (int) $m[2]]);
            if ($r = $st->fetch()) {
                $og['title'] = (!empty($r['spoiler']) ? '스포일러 글' : (string) $r['title']) . ' · ' . $siteTitle;
                if ($r['skin'] === 'trpg') {
                    if (empty($r['spoiler_syn'])) {
                        $og['desc'] = mb_substr(trim((string) preg_replace('/\s+/u', ' ', strip_tags((string) $r['synopsis']))), 0, 150, 'UTF-8');
                    }
                    $thumb = (string) $r['thumb'];
                    if (empty($r['spoiler_thumb']) && $thumb !== '') {
                        if (preg_match('~^\.\./(uploads/[a-f0-9]{32}\.(?:jpg|png|gif|webp))$~D', $thumb, $u)) { $og['image'] = $baseSlash . $u[1]; }
                        elseif (preg_match('~^https?://~i', $thumb)) { $og['image'] = $thumb; }
                    }
                }
            }
            return $og;
        }
        if (preg_match('~^guestbook/(?:index\.html)?\?(?:[\w=&%.\-]*&)?book=([\w-]+)(?:&([\w=&%.\-]*))?~', $src, $m)) {
            $q = [];
            parse_str((string) (parse_url($src, PHP_URL_QUERY) ?? ''), $q);
            $slug = (string) ($q['book'] ?? $m[1]);
            $entryId = (int) ($q['entry'] ?? 0);
            $bSt = $pdo->prepare("SELECT id, slug, title, skin FROM boards WHERE slug = ? AND type = 'guestbook' AND enabled = 1 AND COALESCE(read_policy, 'public') = 'public'");
            $bSt->execute([$slug]);
            if ($b = $bSt->fetch()) {
                $bookTitle = (string) $b['title'] . ($siteTitle !== '' ? ' · ' . $siteTitle : '');
                $og['title'] = $bookTitle;
                if ($entryId > 0) {
                    $gSt = $pdo->prepare('SELECT id, nick, msg, is_secret, is_spoiler, ext_image, (image IS NOT NULL) AS has_image FROM guestbook WHERE id = ? AND board_id = ?');
                    $gSt->execute([$entryId, (int) $b['id']]);
                    if ($r = $gSt->fetch()) {
                        $secret = !empty($r['is_secret']);
                        $spoiler = !empty($r['is_spoiler']);
                        $isFuse = $b['skin'] === 'fuse';
                        if ($isFuse && !$secret && !$spoiler) {
                            $og['title'] = $r['nick'] . ' · ' . $bookTitle;
                        }
                        if ($secret) {
                            $og['desc'] = '비밀글입니다.';
                        } elseif ($spoiler) {
                            $og['desc'] = '스포일러가 포함된 글이에요.';
                        } else {
                            $rawMsg = $isFuse ? fuse_mask((string) $r['msg']) : (string) $r['msg'];
                            $og['desc'] = mb_substr(trim((string) preg_replace('/\s+/u', ' ', $rawMsg)), 0, 120, 'UTF-8');
                        }
                        if ($isFuse) {
                            $hasImg = !empty($r['has_image']) || (string) $r['ext_image'] !== '';
                            if ($hasImg) {
                                $mine = $baseSlash . 'api/index.php?r=fuse_og_image&book=' . rawurlencode((string) $b['slug']) . '&id=' . (int) $r['id'];
                                if ($secret || $spoiler) {
                                    $og['image'] = $mine . '&b=1';
                                } elseif ((string) $r['ext_image'] !== '') {
                                    $og['image'] = (string) $r['ext_image'];
                                } else {
                                    $og['image'] = $mine;
                                }
                            }
                        }
                    }
                }
            }
            return $og;
        }
        if (preg_match('~^(board|guestbook|album|calendar)/(?:index\.html)?(?:\?([^#]*))?~', $src, $m)) {
            $q = [];
            parse_str((string) ($m[2] ?? ''), $q);
            $keyMap = ['board' => 'board', 'guestbook' => 'book', 'album' => 'album', 'calendar' => 'calendar'];
            $slug = (string) ($q[$keyMap[$m[1]]] ?? $m[1]);
            $bSt = $pdo->prepare("SELECT title FROM boards WHERE slug = ? AND type = ? AND enabled = 1 AND COALESCE(read_policy, 'public') = 'public'");
            $bSt->execute([$slug, $m[1]]);
            if ($bTitle = $bSt->fetchColumn()) {
                $og['title'] = $bTitle . ($siteTitle !== '' ? ' · ' . $siteTitle : '');
            }
        }
    } catch (Throwable $e) { /* 기본 미리보기 */ }
    return $og;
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
    $hasAnyImage = !empty($row['has_image']) || (string) $row['ext_image'] !== '';
    if ($hasAnyImage) {
        $mine = $base . '/api/index.php?r=fuse_og_image&book=' . rawurlencode((string) $book['slug']) . '&id=' . (int) $id;
        if ($secret || $spoiler) {
            $image = $mine . '&b=1';             // 비밀글·스포일러 글의 첨부 이미지는 블라인드 썸네일로만 내보내요
        } elseif ((string) $row['ext_image'] !== '') {
            $image = (string) $row['ext_image'];
        } else {
            $image = $mine;
        }
    } else {
        $image = site_default_og_image($base);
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

// 공유 카드 이미지: 스포일러·비밀글은 블라인드 썸네일만(필요 시 즉시 생성·캐시), 일반 글은 첨부 원본을 내보내요.
function route_fuse_og_image(): void
{
    $book = instance('guestbook');
    $id = filter_var($_GET['id'] ?? null, FILTER_VALIDATE_INT);
    if (!$id || $id < 1) { fail('이미지를 찾을 수 없어요.', 404); }
    $pdo = db();
    $st = $pdo->prepare('SELECT is_secret, secret_pw, is_spoiler, ext_image, image, image_mime, og_thumb FROM guestbook WHERE id = ? AND board_id = ?');
    $st->execute([$id, $book['id']]);
    $row = $st->fetch();
    if (!$row) { fail('이미지를 찾을 수 없어요.', 404); }
    $blind = !empty($row['is_secret']) || !empty($row['is_spoiler']);
    if ($blind) {
        $bytes = $row['og_thumb'];
        if (is_resource($bytes)) { $bytes = stream_get_contents($bytes); }
        if (!is_string($bytes) || $bytes === '') {
            $rawImg = $row['image'];
            if (is_resource($rawImg)) { $rawImg = stream_get_contents($rawImg); }
            $rawBytes = (is_string($rawImg) && $rawImg !== '') ? $rawImg : null;
            $extUrl = (string) ($row['ext_image'] ?? '');
            if ($rawBytes === null && $extUrl === '') { fail('이미지를 찾을 수 없어요.', 404); }
            $bytes = fuse_make_thumb($rawBytes, $extUrl);
            if ($bytes !== null && $bytes !== '') {
                $up = $pdo->prepare('UPDATE guestbook SET og_thumb = ? WHERE id = ? AND board_id = ?');
                $up->bindValue(1, $bytes, PDO::PARAM_LOB);
                $up->bindValue(2, (int) $id, PDO::PARAM_INT);
                $up->bindValue(3, (int) $book['id'], PDO::PARAM_INT);
                $up->execute();
            }
        }
        $mime = 'image/jpeg';
        $cache = 'Cache-Control: public, max-age=3600';
    } else {
        $bytes = $row['image'];
        $mime = (string) $row['image_mime'];
        if (is_resource($bytes)) { $bytes = stream_get_contents($bytes); }
        $cache = 'Cache-Control: public, max-age=3600';
    }
    if (!is_string($bytes) || $bytes === '' || !in_array($mime, ['image/jpeg', 'image/png', 'image/gif', 'image/webp'], true)) {
        fail('이미지를 찾을 수 없어요.', 404);
    }
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . strlen($bytes));
    header($cache);
    header('X-Content-Type-Options: nosniff');
    header("Content-Security-Policy: default-src 'none'; sandbox");
    header('Cross-Origin-Resource-Policy: cross-origin');
    echo $bytes;
    exit;
}
