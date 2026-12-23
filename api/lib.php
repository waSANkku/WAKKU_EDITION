<?php
// Shared helpers: JSON envelope, session, CSRF, HTML sanitizer. PHP 7.4-compatible on purpose (hosting is 7.4).
declare(strict_types=1);

function cfg(string $key, $default = null)
{
    static $c = null;
    if ($c === null) {
        $c = require __DIR__ . '/config.php';
    }
    return array_key_exists($key, $c) ? $c[$key] : $default;
}

function respond(bool $ok, $data, ?string $error, int $code, ?array $meta = null): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    header('Vary: Accept-Encoding');
    $json = (string) json_encode(['success' => $ok, 'data' => $data, 'error' => $error, 'meta' => $meta],
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    // 닷홈은 API 응답을 압축해 주지 않아서, 큰 응답(TRPG 로그 본문 등)은 여기서 gzip으로 줄여 보내요.
    if (strlen($json) >= 1024 && can_gzip_response()) {
        $gz = gzencode($json, 6);
        if ($gz !== false) {
            header('Content-Encoding: gzip');
            $json = $gz;
        }
    }
    echo $json;
    exit;
}

// 브라우저가 gzip을 받을 수 있고, 서버가 이미 압축하거나 먼저 출력한 내용이 없을 때만 압축해요.
function can_gzip_response(): bool
{
    if (!function_exists('gzencode') || headers_sent() || (int) ob_get_length() > 0) { return false; }
    if (filter_var(ini_get('zlib.output_compression'), FILTER_VALIDATE_BOOLEAN) || (int) ini_get('zlib.output_compression') > 0) { return false; }
    $accept = (string) ($_SERVER['HTTP_ACCEPT_ENCODING'] ?? '');
    return preg_match('/(?:^|,)\s*gzip\s*(?:;\s*q=([0-9.]+)\s*)?(?:,|$)/i', $accept, $m) === 1 && (!isset($m[1]) || (float) $m[1] > 0);
}

function ok($data = null, ?array $meta = null): void { respond(true, $data, null, 200, $meta); }
function fail(string $msg, int $code = 400): void { respond(false, null, $msg, $code); }

function start_session(): void
{
    // Independent installations on one hosting account must not share admin sessions.
    session_name('nh_' . substr(hash('sha256', dirname(__DIR__)), 0, 12));
    $basePath = rtrim(str_replace('\\', '/', dirname(dirname($_SERVER['SCRIPT_NAME'] ?? '/api/index.php'))), '/') . '/';
    session_set_cookie_params([
        'lifetime' => 0, 'path' => $basePath, 'httponly' => true, 'samesite' => 'Lax',
        'secure' => !empty($_SERVER['HTTPS']),
    ]);
    session_start();
    if (function_exists('restore_admin_login')) { restore_admin_login(); }
    if (function_exists('restore_member_login')) { restore_member_login(); }
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(16));
    }
}

function is_admin(): bool { return !empty($_SESSION['admin']); }

// every state-changing admin call: logged in AND matching CSRF header
function require_admin(): void
{
    if (!is_admin()) {
        fail('로그인이 필요해요.', 401);
    }
    $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($sent) || !hash_equals($_SESSION['csrf'], $sent)) {
        fail('잘못된 요청이에요. 새로고침 후 다시 시도해 주세요.', 403);
    }
}

function json_body(int $max = 3 * 1024 * 1024): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || strlen($raw) > $max) {
        fail('요청이 너무 커요.', 413);
    }
    $j = json_decode($raw, true);
    // 큰 요청은 브라우저가 gzip+base64로 바꿔 upload_chunk로 나눠 올린 뒤 {"__upload": 번호, "__gz": true}만 보내요.
    // (닷홈 무료 호스팅처럼 요청 크기를 작게 막는 곳 대응. board.js·admin.js의 api()가 자동으로 해요.)
    if (is_array($j) && isset($j['__upload'])) {
        require_admin();
        $path = upload_chunk_path((string) $j['__upload']);
        $b64 = is_file($path) ? file_get_contents($path) : false;
        @unlink($path);
        if ($b64 === false) { fail('나눠 올린 요청을 찾을 수 없어요. 다시 시도해 주세요.'); }
        $raw = base64_decode($b64, true);
        if ($raw !== false && !empty($j['__gz'])) {
            if (!function_exists('gzdecode')) { fail('서버에 zlib 확장이 없어 압축 요청을 풀 수 없어요.'); }
            $raw = @gzdecode($raw, $max + 1);
        }
        if ($raw === false) { fail('요청 형식이 올바르지 않아요.'); }
        if (strlen($raw) > $max) { fail('요청이 너무 커요.', 413); }
        $j = json_decode($raw, true);
    }
    return is_array($j) ? $j : [];
}

