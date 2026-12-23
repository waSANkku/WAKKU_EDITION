<?php
// Settings and feature instances. PHP 7.4 / SQLite / MariaDB.
declare(strict_types=1);

require_once __DIR__ . '/music.php';
require_once __DIR__ . '/skins.php';

// SPACE ODDITY(별·행성 포스터)는 themes/space-oddity/ 폴더가 있을 때만 쓸 수 있어요. 배포본에서는 이 폴더를 빼면 MONO만 남아요.
function space_oddity_available(): bool
{
    return is_file(dirname(__DIR__) . '/themes/space-oddity/poster.js');
}

// 설치된 버전: 루트의 VERSION 파일 한 줄. 없거나 형식이 이상하면 빈 문자열.
function app_version(): string
{
    $f = dirname(__DIR__) . '/VERSION';
    $v = is_file($f) ? trim((string) file_get_contents($f, false, null, 0, 64)) : '';
    return preg_match('/^[0-9A-Za-z.+-]{1,32}$/D', $v) ? $v : '';
}

// 업데이트 확인: GitHub에 올린 latest.json({"version","url","notes"[]})을 6시간에 한 번 읽어요(실패했으면 1시간 뒤 다시).
// 주소는 저장소를 만든 뒤 한 번만 채우면 돼요. 비어 있으면 확인을 하지 않아요. (실패해도 조용히 넘어감)
const UPDATE_JSON_URL = 'https://raw.githubusercontent.com/waSANkku/WAKKU_EDITION/main/latest.json';
const UPDATE_TTL = 21600;

function update_available(): ?array
{
    $cur = app_version();
    if (UPDATE_JSON_URL === '' || $cur === '') { return null; }
    $cache = dirname(__DIR__) . '/data/update-check.json';
    $j = null;
    $cached = is_file($cache) ? json_decode((string) file_get_contents($cache), true) : null;
    $ttl = is_array($cached) && !empty($cached['version']) ? UPDATE_TTL : 3600;   // 실패(빈 값)는 짧게 캐시해서 곧 다시 확인해요
    if (is_array($cached) && time() - (int) filemtime($cache) < $ttl) {
        $j = $cached;
    } else {
        $j = holiday_http_json(UPDATE_JSON_URL);
        @file_put_contents($cache, json_encode($j ?: new stdClass()));   // 실패도 캐시해서 매 접속마다 재시도하지 않음
    }
    $v = is_array($j) ? (string) ($j['version'] ?? '') : '';
    $url = (string) ($j['url'] ?? '');
    if (!preg_match('/^[0-9A-Za-z.+-]{1,32}$/D', $v) || !version_compare($v, $cur, '>') || !preg_match('~^https://github\.com/~', $url)) { return null; }
    $notes = array_slice(array_map(fn($n) => mb_substr((string) $n, 0, 100, 'UTF-8'), array_filter((array) ($j['notes'] ?? []), 'is_scalar')), 0, 5);
    return ['version' => $v, 'url' => $url, 'notes' => array_values($notes)];
}

function site_settings(): array
{
    $st = db()->query("SELECT value FROM settings WHERE name = 'site'");
    $s = json_decode((string) $st->fetchColumn(), true) ?: ['title'=>'WAKKU HOME', 'home'=>'c'];
    if (($s['home'] ?? 'c') === 'c' && !space_oddity_available()) { $s['home'] = 'm'; }
    return $s;
}

function admin_read(): void
{
    if (!is_admin()) { fail('로그인이 필요해요.', 401); }
}

function instance(string $type): array
{
    $pdo = db();
    if (function_exists('member_ensure_tables')) { member_ensure_tables($pdo); }
    $slug = (string) ($_GET[['board' => 'board', 'calendar' => 'calendar', 'album' => 'album'][$type] ?? 'book'] ?? $type);
    $st = $pdo->prepare('SELECT * FROM boards WHERE slug = ? AND type = ?');
    $st->execute([$slug, $type]);
    $row = $st->fetch();
    if (!$row || (!(int) $row['enabled'] && !is_admin())) { fail('사용할 수 없는 게시판이에요.', 404); }
    if (function_exists('require_board_read')) { require_board_read($row); }
    return $row;
}

