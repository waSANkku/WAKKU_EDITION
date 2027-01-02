<?php
// 댓글·방명록 첨부는 DB에 저장하고 읽을 때마다 공개 범위를 검사해요.
declare(strict_types=1);

function activity_body(int $maxMb = 3): array
{
    if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > $maxMb * 1024 * 1024) { fail("첨부를 포함한 요청은 {$maxMb}MB 이하여야 해요.", 413); }
    $multipart = starts_with(strtolower((string) ($_SERVER['CONTENT_TYPE'] ?? '')), 'multipart/form-data');
    if ($multipart && !$_POST && !$_FILES) { fail('첨부가 서버가 한 번에 받을 수 있는 크기(post_max_size)를 넘었어요. 이미지 수나 크기를 줄여 주세요.', 413); }
    return $multipart ? $_POST : json_body();
}

function activity_secret(array $in): int
{
    $value = $in['is_secret'] ?? false;
    if (!in_array($value, [true, false, 0, 1, '0', '1'], true)) { fail('비밀글 설정이 올바르지 않아요.'); }
    return (int) (bool) $value;
}

function activity_upload(string $field = 'image'): array
{
    if (!isset($_FILES[$field])) { return [null, null]; }
    $f = $_FILES[$field];
    if (!is_array($f) || !is_int($f['error'] ?? null)) { fail('첨부 형식이 올바르지 않아요.'); }
    if ($f['error'] === UPLOAD_ERR_NO_FILE) { return [null, null]; }
    if ($f['error'] === UPLOAD_ERR_INI_SIZE || $f['error'] === UPLOAD_ERR_FORM_SIZE) { fail('이미지는 최대 2MB까지 첨부할 수 있어요.', 413); }
    if ($f['error'] !== UPLOAD_ERR_OK || !is_string($f['tmp_name'] ?? null) || !is_uploaded_file($f['tmp_name'])) {
        fail('이미지를 올리지 못했어요. 다시 선택해 주세요.');
    }
    if ((int) $f['size'] > 2 * 1024 * 1024) { fail('이미지는 최대 2MB까지 첨부할 수 있어요.', 413); }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);
    $size = @getimagesize($f['tmp_name']);
    if (!in_array($mime, ['image/jpeg','image/png','image/gif','image/webp'], true) || !$size || ($size['mime'] ?? '') !== $mime) {
        fail('JPG, PNG, GIF, WEBP 이미지만 첨부할 수 있어요.', 415);
    }
    if ($size[0] > 4096 || $size[1] > 4096) { fail('이미지 가로·세로는 각각 4096픽셀 이하여야 해요.'); }
    $image = file_get_contents($f['tmp_name']);
    if ($image === false) { fail('첨부 파일을 읽지 못했어요.', 500); }
    return [$image, $mime];
}

function activity_insert(string $sql, array $values, $imagePosition): int
{
    $pdo = db(); $st = $pdo->prepare($sql);
    $blobs = (array) $imagePosition;      // 이미지(BLOB) 값의 자리. 여러 개일 수 있어요.
    foreach ($values as $i => $value) {
        $type = $value === null ? PDO::PARAM_NULL : (is_int($value) ? PDO::PARAM_INT : PDO::PARAM_STR);
        if (in_array($i, $blobs, true) && $value !== null) { $type = PDO::PARAM_LOB; }
        $st->bindValue($i + 1, $value, $type);
    }
    $st->execute();
    return (int) $pdo->lastInsertId();
}

// 후세터 비밀글: 열람 비밀번호(secret_pw)가 있는 방명록 글은 그 비밀번호를 맞힌 세션에서만 원문을 볼 수 있어요.
// 비밀번호가 없는 비밀글(예전 글·가져온 글)은 지금처럼 관리자만 볼 수 있어요.
function guestbook_unlocked(int $id): bool
{
    return !empty($_SESSION['gb_unlocked'][$id]);
}

// 작성자 본인(수정·삭제 가능): 이 세션에서 직접 썼거나 글 비밀번호(삭제·수정용)로 연 글만이에요.
// 열람 비밀번호로 열기만 한 방문자는 본인이 아니고, 글 비밀번호가 없는 관리자 글은 누구의 것도 아니에요.
function guestbook_author(int $id): bool
{
    return !is_admin() && !empty($_SESSION['gb_owner'][$id]);
}

