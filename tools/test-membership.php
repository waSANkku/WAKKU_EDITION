<?php
// Membership feature unit & integration tests (SQLite in-memory: v37 migration, self-healing, auth flows, board read/write policies, guestbook/comments).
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
$_SERVER['REMOTE_ADDR'] = '127.0.0.1';
$_SERVER['HTTP_HOST'] = 'self.example.com';
$_SERVER['SCRIPT_NAME'] = '/api/index.php';
$_COOKIE = [];

// 1. v37 migration & idempotence + default mode = off
$pdo = db();
migrate($pdo, true);
migrate($pdo, true);
check((int) $pdo->query('SELECT MAX(version) FROM schema_version')->fetchColumn() >= 37, 'schema version >= 37');
foreach (['members', 'member_remember', 'member_rate'] as $t) {
    check((bool) $pdo->query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='$t'")->fetchColumn(), "table $t exists");
}
$me = call_route('route_me', [], 'GET')['data'];
check($me['membership']['mode'] === 'off', 'default membership mode is off');
check($me['member'] === null, 'not logged in initially');
check_fail('route_member_register', ['username' => 'alice', 'nick' => 'Alice', 'password' => 'password123'], 403, 'register rejected when mode off');

// 2. Admin enables open signup -> admin_username validation -> member signup -> unified admin login -> auto-login -> remember restore -> profile password change invalidates old token
$GLOBALS['test_admin'] = true;
check_fail('route_member_settings_save', ['mode' => 'open', 'signup_notice' => '지인 환영'], 400, 'admin_username required when enabling membership');
call_route('route_member_settings_save', ['mode' => 'open', 'signup_notice' => '지인 환영', 'admin_username' => 'Master_Admin']);
$pubMe = call_route('route_me', [], 'GET')['data'];
check(!array_key_exists('admin_username', $pubMe['membership']), 'route_me never exposes admin_username');
$pubSite = call_route('route_site', [], 'GET')['data'];
check(!array_key_exists('admin_username', $pubSite['membership']), 'route_site never exposes admin_username');
$admMemView = call_route('route_members', [], 'GET')['data'];
check($admMemView['settings']['admin_username'] === 'master_admin', 'route_members returns normalized admin_username to admin');
$GLOBALS['test_admin'] = false;

check_fail('route_member_register', ['username' => 'Master_Admin', 'nick' => '사칭', 'password' => 'secret1234'], 409, 'member cannot register admin_username');

$reg = call_route('route_member_register', ['username' => 'Alice_1', 'nick' => '앨리스', 'password' => 'secret1234', 'bio' => '반가워요'])['data'];
check($reg['pending'] === false && $reg['member']['username'] === 'alice_1' && $reg['member']['nick'] === '앨리스', 'open signup active + auto-login + lowercased username');
$_SERVER['HTTP_X_CSRF_TOKEN'] = $_SESSION['csrf'];
$aliceId = $reg['member']['id'];

$GLOBALS['test_admin'] = true;
check_fail('route_member_settings_save', ['mode' => 'open', 'signup_notice' => '지인 환영', 'admin_username' => 'alice_1'], 409, 'admin_username cannot collide with existing member');
$GLOBALS['test_admin'] = false;

// Logout & login with remember=true
call_route('route_member_logout');
check(!is_member(), 'logged out after member_logout');

// Unified login as admin (wrong password -> right password + remember -> changed admin_username)
check_fail('route_member_login', ['username' => 'master_admin', 'password' => 'wrongpass'], 401, 'unified admin login rejects wrong password');
$admLogin = call_route('route_member_login', ['username' => 'Master_Admin', 'password' => 'adminpass1234', 'remember' => true])['data'];
check($admLogin['admin'] === true && $admLogin['member'] === null && is_admin(), 'unified login authenticates admin');
check((int) $pdo->query('SELECT COUNT(*) FROM admin_remember')->fetchColumn() === 1, 'admin_remember token created via unified login');
$_SERVER['HTTP_X_CSRF_TOKEN'] = $_SESSION['csrf'];
call_route('route_member_settings_save', ['mode' => 'open', 'signup_notice' => '지인 환영', 'admin_username' => 'master_new']);
unset($_SESSION['admin']);
$GLOBALS['test_admin'] = false;
check_fail('route_member_login', ['username' => 'master_admin', 'password' => 'adminpass1234'], 401, 'old admin_username rejected after change');
$admLogin2 = call_route('route_member_login', ['username' => 'master_new', 'password' => 'adminpass1234'])['data'];
check($admLogin2['admin'] === true && is_admin(), 'new admin_username authenticates admin');
unset($_SESSION['admin']);
$GLOBALS['test_admin'] = false;
$_SERVER['HTTP_X_CSRF_TOKEN'] = $_SESSION['csrf'];

$login = call_route('route_member_login', ['username' => 'alice_1', 'password' => 'secret1234', 'remember' => true])['data'];
check($login['admin'] === false && $login['member']['id'] === $aliceId, 'login succeeded');
$_SERVER['HTTP_X_CSRF_TOKEN'] = $_SESSION['csrf'];
$remCount = (int) $pdo->query('SELECT COUNT(*) FROM member_remember WHERE member_id=' . $aliceId)->fetchColumn();
check($remCount === 1, 'member_remember token created');

// Profile update & password change clears remember tokens
call_route('route_member_profile_save', ['nick' => '새앨리스', 'current' => 'secret1234', 'new' => 'newsecret1234']);
check(current_member(true)['nick'] === '새앨리스', 'nick updated');
$remCountAfter = (int) $pdo->query('SELECT COUNT(*) FROM member_remember WHERE member_id=' . $aliceId)->fetchColumn();
check($remCountAfter === 0, 'password change cleared remember tokens');

// 3. Approval signup mode -> pending blocked -> admin approve -> login -> suspend kicks existing session
call_route('route_member_logout');
$GLOBALS['test_admin'] = true;
call_route('route_member_settings_save', ['mode' => 'approval', 'signup_notice' => '승인제 안내', 'admin_username' => 'master_new']);
$GLOBALS['test_admin'] = false;

$reg2 = call_route('route_member_register', ['username' => 'bob', 'nick' => '밥', 'password' => 'bobpass1234', 'bio' => '승인 부탁요'])['data'];
check($reg2['pending'] === true && $reg2['member'] === null, 'approval signup creates pending account');
check_fail('route_member_login', ['username' => 'bob', 'password' => 'bobpass1234'], 403, 'pending account cannot login');

$GLOBALS['test_admin'] = true;
$membersList = call_route('route_members', [], 'GET')['data'];
check($membersList['pending_count'] === 1, 'admin sees pending_count=1');
$bobRow = array_values(array_filter($membersList['members'], fn($m) => $m['username'] === 'bob'))[0];
call_route('route_member_approve', ['id' => $bobRow['id']]);
$GLOBALS['test_admin'] = false;

$bobLogin = call_route('route_member_login', ['username' => 'bob', 'password' => 'bobpass1234'])['data'];
$_SERVER['HTTP_X_CSRF_TOKEN'] = $_SESSION['csrf'];
check($bobLogin['member']['nick'] === '밥', 'approved bob can login');

// Admin suspends bob -> active session invalidated on next current_member check
$GLOBALS['test_admin'] = true;
call_route('route_member_update', ['id' => $bobRow['id'], 'nick' => '밥', 'status' => 'suspended', 'memo' => '테스트 정지']);
$GLOBALS['test_admin'] = false;
check(current_member(true) === null, 'suspended member session immediately invalidated');
check_fail('route_member_login', ['username' => 'bob', 'password' => 'bobpass1234'], 403, 'suspended member login blocked');

// 4. Board read_policy & write_policy enforcement + zero leakage in home/feed/site
$GLOBALS['test_admin'] = true;
$memBoardId = call_route('route_board_save', [
    'title' => '회원게시판', 'slug' => 'memb', 'type' => 'board', 'skin' => 'default',
    'read_policy' => 'member', 'write_policy' => 'member', 'enabled' => 1, 'show_recent' => 1
])['data']['id'];
$admBoardId = call_route('route_board_save', [
    'title' => '관리자노트', 'slug' => 'admb', 'type' => 'board', 'skin' => 'compact',
    'read_policy' => 'admin', 'write_policy' => 'admin', 'enabled' => 1, 'show_recent' => 1
])['data']['id'];
$memGbId = call_route('route_board_save', [
    'title' => '회원방명록', 'slug' => 'memgb', 'type' => 'guestbook', 'skin' => 'default',
    'read_policy' => 'public', 'write_policy' => 'member', 'enabled' => 1, 'show_recent' => 1
])['data']['id'];
// Cannot enable member write on non-default/compact skin (trpg)
check_fail('route_board_save', [
    'title' => '티알', 'slug' => 'trpgb', 'type' => 'board', 'skin' => 'trpg',
    'read_policy' => 'public', 'write_policy' => 'member', 'enabled' => 1, 'show_recent' => 1
], 400, 'member write rejected on trpg skin');

// Admin creates post in public board, member board, admin board
$_GET['board'] = 'board';
$pubPostId = call_route('route_save', ['kind' => 'rich', 'title' => '전체공개글', 'body' => '<p>public</p>'])['data']['id'];
$_GET['board'] = 'memb';
$admOnMemBoardPostId = call_route('route_save', ['kind' => 'rich', 'title' => '회원전용공지', 'body' => '<p>member</p>'])['data']['id'];
$_GET['board'] = 'admb';
$admOnlyPostId = call_route('route_save', ['kind' => 'rich', 'title' => '관리자비밀노트', 'body' => '<p>admin</p>'])['data']['id'];
$GLOBALS['test_admin'] = false;

// Guest cannot read member/admin boards or see them in home/feed/comments; admin board hidden from site_payload menus
$_GET['board'] = 'memb';
check_fail('route_posts', [], 401, 'guest blocked from member board with 401', 'GET');
$_GET['board'] = 'admb';
check_fail('route_posts', [], 403, 'guest blocked from admin board with 403', 'GET');
$guestSite = call_route('route_site', [], 'GET')['data'];
$guestSlugs = array_column($guestSite['boards'], 'slug');
check(in_array('memb', $guestSlugs, true), 'member board visible in public menu list');
check(!in_array('admb', $guestSlugs, true), 'admin board hidden from public menu list');
$guestHomeLabels = array_column(call_route('route_home', [], 'GET')['data']['recent'], 'label');
check(in_array('전체공개글', $guestHomeLabels, true), 'public post in recent');
check(!in_array('회원전용공지', $guestHomeLabels, true) && !in_array('관리자비밀노트', $guestHomeLabels, true), 'non-public posts excluded from recent for guest');
$feedTitles = array_column(call_route('route_feed', [], 'GET')['data']['posts'], 'title');
check(in_array('전체공개글', $feedTitles, true) && !in_array('회원전용공지', $feedTitles, true) && !in_array('관리자비밀노트', $feedTitles, true), 'neighbor feed strictly public only');
$_GET['target'] = 'post'; $_GET['target_id'] = (string) $admOnMemBoardPostId;
check_fail('route_comments', [], 401, 'guest blocked from comments on member board post', 'GET');
$_GET['target_id'] = (string) $admOnlyPostId;
check_fail('route_comments', [], 403, 'guest blocked from comments on admin board post', 'GET');

// Login as Alice -> can read memb + see in recent, blocked from admb, can write/edit/delete own rich post (not html/pdf or admin post)
call_route('route_member_login', ['username' => 'alice_1', 'password' => 'newsecret1234']);
$_SERVER['HTTP_X_CSRF_TOKEN'] = $_SESSION['csrf'];
$_GET['board'] = 'memb';
$memPosts = call_route('route_posts', [], 'GET')['data'];
check(count($memPosts) === 1, 'member can read memb posts');
$memHomeLabels = array_column(call_route('route_home', [], 'GET')['data']['recent'], 'label');
check(in_array('회원전용공지', $memHomeLabels, true) && !in_array('관리자비밀노트', $memHomeLabels, true), 'member sees member recent, still excludes admin recent');
$_GET['board'] = 'admb';
check_fail('route_posts', [], 403, 'member still blocked from admin board', 'GET');

$_GET['board'] = 'memb';
check_fail('route_save', ['kind' => 'html', 'title' => 'XSS시도', 'body' => '<script>1</script>'], 403, 'member blocked from html kind');
$alicePostId = call_route('route_save', ['kind' => 'rich', 'title' => '앨리스첫글', 'body' => '<p>안녕</p>'])['data']['id'];
$_GET['id'] = (string) $alicePostId;
$aliceView = call_route('route_post', [], 'GET')['data'];
check($aliceView['mine'] === true && $aliceView['author_nick'] === '새앨리스', 'member post has mine=true and updated author_nick');
// Edit own post works
call_route('route_save', ['id' => $alicePostId, 'kind' => 'rich', 'title' => '앨리스수정글', 'body' => '<p>수정</p>']);
// Cannot edit or delete admin post
check_fail('route_save', ['id' => $admOnMemBoardPostId, 'kind' => 'rich', 'title' => '남의글수정', 'body' => '<p>x</p>'], 403, 'member cannot edit admin post');
check_fail('route_delete', ['id' => $admOnMemBoardPostId], 403, 'member cannot delete admin post');
// Cannot write on admin-only board
$_GET['board'] = 'board';
check_fail('route_save', ['kind' => 'rich', 'title' => '무단글', 'body' => '<p>x</p>'], 401, 'member cannot write on admin-write board');
$_GET['board'] = 'memb';
call_route('route_delete', ['id' => $alicePostId]);

// 5. Guestbook & comments as member without passwords
$_GET['book'] = 'memgb';
$gbId = call_route('route_guestbook_save', ['msg' => '회원 비밀 방명록', 'is_secret' => true])['data']['id'];
$gbList = call_route('route_guestbook', [], 'GET')['data'];
check($gbList[0]['mine'] === true && $gbList[0]['locked'] === false && $gbList[0]['msg'] === '회원 비밀 방명록', 'member sees own secret guestbook');
// Logout -> locked to guest
call_route('route_member_logout');
$gbGuest = call_route('route_guestbook', [], 'GET')['data'];
check($gbGuest[0]['locked'] === true && $gbGuest[0]['mine'] === false, 'guestbook secret locked for guest');
check_fail('route_guestbook_save', ['msg' => '게스트작성', 'nick' => '손님', 'delete_password' => '1234'], 401, 'guest cannot post to member-only guestbook');

// Login as Alice -> comment on public post, edit/delete without password
call_route('route_member_login', ['username' => 'alice_1', 'password' => 'newsecret1234']);
$_SERVER['HTTP_X_CSRF_TOKEN'] = $_SESSION['csrf'];
$cid = call_route('route_comment_save', ['target' => 'post', 'target_id' => $pubPostId, 'msg' => '회원 비밀 댓글', 'is_secret' => true])['data']['id'];
$_GET['target'] = 'post'; $_GET['target_id'] = (string) $pubPostId;
$clist = call_route('route_comments', [], 'GET')['data'];
check($clist[0]['mine'] === true && $clist[0]['locked'] === false && $clist[0]['msg'] === '회원 비밀 댓글', 'member owns and sees own secret comment');
call_route('route_comment_edit', ['id' => $cid, 'msg' => '수정된 회원 댓글', 'is_secret' => false]);
call_route('route_comment_delete', ['id' => $cid]);

// 6. Deleting member sets member_id = NULL while preserving content
$_GET['book'] = 'memgb';
$GLOBALS['test_admin'] = true;
call_route('route_member_delete', ['id' => $aliceId]);
$GLOBALS['test_admin'] = false;
$gbRowAfter = $pdo->query('SELECT nick, member_id FROM guestbook WHERE id=' . $gbId)->fetch();
check($gbRowAfter['nick'] === '새앨리스' && $gbRowAfter['member_id'] === null, 'member delete nullifies member_id and preserves content');

echo "PASS: v37 migration, open/approval/suspend auth, remember invalidation, board read/write policies, home/feed isolation, guestbook/comments ownership\n";