function site_payload(): array
{
    $pdo = db();
    if (function_exists('member_ensure_tables')) { member_ensure_tables($pdo); }
    $theme = active_theme_data();   // 내 테마 적용 중이면 home='t' (MONO 등 기본 테마 처리를 끄기 위해)
    // 비활성 공간(가져오기 직후 등)은 메뉴·목록에는 안 나오지만, 관리자가 스킨 그대로 확인할 수 있게 따로 내려줘요.
    $hidden = is_admin() ? $pdo->query('SELECT id, slug, title, label, type, skin, write_policy, read_policy, author_style FROM boards WHERE enabled = 0 ORDER BY id')->fetchAll() : [];
    // 관리자 전용(read_policy='admin') 공간은 비관리자 메뉴에서 숨기고, 회원 전용(member)은 메뉴에 표시하되 클릭 시 로그인 안내를 띄워요.
    $visibleFilter = is_admin() ? '' : " AND COALESCE(read_policy, 'public') <> 'admin'";
    $membership = function_exists('member_settings') ? member_settings() : ['mode' => 'off', 'signup_notice' => ''];
    return ['skins'=>skin_public_catalog(), 'hidden_boards'=>$hidden, 'bg'=>site_bg(), 'theme'=>$theme, 'music'=>music_list(), 'dashboardGrid'=>dashboard_grid_data(), 'site'=>$theme ? ['home'=>'t'] + site_settings() : site_settings(), 'space_oddity'=>space_oddity_available(), 'membership'=>$membership,
        'boards'=>$pdo->query('SELECT id, slug, title, label, type, skin, write_policy, read_policy, author_style FROM boards WHERE enabled = 1' . $visibleFilter . ' ORDER BY id')->fetchAll(),
        'pages'=>array_merge([['slug'=>'intro','title'=>(string) (home_setting('home_intro')['title'] ?? 'INTRO')]], array_map(fn($p) => ['slug'=>$p['slug'],'title'=>$p['title']], pages_extra())),
        'menus'=>$pdo->query('SELECT id, label, target, position, parent_id, icon FROM menus WHERE visible = 1 ORDER BY position, id')->fetchAll()];
}

function route_site(): void
{
    ok(site_payload());
}

function route_manage(): void
{
    admin_read();
    $pdo = db();
    if (function_exists('member_ensure_tables')) { member_ensure_tables($pdo); }
    ok(['skins'=>skin_public_catalog(), 'version'=>app_version(), 'update'=>update_available(), 'bg'=>site_bg(), 'theme'=>active_theme_data(), 'site'=>site_settings(), 'space_oddity'=>space_oddity_available(), 'boards'=>$pdo->query('SELECT * FROM boards ORDER BY id')->fetchAll(),
        'menus'=>$pdo->query('SELECT * FROM menus ORDER BY position, id')->fetchAll()]);
}