// 방명록 글의 원문(숨김표 안 글·접은 글·댓글)이 이 요청에서 잠겨 있는지.
function guestbook_locked(bool $secret, string $pw, int $id): bool
{
    if (!$secret || is_admin()) { return false; }
    return $pw === '' || !guestbook_unlocked($id);
}

// $partialView: 후세터 스킨만 true. 비밀번호 비밀글을 [ ]→○ 본문으로 일부 보여줘요.
// 다른 스킨은 false라서 비밀번호를 맞히기 전까지 글을 통째로 잠그고, 작성자에게 can_unlock(비밀번호로 열기)만 알려줘요.
function activity_present(array $row, string $type, bool $partialView = true, array $opts = []): array
{
    $secret = (bool) $row['is_secret'];
    $guest = array_key_exists('secret_pw', $row);      // 방명록 글만 열람 비밀번호를 가져요(댓글 응답 모양은 그대로)
    $pw = (string) ($row['secret_pw'] ?? '');
    unset($row['secret_pw']);
    $member = !is_admin() && function_exists('current_member') ? current_member() : null;
    $ownMember = $member !== null && !empty($row['member_id']) && (int) $row['member_id'] === $member['id'];
    $rawIp = (string) ($row['ip'] ?? '');
    $rawHash = (string) ($row['ip_hash'] ?? '');
    $adminNick = trim((string) ($opts['admin_nick'] ?? ''));
    $isLegacyAdmin = array_key_exists('member_id', $row) && $row['member_id'] === null
        && $rawIp === ''
        && $adminNick !== '' && trim((string) ($row['nick'] ?? '')) === $adminNick
        && ($type !== 'guestbook' || empty($row['can_delete']));
    $isAdminAuthor = (array_key_exists('member_id', $row) && $row['member_id'] !== null && (int) $row['member_id'] === 0)
        || ($type === 'guestbook' && !empty($row['is_notice']))
        || $isLegacyAdmin;
    $parentMemberId = (int) ($opts['parent_member_id'] ?? 0);
    $isParentAuthor = !$isAdminAuthor && $parentMemberId > 0 && !empty($row['member_id']) && (int) $row['member_id'] === $parentMemberId;
    $adminAvatar = (string) ($opts['admin_avatar'] ?? '');
    $memberAvatar = (string) ($row['member_avatar'] ?? '');
    $rawAvatar = $isAdminAuthor ? $adminAvatar : $memberAvatar;
    $avatarPath = function_exists('valid_upload_image_path') ? valid_upload_image_path($rawAvatar) : '';
    $row['avatar_url'] = $avatarPath !== '' ? '../' . $avatarPath : null;
    $row['is_admin'] = $isAdminAuthor;
    if ($type === 'comment') {
        $row['is_author'] = $isParentAuthor;
    }
    unset($row['member_id'], $row['member_avatar'], $row['ip'], $row['ip_hash']);
    // 비밀번호 비밀글: 잠겨 있어도 [ ]를 ○로 바꾼 본문은 보여요. [ ] 안 글·접은 글·사진은 서버에서 빼고 보내요.
    $partial = $secret && $pw !== '' && !$ownMember && guestbook_locked(true, $pw, (int) $row['id']);
    $locked = $secret && !is_admin() && !$ownMember && $pw === '';
    if ($partial && !$partialView) { $partial = false; $locked = true; $row['can_unlock'] = true; }
    $row['is_secret'] = $secret;
    $row['locked'] = $locked;
    if ($guest) {
        $row['pw_locked'] = $partial;
        $row['mine'] = $ownMember || ($secret && $pw !== '' && guestbook_author((int) $row['id']));      // 작성자 본인만 편집·삭제 버튼이 보여요
    } else {
        $row['mine'] = $ownMember;
    }
    $ext = (string) ($row['ext_image'] ?? '');      // 후세터 스킨: 외부 링크·IMGUR 이미지는 주소를 그대로 써요.
    $row['image_url'] = $locked ? null : ($ext !== '' ? $ext : (!empty($row['has_image'])
        ? '../api/index.php?r=activity_image&type=' . $type . '&id=' . (int) $row['id'] : null));
    unset($row['ext_image']);
    if ($guest) {      // 후세터 추가 이미지: 첫 이미지 뒤에 순서대로 붙여요
        $row['images'] = $row['image_url'] === null ? [] : array_merge([$row['image_url']], $opts['extra_images'][(int) $row['id']] ?? []);
        if ($partial) { $row['photo_count'] = count($row['images']); $row['images'] = []; }
    }
    if ($partial) {
        $row['has_mask'] = (bool) preg_match('/\[[^\[\]]+\]/u', (string) $row['msg']);
        $row['msg'] = fuse_mask((string) $row['msg']);
        $row['has_extra'] = (string) ($row['extra'] ?? '') !== '';
        $row['has_photo'] = $row['image_url'] !== null;      // 사진이 있다는 표식만 보내요
        $row['image_url'] = null;
        $row['extra'] = '';
    }
    if ($locked && array_key_exists('extra', $row)) { $row['extra'] = ''; }     // 후세터 접은 글도 비밀글이면 가려요
    if (array_key_exists('is_spoiler', $row)) { $row['is_spoiler'] = (bool) $row['is_spoiler']; }
    if ($locked) { $row['msg'] = !empty($row['can_unlock']) ? '비밀번호를 입력하면 볼 수 있는 비밀글입니다.' : '관리자만 확인할 수 있는 비밀글입니다.'; }
    unset($row['has_image']);
    if (is_admin()) {
        $row['author_ip'] = $rawIp;
        $row['can_ban_ip'] = !$isAdminAuthor && ($rawIp !== '' || (strlen($rawHash) === 64 && ctype_xdigit($rawHash)));
    }
    return $row;
}

