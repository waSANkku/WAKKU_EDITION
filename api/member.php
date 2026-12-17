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
        $pdo->query('SELECT id, username, status, avatar, notif_seen_at, notif_read_ids FROM members LIMIT 1');
        $pdo->query('SELECT read_policy, author_style FROM boards LIMIT 1');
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
    if (function_exists('migrate_member_extras')) {
        migrate_member_extras($pdo, $sqlite);
    }
    if (function_exists('migrate_board_author_style')) {
        migrate_board_author_style($pdo, $sqlite);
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
        $st = $pdo->prepare("SELECT id, username, nick, status, avatar FROM members WHERE id = ?");
        $st->execute([$id]);
        $row = $st->fetch();
        if (!$row || (string) $row['status'] !== 'active') {
            unset($_SESSION['member_id']);
            $cachedId = null;
            $cachedRow = null;
            return null;
        }
        $avatar = function_exists('valid_upload_image_path')
            ? valid_upload_image_path((string) ($row['avatar'] ?? ''))
            : (string) ($row['avatar'] ?? '');
        $cachedId = $id;
        $cachedRow = [
            'id' => (int) $row['id'],
            'username' => (string) $row['username'],
            'nick' => (string) $row['nick'],
            'avatar' => $avatar,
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

function member_save_avatar_upload(): ?string
{
    if (!isset($_FILES['avatar'])) { return null; }
    $f = $_FILES['avatar'];
    if (!is_array($f) || !is_int($f['error'] ?? null)) { fail('프로필 이미지 형식이 올바르지 않아요.'); }
    if ($f['error'] === UPLOAD_ERR_NO_FILE) { return null; }
    if ($f['error'] === UPLOAD_ERR_INI_SIZE || $f['error'] === UPLOAD_ERR_FORM_SIZE) { fail('프로필 이미지는 최대 2MB까지 올릴 수 있어요.', 413); }
    if ($f['error'] !== UPLOAD_ERR_OK || !is_string($f['tmp_name'] ?? null) || !is_uploaded_file($f['tmp_name'])) {
        fail('프로필 이미지를 올리지 못했어요. 다시 선택해 주세요.');
    }
    if ((int) $f['size'] > 2 * 1024 * 1024) { fail('프로필 이미지는 최대 2MB까지 올릴 수 있어요.', 413); }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);
    $size = @getimagesize($f['tmp_name']);
    $extMap = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/gif' => 'gif', 'image/webp' => 'webp'];
    if (!isset($extMap[$mime]) || !$size || ($size['mime'] ?? '') !== $mime) {
        fail('JPG, PNG, GIF, WEBP 이미지만 올릴 수 있어요.', 415);
    }
    if ($size[0] > 4096 || $size[1] > 4096) {
        fail('이미지 가로·세로는 각각 4096픽셀 이하여야 해요.');
    }
    $raw = file_get_contents($f['tmp_name']);
    if ($raw === false) { fail('프로필 이미지를 읽지 못했어요.', 500); }

    $dir = function_exists('upload_dir') ? upload_dir() : dirname(__DIR__) . '/uploads';
    if (!is_dir($dir) && !mkdir($dir, 0755, true)) {
        fail('업로드 폴더를 만들 수 없어요.', 500);
    }

    $ext = $extMap[$mime];
    $outPath = null;
    if ($mime !== 'image/gif' && function_exists('imagecreatefromstring')) {
        $src = @imagecreatefromstring($raw);
        if ($src) {
            $sw = imagesx($src);
            $sh = imagesy($src);
            $side = min($sw, $sh);
            $target = min(256, $side);
            $sx = (int) (($sw - $side) / 2);
            $sy = (int) (($sh - $side) / 2);
            $dst = imagecreatetruecolor($target, $target);
            if ($mime === 'image/png' || $mime === 'image/webp') {
                imagealphablending($dst, false);
                imagesavealpha($dst, true);
                $trans = imagecolorallocatealpha($dst, 0, 0, 0, 127);
                imagefilledrectangle($dst, 0, 0, $target - 1, $target - 1, $trans);
            }
            imagecopyresampled($dst, $src, 0, 0, $sx, $sy, $target, $target, $side, $side);
            $saveMime = $mime;
            if ($saveMime === 'image/webp' && !function_exists('imagewebp')) {
                $saveMime = 'image/png';
                $ext = 'png';
            }
            $name = bin2hex(random_bytes(16)) . '.' . $ext;
            $full = $dir . '/' . $name;
            $saved = false;
            if ($saveMime === 'image/jpeg') { $saved = @imagejpeg($dst, $full, 85); }
            elseif ($saveMime === 'image/png') { $saved = @imagepng($dst, $full, 6); }
            elseif ($saveMime === 'image/webp') { $saved = @imagewebp($dst, $full, 85); }
            @imagedestroy($src);
            @imagedestroy($dst);
            if ($saved) { $outPath = 'uploads/' . $name; }
        }
    }
    if ($outPath === null) {
        $name = bin2hex(random_bytes(16)) . '.' . $ext;
        $full = $dir . '/' . $name;
        if (file_put_contents($full, $raw) === false) {
            fail('프로필 이미지를 저장하지 못했어요.', 500);
        }
        $outPath = 'uploads/' . $name;
    }
    return $outPath;
}

function route_member_profile_save(): void
{
    $member = require_member();
    if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 3 * 1024 * 1024) {
        fail('첨부를 포함한 요청은 3MB 이하여야 해요.', 413);
    }
    $multipart = starts_with(strtolower((string) ($_SERVER['CONTENT_TYPE'] ?? '')), 'multipart/form-data');
    $in = $multipart ? $_POST : json_body();
    foreach (['nick', 'current', 'new'] as $k) {
        if (isset($in[$k]) && !is_string($in[$k])) { fail('입력 형식이 올바르지 않아요.'); }
    }
    $nick = member_validate_nick((string) ($in['nick'] ?? $member['nick']));
    spam_check($nick);
    $currentPw = (string) ($in['current'] ?? '');
    $newPw = (string) ($in['new'] ?? '');
    $clearAvatar = in_array($in['avatar_clear'] ?? false, [true, 1, '1', 'true'], true);

    $pdo = db();
    member_ensure_tables($pdo);
    $st = $pdo->prepare('SELECT password_hash, avatar FROM members WHERE id = ?');
    $st->execute([$member['id']]);
    $row = $st->fetch();
    if (!$row) { fail('회원 정보를 찾을 수 없어요.', 404); }

    if ($newPw !== '') {
        member_validate_password($newPw);
        $hash = (string) $row['password_hash'];
        if ($currentPw === '' || !password_verify($currentPw, $hash)) {
            fail('현재 비밀번호가 맞지 않아요.', 401);
        }
    }

    $oldAvatar = function_exists('valid_upload_image_path')
        ? valid_upload_image_path((string) ($row['avatar'] ?? ''))
        : '';
    $newAvatar = member_save_avatar_upload();
    $nextAvatar = $newAvatar !== null ? $newAvatar : ($clearAvatar ? '' : $oldAvatar);

    try {
        if ($newPw !== '') {
            $nextHash = password_hash($newPw, PASSWORD_DEFAULT);
            $pdo->prepare('UPDATE members SET nick = ?, avatar = ?, password_hash = ? WHERE id = ?')->execute([$nick, $nextAvatar, $nextHash, $member['id']]);
            $pdo->prepare('DELETE FROM member_remember WHERE member_id = ?')->execute([$member['id']]);
            member_remember_cookie('', time() - 3600);
        } else {
            $pdo->prepare('UPDATE members SET nick = ?, avatar = ? WHERE id = ?')->execute([$nick, $nextAvatar, $member['id']]);
        }
        // 본인이 작성한 일반 게시판 글의 author_nick도 최신 닉네임으로 동기화해요.
        $pdo->prepare('UPDATE posts SET author_nick = ? WHERE member_id = ?')->execute([$nick, $member['id']]);
    } catch (Throwable $e) {
        if ($newAvatar !== null && function_exists('delete_upload_file')) {
            delete_upload_file($newAvatar);
        }
        throw $e;
    }

    if ($oldAvatar !== '' && $oldAvatar !== $nextAvatar && function_exists('delete_upload_file')) {
        delete_upload_file($oldAvatar);
    }

    ok(['member' => current_member(true)]);
}

