<?php
// Home content shares the existing admin session, CSRF and settings storage.
declare(strict_types=1);

function home_setting(string $name): array
{
    $st = db()->prepare('SELECT value FROM settings WHERE name=?');
    $st->execute([$name]);
    return json_decode((string) $st->fetchColumn(), true) ?: [];
}

function route_home(): void
{
    $pdo = db();
    if (function_exists('member_ensure_tables')) { member_ensure_tables($pdo); }
    $readFilter = function_exists('board_read_filter_sql') ? board_read_filter_sql('b') : '';
    $recent = $pdo->query("SELECT p.id AS id, CASE WHEN p.spoiler=1 THEN '■■■■■ (스포일러)' ELSE p.title END AS label, p.created_at AS created_at, b.slug, b.title AS board_title, 'board' AS type, b.skin AS skin
        FROM posts p JOIN boards b ON b.id=p.board_id WHERE b.enabled=1 AND b.show_recent=1 AND b.type='board'" . $readFilter . "
        UNION ALL
        SELECT g.id, CASE
            WHEN g.is_secret=1 AND NOT (b.skin='fuse' AND COALESCE(g.secret_pw, '')<>'' AND TRIM(g.msg)<>'') THEN '비밀글입니다'
            ELSE g.msg
        END AS label,
        g.created_at, b.slug, b.title AS board_title, 'guestbook' AS type, b.skin AS skin
        FROM guestbook g JOIN boards b ON b.id=g.board_id WHERE b.enabled=1 AND b.show_recent=1 AND b.type='guestbook'" . $readFilter . "
        ORDER BY created_at DESC, id DESC LIMIT 10")->fetchAll();
    // Guestbook pagination is newest-first, ten messages per page.
    foreach ($recent as &$row) {
        if (($row['skin'] ?? '') === 'fuse') { $row['label'] = fuse_mask($row['label']); }   // 후세터 [숨김표] → ○○○
        $row['label'] = mb_substr($row['label'], 0, 100);
        unset($row['skin']);
        if ($row['type'] === 'guestbook') {
            $st = db()->prepare('SELECT COUNT(*) FROM guestbook g JOIN boards b ON b.id=g.board_id WHERE b.slug=? AND g.id>?');
            $st->execute([$row['slug'], $row['id']]);
            $row['page'] = (int) floor((int) $st->fetchColumn() / 10) + 1;
        }
    }
    unset($row);
    $banners = db()->query('SELECT id,name,image_url,site_url FROM home_banners ORDER BY id')->fetchAll();
    if (function_exists('neighbor_enrich_banners')) { $banners = neighbor_enrich_banners($banners); }
    ok(['bg'=>site_bg(), 'intro'=>home_setting('home_intro'), 'stickers'=>home_setting('home_stickers'),
        'banner_notice'=>home_setting('home_banner_notice'), 'own_banner'=>home_setting('home_own_banner'), 'banners'=>$banners, 'recent'=>$recent]);
}

function route_intro_save(): void
{
    require_admin();
    $in = json_body();
    $title = trim((string) ($in['title'] ?? ''));
    $body = trim((string) ($in['body'] ?? ''));
    $kind = (string) ($in['kind'] ?? 'html');           // 'rich' = Quill (sanitized like board posts), 'html' = owner HTML shown in a sandboxed iframe
    if (!in_array($kind, ['rich', 'html'], true)) { fail('소개글 유형이 올바르지 않아요.'); }
    if ($kind === 'rich') { $body = sanitize_html($body); }
    if ($title === '' || mb_strlen($title)>80 || mb_strlen($body)>200000) { fail('제목은 80자, 소개글은 200,000자 이내로 작성해 주세요.'); }
    $next = ['title'=>$title,'kind'=>$kind,'body'=>$body];
    $colors = home_setting('home_intro')['colors'] ?? [];
    if ($colors) { $next['colors'] = $colors; }
    db()->prepare("UPDATE settings SET value=? WHERE name='home_intro'")->execute([json_encode($next, JSON_UNESCAPED_UNICODE)]);
    ok();
}

// 사이트 전체 배경(성운 그라데이션) 색감. 모든 페이지가 route_site/route_home로 받아가요.
function site_bg(): array
{
    $st = db()->prepare("SELECT value FROM settings WHERE name='site_bg'");
    $st->execute();
    $v = json_decode((string) $st->fetchColumn(), true);
    $v = is_array($v) ? $v : [];
    $out = ['hue'=>(int) ($v['hue'] ?? 0), 'sat'=>(int) ($v['sat'] ?? 100), 'bri'=>(int) ($v['bri'] ?? 100), 'op'=>(int) ($v['op'] ?? 100),
        'star'=>(int) ($v['star'] ?? 100), 'starn'=>(int) ($v['starn'] ?? 100), 'planet'=>(int) ($v['planet'] ?? 100), 'comet'=>(int) ($v['comet'] ?? 100)];
    foreach (['pt','pt2','ink','bgc','pa','pbg','pnk','pl1','pl2','pl3'] as $k) { $out[$k] = is_string($v[$k] ?? null) && preg_match('/^#[0-9a-f]{6}$/D', $v[$k]) ? $v[$k] : ''; }   // '' = 테마 기본색
    return $out;
}

// 보낸 항목만 바꿔요(메인 HUD는 배경만, 관리자 페이지는 전부 보내요).
function route_bg_save(): void
{
    require_admin();
    $in = json_body();
    $out = site_bg();
    foreach (['hue'=>[-180,180], 'sat'=>[0,200], 'bri'=>[0,200], 'op'=>[0,100], 'star'=>[0,100], 'starn'=>[0,100], 'planet'=>[0,100], 'comet'=>[0,200]] as $k => [$lo, $hi]) {
        if (isset($in[$k])) { $out[$k] = max($lo, min($hi, (int) $in[$k])); }
    }
    foreach (['pt','pt2','ink','bgc','pa','pbg','pnk','pl1','pl2','pl3'] as $k) {
        if (!array_key_exists($k, $in)) { continue; }
        $v = is_string($in[$k]) ? strtolower($in[$k]) : '';
        if ($v !== '' && !preg_match('/^#[0-9a-f]{6}$/D', $v)) { fail('색상은 #RRGGBB 형식이어야 해요.'); }
        $out[$k] = $v;
    }
    db()->prepare("REPLACE INTO settings (name,value) VALUES ('site_bg',?)")->execute([json_encode($out)]);
    ok(['bg'=>$out]);
}

// 색감 프리셋(관리자 전용): 이름 → 값. 최대 20개.
const BG_COLOR_KEYS = ['pt','pt2','ink','bgc','pa','pbg','pnk','pl1','pl2','pl3'];
const BG_RANGES = ['hue'=>[-180,180], 'sat'=>[0,200], 'bri'=>[0,200], 'op'=>[0,100], 'star'=>[0,100], 'starn'=>[0,100], 'planet'=>[0,100], 'comet'=>[0,200]];

function route_bg_presets(): void
{
    require_admin();
    $st = db()->prepare("SELECT value FROM settings WHERE name='bg_presets'");
    $st->execute();
    $v = json_decode((string) $st->fetchColumn(), true);
    ok(['presets'=>$v ?: (object) []]);
}

function route_bg_presets_save(): void
{
    require_admin();
    $in = json_body()['presets'] ?? null;
    if (!is_array($in) || count($in) > 20) { fail('프리셋은 20개까지 저장할 수 있어요.'); }
    $out = [];
    foreach ($in as $name => $p) {
        $name = trim((string) $name);
        if ($name === '' || mb_strlen($name) > 20 || !is_array($p)) { fail('프리셋 이름은 1~20자여야 해요.'); }
        foreach (BG_COLOR_KEYS as $k) {
            $c = strtolower((string) ($p[$k] ?? ($k === 'pbg' ? '#f5f7fc' : '')));
            if (!preg_match('/^#[0-9a-f]{6}$/D', $c)) { fail('색상은 #RRGGBB 형식이어야 해요.'); }
            $out[$name][$k] = $c;
        }
        foreach (BG_RANGES as $k => [$lo, $hi]) { $out[$name][$k] = max($lo, min($hi, (int) ($p[$k] ?? 100))); }
    }
    db()->prepare("REPLACE INTO settings (name,value) VALUES ('bg_presets',?)")->execute([json_encode($out ?: (object) [], JSON_UNESCAPED_UNICODE)]);
    ok(['presets'=>$out ?: (object) []]);
}

// 사이트 테마(FX·요소 스타일·내 테마)는 theme.php에 있어요.

function route_intro_colors_save(): void
{
    require_admin();
    $in = json_body();
    $colors = [];
    foreach (['paper','ink','accent'] as $name) {   // empty/missing = theme default
        $v = $in[$name] ?? '';
        if ($v === '' || $v === null) { continue; }
        if (!is_string($v) || !preg_match('/^#[0-9a-fA-F]{6}$/D', $v)) { fail('색상은 #RRGGBB 형식이어야 해요.'); }
        $colors[$name] = strtolower($v);
    }
    $intro = home_setting('home_intro');
    unset($intro['colors']);
    if ($colors) { $intro['colors'] = $colors; }
    db()->prepare("UPDATE settings SET value=? WHERE name='home_intro'")->execute([json_encode($intro, JSON_UNESCAPED_UNICODE)]);
    ok(['colors'=>$colors]);
}

function home_url($value): string
{
    if (!is_string($value) || strlen($value)>2048 || !filter_var($value, FILTER_VALIDATE_URL) ||
        !preg_match('#^https?://#i', $value) || preg_match('/[\x00-\x20\x7f]/', $value)) { fail('http 또는 https로 시작하는 올바른 링크를 입력해 주세요.'); }
    $parts = parse_url($value);
    if (isset($parts['user']) || isset($parts['pass'])) { fail('로그인 정보가 포함된 링크는 사용할 수 없어요.'); }
    return $value;
}

function route_banner_notice_save(): void
{
    require_admin();
    $in = json_body();
    $kind = (string) ($in['kind'] ?? 'html');
    if (!in_array($kind, ['rich', 'html'], true)) { fail('공지 에디터 유형이 올바르지 않아요.'); }
    $body = (string) ($in['body'] ?? '');
    if (mb_strlen($body)>200000) { fail('배너 공지는 200,000자 이내로 작성해 주세요.'); }
    if ($kind === 'rich') { $body = sanitize_html($body); }
    db()->prepare("REPLACE INTO settings (name,value) VALUES ('home_banner_notice',?)")->execute([json_encode(['kind'=>$kind,'body'=>$body], JSON_UNESCAPED_UNICODE)]);
    ok();
}

function route_own_banner_save(): void
{
    require_admin();
    $in = json_body();
    $banner = [];
    if (empty($in['remove'])) {
        $name = trim((string) ($in['name'] ?? ''));
        if ($name === '' || mb_strlen($name)>80) { fail('배너 이름을 80자 이내로 입력해 주세요.'); }
        $banner = ['name'=>$name, 'image_url'=>home_url($in['image_url'] ?? ''), 'site_url'=>home_url($in['site_url'] ?? '')];
    }
    db()->prepare("REPLACE INTO settings (name,value) VALUES ('home_own_banner',?)")->execute([json_encode($banner, JSON_UNESCAPED_UNICODE)]);
    ok();
}

function route_banner_save(): void
{
    require_admin();
    $in = json_body();
    $id = (int) ($in['id'] ?? 0);
    $name = trim((string) ($in['name'] ?? ''));
    if ($name === '' || mb_strlen($name)>80) { fail('배너 유저 이름을 80자 이내로 입력해 주세요.'); }
    $image = home_url($in['image_url'] ?? ''); $site = home_url($in['site_url'] ?? '');
    $pdo = db();
    if ($id > 0) {
        $chk = $pdo->prepare('SELECT id FROM home_banners WHERE id=?');
        $chk->execute([$id]);
        if (!$chk->fetchColumn()) { fail('배너를 찾을 수 없어요.', 404); }
        $pdo->prepare('UPDATE home_banners SET name=?,image_url=?,site_url=? WHERE id=?')->execute([$name,$image,$site,$id]);
    } else {
        $pdo->prepare('INSERT INTO home_banners (name,image_url,site_url) VALUES (?,?,?)')->execute([$name,$image,$site]);
        $id = (int) $pdo->lastInsertId();
    }
    if (function_exists('neighbor_link_new_banner')) { neighbor_link_new_banner($pdo, $id, $site); }
    ok(['id'=>$id]);
}

// 최근 글에 보일 공간을 한 번에 정해요(게시판·방명록만 해당).
function route_recent_boards_save(): void
{
    require_admin();
    $ids = array_values(array_unique(array_map('intval', (array) (json_body()['ids'] ?? []))));
    $pdo = db();
    $pdo->exec("UPDATE boards SET show_recent=0 WHERE type IN ('board','guestbook')");
    if ($ids) {
        $in = implode(',', array_fill(0, count($ids), '?'));
        $pdo->prepare("UPDATE boards SET show_recent=1 WHERE type IN ('board','guestbook') AND id IN ($in)")->execute($ids);
    }
    ok();
}

function route_banner_delete(): void
{
    require_admin();
    $id = (int) (json_body()['id'] ?? 0);
    $pdo = db();
    $st = $pdo->prepare('DELETE FROM home_banners WHERE id=?');
    $st->execute([$id]);
    if (!$st->rowCount()) { fail('배너를 찾을 수 없어요.', 404); }
    try { $pdo->prepare('UPDATE neighbors SET banner_id=NULL WHERE banner_id=?')->execute([$id]); } catch (Throwable $e) {}
    ok();
}

function route_stickers_save(): void
{
    require_admin();
    $in = json_body();
    if (!isset($in['items']) || !is_array($in['items']) || count($in['items'])>50 || !isset($in['revision']) || !is_int($in['revision'])) { fail('스티커는 최대 50개까지 배치할 수 있어요.'); }
    $items = []; $ids = [];
    foreach ($in['items'] as $item) {
        if (!is_array($item) || !is_string($item['id'] ?? null) || !preg_match('/^[a-zA-Z0-9_-]{1,60}$/D', $item['id']) || isset($ids[$item['id']]) ||
            !is_string($item['file'] ?? null) || !preg_match('/^[a-f0-9]{32}\.(png|jpg|gif|webp)$/D', $item['file']) ||
            !is_file(dirname(__DIR__) . '/uploads/' . $item['file'])) { fail('스티커 이미지 또는 식별자가 올바르지 않아요.'); }
        $ids[$item['id']] = true;
        $clean = ['id'=>$item['id'], 'file'=>$item['file']];
        foreach (['desktop','mobile'] as $layout) {
            $p = $item[$layout] ?? null;
            if (!is_array($p)) { fail('PC·모바일 배치가 필요해요.'); }
            if (isset($p['r']) && ((!is_int($p['r']) && !is_float($p['r'])) || !is_finite((float) $p['r']) || $p['r']<-180 || $p['r']>180)) { fail('회전 각도 범위를 확인해 주세요.'); }
            foreach (['x','y','w'] as $key) {
                $v = $p[$key] ?? null;
                if ((!is_int($v) && !is_float($v)) || !is_finite((float) $v) || $v<0 || $v>100 || ($key==='w' && $v<2)) { fail('스티커 배치 범위를 확인해 주세요.'); }
            }
            if ($p['x'] + $p['w'] > 100.01) { fail('스티커가 화면 너비를 벗어났어요.'); }
            $clean[$layout] = ['x'=>$p['x'],'y'=>$p['y'],'w'=>$p['w']];
            if (!empty($p['r'])) { $clean[$layout]['r'] = $p['r']; }
        }
        if (isset($item['t'])) {
            if ((!is_int($item['t']) && !is_float($item['t'])) || $item['t']<0 || $item['t']>100) { fail('배경 보정 값은 0~100이어야 해요.'); }
            if ($item['t']>0) { $clean['t'] = $item['t']; }
        }
        $items[] = $clean;
    }
    $old = home_setting('home_stickers');
    if ($old['revision'] !== $in['revision']) { fail('다른 화면에서 배치가 변경됐어요. 새로고침 후 다시 편집해 주세요.', 409); }
    $next = ['revision'=>$old['revision']+1, 'items'=>$items];
    $st = db()->prepare("UPDATE settings SET value=? WHERE name='home_stickers' AND value=?");
    $st->execute([json_encode($next, JSON_UNESCAPED_UNICODE), json_encode($old, JSON_UNESCAPED_UNICODE)]);
    if (!$st->rowCount()) { fail('배치가 변경됐어요. 새로고침 후 다시 편집해 주세요.', 409); }
    ok($next);
}

// ---- 페이지: 게시판에 속하지 않는 단독 페이지. 'intro'(자기소개)는 home_intro를 그대로 쓰고, 나머지는 settings.pages에 저장해요.
function pages_extra(): array
{
    $v = home_setting('pages');
    return is_array($v) ? array_values($v) : [];
}

function route_pages(): void
{
    admin_read();
    $intro = home_setting('home_intro');
    ok(['pages'=>array_merge([['slug'=>'intro','title'=>(string) ($intro['title'] ?? 'INTRO'),'kind'=>(string) ($intro['kind'] ?? 'html'),'body'=>(string) ($intro['body'] ?? ''),'builtin'=>true]], pages_extra())]);
}

function route_page_get(): void
{
    $slug = (string) ($_GET['slug'] ?? '');
    if ($slug === '' || $slug === 'intro') { ok(home_setting('home_intro') + ['title'=>'INTRO', 'body'=>'']); }
    foreach (pages_extra() as $p) { if ($p['slug'] === $slug) { ok($p); } }
    fail('페이지를 찾을 수 없어요.', 404);
}

function route_page_save(): void
{
    require_admin();
    $in = json_body();
    $slug = (string) ($in['slug'] ?? ''); $title = trim((string) ($in['title'] ?? '')); $body = trim((string) ($in['body'] ?? '')); $kind = (string) ($in['kind'] ?? 'rich');
    if (!preg_match('/^[a-z][a-z0-9_-]{0,39}$/D', $slug) || $slug === 'intro') { fail('주소 ID는 영문 소문자로 시작하는 1~40자(소문자·숫자·밑줄·하이픈)여야 해요.'); }
    if (!in_array($kind, ['rich', 'html'], true)) { fail('페이지 유형이 올바르지 않아요.'); }
    if ($kind === 'rich') { $body = sanitize_html($body); }
    if ($title === '' || mb_strlen($title) > 80 || mb_strlen($body) > 200000) { fail('제목은 80자, 본문은 200,000자 이내로 작성해 주세요.'); }
    $pages = pages_extra(); $next = ['slug'=>$slug, 'title'=>$title, 'kind'=>$kind, 'body'=>$body]; $found = false;
    foreach ($pages as $i => $p) { if ($p['slug'] === $slug) { $pages[$i] = $next; $found = true; } }
    if (!$found) { if (count($pages) >= 50) { fail('페이지는 50개까지 만들 수 있어요.'); } $pages[] = $next; }
    db()->prepare("REPLACE INTO settings (name,value) VALUES ('pages',?)")->execute([json_encode($pages, JSON_UNESCAPED_UNICODE)]);
    ok();
}

function route_page_delete(): void
{
    require_admin();
    $slug = (string) (json_body()['slug'] ?? '');
    $pages = array_values(array_filter(pages_extra(), fn($p) => $p['slug'] !== $slug));
    db()->prepare("REPLACE INTO settings (name,value) VALUES ('pages',?)")->execute([json_encode($pages, JSON_UNESCAPED_UNICODE)]);
    db()->prepare('DELETE FROM menus WHERE target=?')->execute(['page:' . $slug]);
    ok();
}
