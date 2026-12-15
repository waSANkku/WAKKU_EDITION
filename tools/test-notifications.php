<?php
// Notifications feature unit & integration tests (SQLite in-memory).
declare(strict_types=1);

class TestResponse extends Exception { public $data; public $meta; public function __construct($data, $meta = null) { $this->data = $data; $this->meta = $meta; } }
class TestFailure extends Exception {}

$GLOBALS['test_admin'] = false;
$GLOBALS['test_input'] = [];
$GLOBALS['test_cfg'] = ['db_dsn' => 'sqlite::memory:', 'db_user' => null, 'db_pass' => null, 'admin_hash' => 'notif-test-hash'];

function cfg($key, $default = null) { return $GLOBALS['test_cfg'][$key] ?? $default; }
function starts_with($s, $prefix) { return strncmp($s, $prefix, strlen($prefix)) === 0; }
function is_admin() { return $GLOBALS['test_admin']; }
function admin_read() { if (!is_admin()) fail('로그인이 필요해요.', 401); }
function require_admin() { if (!is_admin()) fail('로그인이 필요해요.', 401); }
function json_body($max = 3145728) { return $GLOBALS['test_input']; }
function ok($data = null, $meta = null) { throw new TestResponse($data, $meta); }
function fail($message, $code = 400) { throw new TestFailure($message, $code); }
function site_settings() { return ['admin_nick' => '관리자닉']; }

$root = dirname(__DIR__);
require $root . '/api/db.php';
require $root . '/api/notifications.php';

function call_route(string $fn, array $input = []): array
{
    $GLOBALS['test_input'] = $input;
    try { $fn(); } catch (TestResponse $r) { return ['data' => $r->data, 'meta' => $r->meta]; }
    throw new Exception("Route $fn did not return ok()");
}
function check(bool $cond, string $msg): void
{
    if (!$cond) { throw new Exception('FAIL: ' . $msg); }
}

$pdo = db();
migrate($pdo, true);

// 1. Non-admin blocked
try {
    call_route('route_notifications');
    check(false, 'non-admin rejected on notifications');
} catch (TestFailure $e) {
    check($e->getCode() === 401, 'non-admin notifications returns 401');
}
try {
    call_route('route_notification_seen', ['all' => true]);
    check(false, 'non-admin rejected on notification_seen');
} catch (TestFailure $e) {
    check($e->getCode() === 401, 'non-admin notification_seen returns 401');
}

// 2. Seed data across all 5 sources
$GLOBALS['test_admin'] = true;
$now = date('Y-m-d H:i:s');
$boardId = (int) $pdo->query("SELECT id FROM boards WHERE slug='board'")->fetchColumn();
$guestId = (int) $pdo->query("SELECT id FROM boards WHERE slug='guestbook'")->fetchColumn();

$pdo->prepare("INSERT INTO members (username, nick, password_hash, status, bio, memo, created_at) VALUES ('muser', '회원유저', 'h', 'active', '', '', ?)")->execute([$now]);
$memberId = (int) $pdo->lastInsertId();
$pdo->prepare("INSERT INTO members (username, nick, password_hash, status, bio, memo, created_at) VALUES ('pending_u', '대기유저', 'h', 'pending', '승인요청합니다', '', ?)")->execute([$now]);

$pdo->prepare("INSERT INTO posts (kind, title, body, file, views, created_at, updated_at, board_id, member_id, author_nick) VALUES ('rich', '회원작성게시글', '<p>hi</p>', NULL, 0, ?, ?, ?, ?, '회원유저')")
    ->execute([$now, $now, $boardId, $memberId]);
$postId = (int) $pdo->lastInsertId();

$pdo->prepare("INSERT INTO guestbook (nick, msg, ip_hash, created_at, board_id, is_secret, is_notice) VALUES ('손님A', '방명록 인사드려요', 'ip', ?, ?, 1, 0)")
    ->execute([$now, $guestId]);
$gbId = (int) $pdo->lastInsertId();

// Notice in guestbook, admin guestbook/comments (tagged member_id=0 OR legacy admin_nick) should NOT create notifications
$pdo->prepare("INSERT INTO guestbook (nick, msg, ip_hash, created_at, board_id, is_secret, is_notice) VALUES ('관리자', '공지사항입니다', 'ip', ?, ?, 0, 1)")
    ->execute([$now, $guestId]);
