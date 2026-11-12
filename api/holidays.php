<?php
// 캘린더 공휴일: 서버가 외부 API를 대신 호출하고 연 단위로 DB에 캐시해요(브라우저는 외부 API·키를 만나지 않아요).
//  · nager  : date.nager.at (키 불필요, 국가 코드 지정)   · datago : 공공데이터포털 특일 정보(한국, 서비스키 필요)
declare(strict_types=1);

const HOLIDAY_TTL = 14 * 86400;       // 캐시 유효기간
const HOLIDAY_RETRY = 900;            // 실패 후 재시도 간격

function holiday_http_json(string $url): ?array
{
    $raw = false;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_HTTPHEADER => ['Accept: application/json'], CURLOPT_USERAGENT => 'WakkuHome/1.0']);
        $raw = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($code < 200 || $code >= 300) { $raw = false; }
    }
    if (!is_string($raw) && ini_get('allow_url_fopen')) {          // curl이 없거나 인증서 문제로 실패하면 스트림으로 한 번 더
        $raw = @file_get_contents($url, false, stream_context_create(['http' => ['timeout' => 8, 'header' => "Accept: application/json\r\n"]]));
    }
    if (!is_string($raw)) { return null; }
    $j = json_decode($raw, true);
    return is_array($j) ? $j : null;
}

function holiday_fetch_nager(int $year, string $country): ?array
{
    $j = holiday_http_json('https://date.nager.at/api/v3/PublicHolidays/' . $year . '/' . rawurlencode($country));
    if ($j === null) { return null; }
    $out = [];
    foreach ($j as $row) {
        if (is_array($row) && isset($row['date']) && preg_match('/^\d{4}-\d{2}-\d{2}$/D', (string) $row['date'])) {
            $out[$row['date']] = mb_substr((string) ($row['localName'] ?? $row['name'] ?? ''), 0, 30, 'UTF-8');
        }
    }
    return $out;
}

function holiday_fetch_datago(int $year): ?array
{
    $key = api_key('datago_key');
    if ($key === '') { return null; }
    $j = holiday_http_json('https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo?_type=json&numOfRows=100&solYear='
        . $year . '&ServiceKey=' . rawurlencode($key));
    if ($j === null || (string) ($j['response']['header']['resultCode'] ?? '') !== '00') { return null; }
    $items = $j['response']['body']['items']['item'] ?? [];
    if (isset($items['locdate'])) { $items = [$items]; }
    $out = [];
    foreach (is_array($items) ? $items : [] as $row) {
        $d = (string) ($row['locdate'] ?? '');
        if (is_array($row) && ($row['isHoliday'] ?? 'Y') === 'Y' && preg_match('/^(\d{4})(\d{2})(\d{2})$/D', $d, $m)) {
            $out[$m[1] . '-' . $m[2] . '-' . $m[3]] = mb_substr((string) ($row['dateName'] ?? ''), 0, 30, 'UTF-8');
        }
    }
    return $out;
}

// 연도별 공휴일 {'YYYY-MM-DD' => 이름}. 외부 호출 실패 시 오래된 캐시라도 쓰고, 없으면 빈 목록(캘린더는 계속 동작).
function holidays_for_year(int $year): array
{
    $cfgHoliday = holiday_settings();
    $provider = $cfgHoliday['provider'];
    if ($provider === 'off' || $year < 1900 || $year > 2100) { return []; }
    if ($provider === 'datago' && api_key('datago_key') === '') { $provider = 'nager'; }   // 키가 없으면 키 불필요 제공처로 대체
    $country = $provider === 'datago' ? 'KR' : $cfgHoliday['country'];
    $pdo = db();
    $st = $pdo->prepare('SELECT data, fetched_at FROM holiday_cache WHERE year = ? AND provider = ? AND country = ?');
    $st->execute([$year, $provider, $country]);
    $row = $st->fetch();
    $now = time();
    if ($row && (int) $row['fetched_at'] > $now - HOLIDAY_TTL) { return json_decode((string) $row['data'], true) ?: []; }
    $data = $provider === 'datago' ? holiday_fetch_datago($year) : holiday_fetch_nager($year, $country);
    if ($data === null) {
        if ($row) {                                          // 실패하면 낡은 캐시를 잠시 연장
            $pdo->prepare('UPDATE holiday_cache SET fetched_at = ? WHERE year = ? AND provider = ? AND country = ?')
                ->execute([$now - HOLIDAY_TTL + HOLIDAY_RETRY, $year, $provider, $country]);
            return json_decode((string) $row['data'], true) ?: [];
        }
        return [];
    }
    $json = json_encode($data, JSON_UNESCAPED_UNICODE);
    $pdo->prepare('DELETE FROM holiday_cache WHERE year = ? AND provider = ? AND country = ?')->execute([$year, $provider, $country]);
    $pdo->prepare('INSERT INTO holiday_cache (year, provider, country, data, fetched_at) VALUES (?, ?, ?, ?, ?)')->execute([$year, $provider, $country, $json, $now]);
    return $data;
}

function holidays_for_month(string $month): array
{
    if (!preg_match('/^(\d{4})-(\d{2})$/D', $month, $m)) { return []; }
    try {
        $out = [];
        foreach (holidays_for_year((int) $m[1]) as $date => $name) { if (strncmp($date, $month, 7) === 0) { $out[$date] = $name; } }
        return $out;
    } catch (Throwable $e) {
        error_log('[holidays] ' . get_class($e));
        return [];
    }
}
