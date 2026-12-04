<?php
if (!is_file(__DIR__ . '/api/config.php')) { header('Location: install/'); exit; }
require __DIR__ . '/api/lib.php';
require __DIR__ . '/api/db.php';
require __DIR__ . '/api/manage.php';
require_once __DIR__ . '/api/theme.php';
// 뮤직 플레이어가 페이지를 옮겨도 끊기지 않게, 모든 페이지를 이 껍데기의 iframe 안에서 보여줘요.
$site = site_settings();
$homes = ['c'=>'themes/mono/poster.html', 'm'=>'themes/mono/poster.html', 'd'=>'themes/dashboard/index.html', 'w'=>'themes/mono/frame.html', 'n'=>'themes/mono/frame.html'];
$home = $homes[$site['home']] ?? 'themes/mono/poster.html';
if (!is_file(__DIR__ . '/' . $home)) { $home = 'themes/mono/poster.html'; }
if ($theme = active_theme_data()) {
    $home = !empty($theme['frame']) ? $homes[$theme['frame']] : (isset($theme['dashboard']) ? $homes['d'] : 'themes/custom/index.html');
}
$p = (string) ($_GET['p'] ?? '');
$src = preg_match('~^(?:board|guestbook|calendar|album|themes/mono|themes/dashboard|themes/custom)/(?:[\w-]+\.html)?(?:\?[\w=&%.\-]*)?(?:#[\w/%.\-]*)?$~D', $p) ? $p : $home;
$h = function (string $s): string { return htmlspecialchars($s, ENT_QUOTES, 'UTF-8'); };
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache');
?>
<!doctype html>
<html lang="ko">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title><?= $h((string) $site['title']) ?></title>
<?php if (preg_match('~^uploads/[0-9a-f]{32}\.(?:png|jpe?g|gif|webp)$~D', (string) ($site['favicon'] ?? ''))) : ?><link rel="icon" href="<?= $h($site['favicon']) ?>">
<?php endif; ?>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@400;500;600&display=swap" rel="stylesheet">
<style>html,body{margin:0;height:100%;background:var(--bg,#05060f)}#f{position:fixed;inset:0;width:100%;height:100%;border:0}</style>
<script>try{var b=JSON.parse(localStorage.getItem('wakku-bg'));if(b&&/^#[0-9a-f]{6}$/i.test(b.bgc))document.documentElement.style.setProperty('--bg',b.bgc)}catch(e){}</script>
<iframe id="f" src="<?= $h($src) ?>" data-home="<?= $h($home) ?>" allow="autoplay" title="<?= $h((string) $site['title']) ?>"></iframe>
<script>window.WakkuBoot={music:<?= json_encode(music_list(), JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?>,musicSkin:<?= json_encode(music_skin()) ?>};</script>
<script src="assets/shell.js?v=20261201-music-progress"></script>