function activity_binary(string $image, string $mime): void
{
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . strlen($image));
    header('Cache-Control: private, no-store');
    header('X-Content-Type-Options: nosniff');
    header("Content-Security-Policy: default-src 'none'; sandbox");
    header('Cross-Origin-Resource-Policy: same-origin');
    header('Content-Disposition: inline');
    echo $image;
    exit;
}

function route_activity_image(): void
{
    $type = $_GET['type'] ?? '';
    if (!is_string($type) || !in_array($type, ['comment','guestbook'], true)) { fail('첨부를 찾을 수 없어요.', 404); }
    $id = filter_var($_GET['id'] ?? null, FILTER_VALIDATE_INT);
    if (!$id || $id < 1) { fail('첨부를 찾을 수 없어요.', 404); }
    $pdo = db();
    if (function_exists('member_ensure_tables')) { member_ensure_tables($pdo); }
    if ($type === 'guestbook') {
        $sql = 'SELECT g.image, g.image_mime, g.is_secret, g.secret_pw, g.member_id, b.enabled, b.read_policy FROM guestbook g JOIN boards b ON b.id=g.board_id WHERE g.id=?';
    } else {
        $sql = 'SELECT c.image, c.image_mime, c.is_secret, c.member_id, g.is_secret AS parent_secret, g.secret_pw AS parent_pw, g.member_id AS parent_member_id, c.guestbook_id AS guestbook_id, p.pw_hash AS post_pw, p.id AS post_id, b.enabled, b.read_policy FROM comments c '
            . 'LEFT JOIN trpg_reviews r ON r.id=c.trpg_review_id LEFT JOIN posts p ON p.id=COALESCE(c.post_id,r.post_id) LEFT JOIN guestbook g ON g.id=c.guestbook_id LEFT JOIN album_photos a ON a.id=c.album_photo_id '
            . 'JOIN boards b ON b.id=COALESCE(p.board_id,g.board_id,a.board_id) WHERE c.id=?';
    }
    $st = $pdo->prepare($sql); $st->execute([$id]); $row = $st->fetch();
    if (!$row) { fail('첨부를 찾을 수 없어요.', 404); }
    if (function_exists('require_board_read')) { require_board_read($row); }
    $member = !is_admin() && function_exists('current_member') ? current_member() : null;
    $ownMember = $member !== null && !empty($row['member_id']) && (int) $row['member_id'] === $member['id'];
    $parentOwnMember = $member !== null && !empty($row['parent_member_id']) && (int) $row['parent_member_id'] === $member['id'];
    // 방명록 글 사진: 비밀글이면 관리자·작성 회원·비밀번호를 맞힌 세션만. 댓글 사진: 원글이 잠겨 있으면 막아요.
    $ownSecret = ($type === 'guestbook' ? guestbook_locked(!empty($row['is_secret']), (string) $row['secret_pw'], (int) $id) : !empty($row['is_secret'])) && !$ownMember;
    $parentLocked = $type === 'comment' && !$parentOwnMember && guestbook_locked(!empty($row['parent_secret']), (string) ($row['parent_pw'] ?? ''), (int) ($row['guestbook_id'] ?? 0));
    $n = filter_var($_GET['n'] ?? 1, FILTER_VALIDATE_INT);
    if ($type === 'guestbook' && $n !== 1) {      // 후세터 2~4번째 이미지. 공개 범위는 아래에서 원글과 똑같이 검사해요.
        $st = $pdo->prepare('SELECT image, image_mime FROM guestbook_images WHERE guestbook_id = ? AND position = ?');
        $st->execute([$id, (int) $n]);
        $more = $st->fetch();
        $row['image'] = $more ? $more['image'] : null;
        $row['image_mime'] = $more ? $more['image_mime'] : null;
    }
    if (!$row || $row['image'] === null || (!is_admin() && (!$row['enabled'] || $ownSecret || $parentLocked || post_locked((string) ($row['post_pw'] ?? ''), (int) ($row['post_id'] ?? 0))))) {
        fail('첨부를 찾을 수 없어요.', 404);
    }
    $image = is_resource($row['image']) ? stream_get_contents($row['image']) : $row['image'];
    activity_binary($image, $row['image_mime']);
}

