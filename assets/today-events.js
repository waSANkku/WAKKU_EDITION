'use strict';
(() => {
  const root = new URL('../', document.currentScript.src);
  let request, requestDate;
  async function api(params) {
    const url = new URL('api/index.php', root);
    url.search = new URLSearchParams(params);
    const response = await fetch(url, { credentials: 'same-origin' });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || '일정을 불러올 수 없어요.');
    return result.data;
  }
  function load(boards) {
    const d = new Date(), pad = n => String(n).padStart(2, '0');
    const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    if (requestDate === today && request) return request;
    requestDate = today;
    request = (async () => {
      const available = boards || window.WakkuBoot?.boards || (await api({ r: 'site' })).boards;
      const calendar = available?.find(board => board.type === 'calendar');
      if (!calendar) return { rows: [], href: '' };
      const data = await api({ r: 'calendar', calendar: calendar.slug, month: today.slice(0, 7) });
      const byId = new Map(data.events.map(event => [String(event.id), event]));
      const rows = data.occurrences.filter(o => o.date === today && !o.cancelled).map(o => byId.get(String(o.id))).filter(Boolean);
      const url = new URL('calendar/', root);
      url.searchParams.set('calendar', calendar.slug);
      return { rows, href: url.href };
    })().catch(error => { if (requestDate === today) request = null; throw error; });
    return request;
  }
  function label(event, settings) {
    const time = settings.eventTime !== false && !event.all_day && event.start_time ? event.start_time.slice(0, 5) + ' ' : '';
    return time + event.title;
  }
  function render(list, { rows, href }, settings) {
    list.classList.toggle('events-inline', settings.eventLayout === 'inline');
    list.dataset.eventStyle = settings.eventStyle || '';
    const items = rows.slice(0, settings.eventLimit || 3).map(event => {
      const li = document.createElement('li'), a = document.createElement('a');
      a.textContent = label(event, settings);
      a.href = href;
      li.append(a);
      return li;
    });
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = '오늘 일정 없음';
      items.push(li);
    }
    list.replaceChildren(...items);
  }
  window.WakkuTodayEvents = { load, label, render };
})();