$pdo->prepare("INSERT INTO guestbook (nick, msg, ip_hash, created_at, board_id, is_secret, is_notice, member_id) VALUES ('다른닉', '관리자 방명록 답글', 'ip', ?, ?, 0, 0, 0)")
    ->execute([$now, $guestId]);
$pdo->prepare("INSERT INTO guestbook (nick, msg, ip_hash, created_at, board_id, is_secret, is_notice, delete_pw, member_id) VALUES ('관리자닉', '예전 관리자 방명록', 'ip', ?, ?, 0, 0, '', NULL)")
    ->execute([$now, $guestId]);

$pdo->prepare("INSERT INTO comments (post_id, nick, msg, password_hash, ip_hash, created_at, is_secret) VALUES (?, '댓글러1', '게시글 새 댓글입니다!', 'pw', 'ip', ?, 0)")
    ->execute([$postId, $now]);
$c1 = (int) $pdo->lastInsertId();

$pdo->prepare("INSERT INTO comments (guestbook_id, nick, msg, password_hash, ip_hash, created_at, is_secret) VALUES (?, '댓글러2', '방명록 비밀 댓글', 'pw', 'ip', ?, 1)")
    ->execute([$gbId, $now]);
$c2 = (int) $pdo->lastInsertId();

// Admin comments (new member_id=0 and legacy admin_nick) should be excluded
$pdo->prepare("INSERT INTO comments (post_id, nick, msg, password_hash, ip_hash, created_at, is_secret, member_id) VALUES (?, '다른닉', '관리자 대댓글', 'pw', 'ip', ?, 0, 0)")
    ->execute([$postId, $now]);
$pdo->prepare("INSERT INTO comments (post_id, nick, msg, password_hash, ip_hash, created_at, is_secret, member_id) VALUES (?, '관리자닉', '예전 관리자 댓글', 'pw', 'ip', ?, 0, NULL)")
    ->execute([$postId, $now]);

$pdo->prepare("INSERT INTO neighbors (name, site_url, site_key, feed_url, banner_url, kind, status, message, created_at) VALUES ('이웃홈피', 'https://neighbor.example.com', 'k1', '', '', 'wakku', 'pending_in', '이웃 신청합니다!', ?)")
    ->execute([$now]);

$res = call_route('route_notifications')['data'];
check($res['unread_count'] === 6, 'unread_count=6 (2 comments, 1 guestbook, 1 member post, 1 pending member, 1 pending neighbor; expected 6 got ' . $res['unread_count'] . ')');
check($res['counts']['comment'] === 2, 'counts.comment=2');
check($res['counts']['guestbook'] === 1, 'counts.guestbook=1');
check($res['counts']['post'] === 1, 'counts.post=1');
check($res['counts']['pending'] === 2, 'counts.pending=2');

$byUid = [];
foreach ($res['items'] as $it) { $byUid[$it['uid']] = $it; }
check(strpos($byUid['comment:' . $c1]['url'], '../board/?board=board#/post/' . $postId) === 0, 'post comment url matches');
check(strpos($byUid['comment:' . $c2]['url'], '../guestbook/?book=guestbook&entry=' . $gbId) === 0, 'guestbook comment url matches');
check($byUid['comment:' . $c2]['is_secret'] === true, 'secret comment flagged');
check($byUid['member:' . ($memberId + 1)]['url'] === '#members', 'pending member url=#members');

// 3. Per-item read
call_route('route_notification_seen', ['uid' => 'comment:' . $c1]);
$res2 = call_route('route_notifications')['data'];
check($res2['unread_count'] === 5, 'per-item seen decrements unread_count to 5');

// 4. Mark all read clears non-pending items, keeps pending items unread
call_route('route_notification_seen', ['all' => true]);
$res3 = call_route('route_notifications')['data'];
check($res3['unread_count'] === 2 && $res3['counts']['pending'] === 2, 'mark-all-read clears non-pending items while keeping pending actions');

// 5. New comment after seen_at shows up as unread immediately
$later = date('Y-m-d H:i:s', time() + 2);
$pdo->prepare("INSERT INTO comments (post_id, nick, msg, password_hash, ip_hash, created_at, is_secret) VALUES (?, '댓글러3', '새로운 댓글 도착', 'pw', 'ip', ?, 0)")
    ->execute([$postId, $later]);
$res4 = call_route('route_notifications')['data'];
check($res4['unread_count'] === 3 && $res4['counts']['comment'] === 1, 'new comment after seen_at appears as unread');

echo "PASS: admin notifications auth, multi-source aggregation, per-item & mark-all seen, new comment unread tracking\n";
