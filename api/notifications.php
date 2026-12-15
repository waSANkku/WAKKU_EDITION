<?php
// 관리자 전용 통합 알림: 새 댓글·방명록·회원 게시글·가입 승인·이웃 신청을 한곳에서 조회·읽음 처리. PHP 7.4 / SQLite / MariaDB.
declare(strict_types=1);

const NOTIF_READ_MAX = 200;

function notif_seen_state(): array
{
    try {
        $st = db()->prepare("SELECT value FROM settings WHERE name = 'admin_notif_seen'");
        $st->execute();
        $v = json_decode((string) $st->fetchColumn(), true);
        if (!is_array($v)) { return ['seen_at' => '', 'read_ids' => []]; }
        $seenAt = is_string($v['seen_at'] ?? null) ? $v['seen_at'] : '';
        $ids = array_values(array_filter(array_map('strval', (array) ($v['read_ids'] ?? [])), static function ($id) {
            return (bool) preg_match('/^(comment|guestbook|post):[1-9][0-9]*$/D', $id);
        }));
        return ['seen_at' => $seenAt, 'read_ids' => array_slice($ids, -NOTIF_READ_MAX)];
    } catch (Throwable $e) {
        return ['seen_at' => '', 'read_ids' => []];
    }
}

function notif_excerpt(string $msg, bool $hasImage, int $maxLen = 140): string
{
    $clean = trim((string) preg_replace('/\s+/u', ' ', $msg));
    if ($clean === '' && $hasImage) { return '(사진 첨부)'; }
    if (mb_strlen($clean, 'UTF-8') > $maxLen) {
        return mb_substr($clean, 0, $maxLen, 'UTF-8') . '…';
    }
    return $clean;
}

