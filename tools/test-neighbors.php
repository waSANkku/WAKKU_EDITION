<?php
// Neighbor feature unit & integration tests (SQLite in-memory + local two-instance HTTP handshake).
declare(strict_types=1);

class TestResponse extends Exception { public $data; public $meta; public function __construct($data, $meta = null) { $this->data = $data; $this->meta = $meta; } }
class TestFailure extends Exception {}

$GLOBALS['test_admin'] = false;
$GLOBALS['test_input'] = [];
$GLOBALS['test_cfg'] = ['db_dsn' => 'sqlite::memory:', 'db_user' => null, 'db_pass' => null, 'admin_hash' => 'neighbor-test-hash'];

function cfg($key, $default = null) { return $GLOBALS['test_cfg'][$key] ?? $default; }
function starts_with($s, $prefix) { return strncmp($s, $prefix, strlen($prefix)) === 0; }
function is_admin() { return $GLOBALS['test_admin']; }
function admin_read() { if (!is_admin()) fail('로그인이 필요해요.', 401); }
function require_admin() { if (!is_admin()) fail('로그인이 필요해요.', 401); }
function json_body($max = 3145728) { return $GLOBALS['test_input']; }
function ok($data = null, $meta = null) { throw new TestResponse($data, $meta); }
function fail($message, $code = 400) { throw new TestFailure($message, $code); }
function site_settings() { return ['title' => 'TEST HOME', 'home' => 'm']; }
function app_version() { return '1.1.1'; }
function fuse_mask(string $s): string { return $s; }

require __DIR__ . '/../api/db.php';
require __DIR__ . '/../api/home.php';
require __DIR__ . '/../api/neighbor.php';

function call_route(string $fn, array $input = []): array
{
    $GLOBALS['test_input'] = $input;
    try { $fn(); } catch (TestResponse $r) { return ['data' => $r->data, 'meta' => $r->meta]; }
    throw new Exception("Route $fn did not return ok()");
}

function check(bool $cond, string $msg): void
{
    if (!$cond) { throw new Exception('FAIL: ' . $msg); }
}

$_SESSION = [];
$_SERVER['REMOTE_ADDR'] = '127.0.0.1';
$_SERVER['HTTP_HOST'] = 'self.example.com';
$_SERVER['SCRIPT_NAME'] = '/api/index.php';

// 1. Migration v36 & idempotence
$pdo = db();
migrate($pdo, true);
migrate($pdo, true);
check((int) $pdo->query('SELECT MAX(version) FROM schema_version')->fetchColumn() >= 36, 'schema version >= 36');
$tables = $pdo->query("SELECT name FROM sqlite_master WHERE type='table'")->fetchAll(PDO::FETCH_COLUMN);
foreach (['neighbors', 'neighbor_posts', 'neighbor_rate'] as $t) {
    check(in_array($t, $tables, true), "table $t created");
}

// 2. route_feed(): strictly board posts, max 10, excludes guestbook / disabled / show_recent=0, masks spoilers
$pdo->exec("INSERT INTO boards (slug, title, type, enabled, show_recent) VALUES ('hidden_b', '숨김게시판', 'board', 0, 1)");
$hiddenBid = (int) $pdo->lastInsertId();
$pdo->exec("INSERT INTO boards (slug, title, type, enabled, show_recent) VALUES ('norecent_b', '최근글제외', 'board', 1, 0)");
$noRecentBid = (int) $pdo->lastInsertId();
$boardBid = (int) $pdo->query("SELECT id FROM boards WHERE slug='board'")->fetchColumn();
$guestBid = (int) $pdo->query("SELECT id FROM boards WHERE slug='guestbook'")->fetchColumn();

