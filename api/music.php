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

const MUSIC_SKINS = ['lp', 'cover', 'tape', 'player'];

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
