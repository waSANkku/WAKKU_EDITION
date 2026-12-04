<?php
declare(strict_types=1);
// 설치 마법사: 환경 점검 -> DB·관리자 정보 입력 -> 테이블 생성 -> 설정 파일 저장. PHP 7.4 호환 문법만 사용합니다.
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
$root = dirname(__DIR__);
$configPath = $root . '/api/config.php';
if (is_file($configPath)) { http_response_code(403); exit('이미 설치된 사이트입니다. 설치 프로그램은 잠겨 있습니다.'); }
session_name('nh_install_' . substr(hash('sha256', $root), 0, 12));
session_set_cookie_params(['httponly' => true, 'samesite' => 'Strict', 'secure' => !empty($_SERVER['HTTPS'])]);
session_start();
if (empty($_SESSION['token'])) { $_SESSION['token'] = bin2hex(random_bytes(24)); }

function esc(string $value): string { return htmlspecialchars($value, ENT_QUOTES, 'UTF-8'); }

/** 서버 환경 점검. 반환: [행 목록, 설치를 막는 문제 수]. 행 = [이름, ok|warn|fail, 설명] */
function install_checks(string $root): array
{
    $rows = [];
    $add = function (string $name, string $state, string $note) use (&$rows) { $rows[] = [$name, $state, $note]; };
    $php = version_compare(PHP_VERSION, '7.4.0', '>=');
    $add('PHP 버전 ' . PHP_VERSION, $php ? 'ok' : 'fail', $php ? '' : 'PHP 7.4 이상이 필요해요. 호스팅 관리 페이지에서 PHP 버전을 올려 주세요.');
    foreach ([['pdo_mysql', 'DB 연결(pdo_mysql)', 'fail', 'DB를 쓸 수 없어요. 호스팅의 PHP 확장 설정에서 pdo_mysql 또는 mysqlnd를 켜 주세요.'],
              ['mbstring', '문자열 처리(mbstring)', 'fail', '한글 처리에 필요해요. 호스팅의 PHP 확장 설정에서 켜 주세요.'],
              ['openssl', '암호화(openssl)', 'warn', '없으면 관리자의 API 키 저장이 거부돼요. 나머지 기능은 동작해요.'],
              ['gd', '이미지 처리(gd)', 'warn', '없으면 방명록·댓글 사진 첨부와 썸네일 처리가 제한돼요.'],
              ['fileinfo', '파일 형식 검사(fileinfo)', 'warn', '없으면 파일 업로드 검사가 제한돼요.'],
              ['curl', '외부 연결(curl)', 'warn', '없으면 IMGUR·IMGBB 업로드와 공휴일 불러오기가 동작하지 않아요.']] as $ext) {
        $has = extension_loaded($ext[0]);
        $add($ext[1], $has ? 'ok' : $ext[2], $has ? '' : $ext[3]);
    }
    $api = $root . '/api';
    $apiOk = is_writable($api);
    $add('api 폴더 쓰기 권한', $apiOk ? 'ok' : 'warn', $apiOk ? '' : '설정 파일을 자동 저장할 수 없어요. 괜찮아요. 설치 마지막에 설정 파일을 내려받아 직접 올리는 방법으로 안내해 드려요.');
    $up = $root . '/uploads';
    if (!is_dir($up)) { @mkdir($up, 0755, true); }
    if (is_dir($up) && !is_writable($up)) { @chmod($up, 0755); if (!is_writable($up)) { @chmod($up, 0775); } }
    $upOk = is_dir($up) && is_writable($up);
    $add('uploads 폴더 쓰기 권한', $upOk ? 'ok' : 'warn', $upOk ? '' : 'FTP 프로그램에서 uploads 폴더의 권한(속성)을 755 또는 775로 바꿔 주세요. 안 바꾸면 파일 첨부가 안 돼요.');
    $missing = [];
    foreach (['.htaccess', 'api/.htaccess', 'uploads/.htaccess'] as $file) { if (!is_file($root . '/' . $file)) { $missing[] = $file; } }
    $add('보안 설정 파일(.htaccess)', $missing ? 'warn' : 'ok', $missing ? '없는 파일: ' . implode(', ', $missing) . ' - 숨김 파일이라 업로드에서 빠지기 쉬워요. FTP에서 숨김 파일 표시를 켜고 다시 올려 주세요.' : '');
    $soft = strtolower((string) ($_SERVER['SERVER_SOFTWARE'] ?? ''));
    if (strpos($soft, 'nginx') !== false) { $add('웹서버(nginx)', 'warn', 'nginx는 .htaccess가 적용되지 않아요. config·DB·업로드 폴더 접근 차단을 서버 설정에 직접 추가해야 해요(INSTALL.md 참고).'); }
    $https = !empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off';
    $add('HTTPS 접속', $https ? 'ok' : 'warn', $https ? '' : '지금은 암호화되지 않은 http예요. 관리자 비밀번호를 입력하기 전에 호스팅에서 SSL(HTTPS)을 켜는 걸 권장해요.');
    $fails = 0;
    foreach ($rows as $row) { if ($row[1] === 'fail') { $fails++; } }
    return [$rows, $fails];
}

