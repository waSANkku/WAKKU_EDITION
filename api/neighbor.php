<?php
// 이웃·외부 블로그 구독(WAKKU↔WAKKU 신청·수락 + RSS/Atom), 이웃당 최신 게시판 글 10건 캐시, 배너 N 뱃지. PHP 7.4 호환.
declare(strict_types=1);

const NEIGHBOR_MAX_POSTS = 10;
const NEIGHBOR_FEED_TTL = 1800;       // 30분 지난 이웃은 관리자 탭에서 자동 순차 갱신
const NEIGHBOR_NEW_HOURS = 72;        // 파도타기 배너 N 뱃지 표시 기준(72시간)
const NEIGHBOR_REFRESH_BATCH = 5;
const NEIGHBOR_HTTP_MAX_BYTES = 1048576;   // 1MB

// api/db.php가 OPcache 등으로 이전 버전이 남아 있거나 schema_version만 올라간 상태여도 이웃 테이블을 자동 보구해요.
function neighbor_ensure_tables(PDO $pdo): void
{
    try {
        $pdo->query('SELECT 1 FROM neighbors LIMIT 1');
        $pdo->query('SELECT 1 FROM neighbor_posts LIMIT 1');
        $pdo->query('SELECT 1 FROM neighbor_rate LIMIT 1');
        return;
    } catch (PDOException $e) {
        // 누락된 테이블만 아래에서 생성
    }
    $sqlite = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
    $ref = $sqlite ? 'INTEGER' : 'INT UNSIGNED';
    $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $pdo->exec("CREATE TABLE IF NOT EXISTS neighbors (
        id $pk,
        name VARCHAR(80) NOT NULL,
        site_url TEXT NOT NULL,
        site_key VARCHAR(64) NOT NULL UNIQUE,
        feed_url TEXT NOT NULL,
        banner_url TEXT NOT NULL,
        kind VARCHAR(12) NOT NULL DEFAULT 'rss',
        status VARCHAR(16) NOT NULL DEFAULT 'active',
        message VARCHAR(300) NOT NULL DEFAULT '',
        remote_token VARCHAR(64) NOT NULL DEFAULT '',
        banner_id INT NULL,
        last_fetched_at INT NOT NULL DEFAULT 0,
        last_error VARCHAR(200) NOT NULL DEFAULT '',
        created_at VARCHAR(19) NOT NULL
    )$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS neighbor_posts (
        id $pk,
        neighbor_id $ref NOT NULL,
        post_uid VARCHAR(64) NOT NULL,
        board_title VARCHAR(80) NOT NULL DEFAULT '',
        title VARCHAR(200) NOT NULL,
        url TEXT NOT NULL,
        published_at VARCHAR(19) NOT NULL,
        fetched_at INT NOT NULL,
        UNIQUE (neighbor_id, post_uid),
        FOREIGN KEY (neighbor_id) REFERENCES neighbors(id) ON DELETE CASCADE
    )$tail");
    if ($sqlite) {
        $pdo->exec('CREATE INDEX IF NOT EXISTS neighbor_posts_pub ON neighbor_posts (published_at, id)');
    } else {
        $st = $pdo->query("SHOW INDEX FROM `neighbor_posts` WHERE Key_name = 'neighbor_posts_pub'");
        if (!$st->fetch()) { $pdo->exec('CREATE INDEX `neighbor_posts_pub` ON `neighbor_posts` (published_at, id)'); }
    }
    $pdo->exec("CREATE TABLE IF NOT EXISTS neighbor_rate (
        ip_hash VARCHAR(64) NOT NULL PRIMARY KEY, hits INT NOT NULL, at INT NOT NULL
    )$tail");
}

// 비교용 정규화 주소: 스킴(http/https)·기본 포트·끝 슬래시·index.php 제거
function neighbor_norm_url(string $url): string
{
    $p = @parse_url(trim($url));
    if (!is_array($p) || empty($p['host'])) {
        return strtolower(rtrim(trim($url), '/'));
    }
    $host = strtolower((string) $p['host']);
    $port = isset($p['port']) ? (int) $p['port'] : 0;
    $portPart = ($port > 0 && $port !== 80 && $port !== 443) ? ':' . $port : '';
    $path = (string) ($p['path'] ?? '');
    $path = (string) preg_replace('#/index\.(php|html?)$#i', '', $path);
    $path = rtrim($path, '/');
    $query = isset($p['query']) && $p['query'] !== '' ? '?' . $p['query'] : '';
    return $host . $portPart . $path . $query;
}

function neighbor_site_key(string $url): string
{
    return hash('sha256', neighbor_norm_url($url));
}

function neighbor_clean_url($value, string $label = '사이트 주소'): string
{
    if (!is_string($value)) {
        fail($label . '를 입력해 주세요.');
    }
    $value = trim($value);
    if ($value === '' || strlen($value) > 2048 || preg_match('/[\x00-\x20\x7f]/', $value)) {
        fail($label . '가 올바르지 않아요.');
    }
    if (!preg_match('#^https?://#i', $value)) {
        fail($label . '는 http:// 또는 https://로 시작해야 해요.');
    }
    $p = @parse_url($value);
    if (!is_array($p) || empty($p['host']) || isset($p['user']) || isset($p['pass'])) {
        fail($label . ' 형식을 확인해 주세요.');
    }
    if (!filter_var($value, FILTER_VALIDATE_URL)) {
        // 한글 경로/쿼리가 포함된 URL도 허용할 수 있게 host만 한 번 더 확인
        if (!preg_match('/^[a-z0-9.-]+$/i', (string) $p['host']) && !filter_var($p['host'], FILTER_VALIDATE_IP)) {
            fail($label . ' 형식을 확인해 주세요.');
        }
    }
    return rtrim($value, '/');
}

function neighbor_base_url(string $url): string
{
    $p = @parse_url(trim($url));
    if (!is_array($p) || empty($p['scheme']) || empty($p['host'])) {
        return rtrim(trim($url), '/');
    }
    $port = isset($p['port']) ? ':' . (int) $p['port'] : '';
    $path = (string) ($p['path'] ?? '');
    $path = (string) preg_replace('#/index\.(php|html?)$#i', '', $path);
    $path = rtrim($path, '/');
    return strtolower($p['scheme']) . '://' . $p['host'] . $port . $path;
}

function neighbor_resolve_url(string $href, string $baseUrl): string
{
    $href = trim($href);
    if ($href === '') { return ''; }
    if (preg_match('#^https?://#i', $href)) { return $href; }
    $p = @parse_url($baseUrl);
    if (!is_array($p) || empty($p['scheme']) || empty($p['host'])) { return ''; }
    $scheme = strtolower($p['scheme']);
    $origin = $scheme . '://' . $p['host'] . (isset($p['port']) ? ':' . (int) $p['port'] : '');
    if (strncmp($href, '//', 2) === 0) { return $scheme . ':' . $href; }
    if ($href[0] === '/') { return $origin . $href; }
    $dir = (string) ($p['path'] ?? '/');
    if (substr($dir, -1) !== '/') {
        $slash = strrpos($dir, '/');
        $dir = $slash === false ? '/' : substr($dir, 0, $slash + 1);
    }
    return $origin . $dir . $href;
}

function neighbor_self_url(): string
{
    $own = home_setting('home_own_banner');
    $u = trim((string) ($own['site_url'] ?? ''));
    if ($u !== '' && preg_match('#^https?://#i', $u)) {
        return rtrim($u, '/');
    }
    $cfgUrl = trim((string) cfg('site_url', ''));
    if ($cfgUrl !== '' && preg_match('#^https?://#i', $cfgUrl)) {
        return rtrim($cfgUrl, '/');
    }
    $host = (string) ($_SERVER['HTTP_HOST'] ?? 'localhost');
    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $script = str_replace('\\', '/', (string) ($_SERVER['SCRIPT_NAME'] ?? '/api/index.php'));
    $base = rtrim(dirname(dirname($script)), '/');
    if ($base === '.' || $base === '\\') { $base = ''; }
    return $scheme . '://' . $host . $base;
}

