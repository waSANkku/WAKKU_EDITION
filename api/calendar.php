<?php
// 반복 원본만 저장하고 요청한 월의 날짜에 한해 발생 일정을 계산해요.
declare(strict_types=1);

const CALENDAR_COLORS = ['#BFD7FF','#C9C7F5','#DECDF5','#F3C8DD','#F5C6C6','#F5D5BE','#F2E3B6','#DAE8BF','#BFE5D2','#BDE5E5','#C6D9EB'];

function calendar_color($value, ?string $existing = null): string
{
    if ($value === null || $value === '') { return $existing ?: CALENDAR_COLORS[random_int(0, count(CALENDAR_COLORS)-1)]; }
    if (!is_string($value) || !preg_match('/^#[0-9a-f]{6}$/iD', $value)) { fail('올바른 색상을 선택해 주세요.'); }
    return strtoupper($value);
}

function calendar_date(string $value): ?DateTimeImmutable
{
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value, new DateTimeZone('Asia/Seoul'));
    return $date && $date->format('Y-m-d') === $value && $value >= '1900-01-01' && $value <= '9999-12-31' ? $date : null;
}

function calendar_occurs(array $event, DateTimeImmutable $day): bool
{
    $date = $day->format('Y-m-d');
    if ($date < $event['start_date'] || ($event['until_date'] && $date > $event['until_date'])) { return false; }
    $start = calendar_date($event['start_date']);
    switch ($event['frequency']) {
        case 'day': return true;
        case 'week': return in_array((int) $day->format('w'), $event['weekdays'], true);
        // 존재하지 않는 날짜(매월 31일·2월 29일)는 그 달/해에 표시하지 않아요.
        case 'month': return $day->format('d') === $start->format('d');
        case 'year': return $day->format('m-d') === $start->format('m-d');
        default: return $date === $event['start_date'];
    }
}

function calendar_input(array $in): array
{
    $title = trim((string) ($in['title'] ?? ''));
    $note = trim((string) ($in['note'] ?? ''));
    $start = (string) ($in['start_date'] ?? '');
    $end = (string) ($in['end_date'] ?? $start);
    $freq = (string) ($in['frequency'] ?? 'none');
    $until = $in['until_date'] ?? null;
    $all = $in['all_day'] ?? true;
    if ($title === '' || mb_strlen($title) > 120 || mb_strlen($note) > 2000) { fail('제목은 1~120자, 메모는 2,000자 이내로 입력해 주세요.'); }
    if (!calendar_date($start) || !in_array($freq, ['none','day','week','month','year'], true) || !is_bool($all)) { fail('시작 날짜와 반복 설정을 확인해 주세요.'); }
    if (!calendar_date($end) || $end < $start) { fail('일정 종료 날짜는 시작 날짜와 같거나 이후여야 해요.'); }
    if ($until !== null && (!is_string($until) || !calendar_date($until) || $until < $start)) { fail('반복 종료일은 시작일 이후 날짜로 선택해 주세요.'); }
    $times = [(string) ($in['start_time'] ?? ''), (string) ($in['end_time'] ?? '')];
    if (!$all && (!preg_match('/^([01][0-9]|2[0-3]):[0-5][0-9]$/D', $times[0]) || !preg_match('/^([01][0-9]|2[0-3]):[0-5][0-9]$/D', $times[1]))) { fail('시간은 24시간 형식(예: 09:00, 12:00)으로 입력해 주세요.'); }
    if (!$all && $end === $start && $times[1] === '00:00' && $times[0] !== '00:00') {
        $end = calendar_date($end)->modify('+1 day')->format('Y-m-d');
        if (!calendar_date($end)) { fail('종료 날짜 범위를 확인해 주세요.'); }
    }
    if (!$all && $start . ' ' . $times[0] >= $end . ' ' . $times[1]) { fail('종료 일시가 시작 일시보다 빨라요. 종료 날짜와 시간을 확인해 주세요.'); }
    $days = $in['weekdays'] ?? [];
    if (!is_array($days) || count($days) > 7) { fail('반복 요일을 확인해 주세요.'); }
    foreach ($days as $day) { if (!is_int($day) || $day < 0 || $day > 6) { fail('반복 요일을 확인해 주세요.'); } }
    $days = array_values(array_unique($days)); sort($days);
    if ($freq === 'week' && !$days) { fail('반복할 요일을 하나 이상 선택해 주세요.'); }
    return [$title,$note,$start,(int) $all,$all ? '' : $times[0],$all ? '' : $times[1],$freq,json_encode($freq === 'week' ? $days : []),$freq === 'none' ? null : $until,$end];
}