for ($i = 1; $i <= 12; $i++) {
    $ts = sprintf('2026-12-01 10:%02d:00', $i);
    $sp = $i === 12 ? 1 : 0;
    $title = $i === 12 ? '스포일러제목' : "일반글 $i";
    $pdo->prepare("INSERT INTO posts (kind, title, body, views, created_at, updated_at, board_id, spoiler) VALUES ('rich', ?, 'body', 0, ?, ?, ?, ?)")
        ->execute([$title, $ts, $ts, $boardBid, $sp]);
}
$pdo->prepare("INSERT INTO posts (kind, title, body, views, created_at, updated_at, board_id) VALUES ('rich', '비활성글', 'b', 0, '2026-12-02 00:00:00', '2026-12-02 00:00:00', ?)")->execute([$hiddenBid]);
$pdo->prepare("INSERT INTO posts (kind, title, body, views, created_at, updated_at, board_id) VALUES ('rich', '제외글', 'b', 0, '2026-12-02 00:00:00', '2026-12-02 00:00:00', ?)")->execute([$noRecentBid]);
$pdo->prepare("INSERT INTO guestbook (nick, msg, ip_hash, created_at, board_id) VALUES ('손님', '방명록글', 'x', '2026-12-03 00:00:00', ?)")->execute([$guestBid]);

$feed = call_route('route_feed')['data'];
check($feed['wakku_feed'] === 1, 'wakku_feed flag');
check(count($feed['posts']) === 10, 'feed capped at 10 posts');
check($feed['posts'][0]['title'] === '■■■■■■', 'spoiler title masked');
foreach ($feed['posts'] as $fp) {
    check($fp['title'] !== '비활성글' && $fp['title'] !== '제외글' && $fp['title'] !== '방명록글', 'only enabled show_recent board posts');
}

// 3. SSRF guard
check(!neighbor_url_safe('http://127.0.0.1/'), 'block 127.0.0.1');
check(!neighbor_url_safe('http://localhost/api/index.php'), 'block localhost');
check(!neighbor_url_safe('http://192.168.1.10/'), 'block private IP');
check(!neighbor_url_safe('http://169.254.169.254/latest/meta-data/'), 'block link-local');
check(!neighbor_url_safe('file:///etc/passwd'), 'block file scheme');
check(!neighbor_url_safe('https://user:pass@93.184.216.34/'), 'block userinfo');
check(!neighbor_url_safe('https://93.184.216.34:8080/'), 'block non-80/443 port');
check(neighbor_url_safe('https://93.184.216.34/feed.xml'), 'allow public IP over 443');

// 4. RSS 2.0 & Atom parsing + 10-post DB cap/prune
$rssItems = '';
for ($i = 1; $i <= 15; $i++) {
    $rssItems .= "<item><title>RSS Post $i</title><link>https://blog.example.com/p/$i</link><guid>uid-$i</guid><pubDate>Mon, 01 Dec 2026 0" . ($i % 10) . ":00:" . sprintf('%02d', $i) . " +0900</pubDate></item>";
}
$rssXml = '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>My RSS Blog</title><link>https://blog.example.com/</link>' . $rssItems . '</channel></rss>';
$parsedRss = neighbor_parse_rss_xml($rssXml, 'https://blog.example.com/rss');
check($parsedRss !== null && $parsedRss['name'] === 'My RSS Blog', 'RSS title parsed');
check(count($parsedRss['posts']) === 10, 'RSS capped at 10');

$atomEntries = '';
for ($i = 1; $i <= 12; $i++) {
    $d = sprintf('2026-12-%02dT12:00:00+09:00', $i);
    $atomEntries .= "<entry><title>Atom $i</title><id>atom-$i</id><link rel=\"alternate\" href=\"https://atom.example.com/$i\"/><updated>$d</updated></entry>";
}
$atomXml = '<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Atom Feed</title><link rel="alternate" href="https://atom.example.com/"/>' . $atomEntries . '</feed>';
$parsedAtom = neighbor_parse_rss_xml($atomXml, 'https://atom.example.com/feed.xml');
check($parsedAtom !== null && $parsedAtom['name'] === 'Atom Feed', 'Atom title parsed');
check(count($parsedAtom['posts']) === 10 && $parsedAtom['posts'][0]['title'] === 'Atom 12', 'Atom sorted & capped at 10');

