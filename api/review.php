<?php
// 리뷰 스킨 API: 분류 목록, 목록/단건(스포일러 서버 가림), 글 저장 시 붙는 메타데이터 검증. PHP 7.4 호환.
// 본문(리치/HTML/PDF)은 기본 게시판의 save·post·delete·upload 경로를 그대로 써요.
declare(strict_types=1);

const REVIEW_LIST_LIMIT = 500;

// 스포일러 글은 관리자 외에 ?reveal=1 없이는 줄거리·본문을 내보내지 않아요.
function review_hidden(array $board, $spoiler): bool
{
    return ($board['skin'] ?? '') === 'review' && !empty($spoiler) && !is_admin() && empty($_GET['reveal']);
}

// ---------------------------------------------------------------- 저장 시 메타데이터 (route_save에서 호출)
// 검증만 하고 값을 돌려줘요. 실패하면 글을 저장하기 전에 fail()로 끝나서 반쯤 저장되는 일이 없어요.
function review_meta(array $in): array
{
    $category = trpg_clean($in, 'category', 40);
    $category = trim((string) preg_replace('/\s+/u', ' ', $category));
    if ($category === '') { fail('분류를 선택해 주세요.'); }
    $r = $in['rating'] ?? 0;
    if (!is_int($r) && !is_float($r)) { fail('평점 형식이 올바르지 않아요.'); }
    $twice = (float) $r * 2;
    if (!is_finite($twice) || abs($twice - round($twice)) > 1e-6 || $twice < 0 || $twice > 10) { fail('평점은 0~5점을 0.5점 단위로 입력해 주세요.'); }
    return [
        'category' => $category,
        'rating' => (int) round($twice),
        'plot' => trpg_clean($in, 'plot', 5000),
        'thumb' => trpg_thumb(trpg_clean($in, 'thumb', 2048)),
        'spoiler' => !empty($in['spoiler']) ? 1 : 0,
    ];
}

function review_store(PDO $pdo, int $postId, int $boardId, array $m): void
{
    review_cat_ensure($pdo, $boardId, $m['category']);
    $pdo->prepare('UPDATE posts SET category = ?, rating = ?, plot = ?, thumb = ?, spoiler = ? WHERE id = ? AND board_id = ?')
        ->execute([$m['category'], $m['rating'], $m['plot'], $m['thumb'], $m['spoiler'], $postId, $boardId]);
}

// ---------------------------------------------------------------- 목록 / 단건
// 리뷰 API는 리뷰 게시판에만 열어요. 다른 게시판 글(비밀번호 글·스포일러 제목)이 이 경로로 새지 않게요.
function review_board(): array
{
    $board = instance('board');
    if (($board['skin'] ?? '') !== 'review') { fail('리뷰 게시판이 아니에요.', 404); }
    return $board;
}

