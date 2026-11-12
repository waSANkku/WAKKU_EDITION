<?php
// 공개 방명록: 입력 검증, IP별 작성 제한, 관리자 삭제.
declare(strict_types=1);

function route_guestbook(): void
{
    $book = instance('guestbook');
    $pdo = db();
    $page = max(1, (int) ($_GET['page'] ?? 1));
    $count=$pdo->prepare('SELECT COUNT(*) FROM guestbook WHERE board_id=?'); $count->execute([$book['id']]);
    $total=(int) $count->fetchColumn();
    $st = $pdo->prepare('SELECT id, nick, msg, created_at, is_secret, secret_pw, is_spoiler, ext_image, extra, is_notice, LENGTH(delete_pw) AS can_delete, LENGTH(image) AS has_image, (SELECT COUNT(*) FROM comments c WHERE c.guestbook_id=guestbook.id) AS comment_count FROM guestbook WHERE board_id=? ORDER BY is_notice DESC, id DESC LIMIT ? OFFSET ?');
    $st->bindValue(1, (int) $book['id'], PDO::PARAM_INT);
    $st->bindValue(2, 10, PDO::PARAM_INT);
    $st->bindValue(3, ($page - 1) * 10, PDO::PARAM_INT);
    $st->execute();
    $rows = array_map(function ($row) { $row = activity_present($row, 'guestbook'); $row['is_notice'] = (bool) $row['is_notice']; return $row; }, $st->fetchAll());
    ok($rows, ['total' => $total, 'page' => $page, 'limit' => 10]);
}

function route_guestbook_save(): void
{
    $book = instance('guestbook');
    if ($book['write_policy'] === 'admin' || is_admin()) { require_admin(); }
    $in = activity_body();
    foreach (['nick', 'msg', 'website'] as $key) {
        if (isset($in[$key]) && !is_string($in[$key])) {
            fail('입력 형식이 올바르지 않아요.');
        }
    }
    if (($in['website'] ?? '') !== '') {
        fail('자동 작성 요청은 등록할 수 없어요.');
    }
    list($image, $mime) = activity_upload();
    $secret = activity_secret($in);
    // 후세터 스킨에서만: 스포일러 표시, 외부 이미지 주소, IMGUR 업로드. 다른 스킨은 값을 무시해요.
    $fuse = $book['skin'] === 'fuse';
    $spoiler = 0;
    $ext = $fuse ? fuse_image_url($in) : '';
    $host = $fuse && isset($in['image_host']) && is_string($in['image_host']) ? $in['image_host'] : '';
    if ($host !== '' && $host !== 'imgur') { fail('올릴 곳이 올바르지 않아요.'); }
    if ($ext !== '' && $image !== null) { fail('이미지는 한 가지 방법으로만 넣을 수 있어요.'); }
    if ($host === 'imgur' && $image === null) { fail('IMGUR에 올릴 이미지를 선택해 주세요.'); }
    $extra = $fuse ? fuse_extra($in) : '';
    $secretPw = $fuse && $secret ? fuse_secret_pw($in) : '';     // 후세터: 비밀글 열람 비밀번호(해시로 저장)
    $nick = is_admin() ? (string) (site_settings()['admin_nick'] ?? '관리자') : trim($in['nick'] ?? '');
    $deletePw = $fuse && !is_admin() ? guestbook_delete_password($in['delete_password'] ?? '') : '';
    $msg = trim($in['msg'] ?? '');
    if ($nick === '' || mb_strlen($nick, 'UTF-8') > 20 || ($msg === '' && $image === null && $ext === '' && $extra === '') || mb_strlen($msg, 'UTF-8') > 300) {
        fail('닉네임은 1~20자, 메시지는 1~300자로 입력해 주세요.');
    }
    spam_check($nick, $msg, $extra);
    $pdo = db();
    // 프록시가 보낸 헤더는 신뢰하지 않고, 원본 IP는 저장하지 않아요.
    $ip = hash_hmac('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? ''), (string) cfg('admin_hash'));
    if (!is_admin()) {
        $now = time();
        $pdo->prepare('DELETE FROM guestbook_rate WHERE at < ?')->execute([$now - 600]);
        $sqlite = starts_with((string) cfg('db_dsn'), 'sqlite:');
        $sql = $sqlite ? 'INSERT OR IGNORE INTO guestbook_rate (ip_hash, hits, at) VALUES (?, 0, ?)'
            : 'INSERT IGNORE INTO guestbook_rate (ip_hash, hits, at) VALUES (?, 0, ?)';
        $pdo->prepare($sql)->execute([$ip, $now]);
        // 조건부 갱신 한 번으로 서로 다른 세션의 동시 요청도 제한해요.
        $st = $pdo->prepare('UPDATE guestbook_rate SET hits = hits + 1 WHERE ip_hash = ? AND hits < 5');
        $st->execute([$ip]);
        if ($st->rowCount() !== 1) {
            fail('작성 횟수가 너무 많아요. 10분 뒤에 다시 남겨 주세요.', 429);
        }
    }
    $thumb = null; $source = $image;
    if ($host === 'imgur') {            // 작성 제한을 통과한 뒤에만 외부로 올려요. DB에는 주소만 남겨요.
        $ext = image_host_upload('imgur', (string) $image);
        $image = null; $mime = null;
    }
    if ($spoiler) { $thumb = fuse_make_thumb($source, $ext); }     // 공유 카드(트위터 등)용 블러 이미지
    $notice = is_admin() && !empty($in['notice']) ? 1 : 0;      // 공지는 관리자만
    $id = activity_insert('INSERT INTO guestbook (nick, msg, ip_hash, created_at, board_id, is_secret, image, image_mime, is_spoiler, ext_image, og_thumb, extra, secret_pw, delete_pw, is_notice) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [$nick, $msg, $ip, date('Y-m-d H:i:s'), $book['id'], $secret, $image, $mime, $spoiler, $ext, $thumb, $extra, $secretPw, $deletePw, $notice], [6, 10]);
    ok(['id' => $id, 'extra_saved' => $extra !== '']);
}

function guestbook_delete_password($pw): string
{
    if (!is_string($pw) || $pw === '' || strlen($pw) > 72 || strpos($pw, "\0") !== false) {
        fail('글 삭제 비밀번호는 1자 이상, 72바이트 이하로 입력해 주세요.');
    }
    return password_hash($pw, PASSWORD_DEFAULT);
}

function route_guestbook_delete(): void
{
    $book = instance('guestbook');
    $in = json_body();
    $id = (int) ($in['id'] ?? 0);
    if (is_admin()) { require_admin(); }
    else {
        comment_limit('comment_delete_rate', 5);
        $check = db()->prepare('SELECT delete_pw FROM guestbook WHERE id=? AND board_id=?');
        $check->execute([$id, $book['id']]);
        $hash = $check->fetchColumn();
        $pw = $in['password'] ?? '';
        if (!is_string($pw) || $pw === '' || strlen($pw) > 72 || !$hash || !password_verify($pw, $hash)) {
            fail('글 삭제 비밀번호가 맞지 않아요.', 403);
        }
    }
    $st = db()->prepare('DELETE FROM guestbook WHERE id = ? AND board_id = ?');
    $st->execute([$id, $book['id']]);
    if ($st->rowCount() !== 1) {
        fail('방명록을 찾을 수 없어요.', 404);
    }
    ok(['id' => $id]);
}