function neighbor_url_safe(string $url): bool
{
    if ($url === '' || strlen($url) > 2048 || preg_match('/[\x00-\x20\x7f]/', $url)) {
        return false;
    }
    $p = @parse_url($url);
    if (!is_array($p) || empty($p['scheme']) || empty($p['host'])) {
        return false;
    }
    $scheme = strtolower((string) $p['scheme']);
    if ($scheme !== 'http' && $scheme !== 'https') { return false; }
    if (isset($p['user']) || isset($p['pass'])) { return false; }
    if (cfg('neighbor_allow_local', false)) { return true; }
    if (isset($p['port']) && !in_array((int) $p['port'], [80, 443], true)) { return false; }
    $host = trim((string) $p['host'], '[]');
    if ($host === '' || strcasecmp($host, 'localhost') === 0) { return false; }
    $flags = FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE;
    if (filter_var($host, FILTER_VALIDATE_IP)) {
        return filter_var($host, FILTER_VALIDATE_IP, $flags) !== false;
    }
    $ips = [];
    $v4 = @gethostbynamel($host);
    if (is_array($v4)) { $ips = array_merge($ips, $v4); }
    if (function_exists('dns_get_record') && defined('DNS_AAAA')) {
        $v6 = @dns_get_record($host, DNS_AAAA);
        if (is_array($v6)) {
            foreach ($v6 as $rec) {
                if (!empty($rec['ipv6'])) { $ips[] = (string) $rec['ipv6']; }
            }
        }
    }
    if (!$ips) { return false; }
    foreach ($ips as $ip) {
        if (filter_var($ip, FILTER_VALIDATE_IP, $flags) === false) {
            return false;
        }
    }
    return true;
}

