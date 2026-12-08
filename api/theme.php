<?php
// 테마 스튜디오: 사용자가 만든 테마(레이어 배치·배경·색·글꼴·FX) 저장소와 적용. PHP 7.4 호환.
//  - 기본 제공 테마(C·MONO)는 코드로 된 화면이라 "적용"만 하고, 편집은 템플릿(복제본)에서 시작해요.
//  - 내 테마는 settings 행 'ctheme_<id>'. 적용 중인 테마는 'active_theme'에 적용 시점 사본을 둬서,
//    스튜디오에서 고치고 저장해도 다시 "적용"하기 전까지 사이트는 그대로예요.
//  - 행성·별 같은 C 테마 요소는 bg.module로만 들어가요. 다른 테마는 안 넣으면 그만이에요.
declare(strict_types=1);

const THEME_FX = ['snow', 'sakura', 'leaf', 'rain', 'firefly', 'confetti', 'heart', 'bubble', 'stars', 'meteor', 'aurora', 'prism', 'nebula'];
const THEME_FONTS = ['Pretendard Variable', 'Chakra Petch', 'Noto Serif KR', 'Nanum Myeongjo', 'Nanum Pen Script', 'Gaegu', 'Black Han Sans',
    'Y이드스트릿', 'Do Hyeon', 'Jua', 'Gowun Batang', 'Gugi', 'Orbitron', 'Press Start 2P', 'Caveat', 'Playfair Display'];
const THEME_ANIMS = ['none', 'float', 'drift', 'sway', 'breathe', 'pulse', 'spin', 'blink'];
const THEME_MODULES = ['', 'c-orbit', 'c-sky', 'deep', 'nature'];   // C 테마 요소: 궤도·행성 화면 / 잔잔한 우주
const THEME_BUILTIN = ['c', 'm', 'd', 'w', 'n', 'k', 'j', 'o', 's', 'g'];   // w·n·k·j·o·s·g: MONO 게시판 + 바깥 틀
const THEME_FRAMES = ['w', 'n', 'k', 'j', 'o', 's', 'g'];
const THEME_COLOR_TOKENS = ['token:pt', 'token:pt2', 'token:fa', 'token:ink', 'token:paper', 'token:pbg', 'token:pnk', 'token:line'];
const THEME_MAX = 30;
const THEME_MAX_LAYERS = 150;   // 메인 꾸미기 스티커(최대 50) + 글자·그룹 등을 다 담을 수 있게
const THEME_MAX_FX = 4;
const THEME_IMG_RE = '/^uploads\/[a-f0-9]{32}\.(png|jpg|gif|webp)$/D';

function t_image($x): string
{
    if (!is_string($x) || strlen($x) > 2048) return '';
    if (preg_match(THEME_IMG_RE, $x)) return $x;
    // Used in both img.src and quoted CSS URLs: exclude CSS/string delimiters.
    if (!preg_match('~^https://[^\s<>"\x27\\\\()]+$~iD', $x) || !filter_var($x, FILTER_VALIDATE_URL)) return '';
    $parts = parse_url($x);
    return isset($parts['user']) || isset($parts['pass']) ? '' : $x;
}

function t_num($x, int $lo, int $hi, int $d): int
{
    return is_numeric($x) ? max($lo, min($hi, (int) round((float) $x))) : $d;
}

function t_flt($x, float $lo, float $hi, float $d): float
{
    return is_numeric($x) ? round(max($lo, min($hi, (float) $x)), 2) : $d;
}

function t_hex($x): string
{
    return is_string($x) && preg_match('/^#[0-9a-f]{6}$/Di', $x) ? strtolower($x) : '';
}

function t_paint($x): string
{
    return is_string($x) && preg_match('/^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/Di', $x) ? strtolower($x) : '';
}

function t_color_val($x, bool $allowAlpha = true): string
{
    if (is_string($x) && in_array($x, THEME_COLOR_TOKENS, true)) return $x;
    return $allowAlpha ? t_paint($x) : t_hex($x);
}

function t_pad($x): array
{
    if (!is_array($x)) return [0, 0, 0, 0];
    $out = [];
    for ($i = 0; $i < 4; $i++) $out[] = t_num($x[$i] ?? 0, 0, 200, 0);
    return $out;
}

function t_bsides($x): ?array
{
    if (!is_array($x) || count($x) < 4) return null;
    $out = [];
    for ($i = 0; $i < 4; $i++) {
        if (!is_numeric($x[$i] ?? null)) return null;
        $out[] = t_num($x[$i], 0, 30, 0);
    }
    return $out;
}

function t_col_template($x): string
{
    if (!is_string($x)) return '';
    $x = trim(substr($x, 0, 120));
    if ($x === '') return '';
    if (preg_match('/^repeat\([1-6],\s*minmax\(0,\s*1fr\)\)$/D', $x)) return $x;
    $num = '(?:\d+(?:\.\d+)?|\.\d+)';
    $tok = '(?:minmax\(0,\s*(?:' . $num . 'fr|auto|' . $num . 'px)\)|' . $num . 'fr|auto|' . $num . 'px)';
    return preg_match('/^' . $tok . '(?:\s+' . $tok . '){0,5}$/D', $x) ? $x : '';
}

function t_str($x, int $max): string
{
    return is_string($x) ? mb_substr((string) preg_replace('/[\x00-\x09\x0b-\x1f\x7f]/u', '', $x), 0, $max) : '';
}

function t_font($x): string
{
    return in_array($x, THEME_FONTS, true) ? $x : '';
}

// 링크: http(s) 주소 또는 사이트 안 상대 경로만. 콜론이 없는 상대 경로라 javascript: 같은 건 들어갈 수 없어요.
function t_link($x): string
{
    $x = is_string($x) ? trim($x) : '';
    if ($x === '' || strlen($x) > 500) { return ''; }
    if (preg_match('#^https?://[^\s<>"\'\\\\]+$#iD', $x)) { return $x; }
    if (strpos($x, '..') === false && preg_match('#^[a-z0-9_][a-z0-9_\-./]*(\?[\w=&%.\-]*)?(\#[\w/%.\-]*)?$#iD', $x)) { return $x; }
    return '';
}

function t_coordinate($value, float $fallback): float
{
    $n = is_numeric($value) ? (float) $value : $fallback;
    return is_finite($n) ? round($n, 2) : $fallback;
}

function t_pos($p): ?array
{
    if (!is_array($p)) { return null; }
    $pos = ['x' => t_coordinate($p['x'] ?? null, 10), 'y' => t_coordinate($p['y'] ?? null, 10),
        'w' => max(0.01, t_coordinate($p['w'] ?? null, 20)), 'r' => t_coordinate($p['r'] ?? null, 0)];
    if (isset($p['h'])) $pos['h'] = t_num($p['h'], 1, 10000, 1);
    return $pos;
}