function route_settings_save(): void
{
    require_admin();
    $in = json_body();
    $title = trim((string) ($in['title'] ?? ''));
    $home = (string) ($in['home'] ?? 'c');
    if ($home === 'c' && !space_oddity_available()) { $home = 'm'; }
    $nav = (string) ($in['nav'] ?? (site_settings()['nav'] ?? 'top'));   // 메뉴 프리셋: 상단 / 상단+아이콘 / 좌측 / 좌측 아이콘만
    $adminNick = trim((string) ($in['admin_nick'] ?? '')) ?: '관리자';   // 관리자가 방명록에 쓸 때 기본 닉네임
    if (mb_strlen($adminNick, 'UTF-8') > 20 || preg_match('/[\x00-\x1f\x7f<>]/', $adminNick)) { fail('관리자 닉네임은 20자 이하로 입력해 주세요.'); }
    // 파비콘·커서·관리자 아바타·링크 썸네일: 관리자가 올린 이미지 경로(uploads/<hex>.<ext>)만 허용, 빈 값이면 기본값
    $uploadKeys = ['favicon', 'cursor', 'admin_avatar', 'og_image'];
    $icons = [];
    foreach ($uploadKeys as $k) {
        $v = trim((string) ($in[$k] ?? ''));
        if ($v !== '' && !preg_match('~^uploads/[0-9a-f]{32}\.(?:png|jpe?g|gif|webp)$~D', $v)) { fail('올린 이미지 경로를 확인해 주세요.'); }
        $icons[$k] = $v;
    }
    if ($title === '' || mb_strlen($title) > 80 || !in_array($home, ['c','m','d','w','n','k','j','o','s','g'], true) || !in_array($nav, ['top','top-icon','top-center','top-float','side','side-icon','side-right','bottom','bottom-text','float','float-right','editorial','index','dock','dock-text','drawer','command'], true)) { fail('사이트명과 메인 화면을 확인해 주세요.'); }
    $old = site_settings();   // 발췌 설정은 이 폼에 없으니 그대로 이어받아요
    $keep = ['excerpt_on'=>!empty($old['excerpt_on']), 'excerpt_boards'=>array_values((array) ($old['excerpt_boards'] ?? []))];
    db()->prepare("UPDATE settings SET value = ? WHERE name = 'site'")->execute([json_encode(['title'=>$title,'home'=>$home,'nav'=>$nav,'admin_nick'=>$adminNick] + $icons + $keep, JSON_UNESCAPED_UNICODE)]);
    $keptFiles = array_values(array_filter($icons, static function ($p) { return $p !== ''; }));
    foreach ($uploadKeys as $k) {
        $prev = function_exists('valid_upload_image_path') ? valid_upload_image_path((string) ($old[$k] ?? '')) : '';
        if ($prev !== '' && !in_array($prev, $keptFiles, true) && function_exists('delete_upload_file')) {
            delete_upload_file($prev);
        }
    }
    ok();
}

// 발췌(글 드래그 → 이미지 카드) 기능: 켜고 끄기 + 쓸 게시판 선택
function route_excerpt_save(): void
{
    require_admin();
    $in = json_body();
    $slugs = array_column(db()->query("SELECT slug FROM boards WHERE type = 'board'")->fetchAll(), 'slug');
    $boards = array_values(array_intersect($slugs, array_map('strval', (array) ($in['boards'] ?? []))));
    $site = site_settings();
    $site['excerpt_on'] = !empty($in['on']);
    $site['excerpt_boards'] = $boards;
    db()->prepare("UPDATE settings SET value = ? WHERE name = 'site'")->execute([json_encode($site, JSON_UNESCAPED_UNICODE)]);
    ok();
}

