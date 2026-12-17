'use strict';
(() => {
  const root = new URL('../../', document.currentScript.src);
  const $ = id => document.getElementById(id);
  const defaultText = new WeakMap(), customText = new WeakMap();
  function setText(node, text) {
    defaultText.set(node, text);
    const next = customText.get(node) ?? text;
    if (node.textContent !== next) node.textContent = next;
  }
  const el = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  async function api(route, body, csrf = '') {
    const res = await fetch(new URL('api/index.php?r=' + route, root), {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const out = await res.json();
    if (!res.ok || !out.success) throw new Error(out.error || '요청을 처리하지 못했어요.');
    return out.data;
  }

  // 1. Live Clock & Greeting & Date
  const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
  function tick() {
    const now = new Date();
    const h = now.getHours();
    const h12 = h % 12 || 12;
    const m = String(now.getMinutes()).padStart(2, '0');
    const ampm = h >= 12 ? 'PM' : 'AM';
    const clock = $('dash-clock'), date = $('dash-date');
    const time = clock.dataset.dashFormat === '24' ? String(h).padStart(2, '0') : h12;
    const seconds = clock.dataset.dashSeconds ? ':' + String(now.getSeconds()).padStart(2, '0') : '';
    setText(clock, `${time}:${m}${seconds}${clock.dataset.dashFormat === '24' ? '' : ' ' + ampm}`);
    setText($('dash-greeting'), h < 12 ? 'GOOD MORNING' : h < 18 ? 'GOOD AFTERNOON' : 'GOOD EVENING');
    const [year, month, day] = [now.getFullYear(), now.getMonth() + 1, now.getDate()];
    setText(date, date.dataset.dashFormat === 'ko' ? `${year}년 ${month}월 ${day}일`
      : date.dataset.dashFormat === 'short' ? `${year}.${String(month).padStart(2, '0')}.${String(day).padStart(2, '0')}`
      : `${MONTHS[month - 1]} ${day}, ${year}`);
  }
  tick();
  setInterval(tick, 1000);

  // 2. Sidebar Navigation from WakkuBoot / site API
  function buildSidebar(data, user) {
    const site = data.site || {};
    const title = site.title || 'WAKKU';
    const initials = title.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'WK';
    setText($('dash-initials'), initials);
    setText($('dash-site-name'), title);
    setText($('dash-greeting-sub'), title);
    $('dash-site-name').dataset.defaultTitle = $('dash-greeting-sub').dataset.defaultTitle = title;
    $('dash-footer-title').textContent = title;
    if (site.description) setText($('dash-intro-sub'), site.description);

    const ul = $('dash-nav-list');
    ul.replaceChildren();
    const boards = data.boards || [];
    const pages = data.pages || [];
    const menus = data.menus || [];
    const queryKey = type => type === 'guestbook' ? 'book' : type === 'calendar' ? 'calendar' : type === 'album' ? 'album' : 'board';

    const makeHref = menu => {
      if (menu.target === 'home') return './';
      const board = boards.find(b => 'board:' + b.id === menu.target);
      if (board) return new URL(`${board.type}/?${queryKey(board.type)}=${encodeURIComponent(board.slug)}`, root).href;
      if (menu.target.startsWith('page:')) {
        const pg = pages.find(p => 'page:' + p.slug === menu.target);
        if (pg) return new URL(pg.slug === 'intro' ? 'themes/mono/intro.html' : 'themes/mono/intro.html?page=' + encodeURIComponent(pg.slug), root).href;
      }
      return null;
    };

    const topMenus = menus.filter(m => !+m.parent_id);
    if (!topMenus.length) {
      const li = el('li', undefined, 'active');
      const a = el('a', 'HOME'); a.href = './';
      li.append(a); ul.append(li);
    } else {
      for (const menu of topMenus) {
        if (menu.target === 'group') {
          const kids = menus.filter(m => +m.parent_id === +menu.id);
          for (const kid of kids) {
            const href = makeHref(kid);
            if (!href) continue;
            const li = el('li');
            const a = el('a', kid.label || 'LINK'); a.href = href;
            li.append(a); ul.append(li);
          }
          continue;
        }
        const href = makeHref(menu);
        if (!href) continue;
        const li = el('li', undefined, menu.target === 'home' ? 'active' : '');
        const a = el('a', menu.label || 'HOME'); a.href = href;
        li.append(a); ul.append(li);
      }
    }
    const navBtn = (label, onClick, cls = '') => {
      const li = el('li'); li.className = ('account-li ' + cls).trim();
      const a = el('a', label); a.href = '#';
      a.addEventListener('click', e => { e.preventDefault(); onClick(a); });
      li.append(a); ul.append(li);
    };
    if (user?.admin) {
      const li = el('li');
      const a = el('a', 'ADMIN'); a.href = new URL('admin/', root).href;
      li.append(a); ul.append(li);
    } else if (user?.member) {
      const li = el('li'); li.className = 'account-li';
      const a = el('a'); a.href = '#';
      a.append(document.createTextNode(user.member.nick));
      if ((user.member.unread_notifs || 0) > 0) {
        const dot = el('span', undefined, 'account-notif-dot'); dot.setAttribute('aria-label', '읽지 않은 알림 있음');
        a.append(dot);
      }
      a.addEventListener('click', e => { e.preventDefault(); window.WakkuMemberOpen?.('profile'); });
      li.append(a); ul.append(li);
      navBtn('로그아웃', async () => {
        try {
          await fetch(new URL('api/index.php?r=member_logout', root), {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf },
            body: '{}'
          });
        } catch {}
        location.reload();
      }, 'account-main');
    } else if (user?.membership?.mode && user.membership.mode !== 'off') {
      navBtn('로그인', () => window.WakkuMemberOpen?.('login'), 'account-main');
    }
  }

  // 3. Music Widget — connected directly to the real shell music player (parent.WakkuMusic)
  const getMusic = () => {
    try { return (window.parent !== window && window.parent.WakkuMusic) || window.WakkuMusic || null; }
    catch { return null; }
  };
  function syncMusic() {
    const state = getMusic()?.now?.() || window.WakkuPresetMusic.preview(root), has = state?.has;
    window.WakkuPresetMusic.cover($('dash-m-cover'), state?.art);
    setText($('dash-m-title'), has ? state.title || 'UNTITLED' : 'NO TRACKS');
    setText($('dash-m-artist'), has ? state.artist || 'MUSIC' : 'MUSIC PLAYER');
    setText($('dash-m-cur'), state?.elapsedLabel || '0:00');
    setText($('dash-m-tot'), state?.durationLabel || '--:--');
    $('dash-m-fill').style.width = ((state?.progress || 0) * 100) + '%';
    $('dash-m-play').firstElementChild?.classList.toggle('fa-pause', !!state?.playing);
    $('dash-m-play').firstElementChild?.classList.toggle('fa-play', !state?.playing);
  }
  $('dash-m-prev').onclick = () => { getMusic()?.prev?.(); setTimeout(syncMusic, 120); };
  $('dash-m-next').onclick = () => { getMusic()?.next?.(); setTimeout(syncMusic, 120); };
  $('dash-m-play').onclick = () => { getMusic()?.toggle?.(); setTimeout(syncMusic, 120); };
  syncMusic();
  setInterval(syncMusic, 500);

  // 4. Recent Signals & Banners
  let homeContent, listDisplay;
  function renderDashboardLists() {
    if (!homeContent) return;
    const feed = gridCfg.elements?.['recent-feed'] || {};
    const rows = feed.rows || 5, showBoard = feed.board !== false, showDate = feed.date !== false;
    const bannerRows = gridCfg.elements?.['banners-list']?.rows || 6;
    const bannerLines = gridCfg.elements?.['banners-list']?.bannerLines || 0;
    const bannerOwn = !!gridCfg.elements?.['banners-list']?.bannerOwn;
    const display = [rows, showBoard, showDate, bannerRows, bannerLines, bannerOwn].join(',');
    if (display === listDisplay) return;
    listDisplay = display;
    renderRecent($('dash-recent-list'), rows, showBoard, showDate);
    renderQuickBanners($('dash-banner-quick'), bannerRows, bannerLines, bannerOwn);
  }
  function renderRecent(rList, rows, showBoard, showDate) {
    rList.replaceChildren();
    const recent = homeContent.recent || [];
    if (!recent.length) {
      rList.append(el('p', '아직 도착한 소식이 없어요.', 'dash-muted'));
    } else {
      for (const row of recent.slice(0, rows)) {
        const guest = row.type === 'guestbook';
        const href = `${row.type}/?${guest ? 'book' : 'board'}=${encodeURIComponent(row.slug)}` + (guest ? `&entry=${row.id}#/p/${row.page}` : `#/post/${row.id}`);
        const a = el('a', undefined, 'recent-row');
        a.href = new URL(href, root).href;
        if (showBoard) a.append(el('span', row.board_title, 'r-board'));
        a.append(el('span', row.label || '이미지 메시지', 'r-label'));
        if (showDate) a.append(el('time', (row.created_at || '').slice(5, 10)));
        if (!showBoard || !showDate) a.style.gridTemplateColumns = (showBoard ? 'auto ' : '') + 'minmax(0, 1fr)' + (showDate ? ' auto' : '');
        rList.append(a);
      }
    }

  }
  function renderQuickBanners(qList, bannerRows, bannerLines, bannerOwn = false) {
    qList.replaceChildren();
    const norm = u => (u || '').trim().replace(/\/+$/, '');
    const ownRaw = bannerOwn && homeContent.own_banner && (homeContent.own_banner.image_url || homeContent.own_banner.name)
      ? { ...homeContent.own_banner, _own: true } : null;
    const base = (homeContent.banners || []).filter(r => !(ownRaw && ownRaw.image_url && norm(r.image_url) === norm(ownRaw.image_url) && norm(r.site_url) === norm(ownRaw.site_url)));
    const banners = (ownRaw ? [ownRaw, ...base] : base).slice(0, bannerRows);
    qList.toggleAttribute('data-banner-lines', !!bannerLines);
    qList.style.setProperty('--banner-line-columns', Math.max(1, Math.ceil(banners.length / (bannerLines || 1))));
    if (!banners.length) {
      qList.append(el('p', '아직 연결된 배너가 없어요.', 'dash-muted-light'));
    } else {
      for (const row of banners) {
        const a = el('a');
        if (row._own) a.dataset.ownBanner = '1';
        if (row.site_url) {
          a.href = row.site_url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
        a.title = row._own ? ((row.name || '내 배너') + ' (내 배너)') : (row.name || 'BANNER');
        const img = el('img');
        img.src = row.image_url;
        img.alt = (row.name || '배너') + ' 배너';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        a.append(img);
        if (row.has_new) { const b = el('em', 'N', 'banner-new-badge'); b.setAttribute('aria-label', '새 글'); a.append(b); }
        qList.append(a);
      }
    }

  }

  function renderHome(homeData, user) {
    homeContent = homeData;
    listDisplay = '';
    renderDashboardLists();
    // Full banner modal
    window.NHBanners.notice(homeData.banner_notice);
    const banners = homeData.banners || [];
    const bList = $('banner-list');
    bList.replaceChildren();
    if (!banners.length) bList.append(el('p', '아직 연결된 배너가 없어요.', 'dash-muted'));
    for (const row of banners) {
      const entry = el('article', undefined, 'banner-entry');
      const a = el('a');
      a.href = row.site_url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      const img = el('img'); img.src = row.image_url; img.alt = row.name + ' 배너'; img.loading = 'lazy';
      a.append(img, el('span', row.name, 'banner-name'));
      if (row.has_new) { const b = el('em', 'N', 'banner-new-badge'); b.setAttribute('aria-label', '새 글'); a.append(b); }
      entry.append(a); bList.append(entry);
    }
    const form = $('banner-form');
    form.hidden = !user?.admin;
    form.onsubmit = async e => {
      e.preventDefault();
      try {
        const fd = new FormData(form);
        await api('home_banner', { image_url: fd.get('image_url'), site_url: fd.get('site_url'), name: fd.get('name') }, user.csrf);
        form.reset();
        $('banner-status').textContent = '배너를 추가했어요.';
        const fresh = await api('home');
        renderHome(fresh, user);
      } catch (err) {
        $('banner-status').textContent = err.message;
      }
    };
  }

  // 기본 테마는 브라우저 설정, 복제본은 테마에 저장된 설정을 써요.
  const GRID_KEY = 'wakku-dash-grid';
  const studio = new URLSearchParams(location.search).has('studio');
  const studioGrid = studio ? window.WakkuStudioDraft?.dashboard : null;
  let activeGrid = studio ? null : window.WakkuBoot?.theme?.dashboard;
  let savedGrid = window.WakkuBoot?.dashboardGrid;
  let gridCfg, editor;
  const CARDS = [
    { id: 'clock', label: '시계 / 인사', title: '', tone: 'black' },
    { id: 'music', label: '뮤직 플레이어', title: 'NOW PLAYING', tone: 'white' },
    { id: 'intro', label: '인트로', title: 'INTRO', tone: 'gray' },
    { id: 'date', label: '날짜 / 일정', title: 'NO EVENTS TODAY', tone: 'white' },
    { id: 'recent', label: '최근 글', title: 'RECENT SIGNALS', tone: 'white' },
    { id: 'banners', label: '배너', title: 'BANNERS', tone: 'black' }
  ];
  const GRID_ITEMS = [{ id: 'sidebar', title: '' }, ...CARDS].map(c => ({
    ...c, card: document.querySelector(`[data-card="${c.id}"]`), heading: document.querySelector(`[data-title-for="${c.id}"]`),
  })).filter(c => c.card);
  const elements = Object.entries(window.WakkuDashboardElements || {}).flatMap(([key, spec]) => {
    const node = document.querySelector(spec.selector);
    if (!node) return [];
    const id = 'dash-el-' + key;
    node.dataset.dashId = id;
    if (spec.kind === 'text' || spec.kind === 'link') {
      if (!defaultText.has(node)) defaultText.set(node, node.textContent);
    }
    return [{ key, id, node, kind: spec.kind, href: node.getAttribute('href') }];
  });
  const gridView = () => matchMedia('(max-width: 740px)').matches ? 'm' : 'd';
  const loose = window.WakkuPresetPlacement($('dashboard-container'));
  const floatingPos = (value, at) => value.floating?.[at] || value.floating?.d || value.floating?.m;
  const defaultPos = { x: 0, y: 0, w: 100, r: 0 };
  function placeCard(card, pos = defaultPos) {
    card.style.translate = pos.x || pos.y ? `${pos.x}% ${pos.y}%` : '';
    card.style.width = pos.w === 100 && !pos.sizedWidth ? '' : pos.w + '%';
    card.style.height = pos.h ? pos.h + 'px' : '';
    card.style.rotate = pos.r ? pos.r + 'deg' : '';
  }
  function placeElement(node, pos = defaultPos) {
    placeCard(node, pos);
    node.classList.toggle('dash-positioned', !!(pos.x || pos.y || pos.r || pos.w !== 100 || pos.h || pos.sizedWidth));
  }
  function applyElement({ node, kind, href }, value, view) {
    window.WakkuPresetMotion(node, value);
    const size = view === 'm' ? value.ms || value.size : value.size;
    node.classList.toggle('dash-element-hidden', value.hidden === true || value.deleted === true);
    node.style.fontSize = size ? size + 'px' : '';
    // 요소마다 고른 글꼴은 사이트 “기본 글꼴”보다 앞서요.
    if (value.font) node.style.setProperty('font-family', `"${value.font}", "Pretendard Variable", sans-serif`, 'important'); else node.style.removeProperty('font-family');
    node.style.fontWeight = value.weight || '';
    node.style.fontStyle = typeof value.italic === 'boolean' ? (value.italic ? 'italic' : 'normal') : '';
    node.style.letterSpacing = value.spacing ? value.spacing / 100 + 'em' : '';
    node.style.textAlign = value.align || '';
    node.style.backgroundColor = value.bgc || '';
    node.style.opacity = value.opacity == null || value.opacity === 100 ? '' : value.opacity / 100;
    node.style.setProperty('color', value.color || '', 'important');
    node.style.setProperty('--dash-element-ink', value.color || '');
    node.classList.toggle('dash-custom-ink', !!value.color);
    if (kind === 'text' || kind === 'link') {
      if (typeof value.text === 'string') customText.set(node, value.text);
      else customText.delete(node);
      setText(node, defaultText.get(node));
    }
    if (kind === 'link') {
      let link;
      try { if (value.link) link = new URL(value.link, root); } catch { /* Keep the original link while typing. */ }
      node.setAttribute('href', link && /^https?:$/.test(link.protocol) ? link.href : href);
      if (value.openMode === 'popup') {
        node.setAttribute('aria-haspopup', 'dialog');
        node.setAttribute('aria-controls', 'intro-panel');
      } else {
        node.removeAttribute('aria-haspopup');
        node.removeAttribute('aria-controls');
      }
    }
    if (kind === 'clock' || kind === 'date') {
      node.dataset.dashFormat = value.fmt || '';
      if (kind === 'clock') node.dataset.dashSeconds = value.sec ? '1' : '';
    }
    placeElement(node, value[view] || defaultPos);
  }
  function loadGridCfg() {
    try { return JSON.parse(localStorage.getItem(GRID_KEY)) || {}; } catch { return {}; }
  }
  // 카드 순서(복제본 설정 order): 기본 배치에서 i번째 카드가 있던 자리(grid-area)에 order의 i번째 카드를 놓아요.
  // 화면 크기마다 바뀌는 배치도 그대로 따라가요. 절대 위치로 띄운 카드(자유 배치·워터마크 등)는 건드리지 않아요.
  function applyCardOrder(items, order) {
    for (const { node } of items) node.style.gridArea = '';
    if (!Array.isArray(order) || !order.length) return;
    const movable = items.filter(({ node }) => !['absolute', 'fixed'].includes(getComputedStyle(node).position));
    const slots = movable.map(({ node }) => { const s = getComputedStyle(node); return [s.gridRowStart, s.gridColumnStart, s.gridRowEnd, s.gridColumnEnd].join(' / '); });
    const ids = movable.map(item => item.id);
    const seq = [...order.filter(id => ids.includes(id)), ...ids.filter(id => !order.includes(id))];
    seq.forEach((id, i) => { movable.find(item => item.id === id).node.style.gridArea = slots[i]; });
  }
  let todayEvents = null;
  function paintToday(settings) {
    const node = $('dash-events');
    node.classList.toggle('events-list', settings.eventLayout === 'list');
    node.classList.toggle('events-inline', settings.eventLayout === 'inline');
    if (!todayEvents.length) return;
    const labels = todayEvents.slice(0, settings.eventLimit || 1).map(event => window.WakkuTodayEvents.label(event, settings));
    const remaining = todayEvents.length - labels.length;
    const summary = remaining && !settings.eventLimit && !settings.eventLayout ? ` 외 ${remaining}건` : '';
    node.dataset.defaultTitle = labels.join(settings.eventLayout === 'list' ? '\n' : ' · ') + summary;
  }
  function applyGridCfg(cfg, edit = editor) {
    loose.restore();
    gridCfg = cfg;
    editor = edit;
    if (todayEvents !== null) paintToday(cfg.elements?.['date-events'] || {});
    for (const { id, card, heading, title } of GRID_ITEMS) {
      const v = cfg[id] || {};
      window.WakkuPresetMotion(card, v);
      if (id === 'music') window.WakkuPresetMusic.layout(card, v);
      card.classList.toggle('dash-card-hidden', v.hidden === true || v.deleted === true);
      if (v.tone) card.dataset.tone = v.tone; else delete card.dataset.tone;
      for (const key of ['background', 'ink', 'accent']) {
        const color = /^#[a-f0-9]{6}$/i.test(v[key] || '') ? v[key] : '';
        card.classList.toggle('dash-palette-' + key, !!color);
        card.style.setProperty('--dash-palette-' + key, color);
      }
      const text = typeof v.title === 'string' ? v.title.trim() : '';
      if (heading) setText(heading, text || heading.dataset.defaultTitle || title || defaultText.get(heading));
      if (studioGrid || activeGrid || savedGrid) placeCard(card, v[gridView()] || defaultPos);
    }
    if (studioGrid || activeGrid || savedGrid) applyCardOrder(GRID_ITEMS.filter(item => item.id !== 'sidebar').map(item => ({ id: item.id, node: item.card })), cfg.order);
    if (studioGrid || activeGrid || savedGrid) {
      const view = gridView();
      for (const element of elements) applyElement(element, cfg.elements?.[element.key] || {}, view);
      tick();
      renderDashboardLists();
    }
    const events = $('dash-events'), settings = cfg.elements?.['date-events'] || {};
    if (settings.eventStyle === 'highlight' && todayEvents?.length && typeof settings.text !== 'string' && !cfg.date?.title?.trim()) {
      const first = window.WakkuTodayEvents.label(todayEvents[0], settings);
      events.replaceChildren(el('span', first, 'event-first'), events.dataset.defaultTitle.slice(first.length));
    } else if (events.querySelector('.event-first')) {
      events.textContent = events.textContent;
    }
    for (const { key, node } of elements) {
      const values = cfg.elements?.[key];
      if (values?.detached) loose.detach(node, floatingPos(values, gridView()) || loose.measure(node));
    }
    copies.apply(cfg, editor);
  }
  const copies = window.WakkuPresetCopies = window.WakkuCreatePresetCopies($('dashboard-container'), gridView, (source, node, value) => {
    const spec = elements.find(item => item.node === source);
    if (!spec) return;
    defaultText.set(node, source.textContent);
    applyElement({ ...spec, node }, value, gridView());
    if (homeContent && spec.key === 'recent-feed') renderRecent(node, value.rows || 5, value.board !== false, value.date !== false);
    if (homeContent && spec.key === 'banners-list') renderQuickBanners(node, value.rows || 6, value.bannerLines || 0, !!value.bannerOwn);
    if (spec.key === 'date-events' && todayEvents) {
      const labels = todayEvents.slice(0, value.eventLimit || 1).map(event => window.WakkuTodayEvents.label(event, value));
      if (typeof value.text !== 'string') node.textContent = labels.join(value.eventLayout === 'list' ? '\n' : ' · ');
    }
  }, (_, card, value) => {
    window.WakkuPresetMotion(card, value);
    if (card.dataset.card === 'music') window.WakkuPresetMusic.layout(card, value);
    if (value.tone) card.dataset.tone = value.tone;
    for (const key of ['background', 'ink', 'accent']) {
      const color = value[key] || '';
      card.classList.toggle('dash-palette-' + key, !!color);
      card.style.setProperty('--dash-palette-' + key, color);
    }
  });
  applyGridCfg(studioGrid || activeGrid || savedGrid || loadGridCfg());
  window.WakkuBindIntroPopup(root, $('dash-intro-link'), () => gridCfg.elements?.['intro-link'] || {});
  addEventListener('resize', () => { if (studioGrid || activeGrid || savedGrid) applyGridCfg(gridCfg); });
  if (studioGrid) {
    document.body.classList.add('dash-studio-edit');
    const editable = [
      ...GRID_ITEMS.map(({ id, card }) => ({ id: 'dash-' + id, node: card, position: view => gridCfg[id]?.[view], place: placeCard })),
      ...elements.map(({ id, key, node }) => ({ id, node, position: view => {
        const values = gridCfg.elements?.[key] || {};
        return values.detached ? floatingPos(values, view) || loose.measure(node) : values[view];
      }, place: (node, pos) => loose.has(node) ? loose.place(node, pos) : placeElement(node, pos) })),
    ];
    let selected;
    const select = (selection, ids = [selection]) => {
      selected = editable.find(({ id }) => selection === id);
      copies.select(ids);
      editable.forEach(item => item.node.classList.toggle('dash-card-selected', ids.includes(item.id)));
    };
    window.WakkuDashboard = { apply: applyGridCfg, select,
      previewPosition: (id, pos) => {
        if (copies.position(id, pos)) return;
        const target = editable.find(item => item.id === id);
        if (target) target.place(target.node, pos);
      },
      measureElement: id => {
        const node = elements.find(item => item.id === id)?.node;
        return node ? loose.measure(node) : copies.measure(id);
      },
      defaultText: id => copies.defaultText(id) ?? defaultText.get(elements.find(el => el.id === id)?.node) };
    const round = value => Math.round(value * 100) / 100;
    const isLocked = id => {
      if (!id.startsWith('dash-el-')) return gridCfg[id.slice(5)]?.locked;
      const key = id.slice(8), specs = window.WakkuDashboardElements;
      for (let parent = key; parent; parent = specs[parent]?.parentElement) {
        if (gridCfg.elements?.[parent]?.locked) return true;
        if (gridCfg.elements?.[parent]?.detached) return false;
      }
      return gridCfg[specs[key]?.card]?.locked;
    };
    addEventListener('keydown', e => {
      if (!selected || !editor || e.target.closest?.('input,textarea,select,[contenteditable]')) return;
      const shift = { ArrowLeft: ['x', -1], ArrowRight: ['x', 1], ArrowUp: ['y', -1], ArrowDown: ['y', 1] }[e.key];
      if (!shift) return;
      if (isLocked(selected.id)) return;
      e.preventDefault();
      const [axis, sign] = shift, view = gridView(), id = selected.id;
      const position = selected.position(view) || defaultPos;
      editor.onMove(id, view, { ...position, [axis]: round(position[axis] + sign * (e.shiftKey ? 2 : .5)) });
    });
    for (const { card } of GRID_ITEMS) {
      card.addEventListener('click', e => {
        if (window.WakkuStudioClickAllowed && e.target.closest('a[href]')) return;
        e.preventDefault(); e.stopPropagation();
      }, true);
    }
    for (const { id, node, position, place } of editable) {
      node.addEventListener('pointerdown', e => {
        if (!editor || e.button !== 0) return;
        e.stopPropagation();
        if (!e.shiftKey && !isLocked(id) && window.WakkuStudioDragSelection?.(e, id, node)) {
          e.preventDefault();
          return;
        }
        editor.onSelect(id, e.shiftKey);
        // 메뉴 링크는 끌기용 포인터 고정을 하지 않아야 클릭이 링크에 닿아 그 화면으로 이동해요.
        if (e.shiftKey || isLocked(id) || e.pointerType === 'touch' || e.target.closest('#dash-nav-list a')) return;
        e.preventDefault();
        const view = gridView(), start = position(view) || defaultPos;
        const bounds = loose.has(node) ? loose.bounds() : node;
        const width = Math.max(1, bounds.offsetWidth), height = Math.max(1, bounds.offsetHeight);
        const snap = window.WakkuStudioGridSnap?.(node);
        let next = start;
        const move = evt => {
          const delta = [evt.clientX - e.clientX, evt.clientY - e.clientY];
          if (Math.hypot(...delta) < 2 && next === start) return;
          const [dx, dy] = snap ? snap(...delta) : delta;
          next = { ...start, x: round(start.x + dx / width * 100), y: round(start.y + dy / height * 100) };
          place(node, next);
        };
        const end = evt => {
          node.removeEventListener('pointermove', move);
          node.removeEventListener('lostpointercapture', end);
          node.removeEventListener('pointerup', end);
          if (evt.type === 'pointerup' && next !== start) {
            if (id.startsWith('dash-el-') && editor.onDetach && loose.outsideCard(node, evt.clientX, evt.clientY)) {
              editor.onDetach(id, view, loose.measure(node));
            } else editor.onMove(id, view, next);
          } else place(node, start);
        };
        node.setPointerCapture(e.pointerId);
        node.addEventListener('pointermove', move);
        node.addEventListener('lostpointercapture', end);
        node.addEventListener('pointerup', end);
      });
    }
  }
  // 오늘 일정: 첫 번째 캘린더에서 읽어 날짜 카드에 보여줘요. 관리자가 문구를 직접 정했으면 그 문구가 우선이에요.
  async function renderToday(boards) {
    todayEvents = (await window.WakkuTodayEvents.load(boards)).rows;
    applyGridCfg(gridCfg);
  }

  // Banner dialog open/close
  const dialog = $('banner-panel');
  $('banner-open').onclick = () => dialog?.showModal?.();
  window.WakkuBannerOpen = (_trigger, config) => {
    if (config) window.WakkuTheme?.bannerStyle(config);
    dialog?.showModal?.();
  };
  dialog?.addEventListener('close', () => window.WakkuTheme?.bannerStyle({}));
  dialog?.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  document.querySelector('[data-close="banner-panel"]')?.addEventListener('click', () => dialog?.close?.());

  // Boot
  Promise.all([
    window.WakkuBoot ? Promise.resolve(window.WakkuBoot) : api('site'),
    api('me').catch(() => ({})),
    api('home').catch(() => ({ recent: [], banners: [] }))
  ]).then(([siteData, user, homeData]) => {
    buildSidebar(siteData, user);
    if (!studio && siteData.theme?.dashboard) activeGrid = siteData.theme.dashboard;
    savedGrid = siteData.dashboardGrid;
    applyGridCfg(studioGrid ? gridCfg : activeGrid || savedGrid || gridCfg);
    renderHome(homeData, user);
    syncMusic();
    renderToday(siteData.boards || []).catch(() => { /* 일정을 못 읽으면 기본 문구를 둬요 */ });
  });
})();
