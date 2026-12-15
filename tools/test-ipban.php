<?php
// IP ban & author IP recording unit/integration tests (SQLite in-memory: v38 migration, IPv4/v6/wildcard/CIDR, self-ban guard, write vs all scopes, expiry, author IP privacy, one-click source ban incl. legacy ip_hash).
declare(strict_types=1);

const KINDS = ['rich', 'html', 'pdf'];
class TestResponse extends Exception { public $data; public $meta; public function __construct($data, $meta = null) { $this->data = $data; $this->meta = $meta; } }
class TestFailure extends Exception {}

$GLOBALS['test_admin'] = false;
$GLOBALS['test_input'] = [];
$GLOBALS['test_cfg'] = ['db_dsn' => 'sqlite::memory:', 'db_user' => null, 'db_pass' => null, 'admin_hash' => password_hash('adminpass1234', PASSWORD_DEFAULT)];

function cfg($key, $default = null) { return $GLOBALS['test_cfg'][$key] ?? $default; }
function starts_with($s, $prefix) { return strncmp($s, $prefix, strlen($prefix)) === 0; }
function is_admin() { return $GLOBALS['test_admin'] || !empty($_SESSION['admin']); }
function require_admin() { if (!is_admin()) fail('로그인이 필요해요.', 401); }
function json_body($max = 3145728) { return $GLOBALS['test_input']; }
function ok($data = null, $meta = null) { throw new TestResponse($data, $meta); }
function fail($message, $code = 400) { throw new TestFailure($message, $code); }
function spam_check(...$fields) {}
function sanitize_html(string $html) { return $html; }
function holiday_http_json(string $url) { return null; }
function spoiler_title(string $title, $flag): string { return !empty($flag) && !is_admin() ? '■■■' : $title; }
function post_locked(string $hash, int $id): bool { return $hash !== '' && !is_admin() && empty($_SESSION['unlocked'][$id]); }
function review_hidden($board, $flag): bool { return false; }
function review_meta(array $in) { return null; }
function review_store(PDO $pdo, int $id, int $bid, $meta): void {}

$root = dirname(__DIR__);
require $root . '/api/db.php';
require $root . '/api/ipban.php';
require $root . '/api/auth.php';
require $root . '/api/member.php';
require $root . '/api/theme.php';
require $root . '/api/manage.php';
require $root . '/api/home.php';
require $root . '/api/neighbor.php';
require $root . '/api/activity.php';
require $root . '/api/fuse.php';
require $root . '/api/board.php';
require $root . '/api/guestbook.php';
require $root . '/api/comments.php';

function call_route(string $fn, array $input = [], string $method = 'POST'): array
{
    $_SERVER['REQUEST_METHOD'] = $method;
    $GLOBALS['test_input'] = $input;
    try { $fn(); } catch (TestResponse $r) { return ['data' => $r->data, 'meta' => $r->meta]; }
    throw new Exception("Route $fn did not return ok()");
}
function check(bool $cond, string $msg): void
{
    if (!$cond) { throw new Exception('FAIL: ' . $msg); }
}
function check_fail(string $fn, array $input, int $code, string $msg, string $method = 'POST'): void
{
    try { call_route($fn, $input, $method); check(false, $msg . ' (expected fail ' . $code . ')'); }
    catch (TestFailure $e) { check($e->getCode() === $code, $msg . ' (got ' . $e->getCode() . ': ' . $e->getMessage() . ')'); }
}

$_SESSION = ['csrf' => bin2hex(random_bytes(16))];
$_SERVER['HTTP_X_CSRF_TOKEN'] = $_SESSION['csrf'];
$_SERVER['REMOTE_ADDR'] = '198.51.100.10';
$_SERVER['HTTP_HOST'] = 'self.example.com';
$_SERVER['SCRIPT_NAME'] = '/api/index.php';
$_COOKIE = [];

