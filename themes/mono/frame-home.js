'use strict';
// DESKTOP · NEWSPAPER 테마 메인: 실제 데이터만 보여줘요. 메뉴와 로그인은 site.js가 만들어요.
(() => {
  const root = new URL('../../', document.currentScript.src);
  const $ = id => document.getElementById(id);
  const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };

  async function api(route, body, csrf = '', query = '') {
    const res = await fetch(new URL('api/index.php?r=' + route + query, root), {
      method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const out = await res.json();
    if (!res.ok || !out.success) throw new Error(out.error || '요청을 처리하지 못했어요.');
    return out.data;
  }

  // 오늘 날짜
  const now = new Date(), pad = n => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  $('today-month').textContent = `${now.getFullYear()}년 ${now.getMonth() + 1}월`;
  // 날짜 숫자: 기본은 시안처럼 두 자리(05). 테마 스튜디오 “날짜 형식”을 고르면 그 형식이에요.
  const DATE_FMT = { d: () => String(now.getDate()), dd: () => pad(now.getDate()), md: () => `${pad(now.getMonth() + 1)}.${pad(now.getDate())}`,
    ko: () => `${now.getMonth() + 1}월 ${now.getDate()}일`, short: () => `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())}` };
  const renderDate = () => { const fmt = window.WakkuFrame?.element('date-today').fmt; $('today-day').textContent = (DATE_FMT[fmt] || DATE_FMT.dd)(); };
  renderDate();
  // 틀 CSS가 쓰는 보조 표기: 월(두 자리)·영문 요일 (예: KEY VISUAL의 “12.05 FRI”)
  Object.assign($('today-day').dataset, { m: pad(now.getMonth() + 1), mon: 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ')[now.getMonth()], w: 'SUN MON TUE WED THU FRI SAT'.split(' ')[now.getDay()] });
  $('today-week').textContent = '일월화수목금토'[now.getDay()] + '요일';

  // 음악: 껍데기(index.php)의 플레이어를 조종해요.
  const player = () => { try { return parent.WakkuMusic || null; } catch { return null; } };
  function syncMusic() {
    const state = player()?.now(), has = !!state?.has;
    window.WakkuFrame.setText($('m-title'), has ? state.title : '재생할 곡이 없어요');
    $('m-artist').textContent = has ? state.artist : '';
    $('m-play').textContent = state?.playing ? '❚❚' : '▶';
    $('m-play').setAttribute('aria-label', state?.playing ? '일시정지' : '재생');
    for (const id of ['m-prev', 'm-play', 'm-next']) $(id).disabled = !has;
  }
  for (const [id, action] of [['m-prev', 'prev'], ['m-play', 'toggle'], ['m-next', 'next']]) {
    $(id).onclick = () => { player()?.[action](); setTimeout(syncMusic, 120); };
  }
  syncMusic();
  setInterval(syncMusic, 1000);

  let content;   // 받아 둔 홈 데이터: 목록 설정이 바뀌면 다시 그려요
  function renderLists() {
    if (!content) return;
    const feed = window.WakkuFrame.element('recent-feed');
    const box = $('home-recent'); box.replaceChildren();
    const recent = content.recent || [];
    if (!recent.length) box.append(el('p', '아직 도착한 소식이 없어요.', 'empty'));
    for (const row of recent.slice(0, feed.rows || 5)) {
      const guest = row.type === 'guestbook';
      const href = `${row.type}/?${guest ? 'book' : 'board'}=${encodeURIComponent(row.slug)}` + (guest ? `&entry=${row.id}#/p/${row.page}` : `#/post/${row.id}`);
      const a = el('a', undefined, 'recent-row'); a.href = new URL(href, root).href;
      if (feed.board !== false) a.append(el('span', row.board_title, 'r-board'));
      a.append(el('span', row.label || '이미지 메시지', 'r-label'));
      if (feed.date !== false) a.append(el('time', (row.created_at || '').slice(5, 10)));
      if (feed.board === false || feed.date === false) a.style.gridTemplateColumns = (feed.board === false ? '' : 'max-content ') + 'minmax(0,1fr)' + (feed.date === false ? '' : ' auto');
      box.append(a);
    }
    const quick = $('home-banners'); quick.replaceChildren();
    if (!content.banners.length) quick.append(el('p', '아직 연결된 배너가 없어요.', 'empty'));
    for (const row of content.banners.slice(0, window.WakkuFrame.element('banners-list').rows || 4)) {
      const a = el('a'); a.href = row.site_url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      const img = el('img'); img.src = row.image_url; img.alt = row.name + ' 배너'; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      img.onerror = () => img.replaceWith(el('span', row.name));
      a.append(img); quick.append(a);
    }
  }
  window.WakkuFrame.onApply = () => { renderDate(); renderLists(); };

  function renderBannerBox(data, user) {
    const notice = $('banner-notice'), body = data.banner_notice?.body || '';
    notice.hidden = !body;
    // HTML 공지는 스크립트가 실행되지 않도록 격리한 틀에서 보여줘요.
    if (body && data.banner_notice.kind === 'html') { const f = el('iframe'); f.sandbox = ''; f.srcdoc = body; f.title = '배너 공지'; notice.replaceChildren(f); }
    else notice.textContent = body;
    window.NHBanners.render(data, user, (route, payload) => api(route, payload, user.csrf));
  }

  // 오늘 일정: 첫 번째 캘린더에서 오늘에 해당하는 일정만 보여줘요. 없거나 못 불러오면 아무것도 적지 않아요.
  async function renderEvents(boards) {
    const board = boards.find(b => b.type === 'calendar');
    if (!board) return;
    const data = await api('calendar', undefined, '', `&calendar=${encodeURIComponent(board.slug)}&month=${today.slice(0, 7)}`);
    const rows = data.occurrences.filter(o => o.date === today && !o.cancelled).map(o => data.events.find(e => e.id === o.id)).filter(Boolean);
    const list = $('today-events'); list.replaceChildren();
    if (!rows.length) list.append(el('li', '오늘 일정 없음', 'empty'));
    for (const event of rows.slice(0, 3)) {
      const a = el('a', (event.all_day ? '' : event.start_time.slice(0, 5) + ' ') + event.title);
      a.href = new URL(`calendar/?calendar=${encodeURIComponent(board.slug)}`, root).href;
      const li = el('li'); li.append(a); list.append(li);
    }
  }

  const dialog = $('banner-panel');
  $('banner-open').onclick = () => dialog.showModal();
  $('banner-close').onclick = () => dialog.close();
  // 요소 탭에서 추가한 배너 요소도 같은 창을 열어요.
  window.WakkuBannerOpen = (_trigger, config) => { if (config) window.WakkuTheme?.bannerStyle(config); dialog.showModal(); };
  dialog.addEventListener('close', () => window.WakkuTheme?.bannerStyle({}));

  const site = window.WakkuBoot ? Promise.resolve(window.WakkuBoot) : api('site');
  site.then(data => {
    const title = data.site.title;
    window.WakkuFrame.setText($('home-name'), title);
    window.WakkuFrame.setText($('obi-title'), title);   // OBI 명패: 비워 두면 사이트 이름
    window.WakkuFrame.setText($('home-initials'), title.trim().split(/\s+/).map(w => [...w][0]).join('').slice(0, 2).toUpperCase());
    return renderEvents(data.boards);
  }).catch(() => { /* 날짜만 보여줘요 */ });
  Promise.all([api('home'), api('me').catch(() => ({}))])
    .then(([data, user]) => { content = data; renderLists(); renderBannerBox(data, user); })
    .catch(error => { $('home-recent').replaceChildren(el('p', error.message, 'empty')); });
})();