// 나눠 올린 조각을 모으는 임시 파일. 파일명에 세션을 섞어 다른 사람의 조각과 섞이지 않게 해요. (data/는 웹에서 못 열어요)
function upload_chunk_path(string $up): string
{
    if (!preg_match('/^[a-f0-9]{16,32}$/D', $up)) { fail('업로드 번호가 올바르지 않아요.'); }
    return dirname(__DIR__) . '/data/up-' . substr(hash('sha256', session_id() . '|' . $up), 0, 32) . '.part';
}

const UPLOAD_CHUNK_TOTAL_MAX = 40 * 1024 * 1024;

function route_upload_chunk(): void
{
    require_admin();
    $in = json_body(1024 * 1024);
    $path = upload_chunk_path((string) ($in['up'] ?? ''));
    $i = (int) ($in['i'] ?? -1);
    $data = $in['data'] ?? '';
    if ($i < 0 || !is_string($data) || !preg_match('#^[A-Za-z0-9+/=]*$#D', $data)) { fail('조각 형식이 올바르지 않아요.'); }
    foreach (array_merge(glob(dirname(__DIR__) . '/data/up-*.part') ?: [], glob(dirname(__DIR__) . '/data/trpg-up-*.part') ?: []) as $old) {
        if (@filemtime($old) < time() - 86400) { @unlink($old); }   // 하다 만 조각은 하루 지나면 지워요
    }
    if ($i === 0) { @unlink($path); }
    elseif (!is_file($path)) { fail('앞 조각이 없어요. 다시 시도해 주세요.'); }
    clearstatcache(true, $path);
    if ((is_file($path) ? filesize($path) : 0) + strlen($data) > UPLOAD_CHUNK_TOTAL_MAX) { fail('요청이 너무 커요.', 413); }
    if (file_put_contents($path, $data, FILE_APPEND | LOCK_EX) === false) { fail('임시 파일을 쓰지 못했어요. data 폴더 쓰기 권한을 확인해 주세요.', 500); }
    ok(['i' => $i]);
}

function starts_with(string $s, string $prefix): bool { return strncmp($s, $prefix, strlen($prefix)) === 0; }

function valid_upload_image_path(string $relPath): string
{
    $relPath = trim($relPath);
    return preg_match('~^uploads/[0-9a-f]{32}\.(?:png|jpe?g|gif|webp)$~D', $relPath) ? $relPath : '';
}

function delete_upload_file(string $relPath): void
{
    if (!preg_match('~^uploads/([0-9a-f]{32}\.(?:png|jpe?g|gif|webp))$~D', trim($relPath), $m)) {
        return;
    }
    $dir = function_exists('upload_dir') ? upload_dir() : dirname(__DIR__) . '/uploads';
    $path = $dir . '/' . $m[1];
    if (is_file($path)) {
        @unlink($path);
    }
}

// ---------------------------------------------------------------- sanitizer (allow-list, DOM based)
const TAG_ATTRS = [
    'p' => [], 'br' => [], 'strong' => [], 'b' => [], 'em' => [], 'i' => [], 'u' => [], 's' => [], 'strike' => [],
    'sub' => [], 'sup' => [], 'h1' => [], 'h2' => [], 'h3' => [], 'h4' => [], 'ul' => [], 'ol' => [], 'li' => [],
    'blockquote' => [], 'pre' => [], 'code' => [], 'span' => [], 'div' => [], 'hr' => [],
    'a' => ['href', 'title'], 'img' => ['src', 'alt'],
];
const DROP_TAGS = ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select',
    'link', 'meta', 'svg', 'math', 'base', 'noscript'];

