<?php
// 게시판과 방명록이 공유하는 익명 댓글 API.
declare(strict_types=1);

function comment_target(array $in): array
{
    $type = $in['target'] ?? '';
    if (!is_string($type) || !in_array($type, ['post', 'guestbook', 'trpg_review', 'album_photo'], true)) {
        fail('댓글을 남길 위치가 올바르지 않아요.');
    }
    $id = filter_var($in['target_id'] ?? null, FILTER_VALIDATE_INT);
    if (!$id || $id < 1) { fail('원글 번호가 올바르지 않아요.'); }
    if ($type === 'album_photo') {      // 앨범은 공개 게시판이라 비밀글·잠금이 없어요. 비활성화된 앨범만 막아요.
        $st = db()->prepare('SELECT b.enabled FROM album_photos a JOIN boards b ON b.id=a.board_id WHERE a.id=?');
        $st->execute([$id]);
        $parent = $st->fetch();
        if (!$parent || (!is_admin() && !$parent['enabled'])) { fail('원글을 찾을 수 없어요.', 404); }
        return ['album_photo_id', $id];
    }
    if ($type === 'trpg_review') {
        $st = db()->prepare('SELECT p.id, p.pw_hash, b.enabled FROM trpg_reviews r JOIN posts p ON p.id=r.post_id JOIN boards b ON b.id=p.board_id WHERE r.id=?');
        $st->execute([$id]);
        $parent = $st->fetch();
        if (!$parent || (!is_admin() && (!$parent['enabled'] || post_locked((string) $parent['pw_hash'], (int) $parent['id'])))) { fail('원글을 찾을 수 없어요.', 404); }
        return ['trpg_review_id', $id];
    }
    $table = $type === 'post' ? 'posts' : 'guestbook';
    if ($type === 'guestbook') {      // 공지에는 댓글을 달 수 없어요
        $n = db()->prepare('SELECT is_notice FROM guestbook WHERE id = ?');
        $n->execute([$id]);
        if ((int) $n->fetchColumn() === 1 && ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') { fail('공지에는 댓글을 달 수 없어요.', 403); }
    }
    $secret = $type === 'guestbook' ? 'p.is_secret' : '0';
    $pw = $type === 'post' ? 'p.pw_hash' : "''";
    $spw = $type === 'guestbook' ? 'p.secret_pw' : "''";     // 후세터 비밀글 열람 비밀번호를 맞힌 세션은 댓글도 볼 수 있어요
    $st = db()->prepare("SELECT b.enabled, $secret AS is_secret, $pw AS pw_hash, $spw AS secret_pw FROM $table p JOIN boards b ON b.id = p.board_id WHERE p.id = ?");
    $st->execute([$id]);
    $parent = $st->fetch();
    if (!$parent || (!is_admin() && (!$parent['enabled'] || guestbook_locked((bool) $parent['is_secret'], (string) $parent['secret_pw'], $id) || post_locked((string) $parent['pw_hash'], $id)))) { fail('원글을 찾을 수 없어요.', 404); }
    return [$type === 'post' ? 'post_id' : 'guestbook_id', $id];
}

function comment_ip(): string
{
    return hash_hmac('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? ''), (string) cfg('admin_hash'));
}

function comment_limit(string $table, int $limit): void
{
    // 테이블 이름은 아래 두 핸들러의 상수만 전달해요. 삭제 추측과 작성을 별도로 제한해요.
    $pdo = db();
    $now = time();
    $pdo->prepare("DELETE FROM $table WHERE at < ?")->execute([$now - 600]);
    $insert = starts_with((string) cfg('db_dsn'), 'sqlite:') ? 'INSERT OR IGNORE' : 'INSERT IGNORE';
    $pdo->prepare("$insert INTO $table (ip_hash, hits, at) VALUES (?, 0, ?)")->execute([comment_ip(), $now]);
    $st = $pdo->prepare("UPDATE $table SET hits = hits + 1 WHERE ip_hash = ? AND hits < ?");
    $st->execute([comment_ip(), $limit]);
    if ($st->rowCount() !== 1) { fail('시도가 너무 많아요. 10분 뒤 다시 시도해 주세요.', 429); }
}

function route_comments(): void
{
    list($column, $id) = comment_target($_GET);
    $page = max(1, min(1000000, (int) ($_GET['page'] ?? 1)));
    $pdo = db();
    $st = $pdo->prepare("SELECT COUNT(*) FROM comments WHERE $column = ?");
    $st->execute([$id]);
    $total = (int) $st->fetchColumn();
    $st = $pdo->prepare("SELECT id, nick, msg, created_at, is_secret, LENGTH(image) AS has_image FROM comments WHERE $column = ? ORDER BY id ASC LIMIT ? OFFSET ?");
    $st->bindValue(1, $id, PDO::PARAM_INT);
    $st->bindValue(2, 20, PDO::PARAM_INT);
    $st->bindValue(3, ($page - 1) * 20, PDO::PARAM_INT);
    $st->execute();
    $rows = array_map(function ($row) { return activity_present($row, 'comment'); }, $st->fetchAll());
    ok($rows, ['total' => $total, 'page' => $page, 'limit' => 20]);
}

function route_comment_save(): void
{
    $in = activity_body();
    list($column, $id) = comment_target($in);
    foreach (['nick', 'msg', 'password', 'website'] as $key) {
        if (isset($in[$key]) && !is_string($in[$key])) { fail('입력 형식이 올바르지 않아요.'); }
    }
    if (($in['website'] ?? '') !== '') { fail('자동 작성 요청은 등록할 수 없어요.'); }
    list($image, $mime) = activity_upload();
    $secret = activity_secret($in);
    $admin = is_admin();
    if ($admin) { require_admin(); }      // 관리자는 닉네임·비밀번호 없이 써요. 이름은 사이트 설정의 관리자 닉네임이에요
    $nick = $admin ? (string) (site_settings()['admin_nick'] ?? '관리자') : trim($in['nick'] ?? '');
    $msg = trim($in['msg'] ?? '');
    $pw = $admin ? bin2hex(random_bytes(16)) : ($in['password'] ?? '');      // 관리자 글은 비밀번호 없이 관리자 권한으로 수정·삭제해요
    if ($nick === '' || mb_strlen($nick, 'UTF-8') > 20 || ($msg === '' && $image === null) || mb_strlen($msg, 'UTF-8') > 1000) {
        fail('닉네임은 1~20자, 댓글은 1~1000자로 입력해 주세요.');
    }
    // bcrypt의 72바이트 절단과 널 문자 오류를 경계에서 막아요.
    if (mb_strlen($pw, 'UTF-8') < 4 || strlen($pw) > 72 || strpos($pw, "\0") !== false || trim($pw) === '') {
        fail('삭제 비밀번호는 4자 이상, 72바이트 이하로 입력해 주세요.');
    }
    spam_check($nick, $msg);
    if (!$admin) { comment_limit('comment_rate', 5); }
    $id = activity_insert("INSERT INTO comments ($column, nick, msg, password_hash, ip_hash, created_at, is_secret, image, image_mime) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [$id, $nick, $msg, password_hash($pw, PASSWORD_DEFAULT), comment_ip(), date('Y-m-d H:i:s'), $secret, $image, $mime], 7);
    ok(['id' => $id]);
}

// 덧글 수정: 관리자는 바로, 작성자는 덧글을 쓸 때 정한 비밀번호로. 내용(1~1000자)과 비밀글 여부만 바꿔요.
function route_comment_edit(): void
{
    $in = json_body();
    $id = filter_var($in['id'] ?? null, FILTER_VALIDATE_INT);
    if (!$id || $id < 1) { fail('댓글 번호가 올바르지 않아요.'); }
    if (isset($in['msg']) && !is_string($in['msg'])) { fail('입력 형식이 올바르지 않아요.'); }
    if (is_admin()) { require_admin(); }
    else { comment_limit('comment_delete_rate', 5); }      // 비밀번호 추측을 막으려고 삭제와 같은 횟수 제한을 써요
    $st = db()->prepare('SELECT password_hash, LENGTH(image) AS has_image FROM comments WHERE id = ?');
    $st->execute([$id]);
    $row = $st->fetch();
    if (!$row) { fail('댓글을 찾을 수 없어요.', 404); }
    if (!is_admin()) {
        $pw = $in['password'] ?? '';
        if (!is_string($pw) || strlen($pw) > 72 || !password_verify($pw, $row['password_hash'])) {
            fail('비밀번호가 맞지 않아요.', 403);
        }
    }
    $msg = trim((string) ($in['msg'] ?? ''));
    if (($msg === '' && empty($row['has_image'])) || mb_strlen($msg, 'UTF-8') > 1000) {
        fail('댓글은 1~1000자로 입력해 주세요.');
    }
    spam_check($msg);
    $secret = array_key_exists('is_secret', $in) ? activity_secret($in) : null;      // 보내지 않으면 비밀글 설정은 그대로예요
    if ($secret === null) { db()->prepare('UPDATE comments SET msg = ? WHERE id = ?')->execute([$msg, $id]); }
    else { db()->prepare('UPDATE comments SET msg = ?, is_secret = ? WHERE id = ?')->execute([$msg, $secret, $id]); }
    ok(['id' => $id]);
}

function route_comment_delete(): void
{
    $in = json_body();
    $id = filter_var($in['id'] ?? null, FILTER_VALIDATE_INT);
    if (!$id || $id < 1) { fail('댓글 번호가 올바르지 않아요.'); }
    if (is_admin()) { require_admin(); }
    else { comment_limit('comment_delete_rate', 5); }
    $st = db()->prepare('SELECT password_hash FROM comments WHERE id = ?');
    $st->execute([$id]);
    $row = $st->fetch();
    if (!$row) { fail('댓글을 찾을 수 없어요.', 404); }
    if (!is_admin()) {
        $pw = $in['password'] ?? '';
        if (!is_string($pw) || strlen($pw) > 72 || !password_verify($pw, $row['password_hash'])) {
            fail('삭제 비밀번호가 맞지 않아요.', 403);
        }
    }
    db()->prepare('DELETE FROM comments WHERE id = ?')->execute([$id]);
    ok(['id' => $id]);
}