// 5. Banner deduplication & N badge enrichment
$GLOBALS['test_admin'] = true;
$b1 = call_route('route_banner_save', ['name' => '친구네', 'image_url' => 'https://friend.example.com/b.png', 'site_url' => 'http://friend.example.com/'])['data']['id'];
$pdo->prepare("INSERT INTO neighbors (name, site_url, site_key, feed_url, banner_url, kind, status, created_at) VALUES (?, ?, ?, ?, ?, 'rss', 'active', '2026-12-15 00:00:00')")
    ->execute(['친구네(이웃)', 'https://friend.example.com', neighbor_site_key('https://friend.example.com'), 'https://friend.example.com/rss', 'https://friend.example.com/b.png']);
$nid = (int) $pdo->lastInsertId();
$sync = neighbor_sync_banner($pdo, $nid, true);
check($sync['reused'] === true && $sync['created'] === false && $sync['banner_id'] === $b1, 'existing banner reused without duplication');
check((int) $pdo->query('SELECT COUNT(*) FROM home_banners')->fetchColumn() === 1, 'no duplicate banner row created');

$recentAt = date('Y-m-d H:i:s', time() - 3600);
neighbor_store_posts($pdo, $nid, [
    ['post_uid' => hash('sha256', 'p1'), 'board_title' => '일기', 'title' => '새 글!', 'url' => 'https://friend.example.com/1', 'published_at' => $recentAt],
]);
$homeOut = call_route('route_home')['data'];
check($homeOut['banners'][0]['is_neighbor'] === true && $homeOut['banners'][0]['has_new'] === true, 'banner has_new true within 72h');

// Prune check: insert 12 items and verify DB keeps only 10
$batch12 = [];
for ($i = 1; $i <= 12; $i++) {
    $batch12[] = ['post_uid' => hash('sha256', "k-$i"), 'board_title' => '일기', 'title' => "글 $i", 'url' => "https://friend.example.com/$i", 'published_at' => date('Y-m-d H:i:s', time() - (100 + $i) * 3600)];
}
$pdo->prepare('DELETE FROM neighbor_posts WHERE neighbor_id = ?')->execute([$nid]);
neighbor_store_posts($pdo, $nid, $batch12);
check((int) $pdo->query("SELECT COUNT(*) FROM neighbor_posts WHERE neighbor_id = $nid")->fetchColumn() === 10, 'neighbor_posts pruned to 10');
$homeOld = call_route('route_home')['data'];
check($homeOld['banners'][0]['is_neighbor'] === true && $homeOld['banners'][0]['has_new'] === false, 'banner has_new false when >72h old');

call_route('route_banner_delete', ['id' => $b1]);
check($pdo->query("SELECT banner_id FROM neighbors WHERE id = $nid")->fetchColumn() === null, 'banner_delete clears neighbors.banner_id');

// 6. End-to-end two-instance HTTP test (WAKKU<->WAKKU handshake + HTML RSS autodiscovery)
$tmpRoot = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'nh_neighbor_test_' . bin2hex(random_bytes(4));
$siteA = $tmpRoot . DIRECTORY_SEPARATOR . 'a';
$siteB = $tmpRoot . DIRECTORY_SEPARATOR . 'b';
$extBlog = $tmpRoot . DIRECTORY_SEPARATOR . 'blog';
$apiSrc = realpath(__DIR__ . '/../api');