function safe_url(string $v, bool $image): bool
{
    $v = trim($v);
    if ($image) {
        return (bool) preg_match('#^(uploads/|/uploads/|\.\./uploads/)[A-Za-z0-9._-]+$#', $v) || (bool) preg_match('#^https://#i', $v);
    }
    return (bool) preg_match('#^(https?://|mailto:)#i', $v);
}

const FONT_OK = ['pretendard variable', 'noto serif kr', 'chakra petch', 'monospace', 'serif', 'sans-serif'];

// one validator per allowed property; anything else (position, url(), expression, ...) is dropped
function style_ok(string $prop, string $val): bool
{
    switch ($prop) {
        case '--fx-color':
        case '--fx-accent':
            return (bool) preg_match('/^#[0-9a-f]{6}$/iD', $val);
        case 'color':
        case 'background-color':
            return (bool) preg_match('/^(#[0-9a-f]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|[a-z]{3,20})$/i', $val);
        case 'text-align':
            return in_array(strtolower($val), ['left', 'right', 'center', 'justify'], true);
        case 'font-size':
            return (bool) preg_match('/^(1[0-9]|[2-6][0-9]|7[0-2])px$/', $val);
        case 'line-height':
            return (bool) preg_match('/^[0-3](\.\d{1,2})?$/', $val);
        case 'font-family':
            return in_array(strtolower(trim($val, "'\" ")), FONT_OK, true);
    }
    return false;
}

function clean_style(string $css): string
{
    $out = [];
    foreach (explode(';', $css) as $decl) {
        $p = explode(':', $decl, 2);
        if (count($p) !== 2) {
            continue;
        }
        $prop = strtolower(trim($p[0]));
        $val = trim($p[1]);
        if (style_ok($prop, $val)) {
            $out[] = $prop . ':' . $val;
        }
    }
    return implode(';', $out);
}

function clean_attrs(DOMElement $e, array $allowed): void
{
    foreach (iterator_to_array($e->attributes) as $a) {
        $name = strtolower($a->name);
        $val = $a->value;
        $keep = false;
        if ($name === 'class') {
            $cl = array_filter(preg_split('/\s+/', $val), function ($c) { return preg_match('/^ql-[a-z0-9-]+$/', $c); });
            if ($cl) {
                $e->setAttribute('class', implode(' ', $cl));
                $keep = true;
            }
        } elseif ($name === 'style') {
            $s = clean_style($val);
            if ($s !== '') {
                $e->setAttribute('style', $s);
                $keep = true;
            }
        } elseif (in_array($name, $allowed, true)) {
            $keep = ($name === 'href' || $name === 'src') ? safe_url($val, $name === 'src') : true;
        }
        if (!$keep) {
            $e->removeAttribute($a->name);
        }
    }
    if (strtolower($e->tagName) === 'a') {
        $e->setAttribute('rel', 'noopener noreferrer nofollow');
        $e->setAttribute('target', '_blank');
    }
}

function clean_node(DOMNode $parent): void
{
    foreach (iterator_to_array($parent->childNodes) as $c) {
        if ($c instanceof DOMElement) {
            $tag = strtolower($c->tagName);
            if (in_array($tag, DROP_TAGS, true)) {
                $parent->removeChild($c);
            } elseif (!isset(TAG_ATTRS[$tag])) {          // unknown tag: keep its (cleaned) children, drop the tag
                clean_node($c);
                while ($c->firstChild) {
                    $parent->insertBefore($c->firstChild, $c);
                }
                $parent->removeChild($c);
            } else {
                clean_attrs($c, TAG_ATTRS[$tag]);
                clean_node($c);
            }
        } elseif (!($c instanceof DOMText)) {             // comments, processing instructions, ...
            $parent->removeChild($c);
        }
    }
}

function sanitize_html(string $html): string
{
    if (trim($html) === '') {
        return '';
    }
    $dom = new DOMDocument();
    libxml_use_internal_errors(true);
    $dom->loadHTML('<?xml encoding="UTF-8"><div id="root">' . $html . '</div>', LIBXML_NONET);
    libxml_clear_errors();
    $root = $dom->getElementById('root');
    if (!$root) {
        return '';
    }
    clean_node($root);
    $out = '';
    foreach ($root->childNodes as $child) {
        $out .= $dom->saveHTML($child);
    }
    return $out;
}
