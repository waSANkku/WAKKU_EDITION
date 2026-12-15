<?php
// 뮤직 플레이어 플레이리스트. settings 테이블에 JSON으로 저장 (PHP 7.4 호환).
// 형식: [{name, default, items:[{id, artist, title, thumb}]}]. thumb가 비면 유튜브 썸네일을 써요.
declare(strict_types=1);

const MUSIC_MAX_LISTS = 30;
const MUSIC_MAX_ITEMS = 200;

function music_list(): array
{
    $st = db()->prepare("SELECT value FROM settings WHERE name='music'");
    $st->execute();
    $v = json_decode((string) $st->fetchColumn(), true);
    if (!is_array($v) || !$v) { return []; }
    // 예전 형식(곡 배열 하나)은 '기본' 플레이리스트 하나로 바꿔 보여줘요.
    if (isset($v[0]['id'])) { return [['name' => '기본', 'items' => $v]]; }
    return $v;
}

function music_text($v, int $max): string
{
    $s = trim(is_string($v) ? $v : '');
    if (preg_match('/[\x00-\x1f\x7f]/', $s)) { fail('글자에 쓸 수 없는 문자가 있어요.'); }
    return mb_substr($s, 0, $max);
}

// 썸네일: 비움(유튜브) / 이 사이트에 올린 이미지 / https 주소. CSS url()에 들어가므로 따옴표·괄호·공백 금지.
function music_thumb($v): string
{
    $s = trim(is_string($v) ? $v : '');
    if ($s === '' || preg_match('~^uploads/[a-f0-9]{32}\.(?:jpg|png|gif|webp)$~D', $s)
        || (strlen($s) <= 500 && preg_match('~^https://[^\s"\'()<>\\\\]+$~D', $s))) { return $s; }
    fail('썸네일은 https 주소나 업로드한 이미지만 쓸 수 있어요.');
    return '';
}

const MUSIC_SKINS = ['lp', 'cover', 'tape', 'player', 'wide', 'cd', 'radio'];

function music_skin(): string
{
    $st = db()->prepare("SELECT value FROM settings WHERE name='music_skin'");
    $st->execute();
    $v = (string) $st->fetchColumn();
    return in_array($v, MUSIC_SKINS, true) ? $v : 'lp';
}

// 플레이어 스킨(LP / 앨범 커버 / 카세트). 관리자가 고르면 모든 방문자에게 같은 스킨이 보여요.
function route_music_skin_save(): void
{
    require_admin();
    $skin = (string) (json_body()['skin'] ?? '');
    if (!in_array($skin, MUSIC_SKINS, true)) { fail('없는 스킨이에요.'); }
    db()->prepare("REPLACE INTO settings (name,value) VALUES ('music_skin',?)")->execute([$skin]);
    ok($skin);
}

const MUSIC_BUTTON_OPTIONS = [
    'shape' => ['square', 'soft', 'round'],
    'buttonSize' => ['small', 'large'],
    'tabShape' => ['soft', 'round', 'half'],
];

function music_skin_colors(): array
{
    $out = [];
    $marks = implode(',', array_fill(0, count(MUSIC_SKINS), '?'));
    $rows = db()->prepare("SELECT name,value FROM settings WHERE name IN ($marks)");
    $rows->execute(array_map(static function ($skin) { return 'music_colors_' . $skin; }, MUSIC_SKINS));
    foreach ($rows as $row) {
        $colors = json_decode((string) $row['value'], true);
        if (!is_array($colors)) { continue; }
        $skin = substr($row['name'], strlen('music_colors_'));
        $out[$skin] = array_filter(
            array_intersect_key($colors, array_flip(['background', 'text', 'accent'])),
            static function ($value) { return is_string($value) && preg_match('/^#[0-9a-f]{6}$/iD', $value); }
        );
        foreach (MUSIC_BUTTON_OPTIONS as $key => $choices) {
            if (in_array($colors[$key] ?? '', $choices, true)) { $out[$skin][$key] = $colors[$key]; }
        }
    }
    return $out;
}

function route_music_colors(): void
{
    ok(['skin' => music_skin(), 'colors' => (object) music_skin_colors()]);
}

function route_music_colors_save(): void
{
    require_admin();
    $in = json_body();
    $skin = $in['skin'] ?? '';
    if (!in_array($skin, MUSIC_SKINS, true)) { fail('없는 스킨이에요.'); }
    $colors = $in['colors'] ?? null;
    if (!is_array($colors)) { fail('색상 설정을 확인해 주세요.'); }
    $out = [];
    foreach (['background', 'text', 'accent'] as $key) {
        $value = $colors[$key] ?? '';
        if ($value === '') { continue; }
        if (!is_string($value) || !preg_match('/^#[0-9a-f]{6}$/iD', $value)) { fail('색상은 #으로 시작하는 6자리 HEX로 입력해 주세요.'); }
        $out[$key] = strtolower($value);
    }
    foreach (MUSIC_BUTTON_OPTIONS as $key => $choices) {
        $value = $colors[$key] ?? '';
        if ($value === '') { continue; }
        if (!in_array($value, $choices, true)) { fail('버튼 설정을 확인해 주세요.'); }
        $out[$key] = $value;
    }
    $pdo = db();
    $write = $pdo->prepare('REPLACE INTO settings (name,value) VALUES (?,?)');
    $pdo->beginTransaction();
    try {
        $write->execute(['music_colors_' . $skin, json_encode((object) $out)]);
        if (($in['apply'] ?? false) === true) { $write->execute(['music_skin', $skin]); }
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) { $pdo->rollBack(); }
        throw $error;
    }
    ok((object) $out);
}

function route_music(): void
{
    ok(music_list());
}

// 전체 플레이리스트를 통째로 저장해요(추가·삭제·순서·이름 변경 모두 이 한 번에). 관리자 전용.
function route_music_save(): void
{
    require_admin();
    $lists = json_body()['playlists'] ?? null;
    if (!is_array($lists) || count($lists) > MUSIC_MAX_LISTS) { fail('플레이리스트 형식이 올바르지 않아요.'); }
    $out = [];
    $hasDefault = false;
    foreach ($lists as $pl) {
        $items = is_array($pl) ? ($pl['items'] ?? null) : null;
        $name = music_text(is_array($pl) ? ($pl['name'] ?? '') : '', 40);
        if ($name === '' || !is_array($items) || count($items) > MUSIC_MAX_ITEMS) { fail('플레이리스트 이름과 곡 목록을 확인해 주세요.'); }
        $songs = [];
        foreach ($items as $it) {
            $id = is_array($it) ? (string) ($it['id'] ?? '') : '';
            if (!preg_match('/^[\w-]{11}$/D', $id)) { fail('유튜브 영상 ID가 올바르지 않아요.'); }
            $songs[] = ['id' => $id, 'artist' => music_text($it['artist'] ?? '', 80), 'title' => music_text($it['title'] ?? '', 120), 'thumb' => music_thumb($it['thumb'] ?? '')];
        }
        $isDefault = !$hasDefault && !empty($pl['default']) && count($songs) > 0;
        if ($isDefault) { $hasDefault = true; }
        $out[] = ['name' => $name, 'default' => $isDefault, 'items' => $songs];
    }
    db()->prepare("REPLACE INTO settings (name,value) VALUES ('music',?)")->execute([json_encode($out, JSON_UNESCAPED_UNICODE)]);
    ok($out);
}