$setupSite = static function (string $dir, int $port, string $title, string $apiSrc): void {
    mkdir($dir . '/api', 0777, true);
    mkdir($dir . '/data', 0777, true);
    foreach (glob($apiSrc . '/*.php') as $f) {
        $base = basename($f);
        if ($base === 'config.php') { continue; }
        copy($f, $dir . '/api/' . $base);
    }
    $conf = [
        'db_dsn' => 'sqlite:' . str_replace('\\', '/', $dir) . '/data/test.sqlite',
        'db_user' => null,
        'db_pass' => null,
        'admin_hash' => password_hash('test-password-1234', PASSWORD_DEFAULT),
        'site_url' => "http://127.0.0.1:$port",
        'neighbor_allow_local' => true,
    ];
    file_put_contents($dir . '/api/config.php', "<?php\nreturn " . var_export($conf, true) . ";\n");
};

$setupSite($siteA, 18921, 'Site A', $apiSrc);
$setupSite($siteB, 18922, 'Site B', $apiSrc);
mkdir($extBlog, 0777, true);
file_put_contents($extBlog . '/index.html', '<!doctype html><html><head><title>외부 블로그</title><link rel="alternate" type="application/rss+xml" href="/feed.xml"></head><body>hello</body></html>');
file_put_contents($extBlog . '/feed.xml', '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>외부 RSS 블로그</title><link>http://127.0.0.1:18923</link><item><title>외부 새글</title><link>http://127.0.0.1:18923/post-1</link><guid>ext-1</guid><pubDate>' . date(DATE_RSS, time() - 1800) . '</pubDate></item></channel></rss>');

$phpBin = PHP_BINARY;
$repoRoot = realpath(__DIR__ . '/..');
$procs = [];
$startServer = static function (string $docRoot, int $port) use ($phpBin, $repoRoot, &$procs) {
    $cmd = escapeshellarg($phpBin) . ' -S 127.0.0.1:' . $port . ' -t ' . escapeshellarg($docRoot);
    $spec = [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']];
    $p = proc_open($cmd, $spec, $pipes, $repoRoot);
    if (!is_resource($p)) { throw new Exception("Failed to start server on $port"); }
    $procs[] = [$p, $pipes];
    for ($i = 0; $i < 30; $i++) {
        $fp = @fsockopen('127.0.0.1', $port, $errno, $errstr, 0.2);
        if ($fp) { fclose($fp); return; }
        usleep(100000);
    }
    throw new Exception("Server on $port did not open");
};

$httpJson = static function (string $base, string $route, ?array $body, string &$cookie, string $csrf = ''): array {
    $ch = curl_init($base . '/api/index.php?r=' . $route);
    $hdrs = ['Accept: application/json'];
    if ($body !== null) {
        $hdrs[] = 'Content-Type: application/json';
        if ($csrf !== '') { $hdrs[] = 'X-CSRF-Token: ' . $csrf; }
    }
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HEADER => true,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_CUSTOMREQUEST => $body === null ? 'GET' : 'POST',
        CURLOPT_HTTPHEADER => $hdrs,
    ]);
    if ($cookie !== '') { curl_setopt($ch, CURLOPT_COOKIE, $cookie); }
    if ($body !== null) { curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body)); }
    $raw = curl_exec($ch);
    $hSize = (int) curl_getinfo($ch, CURLINFO_HEADER_SIZE);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $hdr = substr((string) $raw, 0, $hSize);
    $resBody = substr((string) $raw, $hSize);
    if (preg_match_all('/^Set-Cookie:\s*([^;\r\n]+)/mi', $hdr, $m)) {
        $cookie = implode('; ', $m[1]);
    }
    return [$code, json_decode($resBody, true) ?: []];
};

$cleanup = static function () use (&$procs, $tmpRoot): void {
    foreach ($procs as [$p, $pipes]) {
        foreach ($pipes as $pipe) { @fclose($pipe); }
        @proc_terminate($p);
        @proc_close($p);
    }
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($tmpRoot, RecursiveDirectoryIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST);
    foreach ($it as $f) { $f->isDir() ? @rmdir($f->getPathname()) : @unlink($f->getPathname()); }
    @rmdir($tmpRoot);
};