function t_layer($l, bool $isMo = false): ?array
{
    if (!is_array($l) || !in_array($l['type'] ?? '', ['text', 'image', 'widget', 'group'], true)) { return null; }
    $o = ['id' => is_string($l['id'] ?? null) && preg_match('/^[a-z0-9]{1,16}$/D', $l['id']) ? $l['id'] : bin2hex(random_bytes(4)),
        'parent' => is_string($l['parent'] ?? null) && preg_match('/^[a-z0-9]{1,16}$/D', $l['parent']) ? $l['parent'] : '',   // 소속 그룹 id (유효성은 theme_data_clean에서)
        'cardSlot' => t_num($l['cardSlot'] ?? null, 0, 5, 0),
        'locked' => ($l['locked'] ?? false) === true,
        'type' => $l['type'], 'name' => t_str($l['name'] ?? '', 40), 'hidden' => !empty($l['hidden']),
        'bgc' => t_color_val($l['bgc'] ?? '', true), 'bga' => t_num($l['bga'] ?? null, 0, 100, 100),
        'pad' => t_pad($l['pad'] ?? null),
        'bw' => t_num($l['bw'] ?? null, 0, 30, 0), 'bc' => t_color_val($l['bc'] ?? '', true),
        'bstyle' => in_array($l['bstyle'] ?? '', ['solid', 'dashed', 'dotted', 'double'], true) ? ($l['bstyle'] ?? '') : 'solid',
        'bsides' => t_bsides($l['bsides'] ?? null),
        'rad' => t_num($l['rad'] ?? null, 0, 300, 0),
        'shd' => t_num($l['shd'] ?? null, 0, 100, 0), 'shx' => t_num($l['shx'] ?? null, -60, 60, 0), 'shy' => t_num($l['shy'] ?? null, -60, 60, 0),
        'shc' => t_color_val($l['shc'] ?? '', true),
        'blur' => t_num($l['blur'] ?? null, 0, 40, 0),
        'clip' => in_array($l['clip'] ?? '', ['', 'cut-tr', 'cut-tl', 'cut-br', 'cut-bl', 'skew-r', 'skew-l', 'chamfer'], true) ? ($l['clip'] ?? '') : '',
        'clipSize' => t_num($l['clipSize'] ?? null, 4, 80, 18),
        'anchor' => in_array($l['anchor'] ?? '', ['', 'bottom-full', 'top-full', 'top-left', 'top-right', 'bottom-left', 'bottom-right', 'center', 'full', 'flow'], true) ? ($l['anchor'] ?? '') : '',
        'deco' => !empty($l['deco']), 'mHidden' => !empty($l['mHidden']),
        'grow' => t_num($l['grow'] ?? null, 0, 12, 0), 'maxW' => t_num($l['maxW'] ?? null, 0, 2000, 0),
        'mobileIndependent' => !empty($l['mobileIndependent']),
        'd' => t_pos($l['d'] ?? null) ?? t_pos([]), 'm' => t_pos($l['m'] ?? null), 'opacity' => t_num($l['opacity'] ?? null, 0, 100, 100),
        'anim' => in_array($l['anim'] ?? '', THEME_ANIMS, true) ? ($l['anim'] ?? '') : 'none', 'amp' => t_num($l['amp'] ?? null, 0, 100, 30),
        'speed' => t_num($l['speed'] ?? null, 10, 300, 100), 'depth' => t_num($l['depth'] ?? null, -100, 100, 0), 'link' => t_link($l['link'] ?? '')];
    if ($o['type'] === 'group') {   // 그룹: 배경(색·그라데이션·이미지)과 모양(둥글기·테두리·그림자·유리). 자식은 parent로 이어져요.
        $o['groupShape'] = in_array($l['groupShape'] ?? '', ['circle', 'square'], true) ? ($l['groupShape'] ?? '') : '';
        if ($o['m'] !== null && is_numeric($l['m']['ar'] ?? null)) $o['m']['ar'] = t_num($l['m']['ar'], 10, 300, 60);
        $o += ['ar' => t_num($l['ar'] ?? null, 10, 300, 60), 'gc' => t_color_val($l['gc'] ?? '', true), 'gc2' => t_color_val($l['gc2'] ?? '', true), 'gang' => t_num($l['gang'] ?? null, 0, 360, 135),
            'ga' => t_num($l['ga'] ?? null, 0, 100, 100), 'gfit' => ($l['gfit'] ?? '') === 'contain' ? 'contain' : 'cover',
            'gimg' => t_image($l['gimg'] ?? ''),
            'gs' => in_array($l['gs'] ?? '', ['glass', 'polaroid', 'neon', 'note', 'window', 'tape', 'accent', 'surface', 'muted'], true) ? ($l['gs'] ?? '') : '',
            'layout' => in_array($l['layout'] ?? '', ['free', 'row', 'col', 'grid'], true) ? ($l['layout'] ?? '') : 'free',
            'hMode' => in_array($l['hMode'] ?? '', ['ratio', 'auto', 'fixed'], true) ? ($l['hMode'] ?? '') : 'ratio',
            'gClip' => array_key_exists('gClip', $l) && is_bool($l['gClip']) ? $l['gClip'] : null,
            'gap' => t_num($l['gap'] ?? null, -120, 120, 12),
            'gAlign' => in_array($l['gAlign'] ?? '', ['stretch', 'start', 'center', 'end'], true) ? ($l['gAlign'] ?? '') : 'stretch',
            'gJustify' => in_array($l['gJustify'] ?? '', ['start', 'center', 'end', 'between'], true) ? ($l['gJustify'] ?? '') : 'start',
            'gWrap' => !empty($l['gWrap']),
            'cols' => t_num($l['cols'] ?? null, 1, 6, 2),
            'colTemplate' => t_col_template($l['colTemplate'] ?? ''),
            'mStack' => !array_key_exists('mStack', $l) || !empty($l['mStack']),
            'winTitle' => t_str($l['winTitle'] ?? '', 40)];
    } elseif ($o['type'] === 'image') {
        $src = t_image($l['src'] ?? '');
        if ($src === '') { return null; }
        $o += ['src' => $src, 'flip' => !empty($l['flip'])];
    } else {
        $o += ['text' => t_str($l['text'] ?? '', 2000), 'size' => t_num($l['size'] ?? null, 6, 400, 32), 'ms' => t_num($l['ms'] ?? null, 0, 400, 0), 'color' => t_color_val($l['color'] ?? '', true),
            'font' => t_font($l['font'] ?? ''), 'weight' => t_num($l['weight'] ?? null, 100, 900, 400),
            'align' => in_array($l['align'] ?? '', ['left', 'center', 'right'], true) ? ($l['align'] ?? '') : 'left',
            'spacing' => t_num($l['spacing'] ?? null, -20, 60, 0), 'lh' => t_num($l['lh'] ?? null, 80, 300, 140), 'glow' => t_hex($l['glow'] ?? ''),
            'italic' => !empty($l['italic']), 'vertical' => !empty($l['vertical']),
            'strokeW' => t_num($l['strokeW'] ?? null, 0, 10, 0), 'strokeC' => t_color_val($l['strokeC'] ?? '', true),
            'skewX' => t_num($l['skewX'] ?? null, -30, 30, 0),
            'binding' => in_array($l['binding'] ?? '', ['', 'site.title', 'site.initials'], true) ? ($l['binding'] ?? '') : '',
            'openMode' => ($l['openMode'] ?? '') === 'popup' ? 'popup' : 'page'];
        if ($o['type'] === 'widget') {   // 위젯: 최근 글 목록 (줄 수, 게시판 이름·날짜 표시)
            $o += ['kind' => in_array($l['kind'] ?? '', ['recent', 'clock', 'date', 'calendar', 'events', 'dday', 'ticker', 'shape', 'music', 'button', 'banner', 'banner-list', 'menu'], true) ? ($l['kind'] ?? '') : 'recent',
                'due' => is_string($l['due'] ?? null) && preg_match('/^\d{4}-\d{2}-\d{2}$/D', $l['due']) ? $l['due'] : '',
                'mode' => ($l['mode'] ?? '') === 'fade' ? 'fade' : 'marquee',
                'shape' => in_array($l['shape'] ?? '', ['line', 'dashed', 'rect', 'circle', 'diamond', 'corners', 'ruler', 'crosshair', 'barcode', 'stripes', 'gridlines', 'letterbox'], true) ? ($l['shape'] ?? '') : 'line',
                'sh' => t_num($l['sh'] ?? null, 1, 600, 2),
                'fmt' => in_array($l['fmt'] ?? '', ['24', '12', 'full', 'date'], true) ? ($l['fmt'] ?? '') : '24', 'look' => in_array($l['look'] ?? '', ['line', 'box', 'round', 'outline'], true) ? ($l['look'] ?? '') : '', 'sec' => !empty($l['sec']), 'rows' => t_num($l['rows'] ?? null, 1, 10, 3), 'board' => !array_key_exists('board', $l) || !empty($l['board']),
                'date' => !array_key_exists('date', $l) || !empty($l['date']),
                'recentStyle' => in_array($l['recentStyle'] ?? '', ['', 'dotted', 'hud', 'card'], true) ? ($l['recentStyle'] ?? '') : '',
                'dateFmt' => in_array($l['dateFmt'] ?? '', ['', 'dd', 'd', 'md', 'm.dd', 'm.dd-w', 'ko', 'short', 'en', 'badge'], true) ? ($l['dateFmt'] ?? '') : '',
                'dateSub' => !empty($l['dateSub']),
                'menuStyle' => in_array($l['menuStyle'] ?? '', ['', 'vertical', 'horizontal'], true) ? ($l['menuStyle'] ?? '') : ''];
        }
        if (($o['kind'] ?? '') === 'events') $o += t_event_display($l);
        if (($o['kind'] ?? '') === 'banner') {
            $o['banner'] = array_filter(t_page($l['banner'] ?? []), function ($key) { return strpos($key, 'banner') === 0; }, ARRAY_FILTER_USE_KEY);
            $o['bannerList'] = ($l['bannerList'] ?? false) === true;
        }
        if (in_array($o['kind'] ?? '', ['banner', 'banner-list'], true)) {
            $o['bannerCount'] = t_num($l['bannerCount'] ?? null, 1, 6, 4);
            $o['bannerLines'] = t_num($l['bannerLines'] ?? null, 1, 2, 1);
            $o['bannerOwn'] = ($l['bannerOwn'] ?? false) === true;
            $o['bannerLook'] = in_array($l['bannerLook'] ?? '', ['', 'image', 'box'], true) ? ($l['bannerLook'] ?? '') : '';
            $o['bannerGap'] = t_num($l['bannerGap'] ?? null, -1, 60, -1);
            $o['bannerH'] = t_num($l['bannerH'] ?? null, 0, 300, 0);
            $o['bannerRatio'] = in_array($l['bannerRatio'] ?? '', ['', '5/1', '4/1', '3/1', '16/9', '2/1', '1/1', 'auto'], true) ? ($l['bannerRatio'] ?? '') : '';
            $o['bannerFit'] = in_array($l['bannerFit'] ?? '', ['', 'contain', 'cover', 'fill'], true) ? ($l['bannerFit'] ?? '') : '';
            $o['bannerPad'] = t_num($l['bannerPad'] ?? null, -1, 40, -1);
            $o['bannerBw'] = t_num($l['bannerBw'] ?? null, -1, 12, -1);
            $o['bannerBc'] = t_color_val($l['bannerBc'] ?? '', true);
            $o['bannerRad'] = t_num($l['bannerRad'] ?? null, 0, 100, 0);
            $o['bannerBg'] = t_color_val($l['bannerBg'] ?? '', true);
        }
        if (($o['kind'] ?? '') === 'music') {
            $o['musicLayout'] = in_array($l['musicLayout'] ?? '', ['', 'bar', 'dashboard', 'vertical', 'cover-row'], true) ? ($l['musicLayout'] ?? '') : '';
            $o['musicCover'] = in_array($l['musicCover'] ?? '', ['square', 'wide', 'round'], true) ? ($l['musicCover'] ?? '') : 'square';
            $o['musicCoverSize'] = t_num($l['musicCoverSize'] ?? null, 0, 400, 0);
        }
    }
    if (!$isMo && is_array($l['mo'] ?? null) && $l['mo']) {
        $moAllowed = ['bgc', 'bga', 'pad', 'bw', 'bc', 'bstyle', 'bsides', 'rad', 'shd', 'shx', 'shy', 'shc', 'blur', 'clip', 'clipSize', 'anchor', 'grow', 'maxW', 'opacity', 'anim', 'amp', 'speed', 'depth', 'groupShape', 'ar', 'gc', 'gc2', 'gang', 'ga', 'gfit', 'gimg', 'gs', 'layout', 'hMode', 'gClip', 'gap', 'gAlign', 'gJustify', 'gWrap', 'cols', 'colTemplate', 'mStack', 'winTitle', 'flip', 'size', 'color', 'font', 'weight', 'align', 'spacing', 'lh', 'glow', 'italic', 'vertical', 'strokeW', 'strokeC', 'skewX', 'mode', 'shape', 'sh', 'fmt', 'look', 'sec', 'rows', 'board', 'date', 'recentStyle', 'dateFmt', 'dateSub', 'menuStyle', 'eventLimit', 'eventLayout', 'eventStyle', 'eventTime', 'banner', 'bannerCount', 'bannerLines', 'bannerOwn', 'bannerLook', 'bannerGap', 'bannerH', 'bannerRatio', 'bannerFit', 'bannerPad', 'bannerBw', 'bannerBc', 'bannerRad', 'bannerBg', 'musicLayout', 'musicCover', 'musicCoverSize'];
        $rawMo = array_intersect_key($l['mo'], array_flip($moAllowed));
        if ($rawMo) {
            $clean = t_layer(array_merge($o, $rawMo), true);
            if ($clean !== null) {
                $mo = [];
                foreach (array_keys($rawMo) as $k) {
                    if (array_key_exists($k, $clean)) $mo[$k] = $clean[$k];
                }
                if ($mo) $o['mo'] = $mo;
            }
        }
    }
    return $o;
}