// 이모티콘 이름: 글·댓글에 @{이름} 으로 적어요. 한글·영문·숫자·_·- 만 쓸 수 있어요.
function emoticon_code_ok(string $code): bool
{
    return (bool) preg_match('/^[\p{L}\p{N}_-]{1,32}$/u', $code);
}

const EMOTICON_DEFAULT_SIZE = 100;
const EMOTICON_MIN_SIZE = 16;
const EMOTICON_MAX_SIZE = 320;

function emoticon_size_setting(): array
{
    $st = db()->prepare("SELECT value FROM settings WHERE name = 'emoticon_size'");
    $st->execute();
    $raw = $st->fetchColumn();
    $v = is_string($raw) ? json_decode($raw, true) : null;
    $w = is_array($v) && isset($v['width']) ? (int) $v['width'] : EMOTICON_DEFAULT_SIZE;
    $h = is_array($v) && isset($v['height']) ? (int) $v['height'] : EMOTICON_DEFAULT_SIZE;
    return [
        'width' => max(EMOTICON_MIN_SIZE, min(EMOTICON_MAX_SIZE, $w)),
        'height' => max(EMOTICON_MIN_SIZE, min(EMOTICON_MAX_SIZE, $h)),
    ];
}

function route_emoticon_settings_save(): void
{
    require_admin();
    $in = json_body();
    $w = filter_var($in['width'] ?? null, FILTER_VALIDATE_INT);
    $h = filter_var($in['height'] ?? null, FILTER_VALIDATE_INT);
    if ($w === false || $h === false || $w < EMOTICON_MIN_SIZE || $w > EMOTICON_MAX_SIZE || $h < EMOTICON_MIN_SIZE || $h > EMOTICON_MAX_SIZE) {
        fail('이모티콘 크기는 가로·세로 ' . EMOTICON_MIN_SIZE . '~' . EMOTICON_MAX_SIZE . 'px 사이 숫자로 입력해 주세요.');
    }
    $size = ['width' => (int) $w, 'height' => (int) $h];
    db()->prepare("REPLACE INTO settings (name, value) VALUES ('emoticon_size', ?)")->execute([json_encode($size)]);
    ok($size);
}

function route_emoticons(): void
{
    $all = is_admin() && !empty($_GET['all']);
    $rows = db()->query('SELECT id, code, label, enabled FROM emoticons ' . ($all ? '' : 'WHERE enabled=1 ') . 'ORDER BY id LIMIT 300')->fetchAll();
    foreach ($rows as &$row) {
        $row['url'] = '../api/index.php?r=emoticon_image&id=' . (int) $row['id'];
        $row['enabled'] = (bool) $row['enabled'];
        if (!$all) { unset($row['enabled']); }
    }
    unset($row);
    ok($rows, ['size' => emoticon_size_setting()]);
}