try {
    $startServer($siteA, 18921);
    $startServer($siteB, 18922);
    $startServer($extBlog, 18923);

    $cA = ''; $cB = '';
    [, $meA] = $httpJson('http://127.0.0.1:18921', 'me', null, $cA);
    [, $loginA] = $httpJson('http://127.0.0.1:18921', 'login', ['password' => 'test-password-1234'], $cA, $meA['data']['csrf']);
    $csrfA = $loginA['data']['csrf'];

    [, $meB] = $httpJson('http://127.0.0.1:18922', 'me', null, $cB);
    [, $loginB] = $httpJson('http://127.0.0.1:18922', 'login', ['password' => 'test-password-1234'], $cB, $meB['data']['csrf']);
    $csrfB = $loginB['data']['csrf'];

    // Seed Site A and Site B titles, own_banner, pre-existing banner, and board posts
    $httpJson('http://127.0.0.1:18921', 'settings_save', ['title' => 'Alpha Home', 'home' => 'm'], $cA, $csrfA);
    $httpJson('http://127.0.0.1:18921', 'own_banner_save', ['name' => 'Alpha Banner', 'image_url' => 'http://127.0.0.1:18921/a.png', 'site_url' => 'http://127.0.0.1:18921'], $cA, $csrfA);
    $httpJson('http://127.0.0.1:18921', 'banner_save', ['name' => 'Beta Existing', 'image_url' => 'http://127.0.0.1:18922/b.png', 'site_url' => 'http://127.0.0.1:18922/'], $cA, $csrfA);
    $httpJson('http://127.0.0.1:18921', 'save', ['kind' => 'rich', 'title' => 'Alpha First Post', 'body' => '<p>hi</p>'], $cA, $csrfA);

    $httpJson('http://127.0.0.1:18922', 'settings_save', ['title' => 'Beta Home', 'home' => 'm'], $cB, $csrfB);
    $httpJson('http://127.0.0.1:18922', 'own_banner_save', ['name' => 'Beta Banner', 'image_url' => 'http://127.0.0.1:18922/b.png', 'site_url' => 'http://127.0.0.1:18922'], $cB, $csrfB);
    $httpJson('http://127.0.0.1:18922', 'save', ['kind' => 'rich', 'title' => 'Beta First Post', 'body' => '<p>hello</p>'], $cB, $csrfB);

    // Spoofed inbox request rejected
    $cFake = '';
    [$fakeCode] = $httpJson('http://127.0.0.1:18922', 'neighbor_inbox', [
        'site_url' => 'http://127.0.0.1:18921', 'name' => 'Spoofer', 'token' => str_repeat('a', 32),
    ], $cFake);
    check($fakeCode === 403, 'spoofed neighbor_inbox rejected with 403');

    // Run outgoing admin actions in a separate CLI PHP process so both single-threaded php -S servers stay free for reverse HTTP callbacks.
    $cliRoute = static function (string $siteDir, string $routeFn, array $in) use ($phpBin, $repoRoot): array {
        $runner = $siteDir . DIRECTORY_SEPARATOR . '_cli_run.php';
        $code = '<?php declare(strict_types=1);'
            . 'class TR extends Exception { public $d; public function __construct($d){$this->d=$d;} }'
            . 'class TF extends Exception {}'
            . '$GLOBALS["_IN"] = ' . var_export($in, true) . ';'
            . '$_conf = require __DIR__ . "/api/config.php";'
            . 'function cfg($k, $d = null) { global $_conf; return array_key_exists($k, $_conf) ? $_conf[$k] : $d; }'
            . 'function starts_with($s, $p) { return strncmp($s, $p, strlen($p)) === 0; }'
            . 'function is_admin() { return true; }'
            . 'function require_admin() {}'
            . 'function json_body($m = 3145728) { return $GLOBALS["_IN"]; }'
            . 'function ok($d = null, $m = null) { throw new TR($d); }'
            . 'function fail($msg, $code = 400) { throw new TF($msg, $code); }'
            . 'function fuse_mask($s) { return $s; }'
            . 'require __DIR__ . "/api/db.php";'
            . 'require __DIR__ . "/api/manage.php";'
            . 'require __DIR__ . "/api/home.php";'
            . 'require __DIR__ . "/api/neighbor.php";'
            . 'try { ' . $routeFn . '(); } catch (TR $r) { echo json_encode(["success"=>true,"data"=>$r->d]); exit(0); } catch (TF $e) { echo json_encode(["success"=>false,"error"=>$e->getMessage(),"code"=>$e->getCode()]); exit(0); }';
        file_put_contents($runner, $code);
        $cmd = escapeshellarg($phpBin) . ' ' . escapeshellarg($runner);
        $spec = [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']];
        $p = proc_open($cmd, $spec, $pipes, $repoRoot);
        fclose($pipes[0]);
        $out = stream_get_contents($pipes[1]);
        $err = stream_get_contents($pipes[2]);
        fclose($pipes[1]); fclose($pipes[2]);
        proc_close($p);
        @unlink($runner);
        $j = json_decode((string) $out, true);
        if (!is_array($j)) { throw new Exception("CLI runner failed: $out $err"); }
        return $j;
    };

    // Site A sends neighbor request to Site B (Site A php -S is free to answer Site B's neighbor_verify!)
    $addRes = $cliRoute($siteA, 'route_neighbor_add', [
        'site_url' => 'http://127.0.0.1:18922', 'message' => '이웃해요!', 'link_banner' => true,
    ]);
    check(!empty($addRes['success']) && $addRes['data']['kind'] === 'wakku' && $addRes['data']['status'] === 'pending_out', 'A sent pending_out to B');

    // Site B sees pending_in and accepts (Site A & B php -S servers stay free for confirm + feed fetch!)
    [, $listB] = $httpJson('http://127.0.0.1:18922', 'neighbors', null, $cB);
    check($listB['data']['pending_in_count'] === 1, 'B received pending_in');
    $inId = $listB['data']['neighbors'][0]['id'];
    $accRes = $cliRoute($siteB, 'route_neighbor_accept', ['id' => $inId, 'add_banner' => true]);
    check(!empty($accRes['success']) && $accRes['data']['status'] === 'active' && $accRes['data']['banner_created'] === true, 'B accepted and created banner');

    // Verify both A and B now have active neighbor + posts + banner N badge
    [, $listA] = $httpJson('http://127.0.0.1:18921', 'neighbors', null, $cA);
    check($listA['data']['neighbors'][0]['status'] === 'active', 'A upgraded to active via confirm');
    check(count($listA['data']['posts']) === 1 && $listA['data']['posts'][0]['title'] === 'Beta First Post', 'A fetched B board post');
    [, $homeA] = $httpJson('http://127.0.0.1:18921', 'home', null, $cA);
    check(count($homeA['data']['banners']) === 1, 'A reused existing Beta banner without duplication');
    check($homeA['data']['banners'][0]['is_neighbor'] === true && $homeA['data']['banners'][0]['has_new'] === true, 'A banner shows N badge');

    [, $listB2] = $httpJson('http://127.0.0.1:18922', 'neighbors', null, $cB);
    check(count($listB2['data']['posts']) === 1 && $listB2['data']['posts'][0]['title'] === 'Alpha First Post', 'B fetched A board post');

    // Site A subscribes to external HTML blog via autodiscovery
    $rssRes = $cliRoute($siteA, 'route_neighbor_add', [
        'site_url' => 'http://127.0.0.1:18923/', 'link_banner' => false,
    ]);
    check(!empty($rssRes['success']) && $rssRes['data']['kind'] === 'rss' && $rssRes['data']['status'] === 'active', 'A subscribed external HTML/RSS blog');
    [, $listA2] = $httpJson('http://127.0.0.1:18921', 'neighbors', null, $cA);
    $titles = array_column($listA2['data']['posts'], 'title');
    check(in_array('외부 새글', $titles, true), 'external RSS post stored');

    // 7. Self-healing test: drop neighbor tables on Site A while schema_version is already 36, then call route_neighbors
    $pdo->exec('DROP TABLE neighbor_posts; DROP TABLE neighbors; DROP TABLE neighbor_rate;');
    $healed = call_route('route_neighbors');
    check(is_array($healed['data']['neighbors']) && count($healed['data']['neighbors']) === 0, 'self-healing recreated missing neighbor tables');

    // 8. Explicit banner_id linking via route_neighbor_link_banner
    $b2 = call_route('route_banner_save', ['name' => '선택연결배너', 'image_url' => 'https://pick.example.com/b.png', 'site_url' => 'https://pick.example.com'])['data']['id'];
    $pdo->prepare("INSERT INTO neighbors (name, site_url, site_key, feed_url, banner_url, kind, status, created_at) VALUES (?, ?, ?, ?, '', 'rss', 'active', '2026-12-15 00:00:00')")
        ->execute(['픽이웃', 'https://other-domain.example.com', neighbor_site_key('https://other-domain.example.com'), 'https://other-domain.example.com/rss']);
    $nid2 = (int) $pdo->lastInsertId();
    $linkRes = call_route('route_neighbor_link_banner', ['id' => $nid2, 'banner_id' => $b2])['data'];
    check($linkRes['banner_id'] === $b2 && $linkRes['reused'] === true, 'route_neighbor_link_banner links explicit banner_id');
    check((int) $pdo->query("SELECT banner_id FROM neighbors WHERE id = $nid2")->fetchColumn() === $b2, 'neighbors.banner_id updated');

    // 9. Banner edit (route_banner_save with id) + Neighbor edit (route_neighbor_edit)
    call_route('route_banner_save', ['id' => $b2, 'name' => '수정된배너', 'image_url' => 'https://pick.example.com/b2.png', 'site_url' => 'https://pick2.example.com']);
    $bRow = $pdo->query("SELECT name, image_url, site_url FROM home_banners WHERE id = $b2")->fetch();
    check($bRow['name'] === '수정된배너' && $bRow['image_url'] === 'https://pick.example.com/b2.png' && $bRow['site_url'] === 'https://pick2.example.com', 'route_banner_save updates existing banner');

    call_route('route_neighbor_edit', [
        'id' => $nid2, 'name' => '수정이웃', 'site_url' => 'https://edited.example.com/', 'feed_url' => 'https://edited.example.com/rss.xml', 'banner_id' => '',
    ]);
    $nRow = $pdo->query("SELECT name, site_url, feed_url, banner_id FROM neighbors WHERE id = $nid2")->fetch();
    check($nRow['name'] === '수정이웃' && $nRow['site_url'] === 'https://edited.example.com' && $nRow['feed_url'] === 'https://edited.example.com/rss.xml' && $nRow['banner_id'] === null, 'route_neighbor_edit updates info and unlinks banner');

    $editNew = call_route('route_neighbor_edit', [
        'id' => $nid2, 'name' => '수정이웃', 'site_url' => 'https://edited.example.com', 'feed_url' => 'https://edited.example.com/rss.xml',
        'banner_id' => 'new', 'banner_url' => 'https://edited.example.com/banner.png',
    ])['data'];
    check($editNew['banner_created'] === true, 'route_neighbor_edit creates and links new banner');
    $nRow2 = $pdo->query("SELECT banner_id FROM neighbors WHERE id = $nid2")->fetch();
    check((int) $nRow2['banner_id'] > 0, 'neighbor linked to newly created banner');
} finally {
    $cleanup();
}

echo "PASS: neighbor migration, self-healing, feed, SSRF, RSS/Atom cap-10, banner dedup/N-badge, WAKKU handshake, autodiscovery\n";