function route_review_posts(): void
{
    $board = review_board();
    $st = db()->prepare('SELECT id, title, kind, category, rating, thumb, spoiler, plot, views, created_at
        FROM posts WHERE board_id = ? ORDER BY id DESC LIMIT ' . REVIEW_LIST_LIMIT);
    $st->execute([$board['id']]);
    $out = [];
    foreach ($st->fetchAll() as $r) {
        $hide = !empty($r['spoiler']) && !is_admin();
        $out[] = ['id' => (int) $r['id'], 'title' => $r['title'], 'kind' => $r['kind'], 'category' => $r['category'],
            'rating' => (int) $r['rating'] / 2, 'thumb' => $r['thumb'], 'spoiler' => !empty($r['spoiler']),
            'excerpt' => $hide ? '' : mb_substr(trim((string) preg_replace('/\s+/u', ' ', (string) $r['plot'])), 0, 140, 'UTF-8'),
            'views' => (int) $r['views'], 'created_at' => $r['created_at']];
    }
    ok($out);
}

function route_review_post(): void
{
    $board = review_board();
    $id = (int) ($_GET['id'] ?? 0);
    $pdo = db();
    $st = $pdo->prepare('SELECT id, kind, title, category, rating, thumb, spoiler, plot, body, file, views, created_at, updated_at, pw_hash FROM posts WHERE id = ? AND board_id = ?');
    $st->execute([$id, $board['id']]);
    $row = $st->fetch();
    if (!$row) { fail('글을 찾을 수 없어요.', 404); }
    if (post_locked((string) $row['pw_hash'], $id)) { fail('비밀번호가 필요한 글이에요.', 403); }
    if (!is_admin() && empty($_SESSION['seen'][$id])) {           // 조회수는 방문 세션당 한 번
        $_SESSION['seen'][$id] = true;
        $pdo->prepare('UPDATE posts SET views = views + 1 WHERE id = ?')->execute([$id]);
        $row['views'] = (int) $row['views'] + 1;
    }
    $hidden = review_hidden($board, $row['spoiler']);
    $out = ['id' => (int) $row['id'], 'kind' => $row['kind'], 'title' => $row['title'], 'category' => $row['category'],
        'rating' => (int) $row['rating'] / 2, 'thumb' => $row['thumb'], 'spoiler' => !empty($row['spoiler']), 'hidden' => $hidden,
        'views' => (int) $row['views'], 'created_at' => $row['created_at'], 'updated_at' => $row['updated_at']];
    if (!$hidden) {
        $out['plot'] = $row['plot'];
        $out['body'] = $row['body'];
        $out['file'] = $row['file'];
        $out['file_url'] = $row['file'] ? '../uploads/' . $row['file'] : null;
    }
    ok($out);
}

// ---------------------------------------------------------------- 분류 목록(게시판별)
function review_cat_name(string $v): string
{
    $v = trim((string) preg_replace('/\s+/u', ' ', $v));
    if ($v === '' || mb_strlen($v, 'UTF-8') > 40) { fail('분류 이름은 1~40자로 입력해 주세요.'); }
    return $v;
}

function review_cat_ensure(PDO $pdo, int $boardId, string $name): bool
{
    $st = $pdo->prepare('SELECT id FROM review_cats WHERE board_id = ? AND name = ?');
    $st->execute([$boardId, $name]);
    if ($st->fetch()) { return false; }
    $pos = $pdo->prepare('SELECT COALESCE(MAX(position), 0) + 1 FROM review_cats WHERE board_id = ?');
    $pos->execute([$boardId]);
    $pdo->prepare('INSERT INTO review_cats (board_id, name, position) VALUES (?, ?, ?)')->execute([$boardId, $name, (int) $pos->fetchColumn()]);
    return true;
}

function review_cats_list(PDO $pdo, int $boardId): array
{
    $used = $pdo->prepare("SELECT DISTINCT category FROM posts WHERE board_id = ? AND category <> ''");   // 이미 쓴 분류도 목록에 편입
    $used->execute([$boardId]);
    foreach ($used->fetchAll(PDO::FETCH_COLUMN) as $c) { review_cat_ensure($pdo, $boardId, (string) $c); }
    $st = $pdo->prepare('SELECT c.id, c.name, (SELECT COUNT(*) FROM posts p WHERE p.board_id = c.board_id AND p.category = c.name) AS uses
        FROM review_cats c WHERE c.board_id = ? ORDER BY c.position, c.id');
    $st->execute([$boardId]);
    return array_map(function ($r) { return ['id' => (int) $r['id'], 'name' => $r['name'], 'uses' => (int) $r['uses']]; }, $st->fetchAll());
}

function route_review_cats(): void
{
    $board = instance('board');
    admin_read();
    ok(review_cats_list(db(), (int) $board['id']));
}

// 일괄 추가: {names:[...]}  ·  이름 변경: {id, name}  (글에 적힌 분류 이름도 함께 바뀌어요)
function route_review_cat_save(): void
{
    $board = instance('board');
    require_admin();
    $in = json_body();
    $pdo = db();
    $bid = (int) $board['id'];
    if (isset($in['names']) && is_array($in['names'])) {
        $added = 0;
        foreach (array_slice($in['names'], 0, 100) as $n) {
            if (is_string($n) && trim($n) !== '' && review_cat_ensure($pdo, $bid, review_cat_name($n))) { $added++; }
        }
        ok(['added' => $added]);
    }
    $id = (int) ($in['id'] ?? 0);
    $name = review_cat_name((string) ($in['name'] ?? ''));
    $st = $pdo->prepare('SELECT name FROM review_cats WHERE id = ? AND board_id = ?');
    $st->execute([$id, $bid]);
    $old = $st->fetchColumn();
    if ($old === false) { fail('분류를 찾을 수 없어요.', 404); }
    $dup = $pdo->prepare('SELECT id FROM review_cats WHERE board_id = ? AND name = ? AND id <> ?');
    $dup->execute([$bid, $name, $id]);
    if ($dup->fetch()) { fail('이미 있는 분류 이름이에요.', 409); }
    $pdo->beginTransaction();
    $pdo->prepare('UPDATE review_cats SET name = ? WHERE id = ?')->execute([$name, $id]);
    $pdo->prepare('UPDATE posts SET category = ? WHERE board_id = ? AND category = ?')->execute([$name, $bid, $old]);
    $pdo->commit();
    ok(['id' => $id]);
}

function route_review_cat_delete(): void
{
    $board = instance('board');
    require_admin();
    $id = (int) (json_body()['id'] ?? 0);
    $pdo = db();
    $st = $pdo->prepare('SELECT name FROM review_cats WHERE id = ? AND board_id = ?');
    $st->execute([$id, $board['id']]);
    $name = $st->fetchColumn();
    if ($name === false) { fail('분류를 찾을 수 없어요.', 404); }
    $use = $pdo->prepare('SELECT COUNT(*) FROM posts WHERE board_id = ? AND category = ?');
    $use->execute([$board['id'], $name]);
    if ((int) $use->fetchColumn() > 0) { fail('이 분류를 쓰는 글이 있어 삭제할 수 없어요. 글의 분류를 먼저 바꿔 주세요.', 409); }
    $pdo->prepare('DELETE FROM review_cats WHERE id = ?')->execute([$id]);
    ok(['id' => $id]);
}
