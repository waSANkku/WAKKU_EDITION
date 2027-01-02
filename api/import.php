<?php
// 그누보드5 덤프 가져오기. 브라우저가 SQL 파일을 읽어 글·댓글로 바꾼 뒤 묶음으로 보내요. 서버는 SQL을 실행하지 않고 덤프도 저장하지 않아요.
declare(strict_types=1);

const IMPORT_MARK = 'import:g5';     // 가져온 댓글·방명록의 ip_hash 표식 (원래 IP는 옮기지 않아요)

function route_import_batch(): void
{
    require_admin();
    $in = json_body();
    $st = db()->prepare("SELECT id, type, skin FROM boards WHERE id = ? AND type IN ('board','guestbook')");
    $st->execute([(int) ($in['board_id'] ?? 0)]);
    $board = $st->fetch();
    if (!$board) { fail('가져올 공간을 찾을 수 없어요.', 404); }
    $items = $in['items'] ?? null;
    if (!is_array($items) || count($items) > 2000) { fail('가져올 글 형식이 올바르지 않아요.'); }
    $base = import_base((string) ($in['old_url'] ?? ''));
    // 원본 비밀번호는 옮길 수 없어서, 아무도 모르는 값의 해시를 묶음마다 한 번만 만들어 써요 → 관리자만 열람·삭제.
    $dead = password_hash(bin2hex(random_bytes(16)), PASSWORD_DEFAULT);
    // ids: 보낸 순서대로 새 글 번호(이미 있어 건너뛰면 0). 큰 로그를 이어 붙일 때 써요.
    $r = ['added' => 0, 'skipped' => 0, 'comments' => 0, 'cut' => 0, 'images' => 0, 'dropped' => 0, 'ids' => []];
    $pdo = db();
    $pdo->beginTransaction();
    try {
        foreach ($items as $item) {
            if (!is_array($item)) { $r['ids'][] = 0; continue; }
            $r['ids'][] = $board['type'] === 'board' ? import_post($pdo, $board, $item, $base, $dead, $r) : import_guest($pdo, (int) $board['id'], $item, $dead, $r);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    ok($r);
}

// 일정 가져오기: 기간·할일 행을 반복 없는 종일 일정으로 넣어요. 같은 제목·기간이 이미 있으면 건너뛰어요.
function route_import_calendar(): void
{
    require_admin();
    $in = json_body();
    $st = db()->prepare("SELECT id FROM boards WHERE id = ? AND type = 'calendar'");
    $st->execute([(int) ($in['board_id'] ?? 0)]);
    $boardId = (int) $st->fetchColumn();
    if (!$boardId) { fail('가져올 캘린더를 찾을 수 없어요.', 404); }
    $items = $in['items'] ?? null;
    if (!is_array($items) || count($items) > 2000) { fail('가져올 일정 형식이 올바르지 않아요.'); }
    $pdo = db();
    $find = $pdo->prepare('SELECT 1 FROM calendar_events WHERE board_id = ? AND title = ? AND start_date = ? AND end_date = ?');
    $add = $pdo->prepare("INSERT INTO calendar_events (title,note,start_date,all_day,start_time,end_time,frequency,weekdays,until_date,skip_dates,end_date,color,created_at,updated_at,board_id) VALUES (?,?,?,1,'','',?,?,?,?,?,?,?,?,?)");
    $now = date('Y-m-d H:i:s');
    $r = ['added' => 0, 'skipped' => 0, 'dropped' => 0];
    $pdo->beginTransaction();
    try {
        foreach ($items as $it) {
            $it = is_array($it) ? $it : [];
            $title = mb_substr(trim(import_str($it, 'title')), 0, 120, 'UTF-8');
            $start = import_str($it, 'start_date');
            $end = import_str($it, 'end_date');
            if ($title === '' || !calendar_date($start)) { $r['dropped']++; continue; }
            if (!calendar_date($end)) { $end = $start; }
            if ($end < $start) { [$start, $end] = [$end, $start]; }   // 원본에 시작·종료가 거꾸로 적힌 행
            $find->execute([$boardId, $title, $start, $end]);
            if ($find->fetchColumn()) { $r['skipped']++; continue; }
            $color = preg_match('/^#[0-9a-f]{6}$/iD', import_str($it, 'color')) ? strtoupper(import_str($it, 'color')) : calendar_color(null);
            // 주간 반복은 시작일의 요일로 반복하고 마지막 날짜를 반복 종료일로 둬요.
            $until = import_str($it, 'until_date');
            $weekly = import_str($it, 'frequency') === 'week' && $start === $end && calendar_date($until) && $until >= $start;
            $skip = [];
            foreach ($weekly && is_array($it['skip_dates'] ?? null) ? array_slice($it['skip_dates'], 0, 500) : [] as $d) {
                if (is_string($d) && calendar_date($d) && $d >= $start && $d <= $until) { $skip[] = $d; }
            }
            $add->execute([$title, '', $start, $weekly ? 'week' : 'none', json_encode($weekly ? [(int) calendar_date($start)->format('w')] : []),
                $weekly ? $until : null, json_encode(array_values(array_unique($skip))), $end, $color, $now, $now, $boardId]);
            $r['added']++;
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    ok($r);
}

function import_base(string $url): string
{
    $url = rtrim(trim($url), '/');
    if ($url === '') { return ''; }
    if (!preg_match('#^https://[a-z0-9.-]+(:[0-9]+)?(/[A-Za-z0-9._~%/-]*)?$#iD', $url)) { fail('이전 사이트 주소는 https://로 시작하는 주소만 쓸 수 있어요.'); }
    return $url;
}

function import_str(array $a, string $key): string
{
    $v = $a[$key] ?? '';
    return is_string($v) ? (string) preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $v) : (is_int($v) || is_float($v) ? (string) $v : '');
}

function import_cut(string $v, int $max, array &$r): string
{
    if (mb_strlen($v, 'UTF-8') <= $max) { return $v; }
    $r['cut']++;
    return mb_substr($v, 0, $max, 'UTF-8');
}

function import_date(string $v): string
{
    return preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/D', $v) && strncmp($v, '0000', 4) !== 0 ? $v : date('Y-m-d H:i:s');
}

function import_text(string $body, bool $html): string
{
    if ($html) {
        $body = (string) preg_replace('~<br\s*/?>|</(p|div|li|h[1-6])>~i', "\n", $body);
        $body = html_entity_decode(strip_tags($body), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }
    return trim((string) preg_replace("/\n{3,}/", "\n\n", str_replace("\r", '', $body)));
}

// 본문은 기존 RICH 글과 똑같이 허용목록 정화를 거쳐요. 그누보드 /data/… 이미지는 이전 사이트 주소가 있으면 https 절대 주소로 바꿔요.
function import_body(string $body, bool $html, string $base, array &$r): string
{
    if (!$html) { return nl2br(htmlspecialchars($body, ENT_QUOTES, 'UTF-8'), false); }
    if ($base !== '') {
        $body = (string) preg_replace_callback('~(<img\b[^>]*?\bsrc\s*=\s*)(["\'])(.*?)\2~is', function (array $m) use ($base): string {
            $src = $m[3];
            $p = starts_with($src, 'data/') ? -1 : strpos($src, '/data/');      // http://옛주소/data/…, /data/…, ../data/…, data/…
            if ($p === false || starts_with($src, $base . '/')) { return $m[0]; }
            return $m[1] . $m[2] . $base . '/data/' . substr($src, $p + 6) . $m[2];
        }, $body);
    }
    $before = preg_match_all('/<img\b[^>]*\bsrc\s*=/i', $body);
    $clean = sanitize_html($body);
    $r['images'] += max(0, $before - preg_match_all('/<img\b[^>]*\bsrc\s*=/i', $clean));
    return $clean;
}

// 매칭하지 않고 "본문 아래에 붙이기"로 고른 여분 필드: "이름 값" 문단 (모두 이스케이프).
function import_footer($items): string
{
    if (!is_array($items)) { return ''; }
    $out = '';
    foreach (array_slice($items, 0, 20) as $a) {
        if (!is_array($a)) { continue; }
        $value = mb_substr(import_str($a, 'value'), 0, 5000, 'UTF-8');
        if ($value === '') { continue; }
        $label = mb_substr(import_str($a, 'label'), 0, 40, 'UTF-8');
        $out .= '<p><strong>' . htmlspecialchars($label, ENT_QUOTES, 'UTF-8') . '</strong> ' . nl2br(htmlspecialchars($value, ENT_QUOTES, 'UTF-8'), false) . '</p>';
    }
    return $out === '' ? '' : '<hr>' . $out;
}

// 기본·리뷰 스킨은 RICH(정화), TRPG 스킨과 첨부 로그(as_html)는 HTML 글(샌드박스 iframe으로 표시)로 넣어요.
function import_post(PDO $pdo, array $board, array $it, string $base, string $dead, array &$r): int
{
    $boardId = (int) $board['id'];
    $title = import_cut(trim(import_str($it, 'title')), 200, $r);
    $title = $title === '' ? '(제목 없음)' : $title;
    $created = import_date(import_str($it, 'created'));
    $st = $pdo->prepare('SELECT 1 FROM posts WHERE board_id = ? AND title = ? AND created_at = ?');
    $st->execute([$boardId, $title, $created]);
    if ($st->fetchColumn()) { $r['skipped']++; return 0; }      // 다시 실행해도 같은 글이 두 번 들어가지 않아요
    $body = import_str($it, 'body');
    if (strlen($body) > 2 * 1024 * 1024) { $body = mb_strcut($body, 0, 2 * 1024 * 1024, 'UTF-8'); $r['cut']++; }
    $footer = import_footer($it['append'] ?? null);
    $html = $board['skin'] === 'trpg' || !empty($it['as_html']);
    if ($html) {
        $raw = !empty($it['as_html']) || !empty($it['html']);
        $body = ($raw ? $body : nl2br(htmlspecialchars($body, ENT_QUOTES, 'UTF-8'), false)) . $footer;
    } else {
        $body = import_body($body, !empty($it['html']), $base, $r) . $footer;
    }
    $updated = import_str($it, 'updated');
    $pdo->prepare('INSERT INTO posts (kind, title, body, file, views, created_at, updated_at, board_id, pw_hash) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)')
        ->execute([$html ? 'html' : 'rich', $title, $body, max(0, (int) ($it['hit'] ?? 0)), $created,
            preg_match('/^\d{4}-/', $updated) ? import_date($updated) : $created, $boardId, empty($it['secret']) ? '' : $dead]);
    $id = (int) $pdo->lastInsertId();
    $r['added']++;
    import_meta($pdo, $board, $id, is_array($it['meta'] ?? null) ? $it['meta'] : [], $r);
    import_comments($pdo, 'post_id', $id, $it['comments'] ?? [], $dead, $r);
    return $id;
}

// 스킨 필드(TRPG·리뷰). 형식이 안 맞는 값은 버리고 dropped로 세요. 열 이름은 이 함수 안의 고정 목록에서만 나와요.
function import_meta(PDO $pdo, array $board, int $id, array $m, array &$r): void
{
    $skin = $board['skin'];
    if ($skin !== 'trpg' && $skin !== 'review') { return; }
    $text = $skin === 'trpg' ? ['rule' => 40, 'campaign' => 80, 'writer' => 80, 'gm' => 80, 'synopsis' => 1500] : ['category' => 40, 'plot' => 5000];
    $set = [];
    foreach ($text as $col => $max) {
        $v = trim(import_str($m, $col));
        if ($v !== '') { $set[$col] = import_cut($v, $max, $r); }
    }
    $url = '[^\s<>"\']{1,2040}';
    $thumb = trim(import_str($m, 'thumb'));
    if ($thumb !== '') {
        if (preg_match('#^(\.\./uploads/[a-f0-9]{32}\.(jpg|png|gif|webp)|https?://' . $url . ')$#iD', $thumb)) { $set['thumb'] = $thumb; } else { $r['dropped']++; }
    }
    if (isset($m['spoiler'])) {
        $set['spoiler'] = empty($m['spoiler']) ? 0 : 1;
        if ($skin === 'trpg') { $set['spoiler_thumb'] = $set['spoiler_syn'] = $set['spoiler']; }   // 가져온 스포일러는 제목·썸네일·개요 모두
    }
    if ($skin === 'trpg') {   // 썸네일만·개요만 고른 경우는 위 값을 덮어써요
        foreach (['spoiler_thumb', 'spoiler_syn'] as $col) { if (isset($m[$col])) { $set[$col] = empty($m[$col]) ? 0 : 1; } }
    }
    if ($skin === 'trpg') {
        foreach (['date_start', 'date_end'] as $col) {
            $v = import_str($m, $col);
            if ($v === '') { continue; }
            if (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $v, $d) && checkdate((int) $d[2], (int) $d[3], (int) $d[1])) { $set[$col] = $v; } else { $r['dropped']++; }
        }
        $ep = import_str($m, 'ep_no');
        if ($ep !== '') {
            if (preg_match('/^\d{1,4}$/D', $ep) && (int) $ep > 0) { $set['ep_no'] = (int) $ep; } else { $r['dropped']++; }
        }
        $session = trim(import_str($m, 'session_url'));
        if ($session !== '') {
            if (preg_match('#^https?://' . $url . '$#iD', $session)) { $set['session_url'] = $session; } else { $r['dropped']++; }
        }
        $pcs = [];
        foreach (is_array($m['pcs'] ?? null) ? $m['pcs'] : [] as $pc) {
            $pc = is_string($pc) ? trim(str_replace(["\n", "\r"], ' ', $pc)) : '';
            if ($pc !== '') { $pcs[] = import_cut($pc, 40, $r); }
        }
        if ($pcs) { $set['pcs'] = implode("\n", array_slice(array_values(array_unique($pcs)), 0, 12)); }
        // 글 비밀번호: 편집기에서 넣은 것과 똑같이 저장해요. 쓸 수 없는 길이면 공개되지 않게 관리자만 보는 글로 잠가요.
        $pw = trim(import_str($m, 'password'));
        if ($pw !== '') {
            static $hashes = [];      // 같은 비밀번호를 쓰는 글이 많아도 암호화는 한 번만
            $valid = strlen($pw) <= 72;
            if (!$valid) { $r['dropped']++; }
            $set['pw_hash'] = $valid ? ($hashes[$pw] ?? ($hashes[$pw] = password_hash($pw, PASSWORD_DEFAULT))) : password_hash(bin2hex(random_bytes(16)), PASSWORD_DEFAULT);
            $set['pw_plain'] = $valid ? $pw : '';
        }
        if (isset($set['rule'])) { trpg_rule_ensure($pdo, (int) $board['id'], $set['rule']); }
    } else {
        if (isset($m['rating']) && is_numeric($m['rating'])) { $set['rating'] = max(0, min(10, (int) round((float) $m['rating'] * 2))); }
        if (isset($set['category'])) { review_cat_ensure($pdo, (int) $board['id'], $set['category']); }
    }
    if (!$set) { return; }
    $cols = implode(', ', array_map(function (string $c): string { return "$c = ?"; }, array_keys($set)));
    $pdo->prepare("UPDATE posts SET $cols WHERE id = ?")->execute(array_merge(array_values($set), [$id]));
}

// 방명록은 일반 텍스트 300자. 넘는 부분은 접은 글(extra, 최대 5000자 — 후세터 스킨에서 보여요)로 옮겨요.
function import_guest(PDO $pdo, int $boardId, array $it, string $dead, array &$r): int
{
    $nick = import_cut(trim(import_str($it, 'name')) ?: '익명', 20, $r);
    $created = import_date(import_str($it, 'created'));
    $st = $pdo->prepare('SELECT 1 FROM guestbook WHERE board_id = ? AND nick = ? AND created_at = ?');
    $st->execute([$boardId, $nick, $created]);
    if ($st->fetchColumn()) { $r['skipped']++; return 0; }
    $text = import_text(import_str($it, 'body'), !empty($it['html']));
    $text = $text !== '' ? $text : (trim(import_str($it, 'title')) ?: '(내용 없음)');
    $len = mb_strlen($text, 'UTF-8');
    if ($len > 300) { $r['cut']++; }
    $pdo->prepare('INSERT INTO guestbook (nick, msg, ip_hash, created_at, board_id, is_secret, extra) VALUES (?, ?, ?, ?, ?, ?, ?)')
        ->execute([$nick, mb_substr($text, 0, 300, 'UTF-8'), IMPORT_MARK, $created, $boardId, empty($it['secret']) ? 0 : 1, $len > 300 ? mb_substr($text, 300, 5000, 'UTF-8') : '']);
    $id = (int) $pdo->lastInsertId();
    $r['added']++;
    import_comments($pdo, 'guestbook_id', $id, $it['comments'] ?? [], $dead, $r);
    return $id;
}

function import_comments(PDO $pdo, string $column, int $parent, $comments, string $dead, array &$r): void
{
    if (!is_array($comments)) { return; }
    $st = $pdo->prepare("INSERT INTO comments ($column, nick, msg, password_hash, ip_hash, created_at, is_secret) VALUES (?, ?, ?, ?, ?, ?, ?)");
    foreach ($comments as $c) {
        if (!is_array($c)) { continue; }
        $msg = import_text(import_str($c, 'msg'), false);     // 그누보드 댓글은 일반 텍스트 (화면에서도 textContent로 출력)
        $st->execute([$parent, import_cut(trim(import_str($c, 'name')) ?: '익명', 20, $r), import_cut($msg === '' ? '(내용 없음)' : $msg, 300, $r),
            $dead, IMPORT_MARK, import_date(import_str($c, 'created')), empty($c['secret']) ? 0 : 1]);
        $r['comments']++;
    }
}

// 2MB가 넘는 로그(첨부 .txt)는 나눠서 이어 붙여요. HTML 글에만, 12MB까지.
function route_import_append(): void
{
    require_admin();
    $in = json_body();
    $chunk = $in['chunk'] ?? null;
    if (!is_string($chunk) || $chunk === '') { fail('이어 붙일 내용이 없어요.'); }
    $concat = starts_with((string) cfg('db_dsn'), 'sqlite:') ? 'body || ?' : 'CONCAT(body, ?)';
    $st = db()->prepare("UPDATE posts SET body = $concat WHERE id = ? AND board_id = ? AND kind = 'html' AND LENGTH(body) < 12000000");
    $st->execute([$chunk, (int) ($in['id'] ?? 0), (int) ($in['board_id'] ?? 0)]);
    if ($st->rowCount() !== 1) { fail('이어 붙일 글을 찾을 수 없거나 너무 커요.', 404); }
    ok();
}

// 공간 비우기(초기화): 글·방명록과 그 댓글을 모두 지워요. 실수 방지로 공간 주소(slug)를 그대로 입력해야 해요.
function route_board_clear(): void
{
    require_admin();
    $in = json_body();
    $st = db()->prepare("SELECT id, slug, type FROM boards WHERE id = ? AND type IN ('board','guestbook','calendar')");
    $st->execute([(int) ($in['id'] ?? 0)]);
    $board = $st->fetch();
    if (!$board) { fail('비울 공간을 찾을 수 없어요.', 404); }
    if (($in['confirm'] ?? '') !== $board['slug']) { fail('확인용으로 공간 주소를 정확히 입력해 주세요.'); }
    $pdo = db();
    $id = (int) $board['id'];
    if ($board['type'] === 'calendar') {      // 캘린더는 일정만 지워요
        $events = $pdo->prepare('DELETE FROM calendar_events WHERE board_id = ?');
        $events->execute([$id]);
        ok(['posts' => 0, 'guestbook' => 0, 'events' => $events->rowCount()]);
    }
    $pdo->beginTransaction();
    try {
        $pdo->prepare('DELETE FROM comments WHERE post_id IN (SELECT id FROM posts WHERE board_id = ?)')->execute([$id]);
        $pdo->prepare('DELETE FROM comments WHERE guestbook_id IN (SELECT id FROM guestbook WHERE board_id = ?)')->execute([$id]);
        $st = $pdo->prepare("SELECT file FROM posts WHERE board_id = ? AND file LIKE 'trpg-%'");
        $st->execute([$id]);
        $bodyFiles = $st->fetchAll(PDO::FETCH_COLUMN);
        $threadFiles = function_exists('trpg_thread_post_files') ? trpg_thread_post_files($pdo, 'board_id = ?', [$id]) : [];
        $posts = $pdo->prepare('DELETE FROM posts WHERE board_id = ?');
        $posts->execute([$id]);
        $guest = $pdo->prepare('DELETE FROM guestbook WHERE board_id = ?');
        $guest->execute([$id]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    if (function_exists('trpg_body_drop')) { foreach ($bodyFiles as $f) { trpg_body_drop($f); } }
    if ($threadFiles) { trpg_thread_unlink($threadFiles); }
    ok(['posts' => $posts->rowCount(), 'guestbook' => $guest->rowCount()]);
}