function route_member_withdraw(): void
{
    $member = require_member();
    $in = json_body();
    $pw = $in['password'] ?? '';
    if (!is_string($pw) || $pw === '' || strlen($pw) > 72 || strpos($pw, "\0") !== false) {
        fail('비밀번호를 입력해 주세요.');
    }
    $pdo = db();
    member_ensure_tables($pdo);
    $st = $pdo->prepare('SELECT password_hash, avatar FROM members WHERE id = ?');
    $st->execute([$member['id']]);
    $row = $st->fetch();
    if (!$row || !password_verify($pw, (string) $row['password_hash'])) {
        member_rate_limit(5);
        fail('비밀번호가 맞지 않아요.', 401);
    }
    $oldAvatar = function_exists('valid_upload_image_path')
        ? valid_upload_image_path((string) ($row['avatar'] ?? ''))
        : '';

    $pdo->beginTransaction();
    try {
        $pdo->prepare('DELETE FROM member_remember WHERE member_id = ?')->execute([$member['id']]);
        $pdo->prepare('UPDATE posts SET member_id = NULL WHERE member_id = ?')->execute([$member['id']]);
        $pdo->prepare('UPDATE guestbook SET member_id = NULL WHERE member_id = ?')->execute([$member['id']]);
        $pdo->prepare('UPDATE comments SET member_id = NULL WHERE member_id = ?')->execute([$member['id']]);
        $pdo->prepare('DELETE FROM members WHERE id = ?')->execute([$member['id']]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }

    if ($oldAvatar !== '' && function_exists('delete_upload_file')) {
        delete_upload_file($oldAvatar);
    }
    forget_member_login();
    unset($_SESSION['member_id']);
    if (PHP_SAPI !== 'cli' || session_status() === PHP_SESSION_ACTIVE) {
        @session_regenerate_id(true);
    }
    current_member(true);
    ok(['withdrawn' => true]);
}

function member_excerpt(string $msg, bool $hasImage, int $maxLen = 120): string
{
    $clean = trim((string) preg_replace('/\s+/u', ' ', $msg));
    if ($clean === '' && $hasImage) { return '(사진 첨부)'; }
    if (mb_strlen($clean, 'UTF-8') > $maxLen) {
        return mb_substr($clean, 0, $maxLen, 'UTF-8') . '…';
    }
    return $clean;
}

function member_notif_state(PDO $pdo, int $memberId): array
{
    $st = $pdo->prepare('SELECT created_at, notif_seen_at, notif_read_ids FROM members WHERE id = ?');
    $st->execute([$memberId]);
    $row = $st->fetch();
    if (!$row) {
        return ['cutoff' => date('Y-m-d H:i:s'), 'read_ids' => []];
    }
    $createdAt = (string) ($row['created_at'] ?? '');
    $seenAt = (string) ($row['notif_seen_at'] ?? '');
    $defaultCut = date('Y-m-d H:i:s', time() - 7 * 86400);
    if ($createdAt !== '' && $createdAt > $defaultCut) {
        $defaultCut = $createdAt;
    }
    $cutoff = $seenAt !== '' ? $seenAt : $defaultCut;
    $idsRaw = json_decode((string) ($row['notif_read_ids'] ?? ''), true);
    $ids = [];
    if (is_array($idsRaw)) {
        foreach ($idsRaw as $v) {
            $s = (string) $v;
            if (preg_match('/^comment:[1-9][0-9]*$/D', $s)) {
                $ids[] = $s;
            }
        }
    }
    return ['cutoff' => $cutoff, 'read_ids' => array_slice($ids, -200)];
}

function member_fetch_notifications(PDO $pdo, int $memberId, int $limit = 50): array
{
    $state = member_notif_state($pdo, $memberId);
    $cutoff = $state['cutoff'];
    $readSet = array_flip($state['read_ids']);
    $boardFilter = board_read_filter_sql('b');

    $sql = "SELECT c.id, c.nick, c.msg, c.created_at, c.is_secret, c.member_id, LENGTH(c.image) AS has_image,
                c.post_id, c.guestbook_id,
                p.title AS post_title, p.member_id AS post_member_id,
                g.msg AS gb_msg, g.member_id AS gb_member_id,
                b.slug AS board_slug, b.title AS board_title
            FROM comments c
            LEFT JOIN posts p ON p.id = c.post_id
            LEFT JOIN guestbook g ON g.id = c.guestbook_id
            JOIN boards b ON b.id = COALESCE(p.board_id, g.board_id)
            WHERE b.enabled = 1{$boardFilter}
              AND COALESCE(c.member_id, -1) <> ?
              AND ((c.post_id IS NOT NULL AND p.member_id = ?) OR (c.guestbook_id IS NOT NULL AND g.member_id = ?))
            ORDER BY c.id DESC
            LIMIT ?";
    $st = $pdo->prepare($sql);
    $st->bindValue(1, $memberId, PDO::PARAM_INT);
    $st->bindValue(2, $memberId, PDO::PARAM_INT);
    $st->bindValue(3, $memberId, PDO::PARAM_INT);
    $st->bindValue(4, $limit, PDO::PARAM_INT);
    $st->execute();

    $items = [];
    $unread = 0;
    foreach ($st->fetchAll() as $r) {
        $id = (int) $r['id'];
        $uid = 'comment:' . $id;
        $slug = rawurlencode((string) ($r['board_slug'] ?? ''));
        $isPost = !empty($r['post_id']);
        if ($isPost) {
            $kind = 'post_comment';
            $targetTitle = (string) ($r['post_title'] ?: '게시글 #' . (int) $r['post_id']);
            $url = 'board/?board=' . $slug . '#/post/' . (int) $r['post_id'];
        } else {
            $kind = 'guestbook_comment';
            $gbSnippet = member_excerpt((string) ($r['gb_msg'] ?? ''), false, 24);
            $targetTitle = $gbSnippet !== '' ? '내 방명록 · ' . $gbSnippet : '내 방명록';
            $url = 'guestbook/?book=' . $slug . '&entry=' . (int) $r['guestbook_id'];
        }
        $secret = !empty($r['is_secret']);
        $created = (string) $r['created_at'];
        $isUnread = ($created > $cutoff) && !isset($readSet[$uid]);
        if ($isUnread) { $unread++; }
        $items[] = [
            'uid' => $uid,
            'kind' => $kind,
            'actor' => (string) $r['nick'],
            'is_admin' => $r['member_id'] !== null && (int) $r['member_id'] === 0,
            'target_title' => $targetTitle,
            'space' => (string) ($r['board_title'] ?? ''),
            'excerpt' => $secret ? '비밀 댓글이 달렸어요.' : member_excerpt((string) $r['msg'], !empty($r['has_image'])),
            'url' => $url,
            'created_at' => $created,
            'is_secret' => $secret,
            'unread' => $isUnread,
        ];
    }
    return ['unread_count' => $unread, 'items' => $items];
}

function member_unread_notif_count(array $member): int
{
    try {
        $pdo = db();
        member_ensure_tables($pdo);
        return member_fetch_notifications($pdo, (int) $member['id'], 50)['unread_count'];
    } catch (Throwable $e) {
        return 0;
    }
}

function route_member_activity(): void
{
    $member = current_member();
    if ($member === null) { fail('회원 로그인이 필요해요.', 401); }
    $pdo = db();
    member_ensure_tables($pdo);
    $mid = (int) $member['id'];
    $filter = board_read_filter_sql('b');

    $pSt = $pdo->prepare("SELECT p.id, p.title, p.spoiler, p.created_at, b.slug AS board_slug, b.title AS board_title
        FROM posts p JOIN boards b ON b.id = p.board_id
        WHERE p.member_id = ? AND b.enabled = 1{$filter}
        ORDER BY p.id DESC LIMIT 30");
    $pSt->execute([$mid]);
    $posts = [];
    foreach ($pSt->fetchAll() as $r) {
        $title = !empty($r['spoiler']) ? '스포일러 글' : (string) $r['title'];
        $posts[] = [
            'id' => (int) $r['id'],
            'title' => $title,
            'space' => (string) $r['board_title'],
            'created_at' => (string) $r['created_at'],
            'url' => 'board/?board=' . rawurlencode((string) $r['board_slug']) . '#/post/' . (int) $r['id'],
        ];
    }

    $gSt = $pdo->prepare("SELECT g.id, g.msg, g.is_secret, g.created_at, LENGTH(g.image) AS has_image, g.ext_image, b.slug AS board_slug, b.title AS board_title
        FROM guestbook g JOIN boards b ON b.id = g.board_id
        WHERE g.member_id = ? AND b.enabled = 1{$filter}
        ORDER BY g.id DESC LIMIT 30");
    $gSt->execute([$mid]);
    $guestbook = [];
    foreach ($gSt->fetchAll() as $r) {
        $hasImg = !empty($r['has_image']) || (string) ($r['ext_image'] ?? '') !== '';
        $guestbook[] = [
            'id' => (int) $r['id'],
            'excerpt' => member_excerpt((string) $r['msg'], $hasImg, 100),
            'is_secret' => !empty($r['is_secret']),
            'space' => (string) $r['board_title'],
            'created_at' => (string) $r['created_at'],
            'url' => 'guestbook/?book=' . rawurlencode((string) $r['board_slug']) . '&entry=' . (int) $r['id'],
        ];
    }

    $cSt = $pdo->prepare("SELECT c.id, c.msg, c.is_secret, c.created_at, LENGTH(c.image) AS has_image,
            c.post_id, c.guestbook_id, c.trpg_review_id, c.album_photo_id,
            p.title AS post_title, r.post_id AS rev_post_id, g.nick AS gb_nick, g.msg AS gb_msg, a.title AS album_title,
            b.slug AS board_slug, b.title AS board_title
        FROM comments c
        LEFT JOIN trpg_reviews r ON r.id = c.trpg_review_id
        LEFT JOIN posts p ON p.id = COALESCE(c.post_id, r.post_id)
        LEFT JOIN guestbook g ON g.id = c.guestbook_id
        LEFT JOIN album_photos a ON a.id = c.album_photo_id
        JOIN boards b ON b.id = COALESCE(p.board_id, g.board_id, a.board_id)
        WHERE c.member_id = ? AND b.enabled = 1{$filter}
        ORDER BY c.id DESC LIMIT 40");
    $cSt->execute([$mid]);
    $comments = [];
    foreach ($cSt->fetchAll() as $r) {
        $slug = rawurlencode((string) ($r['board_slug'] ?? ''));
        $targetTitle = '';
        $url = '#content';
        if (!empty($r['post_id'])) {
            $targetTitle = (string) ($r['post_title'] ?: '게시글 #' . (int) $r['post_id']);
            $url = 'board/?board=' . $slug . '#/post/' . (int) $r['post_id'];
        } elseif (!empty($r['trpg_review_id'])) {
            $pid = (int) ($r['rev_post_id'] ?? 0);
            $targetTitle = (($r['post_title'] ?? '') !== '' ? (string) $r['post_title'] . ' · 후기' : 'TRPG 후기');
            $url = $pid > 0 ? 'board/?board=' . $slug . '#/post/' . $pid : 'board/?board=' . $slug;
        } elseif (!empty($r['guestbook_id'])) {
            $gbSnippet = member_excerpt((string) ($r['gb_msg'] ?? ''), false, 20);
            $gbOwner = (string) ($r['gb_nick'] ?? '방명록');
            $targetTitle = $gbSnippet !== '' ? $gbOwner . ' · ' . $gbSnippet : $gbOwner . '님 방명록';
            $url = 'guestbook/?book=' . $slug . '&entry=' . (int) $r['guestbook_id'];
        } elseif (!empty($r['album_photo_id'])) {
            $targetTitle = (string) ($r['album_title'] ?: '앨범 사진 #' . (int) $r['album_photo_id']);
            $url = 'album/?album=' . $slug . '&photo=' . (int) $r['album_photo_id'];
        }
        $comments[] = [
            'id' => (int) $r['id'],
            'excerpt' => member_excerpt((string) $r['msg'], !empty($r['has_image']), 100),
            'target_title' => $targetTitle,
            'is_secret' => !empty($r['is_secret']),
            'space' => (string) ($r['board_title'] ?? ''),
            'created_at' => (string) $r['created_at'],
            'url' => $url,
        ];
    }

    ok(['posts' => $posts, 'guestbook' => $guestbook, 'comments' => $comments]);
}

function route_member_notifications(): void
{
    $member = current_member();
    if ($member === null) { fail('회원 로그인이 필요해요.', 401); }
    $pdo = db();
    member_ensure_tables($pdo);
    ok(member_fetch_notifications($pdo, (int) $member['id'], 50));
}

function route_member_notification_seen(): void
{
    $member = require_member();
    $in = json_body();
    $pdo = db();
    member_ensure_tables($pdo);
    $mid = (int) $member['id'];

    if (!empty($in['all'])) {
        $pdo->prepare("UPDATE members SET notif_seen_at = ?, notif_read_ids = '[]' WHERE id = ?")
            ->execute([date('Y-m-d H:i:s'), $mid]);
    } else {
        $uid = (string) ($in['uid'] ?? '');
        if (!preg_match('/^comment:[1-9][0-9]*$/D', $uid)) {
            fail('알림 항목 형식이 올바르지 않아요.');
        }
        $state = member_notif_state($pdo, $mid);
        $ids = $state['read_ids'];
        if (!in_array($uid, $ids, true)) {
            $ids[] = $uid;
            if (count($ids) > 200) { $ids = array_slice($ids, -200); }
            $pdo->prepare('UPDATE members SET notif_read_ids = ? WHERE id = ?')
                ->execute([json_encode(array_values($ids)), $mid]);
        }
    }
    ok(['unread_count' => member_fetch_notifications($pdo, $mid, 50)['unread_count']]);
}

// ------------------------------------------------------------------ 관리자 회원 관리 라우트

function route_members(): void
{
    admin_read();
    $pdo = db();
    member_ensure_tables($pdo);
    if (function_exists('ipban_ensure_tables')) { ipban_ensure_tables($pdo); }
    $rows = $pdo->query('SELECT id, username, nick, status, bio, memo, avatar, created_at, last_login_at, signup_ip, last_ip FROM members ORDER BY CASE status WHEN \'pending\' THEN 0 WHEN \'active\' THEN 1 ELSE 2 END, id DESC')->fetchAll();
    $pending = 0;
    foreach ($rows as &$r) {
        $r['id'] = (int) $r['id'];
        $r['avatar'] = function_exists('valid_upload_image_path') ? valid_upload_image_path((string) ($r['avatar'] ?? '')) : '';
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
    $st = $pdo->prepare('SELECT id, avatar FROM members WHERE id = ?');
    $st->execute([$id]);
    $existing = $st->fetch();
    if (!$existing) { fail('회원을 찾을 수 없어요.', 404); }

    $clearAvatar = !empty($in['avatar_clear']);
    $oldAvatar = function_exists('valid_upload_image_path') ? valid_upload_image_path((string) ($existing['avatar'] ?? '')) : '';
    $nextAvatar = $clearAvatar ? '' : $oldAvatar;

    if ($newPw !== '') {
        member_validate_password($newPw);
        $pdo->prepare('UPDATE members SET nick = ?, status = ?, memo = ?, avatar = ?, password_hash = ? WHERE id = ?')
            ->execute([$nick, $status, $memo, $nextAvatar, password_hash($newPw, PASSWORD_DEFAULT), $id]);
    } else {
        $pdo->prepare('UPDATE members SET nick = ?, status = ?, memo = ?, avatar = ? WHERE id = ?')
            ->execute([$nick, $status, $memo, $nextAvatar, $id]);
    }
    if ($clearAvatar && $oldAvatar !== '' && function_exists('delete_upload_file')) {
        delete_upload_file($oldAvatar);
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
    $st = $pdo->prepare('SELECT id, avatar FROM members WHERE id = ?');
    $st->execute([$id]);
    $existing = $st->fetch();
    if (!$existing) { fail('회원을 찾을 수 없어요.', 404); }
    $oldAvatar = function_exists('valid_upload_image_path') ? valid_upload_image_path((string) ($existing['avatar'] ?? '')) : '';
    $pdo->prepare('DELETE FROM member_remember WHERE member_id = ?')->execute([$id]);
    $pdo->prepare('UPDATE posts SET member_id = NULL WHERE member_id = ?')->execute([$id]);
    $pdo->prepare('UPDATE guestbook SET member_id = NULL WHERE member_id = ?')->execute([$id]);
    $pdo->prepare('UPDATE comments SET member_id = NULL WHERE member_id = ?')->execute([$id]);
    $pdo->prepare('DELETE FROM members WHERE id = ?')->execute([$id]);
    if ($oldAvatar !== '' && function_exists('delete_upload_file')) {
        delete_upload_file($oldAvatar);
    }
    ok(['id' => (int) $id]);
}
