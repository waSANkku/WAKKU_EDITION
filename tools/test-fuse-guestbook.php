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
function ok($data = null, $meta = null) { throw new TestResponse($data); }
function fail($message, $code = 400) { throw new TestFailure($message, $code); }
function spam_check(...$texts) {}                                   // 스팸 키워드는 이 테스트 범위 밖이에요
require __DIR__ . '/../api/db.php';
require __DIR__ . '/../api/theme.php';
require __DIR__ . '/../api/manage.php';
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
$_SESSION = []; $_FILES = []; $_GET = ['book' => 'guestbook'];
$_SERVER['REMOTE_ADDR'] = '127.0.0.1';
// Use real schema migrations, then repeat to verify idempotence.
$pdo = db(); migrate($pdo, true);
$pdo->exec("UPDATE boards SET skin = 'fuse', write_policy = 'public' WHERE slug = 'guestbook' AND type = 'guestbook'");
check((int) $pdo->query('SELECT MAX(version) FROM schema_version')->fetchColumn() >= 38, 'schema version >= 38');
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
$_SESSION = [];      // 다른 방문자로 목록을 봐요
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

// 비밀글을 "열었다"는 것만으로는 작성자 본인이 아니에요(후세터는 열람 비밀번호와 글 비밀번호가 따로예요).
function expect_forbidden($route, $input, $message) {
    try { call_route($route, $input); } catch (TestFailure $error) { check($error->getCode() === 403, $message . ' status'); return; }
    throw new Exception($message);
}
function guest_session() { $_SESSION = ['csrf'=>'t']; $_SERVER['HTTP_X_CSRF_TOKEN'] = 't'; }
// 1) 관리자가 쓴 열람 비밀번호 비밀글: 비밀번호로 연 방문자가 지우거나 고칠 수 없어요.
$adminPost = call_route('route_guestbook_save', ['msg'=>'관리자 비밀글', 'is_secret'=>true, 'secret_pw'=>'open'])['id'];
$GLOBALS['test_admin'] = false;
guest_session();
call_route('route_fuse_unlock', ['id'=>$adminPost, 'password'=>'open']);
expect_forbidden('route_guestbook_delete', ['id'=>$adminPost], 'visitor deleted admin post after unlocking');
expect_forbidden('route_guestbook_edit_own', ['id'=>$adminPost, 'msg'=>'변조'], 'visitor edited admin post after unlocking');
check((int) $pdo->query('SELECT COUNT(*) FROM guestbook WHERE id=' . (int) $adminPost)->fetchColumn() === 1, 'admin post retained');
// 2) 다른 방문자 글: 열람 비밀번호만 아는 사람은 지울 수 없고, 글 비밀번호가 있어야 해요.
guest_session();
$guestPost = call_route('route_guestbook_save', ['nick'=>'작성자', 'msg'=>'방문자 비밀글', 'is_secret'=>true, 'secret_pw'=>'view', 'delete_password'=>'del'])['id'];
guest_session();
call_route('route_fuse_unlock', ['id'=>$guestPost, 'password'=>'view']);
expect_forbidden('route_guestbook_delete', ['id'=>$guestPost], 'viewer deleted post without delete password');
call_route('route_guestbook_delete', ['id'=>$guestPost, 'password'=>'del']);
// 3) 이 세션에서 직접 쓴 비밀글은 지금처럼 비밀번호를 다시 묻지 않고 지울 수 있어요.
guest_session();
$ownPost = call_route('route_guestbook_save', ['nick'=>'작성자', 'msg'=>'내 비밀글', 'is_secret'=>true, 'secret_pw'=>'view', 'delete_password'=>'del'])['id'];
call_route('route_guestbook_delete', ['id'=>$ownPost]);
check((int) $pdo->query('SELECT COUNT(*) FROM guestbook WHERE id=' . (int) $ownPost)->fetchColumn() === 0, 'author session deleted own post');