// 배경 효과 세부 값: 효과마다 허용하는 항목과 범위 [최소, 최대, 기본]. n=숫자, c=색, e=고르기. 목록에 없는 값은 버려요.
const THEME_BG_OPTS = [
    'c-orbit' => ['n' => ['hue'=>[-180,180,0], 'sat'=>[0,200,100], 'bri'=>[0,200,100], 'op'=>[0,100,100], 'star'=>[0,100,100], 'starn'=>[0,100,100], 'planet'=>[0,100,100], 'comet'=>[0,200,100]], 'c'=>['pl1','pl2','pl3']],
    'c-sky' => ['n' => ['starn' => [0, 200, 100], 'star' => [0, 200, 100], 'comet' => [0, 200, 100], 'op' => [0, 200, 100], 'hue' => [-180, 180, 0]]],
    'deep' => ['n' => ['light' => [0, 100, 60], 'lightBlur' => [0, 100, 30], 'rays' => [0, 12, 7], 'fish' => [0, 100, 60], 'fishSpread' => [30, 180, 100], 'fishSpeed' => [10, 300, 100], 'fishSize' => [50, 200, 100], 'bubbles' => [0, 100, 60], 'snow' => [0, 100, 60]],
        'c' => ['waterTop', 'waterBottom'], 'e' => ['fishPath' => ['across', 'ltr', 'rtl', 'wave', 'circle', 'rise', 'dive']]],
];
function t_bg_opts($o): object
{
    $o = is_array($o) ? $o : [];
    $out = [];
    foreach (THEME_BG_OPTS as $m => $spec) {
        $v = is_array($o[$m] ?? null) ? $o[$m] : [];
        $r = [];
        foreach ($spec['n'] as $k => [$lo, $hi, $def]) { if (array_key_exists($k, $v)) { $r[$k] = t_num($v[$k], $lo, $hi, $def); } }
        foreach ($spec['c'] ?? [] as $k) { $h = t_hex($v[$k] ?? ''); if ($h !== '') { $r[$k] = $h; } }
        foreach ($spec['e'] ?? [] as $k => $list) { if (in_array($v[$k] ?? '', $list, true)) { $r[$k] = $v[$k]; } }
        if ($r) { $out[$m] = $r; }
    }
    return (object) $out;
}

