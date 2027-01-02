<?php
// 공개 방명록: 입력 검증, IP별 작성 제한, 관리자 삭제.
declare(strict_types=1);

function route_guestbook(): void
{
    $book = instance('guestbook');
    $pdo = db();
    if (function_exists('member_ensure_tables')) { member_ensure_tables($pdo); }
    if (function_exists('ipban_ensure_tables')) { ipban_ensure_tables($pdo); }
    $page = max(1, (int) ($_GET['page'] ?? 1));
    $count=$pdo->prepare('SELECT COUNT(*) FROM guestbook WHERE board_id=?'); $count->execute([$book['id']]);
    $total=(int) $count->fetchColumn();
    $st = $pdo->prepare('SELECT g.id, g.nick, g.msg, g.created_at, g.is_secret, g.secret_pw, g.is_spoiler, g.ext_image, g.extra, g.is_notice, g.member_id, g.ip, g.ip_hash, m.avatar AS member_avatar, LENGTH(g.delete_pw) AS can_delete, LENGTH(g.image) AS has_image, (SELECT COUNT(*) FROM comments c WHERE c.guestbook_id=g.id) AS comment_count FROM guestbook g LEFT JOIN members m ON m.id = g.member_id AND g.member_id > 0 WHERE g.board_id=? ORDER BY g.is_notice DESC, g.id DESC LIMIT ? OFFSET ?');
    $st->bindValue(1, (int) $book['id'], PDO::PARAM_INT);
    $st->bindValue(2, 10, PDO::PARAM_INT);
    $st->bindValue(3, ($page - 1) * 10, PDO::PARAM_INT);
    $st->execute();
    $fuseSkin = $book['skin'] === 'fuse';
    $site = function_exists('site_settings') ? site_settings() : [];
    $opts = ['admin_avatar' => (string) ($site['admin_avatar'] ?? ''), 'admin_nick' => (string) ($site['admin_nick'] ?? '관리자')];
    $list = $st->fetchAll();
    if ($fuseSkin) { $opts['extra_images'] = fuse_extra_images(array_column($list, 'id')); }
    $rows = array_map(function ($row) use ($fuseSkin, $opts) { $row = activity_present($row, 'guestbook', $fuseSkin, $opts); $row['is_notice'] = (bool) $row['is_notice']; return $row; }, $list);
    ok($rows, ['total' => $total, 'page' => $page, 'limit' => 10]);
}