function route_board_save(): void
{
    require_admin();
    $in = json_body();
    $id = (int) ($in['id'] ?? 0);
    $slug = (string) ($in['slug'] ?? '');
    $title = trim((string) ($in['title'] ?? ''));
    $type = (string) ($in['type'] ?? 'board');
    $policy = (string) ($in['write_policy'] ?? 'admin');
    $readPolicy = (string) ($in['read_policy'] ?? 'public');
    $skin = (string) ($in['skin'] ?? 'default');
    $authorStyle = (string) ($in['author_style'] ?? 'blog');
    $label = trim((string) ($in['label'] ?? ''));
    if (!preg_match('/^[a-z][a-z0-9_-]{0,39}$/D', $slug) || $title === '' || mb_strlen($title) > 80 || mb_strlen($label) > 24 || preg_match('/[\x00-\x1f\x7f<>]/', $label) ||
        !in_array($type, ['board','guestbook','calendar','album'], true) ||
        !in_array($readPolicy, ['public','member','admin'], true) ||
        !in_array($policy, ['admin','member','public'], true) ||
        ($type === 'guestbook' ? false : ($type === 'board' ? $policy === 'public' : $policy !== 'admin'))) { fail('이름·주소·유형·권한 정책을 확인해 주세요.'); }
    if (!in_array($authorStyle, ['blog', 'classic'], true)) {
        fail('작성자 표시 방식을 확인해 주세요.');
    }
    if ($type === 'board' && $policy === 'member' && !in_array($skin, ['default', 'compact'], true)) {
        fail('회원 글쓰기는 기본 또는 간결하게 스킨 게시판에서만 사용할 수 있어요.');
    }
    $pdo = db();
    if (function_exists('member_ensure_tables')) { member_ensure_tables($pdo); }
    $selected = skin_catalog()[$skin] ?? null;
    if ($selected === null) {
        // 폴더를 잠시 내렸어도 기존 공간 설정을 저장할 때 스킨 ID는 보존해요.
        $st = $pdo->prepare('SELECT skin FROM boards WHERE id = ?');
        $st->execute([$id]);
        if ($st->fetchColumn() !== $skin) { fail('설치된 스킨을 선택해 주세요.'); }
    } elseif ($selected['type'] !== '' && $selected['type'] !== $type) {
        fail('선택한 유형에서 사용할 수 없는 스킨이에요.');
    }
    $st = $pdo->prepare('SELECT id FROM boards WHERE slug = ? AND id <> ?');
    $st->execute([$slug,$id]);
    if ($st->fetch()) { fail('이미 사용 중인 주소예요.', 409); }
    $values = [$slug,$title,$label,$type,$skin,$authorStyle,(int) !empty($in['enabled']),$policy,$readPolicy,(int) ($in['show_recent'] ?? 1) ? 1 : 0];
    if ($id) {
        $st = $pdo->prepare('SELECT type FROM boards WHERE id = ?'); $st->execute([$id]);
        $old = $st->fetchColumn();
        if (!$old) { fail('게시판을 찾을 수 없어요.',404); }
        if ($old !== $type) { fail('생성 후 유형은 바꿀 수 없어요. 새로 만들어 주세요.'); }
        $values[] = $id;
        $pdo->prepare('UPDATE boards SET slug=?,title=?,label=?,type=?,skin=?,author_style=?,enabled=?,write_policy=?,read_policy=?,show_recent=? WHERE id=?')->execute($values);
    } else {
        $pdo->prepare('INSERT INTO boards (slug,title,label,type,skin,author_style,enabled,write_policy,read_policy,show_recent) VALUES (?,?,?,?,?,?,?,?,?,?)')->execute($values);
        $id = (int) $pdo->lastInsertId();
    }
    ok(['id'=>$id]);
}

function route_board_delete(): void
{
    require_admin();
    $id = (int) (json_body()['id'] ?? 0);
    $pdo = db();
    // pair-addon-delete-guard
    if (is_file(dirname(__DIR__).'/skins/pair/endpoint.php')) {
        try { $pairCount=$pdo->prepare('SELECT COUNT(*) FROM pair_records WHERE board_id=?'); $pairCount->execute([$id]); if ((int)$pairCount->fetchColumn()) { fail('페어가 있는 게시판은 먼저 페어를 삭제하거나 비활성화해 주세요.',409); } } catch (PDOException $e) { /* addon not installed */ }
    }
    foreach (['posts','guestbook','calendar_events','album_photos'] as $table) {
        $st = $pdo->prepare("SELECT COUNT(*) FROM $table WHERE board_id = ?"); $st->execute([$id]);
        if ((int) $st->fetchColumn()) { fail('글이 있는 게시판은 먼저 글을 삭제하거나 비활성화해 주세요.',409); }
    }
    $pdo->beginTransaction();
    try {
        $st = $pdo->prepare('DELETE FROM boards WHERE id = ?');
        $st->execute([$id]);
        if (!$st->rowCount()) { $pdo->rollBack(); fail('게시판을 찾을 수 없어요.', 404); }
        $pdo->prepare('DELETE FROM album_categories WHERE board_id = ?')->execute([$id]);
        $pdo->prepare('DELETE FROM review_cats WHERE board_id = ?')->execute([$id]);
        $pdo->prepare('DELETE FROM menus WHERE target=?')->execute(['board:'.$id]);
        $pdo->commit();
    } catch (PDOException $e) {
        $pdo->rollBack();
        if ((string) $e->getCode() === '23000') { fail('기록이 있는 게시판은 기록을 먼저 삭제하거나 게시판을 비활성화해 주세요.', 409); }
        throw $e;
    }
    ok();
}

