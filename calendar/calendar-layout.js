'use strict';
// 주별로 일정 구간을 자르고, 이어지는 막대는 가능한 한 같은 높이를 유지해요.
function calendarWeeks(occurrences, firstDow, days) {
  const weeks = Array.from({length:Math.ceil((firstDow+days)/7)}, () => ({segments:[], lanes:0}));
  const groups = new Map();
  for (const item of occurrences) {
    const key = `${item.id}:${item.start_date}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  for (const [key, items] of groups) {
    items.sort((a,b) => a.date.localeCompare(b.date));
    let segment;
    for (const item of items) {
      const index = firstDow + Number(item.date.slice(8))-1;
      const week = Math.floor(index/7), column = index%7;
      if (!segment || segment.week !== week || column !== segment.end+1) {
        segment = {key, id:item.id, week, start:column, end:column, date:item.date,
          before:item.date>item.start_date, after:false, cancelled:!!item.cancelled, time:item.time || ''};
        weeks[week].segments.push(segment);
      } else { segment.end = column; }
      segment.after = item.date < (item.display_end_date || item.end_date);
    }
  }
  const previous = new Map();
  for (const week of weeks) {
    const lanes = [];
    week.segments.sort((a,b) => Number(b.before)-Number(a.before) || a.start-b.start || b.end-a.end || a.time.localeCompare(b.time) || a.key.localeCompare(b.key));
    for (const segment of week.segments) {
      const fits = lane => !lanes[lane] || lanes[lane].every(other => segment.end < other.start || segment.start > other.end);
      let lane = previous.get(segment.key);
      if (lane === undefined || !fits(lane)) { lane = 0; while (!fits(lane)) lane++; }
      segment.lane = lane;
      if (!lanes[lane]) lanes[lane] = [];
      lanes[lane].push(segment); previous.set(segment.key,lane);
    }
    week.lanes = lanes.length;
  }
  return weeks;
}