function calendar_covering_start(array $event, DateTimeImmutable $day, int $span): ?DateTimeImmutable
{
    $earliest = $day->modify('-'.$span.' days');
    $start = calendar_date($event['start_date']);
    if ($event['frequency'] === 'none') { return $earliest <= $start && $start <= $day ? $start : null; }
    $candidate = $event['until_date'] && $event['until_date'] < $day->format('Y-m-d') ? calendar_date($event['until_date']) : $day;
    // 가장 가까운 시작일만 찾으면 중복되는 반복도 날짜당 한 번 표시할 수 있어요.
    $bounds = ['day'=>0,'week'=>6,'month'=>61,'year'=>2928];
    $lower = max($earliest, $start, $candidate->modify('-'.$bounds[$event['frequency']].' days'));
    for (; $candidate >= $lower; $candidate = $candidate->modify('-1 day')) {
        if (calendar_occurs($event, $candidate)) { return $candidate; }
    }
    return null;
}

function route_calendar(): void
{
    $board = instance('calendar');
    $month = (string) ($_GET['month'] ?? date('Y-m'));
    $first = calendar_date($month . '-01');
    if (!$first) { fail('조회할 월을 확인해 주세요.'); }
    $last = $first->modify('last day of this month');
    $st = db()->prepare("SELECT * FROM calendar_events WHERE board_id=? AND start_date<=? AND (frequency<>'none' OR end_date>=?) ORDER BY all_day DESC,start_time,id");
    $st->execute([$board['id'],$last->format('Y-m-d'),$first->format('Y-m-d')]);
    $events = $st->fetchAll();
    $occurrences = [];
    foreach ($events as &$event) {
        $event['id'] = (int) $event['id']; $event['all_day'] = (bool) $event['all_day'];
        $event['weekdays'] = json_decode($event['weekdays'], true) ?: [];
        $event['skip_dates'] = json_decode((string) ($event['skip_dates'] ?? ''), true) ?: [];
        $span = (int) calendar_date($event['start_date'])->diff(calendar_date($event['end_date']))->days;
        $visibleSpan = $span - (!$event['all_day'] && $event['end_time'] === '00:00' && $span > 0 ? 1 : 0);
        for ($day = $first; $day <= $last; $day = $day->modify('+1 day')) {
            $anchor = calendar_covering_start($event, $day, $visibleSpan);
            if ($anchor) { $occurrences[] = ['id'=>$event['id'],'date'=>$day->format('Y-m-d'),'start_date'=>$anchor->format('Y-m-d'),'end_date'=>$anchor->modify('+'.$span.' days')->format('Y-m-d'),'display_end_date'=>$anchor->modify('+'.$visibleSpan.' days')->format('Y-m-d'),'cancelled'=>in_array($anchor->format('Y-m-d'), $event['skip_dates'], true)]; }
        }
    }
    unset($event);
    ok(['events'=>$events,'occurrences'=>$occurrences,'holidays'=>(object) holidays_for_month(substr($first->format('Y-m-d'), 0, 7)),'palette'=>CALENDAR_COLORS,'board'=>['title'=>$board['title'],'label'=>$board['label'] ?? '','skin'=>$board['skin']]]);
}

function route_calendar_save(): void
{
    require_admin(); $board = instance('calendar'); $in = json_body();
    $values = calendar_input($in); $id = (int) ($in['id'] ?? 0); $pdo = db();
    $existing = null;
    if ($id && !array_key_exists('color', $in)) {
        $st = $pdo->prepare('SELECT color FROM calendar_events WHERE id=? AND board_id=?'); $st->execute([$id,$board['id']]);
        $existing = $st->fetchColumn() ?: null;
    }
    $values[] = calendar_color($in['color'] ?? null, $existing);
    $now = date('Y-m-d H:i:s');
    if ($id) {
        calendar_find($id, (int) $board['id']);
        $values = array_merge($values, [$now,$id,$board['id']]);
        $pdo->prepare('UPDATE calendar_events SET title=?,note=?,start_date=?,all_day=?,start_time=?,end_time=?,frequency=?,weekdays=?,until_date=?,end_date=?,color=?,updated_at=? WHERE id=? AND board_id=?')->execute($values);
    } else {
        $values = array_merge($values, [$now,$now,$board['id']]);
        $pdo->prepare('INSERT INTO calendar_events (title,note,start_date,all_day,start_time,end_time,frequency,weekdays,until_date,end_date,color,created_at,updated_at,board_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')->execute($values);
        $id = (int) $pdo->lastInsertId();
    }
    ok(['id'=>$id]);
}