// 게시판·방명록·캘린더·앨범 공통 꾸미기. 0·빈 값 = 건드리지 않음. 추가 CSS는 관리자 입력이지만 외부 주소·script성 구문은 걸러요.
function t_event_display($value): array
{
    return [
        'eventLimit' => t_num($value['eventLimit'] ?? null, 0, 10, 0),
        'eventLayout' => in_array($value['eventLayout'] ?? '', ['list', 'inline'], true) ? ($value['eventLayout'] ?? '') : '',
        'eventStyle' => in_array($value['eventStyle'] ?? '', ['plain', 'highlight'], true) ? ($value['eventStyle'] ?? '') : '',
        'eventTime' => ($value['eventTime'] ?? true) !== false,
    ];
}

function t_page($p, bool $isMobile = false): array
{
    $p = is_array($p) ? $p : [];
    $css = is_string($p['css'] ?? null) ? mb_substr($p['css'], 0, 4000) : '';
    $css = preg_replace(['/[<\x5c]/','/@import[^;]*;?/i', '/expression\s*\(/i', '/javascript\s*:/i', '/url\s*\([^)]*:[^)]*\)/i', '/behavior\s*:/i'], '', $css);
    $out = ['h1Font' => t_font($p['h1Font'] ?? ''), 'h1Size' => t_num($p['h1Size'] ?? null, 0, 200, 0), 'h1Weight' => t_num($p['h1Weight'] ?? null, 0, 900, 0), 'h1Color' => t_hex($p['h1Color'] ?? ''),
        'h1Spacing' => t_num($p['h1Spacing'] ?? null, -20, 60, 0), 'h1Align' => in_array($p['h1Align'] ?? '', ['left', 'center', 'right'], true) ? ($p['h1Align'] ?? '') : '', 'h1Hide' => !empty($p['h1Hide']),
        'crumbColor' => t_hex($p['crumbColor'] ?? ''), 'crumbSize' => t_num($p['crumbSize'] ?? null, 0, 40, 0), 'crumbHide' => !empty($p['crumbHide']),
        'lineColor' => t_hex($p['lineColor'] ?? ''), 'lineWidth' => t_num($p['lineWidth'] ?? null, 0, 8, 0), 'lineHide' => !empty($p['lineHide']),
        'wrapWidth' => t_num($p['wrapWidth'] ?? null, 0, 2000, 0),
        'wrapMarginX' => t_num($p['wrapMarginX'] ?? null, -1, 200, -1), 'wrapMarginXM' => t_num($p['wrapMarginXM'] ?? null, -1, 80, -1),
        'paperRadius' => t_num($p['paperRadius'] ?? null, 0, 60, 0), 'paperShadow' => t_num($p['paperShadow'] ?? null, 0, 100, 0),
        'paperCorners' => !array_key_exists('paperCorners', $p) || !empty($p['paperCorners']), 'btnRadius' => t_num($p['btnRadius'] ?? null, 0, 60, 0),
        // 본문 글자(PC·모바일)와 여백. 0(글자)·-1(여백)은 “기본”이라 테마 CSS를 그대로 써요.
        'bodySize' => t_num($p['bodySize'] ?? null, 0, 40, 0), 'bodySizeM' => t_num($p['bodySizeM'] ?? null, 0, 40, 0), 'bodyLh' => t_num($p['bodyLh'] ?? null, 0, 300, 0),
        'h1SizeM' => t_num($p['h1SizeM'] ?? null, 0, 200, 0),
        'wrapPadX' => t_num($p['wrapPadX'] ?? null, -1, 200, -1), 'wrapPadXM' => t_num($p['wrapPadXM'] ?? null, -1, 80, -1),
        'paperMarginX' => isset($p['paperMarginX']) && is_numeric($p['paperMarginX']) ? t_num($p['paperMarginX'], -120, 200, 0) : null,
        'paperMarginXM' => isset($p['paperMarginXM']) && is_numeric($p['paperMarginXM']) ? t_num($p['paperMarginXM'], -60, 80, 0) : null,
        'paperPadX' => t_num($p['paperPadX'] ?? null, -1, 160, -1), 'paperPadY' => t_num($p['paperPadY'] ?? null, -1, 160, -1),
        'paperPadXM' => t_num($p['paperPadXM'] ?? null, -1, 80, -1), 'paperPadYM' => t_num($p['paperPadYM'] ?? null, -1, 80, -1),
        'bannerStyle' => in_array($p['bannerStyle'] ?? '', ['', 'minimal', 'glass', 'card', 'neon', 'retro'], true) ? ($p['bannerStyle'] ?? '') : '',
        'bannerWidth' => t_num($p['bannerWidth'] ?? null, 0, 1000, 0), 'bannerRadius' => t_num($p['bannerRadius'] ?? null, 0, 60, 0),
        'bannerColumns' => t_num($p['bannerColumns'] ?? null, 0, 6, 0), 'bannerColumnsFixed' => !empty($p['bannerColumnsFixed']), 'bannerGap' => t_num($p['bannerGap'] ?? null, 0, 40, 12),
        'bannerImageHeight' => t_num($p['bannerImageHeight'] ?? null, 0, 300, 0), 'bannerFit' => in_array($p['bannerFit'] ?? '', ['contain', 'cover', 'fill'], true) ? ($p['bannerFit'] ?? '') : 'contain',
        'bannerItemLook' => in_array($p['bannerItemLook'] ?? '', ['', 'image', 'box'], true) ? ($p['bannerItemLook'] ?? '') : '',
        'bannerName' => in_array($p['bannerName'] ?? '', ['', 'hover', 'hide'], true) ? ($p['bannerName'] ?? '') : '',
        'bannerRatio' => in_array($p['bannerRatio'] ?? '', ['', 'auto', '5/1', '4/1', '3/1', '16/9', '2/1', '1/1'], true) ? ($p['bannerRatio'] ?? '') : '',
        'bannerItemPad' => t_num($p['bannerItemPad'] ?? null, -1, 40, -1),
        'bannerItemBw' => t_num($p['bannerItemBw'] ?? null, -1, 12, -1),
        'bannerItemBc' => t_hex($p['bannerItemBc'] ?? ''),
        'bannerItemBg' => t_paint($p['bannerItemBg'] ?? ''),
        'bannerBg' => t_paint($p['bannerBg'] ?? ''), 'bannerInk' => t_hex($p['bannerInk'] ?? ''), 'bannerBorder' => t_hex($p['bannerBorder'] ?? ''),
        'scrollStyle' => in_array($p['scrollStyle'] ?? '', ['', 'grid', 'slim', 'round', 'square', 'neon', 'stripe'], true) ? ($p['scrollStyle'] ?? '') : '',
        'scrollThumb' => t_hex($p['scrollThumb'] ?? ''), 'scrollTrack' => t_hex($p['scrollTrack'] ?? ''), 'scrollWidth' => t_num($p['scrollWidth'] ?? null, 6, 20, 10), 'css' => trim($css)];
    if (!$isMobile && is_array($p['m'] ?? null) && $p['m']) {
        $mAllowed = [
            'h1Font', 'h1Size', 'h1Weight', 'h1Color', 'h1Spacing', 'h1Align', 'h1Hide',
            'crumbColor', 'crumbSize', 'crumbHide',
            'lineColor', 'lineWidth', 'lineHide',
            'wrapWidth', 'wrapMarginX', 'wrapPadX',
            'paperRadius', 'paperShadow', 'paperCorners', 'btnRadius',
            'bodySize', 'bodyLh',
            'paperMarginX', 'paperPadX', 'paperPadY',
            'bannerStyle', 'bannerWidth', 'bannerRadius', 'bannerColumns', 'bannerColumnsFixed',
            'bannerGap', 'bannerImageHeight', 'bannerFit', 'bannerItemLook', 'bannerName',
            'bannerRatio', 'bannerItemPad', 'bannerItemBw', 'bannerItemBc', 'bannerItemBg',
            'bannerBg', 'bannerInk', 'bannerBorder',
            'css',
        ];
        $rawM = array_intersect_key($p['m'], array_flip($mAllowed));
        if ($rawM) {
            $clean = t_page($rawM, true);
            $mOut = [];
            foreach (array_keys($rawM) as $k) {
                if (array_key_exists($k, $clean)) $mOut[$k] = $clean[$k];
            }
            if ($mOut) $out['m'] = $mOut;
        }
    }
    return $out;
}

