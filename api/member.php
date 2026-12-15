<?php
// 회원제: 자유/승인 가입, 로그인·자동로그인, 공간별 열람/작성 권한. PHP 7.4 / SQLite / MariaDB 호환.
declare(strict_types=1);

const MEMBER_MODES = ['off', 'open', 'approval'];
const MEMBER_STATUSES = ['active', 'pending', 'suspended'];
const READ_POLICIES = ['public', 'member', 'admin'];

// OPcache 등으로 이전 db.php가 잠깐 남아 있어도 회원 테이블/컬럼을 자동 보구해요.
function member_ensure_tables(PDO $pdo): void
{
    static $done = false;
    if ($done) { return; }
    try {
        $pdo->query('SELECT id, username, status FROM members LIMIT 1');
        $pdo->query('SELECT read_policy FROM boards LIMIT 1');
        $pdo->query('SELECT member_id, author_nick FROM posts LIMIT 1');
        $pdo->query('SELECT member_id FROM guestbook LIMIT 1');
        $pdo->query('SELECT member_id FROM comments LIMIT 1');
        $done = true;
        return;
    } catch (PDOException $e) {
        // 누락된 테이블·컬럼 보구
    }
    $sqlite = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
    if (function_exists('migrate_membership')) {
        migrate_membership($pdo, $sqlite);
    }
    $done = true;
}

function member_admin_settings(): array
{
    $defaults = ['mode' => 'off', 'signup_notice' => '', 'admin_username' => ''];
    try {
        $pdo = db();
        $st = $pdo->prepare("SELECT value FROM settings WHERE name = 'membership'");
        $st->execute();
        $v = json_decode((string) $st->fetchColumn(), true);
        if (!is_array($v)) { return $defaults; }
        $mode = (string) ($v['mode'] ?? 'off');
        if (!in_array($mode, MEMBER_MODES, true)) { $mode = 'off'; }
        $notice = trim((string) ($v['signup_notice'] ?? ''));
        $adminUser = strtolower(trim((string) ($v['admin_username'] ?? '')));
        if ($adminUser !== '' && !preg_match('/^[a-z0-9][a-z0-9_]{2,31}$/D', $adminUser)) {
            $adminUser = '';
        }
        return ['mode' => $mode, 'signup_notice' => $notice, 'admin_username' => $adminUser];
    } catch (Throwable $e) {
        return $defaults;
    }
}

function member_settings(): array
{
    // 공개 API에서는 관리자 로그인 아이디(admin_username)를 절대 노출하지 않아요.
    $s = member_admin_settings();
    return ['mode' => $s['mode'], 'signup_notice' => $s['signup_notice']];
}

function member_validate_username(string $raw, string $label = '아이디'): string
{
    $username = strtolower(trim($raw));
    if (!preg_match('/^[a-z0-9][a-z0-9_]{2,31}$/D', $username)) {
        fail("{$label}는 영문 소문자·숫자로 시작하는 3~32자(소문자·숫자·밑줄)여야 해요.");
    }
    return $username;
}

function require_csrf(): void
{
    $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($sent) || !hash_equals((string) ($_SESSION['csrf'] ?? ''), $sent)) {
        fail('보안 토큰이 맞지 않아요. 새로고침 후 다시 시도해 주세요.', 403);
    }
}