// 관리자: 이모티콘 추가·수정. multipart/form-data (id, code, label, enabled, image). 수정할 때 image는 비워도 돼요.
function route_emoticon_save(): void
{
    require_admin();
    $id = (int) ($_POST['id'] ?? 0);
    $code = trim((string) ($_POST['code'] ?? ''));
    $label = trim((string) ($_POST['label'] ?? ''));
    if ($label === '') { $label = $code; }
    if (!emoticon_code_ok($code)) { fail('이모티콘 이름은 한글·영문·숫자·_·- 로 32자 이하만 쓸 수 있어요.'); }
    if (mb_strlen($label, 'UTF-8') > 60 || preg_match('/[\x00-\x1f\x7f<>]/', $label)) { fail('설명은 60자 이하로 입력해 주세요.'); }
    $enabled = isset($_POST['enabled']) && $_POST['enabled'] === '0' ? 0 : 1;
    $pdo = db();
    $st = $pdo->prepare('SELECT id FROM emoticons WHERE code = ? AND id <> ?');
    $st->execute([$code, $id]);
    if ($st->fetch()) { fail('이미 사용 중인 이모티콘 이름이에요.', 409); }
    list($image, $mime) = activity_upload();
    if ($image !== null) {
        $size = @getimagesizefromstring($image);
        if (!$size || $size[0] > 1024 || $size[1] > 1024) { fail('이모티콘 이미지는 가로·세로 1024픽셀 이하로 올려 주세요.'); }
    }
    if ($id) {
        $st = $pdo->prepare('SELECT id FROM emoticons WHERE id = ?'); $st->execute([$id]);
        if (!$st->fetch()) { fail('이모티콘을 찾을 수 없어요.', 404); }
        if ($image !== null) { activity_insert_update($pdo, 'UPDATE emoticons SET code=?, label=?, enabled=?, image=?, image_mime=? WHERE id=?', [$code, $label, $enabled, $image, $mime, $id], 3); }
        else { $pdo->prepare('UPDATE emoticons SET code=?, label=?, enabled=? WHERE id=?')->execute([$code, $label, $enabled, $id]); }
    } else {
        if ($image === null) { fail('이모티콘 이미지를 선택해 주세요.'); }
        $count = (int) $pdo->query('SELECT COUNT(*) FROM emoticons')->fetchColumn();
        if ($count >= 300) { fail('이모티콘은 최대 300개까지 등록할 수 있어요.'); }
        $id = activity_insert('INSERT INTO emoticons (code,label,image,image_mime,enabled) VALUES (?,?,?,?,?)', [$code, $label, $image, $mime, $enabled], 2);
    }
    ok(['id' => $id]);
}

function activity_insert_update(PDO $pdo, string $sql, array $values, int $blob): void
{
    $st = $pdo->prepare($sql);
    foreach ($values as $i => $value) {
        $type = is_int($value) ? PDO::PARAM_INT : PDO::PARAM_STR;
        if ($i === $blob) { $type = PDO::PARAM_LOB; }
        $st->bindValue($i + 1, $value, $type);
    }
    $st->execute();
}

function route_emoticon_delete(): void
{
    require_admin();
    $id = (int) (json_body()['id'] ?? 0);
    $st = db()->prepare('DELETE FROM emoticons WHERE id = ?');
    $st->execute([$id]);
    if (!$st->rowCount()) { fail('이모티콘을 찾을 수 없어요.', 404); }
    ok();
}

function route_emoticon_image(): void
{
    $id = filter_var($_GET['id'] ?? null, FILTER_VALIDATE_INT);
    if (!$id || $id < 1) { fail('이모티콘을 찾을 수 없어요.', 404); }
    $st = db()->prepare('SELECT image,image_mime,enabled FROM emoticons WHERE id=?');
    $st->execute([$id]); $row = $st->fetch();
    if (!$row || (!(int) $row['enabled'] && !is_admin())) { fail('이모티콘을 찾을 수 없어요.', 404); }
    if (!in_array($row['image_mime'], ['image/jpeg','image/png','image/gif','image/webp'], true)) { fail('올바른 이모티콘이 아니에요.', 415); }
    $image = is_resource($row['image']) ? stream_get_contents($row['image']) : $row['image'];
    // 이모티콘은 공개 이미지예요. HTML 글(샌드박스 iframe) 안에서도 보여야 해서 같은 출처 제한을 풀어요.
    header('Content-Type: ' . $row['image_mime']);
    header('Content-Length: ' . strlen($image));
    header((int) $row['enabled'] ? 'Cache-Control: public, max-age=300' : 'Cache-Control: private, no-store');
    header('X-Content-Type-Options: nosniff');
    header("Content-Security-Policy: default-src 'none'; sandbox");
    header('Cross-Origin-Resource-Policy: cross-origin');
    header('Content-Disposition: inline');
    echo $image;
    exit;
}