function t_dashboard_positions(array $settings): array
{
    $positions = [];
    foreach (['d', 'm'] as $view) {
        if (is_array($settings[$view] ?? null)) {
            $positions[$view] = t_pos($settings[$view] + ['x' => 0, 'y' => 0, 'w' => 100, 'r' => 0]);
            if (($settings[$view]['sizedWidth'] ?? false) === true) $positions[$view]['sizedWidth'] = true;
        }
    }
    return $positions;
}

function t_preset_motion(array $settings): array
{
    $motion = [];
    if (in_array($settings['anim'] ?? '', THEME_ANIMS, true)) $motion['anim'] = $settings['anim'];
    if (isset($settings['amp'])) $motion['amp'] = t_num($settings['amp'], 0, 100, 30);
    if (isset($settings['speed'])) $motion['speed'] = t_num($settings['speed'], 10, 300, 100);
    if (isset($settings['depth'])) $motion['depth'] = t_num($settings['depth'], -100, 100, 0);
    return $motion;
}

function t_dashboard($grid): object
{
    $cards = [];
    foreach (['sidebar', 'clock', 'music', 'intro', 'date', 'recent', 'banners'] as $id) {
        if (!is_array($grid[$id] ?? null)) { continue; }
        $card = $grid[$id];
        $cards[$id] = [
            'locked' => ($card['locked'] ?? false) === true,
            'deleted' => ($card['deleted'] ?? false) === true,
            'hidden' => ($card['hidden'] ?? false) === true,
            'tone' => in_array($card['tone'] ?? '', ['white', 'gray', 'black'], true) ? ($card['tone'] ?? '') : '',
            'title' => trim(t_str($card['title'] ?? '', 80)),
            'background' => t_hex($card['background'] ?? ''),
            'ink' => t_hex($card['ink'] ?? ''),
            'accent' => t_hex($card['accent'] ?? ''),
        ] + t_dashboard_positions($card) + t_preset_motion($card);
        if ($id === 'music') {
            $cards[$id]['musicLayout'] = in_array($card['musicLayout'] ?? '', ['vertical', 'cover-row'], true) ? ($card['musicLayout'] ?? '') : '';
            $cards[$id]['musicCover'] = in_array($card['musicCover'] ?? '', ['square', 'wide', 'round'], true) ? ($card['musicCover'] ?? '') : 'square';
            $cards[$id]['musicCoverSize'] = t_num($card['musicCoverSize'] ?? null, 0, 400, 0);
        }
        // DESKTOP·NEWSPAPER 창 자유 배치: x·w는 %, y·h는 px, z는 겹침 순서
        $free = [];
        foreach (['d', 'm'] as $view) {
            $p = $card['free'][$view] ?? null;
            if (!is_array($p)) { continue; }
            $free[$view] = ['x' => t_coordinate($p['x'] ?? null, 0), 'y' => t_coordinate($p['y'] ?? null, 0),
                'w' => max(0.01, t_coordinate($p['w'] ?? null, 40)), 'h' => max(1, t_coordinate($p['h'] ?? null, 220)), 'z' => t_num($p['z'] ?? null, 1, 99, 1), 'r' => t_coordinate($p['r'] ?? null, 0)];
            $refHeight = t_coordinate($p['refH'] ?? null, 0);
            if ($refHeight > 0) $free[$view]['refH'] = $refHeight;
        }
        if ($free) { $cards[$id]['free'] = $free; }
    }
    $side = t_num($grid['side'] ?? null, 0, 360, 0);
    $frameSub = ($grid['subLayout'] ?? '') === 'frame';   // 하위 화면 2안: 메인 틀 유지
    $elements = [];
    foreach (array_slice((array) ($grid['elements'] ?? []), 0, 512, true) as $id => $element) {
        if (!is_string($id) || !preg_match('/^[a-z][a-z0-9-]{0,31}$/D', $id) || !is_array($element)) { continue; }
        $values = [
            'locked' => ($element['locked'] ?? false) === true,
            'deleted' => ($element['deleted'] ?? false) === true,
            'bannerLines' => t_num($element['bannerLines'] ?? null, 0, 2, 0),
            'bannerOwn' => ($element['bannerOwn'] ?? false) === true,
            'hidden' => ($element['hidden'] ?? false) === true,
            'link' => t_link($element['link'] ?? ''),
            'openMode' => ($element['openMode'] ?? '') === 'popup' ? 'popup' : 'page',
            'fmt' => in_array($element['fmt'] ?? '', ['12', '24', 'short', 'ko', 'd', 'dd', 'md'], true) ? ($element['fmt'] ?? '') : '',   // d·dd·md: 틀 테마의 오늘 날짜 숫자
            'sec' => ($element['sec'] ?? false) === true,
            'rows' => t_num($element['rows'] ?? null, 0, $id === 'banners-list' ? 6 : 10, 0),
            'board' => ($element['board'] ?? true) !== false,
            'date' => ($element['date'] ?? true) !== false,
            'size' => t_num($element['size'] ?? null, 0, 400, 0),
            'ms' => t_num($element['ms'] ?? null, 0, 400, 0),
            'color' => t_hex($element['color'] ?? ''),
            'font' => t_font($element['font'] ?? ''),
            'weight' => t_num($element['weight'] ?? null, 0, 900, 0),
            'align' => in_array($element['align'] ?? '', ['left', 'center', 'right'], true) ? ($element['align'] ?? '') : '',
            'spacing' => t_num($element['spacing'] ?? null, -20, 60, 0),
            'bgc' => t_paint($element['bgc'] ?? ''),
            'opacity' => t_num($element['opacity'] ?? null, 0, 100, 100),
        ] + t_dashboard_positions($element) + t_preset_motion($element);
        if ($id === 'date-events' || strpos($id, 'copy-') === 0) $values += t_event_display($element);
        if ($id === 'kv-copy' || strpos($id, 'copy-') === 0) {
            if (isset($element['lineGap'])) $values['lineGap'] = t_num($element['lineGap'], 0, 120, 14);
            if (isset($element['lineWidth'])) $values['lineWidth'] = t_num($element['lineWidth'], 0, 20, 2);
            if (isset($element['lineLength'])) $values['lineLength'] = t_num($element['lineLength'], 0, 1000, 0);
        }
        if (($element['detached'] ?? false) === true) {
            $values['detached'] = true;
            $values['floating'] = t_dashboard_positions(is_array($element['floating'] ?? null) ? $element['floating'] : []);
        }
        if (strpos($id, 'copy-') === 0) {
            $values['tone'] = in_array($element['tone'] ?? '', ['white', 'gray', 'black'], true) ? ($element['tone'] ?? '') : '';
            foreach (['background', 'ink', 'accent'] as $colorKey) $values[$colorKey] = t_hex($element[$colorKey] ?? '');
            $values['musicLayout'] = in_array($element['musicLayout'] ?? '', ['vertical', 'cover-row'], true) ? ($element['musicLayout'] ?? '') : '';
            $values['musicCover'] = in_array($element['musicCover'] ?? '', ['square', 'wide', 'round'], true) ? ($element['musicCover'] ?? '') : '';
            $values['musicCoverSize'] = t_num($element['musicCoverSize'] ?? null, 0, 400, 0);
        }
        if (in_array($element['groupShape'] ?? '', ['circle', 'square'], true)) $values['groupShape'] = $element['groupShape'];
        if (is_bool($element['italic'] ?? null)) $values['italic'] = $element['italic'];
        if (isset($element['text']) && is_string($element['text'])) $values['text'] = t_str($element['text'], 2000);
        $elements[$id] = $values;
    }
    if ($elements) $cards['elements'] = (object) $elements;
    $copies = [];
    foreach (array_slice((array) ($grid['copies'] ?? []), 0, 16, true) as $id => $copy) {
        if (!is_string($id) || !preg_match('/^copy-[a-z0-9]{1,12}$/D', $id) || !is_array($copy)) continue;
        $source = $copy['source'] ?? '';
        if (!is_string($source) || !preg_match('/^dash-(?:el-)?[a-z0-9-]{1,30}$/D', $source) || strpos($source, 'dash-el-copy-') === 0) continue;
        $parts = [];
        foreach (array_slice((array) ($copy['parts'] ?? []), 0, 30, true) as $part => $original) {
            if (is_string($part) && preg_match('/^' . $id . '-[0-9]{1,2}$/D', $part) && is_string($original)
                && preg_match('/^[a-z][a-z0-9-]{0,30}$/D', $original)) $parts[$part] = $original;
        }
        $copies[$id] = ['source' => $source, 'parts' => (object) $parts];
    }
    if ($copies) $cards['copies'] = (object) $copies;
    // 카드 순서(복제본): 아는 카드 이름만, 한 번씩만 남겨요.
    $order = array_values(array_unique(array_filter(is_array($grid['order'] ?? null) ? array_slice($grid['order'], 0, 16) : [], function ($id) {
        return is_string($id) && in_array($id, ['clock', 'music', 'intro', 'date', 'recent', 'banners'], true);
    })));
    if ($order) $cards['order'] = $order;
    if ($frameSub) $cards['subLayout'] = 'frame';
    if ($side >= 120) $cards['side'] = $side;   // 왼쪽 메뉴 너비(px), 비우면 기본값
    return (object) $cards;
}

