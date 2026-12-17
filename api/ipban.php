<?php
// IP 차단 및 작성자 IP 기록: IPv4/IPv6·와일드카드·CIDR·기존 ip_hash 차단, 쓰기 차단 / 전체 접속 차단 지원.
declare(strict_types=1);

const IPBAN_SCOPES = ['write', 'all'];
const IPBAN_DURATIONS = [
    'perm' => null,
    '1d'   => 86400,
    '7d'   => 604800,
    '30d'  => 2592000,
];

function ipban_ensure_tables(PDO $pdo): void
{
    static $checked = [];
    $oid = function_exists('spl_object_id') ? spl_object_id($pdo) : 0;
    if (!empty($checked[$oid])) {
        return;
    }
    $checked[$oid] = true;
    $sqlite = starts_with((string) cfg('db_dsn'), 'sqlite:');
    try {
        if ($sqlite) {
            $hasTable = (bool) $pdo->query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ip_bans'")->fetchColumn();
            $cols = $hasTable ? $pdo->query('PRAGMA table_info(comments)')->fetchAll() : [];
        } else {
            $hasTable = (bool) $pdo->query("SHOW TABLES LIKE 'ip_bans'")->fetchColumn();
            $cols = $hasTable ? $pdo->query('SHOW COLUMNS FROM `comments`')->fetchAll() : [];
        }
        $hasIpCol = $hasTable && in_array('ip', array_column($cols, $sqlite ? 'name' : 'Field'), true);
        if ($hasTable && $hasIpCol) {
            return;
        }
    } catch (Throwable $e) {
        // 아래 마이그레이션 재시도로 복구해요.
    }
    migrate_ip_bans($pdo, $sqlite);
}

function client_ip(): string
{
    // 프록시 헤더(X-Forwarded-For 등)는 위조 가능하므로 신뢰하지 않고 REMOTE_ADDR만 사용해요.
    $raw = trim((string) ($_SERVER['REMOTE_ADDR'] ?? ''));
    if ($raw === '' || filter_var($raw, FILTER_VALIDATE_IP) === false) {
        return '';
    }
    $bin = @inet_pton($raw);
    if ($bin === false) {
        return '';
    }
    $norm = @inet_ntop($bin);
    return is_string($norm) ? $norm : '';
}