/** PDO 오류를 비전문가도 이해할 수 있는 문장으로 바꿉니다. */
function install_db_message(PDOException $e): string
{
    $code = (int) ($e->errorInfo[1] ?? 0);
    if ($code === 0) { $code = (int) $e->getCode(); }
    $text = strtolower($e->getMessage());
    if ($code === 1045) { return 'DB 아이디 또는 비밀번호가 맞지 않아요. 호스팅 DB 정보를 다시 확인해 주세요.'; }
    if ($code === 1044) { return '이 DB 사용자에게 해당 DB를 쓸 권한이 없어요. 호스팅에서 사용자와 DB가 연결되어 있는지 확인해 주세요.'; }
    if ($code === 1049) { return 'DB 이름이 맞지 않거나 DB가 아직 없어요. 호스팅 관리 페이지에서 DB를 먼저 만들고 이름을 정확히 입력해 주세요.'; }
    if ($code === 2002 || $code === 2006 || strpos($text, 'getaddrinfo') !== false || strpos($text, 'connection refused') !== false || strpos($text, 'timed out') !== false) {
        return 'DB 서버에 연결하지 못했어요. DB 호스트 주소를 확인해 주세요. 대부분 localhost이고, 호스팅이 따로 안내한 주소(예: db.호스팅.com)를 쓰는 곳도 있어요.';
    }
    if ($code === 1064) { return 'DB 버전과 맞지 않는 SQL이 있어 테이블을 만들지 못했어요. 최신 설치 파일로 다시 올려 주세요. (오류 1064)'; }
    if ($code === 1142 || $code === 1143) { return 'DB 테이블을 만들지 못했어요. 이 DB 사용자에게 테이블 생성 권한이 있는지 확인해 주세요. (오류 ' . $code . ')'; }
    return 'DB 연결 또는 테이블 생성에 실패했어요. DB 정보와 권한을 확인해 주세요.' . ($code ? ' (오류 ' . $code . ')' : '');
}