function theme_data_clean($v): array
{
    $v = is_array($v) ? $v : [];
    $bg = is_array($v['bg'] ?? null) ? $v['bg'] : [];
    $c = is_array($v['colors'] ?? null) ? $v['colors'] : [];
    $fx = [];
    foreach (is_array($v['fx'] ?? null) ? array_values($v['fx']) : [] as $f) {
        if (count($fx) >= THEME_MAX_FX) { break; }
        if (!is_array($f) || !in_array($f['type'] ?? '', THEME_FX, true)) { continue; }
        $fx[] = ['type' => $f['type'], 'count' => t_num($f['count'] ?? null, 0, 300, 100), 'speed' => t_num($f['speed'] ?? null, 10, 300, 100),
            'size' => t_num($f['size'] ?? null, 50, 300, 100), 'color' => t_hex($f['color'] ?? ''), 'angle' => t_num($f['angle'] ?? null, 0, 360, ($f['type'] ?? '') === 'rain' ? 100 : 65), 'thick' => t_num($f['thick'] ?? null, 1, 60, 10),
            'weights' => array_map(fn($w) => t_num($w, 0, 100, 50), array_slice(array_values(is_array($f['weights'] ?? null) ? $f['weights'] : []), 0, 5)),
            'colors' => array_slice(array_values(array_filter(array_map('t_hex', is_array($f['colors'] ?? null) ? array_slice($f['colors'], 0, 8) : []))), 0, 5), 'pages' => ($f['pages'] ?? '') === 'home' ? 'home' : 'all',
            'op' => t_num($f['op'] ?? null, 5, 100, 100), 'back' => !empty($f['back'])];   // 불투명도 %, 카드·게시판 아래(배경)에 그리기
    }
    $layers = [];
    $ids = [];
    foreach (is_array($v['layers'] ?? null) ? array_values($v['layers']) : [] as $l) {
        if (count($layers) >= THEME_MAX_LAYERS) { break; }
        $x = t_layer($l);
        if ($x === null || isset($ids[$x['id']])) { continue; }
        $ids[$x['id']] = true;
        $layers[] = $x;
    }
    foreach ($layers as $i => $x) {
        if (($x['kind'] ?? '') !== 'banner') continue;
        unset($layers[$i]['bannerList'], $layers[$i]['bannerCount'], $layers[$i]['bannerLines'], $layers[$i]['bannerOwn']);
        if (empty($x['bannerList']) || count($layers) >= THEME_MAX_LAYERS) continue;
        $list = $x;
        $list['id'] = substr(hash('sha256', 'banner-list:' . $x['id']), 0, 16);
        while (isset($ids[$list['id']])) $list['id'] = substr(hash('sha256', $list['id']), 0, 16);
        $ids[$list['id']] = true;
        $list['kind'] = 'banner-list';
        $list['name'] = '배너 목록';
        $list['text'] = $list['link'] = '';
        unset($list['bannerList'], $list['banner']);
        foreach (['d', 'm'] as $view) {
            if (!isset($list[$view])) continue;
            $list[$view]['y'] -= 8;
            unset($list[$view]['h']);
        }
        $layers[] = $list;
    }
    // 그룹 안의 그룹도 되지만: 부모는 실제 그룹이어야 하고, 자기 자신·순환·5단계 초과는 풀어요.
    $at = [];
    foreach ($layers as $i => $x) { $at[$x['id']] = $i; }
    foreach ($layers as $i => $x) {
        for ($p = $x['parent'], $depth = 0; $p !== ''; $p = $layers[$at[$p]]['parent']) {
            if (!isset($at[$p]) || $layers[$at[$p]]['type'] !== 'group' || $p === $x['id'] || ++$depth > 4) { $layers[$i]['parent'] = ''; break; }
        }
    }
    $dashboard = $v['dashboard'] ?? null;
    return ['v' => 1,
        'homeMode' => ($v['homeMode'] ?? '') === 'layers' ? 'layers' : '',
        'dashboard' => is_array($dashboard) || is_object($dashboard) ? t_dashboard((array) $dashboard) : null,
        'layout' => ($v['layout'] ?? '') === 'dashboard' ? 'dashboard' : '',
        // 틀 테마(DESKTOP·NEWSPAPER·KEY VISUAL·MAG COVER·OBI·HUD·GRID) 복제본. 카드·요소 설정은 'dashboard'와 같은 모양으로 저장해요.
        'frame' => in_array($v['frame'] ?? '', THEME_FRAMES, true) ? ($v['frame'] ?? '') : '',
        'bannerElement' => !empty($v['bannerElement']),
        'bg' => ['color' => t_hex($bg['color'] ?? '') ?: '#f2f1ed', 'grid' => isset($bg['grid']) ? !empty($bg['grid']) : null, 'gridOp' => t_num($bg['gridOp'] ?? null, 10, 100, 100), 'grad' => t_hex($bg['grad'] ?? ''), 'angle' => t_num($bg['angle'] ?? null, 0, 360, 180),
            'image' => t_image($bg['image'] ?? ''),
            'fit' => in_array($bg['fit'] ?? '', ['cover', 'contain', 'repeat', 'size'], true) ? ($bg['fit'] ?? '') : 'cover', 'dim' => t_num($bg['dim'] ?? null, 0, 90, 0),
            'bw' => t_num($bg['bw'] ?? null, 5, 400, 100), 'bh' => t_num($bg['bh'] ?? null, 0, 400, 0),   // “직접 크기”: 너비·높이 %(높이 0 = 비율 유지)
            'px' => t_num($bg['px'] ?? null, 0, 100, 50), 'py' => t_num($bg['py'] ?? null, 0, 100, 50), 'zoom' => t_num($bg['zoom'] ?? null, 100, 400, 100),
            'ox' => t_num($bg['ox'] ?? null, -100, 100, 0), 'oy' => t_num($bg['oy'] ?? null, -100, 100, 0),
            'mCustom' => !empty($bg['mCustom']),
            'mImage' => t_image($bg['mImage'] ?? ''),
            'mFit' => in_array($bg['mFit'] ?? '', ['', 'cover', 'contain', 'repeat', 'size'], true) ? ($bg['mFit'] ?? '') : '',
            'mBw' => t_num($bg['mBw'] ?? null, 5, 400, 100), 'mBh' => t_num($bg['mBh'] ?? null, 0, 400, 0),
            'mPx' => t_num($bg['mPx'] ?? null, 0, 100, 50), 'mPy' => t_num($bg['mPy'] ?? null, 0, 100, 50), 'mZoom' => t_num($bg['mZoom'] ?? null, 100, 400, 100),
            'mOx' => t_num($bg['mOx'] ?? null, -100, 100, 0), 'mOy' => t_num($bg['mOy'] ?? null, -100, 100, 0),
            'mCanvasH' => t_num($bg['mCanvasH'] ?? null, 0, 500, 0),
            'module' => in_array($bg['module'] ?? '', THEME_MODULES, true) ? ($bg['module'] ?? '') : '', 'opts' => t_bg_opts($bg['opts'] ?? null)],
        'colors' => ['paper' => t_hex($c['paper'] ?? ''), 'win' => t_hex($c['win'] ?? ''), 'winInk' => t_hex($c['winInk'] ?? ''), 'titleInk' => t_hex($c['titleInk'] ?? ''), 'dot1' => t_hex($c['dot1'] ?? ''), 'dot2' => t_hex($c['dot2'] ?? ''), 'dot3' => t_hex($c['dot3'] ?? ''),'ink' => t_hex($c['ink'] ?? ''),'pt' => t_hex($c['pt'] ?? ''), 'pt2' => t_hex($c['pt2'] ?? ''),
            'pa' => t_hex($c['pa'] ?? ''), 'pbg' => t_hex($c['pbg'] ?? ''), 'pnk' => t_hex($c['pnk'] ?? ''),
            'title' => t_hex($c['title'] ?? ''), 'navInk' => t_hex($c['navInk'] ?? ''), 'navAccent' => t_hex($c['navAccent'] ?? ''),
            'navBg' => t_hex($c['navBg'] ?? ''), 'navBgOpacity' => t_num($c['navBgOpacity'] ?? null, 0, 100, 100), 'navLine' => t_hex($c['navLine'] ?? ''),
            'logoHeight' => t_num($c['logoHeight'] ?? null, 0, 240, 0)],
        'font' => t_font($v['font'] ?? ''), 'nav' => !array_key_exists('nav', $v) || !empty($v['nav']), 'fx' => $fx, 'layers' => $layers, 'page' => t_page($v['page'] ?? null)];
}

