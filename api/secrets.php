<?php
// 외부 서비스 API 키 저장소.
//  · DB에는 AES-256-GCM으로 암호화한 값만 저장해요. 암호화 키는 DB 밖의 서버 설정(config.php)에서만 만들어져서 DB만 유출돼도 열 수 없어요.
//  · 저장 후에는 어떤 응답에도 값을 다시 보내지 않아요(등록 여부만). 값은 서버 안에서 외부 API를 부를 때만 복호화해요.
//  · 키 값은 로그·오류 메시지에 남기지 않아요. PHP 7.4 호환.
declare(strict_types=1);

require_once __DIR__ . '/skins.php';

const API_KEYS = [
    'imgur_client_id' => ['label' => 'IMGUR Client-ID', 'hint' => 'TRPG 썸네일을 IMGUR에 올릴 때 써요.'],
    'imgbb_key' => ['label' => 'IMGBB API 키', 'hint' => 'TRPG 썸네일을 IMGBB에 올릴 때 써요.'],
    'gdrive_client_id' => ['label' => 'Google Drive · Client ID', 'hint' => '앨범 이미지를 내 Drive에 올릴 때 써요. OAuth 클라이언트 ID.'],
    'gdrive_client_secret' => ['label' => 'Google Drive · Client Secret', 'hint' => '위 클라이언트의 보안 비밀.'],
    'gdrive_refresh_token' => ['label' => 'Google Drive · Refresh Token', 'hint' => 'drive 범위로 발급한 토큰. 발급 방법은 INSTALL.md의 앨범 항목을 보세요.'],
    'datago_key' => ['label' => '공공데이터포털 서비스키', 'hint' => '특일 정보(한국 공휴일) 조회에 써요. 인증키(Decoding)를 붙여 넣으세요.'],
];

function api_key_catalog(): array
{
    $keys = API_KEYS;
    foreach (skin_catalog() as $skin) {
        foreach ($skin['api_keys'] ?? [] as $name => $meta) {
            if (!isset($keys[$name]) && preg_match('/^[a-z][a-z0-9_]{0,32}$/D', (string) $name) &&
                is_array($meta) && is_string($meta['label'] ?? null) && is_string($meta['hint'] ?? null)) {
                $keys[$name] = $meta;
            }
        }
    }
    return $keys;
}

function secret_setting_get(string $name): ?string
{
    $st = db()->prepare('SELECT value FROM settings WHERE name = ?');
    $st->execute([$name]);
    $v = $st->fetchColumn();
    return $v === false ? null : (string) $v;
}

function secret_setting_set(string $name, ?string $value): void
{
    $pdo = db();
    $pdo->beginTransaction();
    $pdo->prepare('DELETE FROM settings WHERE name = ?')->execute([$name]);
    if ($value !== null) { $pdo->prepare('INSERT INTO settings (name, value) VALUES (?, ?)')->execute([$name, $value]); }
    $pdo->commit();
}

function secret_ready(): bool
{
    return function_exists('openssl_encrypt') && function_exists('hash_hkdf') && in_array('aes-256-gcm', openssl_get_cipher_methods(), true);
}

// 키 재료 = 서버 설정(관리자 해시·DB 비밀번호) + DB에 둔 무작위 salt. $adminHash를 주면 그 해시로 만들어요(비밀번호 변경 때 다시 암호화하려고).
function secret_key_bytes(?string $adminHash = null): string
{
    $salt = secret_setting_get('secret_salt');
    if ($salt === null) { $salt = bin2hex(random_bytes(16)); secret_setting_set('secret_salt', $salt); }
    $material = ($adminHash ?? (string) cfg('admin_hash', '')) . '|' . (string) cfg('db_pass', '') . '|' . (string) cfg('db_dsn', '');
    return hash_hkdf('sha256', $material, 32, 'nebula-api-keys-v1', $salt);
}

function secret_encrypt(string $plain, ?string $adminHash = null): string
{
    $iv = random_bytes(12);
    $tag = '';
    $cipher = openssl_encrypt($plain, 'aes-256-gcm', secret_key_bytes($adminHash), OPENSSL_RAW_DATA, $iv, $tag);
    if ($cipher === false) { fail('키를 안전하게 저장하지 못했어요.', 500); }
    return 'v1:' . base64_encode($iv . $tag . $cipher);
}

function secret_decrypt(string $blob, ?string $adminHash = null): string
{
    if (strncmp($blob, 'v1:', 3) !== 0) { return ''; }
    $raw = base64_decode(substr($blob, 3), true);
    if ($raw === false || strlen($raw) < 29) { return ''; }
    $plain = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', secret_key_bytes($adminHash), OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16));
    return $plain === false ? '' : $plain;
}