[$checks, $blocking] = install_checks($root);
$error = ''; $done = ''; $manualConfig = ''; $needReuse = false;
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        if (!is_string($_POST['token'] ?? null) || !hash_equals($_SESSION['token'], $_POST['token'])) { throw new RuntimeException('새로고침한 뒤 다시 설치해 주세요.'); }
        if ($blocking > 0) { throw new RuntimeException('위의 필수 항목(빨간색)을 먼저 해결해 주세요.'); }
        $password = (string) ($_POST['password'] ?? '');
        if (strlen($password) < 12 || strlen($password) > 72) { throw new RuntimeException('관리자 비밀번호는 12~72바이트로 입력해 주세요. (영문·숫자 12자 이상이면 돼요)'); }
        if ($password !== (string) ($_POST['password_confirm'] ?? '')) { throw new RuntimeException('비밀번호 확인이 일치하지 않아요.'); }
        $title = trim((string) ($_POST['title'] ?? ''));
        if ($title === '' || mb_strlen($title) > 80) { throw new RuntimeException('사이트 이름을 1~80자로 입력해 주세요.'); }
        $host = trim((string) ($_POST['host'] ?? 'localhost')); $name = trim((string) ($_POST['account'] ?? ''));
        $port = '';
        if (preg_match('/^(.+):(\d{1,5})$/D', $host, $m)) { $host = $m[1]; $port = ';port=' . $m[2]; }
        if (!preg_match('/^[a-zA-Z0-9_.-]+$/D', $host) || !preg_match('/^[a-zA-Z0-9_-]+$/D', $name)) { throw new RuntimeException('DB 호스트와 DB 이름에는 영문·숫자·_·-·. 만 쓸 수 있어요. 앞뒤 공백도 확인해 주세요.'); }
        $user = $name; /* ponytail: DB 이름 = DB 사용자 = 계정 아이디 */ $dbPass = (string) ($_POST['db_password'] ?? '');
        $base = 'mysql:host=' . $host . $port . ';charset=utf8mb4';
        $opts = [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_TIMEOUT => 8];
        $config = ['db_dsn' => $base . ';dbname=' . $name, 'db_user' => $user, 'db_pass' => $dbPass,
            'admin_hash' => password_hash($password, PASSWORD_DEFAULT), 'max_pdf' => 20 * 1024 * 1024, 'max_img' => 5 * 1024 * 1024, 'per_page' => 10];
        try {
            $pdo = new PDO($config['db_dsn'], $user, $dbPass, $opts);
        } catch (PDOException $e) {
            // DB만 없는 경우 권한이 되면 직접 만들어 봅니다(대부분의 공유 호스팅은 거부하므로 실패하면 안내만 합니다).
            if ((int) ($e->errorInfo[1] ?? 0) !== 1049) { throw $e; }
            try {
                (new PDO($base, $user, $dbPass, $opts))->exec('CREATE DATABASE `' . $name . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
                $pdo = new PDO($config['db_dsn'], $user, $dbPass, $opts);
            } catch (PDOException $inner) { throw $e; }
        }
        $used = false;
        try { $pdo->query('SELECT 1 FROM settings LIMIT 1'); $used = true; } catch (PDOException $e) { $used = false; }
        if ($used && empty($_POST['reuse'])) {
            $needReuse = true;
            throw new RuntimeException('이 DB에는 이미 사이트 데이터가 있어요. 기존 글을 그대로 쓰며 이어서 설치하려면 아래 체크박스를 선택하고, 새로 시작하려면 비어 있는 다른 DB를 사용해 주세요.');
        }
        require $root . '/api/db.php';
        migrate($pdo, false);
        if (!$used) {
            $pdo->prepare("UPDATE settings SET value=? WHERE name='site'")->execute([json_encode(['title' => $title, 'home' => 'c'], JSON_UNESCAPED_UNICODE)]);
        }
        $php = "<?php\nreturn " . var_export($config, true) . ";\n";
        $apiDir = dirname($configPath);
        $saved = false;
        if (is_writable($apiDir)) {
            // 원자적 게시: 요청이 쓰다 만 설정 파일을 읽는 일이 없고, link()는 동시 설치가 서로 덮어쓰지 못하게 합니다.
            $temp = tempnam($apiDir, '.install-');
            if ($temp !== false) {
                try {
                    if (file_put_contents($temp, $php) !== false) {
                        @chmod($temp, 0600);
                        // 일부 호스팅은 disable_functions로 link()를 막아 두는데, 이때 호출하면 @로도 못 막는 Fatal Error가 나요.
                        $saved = function_exists('link') ? @link($temp, $configPath) : false;
                        if (!$saved && !is_file($configPath)) { $saved = @rename($temp, $configPath); }
                    }
                } finally { @unlink($temp); }
            }
        }
        if ($saved) { @chmod($apiDir, 0755); } // 설치 직후 api 폴더 쓰기 권한 회수(실패해도 설치는 성공)
        $_SESSION = []; session_destroy();
        if ($saved) { $done = 'auto'; }
        else { $done = 'manual'; $manualConfig = $php; }
    } catch (PDOException $e) { error_log('[install] DB setup failed: ' . (int) ($e->errorInfo[1] ?? 0)); $error = install_db_message($e); }
    catch (Throwable $e) { $error = $e->getMessage(); }
}
$val = function (string $key, string $default = '') { return esc((string) ($_POST[$key] ?? $default)); };
$icons = ['ok' => '✔', 'warn' => '!', 'fail' => '✖'];
?>
<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>사이트 설치</title><link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"><link rel="stylesheet" href="../admin/admin.css">
<style>
.checks{list-style:none;margin:12px 0 24px;padding:0;display:grid;gap:6px}
.checks li{display:grid;grid-template-columns:22px 1fr;gap:8px;font-size:14px;line-height:1.5}
.checks .mark{font-weight:700;text-align:center}
.checks .ok .mark{color:#4ade80}.checks .warn .mark{color:#fbbf24}.checks .fail .mark{color:#f87171}
.checks small{display:block;opacity:.75}
.steps{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 18px;font-size:13px;opacity:.8}
textarea.cfg{width:100%;min-height:200px;font:12px/1.5 ui-monospace,Consolas,monospace}
.inline{display:flex;gap:8px;align-items:flex-start;font-size:14px}
.inline input{width:auto;margin-top:4px}
#pwmsg{font-size:13px;min-height:1.2em}
</style></head><body><main>
<h1>사이트 설치</h1>
<?php if ($done === 'auto'): ?>
<p>설치를 마쳤습니다. 설정 파일이 저장되었고 설치 프로그램은 자동으로 잠겼습니다.</p>
<p class="hint">보안을 위해 FTP에서 <code>install</code> 폴더를 삭제해도 됩니다(삭제하지 않아도 잠겨 있어요). <code>api</code> 폴더 권한은 설치 프로그램이 755로 낮췄어요. 혹시 777로 남아 있다면 FTP에서 755로 바꿔 주세요.</p>
<a class="action" href="../admin/">관리자 로그인</a><a class="action" href="../">사이트 열기</a>
<?php elseif ($done === 'manual'): ?>
<p>DB와 테이블은 만들어졌어요. 하지만 <code>api</code> 폴더에 쓸 권한이 없어서 설정 파일은 직접 올려 주셔야 해요.</p>
<ol>
<li>아래 버튼으로 <code>config.php</code>를 내려받아요.</li>
<li>FTP로 <code>api</code> 폴더에 올려요(파일 이름은 정확히 <code>config.php</code>).</li>
<li>올리면 설치 프로그램이 자동으로 잠기고, 사이트 주소로 접속하면 바로 열려요.</li>
</ol>
<p class="hint">이 파일에는 DB 비밀번호와 관리자 비밀번호 해시가 들어 있어요. 다른 사람에게 보내지 말고, 올린 뒤 내 컴퓨터에서는 지워 주세요. 파일을 올리기 전까지는 설치 화면이 열려 있으니 서둘러 올려 주세요.</p>
<a class="action" download="config.php" href="data:text/plain;charset=utf-8,<?= rawurlencode($manualConfig) ?>">config.php 내려받기</a>
<details><summary>내려받기가 안 되면 내용을 복사해 직접 만들기</summary><textarea class="cfg" readonly onclick="this.select()"><?= esc($manualConfig) ?></textarea></details>
<?php else: ?>
<p class="hint">3분이면 끝나요. 호스팅에서 빈 MariaDB(MySQL) 데이터베이스를 하나 만들고 그 정보를 입력하면 됩니다. 이 사이트 전용 DB를 사용해 주세요.</p>
<div class="steps"><span>① 환경 점검</span><span>→</span><span>② DB·관리자 정보 입력</span><span>→</span><span>③ 완료</span></div>
<h2>① 서버 환경 점검</h2>
<ul class="checks">
<?php foreach ($checks as [$label, $state, $note]): ?>
<li class="<?= $state ?>"><span class="mark"><?= $icons[$state] ?></span><span><?= esc($label) ?><?php if ($note !== ''): ?><small><?= esc($note) ?></small><?php endif; ?></span></li>
<?php endforeach; ?>
</ul>
<?php if ($blocking > 0): ?>
<p role="alert">빨간색(✖) 항목 때문에 설치할 수 없어요. 호스팅 관리 페이지에서 해결하거나 호스팅 고객센터에 문의한 뒤 이 페이지를 새로고침해 주세요.</p>
<?php else: ?>
<?php if ($blocking === 0 && array_filter($checks, function ($row) { return $row[1] === 'warn'; })): ?><p class="hint">노란색(!) 항목은 설치에는 문제없지만 일부 기능이 제한될 수 있어요.</p><?php endif; ?>
<h2>② 정보 입력</h2>
<?php if ($error): ?><p role="alert"><?= esc($error) ?></p><?php endif; ?>
<form method="post"><input type="hidden" name="token" value="<?= esc($_SESSION['token']) ?>">
<label>사이트 이름<input name="title" value="<?= $val('title', 'WAKKU HOME') ?>" maxlength="80" required></label>
<label>DB 호스트<input name="host" value="<?= $val('host', 'localhost') ?>" required><small>대부분 localhost예요. 호스팅이 다른 주소를 안내했다면 그대로 입력하세요(포트는 주소:3306 형식).</small></label>
<label>호스팅 계정 아이디<input name="account" value="<?= $val('account') ?>" required autocomplete="off"><small>DB 이름과 DB 사용자로 함께 쓰여요.</small></label>
<label>DB 비밀번호<input name="db_password" type="password" autocomplete="off"></label>
<label>관리자 비밀번호<input id="pw" name="password" type="password" minlength="12" required autocomplete="new-password"><small>12자 이상. 다른 사이트와 다른 비밀번호를 사용해 주세요. 사이트 관리자 로그인에 쓰여요.</small></label>
<label>관리자 비밀번호 확인<input id="pw2" name="password_confirm" type="password" minlength="12" required autocomplete="new-password"></label>
<div id="pwmsg" aria-live="polite"></div>
<label class="inline"><input type="checkbox" id="show"> 비밀번호 보기</label>
<?php if ($needReuse): ?><label class="inline"><input type="checkbox" name="reuse" value="1"> 이 DB의 기존 데이터를 그대로 유지하고 이어서 설치합니다</label><?php endif; ?>
<button>설치 시작</button></form>
<script>
(function(){var a=document.getElementById('pw'),b=document.getElementById('pw2'),m=document.getElementById('pwmsg'),s=document.getElementById('show');
function u(){if(!a.value&&!b.value){m.textContent='';return}
m.textContent=a.value.length<12?'비밀번호가 짧아요 ('+a.value.length+'/12자)':(b.value?(a.value===b.value?'✔ 일치해요':'확인 칸이 달라요'):'')}
a.addEventListener('input',u);b.addEventListener('input',u);
s.addEventListener('change',function(){a.type=b.type=s.checked?'text':'password'})})();
</script>
<?php endif; ?>
<?php endif; ?></main></body></html>
