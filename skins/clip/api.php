<?php
declare(strict_types=1);

if (!defined('NH_SKIN_API')) { exit; }

const CLIP_IMAGE_PREFIX = '<!--nh-clip:';

function clip_board(): array
{
    $board = instance('board');
    if ($board['skin'] !== 'clip') { fail('박제 카드 게시판을 찾을 수 없어요.', 404); }
    return $board;
}

function clip_cards(): void
{
    $board = clip_board();
    $pdo = db();
    $page = max(1, (int) ($_GET['page'] ?? 1));
    $limit = 18;
    $count = $pdo->prepare('SELECT COUNT(*) FROM posts WHERE board_id = ?');
    $count->execute([$board['id']]);
    $total = (int) $count->fetchColumn();
    $page = min($page, max(1, (int) ceil($total / $limit)));
    $id = max(0, (int) ($_GET['id'] ?? 0));
    $sql = "SELECT id, title, created_at, pw_hash,
        CASE WHEN body LIKE '<!--nh-clip:%' THEN 1 ELSE 0 END AS clip_image,
        CASE WHEN body LIKE '<pre>%</pre>' THEN body ELSE '' END AS clip_text
        FROM posts WHERE board_id = ?";
    if ($id) {
        $st = $pdo->prepare($sql . ' AND id = ?');
        $st->execute([$board['id'], $id]);
    } else {
        $st = $pdo->prepare($sql . ' ORDER BY id DESC LIMIT ? OFFSET ?');
        $st->bindValue(1, (int) $board['id'], PDO::PARAM_INT);
        $st->bindValue(2, $limit, PDO::PARAM_INT);
        $st->bindValue(3, ($page - 1) * $limit, PDO::PARAM_INT);
        $st->execute();
    }
    $cards = [];
    foreach ($st->fetchAll() as $row) {
        $locked = post_locked((string) $row['pw_hash'], (int) $row['id']);
        $body = (string) $row['clip_text'];
        $image = !$locked && (bool) $row['clip_image'];
        $message = $locked ? '비밀번호가 필요한 글이에요.' : (string) $row['title'];
        if (!$locked && starts_with($body, '<pre>') && substr($body, -6) === '</pre>') {
            $message = html_entity_decode(substr($body, 5, -6), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }
        $cards[] = [
            'id' => (int) $row['id'],
            'date' => substr($row['created_at'], 0, 10),
            'text' => $image ? '' : $message,
            'image' => $image ? '../api/index.php?r=clip_image&board=' . rawurlencode($board['slug']) . '&id=' . $row['id'] : null,
        ];
    }
    if ($id && !$cards) { fail('카드를 찾을 수 없어요.', 404); }
    ok($cards, ['total' => $total, 'page' => $page, 'limit' => $limit]);
}

function clip_image(): void
{
    $board = clip_board();
    $id = (int) ($_GET['id'] ?? 0);
    $st = db()->prepare('SELECT body, pw_hash FROM posts WHERE board_id = ? AND id = ?');
    $st->execute([$board['id'], $id]);
    $row = $st->fetch();
    if (!$row || post_locked((string) $row['pw_hash'], $id) ||
        !starts_with($row['body'], CLIP_IMAGE_PREFIX) || substr($row['body'], -3) !== '-->') {
        fail('이미지를 찾을 수 없어요.', 404);
    }
    $encoded = substr($row['body'], strlen(CLIP_IMAGE_PREFIX), -3);
    [$mime, $data] = array_pad(explode(':', $encoded, 2), 2, '');
    $image = base64_decode($data, true);
    if (!in_array($mime, ['image/jpeg', 'image/png', 'image/gif', 'image/webp'], true) || !$image) {
        fail('이미지를 찾을 수 없어요.', 404);
    }
    activity_binary($image, $mime);
}

function clip_save(): void
{
    require_admin();
    $board = clip_board();
    $in = activity_body();
    $text = $in['text'] ?? '';
    if (!is_string($text) || !mb_check_encoding($text, 'UTF-8')) { fail('문장 형식이 올바르지 않아요.'); }
    if (strlen($text) > 64 * 1024) { fail('문장이 너무 길어요. (최대 64KB)', 413); }
    [$image, $mime] = activity_upload();
    $hasText = preg_match('/\S/u', $text) === 1;
    if (($image !== null) === $hasText) { fail('문장이나 이미지 한 장을 붙여넣어 주세요.'); }
    $title = $image !== null ? '이미지 박제' : mb_substr(trim(preg_replace('/\s+/u', ' ', $text)), 0, 80);
    // Keep the image with its post so standard deletes and backups handle it together.
    $body = $image !== null ? CLIP_IMAGE_PREFIX . $mime . ':' . base64_encode($image) . '-->' :
        '<pre>' . htmlspecialchars($text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '</pre>';
    $pdo = db();
    $now = date('Y-m-d H:i:s');
    $pdo->prepare("INSERT INTO posts (kind, title, body, file, views, created_at, updated_at, board_id) VALUES ('rich', ?, ?, NULL, 0, ?, ?, ?)")
        ->execute([$title, $body, $now, $now, $board['id']]);
    ok(['id' => (int) $pdo->lastInsertId()]);
}

return ['cards' => [false, 'clip_cards'], 'save' => [true, 'clip_save'], 'image' => [false, 'clip_image']];