function client_ip_hash(?string $ip = null): string
{
    $val = $ip !== null ? $ip : (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    if ($val === '') {
        return '';
    }
    return hash_hmac('sha256', $val, (string) cfg('admin_hash', ''));
}

function ipban_parse_target(string $raw): array
{
    $s = trim($raw);
    if ($s === '' || strlen($s) > 80) {
        fail('올바른 IP 주소 또는 대역(예: 1.2.3.4, 1.2.3.*, 1.2.3.0/24)을 입력해 주세요.');
    }
    // IPv4 와일드카드 축약 표기 지원: 1.2.3.* -> 1.2.3.0/24, 1.2.*.* / 1.2.* -> 1.2.0.0/16
    if (preg_match('/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\*$/D', $s, $m)) {
        if ((int) $m[1] <= 255 && (int) $m[2] <= 255 && (int) $m[3] <= 255) {
            $s = ((int) $m[1]) . '.' . ((int) $m[2]) . '.' . ((int) $m[3]) . '.0/24';
        }
    } elseif (preg_match('/^(\d{1,3})\.(\d{1,3})(?:\.\*){1,2}$/D', $s, $m)) {
        if ((int) $m[1] <= 255 && (int) $m[2] <= 255) {
            $s = ((int) $m[1]) . '.' . ((int) $m[2]) . '.0.0/16';
        }
    }

    if (strpos($s, '/') !== false) {
        $parts = explode('/', $s, 3);
        if (count($parts) !== 2 || !preg_match('/^\d{1,3}$/D', $parts[1])) {
            fail('올바른 CIDR 대역(예: 1.2.3.0/24)을 입력해 주세요.');
        }
        $addr = trim($parts[0]);
        $prefix = (int) $parts[1];
        $bin = filter_var($addr, FILTER_VALIDATE_IP) !== false ? @inet_pton($addr) : false;
        if ($bin === false) {
            fail('올바른 IP 대역을 입력해 주세요.');
        }
        $len = strlen($bin);
        $maxBits = $len * 8;
        $minBits = $len === 4 ? 8 : 32;
        if ($prefix < $minBits || $prefix > $maxBits) {
            fail($len === 4
                ? 'IPv4 대역 프리픽스는 /8~/32 범위만 지정할 수 있어요.'
                : 'IPv6 대역 프리픽스는 /32~/128 범위만 지정할 수 있어요.');
        }
        // 네트워크 주소로 정규화(마스크 비트를 0으로 정리)
        $masked = '';
        $rem = $prefix;
        for ($i = 0; $i < $len; $i++) {
            $take = $rem >= 8 ? 8 : ($rem > 0 ? $rem : 0);
            $mask = $take === 0 ? 0 : (0xFF << (8 - $take)) & 0xFF;
            $masked .= chr(ord($bin[$i]) & $mask);
            $rem -= $take;
        }
        $net = @inet_ntop($masked);
        if (!is_string($net)) {
            fail('IP 대역을 처리할 수 없어요.');
        }
        return ['type' => 'cidr', 'target' => $net . '/' . $prefix];
    }

    if (filter_var($s, FILTER_VALIDATE_IP) === false) {
        fail('올바른 IP 주소 또는 대역(예: 1.2.3.4, 1.2.3.*, 1.2.3.0/24)을 입력해 주세요.');
    }
    $bin = @inet_pton($s);
    $norm = $bin !== false ? @inet_ntop($bin) : false;
    if (!is_string($norm)) {
        fail('올바른 IP 주소를 입력해 주세요.');
    }
    return ['type' => 'ip', 'target' => $norm];
}

function ipban_cidr_match(string $ip, string $cidr): bool
{
    $parts = explode('/', $cidr, 2);
    if (count($parts) !== 2) {
        return false;
    }
    $ipBin = @inet_pton($ip);
    $netBin = @inet_pton($parts[0]);
    if ($ipBin === false || $netBin === false || strlen($ipBin) !== strlen($netBin)) {
        return false;
    }
    $prefix = (int) $parts[1];
    $len = strlen($ipBin);
    if ($prefix < 0 || $prefix > $len * 8) {
        return false;
    }
    $fullBytes = intdiv($prefix, 8);
    $remBits = $prefix % 8;
    if ($fullBytes > 0 && substr($ipBin, 0, $fullBytes) !== substr($netBin, 0, $fullBytes)) {
        return false;
    }
    if ($remBits > 0) {
        $mask = (0xFF << (8 - $remBits)) & 0xFF;
        if ((ord($ipBin[$fullBytes]) & $mask) !== (ord($netBin[$fullBytes]) & $mask)) {
            return false;
        }
    }
    return true;
}

function ipban_row_matches(array $ban, string $ip, string $ipHash): bool
{
    $type = (string) ($ban['target_type'] ?? '');
    $target = (string) ($ban['target'] ?? '');
    if ($type === 'ip') {
        return $ip !== '' && $target === $ip;
    }
    if ($type === 'cidr') {
        return $ip !== '' && ipban_cidr_match($ip, $target);
    }
    if ($type === 'hash') {
        return $ipHash !== '' && strlen($target) === 64 && hash_equals($target, $ipHash);
    }
    return false;
}

function ipban_find_active(string $minScope = 'write', ?string $ip = null, ?string $ipHash = null): ?array
{
    $checkIp = $ip !== null ? $ip : client_ip();
    $rawRemote = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    $checkHash = $ipHash !== null ? $ipHash : ($ip !== null ? client_ip_hash($ip) : client_ip_hash($rawRemote));
    if ($checkIp === '' && $checkHash === '') {
        return null;
    }
    try {
        $pdo = db();
        ipban_ensure_tables($pdo);
        $now = time();
        $sql = 'SELECT id, target_type, target, label, scope, reason, expires_at, created_at FROM ip_bans WHERE (expires_at IS NULL OR expires_at > ?)';
        if ($minScope === 'all') {
            $sql .= " AND scope = 'all'";
        }
        $sql .= ' ORDER BY id DESC';
        $st = $pdo->prepare($sql);
        $st->execute([$now]);
        foreach ($st->fetchAll() as $row) {
            if (ipban_row_matches($row, $checkIp, $checkHash)) {
                return $row;
            }
        }
    } catch (Throwable $e) {
        return null;
    }
    return null;
}

function ipban_enforce_api(string $route, bool $isPost): void
{
    if (function_exists('is_admin') && is_admin()) {
        return;
    }
    // 관리자 복구·로그인 경로는 전체 차단 상태에서도 열어 두어 /admin/ 접속이 막히지 않게 해요.
    if (!in_array($route, ['login', 'logout', 'me'], true) && ipban_find_active('all') !== null) {
        fail('접근이 제한된 IP입니다.', 403);
    }
    if ($isPost && !in_array($route, ['login', 'logout', 'member_logout', 'member_notification_seen'], true) && ipban_find_active('write') !== null) {
        fail('차단된 IP에서는 이 작업을 할 수 없어요.', 403);
    }
}

function ipban_enforce_page(): void
{
    $ban = ipban_find_active('all');
    if ($ban === null) {
        return;
    }
    if (!function_exists('restore_admin_login') && is_file(__DIR__ . '/auth.php')) {
        require_once __DIR__ . '/auth.php';
    }
    if (session_status() !== PHP_SESSION_ACTIVE && function_exists('start_session')) {
        start_session();
    }
    if (function_exists('is_admin') && is_admin()) {
        return;
    }
    http_response_code(403);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    echo '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>접근 제한</title>'
        . '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#f5f7fa;color:#202b3c}'
        . 'main{max-width:420px;padding:32px;background:#fff;border:1px solid #dfe5ed;text-align:center}h1{margin:0 0 10px;font-size:20px}p{margin:0;color:#5c687c;font-size:14px;line-height:1.6}</style>'
        . '</head><body><main><h1>접근이 제한된 IP입니다.</h1><p>관리자에 의해 사이트 접속이 제한되어 페이지를 열 수 없어요.</p></main></body></html>';
    exit;
}

// ------------------------------------------------------------------ 관리자 IP 차단 라우트

function route_ip_bans(): void
{
    admin_read();
    $pdo = db();
    ipban_ensure_tables($pdo);
    $pdo->prepare('DELETE FROM ip_bans WHERE expires_at IS NOT NULL AND expires_at <= ?')->execute([time()]);
    $rows = $pdo->query('SELECT id, target_type, target, label, scope, reason, expires_at, created_at FROM ip_bans ORDER BY id DESC')->fetchAll();
    foreach ($rows as &$r) {
        $r['id'] = (int) $r['id'];
        $r['expires_at'] = $r['expires_at'] !== null ? (int) $r['expires_at'] : null;
    }
    unset($r);
    ok([
        'my_ip' => client_ip(),
        'bans'  => $rows,
    ]);
}

function ipban_resolve_source(PDO $pdo, string $srcType, int $srcId): array
{
    $label = '';
    $rawIp = '';
    $rawHash = '';
    if ($srcType === 'comment') {
        $st = $pdo->prepare('SELECT id, nick, ip, ip_hash FROM comments WHERE id = ?');
        $st->execute([$srcId]);
        $row = $st->fetch();
        if (!$row) { fail('댓글을 찾을 수 없어요.', 404); }
        $rawIp = (string) ($row['ip'] ?? '');
        $rawHash = (string) ($row['ip_hash'] ?? '');
        $label = '댓글 #' . $srcId . ' (' . (string) $row['nick'] . ')';
    } elseif ($srcType === 'guestbook') {
        $st = $pdo->prepare('SELECT id, nick, ip, ip_hash FROM guestbook WHERE id = ?');
        $st->execute([$srcId]);
        $row = $st->fetch();
        if (!$row) { fail('방명록 글을 찾을 수 없어요.', 404); }
        $rawIp = (string) ($row['ip'] ?? '');
        $rawHash = (string) ($row['ip_hash'] ?? '');
        $label = '방명록 #' . $srcId . ' (' . (string) $row['nick'] . ')';
    } elseif ($srcType === 'post') {
        $st = $pdo->prepare('SELECT id, title, author_nick, ip FROM posts WHERE id = ?');
        $st->execute([$srcId]);
        $row = $st->fetch();
        if (!$row) { fail('게시글을 찾을 수 없어요.', 404); }
        $rawIp = (string) ($row['ip'] ?? '');
        $who = (string) ($row['author_nick'] ?? '');
        $label = '글 #' . $srcId . ($who !== '' ? ' (' . $who . ')' : '');
    } elseif ($srcType === 'member') {
        $st = $pdo->prepare('SELECT id, username, nick, last_ip, signup_ip FROM members WHERE id = ?');
        $st->execute([$srcId]);
        $row = $st->fetch();
        if (!$row) { fail('회원을 찾을 수 없어요.', 404); }
        $rawIp = (string) (($row['last_ip'] ?? '') !== '' ? $row['last_ip'] : ($row['signup_ip'] ?? ''));
        $label = '회원 @' . (string) $row['username'] . ' (' . (string) $row['nick'] . ')';
    } else {
        fail('지원하지 않는 차단 대상 유형이에요.');
    }

    if ($rawIp !== '' && filter_var($rawIp, FILTER_VALIDATE_IP) !== false) {
        $bin = @inet_pton($rawIp);
        $norm = $bin !== false ? @inet_ntop($bin) : false;
        if (is_string($norm)) {
            return ['type' => 'ip', 'target' => $norm, 'label' => $label];
        }
    }
    if (($srcType === 'comment' || $srcType === 'guestbook') && strlen($rawHash) === 64 && ctype_xdigit($rawHash)) {
        return ['type' => 'hash', 'target' => strtolower($rawHash), 'label' => $label . ' · 기존 작성자'];
    }
    fail('이 항목에는 기록된 IP 정보가 없어요.');
}

function route_ip_ban_save(): void
{
    require_admin();
    $in = json_body();
    $scope = (string) ($in['scope'] ?? 'write');
    if (!in_array($scope, IPBAN_SCOPES, true)) {
        fail('차단 범위가 올바르지 않아요.');
    }
    $duration = (string) ($in['duration'] ?? 'perm');
    if (!array_key_exists($duration, IPBAN_DURATIONS)) {
        fail('차단 기간이 올바르지 않아요.');
    }
    if (isset($in['reason']) && !is_string($in['reason'])) {
        fail('차단 사유 형식이 올바르지 않아요.');
    }
    $reason = mb_substr(trim((string) ($in['reason'] ?? '')), 0, 200, 'UTF-8');
    $expiresAt = IPBAN_DURATIONS[$duration] === null ? null : (time() + IPBAN_DURATIONS[$duration]);

    $pdo = db();
    ipban_ensure_tables($pdo);

    if (!empty($in['source_type'])) {
        if (!is_string($in['source_type'])) {
            fail('대상 유형이 올바르지 않아요.');
        }
        $srcId = filter_var($in['source_id'] ?? null, FILTER_VALIDATE_INT);
        if (!$srcId || $srcId < 1) {
            fail('대상 번호가 올바르지 않아요.');
        }
        $resolved = ipban_resolve_source($pdo, $in['source_type'], (int) $srcId);
    } else {
        if (!isset($in['target']) || !is_string($in['target'])) {
            fail('차단할 IP 또는 대역을 입력해 주세요.');
        }
        $parsed = ipban_parse_target($in['target']);
        $resolved = ['type' => $parsed['type'], 'target' => $parsed['target'], 'label' => ''];
    }

    $targetType = $resolved['type'];
    $target = $resolved['target'];
    $label = mb_substr($resolved['label'], 0, 80, 'UTF-8');

    // 관리자 본인 IP 실수 차단 방지
    if (ipban_row_matches(['target_type' => $targetType, 'target' => $target], client_ip(), client_ip_hash())) {
        fail('현재 접속 중인 관리자 본인 IP는 차단할 수 없어요.', 400);
    }

    $now = date('Y-m-d H:i:s');
    $st = $pdo->prepare('SELECT id FROM ip_bans WHERE target_type = ? AND target = ?');
    $st->execute([$targetType, $target]);
    $existingId = $st->fetchColumn();
    if ($existingId !== false) {
        $id = (int) $existingId;
        $up = $pdo->prepare('UPDATE ip_bans SET label = ?, scope = ?, reason = ?, expires_at = ?, created_at = ? WHERE id = ?');
        $up->bindValue(1, $label, PDO::PARAM_STR);
        $up->bindValue(2, $scope, PDO::PARAM_STR);
        $up->bindValue(3, $reason, PDO::PARAM_STR);
        $up->bindValue(4, $expiresAt, $expiresAt === null ? PDO::PARAM_NULL : PDO::PARAM_INT);
        $up->bindValue(5, $now, PDO::PARAM_STR);
        $up->bindValue(6, $id, PDO::PARAM_INT);
        $up->execute();
    } else {
        $ins = $pdo->prepare('INSERT INTO ip_bans (target_type, target, label, scope, reason, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
        $ins->bindValue(1, $targetType, PDO::PARAM_STR);
        $ins->bindValue(2, $target, PDO::PARAM_STR);
        $ins->bindValue(3, $label, PDO::PARAM_STR);
        $ins->bindValue(4, $scope, PDO::PARAM_STR);
        $ins->bindValue(5, $reason, PDO::PARAM_STR);
        $ins->bindValue(6, $expiresAt, $expiresAt === null ? PDO::PARAM_NULL : PDO::PARAM_INT);
        $ins->bindValue(7, $now, PDO::PARAM_STR);
        $ins->execute();
        $id = (int) $pdo->lastInsertId();
    }

    ok([
        'id'          => $id,
        'target_type' => $targetType,
        'target'      => $target,
        'label'       => $label,
        'scope'       => $scope,
        'reason'      => $reason,
        'expires_at'  => $expiresAt,
        'created_at'  => $now,
    ]);
}

function route_ip_ban_delete(): void
{
    require_admin();
    $id = filter_var(json_body()['id'] ?? null, FILTER_VALIDATE_INT);
    if (!$id || $id < 1) {
        fail('차단 번호가 올바르지 않아요.');
    }
    $pdo = db();
    ipban_ensure_tables($pdo);
    $pdo->prepare('DELETE FROM ip_bans WHERE id = ?')->execute([$id]);
    ok(['id' => (int) $id]);
}