// 4) 후세터 접은 글(extra) 수정 검증: 관리자 수정(route_guestbook_edit) + 작성자 본인 수정(route_guestbook_edit_own) + 라우트 등록
$_SERVER['REMOTE_ADDR'] = '127.0.0.2';
$apiIndex = (string) file_get_contents(__DIR__ . '/../api/index.php');
check(strpos($apiIndex, "'guestbook_edit_own'") !== false, 'api/index.php registers guestbook_edit_own');
check(strpos($apiIndex, "'comment_edit'") !== false, 'api/index.php registers comment_edit');

guest_session();
$editTarget = call_route('route_guestbook_save', [
    'nick' => '작성자', 'msg' => '원본 본문', 'extra' => '원본 접은 글',
    'is_secret' => true, 'secret_pw' => 'viewpw', 'delete_password' => 'delpw'
])['id'];

// 작성자(비밀번호 확인)가 접은 글·본문을 수정하고, 본문 비운 채 접은 글만 남기는 수정도 허용돼야 해요.
guest_session();
call_route('route_guestbook_edit_own', [
    'id' => $editTarget, 'password' => 'delpw', 'msg' => '', 'extra' => '수정된 접은 글', 'is_secret' => false
]);
$r1 = $pdo->query('SELECT msg, extra, is_secret FROM guestbook WHERE id=' . (int) $editTarget)->fetch();
check($r1['msg'] === '' && $r1['extra'] === '수정된 접은 글' && (int) $r1['is_secret'] === 0, 'author edited extra-only & cleared secret');

// 세션 작성자가 접은 글 비우기(삭제) -> 본문이 있어야 통과하고 extra가 빈 문자열로 저장돼요.
try {
    call_route('route_guestbook_edit_own', ['id' => $editTarget, 'password' => 'delpw', 'msg' => '', 'extra' => '']);
    throw new Exception('empty msg and extra accepted');
} catch (TestFailure $e) { check($e->getCode() === 400, 'rejects empty msg when clearing extra'); }
call_route('route_guestbook_edit_own', ['id' => $editTarget, 'password' => 'delpw', 'msg' => '본문 복구', 'extra' => '']);
$r2 = $pdo->query('SELECT msg, extra FROM guestbook WHERE id=' . (int) $editTarget)->fetch();
check($r2['msg'] === '본문 복구' && $r2['extra'] === '', 'author cleared extra while keeping msg');

// 5000자 초과 접은 글은 거절돼야 해요.
try {
    call_route('route_guestbook_edit_own', ['id' => $editTarget, 'password' => 'delpw', 'msg' => '본문', 'extra' => str_repeat('가', 5001)]);
    throw new Exception('overlong extra accepted');
} catch (TestFailure $e) { check($e->getCode() === 400, 'rejects extra over 5000 chars'); }

// 관리자 수정(route_guestbook_edit): 접은 글·비밀글 설정 및 본문 비운 접은 글 전용 수정
$GLOBALS['test_admin'] = true;
call_route('route_guestbook_edit', [
    'id' => $editTarget, 'nick' => '수정닉', 'msg' => '', 'extra' => '관리자가 고친 접은 글', 'is_secret' => true
]);
$r3 = $pdo->query('SELECT nick, msg, extra, is_secret FROM guestbook WHERE id=' . (int) $editTarget)->fetch();
check($r3['nick'] === '수정닉' && $r3['msg'] === '' && $r3['extra'] === '관리자가 고친 접은 글' && (int) $r3['is_secret'] === 1, 'admin edited extra and is_secret');
call_route('route_guestbook_edit', [
    'id' => $editTarget, 'nick' => '수정닉', 'msg' => '최종 본문', 'extra' => '', 'is_secret' => false
]);
$r4 = $pdo->query('SELECT msg, extra, is_secret FROM guestbook WHERE id=' . (int) $editTarget)->fetch();
check($r4['msg'] === '최종 본문' && $r4['extra'] === '' && (int) $r4['is_secret'] === 0, 'admin cleared extra and secret');
$GLOBALS['test_admin'] = false;

echo "PASS: migrations, extra save/list/unlock/edit/admin, anonymous delete & edit authentication, password boundaries, unlock is not ownership\n";