// 설정 파일 저장: 폴더에 쓸 수 있으면 임시 파일 → 교체(쓰다 끊겨도 config.php가 깨지지 않아요), 아니면 파일에 직접 써요.
function config_write(string $path, array $conf): void
{
    $php = "<?php\nreturn " . var_export($conf, true) . ";\n";
    $dir = dirname($path);
    if (is_writable($dir)) {
        $tmp = $path . '.tmp';
        if (file_put_contents($tmp, $php, LOCK_EX) === false || !rename($tmp, $path)) { @unlink($tmp); throw new RuntimeException('config write failed'); }
    } elseif (file_put_contents($path, $php, LOCK_EX) === false) {
        throw new RuntimeException('config write failed');
    }
    if (function_exists('opcache_invalidate')) { @opcache_invalidate($path, true); }
}

// 관리자 비밀번호 변경. 설정 파일의 해시를 바꾸고, 저장된 API 키는 새 해시로 다시 암호화해서 그대로 유지해요.
// DB 갱신과 파일 저장 중 하나라도 실패하면 둘 다 원래대로 돌려요.
function admin_password_change(string $current, string $new, string $configPath): void
{
    $conf = require $configPath;
    $oldHash = (string) ($conf['admin_hash'] ?? '');
    if ($oldHash === '' || !password_verify($current, $oldHash)) { fail('현재 비밀번호가 맞지 않아요.', 401); }
    if (strlen($new) < 12 || strlen($new) > 72) { fail('새 비밀번호는 12~72바이트로 입력해 주세요. (영문·숫자 12자 이상이면 돼요)'); }
    if (hash_equals($current, $new)) { fail('현재와 다른 비밀번호를 입력해 주세요.'); }
    if (!is_writable($configPath)) { fail('설정 파일(api/config.php)에 쓰기 권한이 없어요. FTP에서 파일 권한을 쓰기 가능으로 바꾼 뒤 다시 해 주세요.', 500); }

    $newHash = password_hash($new, PASSWORD_DEFAULT);
    $plain = [];
    if (secret_ready()) {
        foreach (db()->query("SELECT name, value FROM settings WHERE name LIKE 'secret:%'") as $row) {
            $plain[substr($row['name'], 7)] = secret_decrypt($row['value'], $oldHash);
        }
        if ($plain) { secret_key_bytes($newHash); }                                    // salt를 트랜잭션 밖에서 미리 만들어 둬요
    }

    $original = $conf;
    $pdo = db();
    $pdo->beginTransaction();
    $written = false;
    try {
        $del = $pdo->prepare('DELETE FROM settings WHERE name = ?');
        $ins = $pdo->prepare('INSERT INTO settings (name, value) VALUES (?, ?)');
        foreach ($plain as $name => $value) {
            $del->execute(['secret:' . $name]);
            if ($value !== '') { $ins->execute(['secret:' . $name, secret_encrypt($value, $newHash)]); }
        }
        $conf['admin_hash'] = $newHash;
        config_write($configPath, $conf);
        $written = true;
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) { $pdo->rollBack(); }
        if ($written) { try { config_write($configPath, $original); } catch (Throwable $ignore) {} }
        error_log('admin_password_change failed: ' . get_class($e));
        fail('비밀번호를 바꾸지 못했어요. 아무것도 바뀌지 않았으니 다시 시도해 주세요.', 500);
    }
}

function route_password_change(): void
{
    require_admin();
    $in = json_body();
    $current = $in['current'] ?? '';
    $new = $in['new'] ?? '';
    if (!is_string($current) || !is_string($new)) { fail('입력값이 올바르지 않아요.'); }
    $pdo = db();
    $ip = substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
    $since = time() - 600;
    $pdo->prepare('DELETE FROM login_fail WHERE at < ?')->execute([$since]);
    $st = $pdo->prepare('SELECT COUNT(*) FROM login_fail WHERE ip = ? AND at >= ?');
    $st->execute([$ip, $since]);
    if ((int) $st->fetchColumn() >= 5) { fail('시도가 너무 많아요. 10분 뒤에 다시 해 주세요.', 429); }
    if (!password_verify($current, (string) cfg('admin_hash', ''))) {
        $pdo->prepare('INSERT INTO login_fail (ip, at) VALUES (?, ?)')->execute([$ip, time()]);
        usleep(400000);
        fail('현재 비밀번호가 맞지 않아요.', 401);
    }
    admin_password_change($current, $new, __DIR__ . '/config.php');
    $pdo->exec('DELETE FROM admin_remember');          // 자동 로그인은 새 비밀번호로 다시 설정해야 해요
    session_regenerate_id(true);
    ok(['changed' => true]);
}

