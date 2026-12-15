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
  const renderDate = () => {
    const fmt = window.WakkuFrame?.element('date-today').fmt;
    $('today-day').classList.toggle('fmt-custom', !!fmt);
    $('today-day-number').textContent = (DATE_FMT[fmt] || DATE_FMT.dd)();
  };
  renderDate();
  // 틀 CSS가 쓰는 보조 표기: 월(두 자리)·영문 요일 (예: KEY VISUAL의 “12.05 FRI”)
  Object.assign($('today-day').dataset, { m: pad(now.getMonth() + 1), mon: 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ')[now.getMonth()], w: 'SUN MON TUE WED THU FRI SAT'.split(' ')[now.getDay()] });
  window.WakkuFrame.setText($('today-day-month'), $('today-day').dataset.mon);
  window.WakkuFrame.setText($('today-day-weekday'), $('today-day').dataset.w);
  $('today-week').textContent = '일월화수목금토'[now.getDay()] + '요일';

  // 음악: 껍데기(index.php)의 플레이어를 조종해요.
  const player = () => { try { return parent.WakkuMusic || null; } catch { return null; } };
  function syncMusic() {
    const music = player(), state = music?.now() || window.WakkuPresetMusic.preview(root), has = !!state?.has;
    const editing = document.body.classList.contains('frame-studio');
    window.WakkuFrame.setText($('m-title'), has ? state.title : '재생할 곡이 없어요');
    window.WakkuFrame.setText($('m-artist'), (has && state.artist) || (editing ? '가수명' : ''));
    window.WakkuPresetMusic.cover($('m-cover'), state?.art);
    $('m-play').textContent = state?.playing ? '❚❚' : '▶';
    $('m-play').setAttribute('aria-label', state?.playing ? '일시정지' : '재생');
    for (const id of ['m-prev', 'm-play', 'm-next']) {
      const button = $(id), unavailable = !music || !has;
      button.disabled = unavailable && !editing;
      button.toggleAttribute('data-music-unavailable', unavailable);
    }
  }
  for (const [id, action] of [['m-prev', 'prev'], ['m-play', 'toggle'], ['m-next', 'next']]) {
    $(id).onclick = () => {
      if ($(id).hasAttribute('data-music-unavailable')) return;
      player()?.[action](); setTimeout(syncMusic, 120);
    };
  }
  syncMusic();
  setInterval(syncMusic, 1000);

  let content;   // 받아 둔 홈 데이터: 목록 설정이 바뀌면 다시 그려요
  function renderLists() {
    if (!content) return;
    renderRecent($('home-recent'), window.WakkuFrame.element('recent-feed'));
    renderQuickBanners($('home-banners'), window.WakkuFrame.element('banners-list'));
  }
  function renderRecent(box, feed) {
    box.replaceChildren();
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
  }
  function renderQuickBanners(quick, bannerList) {
    quick.replaceChildren();
    const norm = u => (u || '').trim().replace(/\/+$/, '');
    const ownRaw = bannerList.bannerOwn && content.own_banner && (content.own_banner.image_url || content.own_banner.name)
      ? { ...content.own_banner, _own: true } : null;
    const base = (content.banners || []).filter(r => !(ownRaw && ownRaw.image_url && norm(r.image_url) === norm(ownRaw.image_url) && norm(r.site_url) === norm(ownRaw.site_url)));
    const visibleBanners = (ownRaw ? [ownRaw, ...base] : base).slice(0, bannerList.rows || 4);
    if (!visibleBanners.length) quick.append(el('p', '아직 연결된 배너가 없어요.', 'empty'));
    quick.toggleAttribute('data-banner-lines', !!bannerList.bannerLines);
    quick.style.setProperty('--banner-line-columns', Math.max(1, Math.ceil(visibleBanners.length / (bannerList.bannerLines || 1))));
    for (const row of visibleBanners) {
      const a = el('a');
      if (row._own) { a.dataset.ownBanner = '1'; a.title = (row.name || '내 배너') + ' (내 배너)'; }
      if (row.site_url) { a.href = row.site_url; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      const img = el('img'); img.src = row.image_url; img.alt = (row.name || '내 배너') + ' 배너'; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      const addNewBadge = () => {
        if (!row.has_new) return;
        const b = el('em', 'N', 'banner-new-badge'); b.setAttribute('aria-label', '새 글'); a.append(b);
      };
      const fallback = () => {
        a.title = row.name || '내 배너';
        a.replaceChildren(el('span', row.name || '내 배너', 'banner-fallback'));
        addNewBadge();
      };
      img.onerror = fallback;
      a.append(img); addNewBadge(); quick.append(a);
      if (!row.image_url) fallback();
    }
  }
  window.WakkuFrame.onApply = () => { renderDate(); renderLists(); paintEvents(); };


  // 오늘 일정: 첫 번째 캘린더에서 오늘에 해당하는 일정만 보여줘요. 없거나 못 불러오면 아무것도 적지 않아요.
  let todayEvents = null;
  function paintEvents() {
    if (!todayEvents) return;
    window.WakkuTodayEvents.render($('today-events'), todayEvents, window.WakkuFrame.element('date-events'));
  }
  window.WakkuFrame.renderCopy = (key, node, settings) => {
    if (key === 'date-events' && todayEvents) window.WakkuTodayEvents.render(node, todayEvents, settings);
    if (!content) return;
    if (key === 'recent-feed') renderRecent(node, settings);
    if (key === 'banners-list') renderQuickBanners(node, settings);
  };
  async function renderEvents(boards) {
    todayEvents = await window.WakkuTodayEvents.load(boards);
    paintEvents();
  }

  const dialog = $('banner-panel');
  $('banner-open').onclick = () => dialog.showModal();
  $('banner-close').onclick = () => dialog.close();
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  // 요소 탭에서 추가한 배너 요소도 같은 창을 열어요.
  window.WakkuBannerOpen = (_trigger, config) => { if (config) window.WakkuTheme?.bannerStyle(config); dialog.showModal(); };
  dialog.addEventListener('close', () => window.WakkuTheme?.bannerStyle({}));
  window.WakkuBindIntroPopup(root, $('frame-intro-open'), () => window.WakkuFrame.element('intro-link'));

  const site = window.WakkuBoot ? Promise.resolve(window.WakkuBoot) : api('site');
  site.then(data => {
    const title = data.site.title;
    window.WakkuFrame.setText($('home-name'), title);
    window.WakkuFrame.setText($('obi-title'), title);   // OBI 명패: 비워 두면 사이트 이름
    window.WakkuFrame.setText($('home-initials'), title.trim().split(/\s+/).map(w => [...w][0]).join('').slice(0, 2).toUpperCase());
    return renderEvents(data.boards);
  }).catch(() => { /* 날짜만 보여줘요 */ });
  Promise.all([api('home'), api('me').catch(() => ({}))])
    .then(([data, user]) => { content = data; renderLists(); window.NHBanners.render(data, user, (route, payload) => api(route, payload, user.csrf)); })
    .catch(error => { $('home-recent').replaceChildren(el('p', error.message, 'empty')); });
})();