function neighbor_http_request(string $method, string $url, ?array $jsonBody = null, int $maxRedirects = 3): array
{
    $curUrl = $url;
    for ($hop = 0; $hop <= $maxRedirects; $hop++) {
        if (!neighbor_url_safe($curUrl)) {
            return [0, '', '', $curUrl];
        }
        $payload = $jsonBody === null ? null : json_encode($jsonBody, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $code = 0;
        $body = '';
        $ctype = '';
        $location = '';
        if (function_exists('curl_init')) {
            $ch = curl_init($curUrl);
            $headers = ['Accept: application/json, application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9'];
            if ($payload !== null) {
                $headers[] = 'Content-Type: application/json; charset=UTF-8';
            }
            $overflow = false;
            curl_setopt_array($ch, [
                CURLOPT_CUSTOMREQUEST => $method,
                CURLOPT_RETURNTRANSFER => false,
                CURLOPT_FOLLOWLOCATION => false,
                CURLOPT_CONNECTTIMEOUT => 5,
                CURLOPT_TIMEOUT => 8,
                CURLOPT_USERAGENT => 'WakkuHome/1.1',
                CURLOPT_HTTPHEADER => $headers,
                CURLOPT_HEADERFUNCTION => function ($ch, $line) use (&$ctype, &$location) {
                    $parts = explode(':', $line, 2);
                    if (count($parts) === 2) {
                        $k = strtolower(trim($parts[0]));
                        $v = trim($parts[1]);
                        if ($k === 'content-type') { $ctype = $v; }
                        elseif ($k === 'location') { $location = $v; }
                    }
                    return strlen($line);
                },
                CURLOPT_WRITEFUNCTION => function ($ch, $chunk) use (&$body, &$overflow) {
                    if (strlen($body) + strlen($chunk) > NEIGHBOR_HTTP_MAX_BYTES) {
                        $overflow = true;
                        return 0;
                    }
                    $body .= $chunk;
                    return strlen($chunk);
                },
            ]);
            if ($payload !== null) {
                curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
            }
            curl_exec($ch);
            $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            if ($overflow) { return [0, '', '', $curUrl]; }
        } elseif (ini_get('allow_url_fopen')) {
            $hdr = "User-Agent: WakkuHome/1.1\r\nAccept: application/json, application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9\r\n";
            if ($payload !== null) { $hdr .= "Content-Type: application/json; charset=UTF-8\r\n"; }
            $ctx = stream_context_create(['http' => [
                'method' => $method, 'timeout' => 8, 'follow_location' => 0, 'ignore_errors' => true,
                'header' => $hdr, 'content' => $payload ?? '',
            ]]);
            $raw = @file_get_contents($curUrl, false, $ctx, 0, NEIGHBOR_HTTP_MAX_BYTES + 1);
            if (is_string($raw) && strlen($raw) <= NEIGHBOR_HTTP_MAX_BYTES) {
                $body = $raw;
            }
            foreach ($http_response_header ?? [] as $h) {
                if (preg_match('#^HTTP/\S+\s+(\d{3})#i', $h, $m)) { $code = (int) $m[1]; }
                elseif (stripos($h, 'content-type:') === 0) { $ctype = trim(substr($h, 13)); }
                elseif (stripos($h, 'location:') === 0) { $location = trim(substr($h, 9)); }
            }
        }
        if ($method === 'GET' && $code >= 300 && $code < 400 && $location !== '' && $hop < $maxRedirects) {
            $next = neighbor_resolve_url($location, $curUrl);
            if ($next !== '') { $curUrl = $next; continue; }
        }
        return [$code, $body, $ctype, $curUrl];
    }
    return [0, '', '', $curUrl];
}

// ------------------------------------------------------------------ 배너 중복 방지 연결 & N 뱃지
function neighbor_find_matching_banner(PDO $pdo, string $siteUrl): ?int
{
    $key = neighbor_site_key($siteUrl);
    foreach ($pdo->query('SELECT id, site_url FROM home_banners ORDER BY id') as $row) {
        if (neighbor_site_key((string) $row['site_url']) === $key) {
            return (int) $row['id'];
        }
    }
    return null;
}

function neighbor_sync_banner(PDO $pdo, int $neighborId, bool $createIfMissing = false): array
{
    $st = $pdo->prepare('SELECT id, name, site_url, banner_url, banner_id FROM neighbors WHERE id = ?');
    $st->execute([$neighborId]);
    $row = $st->fetch();
    if (!$row) { return ['banner_id' => null, 'reused' => false, 'created' => false]; }

    if ($row['banner_id'] !== null) {
        $chk = $pdo->prepare('SELECT id FROM home_banners WHERE id = ?');
        $chk->execute([(int) $row['banner_id']]);
        if ($chk->fetchColumn()) {
            return ['banner_id' => (int) $row['banner_id'], 'reused' => true, 'created' => false];
        }
        $pdo->prepare('UPDATE neighbors SET banner_id = NULL WHERE id = ?')->execute([$neighborId]);
    }

    $existing = neighbor_find_matching_banner($pdo, (string) $row['site_url']);
    if ($existing !== null) {
        $pdo->prepare('UPDATE neighbors SET banner_id = ? WHERE id = ?')->execute([$existing, $neighborId]);
        return ['banner_id' => $existing, 'reused' => true, 'created' => false];
    }

    $bannerUrl = trim((string) $row['banner_url']);
    if ($createIfMissing && $bannerUrl !== '' && preg_match('#^https?://#i', $bannerUrl)) {
        $name = mb_substr(trim((string) $row['name']) ?: '이웃', 0, 80, 'UTF-8');
        $site = mb_substr(trim((string) $row['site_url']), 0, 2048, 'UTF-8');
        $pdo->prepare('INSERT INTO home_banners (name, image_url, site_url) VALUES (?, ?, ?)')->execute([$name, $bannerUrl, $site]);
        $newId = (int) $pdo->lastInsertId();
        $pdo->prepare('UPDATE neighbors SET banner_id = ? WHERE id = ?')->execute([$newId, $neighborId]);
        return ['banner_id' => $newId, 'reused' => false, 'created' => true];
    }

    return ['banner_id' => null, 'reused' => false, 'created' => false];
}

function neighbor_link_new_banner(PDO $pdo, int $bannerId, string $siteUrl): void
{
    try {
        neighbor_ensure_tables($pdo);
        $key = neighbor_site_key($siteUrl);
        $pdo->prepare('UPDATE neighbors SET banner_id = ? WHERE site_key = ? AND banner_id IS NULL')
            ->execute([$bannerId, $key]);
    } catch (Throwable $e) {
        error_log('[neighbor] link_new_banner: ' . $e->getMessage());
    }
}

function neighbor_enrich_banners(array $banners): array
{
    if (!$banners) { return $banners; }
    $pdo = db();
    try {
        $rows = $pdo->query("SELECT n.id, n.site_key, n.banner_id,
            (SELECT MAX(p.published_at) FROM neighbor_posts p WHERE p.neighbor_id = n.id) AS latest_post_at
            FROM neighbors n WHERE n.status = 'active'")->fetchAll();
    } catch (Throwable $e) {
        error_log('[neighbor] enrich_banners: ' . $e->getMessage());
        $rows = [];
    }
    if (!$rows) {
        foreach ($banners as &$b) {
            $b['is_neighbor'] = false;
            $b['has_new'] = false;
            $b['neighbor_id'] = null;
            $b['latest_post_at'] = '';
        }
        unset($b);
        return $banners;
    }
    $byBannerId = [];
    $bySiteKey = [];
    foreach ($rows as $r) {
        if ($r['banner_id'] !== null) { $byBannerId[(int) $r['banner_id']] = $r; }
        $bySiteKey[(string) $r['site_key']] = $r;
    }
    $cutoff = date('Y-m-d H:i:s', time() - NEIGHBOR_NEW_HOURS * 3600);
    foreach ($banners as &$b) {
        $match = $byBannerId[(int) ($b['id'] ?? 0)] ?? ($bySiteKey[neighbor_site_key((string) ($b['site_url'] ?? ''))] ?? null);
        if ($match) {
            $latest = (string) ($match['latest_post_at'] ?? '');
            $b['is_neighbor'] = true;
            $b['has_new'] = $latest !== '' && $latest >= $cutoff;
            $b['neighbor_id'] = (int) $match['id'];
            $b['latest_post_at'] = $latest;
        } else {
            $b['is_neighbor'] = false;
            $b['has_new'] = false;
            $b['neighbor_id'] = null;
            $b['latest_post_at'] = '';
        }
    }
    unset($b);
    return $banners;
}

// ------------------------------------------------------------------ 내 피드 발행 + 외부 피드 파싱
function route_feed(): void
{
    $selfUrl = rtrim(neighbor_self_url(), '/');
    $pdo = db();
    if (function_exists('member_ensure_tables')) { member_ensure_tables($pdo); }
    $st = $pdo->query("SELECT p.id, p.title, p.spoiler, p.created_at, b.slug AS board_slug, b.title AS board_title
        FROM posts p JOIN boards b ON b.id = p.board_id
        WHERE b.enabled = 1 AND b.show_recent = 1 AND b.type = 'board' AND COALESCE(b.read_policy, 'public') = 'public'
        ORDER BY p.created_at DESC, p.id DESC LIMIT " . NEIGHBOR_MAX_POSTS);
    $posts = [];
    foreach ($st->fetchAll() as $row) {
        $title = !empty($row['spoiler']) ? (string) preg_replace('/\S/u', '■', (string) $row['title']) : (string) $row['title'];
        $posts[] = [
            'uid' => 'post-' . (int) $row['id'],
            'board_title' => (string) $row['board_title'],
            'title' => $title,
            'url' => $selfUrl . '/board/?board=' . rawurlencode((string) $row['board_slug']) . '#/post/' . (int) $row['id'],
            'published_at' => (string) $row['created_at'],
        ];
    }
    $own = home_setting('home_own_banner');
    $site = site_settings();
    ok([
        'wakku_feed' => 1,
        'site' => [
            'title' => (string) ($site['title'] ?? 'WAKKU HOME'),
            'url' => $selfUrl,
            'banner_url' => (string) ($own['image_url'] ?? ''),
            'version' => function_exists('app_version') ? app_version() : '',
        ],
        'posts' => $posts,
    ]);
}

function neighbor_norm_date(string $raw): string
{
    $raw = trim($raw);
    if ($raw === '') { return ''; }
    if (preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/D', $raw)) { return $raw; }
    $ts = @strtotime($raw);
    if ($ts === false) { return ''; }
    $dt = (new DateTimeImmutable('@' . $ts))->setTimezone(new DateTimeZone('Asia/Seoul'));
    return $dt->format('Y-m-d H:i:s');
}

function neighbor_parse_wakku_feed(array $json, string $fallbackSiteUrl): ?array
{
    if (empty($json['success']) || !is_array($json['data'] ?? null) || (int) ($json['data']['wakku_feed'] ?? 0) !== 1) {
        return null;
    }
    $d = $json['data'];
    $site = is_array($d['site'] ?? null) ? $d['site'] : [];
    $siteUrl = trim((string) ($site['url'] ?? ''));
    if (!preg_match('#^https?://#i', $siteUrl)) { $siteUrl = $fallbackSiteUrl; }
    $bannerUrl = trim((string) ($site['banner_url'] ?? ''));
    if ($bannerUrl !== '' && !preg_match('#^https?://#i', $bannerUrl)) { $bannerUrl = ''; }
    $posts = [];
    foreach (array_slice(is_array($d['posts'] ?? null) ? $d['posts'] : [], 0, NEIGHBOR_MAX_POSTS) as $p) {
        if (!is_array($p)) { continue; }
        $title = trim((string) ($p['title'] ?? ''));
        $url = trim((string) ($p['url'] ?? ''));
        if ($title === '' || !preg_match('#^https?://#i', $url)) { continue; }
        $uid = trim((string) ($p['uid'] ?? $url));
        $pub = neighbor_norm_date((string) ($p['published_at'] ?? '')) ?: date('Y-m-d H:i:s');
        $posts[] = [
            'post_uid' => hash('sha256', $uid),
            'board_title' => mb_substr(trim((string) ($p['board_title'] ?? '')), 0, 80, 'UTF-8'),
            'title' => mb_substr($title, 0, 200, 'UTF-8'),
            'url' => mb_substr($url, 0, 2048, 'UTF-8'),
            'published_at' => $pub,
        ];
    }
    usort($posts, static function ($a, $b) { return strcmp($b['published_at'], $a['published_at']); });
    return [
        'kind' => 'wakku',
        'name' => mb_substr(trim((string) ($site['title'] ?? '')) ?: 'WAKKU HOME', 0, 80, 'UTF-8'),
        'site_url' => mb_substr(rtrim($siteUrl, '/'), 0, 2048, 'UTF-8'),
        'banner_url' => mb_substr($bannerUrl, 0, 2048, 'UTF-8'),
        'posts' => array_slice($posts, 0, NEIGHBOR_MAX_POSTS),
    ];
}

function neighbor_xml_child_text(DOMElement $el, string $name): string
{
    foreach ($el->childNodes as $c) {
        if ($c instanceof DOMElement && strtolower((string) $c->localName) === $name) {
            return trim($c->textContent);
        }
    }
    return '';
}

function neighbor_parse_rss_xml(string $xml, string $feedUrl): ?array
{
    $xml = preg_replace('/^\xEF\xBB\xBF/', '', trim($xml));
    if (!is_string($xml) || $xml === '' || !preg_match('/<(rss|feed|rdf:RDF)\b/i', substr($xml, 0, 1024))) {
        return null;
    }
    if (!class_exists('DOMDocument')) { return null; }
    $dom = new DOMDocument();
    $prev = libxml_use_internal_errors(true);
    $ok = @$dom->loadXML($xml, LIBXML_NONET | LIBXML_NOCDATA);
    libxml_clear_errors();
    libxml_use_internal_errors($prev);
    if (!$ok || !$dom->documentElement) { return null; }

    $rootName = strtolower((string) $dom->documentElement->localName);
    $siteTitle = '';
    $siteLink = '';
    $posts = [];
    $now = date('Y-m-d H:i:s');

    if ($rootName === 'rss' || $rootName === 'rdf') {
        $channels = $dom->getElementsByTagName('channel');
        $ch = $channels->length > 0 ? $channels->item(0) : null;
        if ($ch instanceof DOMElement) {
            $siteTitle = neighbor_xml_child_text($ch, 'title');
            $siteLink = neighbor_xml_child_text($ch, 'link');
        }
        foreach ($dom->getElementsByTagName('item') as $item) {
            if (!($item instanceof DOMElement)) { continue; }
            $title = html_entity_decode(strip_tags(neighbor_xml_child_text($item, 'title')), ENT_QUOTES | ENT_HTML5, 'UTF-8');
            $link = neighbor_xml_child_text($item, 'link');
            if ($link !== '' && !preg_match('#^https?://#i', $link)) { $link = neighbor_resolve_url($link, $feedUrl); }
            $guid = neighbor_xml_child_text($item, 'guid') ?: $link;
            $rawDate = neighbor_xml_child_text($item, 'pubdate');
            if ($rawDate === '') {
                foreach ($item->childNodes as $c) {
                    if ($c instanceof DOMElement && strtolower((string) $c->localName) === 'date') {
                        $rawDate = trim($c->textContent); break;
                    }
                }
            }
            $cat = neighbor_xml_child_text($item, 'category');
            if ($title === '' || !preg_match('#^https?://#i', $link)) { continue; }
            $posts[] = [
                'post_uid' => hash('sha256', $guid),
                'board_title' => mb_substr($cat, 0, 80, 'UTF-8'),
                'title' => mb_substr(trim($title), 0, 200, 'UTF-8'),
                'url' => mb_substr($link, 0, 2048, 'UTF-8'),
                'published_at' => neighbor_norm_date($rawDate) ?: $now,
            ];
        }
    } elseif ($rootName === 'feed') {
        $siteTitle = neighbor_xml_child_text($dom->documentElement, 'title');
        foreach ($dom->documentElement->childNodes as $c) {
            if ($c instanceof DOMElement && strtolower((string) $c->localName) === 'link') {
                $rel = strtolower((string) $c->getAttribute('rel'));
                $href = trim((string) $c->getAttribute('href'));
                if ($href !== '' && ($rel === '' || $rel === 'alternate')) {
                    $siteLink = neighbor_resolve_url($href, $feedUrl); break;
                }
            }
        }
        foreach ($dom->getElementsByTagName('entry') as $entry) {
            if (!($entry instanceof DOMElement)) { continue; }
            $title = html_entity_decode(strip_tags(neighbor_xml_child_text($entry, 'title')), ENT_QUOTES | ENT_HTML5, 'UTF-8');
            $link = '';
            foreach ($entry->childNodes as $c) {
                if ($c instanceof DOMElement && strtolower((string) $c->localName) === 'link') {
                    $rel = strtolower((string) $c->getAttribute('rel'));
                    $href = trim((string) $c->getAttribute('href'));
                    if ($href !== '' && ($rel === '' || $rel === 'alternate')) {
                        $link = neighbor_resolve_url($href, $feedUrl); break;
                    }
                }
            }
            $uid = neighbor_xml_child_text($entry, 'id') ?: $link;
            $rawDate = neighbor_xml_child_text($entry, 'published') ?: neighbor_xml_child_text($entry, 'updated');
            $cat = '';
            foreach ($entry->childNodes as $c) {
                if ($c instanceof DOMElement && strtolower((string) $c->localName) === 'category') {
                    $cat = trim((string) ($c->getAttribute('label') ?: $c->getAttribute('term') ?: $c->textContent));
                    if ($cat !== '') { break; }
                }
            }
            if ($title === '' || !preg_match('#^https?://#i', $link)) { continue; }
            $posts[] = [
                'post_uid' => hash('sha256', $uid),
                'board_title' => mb_substr($cat, 0, 80, 'UTF-8'),
                'title' => mb_substr(trim($title), 0, 200, 'UTF-8'),
                'url' => mb_substr($link, 0, 2048, 'UTF-8'),
                'published_at' => neighbor_norm_date($rawDate) ?: $now,
            ];
        }
    } else {
        return null;
    }

    usort($posts, static function ($a, $b) { return strcmp($b['published_at'], $a['published_at']); });
    $siteLink = preg_match('#^https?://#i', $siteLink) ? rtrim($siteLink, '/') : '';
    return [
        'kind' => 'rss',
        'name' => mb_substr(trim($siteTitle) ?: (string) (parse_url($feedUrl, PHP_URL_HOST) ?: '블로그'), 0, 80, 'UTF-8'),
        'site_url' => mb_substr($siteLink, 0, 2048, 'UTF-8'),
        'banner_url' => '',
        'posts' => array_slice($posts, 0, NEIGHBOR_MAX_POSTS),
    ];
}

function neighbor_html_feed_links(string $html, string $baseUrl): array
{
    $out = [];
    if (!class_exists('DOMDocument') || trim($html) === '') { return $out; }
    $dom = new DOMDocument();
    $prev = libxml_use_internal_errors(true);
    @$dom->loadHTML('<?xml encoding="UTF-8">' . substr($html, 0, 262144), LIBXML_NONET);
    libxml_clear_errors();
    libxml_use_internal_errors($prev);
    foreach ($dom->getElementsByTagName('link') as $link) {
        if (!($link instanceof DOMElement)) { continue; }
        $rel = preg_split('/\s+/', strtolower((string) $link->getAttribute('rel')));
        $type = strtolower(trim((string) $link->getAttribute('type')));
        $href = trim((string) $link->getAttribute('href'));
        if ($href !== '' && in_array('alternate', $rel, true) &&
            (strpos($type, 'rss') !== false || strpos($type, 'atom') !== false || strpos($type, 'xml') !== false)) {
            $abs = neighbor_resolve_url($href, $baseUrl);
            if ($abs !== '') { $out[] = $abs; }
        }
    }
    return array_values(array_unique($out));
}

function neighbor_html_title(string $html): string
{
    if (preg_match('#<title[^>]*>(.*?)</title>#is', substr($html, 0, 65536), $m)) {
        return mb_substr(trim(html_entity_decode(strip_tags($m[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8')), 0, 80, 'UTF-8');
    }
    return '';
}

function neighbor_discover(string $inputUrl): array
{
    $base = neighbor_base_url($inputUrl);
    $looksFeed = (bool) preg_match('#\.(xml|rss|atom)(\?.*)?$|/(rss|feed|atom)/?$#i', $inputUrl);

    if (!$looksFeed) {
        $probeUrl = $base . '/api/index.php?r=feed';
        list($code, $body) = neighbor_http_request('GET', $probeUrl);
        if ($code === 200 && $body !== '') {
            $j = json_decode($body, true);
            $parsed = is_array($j) ? neighbor_parse_wakku_feed($j, $base) : null;
            if ($parsed !== null) {
                $parsed['feed_url'] = $probeUrl;
                $parsed['site_url'] = $base;
                return $parsed;
            }
        }
    }

    // 네이버 블로그 편의 매핑: blog.naver.com/<id> → rss.blog.naver.com/<id>.xml
    $p = @parse_url($inputUrl);
    $host = strtolower((string) ($p['host'] ?? ''));
    $path = (string) ($p['path'] ?? '');
    if (in_array($host, ['blog.naver.com', 'm.blog.naver.com'], true) && preg_match('#^/([A-Za-z0-9._-]+)(?:/|$)#', $path, $m)) {
        $naverRss = 'https://rss.blog.naver.com/' . $m[1] . '.xml';
        list($nc, $nb) = neighbor_http_request('GET', $naverRss);
        if ($nc === 200 && $nb !== '') {
            $parsed = neighbor_parse_rss_xml($nb, $naverRss);
            if ($parsed !== null) {
                $parsed['feed_url'] = $naverRss;
                $parsed['site_url'] = 'https://blog.naver.com/' . $m[1];
                return $parsed;
            }
        }
    }

    list($code, $body, , $finalUrl) = neighbor_http_request('GET', $inputUrl);
    if ($code >= 200 && $code < 300 && $body !== '') {
        // 혹시 직접 WAKKU 피드 URL을 넣은 경우
        $j = json_decode($body, true);
        if (is_array($j)) {
            $w = neighbor_parse_wakku_feed($j, $base);
            if ($w !== null) {
                $w['feed_url'] = $finalUrl;
                return $w;
            }
        }
        $rss = neighbor_parse_rss_xml($body, $finalUrl);
        if ($rss !== null) {
            $rss['feed_url'] = $finalUrl;
            if ($rss['site_url'] === '') {
                $fp = @parse_url($finalUrl);
                $rss['site_url'] = (!empty($fp['scheme']) && !empty($fp['host'])) ? ($fp['scheme'] . '://' . $fp['host']) : $base;
            }
            return $rss;
        }
        $candidates = neighbor_html_feed_links($body, $finalUrl);
        if (!$candidates && substr($host, -12) === '.tistory.com') {
            $candidates[] = $base . '/rss';
        }
        $htmlTitle = neighbor_html_title($body);
        foreach (array_slice($candidates, 0, 3) as $feedUrl) {
            list($fc, $fb, , $ffinal) = neighbor_http_request('GET', $feedUrl);
            if ($fc >= 200 && $fc < 300 && $fb !== '') {
                $parsed = neighbor_parse_rss_xml($fb, $ffinal);
                if ($parsed !== null) {
                    $parsed['feed_url'] = $ffinal;
                    $parsed['site_url'] = neighbor_base_url($finalUrl);
                    if ($parsed['name'] === '' && $htmlTitle !== '') { $parsed['name'] = $htmlTitle; }
                    return $parsed;
                }
            }
        }
    }

    fail('WAKKU 홈페이지 또는 RSS/Atom 피드를 찾을 수 없어요. RSS 주소를 직접 입력해 보세요.');
}

function neighbor_store_posts(PDO $pdo, int $neighborId, array $posts): int
{
    $now = time();
    $posts = array_slice($posts, 0, NEIGHBOR_MAX_POSTS);
    $del = $pdo->prepare('DELETE FROM neighbor_posts WHERE neighbor_id = ? AND post_uid = ?');
    $ins = $pdo->prepare('INSERT INTO neighbor_posts (neighbor_id, post_uid, board_title, title, url, published_at, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
    foreach ($posts as $p) {
        $del->execute([$neighborId, $p['post_uid']]);
        $ins->execute([$neighborId, $p['post_uid'], $p['board_title'], $p['title'], $p['url'], $p['published_at'], $now]);
    }
    $keep = $pdo->prepare('SELECT id FROM neighbor_posts WHERE neighbor_id = ? ORDER BY published_at DESC, id DESC LIMIT ' . NEIGHBOR_MAX_POSTS);
    $keep->execute([$neighborId]);
    $keepIds = array_map('intval', $keep->fetchAll(PDO::FETCH_COLUMN));
    if ($keepIds) {
        $in = implode(',', array_fill(0, count($keepIds), '?'));
        $prune = $pdo->prepare("DELETE FROM neighbor_posts WHERE neighbor_id = ? AND id NOT IN ($in)");
        $prune->execute(array_merge([$neighborId], $keepIds));
    }
    $pdo->prepare("UPDATE neighbors SET last_fetched_at = ?, last_error = '' WHERE id = ?")->execute([$now, $neighborId]);
    return count($posts);
}

function neighbor_fetch_one(PDO $pdo, array $neighbor): bool
{
    $id = (int) $neighbor['id'];
    $feedUrl = trim((string) ($neighbor['feed_url'] ?? ''));
    if ($feedUrl === '') {
        $pdo->prepare('UPDATE neighbors SET last_fetched_at = ?, last_error = ? WHERE id = ?')
            ->execute([time(), '피드 주소가 없어요.', $id]);
        return false;
    }
    list($code, $body) = neighbor_http_request('GET', $feedUrl);
    if ($code < 200 || $code >= 300 || $body === '') {
        $pdo->prepare('UPDATE neighbors SET last_fetched_at = ?, last_error = ? WHERE id = ?')
            ->execute([time(), '피드를 불러오지 못했어요. (HTTP ' . $code . ')', $id]);
        return false;
    }
    $parsed = null;
    if ($neighbor['kind'] === 'wakku') {
        $j = json_decode($body, true);
        if (is_array($j)) { $parsed = neighbor_parse_wakku_feed($j, (string) $neighbor['site_url']); }
    } else {
        $parsed = neighbor_parse_rss_xml($body, $feedUrl);
    }
    if ($parsed === null) {
        $pdo->prepare('UPDATE neighbors SET last_fetched_at = ?, last_error = ? WHERE id = ?')
            ->execute([time(), '피드 형식을 해석하지 못했어요.', $id]);
        return false;
    }
    if ($neighbor['kind'] === 'wakku' && !empty($parsed['banner_url']) && $parsed['banner_url'] !== $neighbor['banner_url']) {
        $pdo->prepare('UPDATE neighbors SET banner_url = ? WHERE id = ?')->execute([$parsed['banner_url'], $id]);
    }
    neighbor_store_posts($pdo, $id, $parsed['posts']);
    return true;
}

// ------------------------------------------------------------------ WAKKU↔WAKKU 상호 신청/검증
function neighbor_rate_limit(int $limit = 10): void
{
    $pdo = db();
    neighbor_ensure_tables($pdo);
    $now = time();
    $ip = hash_hmac('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? ''), (string) cfg('admin_hash', ''));
    $pdo->prepare('DELETE FROM neighbor_rate WHERE at < ?')->execute([$now - 600]);
    $insert = starts_with((string) cfg('db_dsn'), 'sqlite:') ? 'INSERT OR IGNORE' : 'INSERT IGNORE';
    $pdo->prepare("$insert INTO neighbor_rate (ip_hash, hits, at) VALUES (?, 0, ?)")->execute([$ip, $now]);
    $st = $pdo->prepare('UPDATE neighbor_rate SET hits = hits + 1 WHERE ip_hash = ? AND hits < ?');
    $st->execute([$ip, $limit]);
    if ($st->rowCount() !== 1) {
        fail('요청이 너무 많아요. 잠시 후 다시 시도해 주세요.', 429);
    }
}

function route_neighbor_verify(): void
{
    $token = (string) ($_GET['token'] ?? '');
    if (!preg_match('/^[a-f0-9]{32}$/D', $token)) {
        fail('확인할 신청이 없어요.', 404);
    }
    $pdo = db();
    neighbor_ensure_tables($pdo);
    $st = $pdo->prepare("SELECT id FROM neighbors WHERE status = 'pending_out' AND remote_token = ?");
    $st->execute([$token]);
    if (!$st->fetchColumn()) {
        fail('확인할 신청이 없어요.', 404);
    }
    ok(['valid' => true, 'site_url' => neighbor_self_url()]);
}

function route_neighbor_inbox(): void
{
    neighbor_rate_limit(10);
    $in = json_body(65536);
    $siteUrl = neighbor_clean_url($in['site_url'] ?? '', '신청 사이트 주소');
    if (neighbor_site_key($siteUrl) === neighbor_site_key(neighbor_self_url())) {
        fail('자기 자신에게는 신청할 수 없어요.');
    }
    $token = (string) ($in['token'] ?? '');
    if (!preg_match('/^[a-f0-9]{32}$/D', $token)) {
        fail('신청 토큰이 올바르지 않아요.');
    }
    $name = trim((string) ($in['name'] ?? ''));
    if ($name === '') { $name = (string) (parse_url($siteUrl, PHP_URL_HOST) ?: '이웃'); }
    $name = mb_substr($name, 0, 80, 'UTF-8');
    $bannerUrl = '';
    if (!empty($in['banner_url'])) {
        $bannerUrl = neighbor_clean_url($in['banner_url'], '배너 이미지 주소');
    }
    $msg = mb_substr(trim((string) ($in['message'] ?? '')), 0, 300, 'UTF-8');

    // 역검증: 신청자가 적어낸 사이트가 실제로 이 토큰을 발급했는지 확인
    $remoteBase = neighbor_base_url($siteUrl);
    list($vc, $vb) = neighbor_http_request('GET', $remoteBase . '/api/index.php?r=neighbor_verify&token=' . rawurlencode($token));
    $vj = $vc === 200 ? json_decode($vb, true) : null;
    if (!is_array($vj) || empty($vj['success']) || empty($vj['data']['valid'])) {
        fail('신청한 사이트의 진위 확인에 실패했어요.', 403);
    }

    $pdo = db();
    neighbor_ensure_tables($pdo);
    $key = neighbor_site_key($siteUrl);
    $feedUrl = $remoteBase . '/api/index.php?r=feed';
    $st = $pdo->prepare('SELECT id, status FROM neighbors WHERE site_key = ?');
    $st->execute([$key]);
    $existing = $st->fetch();

    if ($existing) {
        $id = (int) $existing['id'];
        if ($existing['status'] === 'active') {
            ok(['status' => 'active']);
        }
        if ($existing['status'] === 'pending_out') {
            $pdo->prepare("UPDATE neighbors SET status = 'active', name = ?, banner_url = CASE WHEN ? <> '' THEN ? ELSE banner_url END, feed_url = ?, remote_token = '' WHERE id = ?")
                ->execute([$name, $bannerUrl, $bannerUrl, $feedUrl, $id]);
            neighbor_sync_banner($pdo, $id, false);
            ok(['status' => 'active']);
        }
        $pdo->prepare("UPDATE neighbors SET name = ?, site_url = ?, feed_url = ?, banner_url = ?, message = ?, remote_token = ? WHERE id = ?")
            ->execute([$name, $remoteBase, $feedUrl, $bannerUrl, $msg, $token, $id]);
        ok(['status' => 'pending']);
    }

    $pdo->prepare("INSERT INTO neighbors (name, site_url, site_key, feed_url, banner_url, kind, status, message, remote_token, created_at) VALUES (?, ?, ?, ?, ?, 'wakku', 'pending_in', ?, ?, ?)")
        ->execute([$name, $remoteBase, $key, $feedUrl, $bannerUrl, $msg, $token, date('Y-m-d H:i:s')]);
    $id = (int) $pdo->lastInsertId();
    neighbor_sync_banner($pdo, $id, false);
    ok(['status' => 'pending']);
}

function route_neighbor_confirm(): void
{
    neighbor_rate_limit(10);
    $in = json_body(65536);
    $siteUrl = neighbor_clean_url($in['site_url'] ?? '', '사이트 주소');
    $token = (string) ($in['token'] ?? '');
    if (!preg_match('/^[a-f0-9]{32}$/D', $token)) {
        fail('확인 토큰이 올바르지 않아요.');
    }
    $pdo = db();
    neighbor_ensure_tables($pdo);
    $key = neighbor_site_key($siteUrl);
    $st = $pdo->prepare("SELECT * FROM neighbors WHERE site_key = ? AND status = 'pending_out'");
    $st->execute([$key]);
    $row = $st->fetch();
    if (!$row || (string) $row['remote_token'] === '' || !hash_equals((string) $row['remote_token'], $token)) {
        fail('대기 중인 이웃 신청을 찾을 수 없어요.', 403);
    }
    $id = (int) $row['id'];
    $name = trim((string) ($in['name'] ?? ''));
    $name = $name !== '' ? mb_substr($name, 0, 80, 'UTF-8') : (string) $row['name'];
    $bannerUrl = !empty($in['banner_url']) ? neighbor_clean_url($in['banner_url'], '배너 주소') : (string) $row['banner_url'];
    $pdo->prepare("UPDATE neighbors SET status = 'active', name = ?, banner_url = ?, remote_token = '' WHERE id = ?")
        ->execute([$name, $bannerUrl, $id]);
    neighbor_sync_banner($pdo, $id, false);
    $row['name'] = $name;
    $row['banner_url'] = $bannerUrl;
    neighbor_fetch_one($pdo, $row);
    ok(['status' => 'active']);
}

// ------------------------------------------------------------------ 관리자 전용 이웃 관리 · 새글 피드
function route_neighbors(): void
{
    admin_read();
    $pdo = db();
    neighbor_ensure_tables($pdo);
    $neighbors = $pdo->query("SELECT n.id, n.name, n.site_url, n.feed_url, n.banner_url, n.kind, n.status, n.message, n.banner_id, n.last_fetched_at, n.last_error, n.created_at,
        b.image_url AS linked_banner_image, b.name AS linked_banner_name
        FROM neighbors n LEFT JOIN home_banners b ON b.id = n.banner_id
        ORDER BY CASE n.status WHEN 'pending_in' THEN 0 WHEN 'pending_out' THEN 1 ELSE 2 END, n.id DESC")->fetchAll();
    $staleBefore = time() - NEIGHBOR_FEED_TTL;
    $pendingIn = 0;
    $staleCount = 0;
    foreach ($neighbors as &$n) {
        $n['id'] = (int) $n['id'];
        $n['banner_id'] = $n['banner_id'] !== null ? (int) $n['banner_id'] : null;
        $n['last_fetched_at'] = (int) $n['last_fetched_at'];
        if ($n['status'] === 'pending_in') { $pendingIn++; }
        if ($n['status'] === 'active' && $n['last_fetched_at'] < $staleBefore) { $staleCount++; }
    }
    unset($n);

    $posts = $pdo->query("SELECT p.id, p.neighbor_id, p.board_title, p.title, p.url, p.published_at, n.name AS neighbor_name, n.site_url AS neighbor_url, n.kind AS neighbor_kind
        FROM neighbor_posts p JOIN neighbors n ON n.id = p.neighbor_id
        WHERE n.status = 'active'
        ORDER BY p.published_at DESC, p.id DESC LIMIT 200")->fetchAll();
    foreach ($posts as &$p) {
        $p['id'] = (int) $p['id'];
        $p['neighbor_id'] = (int) $p['neighbor_id'];
    }
    unset($p);

    $seen = $pdo->query("SELECT value FROM settings WHERE name = 'neighbor_feed_seen_at'")->fetchColumn();
    ok([
        'neighbors' => $neighbors,
        'posts' => $posts,
        'pending_in_count' => $pendingIn,
        'stale_count' => $staleCount,
        'seen_at' => is_string($seen) ? $seen : '',
        'self_url' => neighbor_self_url(),
    ]);
}

function route_neighbor_add(): void
{
    require_admin();
    $in = json_body();
    $rawUrl = neighbor_clean_url($in['site_url'] ?? '', '사이트 주소');
    $selfUrl = neighbor_self_url();
    if (neighbor_site_key($rawUrl) === neighbor_site_key($selfUrl)) {
        fail('내 홈페이지에는 이웃 신청을 보낼 수 없어요.');
    }
    $pdo = db();
    neighbor_ensure_tables($pdo);
    $check = static function (string $u) use ($pdo): void {
        $st = $pdo->prepare('SELECT status FROM neighbors WHERE site_key = ?');
        $st->execute([neighbor_site_key($u)]);
        $s = $st->fetchColumn();
        if ($s === 'active') { fail('이미 이웃으로 등록된 사이트예요.', 409); }
        if ($s === 'pending_out') { fail('이미 이웃 신청을 보냈어요. 수락을 기다리고 있어요.', 409); }
        if ($s === 'pending_in') { fail('이미 이 사이트에서 보낸 신청이 도착해 있어요. 받은 신청에서 수락해 주세요.', 409); }
    };
    $check($rawUrl);

    $found = neighbor_discover($rawUrl);
    $siteUrl = $found['site_url'] !== '' ? neighbor_base_url($found['site_url']) : neighbor_base_url($rawUrl);
    if (neighbor_site_key($siteUrl) === neighbor_site_key($selfUrl)) {
        fail('내 홈페이지에는 이웃 신청을 보낼 수 없어요.');
    }
    $check($siteUrl);

    $customName = trim((string) ($in['name'] ?? ''));
    $name = mb_substr($customName !== '' ? $customName : ($found['name'] ?: '이웃'), 0, 80, 'UTF-8');
    $msg = mb_substr(trim((string) ($in['message'] ?? '')), 0, 300, 'UTF-8');
    $linkBanner = !array_key_exists('link_banner', $in) || !empty($in['link_banner']);
    $nowStr = date('Y-m-d H:i:s');
    $key = neighbor_site_key($siteUrl);
    $fallbackOneway = false;

    if ($found['kind'] === 'wakku') {
        $token = bin2hex(random_bytes(16));
        $pdo->prepare("INSERT INTO neighbors (name, site_url, site_key, feed_url, banner_url, kind, status, message, remote_token, created_at) VALUES (?, ?, ?, ?, ?, 'wakku', 'pending_out', ?, ?, ?)")
            ->execute([$name, $siteUrl, $key, $found['feed_url'], $found['banner_url'], $msg, $token, $nowStr]);
        $id = (int) $pdo->lastInsertId();

        $own = home_setting('home_own_banner');
        $site = site_settings();
        $reqPayload = [
            'site_url' => $selfUrl,
            'name' => (string) ($site['title'] ?? 'WAKKU HOME'),
            'banner_url' => (string) ($own['image_url'] ?? ''),
            'message' => $msg,
            'token' => $token,
        ];
        list($code, $body) = neighbor_http_request('POST', $siteUrl . '/api/index.php?r=neighbor_inbox', $reqPayload, 0);
        $res = json_decode($body, true);

        if ($code === 200 && is_array($res) && !empty($res['success'])) {
            $remoteStatus = (string) ($res['data']['status'] ?? 'pending');
            if ($remoteStatus === 'active') {
                $pdo->prepare("UPDATE neighbors SET status = 'active', remote_token = '' WHERE id = ?")->execute([$id]);
                neighbor_store_posts($pdo, $id, $found['posts']);
                $bInfo = neighbor_sync_banner($pdo, $id, $linkBanner);
                ok(['id' => $id, 'kind' => 'wakku', 'status' => 'active', 'banner_reused' => $bInfo['reused'], 'banner_created' => $bInfo['created']]);
            }
            $bInfo = neighbor_sync_banner($pdo, $id, false);
            ok(['id' => $id, 'kind' => 'wakku', 'status' => 'pending_out', 'banner_reused' => $bInfo['reused'], 'banner_created' => false]);
        }

        if ($code === 404) {
            // 구버전 WAKKU(이웃 신청 엔드포인트 없음) → 단방향 구독으로 자동 전환
            $pdo->prepare("UPDATE neighbors SET status = 'active', remote_token = '' WHERE id = ?")->execute([$id]);
            neighbor_store_posts($pdo, $id, $found['posts']);
            $bInfo = neighbor_sync_banner($pdo, $id, $linkBanner);
            $fallbackOneway = true;
            ok(['id' => $id, 'kind' => 'wakku', 'status' => 'active', 'fallback_oneway' => $fallbackOneway, 'banner_reused' => $bInfo['reused'], 'banner_created' => $bInfo['created']]);
        }

        $pdo->prepare('DELETE FROM neighbors WHERE id = ?')->execute([$id]);
        $errMsg = is_array($res) && !empty($res['error']) ? (string) $res['error'] : '상대 사이트에 이웃 신청을 보내지 못했어요. (HTTP ' . $code . ')';
        fail($errMsg, 502);
    }

    $pdo->prepare("INSERT INTO neighbors (name, site_url, site_key, feed_url, banner_url, kind, status, message, created_at) VALUES (?, ?, ?, ?, '', 'rss', 'active', ?, ?)")
        ->execute([$name, $siteUrl, $key, $found['feed_url'], $msg, $nowStr]);
    $id = (int) $pdo->lastInsertId();
    neighbor_store_posts($pdo, $id, $found['posts']);
    $bInfo = neighbor_sync_banner($pdo, $id, $linkBanner);
    ok(['id' => $id, 'kind' => 'rss', 'status' => 'active', 'banner_reused' => $bInfo['reused'], 'banner_created' => $bInfo['created']]);
}

function route_neighbor_accept(): void
{
    require_admin();
    $in = json_body();
    $id = (int) ($in['id'] ?? 0);
    $addBanner = !array_key_exists('add_banner', $in) || !empty($in['add_banner']);
    $pdo = db();
    neighbor_ensure_tables($pdo);
    $st = $pdo->prepare("SELECT * FROM neighbors WHERE id = ? AND status = 'pending_in'");
    $st->execute([$id]);
    $row = $st->fetch();
    if (!$row) { fail('받은 이웃 신청을 찾을 수 없어요.', 404); }

    $token = (string) $row['remote_token'];
    $pdo->prepare("UPDATE neighbors SET status = 'active', remote_token = '' WHERE id = ?")->execute([$id]);
    $bInfo = neighbor_sync_banner($pdo, $id, $addBanner);

    if ($token !== '' && $row['kind'] === 'wakku') {
        $own = home_setting('home_own_banner');
        $site = site_settings();
        neighbor_http_request('POST', neighbor_base_url((string) $row['site_url']) . '/api/index.php?r=neighbor_confirm', [
            'site_url' => neighbor_self_url(),
            'token' => $token,
            'name' => (string) ($site['title'] ?? 'WAKKU HOME'),
            'banner_url' => (string) ($own['image_url'] ?? ''),
        ], 0);
    }
    neighbor_fetch_one($pdo, $row);
    ok(['id' => $id, 'status' => 'active', 'banner_reused' => $bInfo['reused'], 'banner_created' => $bInfo['created']]);
}

function route_neighbor_reject(): void
{
    require_admin();
    $id = (int) (json_body()['id'] ?? 0);
    $pdo = db();
    neighbor_ensure_tables($pdo);
    $st = $pdo->prepare("DELETE FROM neighbors WHERE id = ? AND status IN ('pending_in', 'pending_out')");
    $st->execute([$id]);
    if (!$st->rowCount()) { fail('신청 내역을 찾을 수 없어요.', 404); }
    ok(['id' => $id]);
}

function route_neighbor_delete(): void
{
    require_admin();
    $id = (int) (json_body()['id'] ?? 0);
    $pdo = db();
    neighbor_ensure_tables($pdo);
    $st = $pdo->prepare('DELETE FROM neighbors WHERE id = ?');
    $st->execute([$id]);
    if (!$st->rowCount()) { fail('이웃을 찾을 수 없어요.', 404); }
    ok(['id' => $id]);
}

function route_neighbor_link_banner(): void
{
    require_admin();
    $in = json_body();
    $id = (int) ($in['id'] ?? 0);
    $pdo = db();
    neighbor_ensure_tables($pdo);
    $st = $pdo->prepare('SELECT * FROM neighbors WHERE id = ?');
    $st->execute([$id]);
    $row = $st->fetch();
    if (!$row) { fail('이웃을 찾을 수 없어요.', 404); }
    $bannerId = (int) ($in['banner_id'] ?? 0);
    if ($bannerId > 0) {
        $chk = $pdo->prepare('SELECT id FROM home_banners WHERE id = ?');
        $chk->execute([$bannerId]);
        if (!$chk->fetchColumn()) { fail('선택한 배너를 찾을 수 없어요.', 404); }
        $pdo->prepare('UPDATE neighbors SET banner_id = ? WHERE id = ?')->execute([$bannerId, $id]);
        ok(['banner_id' => $bannerId, 'reused' => true, 'created' => false]);
    }
    if (!empty($in['banner_url'])) {
        $bUrl = neighbor_clean_url($in['banner_url'], '배너 이미지 주소');
        $pdo->prepare('UPDATE neighbors SET banner_url = ? WHERE id = ?')->execute([$bUrl, $id]);
    }
    $bInfo = neighbor_sync_banner($pdo, $id, true);
    if ($bInfo['banner_id'] === null) {
        fail('배너 이미지 주소가 없어 추가하지 못했어요. 배너 이미지 주소를 입력해 주세요.');
    }
    ok($bInfo);
}

function route_neighbor_edit(): void
{
    require_admin();
    $in = json_body();
    $id = (int) ($in['id'] ?? 0);
    $pdo = db();
    neighbor_ensure_tables($pdo);
    $st = $pdo->prepare('SELECT * FROM neighbors WHERE id = ?');
    $st->execute([$id]);
    $row = $st->fetch();
    if (!$row) { fail('이웃을 찾을 수 없어요.', 404); }

    $name = trim((string) ($in['name'] ?? ''));
    if ($name === '' || mb_strlen($name, 'UTF-8') > 80) {
        fail('표시 이름은 1~80자로 입력해 주세요.');
    }
    $siteUrl = neighbor_base_url(neighbor_clean_url($in['site_url'] ?? '', '사이트 주소'));
    if (neighbor_site_key($siteUrl) === neighbor_site_key(neighbor_self_url())) {
        fail('내 홈페이지 주소는 이웃으로 등록할 수 없어요.');
    }
    $siteKey = neighbor_site_key($siteUrl);
    $dup = $pdo->prepare('SELECT id FROM neighbors WHERE site_key = ? AND id <> ?');
    $dup->execute([$siteKey, $id]);
    if ($dup->fetchColumn()) {
        fail('이미 같은 주소의 이웃이 등록되어 있어요.', 409);
    }

    $feedRaw = trim((string) ($in['feed_url'] ?? ''));
    $feedUrl = $feedRaw === '' ? '' : neighbor_clean_url($feedRaw, '피드 주소');
    $pdo->prepare('UPDATE neighbors SET name = ?, site_url = ?, site_key = ?, feed_url = ? WHERE id = ?')
        ->execute([$name, $siteUrl, $siteKey, $feedUrl, $id]);

    $bSel = (string) ($in['banner_id'] ?? '');
    $reused = false;
    $created = false;
    if ($bSel === '' || $bSel === 'none') {
        $pdo->prepare('UPDATE neighbors SET banner_id = NULL WHERE id = ?')->execute([$id]);
    } elseif ($bSel === 'new') {
        $bUrl = neighbor_clean_url($in['banner_url'] ?? '', '배너 이미지 주소');
        $pdo->prepare('UPDATE neighbors SET banner_url = ? WHERE id = ?')->execute([$bUrl, $id]);
        $bInfo = neighbor_sync_banner($pdo, $id, true);
        if ($bInfo['banner_id'] === null) {
            fail('배너 이미지 주소가 없어 추가하지 못했어요.');
        }
        $reused = !empty($bInfo['reused']);
        $created = !empty($bInfo['created']);
    } elseif (ctype_digit($bSel) && (int) $bSel > 0) {
        $bid = (int) $bSel;
        $chk = $pdo->prepare('SELECT id FROM home_banners WHERE id = ?');
        $chk->execute([$bid]);
        if (!$chk->fetchColumn()) { fail('선택한 배너를 찾을 수 없어요.', 404); }
        $pdo->prepare('UPDATE neighbors SET banner_id = ? WHERE id = ?')->execute([$bid, $id]);
        $reused = true;
    } else {
        fail('배너 선택값이 올바르지 않아요.');
    }

    ok(['id' => $id, 'banner_reused' => $reused, 'banner_created' => $created]);
}

function route_neighbor_refresh(): void
{
    require_admin();
    $in = json_body();
    $pdo = db();
    neighbor_ensure_tables($pdo);
    $id = (int) ($in['id'] ?? 0);
    $force = !empty($in['force']);
    $refreshed = 0;
    $errors = 0;

    if ($id > 0) {
        $st = $pdo->prepare("SELECT * FROM neighbors WHERE id = ? AND status = 'active'");
        $st->execute([$id]);
        $row = $st->fetch();
        if (!$row) { fail('이웃을 찾을 수 없어요.', 404); }
        if (neighbor_fetch_one($pdo, $row)) { $refreshed++; } else { $errors++; }
    } else {
        $staleBefore = time() - NEIGHBOR_FEED_TTL;
        $sql = $force
            ? "SELECT * FROM neighbors WHERE status = 'active' ORDER BY last_fetched_at ASC, id ASC LIMIT " . NEIGHBOR_REFRESH_BATCH
            : "SELECT * FROM neighbors WHERE status = 'active' AND last_fetched_at < ? ORDER BY last_fetched_at ASC, id ASC LIMIT " . NEIGHBOR_REFRESH_BATCH;
        $st = $pdo->prepare($sql);
        $st->execute($force ? [] : [$staleBefore]);
        foreach ($st->fetchAll() as $row) {
            if (neighbor_fetch_one($pdo, $row)) { $refreshed++; } else { $errors++; }
        }
    }
    $rem = $pdo->prepare("SELECT COUNT(*) FROM neighbors WHERE status = 'active' AND last_fetched_at < ?");
    $rem->execute([time() - NEIGHBOR_FEED_TTL]);
    ok(['refreshed' => $refreshed, 'errors' => $errors, 'remaining_stale' => (int) $rem->fetchColumn()]);
}

function route_neighbor_seen(): void
{
    require_admin();
    $pdo = db();
    neighbor_ensure_tables($pdo);
    $now = date('Y-m-d H:i:s');
    $pdo->prepare("REPLACE INTO settings (name, value) VALUES ('neighbor_feed_seen_at', ?)")->execute([$now]);
    ok(['seen_at' => $now]);
}