// ---- 저장소 ----
function theme_row(string $name): ?array
{
    $st = db()->prepare('SELECT value FROM settings WHERE name=?');
    $st->execute([$name]);
    $v = json_decode((string) $st->fetchColumn(), true);
    return is_array($v) ? $v : null;
}

function theme_put(string $name, ?array $v): void
{
    if ($v === null) { db()->prepare('DELETE FROM settings WHERE name=?')->execute([$name]); return; }
    db()->prepare('REPLACE INTO settings (name,value) VALUES (?,?)')->execute([$name, json_encode($v, JSON_UNESCAPED_UNICODE)]);
}

function theme_id($id): string
{
    $id = is_string($id) ? $id : '';
    if (!preg_match('/^[a-f0-9]{8}$/D', $id) || theme_row('ctheme_' . $id) === null) { fail('테마를 찾을 수 없어요.', 404); }
    return $id;
}

// 공개 페이지용: 적용 중인 내 테마(없으면 null = 기본 제공 테마 사용 중)
function active_theme_data(): ?array
{
    $a = theme_row('active_theme');
    return $a && isset($a['data']) ? theme_data_clean($a['data']) : null;
}

function dashboard_grid_data(): ?object
{
    $saved = theme_row('dashboard_grid');
    return $saved === null ? null : t_dashboard($saved['grid'] ?? []);
}