function route_menu_save(): void
{
    require_admin();
    $in = json_body(); $id = (int) ($in['id'] ?? 0);
    $label = trim((string) ($in['label'] ?? '')); $target = (string) ($in['target'] ?? '');
    if ($label === '' || mb_strlen($label)>40 || !preg_match('/^(home|group|page:[a-z][a-z0-9_-]{0,39}|board:[1-9][0-9]*)$/D',$target)) { fail('메뉴 이름과 연결 대상을 확인해 주세요.'); }
    $parent = (int) ($in['parent_id'] ?? 0);
    if ($target === 'group') { $parent = 0; }                       // 묶음 안에 묶음은 만들 수 없어요(한 단계만)
    if ($parent) {
        $st = db()->prepare("SELECT id FROM menus WHERE id=? AND target='group' AND id<>?"); $st->execute([$parent,$id]);
        if (!$st->fetch()) { fail('상위 메뉴는 묶음(드롭다운) 메뉴만 고를 수 있어요.'); }
    }
    if ($id && $target !== 'group') {
        $st = db()->prepare("SELECT COUNT(*) FROM menus m WHERE m.parent_id=? AND (SELECT target FROM menus WHERE id=?)='group'"); $st->execute([$id,$id]);
        if ((int) $st->fetchColumn()) { fail('하위 메뉴가 있는 묶음은 다른 종류로 바꿀 수 없어요. 하위 메뉴를 먼저 옮기거나 삭제해 주세요.', 409); }
    }
    if (strpos($target, 'page:') !== 0 && $target !== 'home' && $target !== 'group') {
        $st = db()->prepare('SELECT id FROM boards WHERE id = ?'); $st->execute([(int) substr($target,6)]);
        if (!$st->fetch()) { fail('연결할 게시판이 없어요.'); }
    }
    $icon = trim((string) ($in['icon'] ?? ''));
    if (!preg_match('/^(fa-(solid|regular|brands) fa-[a-z0-9-]{1,40})?$/D', $icon)) { fail('아이콘은 "fa-solid fa-house" 형식으로 적어 주세요.'); }
    $v = [$label,$target,max(0,min(999,(int) ($in['position'] ?? 0))),(int) !empty($in['visible']),$parent,$icon];
    if ($id) {
        $st = db()->prepare('SELECT id FROM menus WHERE id=?'); $st->execute([$id]);
        if (!$st->fetch()) { fail('메뉴를 찾을 수 없어요.',404); }
        $v[]=$id; db()->prepare('UPDATE menus SET label=?,target=?,position=?,visible=?,parent_id=?,icon=? WHERE id=?')->execute($v);
    } else { db()->prepare('INSERT INTO menus (label,target,position,visible,parent_id,icon) VALUES (?,?,?,?,?,?)')->execute($v); }
    ok();
}

function route_menu_delete(): void
{
    require_admin();
    $id = (int) (json_body()['id'] ?? 0);
    db()->prepare('UPDATE menus SET parent_id=0 WHERE parent_id=?')->execute([$id]);      // 묶음을 지우면 하위 메뉴는 최상위로 올라와요
    db()->prepare('DELETE FROM menus WHERE id=?')->execute([$id]); ok();
}

