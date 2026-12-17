<?php
// 정적 HTML에 사이트 설정(WakkuBoot)을 미리 넣어 보내요. 실패하면 원본 HTML 그대로 보내요.
$f = (string) ($_GET['f'] ?? '');
if (!preg_match('~^(?:board|guestbook|calendar|album|themes/mono|themes/dashboard|themes/custom)/(?:[\w-]+\.html)?$~', $f)) { http_response_code(404); exit; }
$file = __DIR__ . '/' . $f . (substr($f, -1) === '/' ? 'index.html' : '');
if (!is_file($file)) { http_response_code(404); exit; }
$html = file_get_contents($file);
try {
    if (is_file(__DIR__ . '/api/config.php')) {
        require __DIR__ . '/api/lib.php';
        require __DIR__ . '/api/db.php';
        require_once __DIR__ . '/api/ipban.php';
        ipban_enforce_page();
        require __DIR__ . '/api/manage.php';
        foreach (['home', 'theme', 'music', 'fuse'] as $lib) { require_once __DIR__ . '/api/' . $lib . '.php'; }   // site_payload()가 쓰는 함수들
        $payload = site_payload();
        $siteCfg = site_settings();
        $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https' ? 'https' : 'http';
        $base = $scheme . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost') . rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/') . '/';
        $qs = $_GET; unset($qs['f']);
        $srcForOg = $f . ($qs ? '?' . http_build_query($qs) : '');
        $og = site_og_meta($srcForOg, $siteCfg, $base, $base . $srcForOg);
        $eh = function (string $s): string { return htmlspecialchars($s, ENT_QUOTES, 'UTF-8'); };
        $ogTags = '<meta property="og:type" content="website">'
            . '<meta property="og:site_name" content="' . $eh((string) ($siteCfg['title'] ?? '')) . '">'
            . '<meta property="og:title" content="' . $eh($og['title']) . '">'
            . '<meta property="og:url" content="' . $eh($og['url']) . '">';
        if ($og['desc'] !== '') {
            $ogTags .= '<meta property="og:description" content="' . $eh($og['desc']) . '"><meta name="description" content="' . $eh($og['desc']) . '">';
        }
        if ($og['image'] !== '') {
            $ogTags .= '<meta property="og:image" content="' . $eh($og['image']) . '"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="' . $eh($og['image']) . '">';
        }
        $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP);
        $tag = '<script>window.WakkuBoot=' . $json . ';</script>';
        // Make theme data available in the head, before default styles can paint.
        $previewLook = in_array($_GET['look'] ?? '', ['c', 'm', 'd', 'w', 'n', 'k', 'j', 'o', 's', 'g'], true) ? $_GET['look'] : '';
        $theme = $payload['theme'] ?? null;
        $bgOptions = (array) ($theme['bg']['opts'] ?? []);
        $homeKey = $previewLook ?: (site_settings()['home'] ?? '');
        $initialBg = ($theme['bg']['module'] ?? '') === 'deep'
            ? ($bgOptions['deep']['waterTop'] ?? '#0e6d9c')
            : (($previewLook === '' ? $theme['bg']['color'] ?? null : null) ?? (['m'=>'#f2f1ed', 'd'=>'#f2f1ed', 'w'=>'#dedcd5', 'n'=>'#111111', 'k'=>'#0d0f15', 'j'=>'#1b1d24', 'o'=>'#2a2622', 's'=>'#0b0d10', 'g'=>'#1f232b'][$homeKey] ?? '#05060f'));
        $early = $ogTags . $tag . '<style>html{background:' . htmlspecialchars($initialBg, ENT_QUOTES, 'UTF-8') . '}html.theme-loading body{visibility:hidden}</style>'
            . '<script>document.documentElement.classList.add("theme-loading");window.WakkuReveal=function(){document.documentElement.classList.remove("theme-loading")};setTimeout(window.WakkuReveal,4000)</script>';
        $html = preg_replace_callback('~<head>~i', function ($m) use ($early) { return $m[0] . $early; }, $html, 1);
        // MONO / DASHBOARD면 서버가 처음부터 클래스와 CSS를 넣어서, 페이지를 옮길 때 어두운 화면이 번쩍이지 않게 해요.
        $liveLook = $previewLook === '' && empty($_GET['studio']);
        // DESKTOP·NEWSPAPER·KEY VISUAL·MAG COVER·OBI·HUD·GRID는 MONO에 바깥 틀만 더한 테마예요: [html 클래스, 틀 CSS]
        $frames = ['w'=>['desk', 'frame-desktop.css'], 'n'=>['news', 'frame-news.css'], 'k'=>['f-kv', 'frame-kv.css'], 'j'=>['f-mag', 'frame-mag.css'], 'o'=>['f-obi', 'frame-obi.css'], 's'=>['f-hud', 'frame-hud.css'], 'g'=>['f-grid', 'frame-grid.css']];
        $themeFrame = $theme['frame'] ?? '';
        $lookKey = $previewLook !== '' ? $previewLook : ($liveLook ? ($theme ? $themeFrame : $homeKey) : '');
        $frame = $frames[$lookKey] ?? null;
        if ($frame && $theme && $previewLook === '') { $frame[0] .= ' frame-custom'; }
        $monoPage = $lookKey === 'm' || $frame !== null;
        // 스킨 교체 때 빼는 것들. 테마 배경 효과가 “우주”면 별 캔버스와 bg.js는 남겨서 효과가 보이게 해요.
        // (?v= 버전이 붙은 스크립트 주소도 함께 걸러요. 안 그러면 캔버스만 빠지고 bg.js가 남아 오류가 나요.)
        $space = !$previewLook && in_array($theme['bg']['module'] ?? '', ['c-sky', 'c-orbit'], true);
        $strip = ['~<p class="vert"[^>]*>.*?</p>~s', '~<div id="sticker-stage"[^>]*></div>~', '~<script src="[^"]*poster\.js(?:\?[^"]*)?"></script>~'];
        if (!$space) { array_push($strip, '~<canvas id="sky"[^>]*></canvas>~', '~<script src="[^"]*bg\.js(?:\?[^"]*)?"></script>~'); }
        $dashPage = $previewLook === 'd' || ($liveLook && (((isset($theme['dashboard']) || ($theme['layout'] ?? '') === 'dashboard') && $themeFrame === '') || ($homeKey === 'd' && !$theme)));
        $modularHome = ($theme['homeMode'] ?? '') === 'layers' && strpos($f, 'themes/custom/') === 0;
        if ($monoPage && (strpos($f, 'themes/custom/') !== 0 || $modularHome)) {
            $css = strpos($f, 'themes/') === 0 ? '../../assets/mono.css' : '../assets/mono.css';
            $html = preg_replace('~<html~', $frame ? '<html class="mono ' . $frame[0] . '" data-nav="top"' : '<html class="mono"', $html, 1);
            // 스킨 교체: 별·행성 캔버스, 세로 글씨, 스티커 무대와 그걸 그리는 스크립트는 아예 보내지 않아요(숨김이 아니라 없음).
            $html = preg_replace($strip, '', $html);
            $links = '<link rel="stylesheet" href="' . $css . '">';
            if ($frame) { $links .= '<link rel="stylesheet" href="' . str_replace('mono.css', $frame[1], $css) . '">'; }
            $html = preg_replace('~</head>~', $links . "
</head>", $html, 1);
        } elseif ($dashPage && strpos($f, 'themes/custom/') !== 0 && strpos($f, 'themes/dashboard/') !== 0) {
            $css = strpos($f, 'themes/') === 0 ? '../../assets/dashboard.css' : '../assets/dashboard.css';
            $html = preg_replace('~<html~', '<html class="dashboard"', $html, 1);
            $html = preg_replace($strip, '', $html);
            $html = preg_replace('~</head>~', '<link rel="stylesheet" href="' . $css . '">' . "
</head>", $html, 1);
        }
    }
} catch (Throwable $e) { /* 원본 그대로 */ }
// 로컬 js/css에 수정 시각을 붙여서, 파일을 고치면 브라우저가 옛 캐시(예: 위젯 종류를 모르는 옛 render.js)를 쓰지 않게 해요.
$html = preg_replace_callback('~(<script src|<link rel="stylesheet" href)="((?!https?:|//)[^"?]+\.(?:js|css))(?:\?[^"]*)?"~', function ($m) use ($file) {
    $p = realpath(dirname($file) . '/' . $m[2]);
    if (!$p || strpos($p, __DIR__) !== 0) { return $m[0]; }
    $version = filemtime($p);
    // site.js가 같은 버전으로 동적 로드하는 틀 CSS와 테마·배경 효과도 캐시에 반영해요.
    if ($p === realpath(__DIR__ . '/assets/site.js')) {
        foreach (['theme.js', 'bg-deep.js'] as $dependency) {
            $asset = __DIR__ . '/assets/' . $dependency;
            if (is_file($asset)) { $version = max($version, filemtime($asset)); }
        }
        foreach (glob(__DIR__ . '/assets/frame-*.css') ?: [] as $asset) {
            $version = max($version, filemtime($asset));
        }
    }
    return $m[1] . '="' . $m[2] . '?v=' . $version . '"';
}, $html);
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache');
echo $html;