// 서버 안에서만 쓰는 조회. DB(암호화) 우선, 없으면 기존 config.php 값(하위 호환).
function api_key(string $name): string
{
    if (!isset(api_key_catalog()[$name])) { return ''; }
    $blob = secret_ready() ? secret_setting_get('secret:' . $name) : null;
    if ($blob !== null) { $v = secret_decrypt($blob); if ($v !== '') { return $v; } }
    return (string) cfg($name, '');
}

function holiday_settings(): array
{
    $j = json_decode((string) secret_setting_get('holiday'), true);
    $provider = is_array($j) && in_array($j['provider'] ?? '', ['nager', 'datago', 'off'], true) ? $j['provider'] : 'nager';
    $country = is_array($j) && preg_match('/^[A-Z]{2}$/D', (string) ($j['country'] ?? '')) ? $j['country'] : 'KR';
    return ['provider' => $provider, 'country' => $country];
}

// 스팸 방지 키워드: 줄바꿈으로 구분해 저장. 글·댓글·방명록에 하나라도 들어 있으면 저장을 거절해요(관리자 제외).
function spam_keywords(): array
{
    $j = json_decode((string) secret_setting_get('spam_keywords'), true);
    return is_array($j) ? array_values(array_filter(array_map('strval', $j), 'strlen')) : [];
}

function spam_check(string ...$texts): void
{
    if (is_admin()) { return; }
    $hay = mb_strtolower(implode("\n", $texts), 'UTF-8');
    foreach (spam_keywords() as $k) {
        if (mb_strpos($hay, mb_strtolower($k, 'UTF-8'), 0, 'UTF-8') !== false) { fail('등록할 수 없는 단어가 포함되어 있어요.', 422); }
    }
}

function route_spam_save(): void
{
    require_admin();
    $raw = json_body()['keywords'] ?? '';
    if (!is_string($raw) || strlen($raw) > 20000) { fail('키워드 형식이 올바르지 않아요.'); }
    $list = array_values(array_unique(array_filter(array_map(function ($s) { return mb_substr(trim($s), 0, 50, 'UTF-8'); }, preg_split('/\R|,/u', $raw)), 'strlen')));
    secret_setting_set('spam_keywords', json_encode($list, JSON_UNESCAPED_UNICODE));
    ok(['keywords' => $list]);
}

// 값은 절대 내보내지 않고 등록 여부·출처만 알려줘요.
function route_keys(): void
{
    admin_read();
    $rows = [];
    foreach (api_key_catalog() as $name => $meta) {
        $inDb = secret_setting_get('secret:' . $name) !== null;
        $rows[] = ['name' => $name, 'label' => $meta['label'], 'hint' => $meta['hint'], 'configured' => $inDb || (string) cfg($name, '') !== '',
            'source' => $inDb ? 'db' : ((string) cfg($name, '') !== '' ? 'config' : '')];
    }
    ok(['keys' => $rows, 'holiday' => holiday_settings(), 'spam' => spam_keywords(), 'secure' => secret_ready()]);
}

function route_key_save(): void
{
    require_admin();
    $in = json_body();
    $name = (string) ($in['name'] ?? '');
    $value = $in['value'] ?? '';
    $meta = api_key_catalog()[$name] ?? null;
    if ($meta === null) { fail('알 수 없는 키예요.'); }
    $max = max(8, min(1024, (int) ($meta['max_length'] ?? 300)));
    if (!is_string($value) || !preg_match('/^[\x21-\x7E]{8,' . $max . '}$/D', $value)) {
        fail('키는 공백 없는 영문·숫자·기호 8~' . $max . '자로 입력해 주세요.');
    }
    if (!secret_ready()) { fail('서버에 openssl(AES-GCM)이 없어 키를 안전하게 저장할 수 없어요.', 501); }
    secret_setting_set('secret:' . $name, secret_encrypt($value));
    ok(['name' => $name, 'configured' => true]);
}

function route_key_delete(): void
{
    require_admin();
    $name = (string) (json_body()['name'] ?? '');
    if (!isset(api_key_catalog()[$name])) { fail('알 수 없는 키예요.'); }
    secret_setting_set('secret:' . $name, null);
    ok(['name' => $name]);
}

function route_holiday_save(): void
{
    require_admin();
    $in = json_body();
    $provider = (string) ($in['provider'] ?? '');
    $country = strtoupper(trim((string) ($in['country'] ?? 'KR')));
    if (!in_array($provider, ['nager', 'datago', 'off'], true) || !preg_match('/^[A-Z]{2}$/D', $country)) { fail('제공처와 국가 코드(영문 2자)를 확인해 주세요.'); }
    secret_setting_set('holiday', json_encode(['provider' => $provider, 'country' => $country]));
    ok(holiday_settings());
}
