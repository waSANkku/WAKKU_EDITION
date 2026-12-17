<?php
declare(strict_types=1);

function remember_cookie(string $value, int $expires): void
{
    $params = session_get_cookie_params();
    setcookie(session_name() . '_remember', $value, [
        'expires' => $expires, 'path' => $params['path'],
        'secure' => $params['secure'], 'httponly' => true, 'samesite' => 'Lax',
    ]);
}

function forget_admin_login(): void
{
    $token = (string) ($_COOKIE[session_name() . '_remember'] ?? '');
    if ($token !== '') {
        db()->prepare('DELETE FROM admin_remember WHERE token_hash = ?')->execute([hash('sha256', $token)]);
    }
    remember_cookie('', time() - 3600);
}

function restore_admin_login(): void
{
    if (!empty($_SESSION['admin'])) return;
    $token = (string) ($_COOKIE[session_name() . '_remember'] ?? '');
    if ($token === '') return;
    if (!preg_match('/^[a-f0-9]{64}$/', $token)) { remember_cookie('', time() - 3600); return; }
    $pdo = db();
    $pdo->prepare('DELETE FROM admin_remember WHERE expires <= ?')->execute([time()]);
    $st = $pdo->prepare('SELECT credential_hash FROM admin_remember WHERE token_hash = ? AND expires > ?');
    $st->execute([hash('sha256', $token), time()]);
    $credential = $st->fetchColumn();
    if (!$credential || !hash_equals($credential, hash('sha256', (string) cfg('admin_hash', '')))) {
        forget_admin_login(); return;
    }
    session_regenerate_id(true);
    $_SESSION['admin'] = true;
    $_SESSION['csrf'] = bin2hex(random_bytes(16));
}

function route_me(): void
{
    $member = function_exists('current_member') ? current_member() : null;
    if ($member !== null) {
        $member['unread_notifs'] = function_exists('member_unread_notif_count') ? member_unread_notif_count($member) : 0;
    }
    $membership = function_exists('member_settings') ? member_settings() : ['mode' => 'off', 'signup_notice' => ''];
    ok(['admin' => is_admin(), 'member' => $member, 'membership' => $membership, 'csrf' => $_SESSION['csrf']]);
}

function route_login(): void
{
    $pdo = db();
    $ip = substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
    $since = time() - 600;
    $pdo->prepare('DELETE FROM login_fail WHERE at < ?')->execute([$since]);
    $st = $pdo->prepare('SELECT COUNT(*) FROM login_fail WHERE ip = ? AND at >= ?');
    $st->execute([$ip, $since]);
    if ((int) $st->fetchColumn() >= 5) {
        fail('시도가 너무 많아요. 10분 뒤에 다시 해 주세요.', 429);
    }
    $body = json_body();
    $pw = (string) ($body['password'] ?? '');
    $hash = (string) cfg('admin_hash', '');
    if ($hash === '' || !password_verify($pw, $hash)) {
        $pdo->prepare('INSERT INTO login_fail (ip, at) VALUES (?, ?)')->execute([$ip, time()]);
        usleep(400000);
        fail('비밀번호가 맞지 않아요.', 401);
    }
    session_regenerate_id(true);
    $_SESSION['admin'] = true;
    $_SESSION['csrf'] = bin2hex(random_bytes(16));
    forget_admin_login();
    if (($body['remember'] ?? false) === true) {
        $token = bin2hex(random_bytes(32));
        $expires = time() + 30 * 86400;
        $pdo->prepare('DELETE FROM admin_remember WHERE expires <= ?')->execute([time()]);
        $pdo->prepare('INSERT INTO admin_remember (token_hash, expires, credential_hash) VALUES (?, ?, ?)')
            ->execute([hash('sha256', $token), $expires, hash('sha256', $hash)]);
        remember_cookie($token, $expires);
    }
    $pdo->prepare('DELETE FROM login_fail WHERE ip = ?')->execute([$ip]);
    ok(['admin' => true, 'csrf' => $_SESSION['csrf']]);
}

function route_logout(): void
{
    require_admin();
    forget_admin_login();
    $_SESSION = [];
    session_destroy();
    ok(['admin' => false]);
}

