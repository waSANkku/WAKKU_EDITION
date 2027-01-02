<?php
declare(strict_types=1);

function route_posts(): void
{
    $board = instance('board');
    $per = (int) cfg('per_page', 10);
    $page = max(1, (int) ($_GET['page'] ?? 1));
    $pdo = db();
    if (function_exists('member_ensure_tables')) { member_ensure_tables($pdo); }
    if (function_exists('ipban_ensure_tables')) { ipban_ensure_tables($pdo); }
    $count = $pdo->prepare('SELECT COUNT(*) FROM posts WHERE board_id=?'); $count->execute([$board['id']]);
    $total = (int) $count->fetchColumn();
    $st = $pdo->prepare('SELECT id, kind, title, spoiler, campaign, views, created_at, author_nick, ip FROM posts WHERE board_id = ? ORDER BY id DESC LIMIT ? OFFSET ?');
    $st->bindValue(1, (int) $board['id'], PDO::PARAM_INT);
    $st->bindValue(2, $per, PDO::PARAM_INT);
    $st->bindValue(3, ($page - 1) * $per, PDO::PARAM_INT);
    $st->execute();
    $rows = $st->fetchAll();
    foreach ($rows as &$r) {   // campaign: TRPG 캠페인(연작) 이름 — 관리자 목록에서 "캠페인명 : 제목"으로 보여요. 다른 게시판은 비어 있어요.
        $rawIp = (string) ($r['ip'] ?? '');
        $r['title'] = spoiler_title((string) $r['title'], $r['spoiler']); $r['campaign'] = (string) ($r['campaign'] ?? ''); $r['author_nick'] = (string) ($r['author_nick'] ?? ''); unset($r['spoiler'], $r['ip']);
        if (is_admin() && $rawIp !== '') { $r['author_ip'] = $rawIp; $r['can_ban_ip'] = true; }
    }
    unset($r);
    ok($rows, ['total' => $total, 'page' => $page, 'limit' => $per]);
}

function route_post(): void
{
    $board = instance('board');
    $id = (int) ($_GET['id'] ?? 0);
    $pdo = db();
    if (function_exists('member_ensure_tables')) { member_ensure_tables($pdo); }
    if (function_exists('ipban_ensure_tables')) { ipban_ensure_tables($pdo); }
    $st = $pdo->prepare('SELECT id, kind, title, spoiler, body, file, views, created_at, updated_at, pw_hash, member_id, author_nick, ip FROM posts WHERE id = ? AND board_id = ?');
    $st->execute([$id, $board['id']]);
    $row = $st->fetch();
    if (!$row) {
        fail('글을 찾을 수 없어요.', 404);
    }
    if (post_locked((string) $row['pw_hash'], $id)) { fail('비밀번호가 필요한 글이에요.', 403); }
    if (review_hidden($board, $row['spoiler'])) { $row['body'] = ''; $row['file'] = null; }     // 리뷰 스킨의 스포일러 글은 reveal 없이 본문을 내보내지 않아요.
    if (!is_admin() && empty($_SESSION['seen'][$id])) {     // count a view once per visitor session (not the owner)
        $_SESSION['seen'][$id] = true;
        $pdo->prepare('UPDATE posts SET views = views + 1 WHERE id = ?')->execute([$id]);
        $row['views'] = (int) $row['views'] + 1;
    }
    $member = function_exists('current_member') ? current_member() : null;
    $row['mine'] = is_admin() || ($member !== null && !empty($row['member_id']) && (int) $row['member_id'] === $member['id']);
    $row['author_nick'] = (string) ($row['author_nick'] ?? '');
    $row['title'] = spoiler_title((string) $row['title'], $row['spoiler']);
    $rawIp = (string) ($row['ip'] ?? '');
    unset($row['pw_hash'], $row['spoiler'], $row['member_id'], $row['ip']);
    if (is_admin() && $rawIp !== '') {
        $row['author_ip'] = $rawIp;
        $row['can_ban_ip'] = true;
    }
    if (function_exists('trpg_body_is_file') && trpg_body_is_file($row['file'])) {      // TRPG 스킨에서 파일로 첨부한 글(스킨을 바꾼 경우)
        $row['body'] = (string) trpg_body_load($row['file']);
        $row['file'] = null;
    }
    $row['file_url'] = $row['file'] ? '../uploads/' . $row['file'] : null;
    ok($row);
}

function board_member_can_write(array $board): bool
{
    return ($board['write_policy'] ?? 'admin') === 'member'
        && in_array((string) ($board['skin'] ?? 'default'), ['default', 'compact'], true)
        && function_exists('is_member') && is_member();
}