function calendar_find(int $id, int $board): void
{
    $st = db()->prepare('SELECT id FROM calendar_events WHERE id=? AND board_id=?'); $st->execute([$id,$board]);
    if (!$st->fetch()) { fail('일정을 찾을 수 없어요.',404); }
}

// 반복 일정의 한 회차만 취소(또는 취소 해제)해요. date는 그 회차의 시작일이에요.
function route_calendar_cancel(): void
{
    require_admin(); $board = instance('calendar'); $in = json_body();
    $id = (int) ($in['id'] ?? 0); $date = (string) ($in['date'] ?? ''); $cancel = $in['cancelled'] ?? null;
    if (!calendar_date($date) || !is_bool($cancel)) { fail('취소할 날짜를 확인해 주세요.'); }
    calendar_find($id, (int) $board['id']);
    $pdo = db();
    $st = $pdo->prepare('SELECT skip_dates FROM calendar_events WHERE id=? AND board_id=?'); $st->execute([$id,$board['id']]);
    $dates = array_diff(json_decode((string) $st->fetchColumn(), true) ?: [], [$date]);
    if ($cancel) { $dates[] = $date; }
    sort($dates);
    $pdo->prepare('UPDATE calendar_events SET skip_dates=? WHERE id=? AND board_id=?')->execute([json_encode(array_values(array_unique($dates))),$id,$board['id']]);
    ok();
}

// 같은 제목·같은 시간의 하루짜리 일정을 기간 안에서 모아 하나의 주간 반복 일정으로 바꿔요.
// 요일은 모인 날짜들의 요일이고, 그 요일인데 빠진 날은 취소 날짜로 남겨요. apply가 아니면 결과만 미리 보여줘요.
function route_calendar_merge(): void
{
    require_admin(); $board = instance('calendar'); $in = json_body(); $pdo = db();
    $id = (int) ($in['id'] ?? 0); $from = (string) ($in['from'] ?? ''); $to = (string) ($in['to'] ?? '');
    if (!calendar_date($from) || !calendar_date($to) || $to < $from) { fail('묶을 기간을 확인해 주세요.'); }
    $st = $pdo->prepare('SELECT * FROM calendar_events WHERE id=? AND board_id=?'); $st->execute([$id,$board['id']]);
    $base = $st->fetch();
    if (!$base) { fail('일정을 찾을 수 없어요.', 404); }
    if ($base['frequency'] !== 'none' || $base['start_date'] !== $base['end_date']) { fail('반복 없는 하루짜리 일정만 묶을 수 있어요.'); }
    $st = $pdo->prepare("SELECT id,start_date FROM calendar_events WHERE board_id=? AND title=? AND frequency='none' AND start_date=end_date AND all_day=? AND start_time=? AND end_time=? AND start_date>=? AND start_date<=? ORDER BY start_date,id");
    $st->execute([$board['id'],$base['title'],$base['all_day'],$base['start_time'],$base['end_time'],$from,$to]);
    $rows = $st->fetchAll(); $dates = array_values(array_unique(array_column($rows, 'start_date')));
    if (!in_array($base['start_date'], $dates, true)) { fail('고른 기간에 이 일정의 날짜가 들어가야 해요.'); }
    if (count($dates) < 2) { fail('이 기간에 제목이 같은 일정이 더 없어요.'); }
    $weekdays = array_values(array_unique(array_map(function (string $d): int { return (int) calendar_date($d)->format('w'); }, $dates))); sort($weekdays);
    $first = $dates[0]; $last = end($dates); $skip = [];
    for ($day = calendar_date($first); $day->format('Y-m-d') <= $last; $day = $day->modify('+1 day')) {
        $key = $day->format('Y-m-d');
        if (in_array((int) $day->format('w'), $weekdays, true) && !in_array($key, $dates, true)) { $skip[] = $key; }
        if (count($skip) > 2000) { fail('날짜가 규칙적이지 않아 하나의 반복으로 묶기 어려워요. 기간을 줄여 주세요.'); }
    }
    $plan = ['count'=>count($rows),'from'=>$first,'to'=>$last,'weekdays'=>$weekdays,'skipped'=>count($skip)];
    if (empty($in['apply'])) { ok($plan); }
    $pdo->beginTransaction();
    try {
        $pdo->prepare("UPDATE calendar_events SET start_date=?,end_date=?,frequency='week',weekdays=?,until_date=?,skip_dates=?,updated_at=? WHERE id=? AND board_id=?")
            ->execute([$first,$first,json_encode($weekdays),$last,json_encode($skip),date('Y-m-d H:i:s'),$id,$board['id']]);
        $del = $pdo->prepare('DELETE FROM calendar_events WHERE id=? AND board_id=?');
        foreach ($rows as $row) { if ((int) $row['id'] !== $id) { $del->execute([(int) $row['id'],$board['id']]); } }
        $pdo->commit();
    } catch (Throwable $e) { $pdo->rollBack(); throw $e; }
    ok($plan);
}

