'use strict';
// 공통 메뉴와 로그인 상태는 하위 폴더 설치 경로를 기준으로 연결해요.
(() => {
  const src = new URL(document.currentScript.src);
  const root = new URL('../', src);
  // DESKTOP(w)·NEWSPAPER(n)·KEY VISUAL(k)·MAG COVER(j)·OBI(o)·HUD(s)·GRID(g)는 MONO에 바깥 틀만 더한 테마예요: [html 클래스, 틀 CSS]
  const FRAMES = { w: ['desk', 'frame-desktop.css'], n: ['news', 'frame-news.css'], k: ['f-kv', 'frame-kv.css'], j: ['f-mag', 'frame-mag.css'],
    o: ['f-obi', 'frame-obi.css'], s: ['f-hud', 'frame-hud.css'], g: ['f-grid', 'frame-grid.css'] };
  let studio = null;
  try { studio = parent !== window && parent.WakkuStudioPreview?.(window); } catch { /* Separate origin. */ }
  if (studio) {
    window.WakkuThemeLock = true;
    window.WakkuStudioDraft = studio.draft;
    document.addEventListener('click', e => {
      const a = e.target.closest?.('a[href]'); if (!a || e.defaultPrevented) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) { e.preventDefault(); return; }
      const path = url.pathname.slice(root.pathname.length);
      if (/^(admin|install|api)\//.test(path)) { e.preventDefault(); return; }
      if (!path || path === 'index.php') {
        const home = studio.draft?.homeMode === 'layers' ? 'themes/custom/index.html?edit=1'
          : FRAMES[studio.builtin || studio.draft?.frame] ? 'themes/mono/frame.html'
          : studio.builtin === 'd' || studio.draft?.dashboard ? 'themes/dashboard/index.html'
          : studio.draft ? 'themes/custom/index.html?edit=1' : 'themes/mono/poster.html';
        const next = new URL(url.searchParams.get('p') || home, root);
        if (next.origin !== root.origin || !next.pathname.startsWith(root.pathname)) { e.preventDefault(); return; }
        if (studio.builtin) next.searchParams.set('look', studio.builtin);
        next.searchParams.set('studio', '1');
        e.preventDefault(); e.stopImmediatePropagation(); location.assign(next.href); return;
      }
      if (studio.builtin) url.searchParams.set('look', studio.builtin);
      if (url.pathname === location.pathname && url.search === location.search && url.hash) return;
      url.searchParams.set('studio', '1');
      e.preventDefault(); e.stopImmediatePropagation(); location.assign(url.href);
    }, true);
  }
  // 배경 색감은 성운 그라데이션을 그리는 캔버스(poster.js·sky2.js·bg.js)가 매 프레임 읽어 가서, 별·행성은 건드리지 않아요.
  const bgApply = b => { if (b) window.WakkuBgState = b; };
  // 공통 색 토큰. 비어 있으면 CSS의 기본값(var 폴백)을 써요. 어두운 UI: pt·pt2·ink·bgc / 밝은 종이 카드: pa·pnk.
  // 진한·연한 변형(-d/-l)과 rgb 값은 기준 색에서 계산해 같이 바꿔요.
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (h, to, r) => '#' + rgb(h).map((v, i) => Math.round(v + (to[i] - v) * r).toString(16).padStart(2, '0')).join('');
  const BLACK = [0, 0, 0], WHITE = [255, 255, 255];
  const TOKENS = { pt: ['--pt', { '-rgb': 1, '-d': h => mix(h, BLACK, .3), '-l': h => mix(h, WHITE, .4) }],
    pt2: ['--pt2', { '-rgb': 1, '-l': h => mix(h, WHITE, .45) }], pa: ['--pa', { '-rgb': 1, '-d': h => mix(h, BLACK, .25) }],
    pbg: ['--pbg', {}], pnk: ['--pnk', { '-rgb': 1, '2': h => mix(h, WHITE, .12) }], ink: ['--ink', {}], bgc: ['--bg', {}] };
  const MONO = { pt: '#111111', pt2: '#555555', ink: '#111111', bgc: '#f2f1ed', pa: '#111111', pbg: '#ffffff', pnk: '#111111', pl1: '#111111', pl2: '#777777', pl3: '#bbbbbb' };
  // 그림 위 오버레이 틀(기본 테마)은 MONO 팔레트에 자기 강조색을 포인트 색으로 얹어요. 게시판 글자에도 쓰이는 색이라
  // 형광색 틀(HUD·GRID)은 같은 색조의 진한 색을 써요(형광 강조색은 틀 CSS의 --fa가 장식에만 써요).
  const FRAME_PT = { k: '#e63946', j: '#e6261f', o: '#c83e2b', s: '#557200', g: '#8a5a00' };
  const DASHBOARD = { pt: '#111111', pt2: '#555555', ink: '#111111', bgc: '#f2f1ed', pa: '#111111', pbg: '#ffffff', pnk: '#111111' };
  const colorApply = b => {
    if (!b) return;
    const st = document.documentElement.style;
    for (const [k, [name, ext]] of Object.entries(TOKENS)) {
      const on = /^#[0-9a-f]{6}$/i.test(b[k]);
      if (on) st.setProperty(name, b[k]); else st.removeProperty(name);
      for (const [suffix, fn] of Object.entries(ext)) {
        if (!on) st.removeProperty(name + suffix); else st.setProperty(name + suffix, fn === 1 ? rgb(b[k]).join(',') : fn(b[k]));
      }
    }
  };
  const bgAll = b => { bgApply(b); colorApply(b); };
  // WakkuThemeLock: 관리자 > 테마 꾸미기 미리보기가 걸어 두면, 서버에서 늦게 도착한 저장값이 임시 편집을 덮어쓰지 못해요.
  window.WakkuBg = { apply: (b, force) => { if (!window.WakkuThemeLock || force) bgAll(b); } };
  // 글자 꾸미기·FX(눈·벚꽃 등)는 theme.js가 맡아요. 서버 값(WakkuThemeData)이 먼저 오든 스크립트가 먼저 오든 한 번씩 적용돼요.
  { const s = document.createElement('script'); s.src = new URL('theme.js', document.currentScript.src).href + new URL(document.currentScript.src).search; s.onload = () => { if (studio) window.WakkuTheme.apply(studio.draft); else if (!window.WakkuThemeLock) window.WakkuTheme.apply(window.WakkuThemeData); }; document.head.append(s); }
  const monoCss = () => { if (!document.querySelector('link[href*="mono.css"]')) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('assets/mono.css', root).href })); };
  const dashCss = () => { if (!document.querySelector('link[href*="dashboard.css"]')) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('assets/dashboard.css', root).href })); };
  try { bgAll(JSON.parse(localStorage.getItem('wakku-bg'))); } catch (e) { /* 저장값 없음 */ }
  // MONO / DASHBOARD는 저장해 둔 값으로 먼저 입혀서, 페이지를 옮길 때 어두운 화면이 번쩍이지 않게 해요.
  try { if (localStorage.getItem('wakku-mono') === '1') { document.documentElement.classList.add('mono'); monoCss(); } } catch (e) { /* 저장값 없음 */ }
  try { if (localStorage.getItem('wakku-dashboard') === '1' && !document.body?.classList.contains('ct')) { document.documentElement.classList.add('dashboard'); dashCss(); } } catch (e) { /* 저장값 없음 */ }
  // DASHBOARD 하위 화면 2안·메뉴 너비도 미리 입혀요. 안 그러면 서버 응답 전까지 1안 사이드바로 그렸다가 바뀌며 메뉴가 꿈틀거려요.
  try {
    const sub = JSON.parse(localStorage.getItem('wakku-dash-sub') || '{}');
    if (document.documentElement.classList.contains('dashboard')) {
      document.documentElement.classList.toggle('dash-framed', !!sub.framed);
      if (Number(sub.side) > 0) document.documentElement.style.setProperty('--dash-side-w', Number(sub.side) + 'px');
    }
  } catch (e) { /* 저장값 없음 */ }
  const frameApply = key => {
    for (const [k, [cls, file]] of Object.entries(FRAMES)) {
      document.documentElement.classList.toggle(cls, k === key);
      if (k === key && !document.querySelector(`link[href*="${file}"]`)) {
        const css = new URL('assets/' + file, root);
        css.search = src.search;
        document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: css.href }));
      }
    }
  };
  try {
    const saved = localStorage.getItem('wakku-frame') || '';   // 'w' · 'n', 복제본이면 뒤에 '*'
    if (FRAMES[saved[0]]) { frameApply(saved[0]); document.documentElement.classList.toggle('frame-custom', saved[1] === '*'); }
  } catch (e) { /* 저장값 없음 */ }
  // 모바일 미니 플레이어(껍데기)가 떠 있으면 DESKTOP의 독이 가려지지 않게 알려요.
  setInterval(() => {
    if (!document.documentElement.classList.contains('desk')) return;
    try { document.documentElement.classList.toggle('has-mini', !!parent.document.querySelector('.mp-mini.show')); } catch (e) { /* 껍데기 없음 */ }
  }, 1000);
  window.WakkuRoot = root;
  // 뮤직 플레이어를 품은 껍데기(index.php)가 이 페이지를 iframe으로 띄워요. 단독으로 열리면 껍데기 안으로 보내고, 안에서는 현재 주소·제목·색을 껍데기에 알려요.
  const rel = () => location.pathname.slice(root.pathname.length) + location.search + location.hash;
  if (window.top === window.self) { location.replace(new URL('?p=' + encodeURIComponent(rel()), root)); return; }
  const notify = () => {
    const st = document.documentElement.style;
    try { parent.postMessage({ wakkuNav: rel(), title: document.title, vars: ['--pt', '--pt-rgb', '--pt2', '--ink', '--bg'].map(k => [k, st.getPropertyValue(k)]) }, location.origin); } catch (e) { /* 껍데기 없음 */ }
  };
  addEventListener('hashchange', notify);
  document.addEventListener('click', e => {   // 바깥 사이트 링크는 새 탭으로: iframe 안에서 열면 막히는 곳이 많고 음악도 끊겨요.
    const a = e.target.closest && e.target.closest('a[href]');
    if (a && !a.target && a.origin !== location.origin && /^https?:$/.test(a.protocol)) { a.target = '_blank'; a.rel = 'noopener'; }
  }, true);
  // 메뉴 프리셋(top·top-icon·side·side-icon). html[data-nav]로 CSS가 배치를 바꾸고, 아이콘 프리셋일 때만 FontAwesome을 불러와요.
  const NAVP = new URLSearchParams(location.search).get('navpreview');   // 관리자 > 사이트 설정의 메뉴 스타일 미리보기
  const navApply = n => {
    if (NAVP) n = NAVP;
    n = ['top', 'top-icon', 'top-center', 'top-float', 'side', 'side-icon', 'side-right', 'bottom', 'bottom-text', 'float', 'float-right', 'editorial', 'index', 'dock', 'dock-text', 'drawer', 'command'].includes(n) ? n : 'top';
    document.documentElement.dataset.nav = n;
    if (!['top', 'top-center', 'side', 'side-right', 'editorial', 'index', 'bottom-text', 'dock-text', 'drawer'].includes(n) && !document.getElementById('fa-css')) {
      const l = Object.assign(document.createElement('link'), { id: 'fa-css', rel: 'stylesheet', href: 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css' });
      document.head.append(l);
    }
    if (!NAVP && !studio) try { localStorage.setItem('wakku-nav', n); } catch (e) { /* 저장 불가 */ }
  };
  try { navApply(localStorage.getItem('wakku-nav')); } catch (e) { navApply('top'); }
  if (document.documentElement.classList.contains('dashboard')) document.documentElement.dataset.nav = 'top';   // DASHBOARD는 메뉴 위치를 틀이 정해요(applySite와 같음)
  // 메뉴 글자를 span.nl로 감싸 아이콘만 보기 프리셋에서 글자를 숨길 수 있게 해요.
  const labelNodes = (menu, a) => {
    if (menu.icon) {
      const ic = document.createElement('span'); ic.className = 'ic'; ic.setAttribute('aria-hidden', 'true');
      ic.append(Object.assign(document.createElement('i'), { className: menu.icon }));
      a.append(ic); a.classList.add('has-ic');
    }
    a.append(Object.assign(document.createElement('span'), { className: 'nl', textContent: menu.label }));
    a.title = menu.label;
  };
  const queryKey = type => type === 'board' ? 'board' : type === 'calendar' ? 'calendar' : type === 'album' ? 'album' : 'book';
  const header = document.querySelector('header.nav');
  if (!header) return;
  // 메뉴 검색 팔레트(command 프리셋): 메뉴 링크를 모아 입력으로 거르고, 방향키+Enter로 이동해요.
  let cmd = null;
  const cmdClose = () => { if (cmd) { cmd.remove(); cmd = null; } };
  const cmdOpen = () => {
    if (cmd) return;
    const items = [...header.querySelectorAll('nav a')];
    cmd = document.createElement('div'); cmd.className = 'cmd';
    const panel = document.createElement('div'); panel.className = 'cmd-panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', '메뉴 검색');
    const input = document.createElement('input'); input.placeholder = '이동할 메뉴를 입력하세요'; input.setAttribute('aria-label', '메뉴 검색');
    const list = document.createElement('div'); list.className = 'cmd-list';
    let rows = [], sel = 0;
    const mark = () => rows.forEach((r, i) => r.classList.toggle('on', i === sel));
    const render = q => {
      const k = q.trim().toLowerCase();
      rows = items.filter(a => a.title.toLowerCase().includes(k)).map(a => {
        const r = document.createElement('a'); r.href = a.href; r.append(...[...a.childNodes].map(n => n.cloneNode(true))); return r;
      });
      sel = 0; list.replaceChildren(...rows); mark();
    };
    input.addEventListener('input', () => render(input.value));
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (rows.length) { sel = (sel + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length; mark(); rows[sel].scrollIntoView({ block: 'nearest' }); }
      } else if (e.key === 'Enter' && rows[sel]) location.href = rows[sel].href;
    });
    cmd.addEventListener('mousedown', e => { if (e.target === cmd) cmdClose(); });
    panel.append(input, list); cmd.append(panel); document.body.append(cmd); render(''); input.focus();
  };
  // 유동형 프리셋의 열기 버튼. 다른 프리셋에서는 CSS가 숨겨요.
  const fab = document.createElement('button'); fab.type = 'button'; fab.className = 'nav-fab'; fab.setAttribute('aria-label', '메뉴 열기'); fab.setAttribute('aria-expanded', 'false');
  fab.textContent = '☰';
  const fabSet = open => {
    header.classList.toggle('fab-open', open);
    fab.setAttribute('aria-expanded', String(open));
    fab.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
    fab.textContent = open ? '✕' : '☰';
    header.querySelectorAll('.nav-group').forEach(g => {
      const active = open && !!g.querySelector('.nav-group-btn.cur');
      g.classList.toggle('open', active);
      g.querySelector('.nav-group-btn')?.setAttribute('aria-expanded', String(active));
    });
  };
  fab.addEventListener('click', () => { if (document.documentElement.dataset.nav === 'command') cmdOpen(); else fabSet(!header.classList.contains('fab-open')); });
  document.addEventListener('click', e => { if (!header.contains(e.target) || e.target === header) fabSet(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { fabSet(false); cmdClose(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && document.documentElement.dataset.nav === 'command') { e.preventDefault(); cmdOpen(); }
  });
  header.prepend(fab);
  const account = document.createElement('div'); account.className = 'site-account';
  const login = document.createElement('a'); login.href = new URL('admin/', root); login.textContent = '로그인';
  account.append(login); header.append(account);
  async function read(route) {
    const response = await fetch(new URL('api/index.php?r=' + route, root), { credentials: 'same-origin' });
    const out = await response.json();
    if (!response.ok || !out.success) throw new Error(out.error || '메뉴를 불러오지 못했어요.');
    return out.data;
  }
  const ready = () => { document.documentElement.classList.add('site-ready'); notify(); };
  function applySite(data) {
    if (studio) data = { ...data, theme: studio.draft, bg: studio.bg || data.bg };
    const { site, boards, menus } = data;
    navApply(site.nav);
    window.WakkuThemeData = data.theme;
    window.WakkuDashboardGrid = data.dashboardGrid;   // 기본 DASHBOARD에 저장된 설정(메뉴 너비 등). 정적 페이지는 WakkuBoot가 없어 API 값을 써요
    // MONO / DASHBOARD 테마: 관리자 색감 값 대신 각 기본 테마 팔레트를 써요.
    const look = new URLSearchParams(location.search).get('look');   // 테마 스튜디오 미리보기: ?look=c|m|d
    const isEdit = new URLSearchParams(location.search).has('edit');
    // 틀 테마의 복제본(내 테마)은 theme.frame 으로 알아봐요.
    const themeFrame = studio ? studio.draft?.frame || '' : look || isEdit ? '' : data.theme?.frame || '';
    const baseKey = studio ? studio.builtin || themeFrame : look ? look : isEdit ? '' : themeFrame || site.home;
    const frameKey = FRAMES[baseKey] ? baseKey : '';
    const mono = baseKey === 'm' || !!frameKey;
    const dash = studio ? studio.builtin === 'd' || ((!!studio.draft?.dashboard || studio.draft?.layout === 'dashboard') && !themeFrame)
      : look ? look === 'd' : !isEdit && (site.home === 'd' || ((!!data.theme?.dashboard || data.theme?.layout === 'dashboard') && !themeFrame));
    document.documentElement.classList.toggle('mono', mono);
    document.documentElement.classList.toggle('dashboard', dash);
    // 포인트(pt)와 카드 포인트(pa: 캘린더 오늘 표시·게시판 강조 등)를 같이 바꿔요.
    if (mono) data.bg = { ...data.bg, ...MONO, ...(FRAME_PT[frameKey] && !themeFrame ? { pt: FRAME_PT[frameKey], pa: FRAME_PT[frameKey] } : {}) };
    if (dash) data.bg = { ...data.bg, ...DASHBOARD };
    if (look) data.theme = null;   // 기본 테마 미리보기에는 내 테마 색·FX를 입히지 않아요
    if (!look && !studio) try { localStorage.setItem('wakku-mono', mono ? '1' : '0'); localStorage.setItem('wakku-dashboard', dash ? '1' : '0'); localStorage.setItem('wakku-frame', frameKey && frameKey + (themeFrame ? '*' : ''));
      const grid = data.theme?.dashboard || window.WakkuBoot?.dashboardGrid || data.dashboardGrid;   // theme.js globals()와 같은 우선순위
      localStorage.setItem('wakku-dash-sub', JSON.stringify({ framed: grid?.subLayout === 'frame', side: grid?.side || 0 })); } catch (e) { /* 저장 불가 */ }
    if (mono) monoCss();
    if (dash && !document.body.classList.contains('ct')) dashCss();
    frameApply(frameKey);
    if (dash) {
      document.documentElement.dataset.nav = 'top';   // 하위 화면 메뉴는 왼쪽 고정 사이드바예요
      header.dataset.initials = site.title.trim().split(/\s+/).map(w => [...w][0]).join('').slice(0, 2).toUpperCase() || 'WK';
    }
    document.documentElement.classList.toggle('frame-custom', !!themeFrame);
    // DESKTOP 독은 직접 지정한 메뉴 아이콘(FontAwesome)을 쓰니 아이콘 글꼴을 불러와요.
    if (frameKey === 'w' && !document.getElementById('fa-css')) document.head.append(Object.assign(document.createElement('link'), { id: 'fa-css', rel: 'stylesheet', href: 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css' }));
    if (frameKey) {
      document.documentElement.dataset.nav = 'top';   // 메뉴 위치는 틀이 정해요(저장된 메뉴 스타일은 그대로 둬요)
      const now = new Date();
      header.dataset.date = `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일 ${'일월화수목금토'[now.getDay()]}요일`;
    }
    if (studio?.builtin) bgAll(data.bg);
    if (studio?.draft) window.WakkuTheme?.apply(studio.draft);
    if (!window.WakkuThemeLock) { bgAll(data.bg); window.WakkuTheme?.apply(data.theme); try { localStorage.setItem('wakku-bg', JSON.stringify(data.bg)); } catch (e) { /* 저장 불가 */ } }
    // 마지막 단어는 span.lw로 감싸요: 틀 테마(MAG COVER 등)가 제호의 둘째 단어만 따로 꾸밀 수 있게. 글자는 그대로예요.
    const words = site.title.trim().split(/\s+/);
    document.querySelectorAll('.logo').forEach(el => {
      el.textContent = words.length > 1 ? words.slice(0, -1).join(' ') + ' ' : site.title;
      if (words.length > 1) el.append(Object.assign(document.createElement('span'), { className: 'lw', textContent: words.at(-1) }));
      if (el.tagName === 'A') el.href = root;
    });
    document.title = site.title;
    if (site.favicon) {
      let ic = document.querySelector('link[rel~="icon"]');
      if (!ic) { ic = document.createElement('link'); ic.rel = 'icon'; document.head.append(ic); }
      ic.href = new URL(site.favicon, root);
    }
    if (site.cursor) {
      let cs = document.getElementById('site-cursor');
      if (!cs) { cs = document.createElement('style'); cs.id = 'site-cursor'; document.head.append(cs); }
      const u = 'url("' + new URL(site.cursor, root) + '")';
      cs.textContent = `html,body{cursor:${u} 0 0,auto}a,button,select,summary,label,[role=button]{cursor:${u} 0 0,pointer}`;
    }
    const nav = header.querySelector('nav');
    if (nav) {
      nav.replaceChildren();
      // 메뉴 항목 하나를 링크로 만들어요. 연결된 공간이 없으면(삭제·비활성) null.
      const link = menu => {
        const board = boards.find(b => 'board:' + b.id === menu.target);
        const pg = menu.target.startsWith('page:') ? (data.pages || []).find(p => 'page:' + p.slug === menu.target) : null;
        if (menu.target !== 'home' && !board && !pg) return null;
        const a = document.createElement('a'); labelNodes(menu, a);
        a.href = new URL(menu.target === 'home' ? './' : pg ? (pg.slug === 'intro' ? 'themes/mono/intro.html' : 'themes/mono/intro.html?page=' + encodeURIComponent(pg.slug)) : `${board.type}/?${queryKey(board.type)}=${encodeURIComponent(board.slug)}`, root);
        if (board && (board.read_policy || 'public') === 'member') {
          a.dataset.memberLock = '1';
          const lk = document.createElement('span'); lk.className = 'nav-lock'; lk.setAttribute('aria-label', '회원 전용'); lk.textContent = '🔒';
          a.append(lk);
        }
        if (board && location.pathname.includes('/' + board.type + '/') && (new URLSearchParams(location.search).get(queryKey(board.type)) || board.type) === board.slug) {
          a.className = 'cur'; a.setAttribute('aria-current', 'page');
        }
        return a;
      };
      // 묶음(드롭다운): 누르거나 마우스를 올리면 하위 메뉴가 펼쳐져요. 보여줄 하위 메뉴가 없으면 묶음도 숨겨요.
      const group = (menu, children) => {
        const wrap = document.createElement('div'); wrap.className = 'nav-group';
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'nav-group-btn';
        btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false');
        labelNodes(menu, btn);
        btn.append(Object.assign(document.createElement('i'), { textContent: '▾' }));
        const sub = document.createElement('div'); sub.className = 'nav-sub';
        sub.append(...children);
        if (children.some(a => a.classList.contains('cur'))) btn.classList.add('cur');
        let hoverAt = 0;
        const set = open => { wrap.classList.toggle('open', open); btn.setAttribute('aria-expanded', String(open)); };
        const canHover = e => e.pointerType === 'mouse'
          && matchMedia('(hover: hover) and (pointer: fine)').matches
          && !header.classList.contains('fab-open');
        btn.addEventListener('click', e => {
          e.stopPropagation();
          if (e.pointerType === 'mouse' && wrap.classList.contains('open') && Date.now() - hoverAt < 350) return;
          const next = !wrap.classList.contains('open');
          if (next) nav.querySelectorAll('.nav-group.open').forEach(g => {
            if (g !== wrap) { g.classList.remove('open'); g.querySelector('.nav-group-btn')?.setAttribute('aria-expanded', 'false'); }
          });
          set(next);
        });
        wrap.addEventListener('pointerenter', e => {
          if (!canHover(e)) return;
          if (!wrap.classList.contains('open')) hoverAt = Date.now();
          set(true);
        });
        wrap.addEventListener('pointerleave', e => { if (canHover(e)) set(false); });
        wrap.addEventListener('focusout', e => { if (e.relatedTarget && !wrap.contains(e.relatedTarget)) set(false); });
        wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { set(false); btn.focus(); } });
        document.addEventListener('click', e => { if (!wrap.contains(e.target)) set(false); });
        document.addEventListener('pointerdown', e => { if (!header.classList.contains('fab-open') && !wrap.contains(e.target)) set(false); });
        wrap.append(btn, sub);
        return wrap;
      };
      for (const menu of menus.filter(m => !+m.parent_id)) {
        if (menu.target === 'group') {
          const kids = menus.filter(m => +m.parent_id === +menu.id).map(link).filter(Boolean);
          if (kids.length) nav.append(group(menu, kids));
        } else {
          const a = link(menu); if (a) nav.append(a);
        }
      }
    }
    const type = location.pathname.includes('/guestbook/') ? 'guestbook' : location.pathname.includes('/board/') ? 'board' : location.pathname.includes('/calendar/') ? 'calendar' : location.pathname.includes('/album/') ? 'album' : null;
    if (type) {
      const slug = new URLSearchParams(location.search).get(queryKey(type)) || type;
      const board = boards.find(b => b.type === type && b.slug === slug);
      if (board) {
        document.querySelector('.head h1').textContent = board.title;
        if (board.label) document.querySelector('.crumb').textContent = board.label;   // 관리자에서 정한 작은 글자
        document.body.dataset.skin = board.skin;
        document.title = board.title + ' · ' + site.title;
        if (type === 'guestbook' && board.write_policy === 'admin') {   // 로그인 확인 전까지 숨겨둬요.
          document.getElementById('guest-form').hidden = true;
        }
      }
    }
  }
  function applyUser(user) {
    const nav = header.querySelector('nav');
    if (nav && (user.admin || user.member)) {
      nav.querySelectorAll('.nav-lock').forEach(el => el.remove());
    }
    const mode = user.membership?.mode || 'off';
    const getJson = async route => {
      const response = await fetch(new URL('api/index.php?r=' + route, root), { credentials: 'same-origin' });
      const out = await response.json();
      if (!response.ok || !out.success) throw new Error(out.error || '요청에 실패했어요.');
      return out.data;
    };
    const postJson = async (route, payload) => {
      const response = await fetch(new URL('api/index.php?r=' + route, root), {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf },
        body: JSON.stringify(payload || {})
      });
      const out = await response.json();
      if (!response.ok || !out.success) throw new Error(out.error || '요청에 실패했어요.');
      return out.data;
    };
    const postForm = async (route, formData) => {
      const response = await fetch(new URL('api/index.php?r=' + route, root), {
        method: 'POST', credentials: 'same-origin',
        headers: { 'X-CSRF-Token': user.csrf },
        body: formData
      });
      const out = await response.json();
      if (!response.ok || !out.success) throw new Error(out.error || '요청에 실패했어요.');
      return out.data;
    };

    let unreadCount = Math.max(0, Number(user.member?.unread_notifs || 0));
    let syncAccountUnread = () => {};

    // 회원 로그인 / 가입 / 내 정보 모달
    let dlg = null;
    const ensureDialog = () => {
      if (dlg) return dlg;
      const host = document.createElement('dialog');
      host.className = 'member-dialog';
      host.setAttribute('aria-label', '로그인 및 계정');
      const head = document.createElement('div'); head.className = 'member-dialog-head';
      const titleEl = document.createElement('h2');
      const closeBtn = document.createElement('button'); closeBtn.type = 'button'; closeBtn.className = 'member-dialog-close'; closeBtn.textContent = '닫기';
      closeBtn.onclick = () => host.close();
      head.append(titleEl, closeBtn);
      const body = document.createElement('div'); body.className = 'member-dialog-body';
      const statusEl = document.createElement('p'); statusEl.className = 'member-dialog-status'; statusEl.setAttribute('role', 'status');
      const setStatus = (msg, okMsg = false) => { statusEl.textContent = msg || ''; statusEl.className = 'member-dialog-status' + (okMsg ? ' ok' : ''); };

      const field = (labelText, name, type = 'text', extra = {}) => {
        const lbl = document.createElement('label'); lbl.textContent = labelText;
        const inp = document.createElement(type === 'textarea' ? 'textarea' : 'input');
        if (type !== 'textarea') inp.type = type;
        inp.name = name;
        for (const [k, v] of Object.entries(extra)) { if (v !== undefined) inp[k] = v; }
        lbl.append(inp);
        return { lbl, inp };
      };

      // 화면 전환: 탭 대신 로그인 창의 '회원가입' 버튼, 가입 창의 '로그인' 링크로 오가요
      const switcher = (hint, label, to, kind) => {
        const box = document.createElement('div'); box.className = 'member-switch' + (kind ? ' ' + kind : '');
        const text = document.createElement('span'); text.textContent = hint;
        const btn = document.createElement('button'); btn.type = 'button'; btn.textContent = label;
        btn.onclick = () => { switchTab(to); body.querySelector('form:not([hidden]) input')?.focus(); };
        box.append(text, btn);
        return box;
      };

      // 로그인 폼
      const loginForm = document.createElement('form');
      const lUser = field('아이디', 'username', 'text', { maxLength: 32, required: true, autocomplete: 'username' });
      const lPw = field('비밀번호', 'password', 'password', { maxLength: 72, required: true, autocomplete: 'current-password' });
      const lRemWrap = document.createElement('label'); lRemWrap.className = 'member-check';
      const lRem = document.createElement('input'); lRem.type = 'checkbox'; lRem.name = 'remember';
      lRemWrap.append(lRem, document.createTextNode('자동 로그인 (30일)'));
      const lBtn = document.createElement('button'); lBtn.type = 'submit'; lBtn.className = 'member-dialog-submit'; lBtn.textContent = '로그인';
      loginForm.append(lUser.lbl, lPw.lbl, lRemWrap, lBtn, switcher('아직 계정이 없으신가요?', '회원가입', 'register'));
      loginForm.onsubmit = async e => {
        e.preventDefault(); setStatus(''); lBtn.disabled = true;
        try {
          await postJson('member_login', { username: lUser.inp.value, password: lPw.inp.value, remember: lRem.checked });
          location.reload();
        } catch (err) { setStatus(err.message); lBtn.disabled = false; }
      };

      // 회원가입 폼
      const signupForm = document.createElement('form'); signupForm.hidden = true;
      const noticeBox = document.createElement('p'); noticeBox.className = 'member-dialog-notice';
      const sNotice = user.membership?.signup_notice || '';
      const modeHint = mode === 'approval' ? '가입 신청 후 관리자 승인을 받으면 로그인할 수 있어요.' : '';
      const noticeText = [sNotice, modeHint].filter(Boolean).join('\n');
      noticeBox.textContent = noticeText; noticeBox.hidden = !noticeText;
      const rUser = field('아이디 (영문 소문자·숫자·밑줄 3~32자)', 'username', 'text', { maxLength: 32, required: true, autocomplete: 'username' });
      const rNick = field('닉네임 (1~20자)', 'nick', 'text', { maxLength: 20, required: true, autocomplete: 'nickname' });
      const rPw = field('비밀번호 (8자 이상)', 'password', 'password', { minLength: 8, maxLength: 72, required: true, autocomplete: 'new-password' });
      const rPw2 = field('비밀번호 확인', 'password2', 'password', { minLength: 8, maxLength: 72, required: true, autocomplete: 'new-password' });
      const rBio = field(mode === 'approval' ? '가입 인사말 (선택 · 관리자 확인용)' : '한마디 (선택)', 'bio', 'textarea', { rows: 2, maxLength: 300 });
      rBio.lbl.hidden = mode !== 'approval';
      const rBtn = document.createElement('button'); rBtn.type = 'submit'; rBtn.className = 'member-dialog-submit';
      rBtn.textContent = mode === 'approval' ? '가입 신청하기' : '회원가입';
      signupForm.append(noticeBox, rUser.lbl, rNick.lbl, rPw.lbl, rPw2.lbl, rBio.lbl, rBtn, switcher('이미 계정이 있으신가요?', '로그인', 'login', 'is-link'));
      signupForm.onsubmit = async e => {
        e.preventDefault(); setStatus('');
        if (rPw.inp.value !== rPw2.inp.value) { setStatus('비밀번호 확인이 일치하지 않아요.'); return; }
        rBtn.disabled = true;
        try {
          const out = await postJson('member_register', { username: rUser.inp.value, nick: rNick.inp.value, password: rPw.inp.value, bio: rBio.inp.value });
          if (out.pending) {
            signupForm.reset();
            setStatus(out.message || '가입 신청이 접수되었어요. 관리자 승인 후 로그인할 수 있어요.', true);
            rBtn.disabled = false;
          } else {
            location.reload();
          }
        } catch (err) { setStatus(err.message); rBtn.disabled = false; }
      };

      // 로그인 회원용 상단 3탭 (내 정보 / 내 활동 / 알림)
      const memberTabs = document.createElement('div'); memberTabs.className = 'member-dialog-tabs'; memberTabs.hidden = true;
      const tabBadge = document.createElement('span'); tabBadge.className = 'member-tab-badge';
      const updateTabBadge = count => {
        unreadCount = Math.max(0, Number(count || 0));
        tabBadge.hidden = unreadCount < 1;
        tabBadge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
        syncAccountUnread();
      };
      const tabDefs = [['profile', '내 정보'], ['activity', '내 활동'], ['notifs', '알림']];
      const tabBtns = {};
      for (const [k, label] of tabDefs) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'member-tab-btn';
        b.textContent = label;
        if (k === 'notifs') b.append(tabBadge);
        b.onclick = () => switchTab(k);
        tabBtns[k] = b;
        memberTabs.append(b);
      }
      updateTabBadge(unreadCount);

      // 내 정보 수정 + 프로필 이미지 + 회원 탈퇴
      const profilePane = document.createElement('div'); profilePane.className = 'member-pane'; profilePane.hidden = true;
      const profileForm = document.createElement('form');
      const avatarField = document.createElement('div'); avatarField.className = 'member-avatar-editor';
      const avatarPreview = document.createElement('div'); avatarPreview.className = 'member-avatar-preview';
      const avatarInput = document.createElement('input'); avatarInput.type = 'file';
      avatarInput.accept = 'image/png,image/jpeg,image/gif,image/webp'; avatarInput.hidden = true;
      const avatarActions = document.createElement('div'); avatarActions.className = 'member-avatar-actions';
      const avatarPickBtn = document.createElement('button'); avatarPickBtn.type = 'button'; avatarPickBtn.textContent = '이미지 선택';
      const avatarEditBtn = document.createElement('button'); avatarEditBtn.type = 'button'; avatarEditBtn.textContent = '편집'; avatarEditBtn.hidden = true;
      const avatarClearBtn = document.createElement('button'); avatarClearBtn.type = 'button'; avatarClearBtn.textContent = '기본으로';
      const avatarHint = document.createElement('small'); avatarHint.textContent = '댓글·방명록 표시 (자르기·회전 및 자동 축소 지원)';
      let pendingAvatarFile = null, pendingAvatarRaw = null, pendingAvatarUrl = '', avatarCleared = false;
      let cropLoader = null;
      const loadImageCrop = () => {
        if (window.NHImageCrop) return Promise.resolve(window.NHImageCrop);
        if (!cropLoader) cropLoader = new Promise((ok, fail) => {
          const s = document.createElement('script');
          s.src = new URL('assets/image-crop.js?v=20261217-2', root).href;
          s.onload = () => ok(window.NHImageCrop);
          s.onerror = () => { cropLoader = null; fail(new Error('이미지 편집기를 불러오지 못했어요.')); };
          document.head.append(s);
        });
        return cropLoader;
      };
      const paintAvatarPreview = () => {
        avatarPreview.replaceChildren();
        const saved = user.member?.avatar ? new URL(user.member.avatar, root).href : '';
        const src = pendingAvatarUrl || (!avatarCleared ? saved : '');
        if (src) {
          const im = document.createElement('img'); im.src = src; im.alt = '프로필 이미지 미리보기';
          avatarPreview.append(im);
          avatarClearBtn.hidden = false;
        } else {
          avatarPreview.textContent = Array.from(user.member?.nick || '?')[0] || '?';
          avatarClearBtn.hidden = true;
        }
        avatarEditBtn.hidden = !pendingAvatarFile;
        avatarHint.textContent = pendingAvatarFile && window.NHImageCrop
          ? `선택됨: ${pendingAvatarFile.name} (${NHImageCrop.formatBytes(pendingAvatarFile.size)})`
          : '댓글·방명록 표시 (자르기·회전 및 자동 축소 지원)';
      };
      const editAvatarFile = async raw => {
        setStatus('');
        try {
          const crop = await loadImageCrop();
          const edited = await crop.open(raw, {
            title: '프로필 이미지 편집',
            aspect: 1,
            maxDim: 256,
            maxBytes: 400 * 1024,
            format: 'auto',
            allowOriginalGif: true,
          });
          if (!edited) return;
          if (pendingAvatarUrl) URL.revokeObjectURL(pendingAvatarUrl);
          if (!pendingAvatarRaw) pendingAvatarRaw = raw;
          pendingAvatarFile = edited;
          pendingAvatarUrl = URL.createObjectURL(edited);
          avatarCleared = false;
          paintAvatarPreview();
        } catch (err) { setStatus(err.message || '이미지를 처리하지 못했어요.'); }
      };
      avatarPickBtn.onclick = () => avatarInput.click();
      avatarInput.onchange = async () => {
        const f = avatarInput.files[0]; avatarInput.value = ''; if (!f) return;
        pendingAvatarRaw = null;
        await editAvatarFile(f);
      };
      avatarEditBtn.onclick = async () => {
        if (pendingAvatarRaw || pendingAvatarFile) await editAvatarFile(pendingAvatarRaw || pendingAvatarFile);
      };
      avatarClearBtn.onclick = () => {
        if (pendingAvatarUrl) { URL.revokeObjectURL(pendingAvatarUrl); pendingAvatarUrl = ''; }
        pendingAvatarFile = null;
        pendingAvatarRaw = null;
        avatarCleared = true;
        paintAvatarPreview();
      };
      avatarActions.append(avatarPickBtn, avatarEditBtn, avatarClearBtn, avatarHint);
      avatarField.append(avatarPreview, avatarInput, avatarActions);
      paintAvatarPreview();

      const pNick = field('닉네임 (1~20자)', 'nick', 'text', { maxLength: 20, required: true, value: user.member?.nick || '' });
      const pCur = field('현재 비밀번호 (비밀번호 변경 시)', 'current', 'password', { maxLength: 72, autocomplete: 'current-password' });
      const pNew = field('새 비밀번호 (8자 이상 · 선택)', 'new', 'password', { minLength: 8, maxLength: 72, autocomplete: 'new-password' });
      const pBtn = document.createElement('button'); pBtn.type = 'submit'; pBtn.className = 'member-dialog-submit'; pBtn.textContent = '변경사항 저장';
      profileForm.append(avatarField, pNick.lbl, pCur.lbl, pNew.lbl, pBtn);
      profileForm.onsubmit = async e => {
        e.preventDefault(); setStatus(''); pBtn.disabled = true;
        try {
          const fd = new FormData();
          fd.append('nick', pNick.inp.value);
          fd.append('current', pCur.inp.value);
          fd.append('new', pNew.inp.value);
          fd.append('avatar_clear', avatarCleared ? '1' : '0');
          if (pendingAvatarFile) fd.append('avatar', pendingAvatarFile, pendingAvatarFile.name);
          await postForm('member_profile_save', fd);
          location.reload();
        } catch (err) { setStatus(err.message); pBtn.disabled = false; }
      };

      const withdrawBox = document.createElement('details'); withdrawBox.className = 'member-withdraw';
      const withdrawSum = document.createElement('summary'); withdrawSum.textContent = '회원 탈퇴';
      const withdrawForm = document.createElement('form');
      const withdrawNote = document.createElement('p'); withdrawNote.className = 'member-withdraw-note';
      withdrawNote.textContent = '탈퇴하면 계정과 프로필 이미지가 삭제되며 복구할 수 없어요. 작성한 글과 댓글은 남지만 작성자 계정 연결은 해제됩니다.';
      const wPw = field('본인 확인 비밀번호', 'password', 'password', { maxLength: 72, required: true, autocomplete: 'current-password' });
      const wBtn = document.createElement('button'); wBtn.type = 'submit'; wBtn.className = 'member-withdraw-btn'; wBtn.textContent = '탈퇴하기';
      withdrawForm.append(withdrawNote, wPw.lbl, wBtn);
      withdrawForm.onsubmit = async e => {
        e.preventDefault(); setStatus('');
        if (!confirm('정말 회원 탈퇴를 진행할까요? 되돌릴 수 없어요.')) return;
        wBtn.disabled = true;
        try {
          await postJson('member_withdraw', { password: wPw.inp.value });
          location.reload();
        } catch (err) { setStatus(err.message); wBtn.disabled = false; }
      };
      withdrawBox.append(withdrawSum, withdrawForm);
      profilePane.append(profileForm, withdrawBox);

      // 내 활동 패널
      const activityPane = document.createElement('div'); activityPane.className = 'member-pane'; activityPane.hidden = true;
      const actBar = document.createElement('div'); actBar.className = 'member-activity-filters';
      let actFilter = 'all', actData = null;
      const actList = document.createElement('div'); actList.className = 'member-feed-list';
      const drawActivity = () => {
        actList.replaceChildren();
        if (!actData) return;
        const merged = [];
        if (actFilter === 'all' || actFilter === 'posts') {
          for (const p of actData.posts || []) merged.push({ kindLabel: '게시글', title: p.title, excerpt: '', space: p.space, created_at: p.created_at, url: p.url });
        }
        if (actFilter === 'all' || actFilter === 'guestbook') {
          for (const g of actData.guestbook || []) merged.push({ kindLabel: g.is_secret ? '비밀 방명록' : '방명록', title: g.excerpt || '(내용 없음)', excerpt: '', space: g.space, created_at: g.created_at, url: g.url });
        }
        if (actFilter === 'all' || actFilter === 'comments') {
          for (const c of actData.comments || []) merged.push({ kindLabel: c.is_secret ? '비밀 댓글' : '댓글', title: c.target_title, excerpt: c.excerpt, space: c.space, created_at: c.created_at, url: c.url });
        }
        merged.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
        if (!merged.length) {
          const empty = document.createElement('p'); empty.className = 'member-feed-empty'; empty.textContent = '작성한 활동 내역이 아직 없어요.';
          actList.append(empty); return;
        }
        for (const it of merged) {
          const a = document.createElement('a'); a.className = 'member-feed-item';
          a.href = new URL(it.url, root).href;
          a.onclick = e => { e.preventDefault(); host.close(); location.assign(a.href); };
          const meta = document.createElement('div'); meta.className = 'member-feed-meta';
          const badge = document.createElement('span'); badge.className = 'member-feed-badge'; badge.textContent = it.kindLabel;
          const metaText = document.createElement('span'); metaText.textContent = `${it.space} · ${(it.created_at || '').slice(0, 16)}`;
          meta.append(badge, metaText);
          const title = document.createElement('strong'); title.className = 'member-feed-title'; title.textContent = it.title;
          a.append(meta, title);
          if (it.excerpt) {
            const ex = document.createElement('p'); ex.className = 'member-feed-excerpt'; ex.textContent = it.excerpt;
            a.append(ex);
          }
          actList.append(a);
        }
      };
      for (const [fk, fl] of [['all', '전체'], ['posts', '게시글'], ['guestbook', '방명록'], ['comments', '댓글']]) {
        const fb = document.createElement('button'); fb.type = 'button'; fb.textContent = fl;
        fb.setAttribute('aria-pressed', String(fk === actFilter));
        fb.onclick = () => {
          actFilter = fk;
          actBar.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === fb)));
          drawActivity();
        };
        actBar.append(fb);
      }
      activityPane.append(actBar, actList);
      const loadActivity = async () => {
        actList.replaceChildren(Object.assign(document.createElement('p'), { className: 'member-feed-empty', textContent: '불러오는 중…' }));
        try { actData = await getJson('member_activity'); drawActivity(); }
        catch (err) { actList.replaceChildren(); setStatus(err.message); }
      };

      // 알림 패널 (내 글·내 방명록에 달린 새 댓글)
      const notifPane = document.createElement('div'); notifPane.className = 'member-pane'; notifPane.hidden = true;
      const notifBar = document.createElement('div'); notifBar.className = 'member-notif-bar';
      const notifSummary = document.createElement('span'); notifSummary.className = 'member-notif-summary';
      const notifReadAll = document.createElement('button'); notifReadAll.type = 'button'; notifReadAll.textContent = '모두 읽음';
      const notifList = document.createElement('div'); notifList.className = 'member-feed-list';
      let notifData = null;
      const drawNotifs = () => {
        notifList.replaceChildren();
        const items = notifData?.items || [];
        updateTabBadge(notifData?.unread_count || 0);
        notifSummary.textContent = unreadCount ? `읽지 않은 알림 ${unreadCount}개` : '새 알림이 없어요';
        notifReadAll.disabled = unreadCount < 1;
        if (!items.length) {
          const empty = document.createElement('p'); empty.className = 'member-feed-empty'; empty.textContent = '아직 도착한 댓글 알림이 없어요.';
          notifList.append(empty); return;
        }
        for (const it of items) {
          const row = document.createElement('a');
          row.className = 'member-feed-item' + (it.unread ? ' unread' : '');
          row.href = new URL(it.url, root).href;
          row.onclick = async e => {
            e.preventDefault();
            if (it.unread) {
              it.unread = false;
              try {
                const res = await postJson('member_notification_seen', { uid: it.uid });
                updateTabBadge(res.unread_count);
              } catch {}
            }
            host.close();
            location.assign(row.href);
          };
          const meta = document.createElement('div'); meta.className = 'member-feed-meta';
          const badge = document.createElement('span'); badge.className = 'member-feed-badge';
          badge.textContent = it.kind === 'post_comment' ? '게시글 댓글' : '방명록 댓글';
          const actor = document.createElement('span');
          actor.textContent = `${it.actor}${it.is_admin ? ' (관리자)' : ''} · ${it.space} · ${(it.created_at || '').slice(0, 16)}`;
          meta.append(badge, actor);
          const title = document.createElement('strong'); title.className = 'member-feed-title'; title.textContent = it.target_title;
          const ex = document.createElement('p'); ex.className = 'member-feed-excerpt'; ex.textContent = it.excerpt;
          row.append(meta, title, ex);
          notifList.append(row);
        }
      };
      notifReadAll.onclick = async () => {
        notifReadAll.disabled = true; setStatus('');
        try {
          const res = await postJson('member_notification_seen', { all: true });
          if (notifData) {
            notifData.unread_count = res.unread_count;
            for (const it of notifData.items || []) it.unread = false;
          }
          drawNotifs();
        } catch (err) { setStatus(err.message); notifReadAll.disabled = false; }
      };
      notifBar.append(notifSummary, notifReadAll);
      notifPane.append(notifBar, notifList);
      const loadNotifs = async () => {
        notifList.replaceChildren(Object.assign(document.createElement('p'), { className: 'member-feed-empty', textContent: '불러오는 중…' }));
        try { notifData = await getJson('member_notifications'); drawNotifs(); }
        catch (err) { notifList.replaceChildren(); setStatus(err.message); }
      };

      const switchTab = modeTab => {
        setStatus('');
        const isLoggedTab = modeTab === 'profile' || modeTab === 'activity' || modeTab === 'notifs';
        memberTabs.hidden = !isLoggedTab;
        loginForm.hidden = modeTab !== 'login';
        signupForm.hidden = modeTab !== 'register';
        profilePane.hidden = modeTab !== 'profile';
        activityPane.hidden = modeTab !== 'activity';
        notifPane.hidden = modeTab !== 'notifs';
        for (const [k, b] of Object.entries(tabBtns)) {
          b.setAttribute('aria-selected', String(k === modeTab));
        }
        titleEl.textContent = isLoggedTab ? `내 계정 (@${user.member?.username || ''})` : modeTab === 'register' ? '회원가입' : '로그인';
        if (modeTab === 'activity') loadActivity();
        if (modeTab === 'notifs') loadNotifs();
      };
      host.addEventListener('click', e => { if (e.target === host) host.close(); });
      body.append(memberTabs, loginForm, signupForm, profilePane, activityPane, notifPane, statusEl);
      host.append(head, body);
      document.body.append(host);
      dlg = { host, switchTab, pNick, pCur, pNew };
      return dlg;
    };

    if (mode !== 'off' || user.member) {
      window.WakkuMemberOpen = (tab = user.member ? 'profile' : 'login') => {
        const d = ensureDialog();
        d.switchTab(tab);
        d.host.showModal();
      };
    }

    if (user.admin) {
      if (nav) { const admin = document.createElement('a'); admin.href = new URL('admin/', root); labelNodes({ label: '관리', icon: 'fa-solid fa-gear' }, admin); nav.append(admin); }
      const form = document.getElementById('guest-form'); if (form) form.hidden = false;
      const logout = document.createElement('button'); logout.type = 'button'; logout.textContent = '로그아웃'; logout.className = 'account-main';
      const status = document.createElement('span'); status.className = 'account-status'; status.setAttribute('role', 'status');
      logout.addEventListener('click', async () => {
        logout.disabled = true;
        try {
          await postJson('logout', {});
          location.reload();
        } catch (error) { status.textContent = error.message; logout.disabled = false; }
      });
      account.replaceChildren(logout, status);
      return;
    }

    if (user.member) {
      const profBtn = document.createElement('button'); profBtn.type = 'button';
      profBtn.append(document.createTextNode(user.member.nick));
      const dot = document.createElement('span'); dot.className = 'account-notif-dot';
      dot.setAttribute('aria-label', '읽지 않은 알림 있음');
      dot.hidden = unreadCount < 1;
      profBtn.append(dot);
      syncAccountUnread = () => { dot.hidden = unreadCount < 1; };
      profBtn.title = '내 정보 · 활동 · 알림';
      profBtn.onclick = () => window.WakkuMemberOpen('profile');
      const logout = document.createElement('button'); logout.type = 'button'; logout.textContent = '로그아웃'; logout.className = 'account-main';
      const status = document.createElement('span'); status.className = 'account-status'; status.setAttribute('role', 'status');
      logout.addEventListener('click', async () => {
        logout.disabled = true;
        try {
          await postJson('member_logout', {});
          location.reload();
        } catch (error) { status.textContent = error.message; logout.disabled = false; }
      });
      account.replaceChildren(profBtn, logout, status);
      return;
    }

    if (mode !== 'off') {
      const mLogin = document.createElement('button'); mLogin.type = 'button'; mLogin.textContent = '로그인';
      mLogin.onclick = () => window.WakkuMemberOpen('login'); mLogin.className = 'account-main';
      account.replaceChildren(mLogin);   // 회원가입은 로그인 창 안에서 들어가요
    }
  }
  // 서버가 page.php로 데이터를 미리 넣어주면(WakkuBoot) 깜빡임 없이 바로 그려요. 없으면 API로 받아와요.
  const boot = window.WakkuBoot;
  if (boot) { applySite(boot); ready(); }
  Promise.all([boot || read('site'), read('me')]).then(([data, user]) => {
    if (!boot) { applySite(data); ready(); }
    applyUser(user);
  }).catch(() => {
    ready();
    if (boot) return;
    const nav = header.querySelector('nav');
    if (nav) { const msg = document.createElement('span'); msg.textContent = '메뉴를 불러오지 못했어요. 새로고침해 주세요.'; nav.replaceChildren(msg); }
  });
})();