function route_save(): void
{
    $board = instance('board');
    $member = null;
    if (is_admin()) {
        require_admin();
    } elseif (board_member_can_write($board)) {
        $member = require_member();
    } else {
        require_admin();
    }
    $in = json_body();
    $id = (int) ($in['id'] ?? 0);
    $kind = (string) ($in['kind'] ?? '');
    $title = trim((string) ($in['title'] ?? ''));
    $body = (string) ($in['body'] ?? '');
    $file = isset($in['file']) && $in['file'] !== '' ? (string) $in['file'] : null;

    if (!in_array($kind, KINDS, true)) {
        fail('글 종류가 올바르지 않아요.');
    }
    if ($member !== null && $kind !== 'rich') {
        fail('회원은 리치 텍스트 글만 작성할 수 있어요.', 403);
    }
    if ($title === '' || mb_strlen($title) > 200) {
        fail('제목은 1~200자로 입력해 주세요.');
    }
    if (strlen($body) > 2 * 1024 * 1024) {
        fail('본문이 너무 커요. (최대 2MB)', 413);
    }
    if ($kind === 'pdf') {
        if ($file === null || !preg_match('/^[a-f0-9]{32}\.pdf$/', $file) || !is_file(upload_dir() . '/' . $file)) {
            fail('PDF 파일을 먼저 올려 주세요.');
        }
        $body = mb_substr($body, 0, 2000);                   // note: plain text, escaped on display
    } else {
        $file = null;
        $body = $kind === 'rich' ? sanitize_html($body) : $body;   // 'html' kind is shown inside a sandboxed iframe
    }
    spam_check($title, $body);
    $review = $board['skin'] === 'review' ? review_meta($in) : null;    // 리뷰 스킨: 분류·평점·표지 등을 글 저장 전에 검증

    $pdo = db();
    if (function_exists('member_ensure_tables')) { member_ensure_tables($pdo); }
    if (function_exists('ipban_ensure_tables')) { ipban_ensure_tables($pdo); }
    $now = date('Y-m-d H:i:s');
    if ($id > 0) {
        if ($member !== null) {
            $ownSt = $pdo->prepare('SELECT member_id FROM posts WHERE id = ? AND board_id = ?');
            $ownSt->execute([$id, $board['id']]);
            $ownRow = $ownSt->fetch();
            if (!$ownRow) { fail('글을 찾을 수 없어요.', 404); }
            if ((int) ($ownRow['member_id'] ?? 0) !== $member['id']) {
                fail('본인이 작성한 글만 수정할 수 있어요.', 403);
            }
            $pdo->prepare('UPDATE posts SET kind = ?, title = ?, body = ?, file = ?, author_nick = ?, updated_at = ? WHERE id = ? AND board_id = ?')
                ->execute([$kind, $title, $body, $file, $member['nick'], $now, $id, $board['id']]);
        } else {
            $prev = $pdo->prepare('SELECT file FROM posts WHERE id = ? AND board_id = ?');
            $prev->execute([$id, $board['id']]);
            $prevFile = $prev->fetchColumn();
            $st = $pdo->prepare('UPDATE posts SET kind = ?, title = ?, body = ?, file = ?, updated_at = ? WHERE id = ? AND board_id = ?');
            $st->execute([$kind, $title, $body, $file, $now, $id, $board['id']]);
            if ($st->rowCount() === 0 && !post_exists($pdo, $id, (int) $board['id'])) {
                fail('글을 찾을 수 없어요.', 404);
            }
            if (function_exists('trpg_body_drop')) { trpg_body_drop($prevFile); }
        }
    } else {
        if ($member !== null && function_exists('member_rate_limit')) { member_rate_limit(5); }
        $memberId = $member !== null ? $member['id'] : null;
        $authorNick = $member !== null ? $member['nick'] : '';
        $postIp = ($member !== null && function_exists('client_ip')) ? client_ip() : '';
        $st = $pdo->prepare('INSERT INTO posts (kind, title, body, file, views, created_at, updated_at, board_id, member_id, author_nick, ip) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)');
        $st->bindValue(1, $kind, PDO::PARAM_STR);
        $st->bindValue(2, $title, PDO::PARAM_STR);
        $st->bindValue(3, $body, PDO::PARAM_STR);
        $st->bindValue(4, $file, $file === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
        $st->bindValue(5, $now, PDO::PARAM_STR);
        $st->bindValue(6, $now, PDO::PARAM_STR);
        $st->bindValue(7, (int) $board['id'], PDO::PARAM_INT);
        $st->bindValue(8, $memberId, $memberId === null ? PDO::PARAM_NULL : PDO::PARAM_INT);
        $st->bindValue(9, $authorNick, PDO::PARAM_STR);
        $st->bindValue(10, $postIp, PDO::PARAM_STR);
        $st->execute();
        $id = (int) $pdo->lastInsertId();
    }
    if ($review !== null) { review_store($pdo, $id, (int) $board['id'], $review); }
    ok(['id' => $id]);
}

function post_exists(PDO $pdo, int $id, int $boardId): bool
{
    $st = $pdo->prepare('SELECT 1 FROM posts WHERE id = ? AND board_id = ?');
    $st->execute([$id, $boardId]);
    return (bool) $st->fetchColumn();
}

function route_delete(): void
{
    $board = instance('board');
    $member = null;
    if (is_admin()) {
        require_admin();
    } elseif (board_member_can_write($board)) {
        $member = require_member();
    } else {
        require_admin();
    }
    $id = (int) (json_body()['id'] ?? 0);
    $pdo = db();
    if (function_exists('member_ensure_tables')) { member_ensure_tables($pdo); }
    $st = $pdo->prepare('SELECT file, member_id FROM posts WHERE id = ? AND board_id = ?');
    $st->execute([$id, $board['id']]);
    $row = $st->fetch();
    if (!$row) {
        fail('글을 찾을 수 없어요.', 404);
    }
    if ($member !== null && (int) ($row['member_id'] ?? 0) !== $member['id']) {
        fail('본인이 작성한 글만 삭제할 수 있어요.', 403);
    }
    $threadFiles = function_exists('trpg_thread_post_files') ? trpg_thread_post_files($pdo, 'id = ? AND board_id = ?', [$id, $board['id']]) : [];
    $pdo->prepare('DELETE FROM posts WHERE id = ? AND board_id = ?')->execute([$id, $board['id']]);
    if ($threadFiles) { trpg_thread_unlink($threadFiles); }
    if ($row['file'] && preg_match('/^[a-f0-9]{32}\.pdf$/', $row['file'])) {
        @unlink(upload_dir() . '/' . $row['file']);
    }
    if (function_exists('trpg_body_drop')) { trpg_body_drop($row['file']); }
    ok(['id' => $id]);
}

function upload_dir(): string
{
    return dirname(__DIR__) . '/uploads';
}

function route_upload(): void
{
    require_admin();
    $f = $_FILES['file'] ?? null;
    if (!$f || !is_array($f) || ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) {
        fail('업로드에 실패했어요. 파일 크기 제한을 확인해 주세요.');
    }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);
    if (!isset(UPLOAD_TYPES[$mime])) {
        fail('PDF, JPG, PNG, GIF, WEBP 파일만 올릴 수 있어요.', 415);
    }
    $ext = UPLOAD_TYPES[$mime];
    $max = (int) cfg($ext === 'pdf' ? 'max_pdf' : 'max_img', 5 * 1024 * 1024);
    if ((int) $f['size'] > $max) {
        fail('파일이 너무 커요. (최대 ' . round($max / 1048576) . 'MB)', 413);
    }
    if ($ext !== 'pdf' && @getimagesize($f['tmp_name']) === false) {
        fail('올바른 이미지가 아니에요.', 415);
    }
    $dir = upload_dir();
    if (!is_dir($dir) && !mkdir($dir, 0755, true)) {
        fail('업로드 폴더를 만들 수 없어요.', 500);
    }
    $name = bin2hex(random_bytes(16)) . '.' . $ext;
    if (!move_uploaded_file($f['tmp_name'], $dir . '/' . $name)) {
        fail('파일을 저장하지 못했어요.', 500);
    }
    ok(['name' => $name, 'url' => '../uploads/' . $name, 'type' => $ext]);
}