// 캘린더 전체에서 제목·시간이 같은 하루짜리 일정을 찾아 주간 반복으로 자동으로 묶어요.
// 같은 요일로 7의 배수 일(최대 8주) 간격으로 이어진 3개 이상만 묶고, 중간에 빠진 주는 취소 날짜로 남겨요. apply가 아니면 결과만 알려줘요.
function route_calendar_autorepeat(): void
{
    require_admin(); $board = instance('calendar'); $in = json_body(); $pdo = db();
    $st = $pdo->prepare("SELECT id,title,start_date,all_day,start_time,end_time FROM calendar_events WHERE board_id=? AND frequency='none' AND start_date=end_date ORDER BY start_date,id");
    $st->execute([$board['id']]);
    $groups = [];
    foreach ($st->fetchAll() as $row) { $groups[implode("\n", [$row['title'],$row['all_day'],$row['start_time'],$row['end_time']])][] = $row; }
    $plans = []; $day = 86400;
    foreach ($groups as $rows) {
        $seen = []; $rows = array_values(array_filter($rows, function (array $r) use (&$seen): bool { return !isset($seen[$r['start_date']]) && ($seen[$r['start_date']] = true); }));
        for ($i = 0, $n = count($rows); $i < $n; $i = $j + 1) {
            for ($j = $i; $j + 1 < $n; $j++) {
                $gap = (strtotime($rows[$j + 1]['start_date'] . ' UTC') - strtotime($rows[$j]['start_date'] . ' UTC')) / $day;
                if ($gap % 7 !== 0 || $gap > 56) { break; }
            }
            if ($j - $i < 2) { continue; }
            $run = array_slice($rows, $i, $j - $i + 1); $have = array_column($run, 'start_date'); $skip = [];
            for ($t = strtotime($have[0] . ' UTC'); $t <= strtotime(end($have) . ' UTC'); $t += 7 * $day) {
                $key = gmdate('Y-m-d', $t);
                if (!in_array($key, $have, true)) { $skip[] = $key; }
            }
            $plans[] = ['base' => (int) $run[0]['id'], 'ids' => array_map('intval', array_column($run, 'id')), 'title' => $run[0]['title'], 'from' => $have[0], 'until' => end($have), 'skip' => $skip];
        }
    }
    $summary = ['series' => count($plans), 'merged' => array_sum(array_map(function (array $p): int { return count($p['ids']); }, $plans)), 'skipped' => array_sum(array_map(function (array $p): int { return count($p['skip']); }, $plans)), 'titles' => array_slice(array_values(array_unique(array_column($plans, 'title'))), 0, 8)];
    if (empty($in['apply']) || !$plans) { ok($summary); }
    $pdo->beginTransaction();
    try {
        $up = $pdo->prepare("UPDATE calendar_events SET frequency='week',weekdays=?,until_date=?,skip_dates=?,updated_at=? WHERE id=? AND board_id=?");
        $del = $pdo->prepare('DELETE FROM calendar_events WHERE id=? AND board_id=?');
        $now = date('Y-m-d H:i:s');
        foreach ($plans as $p) {
            $up->execute([json_encode([(int) calendar_date($p['from'])->format('w')]),$p['until'],json_encode($p['skip']),$now,$p['base'],$board['id']]);
            foreach ($p['ids'] as $id) { if ($id !== $p['base']) { $del->execute([$id,$board['id']]); } }
        }
        $pdo->commit();
    } catch (Throwable $e) { $pdo->rollBack(); throw $e; }
    ok($summary);
}

function route_calendar_delete(): void
{
    require_admin(); $board = instance('calendar'); $id = (int) (json_body()['id'] ?? 0);
    calendar_find($id, (int) $board['id']);
    db()->prepare('DELETE FROM calendar_events WHERE id=? AND board_id=?')->execute([$id,$board['id']]); ok();
}