function route_dashboard_grid_save(): void
{
    require_admin();
    $body = json_body();
    if (!is_array($body['grid'] ?? null)) { fail('대시보드 설정을 확인해 주세요.'); }
    $grid = t_dashboard($body['grid']);
    theme_put('dashboard_grid', ['grid' => $grid]);
    ok(['grid' => $grid]);
}

function route_themes(): void
{
    admin_read();
    $list = [];
    foreach (db()->query("SELECT name,value FROM settings WHERE name LIKE 'ctheme%'")->fetchAll() as $r) {
        if (strpos($r['name'], 'ctheme_') !== 0) { continue; }
        $v = json_decode((string) $r['value'], true);
        $bg = is_array($v['data']['bg'] ?? null) ? $v['data']['bg'] : [];
        $list[] = ['id' => substr($r['name'], 7), 'name' => (string) ($v['name'] ?? ''), 'updated' => (string) ($v['updated'] ?? ''),
            'look' => ['color' => t_hex($bg['color'] ?? '') ?: '#f2f1ed', 'grad' => t_hex($bg['grad'] ?? ''), 'module' => (string) ($bg['module'] ?? ''),
                'dashboard' => is_array($v['data']['dashboard'] ?? null) || ($v['data']['layout'] ?? '') === 'dashboard', 'frame' => (string) ($v['data']['frame'] ?? ''),
                'homeMode' => (string) ($v['data']['homeMode'] ?? ''),
                'layers' => is_array($v['data']['layers'] ?? null) ? count($v['data']['layers']) : 0]];
    }
    usort($list, function ($a, $b) { return strcmp($b['updated'], $a['updated']); });
    $a = theme_row('active_theme');
    ok(['themes' => $list, 'active' => $a ? ['id' => (string) ($a['id'] ?? ''), 'name' => (string) ($a['name'] ?? ''), 'at' => (string) ($a['at'] ?? '')] : null,
        'home' => (string) (site_settings()['home'] ?? 'c'), 'space' => space_oddity_available(), 'fonts' => THEME_FONTS,
        'dashboardGrid' => dashboard_grid_data()]);
}

function route_theme_load(): void
{
    admin_read();
    $id = theme_id($_GET['id'] ?? '');
    $row = theme_row('ctheme_' . $id);
    ok(['id' => $id, 'name' => (string) ($row['name'] ?? ''), 'data' => theme_data_clean($row['data'] ?? null)]);
}

function route_theme_store(): void
{
    require_admin();
    $in = json_body();
    $name = trim(t_str($in['name'] ?? '', 40));
    if ($name === '') { fail('테마 이름을 입력해 주세요.'); }
    $data = theme_data_clean($in['data'] ?? null);
    if (strlen((string) json_encode($data, JSON_UNESCAPED_UNICODE)) > 300000) { fail('테마가 너무 커요. 레이어나 글을 줄여 주세요.'); }
    if (($in['id'] ?? '') !== '' && $in['id'] !== null) {
        $id = theme_id($in['id']);
    } else {
        $count = (int) db()->query("SELECT COUNT(*) FROM settings WHERE name LIKE 'ctheme%'")->fetchColumn();
        if ($count >= THEME_MAX) { fail('테마는 ' . THEME_MAX . '개까지 저장할 수 있어요.'); }
        $id = bin2hex(random_bytes(4));
    }
    theme_put('ctheme_' . $id, ['name' => $name, 'updated' => date('Y-m-d H:i:s'), 'data' => $data]);
    ok(['id' => $id, 'data' => $data]);
}

function route_theme_remove(): void
{
    require_admin();
    theme_put('ctheme_' . theme_id(json_body()['id'] ?? ''), null);   // 적용 중인 사본은 남아 있어 사이트는 그대로예요
    ok();
}

function route_theme_apply(): void
{
    require_admin();
    $in = json_body();
    $builtin = (string) ($in['builtin'] ?? '');
    if ($builtin !== '') {
        if (!in_array($builtin, THEME_BUILTIN, true)) { fail('없는 기본 테마예요.'); }
        $site = site_settings();
        $site['home'] = $builtin;
        db()->prepare("UPDATE settings SET value=? WHERE name='site'")->execute([json_encode($site, JSON_UNESCAPED_UNICODE)]);
        theme_put('active_theme', null);
        ok();
    }
    $id = theme_id($in['id'] ?? '');
    $row = theme_row('ctheme_' . $id);
    theme_put('active_theme', ['id' => $id, 'name' => (string) ($row['name'] ?? ''), 'data' => theme_data_clean($row['data'] ?? null), 'at' => date('Y-m-d H:i:s')]);
    ok();
}