// Admin bulk deletion is always restricted to one explicit board.
function route_content_delete(): void
{
    require_admin();
    $in = json_body();
    $pdo = db();
    $st = $pdo->prepare("SELECT id, type FROM boards WHERE id = ? AND type IN ('board', 'guestbook')");
    $st->execute([(int) ($in['board_id'] ?? 0)]);
    $board = $st->fetch();
    if (!$board) { fail('게시판을 찾을 수 없어요.', 404); }
    $all = ($in['all'] ?? false) === true;
    $ids = $in['ids'] ?? [];
    if (!$all && (!is_array($ids) || !$ids || count($ids) > 1000)) { fail('삭제할 글을 선택해 주세요.'); }
    if (!$all) {
        foreach ($ids as $id) {
            if (!is_int($id) || $id < 1) { fail('글 번호가 올바르지 않아요.'); }
        }
        $ids = array_values(array_unique($ids));
    }
    $table = $board['type'] === 'board' ? 'posts' : 'guestbook';
    $where = 'board_id = ?' . ($all ? '' : ' AND id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')');
    $params = $all ? [(int) $board['id']] : array_merge([(int) $board['id']], $ids);
    $files = [];
    $threadFiles = [];
    $pdo->beginTransaction();
    try {
        if ($table === 'posts') {
            $st = $pdo->prepare('SELECT file FROM posts WHERE ' . $where);
            $st->execute($params);
            $files = $st->fetchAll(PDO::FETCH_COLUMN);
            if (function_exists('trpg_thread_post_files')) { $threadFiles = trpg_thread_post_files($pdo, $where, $params); }
        }
        $parent = $table === 'posts' ? 'post_id' : 'guestbook_id';
        $pdo->prepare("DELETE FROM comments WHERE $parent IN (SELECT id FROM $table WHERE $where)")->execute($params);
        $st = $pdo->prepare("DELETE FROM $table WHERE $where");
        $st->execute($params);
        $deleted = $st->rowCount();
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    foreach ($files as $file) {
        if (function_exists('trpg_body_drop')) { trpg_body_drop($file); }
        if ($file && preg_match('/^[a-f0-9]{32}\.pdf$/', $file)) { @unlink(upload_dir() . '/' . $file); }
    }
    if ($threadFiles) { trpg_thread_unlink($threadFiles); }
    ok(['deleted' => $deleted]);
}