function member_remember_cookie(string $value, int $expires): void
{
    if (PHP_SAPI === 'cli' && headers_sent()) { return; }
    $params = session_get_cookie_params();
    setcookie(session_name() . '_mrem', $value, [
        'expires' => $expires,
        'path' => $params['path'],
        'secure' => $params['secure'],
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

function forget_member_login(): void
{
    $token = (string) ($_COOKIE[session_name() . '_mrem'] ?? '');
    if ($token !== '') {
        try {
            $pdo = db();
            member_ensure_tables($pdo);
            $pdo->prepare('DELETE FROM member_remember WHERE token_hash = ?')->execute([hash('sha256', $token)]);
        } catch (Throwable $e) {}
    }
    member_remember_cookie('', time() - 3600);
}

function restore_member_login(): void
{
    if (!empty($_SESSION['member_id'])) { return; }
    $token = (string) ($_COOKIE[session_name() . '_mrem'] ?? '');
    if ($token === '') { return; }
    if (!preg_match('/^[a-f0-9]{64}$/', $token)) {
        member_remember_cookie('', time() - 3600);
        return;
    }
    try {
        $pdo = db();
        member_ensure_tables($pdo);
        $pdo->prepare('DELETE FROM member_remember WHERE expires <= ?')->execute([time()]);
        $st = $pdo->prepare('SELECT r.member_id, r.credential_hash, m.status, m.password_hash FROM member_remember r JOIN members m ON m.id = r.member_id WHERE r.token_hash = ? AND r.expires > ?');
        $st->execute([hash('sha256', $token), time()]);
        $row = $st->fetch();
        if (!$row || (string) $row['status'] !== 'active' || !hash_equals((string) $row['credential_hash'], hash('sha256', (string) $row['password_hash']))) {
            forget_member_login();
            return;
        }
        session_regenerate_id(true);
        $_SESSION['member_id'] = (int) $row['member_id'];
        $_SESSION['csrf'] = bin2hex(random_bytes(16));
    } catch (Throwable $e) {
        // DB 초기화 전/일시 오류 시 조용히 무시
    }
}

function current_member(bool $fresh = false): ?array
{
    static $cachedId = null;
    static $cachedRow = null;
    $id = (int) ($_SESSION['member_id'] ?? 0);
    if ($id < 1) {
        $cachedId = null;
        $cachedRow = null;
        return null;
    }
    if (!$fresh && $cachedId === $id) {
        return $cachedRow;
    }
    try {
        $pdo = db();
        member_ensure_tables($pdo);
        $st = $pdo->prepare("SELECT id, username, nick, status FROM members WHERE id = ?");
        $st->execute([$id]);
        $row = $st->fetch();
        if (!$row || (string) $row['status'] !== 'active') {
            unset($_SESSION['member_id']);
            $cachedId = null;
            $cachedRow = null;
            return null;
        }
        $cachedId = $id;
        $cachedRow = [
            'id' => (int) $row['id'],
            'username' => (string) $row['username'],
            'nick' => (string) $row['nick'],
        ];
        return $cachedRow;
    } catch (Throwable $e) {
        $cachedId = null;
        $cachedRow = null;
        return null;
    }
}

function is_member(): bool
{
    return current_member() !== null;
}

function require_member(): array
{
    $m = current_member();
    if ($m === null) { fail('회원 로그인이 필요해요.', 401); }
    require_csrf();
    return $m;
}

function board_can_read(array $board): bool
{
    if (is_admin()) { return true; }
    $rp = (string) ($board['read_policy'] ?? 'public');
    if ($rp === '' || $rp === 'public') { return true; }
    if ($rp === 'member') { return is_member(); }
    return false;
}

function require_board_read(array $board): void
{
    if (board_can_read($board)) { return; }
    $rp = (string) ($board['read_policy'] ?? 'public');
    if ($rp === 'member') { fail('회원 로그인이 필요한 공간이에요.', 401); }
    fail('관리자만 볼 수 있는 공간이에요.', 403);
}

function board_read_filter_sql(string $alias = 'b'): string
{
    if (is_admin()) { return ''; }
    if (is_member()) { return " AND COALESCE({$alias}.read_policy, 'public') IN ('public', 'member')"; }
    return " AND COALESCE({$alias}.read_policy, 'public') = 'public'";
}

function member_rate_limit(int $limit = 5): void
{
    $pdo = db();
    member_ensure_tables($pdo);
    $ip = hash_hmac('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? ''), (string) cfg('admin_hash'));
    $now = time();
    $pdo->prepare('DELETE FROM member_rate WHERE at < ?')->execute([$now - 600]);
    $insert = starts_with((string) cfg('db_dsn'), 'sqlite:') ? 'INSERT OR IGNORE' : 'INSERT IGNORE';
    $pdo->prepare("$insert INTO member_rate (ip_hash, hits, at) VALUES (?, 0, ?)")->execute([$ip, $now]);
    $st = $pdo->prepare('UPDATE member_rate SET hits = hits + 1 WHERE ip_hash = ? AND hits < ?');
    $st->execute([$ip, $limit]);
    if ($st->rowCount() !== 1) {
        fail('시도가 너무 많아요. 10분 뒤에 다시 시도해 주세요.', 429);
    }
}

function member_clean_text(string $v): string
{
    return trim((string) preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $v));
}

function member_validate_nick(string $nick): string
{
    $nick = trim($nick);
    if ($nick === '' || mb_strlen($nick, 'UTF-8') > 20 || preg_match('/[\x00-\x1f\x7f<>]/', $nick)) {
        fail('닉네임은 1~20자로 입력해 주세요 (<, > 제외).');
    }
    return $nick;
}

function member_validate_password(string $pw): string
{
    if (mb_strlen($pw, 'UTF-8') < 8 || strlen($pw) > 72 || strpos($pw, "\0") !== false) {
        fail('비밀번호는 8자 이상, 72바이트 이하로 입력해 주세요.');
    }
    return $pw;
}

// ------------------------------------------------------------------ 공개 / 회원 라우트

function route_member_register(): void
{
    require_csrf();
    $settings = member_settings();
    if ($settings['mode'] === 'off') {
        fail('현재 회원가입을 받지 않고 있어요.', 403);
    }
    $in = json_body();
    foreach (['username', 'nick', 'password', 'bio'] as $k) {
        if (isset($in[$k]) && !is_string($in[$k])) { fail('입력 형식이 올바르지 않아요.'); }
    }
    $username = member_validate_username((string) ($in['username'] ?? ''));
    $nick = member_validate_nick((string) ($in['nick'] ?? ''));
    $pw = member_validate_password((string) ($in['password'] ?? ''));
    $bio = member_clean_text((string) ($in['bio'] ?? ''));
    if (mb_strlen($bio, 'UTF-8') > 300) {
        fail('가입 인사말은 300자 이하로 입력해 주세요.');
    }
    spam_check($username, $nick, $bio);
    member_rate_limit(5);

    $adminUser = member_admin_settings()['admin_username'];
    if ($adminUser !== '' && $username === $adminUser) {
        fail('이미 사용 중인 아이디예요.', 409);
    }

    $pdo = db();
    member_ensure_tables($pdo);
    if (function_exists('ipban_ensure_tables')) { ipban_ensure_tables($pdo); }
    $dup = $pdo->prepare('SELECT id FROM members WHERE LOWER(username) = ?');
    $dup->execute([$username]);
    if ($dup->fetch()) {
        fail('이미 사용 중인 아이디예요.', 409);
    }

    $status = $settings['mode'] === 'approval' ? 'pending' : 'active';
    $now = date('Y-m-d H:i:s');
    $hash = password_hash($pw, PASSWORD_DEFAULT);
    $lastLogin = $status === 'active' ? $now : null;
    $ipAddr = function_exists('client_ip') ? client_ip() : '';
    $pdo->prepare('INSERT INTO members (username, nick, password_hash, status, bio, memo, created_at, last_login_at, signup_ip, last_ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        ->execute([$username, $nick, $hash, $status, $bio, '', $now, $lastLogin, $ipAddr, $status === 'active' ? $ipAddr : '']);
    $id = (int) $pdo->lastInsertId();

    if ($status === 'pending') {
        ok([
            'pending' => true,
            'member' => null,
            'message' => '가입 신청이 접수되었어요. 관리자 승인 후 로그인할 수 있어요.',
        ]);
    }

    if (PHP_SAPI !== 'cli' || session_status() === PHP_SESSION_ACTIVE) {
        @session_regenerate_id(true);
    }
    $_SESSION['member_id'] = $id;
    $_SESSION['csrf'] = bin2hex(random_bytes(16));
    $member = current_member(true);
    ok(['pending' => false, 'member' => $member, 'csrf' => $_SESSION['csrf']]);
}

function route_member_login(): void
{
    require_csrf();
    $settings = member_admin_settings();
    if ($settings['mode'] === 'off') {
        fail('현재 회원 기능을 사용할 수 없어요.', 403);
    }
    $pdo = db();
    member_ensure_tables($pdo);
    $ip = substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
    $since = time() - 600;
    $pdo->prepare('DELETE FROM login_fail WHERE at < ?')->execute([$since]);
    $st = $pdo->prepare('SELECT COUNT(*) FROM login_fail WHERE ip = ? AND at >= ?');
    $st->execute([$ip, $since]);
    if ((int) $st->fetchColumn() >= 5) {
        fail('로그인 시도가 너무 많아요. 10분 뒤에 다시 시도해 주세요.', 429);
    }

    $in = json_body();
    if ((isset($in['username']) && !is_string($in['username'])) || (isset($in['password']) && !is_string($in['password']))) {
        fail('입력 형식이 올바르지 않아요.');
    }
    $username = strtolower(trim((string) ($in['username'] ?? '')));
    $pw = (string) ($in['password'] ?? '');
    if ($username === '' || $pw === '' || strlen($pw) > 72 || strpos($pw, "\0") !== false) {
        fail('아이디와 비밀번호를 입력해 주세요.');
    }

    // 관리자 로그인 아이디와 일치하면 관리자 비밀번호(admin_hash)로 통합 로그인해요.
    if ($settings['admin_username'] !== '' && $username === $settings['admin_username']) {
        $adminHash = (string) cfg('admin_hash');
        if ($adminHash === '' || !password_verify($pw, $adminHash)) {
            $pdo->prepare('INSERT INTO login_fail (ip, at) VALUES (?, ?)')->execute([$ip, time()]);
            usleep(400000);
            fail('아이디 또는 비밀번호가 맞지 않아요.', 401);
        }
        $pdo->prepare('DELETE FROM login_fail WHERE ip = ?')->execute([$ip]);
        if (PHP_SAPI !== 'cli' || session_status() === PHP_SESSION_ACTIVE) {
            @session_regenerate_id(true);
        }
        forget_member_login();
        unset($_SESSION['member_id']);
        $_SESSION['admin'] = true;
        $_SESSION['csrf'] = bin2hex(random_bytes(16));
        if (function_exists('forget_admin_login')) {
            forget_admin_login();
        } elseif (function_exists('remember_cookie')) {
            remember_cookie('', time() - 3600);
        }
        if (($in['remember'] ?? false) === true && function_exists('remember_cookie')) {
            $token = bin2hex(random_bytes(32));
            $expires = time() + 30 * 86400;
            $pdo->prepare('DELETE FROM admin_remember WHERE expires <= ?')->execute([time()]);
            $pdo->prepare('INSERT INTO admin_remember (token_hash, expires, credential_hash) VALUES (?, ?, ?)')
                ->execute([hash('sha256', $token), $expires, hash('sha256', $adminHash)]);
            remember_cookie($token, $expires);
        }
        current_member(true);
        ok(['admin' => true, 'member' => null, 'csrf' => $_SESSION['csrf']]);
    }

    $st = $pdo->prepare('SELECT id, username, nick, password_hash, status FROM members WHERE LOWER(username) = ?');
    $st->execute([$username]);
    $row = $st->fetch();
    if (!$row || !password_verify($pw, (string) $row['password_hash'])) {
        $pdo->prepare('INSERT INTO login_fail (ip, at) VALUES (?, ?)')->execute([$ip, time()]);
        usleep(400000);
        fail('아이디 또는 비밀번호가 맞지 않아요.', 401);
    }
    if ((string) $row['status'] === 'pending') {
        fail('관리자 승인 대기 중인 계정이에요.', 403);
    }
    if ((string) $row['status'] !== 'active') {
        fail('이용이 정지된 계정이에요. 관리자에게 문의해 주세요.', 403);
    }

    $pdo->prepare('DELETE FROM login_fail WHERE ip = ?')->execute([$ip]);
    if (PHP_SAPI !== 'cli' || session_status() === PHP_SESSION_ACTIVE) {
        @session_regenerate_id(true);
    }
    if (function_exists('forget_admin_login')) {
        forget_admin_login();
    }
    unset($_SESSION['admin']);
    $memberId = (int) $row['id'];
    $_SESSION['member_id'] = $memberId;
    $_SESSION['csrf'] = bin2hex(random_bytes(16));
    if (function_exists('ipban_ensure_tables')) { ipban_ensure_tables($pdo); }
    $ipAddr = function_exists('client_ip') ? client_ip() : '';
    $pdo->prepare('UPDATE members SET last_login_at = ?, last_ip = ? WHERE id = ?')->execute([date('Y-m-d H:i:s'), $ipAddr, $memberId]);

    forget_member_login();
    if (($in['remember'] ?? false) === true) {
        $token = bin2hex(random_bytes(32));
        $expires = time() + 30 * 86400;
        $pdo->prepare('DELETE FROM member_remember WHERE expires <= ?')->execute([time()]);
        $pdo->prepare('INSERT INTO member_remember (token_hash, member_id, expires, credential_hash) VALUES (?, ?, ?, ?)')
            ->execute([hash('sha256', $token), $memberId, $expires, hash('sha256', (string) $row['password_hash'])]);
        member_remember_cookie($token, $expires);
    }

    $member = current_member(true);
    ok(['admin' => false, 'member' => $member, 'csrf' => $_SESSION['csrf']]);
}

function route_member_logout(): void
{
    require_csrf();
    forget_member_login();
    unset($_SESSION['member_id']);
    current_member(true);
    ok(['member' => null]);
}

function route_member_profile_save(): void
{
    $member = require_member();
    $in = json_body();
    foreach (['nick', 'current', 'new'] as $k) {
        if (isset($in[$k]) && !is_string($in[$k])) { fail('입력 형식이 올바르지 않아요.'); }
    }
    $nick = member_validate_nick((string) ($in['nick'] ?? $member['nick']));
    spam_check($nick);
    $currentPw = (string) ($in['current'] ?? '');
    $newPw = (string) ($in['new'] ?? '');

    $pdo = db();
    member_ensure_tables($pdo);
    if ($newPw !== '') {
        member_validate_password($newPw);
        $st = $pdo->prepare('SELECT password_hash FROM members WHERE id = ?');
        $st->execute([$member['id']]);
        $hash = (string) $st->fetchColumn();
        if ($currentPw === '' || !password_verify($currentPw, $hash)) {
            fail('현재 비밀번호가 맞지 않아요.', 401);
        }
        $nextHash = password_hash($newPw, PASSWORD_DEFAULT);
        $pdo->prepare('UPDATE members SET nick = ?, password_hash = ? WHERE id = ?')->execute([$nick, $nextHash, $member['id']]);
        $pdo->prepare('DELETE FROM member_remember WHERE member_id = ?')->execute([$member['id']]);
        member_remember_cookie('', time() - 3600);
    } else {
        $pdo->prepare('UPDATE members SET nick = ? WHERE id = ?')->execute([$nick, $member['id']]);
    }
    // 본인이 작성한 일반 게시판 글의 author_nick도 최신 닉네임으로 동기화해요.
    $pdo->prepare('UPDATE posts SET author_nick = ? WHERE member_id = ?')->execute([$nick, $member['id']]);

    ok(['member' => current_member(true)]);
}

// ------------------------------------------------------------------ 관리자 회원 관리 라우트

function route_members(): void
{
    admin_read();
    $pdo = db();
    member_ensure_tables($pdo);
    if (function_exists('ipban_ensure_tables')) { ipban_ensure_tables($pdo); }
    $rows = $pdo->query('SELECT id, username, nick, status, bio, memo, created_at, last_login_at, signup_ip, last_ip FROM members ORDER BY CASE status WHEN \'pending\' THEN 0 WHEN \'active\' THEN 1 ELSE 2 END, id DESC')->fetchAll();
    $pending = 0;
    foreach ($rows as &$r) {
        $r['id'] = (int) $r['id'];
        if ($r['status'] === 'pending') { $pending++; }
    }
    unset($r);
    ok([
        'settings' => member_admin_settings(),
        'pending_count' => $pending,
        'members' => $rows,
    ]);
}

function route_member_settings_save(): void
{
    require_admin();
    $in = json_body();
    $mode = (string) ($in['mode'] ?? 'off');
    if (!in_array($mode, MEMBER_MODES, true)) {
        fail('가입 방식이 올바르지 않아요.');
    }
    $notice = isset($in['signup_notice']) && is_string($in['signup_notice']) ? member_clean_text($in['signup_notice']) : '';
    if (mb_strlen($notice, 'UTF-8') > 300) {
        fail('가입 안내는 300자 이하로 입력해 주세요.');
    }
    $pdo = db();
    member_ensure_tables($pdo);
    $existing = member_admin_settings();
    if (array_key_exists('admin_username', $in)) {
        if (!is_string($in['admin_username'])) {
            fail('입력 형식이 올바르지 않아요.');
        }
        $rawAdminUser = strtolower(trim($in['admin_username']));
        $adminUser = $rawAdminUser === '' ? '' : member_validate_username($rawAdminUser, '관리자 아이디');
    } else {
        $adminUser = $existing['admin_username'];
    }
    if ($mode !== 'off' && $adminUser === '') {
        fail('회원제를 사용하려면 통합 로그인에 사용할 관리자 아이디를 입력해 주세요.');
    }
    if ($adminUser !== '') {
        $dup = $pdo->prepare('SELECT id FROM members WHERE LOWER(username) = ?');
        $dup->execute([$adminUser]);
        if ($dup->fetch()) {
            fail('이미 일반 회원이 사용 중인 아이디는 관리자 아이디로 쓸 수 없어요.', 409);
        }
    }
    $next = ['mode' => $mode, 'signup_notice' => $notice, 'admin_username' => $adminUser];
    $pdo->prepare("REPLACE INTO settings (name, value) VALUES ('membership', ?)")
        ->execute([json_encode($next, JSON_UNESCAPED_UNICODE)]);
    ok($next);
}

function route_member_approve(): void
{
    require_admin();
    $id = filter_var(json_body()['id'] ?? null, FILTER_VALIDATE_INT);
    if (!$id || $id < 1) { fail('회원 번호가 올바르지 않아요.'); }
    $pdo = db();
    member_ensure_tables($pdo);
    $st = $pdo->prepare('SELECT id FROM members WHERE id = ?');
    $st->execute([$id]);
    if (!$st->fetch()) { fail('회원을 찾을 수 없어요.', 404); }
    $pdo->prepare("UPDATE members SET status = 'active' WHERE id = ?")->execute([$id]);
    ok(['id' => (int) $id]);
}

function route_member_update(): void
{
    require_admin();
    $in = json_body();
    $id = filter_var($in['id'] ?? null, FILTER_VALIDATE_INT);
    if (!$id || $id < 1) { fail('회원 번호가 올바르지 않아요.'); }
    foreach (['nick', 'status', 'memo', 'new_password'] as $k) {
        if (isset($in[$k]) && !is_string($in[$k])) { fail('입력 형식이 올바르지 않아요.'); }
    }
    $nick = member_validate_nick((string) ($in['nick'] ?? ''));
    $status = (string) ($in['status'] ?? 'active');
    if (!in_array($status, MEMBER_STATUSES, true)) { fail('회원 상태가 올바르지 않아요.'); }
    $memo = member_clean_text((string) ($in['memo'] ?? ''));
    if (mb_strlen($memo, 'UTF-8') > 300) { fail('관리자 메모는 300자 이하로 입력해 주세요.'); }
    $newPw = (string) ($in['new_password'] ?? '');

    $pdo = db();
    member_ensure_tables($pdo);
    $st = $pdo->prepare('SELECT id FROM members WHERE id = ?');
    $st->execute([$id]);
    if (!$st->fetch()) { fail('회원을 찾을 수 없어요.', 404); }

    if ($newPw !== '') {
        member_validate_password($newPw);
        $pdo->prepare('UPDATE members SET nick = ?, status = ?, memo = ?, password_hash = ? WHERE id = ?')
            ->execute([$nick, $status, $memo, password_hash($newPw, PASSWORD_DEFAULT), $id]);
    } else {
        $pdo->prepare('UPDATE members SET nick = ?, status = ?, memo = ? WHERE id = ?')
            ->execute([$nick, $status, $memo, $id]);
    }
    if ($status !== 'active' || $newPw !== '') {
        $pdo->prepare('DELETE FROM member_remember WHERE member_id = ?')->execute([$id]);
    }
    $pdo->prepare('UPDATE posts SET author_nick = ? WHERE member_id = ?')->execute([$nick, $id]);
    ok(['id' => (int) $id]);
}

function route_member_delete(): void
{
    require_admin();
    $id = filter_var(json_body()['id'] ?? null, FILTER_VALIDATE_INT);
    if (!$id || $id < 1) { fail('회원 번호가 올바르지 않아요.'); }
    $pdo = db();
    member_ensure_tables($pdo);
    $st = $pdo->prepare('SELECT id FROM members WHERE id = ?');
    $st->execute([$id]);
    if (!$st->fetch()) { fail('회원을 찾을 수 없어요.', 404); }
    $pdo->prepare('DELETE FROM member_remember WHERE member_id = ?')->execute([$id]);
    $pdo->prepare('UPDATE posts SET member_id = NULL WHERE member_id = ?')->execute([$id]);
    $pdo->prepare('UPDATE guestbook SET member_id = NULL WHERE member_id = ?')->execute([$id]);
    $pdo->prepare('UPDATE comments SET member_id = NULL WHERE member_id = ?')->execute([$id]);
    $pdo->prepare('DELETE FROM members WHERE id = ?')->execute([$id]);
    ok(['id' => (int) $id]);
}
