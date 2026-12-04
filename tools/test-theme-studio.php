<?php
declare(strict_types=1);
require __DIR__ . '/../api/theme.php';
function check($condition, $message) { if (!$condition) throw new Exception($message); }
$url = 'https://i.imgur.com/example.png?version=2';
check(t_image($url) === $url, 'external image accepted');
$local = 'uploads/' . str_repeat('a', 32) . '.png';
check(t_image($local) === $local, 'local image accepted');
foreach (['javascript:alert(1)', 'data:image/png;base64,AA', 'http://example.com/a.png', 'https://user:pass@example.com/a.png', 'https://example.com/a".png', 'https://example.com/a).png', "https://example.com/a\n.png"] as $bad) {
    check(t_image($bad) === '', 'unsafe image rejected');
}
$raw = ['bg'=>['image'=>$url], 'layers'=>[
    ['id'=>'picture', 'type'=>'image', 'src'=>$url],
    ['id'=>'group', 'type'=>'group', 'gimg'=>$url],
], 'page'=>['bannerStyle'=>'glass', 'bannerColumns'=>3, 'bannerWidth'=>650, 'bannerImageHeight'=>80,
    'bannerBg'=>'#AABBCC', 'scrollStyle'=>'stripe', 'scrollWidth'=>12, 'scrollThumb'=>'#123456']];
$clean = theme_data_clean($raw);
check($clean['bg']['image'] === $url && $clean['layers'][0]['src'] === $url && $clean['layers'][1]['gimg'] === $url, 'image fields survive save');
check($clean['page']['bannerStyle'] === 'glass' && $clean['page']['bannerColumns'] === 3 && $clean['page']['scrollStyle'] === 'stripe', 'design fields survive save');
check(json_encode(theme_data_clean(json_decode(json_encode($clean), true))) === json_encode($clean), 'save reload round trip');
$invalid = t_page(['bannerStyle'=>'malicious', 'bannerColumns'=>99, 'bannerBg'=>'red;}body{display:none', 'scrollStyle'=>'malicious', 'scrollWidth'=>999]);
check($invalid['bannerStyle'] === '' && $invalid['bannerColumns'] === 3 && $invalid['bannerBg'] === '' && $invalid['scrollStyle'] === '' && $invalid['scrollWidth'] === 20, 'design validation');
echo "PASS: external/local image validation, design save round trip, bounds\n";
$dashboard = theme_data_clean(['dashboard' => [
    'intro' => ['title' => '기존 제목', 'tone' => 'gray'],
    'elements' => [
        'intro-title' => ['text' => '', 'ms' => 22, 'm' => ['x' => 4]],
        'intro-link' => ['link' => 'javascript:alert(1)'],
        'clock-time' => ['fmt' => '24', 'sec' => true, 'opacity' => 0],
        'recent-feed' => ['rows' => 15, 'board' => false],
        'banners-list' => ['rows' => 15],
        'some invalid key' => ['text' => 'discard'],
    ],
]]);
$elements = (array) $dashboard['dashboard']->elements;
check($dashboard['dashboard']->intro['title'] === '기존 제목', 'existing dashboard card settings retained');
check($elements['intro-title']['text'] === '' && $elements['intro-title']['ms'] === 22 && $elements['intro-title']['m']['w'] === 100.0, 'explicit blank, mobile size and relative position');
check($elements['intro-link']['link'] === '' && $elements['clock-time']['fmt'] === '24' && $elements['clock-time']['opacity'] === 0, 'safe links and widget settings');
check($elements['recent-feed']['rows'] === 10 && $elements['recent-feed']['board'] === false && $elements['banners-list']['rows'] === 6 && count($elements) === 5, 'dashboard list bounds');
check(json_encode(theme_data_clean(json_decode(json_encode($dashboard), true))) === json_encode($dashboard), 'dashboard element save reload round trip');
echo "PASS: dashboard elements, existing card settings, strict validation, save round trip\n";
