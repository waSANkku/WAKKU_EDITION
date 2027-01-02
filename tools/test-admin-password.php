<?php
// 관리자 비밀번호 변경 검사: 비밀번호를 바꿔도 저장된 API 키가 그대로 읽혀야 해요. 임시 폴더·메모리 DB만 써요(설치된 사이트는 건드리지 않아요).
// Run: tools\php\php.exe tools\test-admin-password.php
declare(strict_types=1);
class TestFailure extends Exception {}
$GLOBALS['conf'] = sys_get_temp_dir() . '/nh-config-' . bin2hex(random_bytes(4)) . '.php';
function write_conf(string $hash): void { file_put_contents($GLOBALS['conf'], "<?php\nreturn " . var_export(['db_dsn' => 'sqlite::memory:', 'db_user' => null, 'db_pass' => null, 'admin_hash' => $hash, 'per_page' => 10], true) . ";\n"); }
function cfg($key, $default = null) { $c = require $GLOBALS['conf']; return array_key_exists($key, $c) ? $c[$key] : $default; }   // 요청마다 새로 읽는 것처럼
function starts_with($s, $prefix) { return strncmp($s, $prefix, strlen($prefix)) === 0; }
function ok($data = null, $meta = null) {}
function fail($message, $code = 400) { throw new TestFailure($message, $code); }
function is_admin() { return true; }
function require_admin() {}
function json_body() { return []; }
require __DIR__ . '/../api/db.php';
require __DIR__ . '/../api/secrets.php';
function check($condition, $message) { if (!$condition) throw new Exception('FAIL ' . $message); echo "ok  $message\n"; }
function fails(callable $fn, $message) { try { $fn(); } catch (TestFailure $e) { echo "ok  $message\n"; return; } throw new Exception('FAIL ' . $message); }

const PW_OLD = 'old-password-1234';
const PW_NEW = 'brand-new-password-5678';
write_conf(password_hash(PW_OLD, PASSWORD_DEFAULT));
$pdo = db(); migrate($pdo, true);

secret_setting_set('secret:imgbb_key', secret_encrypt('IMGBB-KEY-1234567890'));
secret_setting_set('secret:datago_key', secret_encrypt('DATAGO-KEY-ABCDEFGH'));
secret_setting_set('secret:imgur_client_id', 'v1:garbage-that-cannot-be-decrypted');
check(api_key('imgbb_key') === 'IMGBB-KEY-1234567890', '변경 전에는 키가 읽혀요');

$before = file_get_contents($GLOBALS['conf']);
fails(function () { admin_password_change('wrong-password-0000', PW_NEW, $GLOBALS['conf']); }, '현재 비밀번호가 틀리면 거절');
fails(function () { admin_password_change(PW_OLD, 'seven-7', $GLOBALS['conf']); }, '새 비밀번호가 8자 미만이면 거절');
fails(function () { admin_password_change(PW_OLD, '고양이', $GLOBALS['conf']); }, '한글도 글자 수로 세서 8자 미만이면 거절');
fails(function () { admin_password_change(PW_OLD, str_repeat('a', 73), $GLOBALS['conf']); }, '새 비밀번호가 72바이트를 넘으면 거절');
fails(function () { admin_password_change(PW_OLD, PW_OLD, $GLOBALS['conf']); }, '현재와 같은 비밀번호면 거절');
check(file_get_contents($GLOBALS['conf']) === $before, '거절된 요청은 설정 파일을 바꾸지 않아요');
check(api_key('imgbb_key') === 'IMGBB-KEY-1234567890', '거절된 뒤에도 키는 그대로');

admin_password_change(PW_OLD, PW_NEW, $GLOBALS['conf']);
$after = require $GLOBALS['conf'];
check(password_verify(PW_NEW, $after['admin_hash']) && !password_verify(PW_OLD, $after['admin_hash']), '설정 파일에 새 비밀번호 해시가 저장돼요');
check($after['per_page'] === 10 && $after['db_dsn'] === 'sqlite::memory:', '다른 설정 값은 그대로예요');
check(api_key('imgbb_key') === 'IMGBB-KEY-1234567890', '비밀번호를 바꿔도 IMGBB 키가 유지돼요');
check(api_key('datago_key') === 'DATAGO-KEY-ABCDEFGH', '비밀번호를 바꿔도 공공데이터 키가 유지돼요');
check(secret_setting_get('secret:imgur_client_id') === null, '원래 읽을 수 없던 키 찌꺼기는 정리돼요');
check(!is_file($GLOBALS['conf'] . '.tmp'), '임시 파일이 남지 않아요');

admin_password_change(PW_NEW, 'another-password-9999', $GLOBALS['conf']);     // 연속 변경
check(api_key('imgbb_key') === 'IMGBB-KEY-1234567890', '두 번 바꿔도 키가 유지돼요');
admin_password_change('another-password-9999', 'eight-88', $GLOBALS['conf']);
check(password_verify('eight-88', (require $GLOBALS['conf'])['admin_hash']), '딱 8자면 바꿀 수 있어요');

unlink($GLOBALS['conf']);
echo "all ok\n";