function route_guestbook_save(): void
{
    $book = instance('guestbook');
    $policy = (string) ($book['write_policy'] ?? 'admin');
    $member = null;
    if ($policy === 'admin' || is_admin()) {
        require_admin();
    } elseif ($policy === 'member') {
        $member = require_member();
    } elseif (function_exists('is_member') && is_member()) {
        $member = require_member();
    }
    $fuse = $book['skin'] === 'fuse';
    $in = activity_body($fuse ? 9 : 3);      // 후세터는 이미지를 4장까지 받아요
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
    $spoiler = 0;
    $ext = $fuse ? fuse_image_url($in) : '';
    $host = $fuse && isset($in['image_host']) && is_string($in['image_host']) ? $in['image_host'] : '';
    if ($host !== '' && $host !== 'imgur') { fail('올릴 곳이 올바르지 않아요.'); }
    if ($ext !== '' && $image !== null) { fail('이미지는 한 가지 방법으로만 넣을 수 있어요.'); }
    if ($host === 'imgur' && $image === null) { fail('IMGUR에 올릴 이미지를 선택해 주세요.'); }
    $more = [];
    if ($fuse && isset($in['images'])) {      // 여러 장: 첫 장은 지금까지의 이미지 칸(썸네일·공유 카드)에, 나머지는 guestbook_images에 저장해요
        $more = fuse_images($in['images']);
        $first = array_shift($more);
        if ($first !== null) { $image = $first['image']; $mime = $first['mime']; $ext = $first['ext']; $host = $first['host']; }
    }
    $extra = $fuse ? fuse_extra($in) : '';
    if (is_admin()) {
        $nick = (string) (site_settings()['admin_nick'] ?? '관리자');
        $deletePw = '';
        $memberId = 0;      // 0 = 관리자 작성(알림에서 제외)
    } elseif ($member !== null) {
        $nick = $member['nick'];
        $deletePw = '';
        $memberId = $member['id'];
    } else {
        $nick = trim($in['nick'] ?? '');
        // 일반 사용자는 모든 스킨에서 글 비밀번호(삭제·수정용)를 꼭 정해요. 비밀글은 그 위의 옵션이에요.
        $deletePw = guestbook_delete_password($in['delete_password'] ?? '');
        $memberId = null;
    }
    // 비밀글 열람 비밀번호: 후세터는 따로 받고(회원은 비워 두면 관리자·본인만 열람), 다른 스킨은 비회원은 글 비밀번호·회원은 관리자·본인 전용.
    if (!$secret) {
        $secretPw = '';
    } elseif ($fuse) {
        $secretPw = ($member !== null && trim((string) ($in['secret_pw'] ?? '')) === '') ? '' : fuse_secret_pw($in);
    } else {
        $secretPw = $deletePw;
    }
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
    foreach ($more as &$m) {
        if ($m['host'] === 'imgur') { $m['ext'] = image_host_upload('imgur', (string) $m['image']); $m['image'] = null; $m['mime'] = null; }
    }
    unset($m);
    if ($fuse && ($spoiler || $secret)) { $thumb = fuse_make_thumb($source, $ext); }     // 공유 카드(트위터 등)용 블라인드 이미지
    $notice = is_admin() && !empty($in['notice']) ? 1 : 0;      // 공지는 관리자만
    if (function_exists('ipban_ensure_tables')) { ipban_ensure_tables($pdo); }
    $rawIp = is_admin() ? '' : (function_exists('client_ip') ? client_ip() : '');
    $pdo->beginTransaction();
    try {
        $id = activity_insert('INSERT INTO guestbook (nick, msg, ip_hash, created_at, board_id, is_secret, image, image_mime, is_spoiler, ext_image, og_thumb, extra, secret_pw, delete_pw, is_notice, member_id, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$nick, $msg, $ip, date('Y-m-d H:i:s'), $book['id'], $secret, $image, $mime, $spoiler, $ext, $thumb, $extra, $secretPw, $deletePw, $notice, $memberId, $rawIp], [6, 10]);
        foreach ($more as $i => $m) {
            activity_insert('INSERT INTO guestbook_images (guestbook_id, position, image, image_mime, ext_image) VALUES (?, ?, ?, ?, ?)', [$id, $i + 2, $m['image'], $m['mime'], $m['ext']], 2);
        }
        $pdo->commit();
    } catch (Throwable $e) { $pdo->rollBack(); throw $e; }
    if ($secretPw !== '') { $_SESSION['gb_unlocked'][(int) $id] = true; }      // 방금 쓴 사람은 비밀번호를 다시 묻지 않고 바로 볼 수 있어요
    if ($deletePw !== '') { $_SESSION['gb_owner'][(int) $id] = true; }         // 이 세션이 작성자예요(관리자·회원 글은 해당 없음)
    ok(['id' => $id, 'extra_saved' => $extra !== '']);
}

function guestbook_delete_password($pw): string
{
    if (!is_string($pw) || $pw === '' || strlen($pw) > 72 || strpos($pw, "\0") !== false) {
        fail('글 삭제 비밀번호는 1자 이상, 72바이트 이하로 입력해 주세요.');
    }
    return password_hash($pw, PASSWORD_DEFAULT);
}

// 비로그인 작성자 본인 확인: 열람 비밀번호가 있는 비밀글을 이 세션에서 썼거나 글 비밀번호로 연 경우만이에요(guestbook_author).
// 열람 비밀번호로 열기만 한 방문자, 글 비밀번호가 없는 관리자 글은 본인이 아니에요. 세션을 쓰므로 CSRF 토큰도 함께 확인해요.
function guestbook_owner(int $id, int $boardId): bool
{
    if ($id < 1 || !guestbook_author($id)) { return false; }
    $st = db()->prepare('SELECT is_secret, secret_pw, delete_pw FROM guestbook WHERE id=? AND board_id=?');
    $st->execute([$id, $boardId]);
    $row = $st->fetch();
    if (!$row || empty($row['is_secret']) || (string) $row['secret_pw'] === '' || (string) $row['delete_pw'] === '') { return false; }
    $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    return is_string($sent) && hash_equals((string) ($_SESSION['csrf'] ?? ''), $sent);
}

function guestbook_member_owner(int $id, int $boardId): bool
{
    if ($id < 1 || is_admin() || !function_exists('current_member')) { return false; }
    $m = current_member();
    if ($m === null) { return false; }
    $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($sent) || !hash_equals((string) ($_SESSION['csrf'] ?? ''), $sent)) { return false; }
    $st = db()->prepare('SELECT member_id, is_notice FROM guestbook WHERE id=? AND board_id=?');
    $st->execute([$id, $boardId]);
    $row = $st->fetch();
    return $row && empty($row['is_notice']) && !empty($row['member_id']) && (int) $row['member_id'] === $m['id'];
}