function route_notifications(): void
{
    admin_read();
    $pdo = db();
    if (function_exists('member_ensure_tables')) { member_ensure_tables($pdo); }
    $adminNick = trim((string) ((function_exists('site_settings') ? (site_settings()['admin_nick'] ?? '') : '') ?: '관리자')) ?: '관리자';
    $seen = notif_seen_state();
    // 처음 사용하는 사이트는 최근 7일 내 항목만 미확인으로 표시해 오래된 글이 한꺼번에 뜨지 않게 해요.
    $cutoff = $seen['seen_at'] !== '' ? $seen['seen_at'] : date('Y-m-d H:i:s', time() - 7 * 86400);
    $readSet = array_flip($seen['read_ids']);
    $items = [];

    // 1. 댓글 (게시글·방명록·TRPG 후기·앨범 사진 · 관리자 본인 댓글 제외)
    $st = $pdo->prepare("SELECT c.id, c.nick, c.msg, c.created_at, c.is_secret, LENGTH(c.image) AS has_image,
            c.post_id, c.guestbook_id, c.trpg_review_id, c.album_photo_id,
            p.title AS post_title, p.id AS target_post_id,
            r.post_id AS rev_post_id,
            g.nick AS gb_nick, g.msg AS gb_msg,
            a.title AS album_title,
            b.slug AS board_slug, b.title AS board_title
        FROM comments c
        LEFT JOIN trpg_reviews r ON r.id = c.trpg_review_id
        LEFT JOIN posts p ON p.id = COALESCE(c.post_id, r.post_id)
        LEFT JOIN guestbook g ON g.id = c.guestbook_id
        LEFT JOIN album_photos a ON a.id = c.album_photo_id
        LEFT JOIN boards b ON b.id = COALESCE(p.board_id, g.board_id, a.board_id)
        WHERE COALESCE(c.member_id, -1) <> 0
          AND NOT (c.member_id IS NULL AND c.nick = ?)
        ORDER BY c.id DESC LIMIT 60");
    $st->execute([$adminNick]);
    foreach ($st->fetchAll() as $r) {
        $id = (int) $r['id'];
        $uid = 'comment:' . $id;
        $slug = rawurlencode((string) ($r['board_slug'] ?? ''));
        $space = (string) ($r['board_title'] ?? '');
        $title = '';
        $url = '#content';
        if (!empty($r['post_id'])) {
            $title = (string) ($r['post_title'] ?: '게시글 #' . (int) $r['post_id']);
            $url = '../board/?board=' . $slug . '#/post/' . (int) $r['post_id'];
        } elseif (!empty($r['trpg_review_id'])) {
            $pid = (int) ($r['rev_post_id'] ?? $r['target_post_id'] ?? 0);
            $title = (($r['post_title'] ?? '') !== '' ? (string) $r['post_title'] . ' · 후기' : 'TRPG 후기');
            $url = $pid > 0 ? '../board/?board=' . $slug . '#/post/' . $pid : '../board/?board=' . $slug;
        } elseif (!empty($r['guestbook_id'])) {
            $gbSnippet = notif_excerpt((string) ($r['gb_msg'] ?? ''), false, 24);
            $gbOwner = (string) ($r['gb_nick'] ?? '방명록');
            $title = $gbSnippet !== '' ? $gbOwner . ' · ' . $gbSnippet : $gbOwner . '님 방명록';
            $url = '../guestbook/?book=' . $slug . '&entry=' . (int) $r['guestbook_id'];
        } elseif (!empty($r['album_photo_id'])) {
            $title = (string) ($r['album_title'] ?: '앨범 사진 #' . (int) $r['album_photo_id']);
            $url = '../album/?album=' . $slug . '&photo=' . (int) $r['album_photo_id'];
        }
        $created = (string) $r['created_at'];
        $items[] = [
            'uid' => $uid,
            'kind' => 'comment',
            'actor' => (string) $r['nick'],
            'title' => $title,
            'excerpt' => notif_excerpt((string) $r['msg'], !empty($r['has_image'])),
            'space' => $space,
            'url' => $url,
            'created_at' => $created,
            'is_secret' => !empty($r['is_secret']),
            'unread' => ($created > $cutoff) && !isset($readSet[$uid]),
            'action_needed' => false,
        ];
    }

    // 2. 방명록 새 글 (공지·관리자 본인 글 제외)
    $st = $pdo->prepare("SELECT g.id, g.nick, g.msg, g.created_at, g.is_secret, LENGTH(g.image) AS has_image,
            b.slug AS board_slug, b.title AS board_title
        FROM guestbook g
        JOIN boards b ON b.id = g.board_id
        WHERE COALESCE(g.is_notice, 0) = 0
          AND COALESCE(g.member_id, -1) <> 0
          AND NOT (g.member_id IS NULL AND COALESCE(g.delete_pw, '') = '' AND g.nick = ?)
        ORDER BY g.id DESC LIMIT 40");
    $st->execute([$adminNick]);
    foreach ($st->fetchAll() as $r) {
        $id = (int) $r['id'];
        $uid = 'guestbook:' . $id;
        $created = (string) $r['created_at'];
        $items[] = [
            'uid' => $uid,
            'kind' => 'guestbook',
            'actor' => (string) $r['nick'],
            'title' => (string) $r['board_title'],
            'excerpt' => notif_excerpt((string) $r['msg'], !empty($r['has_image'])),
            'space' => (string) $r['board_title'],
            'url' => '../guestbook/?book=' . rawurlencode((string) $r['board_slug']) . '&entry=' . $id,
            'created_at' => $created,
            'is_secret' => !empty($r['is_secret']),
            'unread' => ($created > $cutoff) && !isset($readSet[$uid]),
            'action_needed' => false,
        ];
    }

    // 3. 회원이 작성한 게시글
    try {
        $st = $pdo->query("SELECT p.id, p.title, p.author_nick, p.created_at, b.slug AS board_slug, b.title AS board_title
            FROM posts p
            JOIN boards b ON b.id = p.board_id
            WHERE p.member_id IS NOT NULL AND p.member_id > 0
            ORDER BY p.id DESC LIMIT 30");
        foreach ($st->fetchAll() as $r) {
            $id = (int) $r['id'];
            $uid = 'post:' . $id;
            $created = (string) $r['created_at'];
            $items[] = [
                'uid' => $uid,
                'kind' => 'post',
                'actor' => (string) ($r['author_nick'] ?: '회원'),
                'title' => (string) $r['title'],
                'excerpt' => (string) $r['board_title'] . '에 새 글을 작성했어요.',
                'space' => (string) $r['board_title'],
                'url' => '../board/?board=' . rawurlencode((string) $r['board_slug']) . '#/post/' . $id,
                'created_at' => $created,
                'is_secret' => false,
                'unread' => ($created > $cutoff) && !isset($readSet[$uid]),
                'action_needed' => false,
            ];
        }
    } catch (PDOException $e) {
        // 구버전 DB에서 posts.member_id가 없는 경우 무시
    }

    // 4. 가입 승인 대기 회원
    try {
        $st = $pdo->query("SELECT id, username, nick, bio, created_at FROM members WHERE status = 'pending' ORDER BY id DESC LIMIT 30");
        foreach ($st->fetchAll() as $r) {
            $id = (int) $r['id'];
            $items[] = [
                'uid' => 'member:' . $id,
                'kind' => 'member_pending',
                'actor' => (string) $r['nick'] . ' (@' . (string) $r['username'] . ')',
                'title' => '가입 승인 대기',
                'excerpt' => (string) ($r['bio'] ?: '회원 관리 탭에서 승인 여부를 결정해 주세요.'),
                'space' => '회원 관리',
                'url' => '#members',
                'created_at' => (string) $r['created_at'],
                'is_secret' => false,
                'unread' => true,
                'action_needed' => true,
            ];
        }
    } catch (PDOException $e) {
        // members 테이블 없는 경우 무시
    }

    // 5. 받은 이웃 신청
    try {
        $st = $pdo->query("SELECT id, name, site_url, message, created_at FROM neighbors WHERE status = 'pending_in' ORDER BY id DESC LIMIT 30");
        foreach ($st->fetchAll() as $r) {
            $id = (int) $r['id'];
            $items[] = [
                'uid' => 'neighbor:' . $id,
                'kind' => 'neighbor_pending',
                'actor' => (string) $r['name'],
                'title' => '받은 이웃 신청 (' . (string) $r['site_url'] . ')',
                'excerpt' => (string) ($r['message'] ?: '이웃 관리 탭에서 수락·거절할 수 있어요.'),
                'space' => '이웃 · 새글',
                'url' => '#neighbors',
                'created_at' => (string) $r['created_at'],
                'is_secret' => false,
                'unread' => true,
                'action_needed' => true,
            ];
        }
    } catch (PDOException $e) {
        // neighbors 테이블 없는 경우 무시
    }

    usort($items, static function (array $a, array $b): int {
        if ($a['action_needed'] !== $b['action_needed']) {
            return $a['action_needed'] ? -1 : 1;
        }
        $cmp = strcmp((string) $b['created_at'], (string) $a['created_at']);
        if ($cmp !== 0) { return $cmp; }
        return strcmp((string) $b['uid'], (string) $a['uid']);
    });

    $counts = ['all' => 0, 'comment' => 0, 'guestbook' => 0, 'post' => 0, 'pending' => 0];
    $unreadCount = 0;
    foreach ($items as $it) {
        if (!$it['unread']) { continue; }
        $unreadCount++;
        $counts['all']++;
        if ($it['kind'] === 'comment') { $counts['comment']++; }
        elseif ($it['kind'] === 'guestbook') { $counts['guestbook']++; }
        elseif ($it['kind'] === 'post') { $counts['post']++; }
        else { $counts['pending']++; }
    }

    ok([
        'seen_at' => $seen['seen_at'],
        'unread_count' => $unreadCount,
        'counts' => $counts,
        'items' => $items,
    ]);
}

function route_notification_seen(): void
{
    require_admin();
    $in = json_body();
    $pdo = db();
    if (!empty($in['all'])) {
        $next = ['seen_at' => date('Y-m-d H:i:s'), 'read_ids' => []];
        $pdo->prepare("REPLACE INTO settings (name, value) VALUES ('admin_notif_seen', ?)")
            ->execute([json_encode($next, JSON_UNESCAPED_UNICODE)]);
        ok($next);
    }
    $uid = (string) ($in['uid'] ?? '');
    if (!preg_match('/^(comment|guestbook|post):[1-9][0-9]*$/D', $uid)) {
        fail('알림 식별자가 올바르지 않아요.');
    }
    $cur = notif_seen_state();
    $ids = array_values(array_unique(array_merge($cur['read_ids'], [$uid])));
    if (count($ids) > NOTIF_READ_MAX) {
        $ids = array_slice($ids, -NOTIF_READ_MAX);
    }
    $next = ['seen_at' => $cur['seen_at'], 'read_ids' => $ids];
    $pdo->prepare("REPLACE INTO settings (name, value) VALUES ('admin_notif_seen', ?)")
        ->execute([json_encode($next, JSON_UNESCAPED_UNICODE)]);
    ok($next);
}