function route_guestbook_edit(): void
{
    require_admin(); $book = instance('guestbook'); $in = json_body();
    foreach (['nick', 'msg'] as $k) {
        if (isset($in[$k]) && !is_string($in[$k])) { fail('입력 형식이 올바르지 않아요.'); }
    }
    $id = filter_var($in['id'] ?? null, FILTER_VALIDATE_INT);
    if (!$id || $id < 1) { fail('방명록을 찾을 수 없어요.', 404); }
    $nick = trim((string) ($in['nick'] ?? '')); $msg = trim((string) ($in['msg'] ?? ''));
    $pdo = db();
    $st = $pdo->prepare('SELECT id, extra, image, LENGTH(image) AS has_image, LENGTH(og_thumb) AS has_thumb, ext_image, is_secret, is_spoiler FROM guestbook WHERE id=? AND board_id=?');
    $st->execute([$id, $book['id']]);
    $row = $st->fetch();
    if (!$row) { fail('방명록을 찾을 수 없어요.', 404); }
    $fuse = ($book['skin'] ?? '') === 'fuse';
    $nextExtra = ($fuse && array_key_exists('extra', $in)) ? fuse_extra($in) : (string) $row['extra'];
    $attached = !empty($row['has_image']) || (string) $row['ext_image'] !== '' || $nextExtra !== '';
    if ($nick === '' || mb_strlen($nick, 'UTF-8') > 20 || ($msg === '' && !$attached) || mb_strlen($msg, 'UTF-8') > 300) {
        fail('닉네임과 메시지 길이를 확인해 주세요.');
    }
    $nextSecret = array_key_exists('is_secret', $in) ? activity_secret($in) : (int) $row['is_secret'];
    $pdo->prepare("UPDATE guestbook SET nick=?, msg=?, extra=?, is_secret=?, secret_pw=CASE WHEN ?=0 THEN '' ELSE secret_pw END WHERE id=? AND board_id=?")
        ->execute([$nick, $msg, $nextExtra, $nextSecret, $nextSecret, $id, $book['id']]);
    if ($fuse) {
        $hasImg = !empty($row['has_image']) || (string) $row['ext_image'] !== '';
        if ($nextSecret && $hasImg && empty($row['has_thumb'])) {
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
        } elseif (!$nextSecret && empty($row['is_spoiler'])) {
            $pdo->prepare('UPDATE guestbook SET og_thumb = NULL WHERE id = ? AND board_id = ?')->execute([$id, $book['id']]);
        }
    }
    ok();
}

// 데이터 초기화: 모든 글·설정·업로드를 지우고 설치 직후 상태(테마 MONO)로 되돌려요. 사이트 이름·관리자 계정·로그인 시도 기록은 유지해요.
function route_reset_all(): void
{
    require_admin();
    if ((json_body()['confirm'] ?? '') !== 'RESET') { fail('확인 문구가 맞지 않아요.'); }
    $pdo = db();
    $sqlite = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
    $title = site_settings()['title'] ?? 'WAKKU HOME';
    $tables = $sqlite ? $pdo->query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")->fetchAll(PDO::FETCH_COLUMN)
                      : $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
    $tables = array_diff($tables, ['login_fail']);
    $resetOrder = ['comments' => -1, 'neighbor_posts' => -1, 'member_remember' => -1, 'boards' => 1];
    usort($tables, static function ($a, $b) use ($resetOrder) { return ($resetOrder[$a] ?? 0) <=> ($resetOrder[$b] ?? 0); });
    foreach ($tables as $t) {
        $pdo->exec('DELETE FROM `' . str_replace('`', '', $t) . '`');
        if (!$sqlite) { $pdo->exec('ALTER TABLE `' . str_replace('`', '', $t) . '` AUTO_INCREMENT = 1'); }
    }
    if ($sqlite) { try { $pdo->exec('DELETE FROM sqlite_sequence'); } catch (PDOException $e) {} }
    migrate($pdo, $sqlite);   // schema_version이 비었으니 신규 설치와 같은 기본 게시판·메뉴·설정을 다시 채워요
    $pdo->prepare("UPDATE settings SET value=? WHERE name='site'")->execute([json_encode(['title'=>$title,'home'=>'m'], JSON_UNESCAPED_UNICODE)]);
    foreach (glob(upload_dir() . '/*') ?: [] as $f) { if (is_file($f)) { @unlink($f); } }   // .htaccess 같은 점 파일은 glob에 안 잡혀 남아요
    if (function_exists('trpg_body_drop_all')) { trpg_body_drop_all(); }
    ok();
}