// 1. v38 migration & idempotence + columns exist
$pdo = db();
migrate($pdo, true);
migrate($pdo, true);
check((int) $pdo->query('SELECT MAX(version) FROM schema_version')->fetchColumn() >= 38, 'schema version >= 38');
check((bool) $pdo->query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ip_bans'")->fetchColumn(), 'table ip_bans exists');
foreach (['comments' => 'ip', 'guestbook' => 'ip', 'posts' => 'ip', 'members' => 'last_ip', 'members_s' => 'signup_ip'] as $tbl => $col) {
    $realTbl = $tbl === 'members_s' ? 'members' : $tbl;
    $cols = array_column($pdo->query("PRAGMA table_info($realTbl)")->fetchAll(), 'name');
    check(in_array($col, $cols, true), "$realTbl.$col exists");
}

// 2. Target parsing: IPv4, IPv6, wildcard, CIDR normalization & matching
$p1 = ipban_parse_target(' 203.0.113.5 ');
check($p1['type'] === 'ip' && $p1['target'] === '203.0.113.5', 'IPv4 parsed');
$p2 = ipban_parse_target('2001:0db8:0000:0000:0000:0000:0000:0001');
check($p2['type'] === 'ip' && $p2['target'] === '2001:db8::1', 'IPv6 normalized');
$p3 = ipban_parse_target('203.0.113.*');
check($p3['type'] === 'cidr' && $p3['target'] === '203.0.113.0/24', 'wildcard /24 expanded');
$p4 = ipban_parse_target('10.20.*');
check($p4['type'] === 'cidr' && $p4['target'] === '10.20.0.0/16', 'wildcard /16 expanded');
$p5 = ipban_parse_target('203.0.113.99/24');
check($p5['type'] === 'cidr' && $p5['target'] === '203.0.113.0/24', 'CIDR host bits masked');
check(ipban_cidr_match('203.0.113.42', '203.0.113.0/24'), 'CIDR match positive');
check(!ipban_cidr_match('203.0.114.42', '203.0.113.0/24'), 'CIDR match negative');

// 3. Self-ban guard blocks own IP and CIDR containing own IP (admin REMOTE_ADDR = 198.51.100.10)
$GLOBALS['test_admin'] = true;
check_fail('route_ip_ban_save', ['target' => '198.51.100.10', 'scope' => 'write', 'duration' => 'perm'], 400, 'cannot ban own IP');
check_fail('route_ip_ban_save', ['target' => '198.51.100.*', 'scope' => 'all', 'duration' => 'perm'], 400, 'cannot ban CIDR containing own IP');

// Setup boards + enable membership + seed a post, comment, guestbook entry, member post, member, and legacy ip_hash-only comment
call_route('route_member_settings_save', ['mode' => 'open', 'signup_notice' => '', 'admin_username' => 'master_admin']);
call_route('route_board_save', [
    'title' => '회원게시판', 'slug' => 'memb', 'type' => 'board', 'skin' => 'default',
    'read_policy' => 'public', 'write_policy' => 'member', 'enabled' => 1, 'show_recent' => 1
]);
$_GET['board'] = 'board';
$pubPostId = call_route('route_save', ['kind' => 'rich', 'title' => '테스트글', 'body' => '<p>hi</p>'])['data']['id'];
$GLOBALS['test_admin'] = false;

// Guest from 203.0.113.15 creates comment & guestbook; member from 203.0.113.16 registers & posts
$_SERVER['REMOTE_ADDR'] = '203.0.113.15';
$cid = call_route('route_comment_save', ['target' => 'post', 'target_id' => $pubPostId, 'nick' => '방문자A', 'password' => 'pass1234', 'msg' => '첫 댓글'])['data']['id'];
$_GET['book'] = 'guestbook';
$gbId = call_route('route_guestbook_save', ['nick' => '방문자B', 'delete_password' => 'pass1234', 'msg' => '첫 방명록'])['data']['id'];

// Legacy ip_hash-only comment from 192.0.2.77
$_SERVER['REMOTE_ADDR'] = '192.0.2.77';
$legacyHash = client_ip_hash('192.0.2.77');
$pdo->prepare("INSERT INTO comments (post_id, nick, msg, password_hash, ip_hash, created_at, is_secret, ip) VALUES (?, ?, ?, ?, ?, ?, 0, '')")
    ->execute([$pubPostId, '예전댓글', '구버전', password_hash('pass1234', PASSWORD_DEFAULT), $legacyHash, date('Y-m-d H:i:s')]);
$legacyCid = (int) $pdo->lastInsertId();

// Member signup + member post from 203.0.113.16
$_SERVER['REMOTE_ADDR'] = '203.0.113.16';
$reg = call_route('route_member_register', ['username' => 'eve_user', 'nick' => '이브', 'password' => 'evepass1234'])['data'];
$_SERVER['HTTP_X_CSRF_TOKEN'] = $_SESSION['csrf'];
$eveId = $reg['member']['id'];
$_GET['board'] = 'memb';
$evePostId = call_route('route_save', ['kind' => 'rich', 'title' => '이브글', 'body' => '<p>eve</p>'])['data']['id'];
call_route('route_member_logout');

// 7. Author IP recording + strict non-exposure to guests
$_SERVER['REMOTE_ADDR'] = '203.0.113.99';
$_GET['target'] = 'post'; $_GET['target_id'] = (string) $pubPostId;
$guestComments = call_route('route_comments', [], 'GET')['data'];
check(!isset($guestComments[0]['ip']) && !isset($guestComments[0]['author_ip']) && !isset($guestComments[0]['can_ban_ip']), 'comment IP hidden from non-admin');
$_GET['book'] = 'guestbook';
$guestGb = call_route('route_guestbook', [], 'GET')['data'];
check(!isset($guestGb[0]['ip']) && !isset($guestGb[0]['author_ip']) && !isset($guestGb[0]['can_ban_ip']), 'guestbook IP hidden from non-admin');
$_GET['board'] = 'memb'; $_GET['id'] = (string) $evePostId;
$guestPosts = call_route('route_posts', [], 'GET')['data'];
$guestPost = call_route('route_post', [], 'GET')['data'];
check(!isset($guestPosts[0]['ip']) && !isset($guestPosts[0]['author_ip']) && !isset($guestPosts[0]['can_ban_ip']), 'posts list IP hidden from non-admin');
check(!isset($guestPost['ip']) && !isset($guestPost['author_ip']) && !isset($guestPost['can_ban_ip']), 'single post IP hidden from non-admin');

// Admin CAN see author_ip & can_ban_ip
$_SERVER['REMOTE_ADDR'] = '198.51.100.10';
$GLOBALS['test_admin'] = true;
$admComments = call_route('route_comments', [], 'GET')['data'];
check($admComments[0]['author_ip'] === '203.0.113.15' && $admComments[0]['can_ban_ip'] === true, 'admin sees comment author_ip');
check($admComments[1]['author_ip'] === '' && $admComments[1]['can_ban_ip'] === true, 'legacy ip_hash comment also offers can_ban_ip');
$admGb = call_route('route_guestbook', [], 'GET')['data'];
check($admGb[0]['author_ip'] === '203.0.113.15' && $admGb[0]['can_ban_ip'] === true, 'admin sees guestbook author_ip');
$admPost = call_route('route_post', [], 'GET')['data'];
check($admPost['author_ip'] === '203.0.113.16' && $admPost['can_ban_ip'] === true, 'admin sees member post author_ip');
$admMembers = call_route('route_members', [], 'GET')['data']['members'];
check($admMembers[0]['signup_ip'] === '203.0.113.16' && $admMembers[0]['last_ip'] === '203.0.113.16', 'admin sees member IPs');

// 8. One-click source ban: comment (raw ip), legacy comment (ip_hash), guestbook, post, member
$banComment = call_route('route_ip_ban_save', ['source_type' => 'comment', 'source_id' => $cid, 'scope' => 'write', 'duration' => 'perm'])['data'];
check($banComment['target_type'] === 'ip' && $banComment['target'] === '203.0.113.15', 'comment ban uses raw ip');
$banLegacy = call_route('route_ip_ban_save', ['source_type' => 'comment', 'source_id' => $legacyCid, 'scope' => 'write', 'duration' => 'perm'])['data'];
check($banLegacy['target_type'] === 'hash' && $banLegacy['target'] === $legacyHash, 'legacy comment ban falls back to ip_hash');
$banGb = call_route('route_ip_ban_save', ['source_type' => 'guestbook', 'source_id' => $gbId, 'scope' => 'write', 'duration' => '7d'])['data'];
check($banGb['target'] === '203.0.113.15', 'guestbook ban resolves IP');
$banPost = call_route('route_ip_ban_save', ['source_type' => 'post', 'source_id' => $evePostId, 'scope' => 'write', 'duration' => '1d'])['data'];
check($banPost['target'] === '203.0.113.16', 'post ban resolves IP');
$banMem = call_route('route_ip_ban_save', ['source_type' => 'member', 'source_id' => $eveId, 'scope' => 'all', 'duration' => '30d'])['data'];
check($banMem['target'] === '203.0.113.16' && $banMem['scope'] === 'all', 'member ban resolves IP and upgrades scope');
$GLOBALS['test_admin'] = false;

// 4. scope='write' blocks POST (except login/logout/member_logout) & allows GET
$_SERVER['REMOTE_ADDR'] = '203.0.113.15';
ipban_enforce_api('posts', false); // allowed (write ban only)
ipban_enforce_api('me', false);
ipban_enforce_api('login', true);  // recovery exempt
try { ipban_enforce_api('comment_save', true); check(false, 'write-banned IP POST should fail'); }
catch (TestFailure $e) { check($e->getCode() === 403, 'write-banned IP POST fails with 403'); }
try { ipban_enforce_api('member_register', true); check(false, 'write-banned IP register should fail'); }
catch (TestFailure $e) { check($e->getCode() === 403, 'write-banned IP register fails with 403'); }

// Legacy hash ban blocks 192.0.2.77 POST even without raw IP on old comment
$_SERVER['REMOTE_ADDR'] = '192.0.2.77';
try { ipban_enforce_api('guestbook_save', true); check(false, 'hash-banned IP POST should fail'); }
catch (TestFailure $e) { check($e->getCode() === 403, 'hash-banned IP POST fails with 403'); }

// 5. scope='all' blocks GET & POST, exempts me/login/logout and exempts logged-in admin
$_SERVER['REMOTE_ADDR'] = '203.0.113.16';
ipban_enforce_api('me', false);
ipban_enforce_api('login', true);
try { ipban_enforce_api('posts', false); check(false, 'all-banned IP GET posts should fail'); }
catch (TestFailure $e) { check($e->getCode() === 403, 'all-banned IP GET posts fails with 403'); }
try { ipban_enforce_api('home', false); check(false, 'all-banned IP GET home should fail'); }
catch (TestFailure $e) { check($e->getCode() === 403, 'all-banned IP GET home fails with 403'); }
$GLOBALS['test_admin'] = true;
ipban_enforce_api('posts', false); // admin exempt
ipban_enforce_api('save', true);   // admin exempt
$GLOBALS['test_admin'] = false;

// 6. Expired ban no longer blocks + cleanup in route_ip_bans
$pdo->prepare("UPDATE ip_bans SET expires_at = ? WHERE target = '203.0.113.16'")->execute([time() - 5]);
ipban_enforce_api('posts', false); // now unblocked
ipban_enforce_api('comment_save', true);

$_SERVER['REMOTE_ADDR'] = '198.51.100.10';
$GLOBALS['test_admin'] = true;
$bansPayload = call_route('route_ip_bans', [], 'GET')['data'];
check($bansPayload['my_ip'] === '198.51.100.10', 'route_ip_bans returns my_ip');
check(count($bansPayload['bans']) === 2, 'expired ban cleaned up on route_ip_bans');
call_route('route_ip_ban_delete', ['id' => $banLegacy['id']]);
$bansPayloadAfter = call_route('route_ip_bans', [], 'GET')['data'];
check(count($bansPayloadAfter['bans']) === 1, 'route_ip_ban_delete removes ban');

echo "PASS: v38 migration, IPv4/v6/wildcard/CIDR, self-ban guard, write/all enforcement, expiry, author IP privacy, one-click source/hash bans\n";
