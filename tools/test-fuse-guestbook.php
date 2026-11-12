<?php
// In-memory integration check: never connects to the installed site's database.
declare(strict_types=1);
class TestResponse extends Exception { public $data; public function __construct($data) { $this->data = $data; } }
class TestFailure extends Exception {}
$GLOBALS['test_admin'] = false;
$GLOBALS['test_input'] = [];
function cfg($key, $default = null) { return ['db_dsn'=>'sqlite::memory:', 'db_user'=>null, 'db_pass'=>null, 'admin_hash'=>'integration-test'][$key] ?? $default; }
function starts_with($s, $prefix) { return strncmp($s, $prefix, strlen($prefix)) === 0; }
function is_admin() { return $GLOBALS['test_admin']; }
function require_admin() { if (!is_admin()) fail('admin required'); }
function json_body() { return $GLOBALS['test_input']; }
function instance($type) { return ['id'=>1, 'skin'=>'fuse', 'write_policy'=>'public']; }
function ok($data = null, $meta = null) { throw new TestResponse($data); }
function fail($message, $code = 400) { throw new TestFailure($message, $code); }
require __DIR__ . '/../api/db.php';
require __DIR__ . '/../api/activity.php';
require __DIR__ . '/../api/comments.php';
require __DIR__ . '/../api/fuse.php';
require __DIR__ . '/../api/guestbook.php';
function call_route($name, $input) {
    $GLOBALS['test_input'] = $input;
    try { $name(); } catch (TestResponse $response) { return $response->data; }
    throw new Exception('Missing response');
}
function check($condition, $message) { if (!$condition) throw new Exception($message); }
$_SESSION = []; $_FILES = []; $_GET = [];
$_SERVER['REMOTE_ADDR'] = '127.0.0.1';
// Use real schema migrations, then repeat to verify idempotence.
$pdo = db(); migrate($pdo, true);
check((int) $pdo->query('SELECT MAX(version) FROM schema_version')->fetchColumn() === 33, 'schema version');
$upgrade = new PDO('sqlite::memory:');
$upgrade->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
$upgrade->exec('CREATE TABLE schema_version(version INT); INSERT INTO schema_version VALUES(29); CREATE TABLE guestbook(id INTEGER PRIMARY KEY)');
migrate($upgrade, true); migrate($upgrade, true);
check(in_array('delete_pw', array_column($upgrade->query('PRAGMA table_info(guestbook)')->fetchAll(), 'name'), true), 'upgrade from existing schema');
check(password_verify(str_repeat('a', 72), guestbook_delete_password(str_repeat('a', 72))), '72-byte password');
$extra = "접은 글 테스트\n둘째 줄 😀";
$saved = call_route('route_guestbook_save', ['nick'=>'방문자', 'msg'=>'본문 [숨김]', 'extra'=>$extra, 'is_secret'=>true, 'secret_pw'=>'1', 'delete_password'=>'가']);
$id = $saved['id'];
check($saved['extra_saved'], 'saved flag');
$row = $pdo->query('SELECT * FROM guestbook WHERE id=' . (int) $id)->fetch();
check($row['extra'] === $extra, 'extra database round trip');
check(password_verify('가', $row['delete_pw']), 'one-character delete password');
$locked = call_route('route_guestbook', []);
check($locked[0]['has_extra'] && $locked[0]['extra'] === '', 'locked extra metadata');
check(!isset($locked[0]['delete_pw']), 'delete hash must not be exposed');
$unlocked = call_route('route_fuse_unlock', ['id'=>$id, 'password'=>'1']);
check($unlocked['extra'] === $extra, 'unlocked extra content');
try { call_route('route_guestbook_delete', ['id'=>$id, 'password'=>'wrong']); throw new Exception('wrong password accepted'); }
catch (TestFailure $error) { check($error->getCode() === 403, 'wrong-password status'); }
check((int) $pdo->query('SELECT COUNT(*) FROM guestbook')->fetchColumn() === 1, 'wrong password retained post');
call_route('route_guestbook_delete', ['id'=>$id, 'password'=>'가']);
check((int) $pdo->query('SELECT COUNT(*) FROM guestbook')->fetchColumn() === 0, 'correct password deleted post');
foreach (['', str_repeat('a', 73), "a\0b", []] as $bad) {
    try { guestbook_delete_password($bad); throw new Exception('invalid password accepted'); } catch (TestFailure $error) {}
}
check(fuse_extra(['extra'=>"보존\0\x01\t\n내용"]) === "보존\t\n내용", 'control characters');
try { fuse_extra(['extra'=>"\xff"]); throw new Exception('invalid UTF-8 silently discarded'); } catch (TestFailure $error) {}
$GLOBALS['test_admin'] = true;
$saved = call_route('route_guestbook_save', ['msg'=>'관리자 본문', 'extra'=>$extra, 'is_secret'=>true]);
$row = $pdo->query('SELECT * FROM guestbook WHERE id=' . (int) $saved['id'])->fetch();
check($row['nick'] === '관리자', 'admin nickname omitted');
check(activity_present($row, 'guestbook')['extra'] === $extra, 'admin extra content');
call_route('route_guestbook_delete', ['id'=>$saved['id']]);
echo "PASS: migrations, extra save/list/unlock/admin, anonymous delete authentication, password boundaries\n";