// 작성자 본인 수정: 내용과 비밀글 여부만 바꿔요. 회원 작성자 본인이거나, 비밀번호로 연 비밀글 작성자(세션)이거나, 글 비밀번호를 맞힌 사람이어야 해요.
function guestbook_can_edit(int $id, int $boardId, $pw): bool
{
    if (guestbook_member_owner($id, $boardId)) { return true; }
    if (guestbook_owner($id, $boardId)) { return true; }
    if ($id < 1 || is_admin() || !is_string($pw) || $pw === '' || strlen($pw) > 72) { return false; }
    $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($sent) || !hash_equals((string) ($_SESSION['csrf'] ?? ''), $sent)) { return false; }
    comment_limit('comment_delete_rate', 5);      // 비밀번호 추측을 막으려고 삭제와 같은 횟수 제한을 써요
    $st = db()->prepare('SELECT delete_pw, is_notice FROM guestbook WHERE id=? AND board_id=?');
    $st->execute([$id, $boardId]);
    $row = $st->fetch();
    return $row && (string) $row['delete_pw'] !== '' && empty($row['is_notice']) && password_verify($pw, (string) $row['delete_pw']);
}

function route_guestbook_edit_own(): void
{
    $book = instance('guestbook');
    $in = json_body();
    $id = (int) ($in['id'] ?? 0);
    if (!guestbook_can_edit($id, (int) $book['id'], $in['password'] ?? '')) { fail('수정할 수 없어요. 글 비밀번호를 확인해 주세요.', 403); }
    if (isset($in['msg']) && !is_string($in['msg'])) { fail('입력 형식이 올바르지 않아요.'); }
    $msg = trim((string) ($in['msg'] ?? ''));
    $st = db()->prepare('SELECT image, ext_image, extra, is_spoiler, LENGTH(image) AS has_image, LENGTH(og_thumb) AS has_thumb FROM guestbook WHERE id=? AND board_id=?');
    $st->execute([$id, $book['id']]);
    $row = $st->fetch();
    if (!$row) { fail('방명록을 찾을 수 없어요.', 404); }
    $fuse = ($book['skin'] ?? '') === 'fuse';
    $nextExtra = ($fuse && array_key_exists('extra', $in)) ? fuse_extra($in) : (string) $row['extra'];
    $attached = !empty($row['has_image']) || (string) $row['ext_image'] !== '' || $nextExtra !== '';
    if (($msg === '' && !$attached) || mb_strlen($msg, 'UTF-8') > 300) { fail('메시지는 1~300자로 입력해 주세요.'); }
    spam_check($msg, $nextExtra);
    $secret = array_key_exists('is_secret', $in) ? activity_secret($in) : null;      // 보내지 않으면 비밀글 설정은 그대로예요
    if ($secret === null) { $sql = 'UPDATE guestbook SET msg=?, extra=? WHERE id=? AND board_id=?'; }
    elseif ($secret) { $sql = "UPDATE guestbook SET msg=?, extra=?, is_secret=1, secret_pw=CASE WHEN secret_pw='' THEN delete_pw ELSE secret_pw END WHERE id=? AND board_id=?"; }      // 비밀글로 바꾸면 글 비밀번호로 열어요
    else { $sql = "UPDATE guestbook SET msg=?, extra=?, is_secret=0, secret_pw='' WHERE id=? AND board_id=?"; }      // 풀면 모두에게 공개돼요
    $pdo = db();
    $pdo->prepare($sql)->execute([$msg, $nextExtra, $id, $book['id']]);
    if ($fuse && $secret !== null) {
        $hasImg = !empty($row['has_image']) || (string) $row['ext_image'] !== '';
        if ($secret && $hasImg && empty($row['has_thumb'])) {
            $rawImg = $row['image'];
            if (is_resource($rawImg)) { $rawImg = stream_get_contents($rawImg); }
            $thumb = fuse_make_thumb(is_string($rawImg) && $rawImg !== '' ? $rawImg : null, (string) $row['ext_image']);
            if ($thumb !== null) {
                $up = $pdo->prepare('UPDATE guestbook SET og_thumb = ? WHERE id = ? AND board_id = ?');
                $up->bindValue(1, $thumb, PDO::PARAM_LOB);
                $up->bindValue(2, $id, PDO::PARAM_INT);
                $up->bindValue(3, (int) $book['id'], PDO::PARAM_INT);
                $up->execute();
            }
        } elseif (!$secret && empty($row['is_spoiler'])) {
            $pdo->prepare('UPDATE guestbook SET og_thumb = NULL WHERE id = ? AND board_id = ?')->execute([$id, $book['id']]);
        }
    }
    ok(['id' => $id]);
}

function route_guestbook_delete(): void
{
    $book = instance('guestbook');
    $in = json_body();
    $id = (int) ($in['id'] ?? 0);
    if (is_admin()) { require_admin(); }
    elseif (!guestbook_member_owner($id, (int) $book['id']) && !guestbook_owner($id, (int) $book['id'])) {      // 비밀글·회원 작성자 본인은 비밀번호를 다시 묻지 않아요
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
