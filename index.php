<?php
if (!is_file(__DIR__ . '/api/config.php')) { header('Location: install/'); exit; }
require __DIR__ . '/api/lib.php';
require __DIR__ . '/api/db.php';
require_once __DIR__ . '/api/ipban.php';
ipban_enforce_page();
require __DIR__ . '/api/manage.php';
require_once __DIR__ . '/api/home.php';
require_once __DIR__ . '/api/theme.php';
require_once __DIR__ . '/api/fuse.php';
$theme = active_theme_data();
$musicSitePoint = ($theme['colors']['pt'] ?? '') ?: site_bg()['pt'];
if (($_GET['music_preview'] ?? '') === '1') {
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    header("Content-Security-Policy: frame-ancestors 'self'");
    ?>
<!doctype html>
<html lang="ko" class="mp-studio-preview">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>뮤직 플레이어 미리보기</title>
<link rel="stylesheet" href="assets/music.css?v=player-style-12">
<body>
<script>
window.WakkuRoot = new URL('./', location.href);
window.WakkuBoot = { musicPreview: true,
  music: <?= json_encode(music_list(), JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_INVALID_UTF8_SUBSTITUTE) ?>,
  musicSkin: <?= json_encode(music_skin()) ?>, musicSitePoint: <?= json_encode($musicSitePoint) ?> };
</script>
<script src="assets/music.js?v=player-style-12"></script>
</body>
</html>
<?php
    exit;
}
// 뮤직 플레이어가 페이지를 옮겨도 끊기지 않게, 모든 페이지를 이 껍데기의 iframe 안에서 보여줘요.
$site = site_settings();
$homes = ['c'=>'themes/mono/poster.html', 'm'=>'themes/mono/poster.html', 'd'=>'themes/dashboard/index.html', 'w'=>'themes/mono/frame.html', 'n'=>'themes/mono/frame.html', 'k'=>'themes/mono/frame.html', 'j'=>'themes/mono/frame.html', 'o'=>'themes/mono/frame.html', 's'=>'themes/mono/frame.html', 'g'=>'themes/mono/frame.html'];
$home = $homes[$site['home']] ?? 'themes/mono/poster.html';
if (!is_file(__DIR__ . '/' . $home)) { $home = 'themes/mono/poster.html'; }
if ($theme) {
    $home = ($theme['homeMode'] ?? '') === 'layers' ? 'themes/custom/index.html'
        : (!empty($theme['frame']) ? $homes[$theme['frame']] : (isset($theme['dashboard']) ? $homes['d'] : 'themes/custom/index.html'));
}
$p = (string) ($_GET['p'] ?? '');
$src = preg_match('~^(?:board|guestbook|calendar|album|themes/mono|themes/dashboard|themes/custom)/(?:[\w-]+\.html)?(?:\?[\w=&%.\-]*)?(?:#[\w/%.\-]*)?$~D', $p) ? $p : $home;
$h = function (string $s): string { return htmlspecialchars($s, ENT_QUOTES, 'UTF-8'); };
// 링크 미리보기(OG): 게시글·후세터 방명록·게시판 및 사이트 기본 썸네일을 넣어요.
$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https' ? 'https' : 'http';
$base = $scheme . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost') . rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/') . '/';
$og = site_og_meta($src, $site, $base, $base . ($p !== '' && $src === $p ? '?p=' . rawurlencode($p) : ''));
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache');
?>
<!doctype html>
<html lang="ko">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title><?= $h((string) $site['title']) ?></title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="<?= $h((string) $site['title']) ?>">
<meta property="og:title" content="<?= $h($og['title']) ?>">
<meta property="og:url" content="<?= $h($og['url']) ?>">
<?php if ($og['desc'] !== '') : ?><meta property="og:description" content="<?= $h($og['desc']) ?>">
<meta name="description" content="<?= $h($og['desc']) ?>">
<?php endif; ?>
<?php if ($og['image'] !== '') : ?><meta property="og:image" content="<?= $h($og['image']) ?>">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="<?= $h($og['image']) ?>">
<?php endif; ?>
<?php if (preg_match('~^uploads/[0-9a-f]{32}\.(?:png|jpe?g|gif|webp)$~D', (string) ($site['favicon'] ?? ''))) : ?><link rel="icon" href="<?= $h($site['favicon']) ?>">
<?php endif; ?>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@400;500;600&display=swap" rel="stylesheet">
<style>html,body{margin:0;height:100%;background:var(--bg,#05060f)}#f{position:fixed;inset:0;width:100%;height:100%;border:0}</style>
<script>try{var b=JSON.parse(localStorage.getItem('wakku-bg'));if(b&&/^#[0-9a-f]{6}$/i.test(b.bgc))document.documentElement.style.setProperty('--bg',b.bgc)}catch(e){}</script>
<iframe id="f" src="<?= $h($src) ?>" data-home="<?= $h($home) ?>" allow="autoplay" title="<?= $h((string) $site['title']) ?>"></iframe>
<script>window.WakkuBoot={music:<?= json_encode(music_list(), JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?>,musicSkin:<?= json_encode(music_skin()) ?>,musicColors:<?= json_encode((object) music_skin_colors()) ?>,musicSitePoint:<?= json_encode($musicSitePoint) ?>};</script>
<script src="assets/shell.js?v=player-style-12"></script>
