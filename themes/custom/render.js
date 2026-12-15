'use strict';
// 내 테마 화면: 테마 JSON의 레이어(텍스트·이미지·최근 글)를 % 좌표로 배치하고,
// 움직임(둥실·흔들림·숨쉬기 등)과 마우스를 따라 움직이는 깊이감(패럴랙스)을 줘요.
// 관리자 스튜디오는 ?edit 로 열고 NHRender.render(draft, {edit:true, onSelect, onChange})를 직접 불러요.
(() => {
  const root = window.WakkuRoot || new URL('../../', location.href);
  const ver = document.currentScript ? new URL(document.currentScript.src).search : '';   // page.php가 붙여 준 ?v=수정시각을 같이 써서 옛 캐시를 피해요
  const stage = document.getElementById('ct-stage');
  const overlay = stage.classList.contains('ct-dashboard-overlay');
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const nodes = new Map();
  function isLocked(layer) {
    const visited = new Set();
    for (let item = layer; item && !visited.has(item.id); item = data.layers.find(candidate => candidate.id === item.parent)) {
      if (item.locked) return true;
      visited.add(item.id);
    }
    return false;
  }
  let data = null, opts = {}, module = '', sel = null, multi = new Set(), homeData = null, dragging = false;
  const timers = [];
  const modular = () => data?.homeMode === 'layers';
  const dashboard = () => !overlay && !modular() && data?.layout === 'dashboard';
  const mobile = () => overlay || dashboard() || modular() ? matchMedia('(max-width: 740px)').matches : innerWidth < 700;
  const view = () => mobile() ? 'm' : 'd';
  const posOf = L => mobile() && L.mobileIndependent && L.m ? L.m : L.d;
  const eff = L => mobile() && L && L.mo && typeof L.mo === 'object' ? { ...L, ...L.mo } : L;
  const scale = () => modular() ? 1 : dashboard() ? stage.clientWidth / (mobile() ? 390 : 1130) : innerWidth / (mobile() ? 375 : 1280);
  const TOKEN_CSS = {
    'token:pt': 'var(--pt,#111111)',
    'token:pt2': 'var(--pt2,#555555)',
    'token:fa': 'var(--fa,var(--pt,#111111))',
    'token:ink': 'var(--ink,#111111)',
    'token:paper': 'var(--bg,#f2f1ed)',
    'token:pbg': 'var(--pbg,#ffffff)',
    'token:pnk': 'var(--pnk,#111111)',
    'token:line': 'var(--line,rgba(17,17,17,.14))',
  };
  const JUSTIFY_MAP = { start: 'flex-start', center: 'center', end: 'flex-end', between: 'space-between' };
  const resolveColor = (val, alpha = 100) => {
    if (!val) return '';
    const base = TOKEN_CSS[val] || val;
    return alpha < 100 && val.length !== 9 ? `color-mix(in srgb,${base} ${alpha}%,transparent)` : base;
  };
  let siteData = window.WakkuBoot || null, sitePromise = null;
  function loadSiteData() {
    if (siteData) return Promise.resolve(siteData);
    return sitePromise ??= fetch(new URL('api/index.php?r=site', root), { credentials: 'same-origin' })
      .then(r => r.json()).then(out => (siteData = out.data || {})).catch(() => ({}));
  }
  function resolveBindingText(L) {
    if (L.text) return L.text;
    const title = siteData?.site?.title || window.WakkuBoot?.site?.title || '';
    if (!title) return L.binding === 'site.initials' ? 'WK' : '';
    if (L.binding === 'site.title') return title;
    if (L.binding === 'site.initials') return title.trim().split(/\s+/).map(w => [...w][0]).join('').slice(0, 2).toUpperCase() || 'WK';
    return L.text || '';
  }
  const imageReferenceWidth = () => {
    if (mobile()) return 375;
    if (dashboard()) return 1130;
    if (data?.frame === 'w') return 1120;
    if (data?.frame === 'n') return 1240;
    return overlay && !data?.frame ? 1040 : 1280;
  };
  // 모바일 글자 크기: mo.size → ms → 큰 글자 자동 40% 축소 순으로 적용해요.
  const sizeOf = L => {
    if (!mobile()) return L.size;
    if (L.mo && Number(L.mo.size) > 0) return Number(L.mo.size);
    if (L.ms) return L.ms;
    return L.size <= 24 ? L.size : Math.max(24, Math.round(L.size * .4));
  };
  const r2 = v => Math.round(v * 100) / 100;
  const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const mk = (tag, cls) => Object.assign(document.createElement(tag), cls ? { className: cls } : {});

  // C 테마 요소(행성·별 캔버스). 스크립트라 한 번만 불러요. 바꾸려면 스튜디오가 미리보기를 새로고침해요.
  function loadModule(m) {
    if (module || !['c-orbit', 'c-sky'].includes(m)) return;   // 심해는 assets/theme.js가 모든 페이지에서 불러와요
    module = m;
    let sky = document.getElementById('sky');   // MONO 껍데기가 캔버스를 지운 채 올 수 있어서 없으면 만들어요
    if (!sky) { sky = Object.assign(mk('canvas'), { id: 'sky' }); sky.setAttribute('aria-hidden', 'true'); document.body.prepend(sky); }
    sky.hidden = false;
    const s = mk('script'); s.src = ({ 'c-orbit': '../space-oddity/poster.js', 'c-sky': '../../assets/bg.js' }[m]) + ver; document.body.append(s);
  }
  function textStyle(n, L) {
    const k = scale();
    const color = resolveColor(L.color) || (dashboard() ? 'var(--ct-card-ink, var(--ink))' : '');
    Object.assign(n.style, { fontSize: sizeOf(L) * k + 'px', fontWeight: L.weight, textAlign: L.align, letterSpacing: L.spacing / 100 + 'em',
      lineHeight: L.lh / 100, fontStyle: L.italic ? 'italic' : '', color, textShadow: L.glow ? `0 0 8px ${L.glow},0 0 22px ${L.glow}` : '',
      fontFamily: L.font ? `'${L.font}','Pretendard Variable',sans-serif` : '' });
    if (L.vertical) n.style.writingMode = 'vertical-rl';
    if (L.strokeW > 0) {
      n.style.webkitTextStroke = `${L.strokeW}px ${resolveColor(L.strokeC || 'token:ink')}`;
      if (!L.color) n.style.color = 'transparent';
    }
    if (L.skewX) n.style.transform = `skewX(${L.skewX}deg)`;
    if (L.font && L.font !== 'Pretendard Variable' && !document.querySelector(`link[data-nt-font="${L.font}"]`)) {
      const l = mk('link'); l.rel = 'stylesheet'; l.dataset.ntFont = L.font;
      l.href = L.font === 'Y이드스트릿' ? new URL('assets/fonts/yde-street.css', root).href : 'https://fonts.googleapis.com/css2?family=' + L.font.replace(/ /g, '+') + '&display=swap'; document.head.append(l);
    }
  }
  function applyBoxStyle(target, L, isGroup = false) {
    const k = scale(), s = target.style;
    const hasPad = Array.isArray(L.pad) && L.pad.some(v => v > 0);
    if (hasPad) s.padding = L.pad.map(v => r2(v * k) + 'px').join(' ');
    if (isGroup && L.gs === 'window' && L.winTitle) {
      s.paddingTop = r2((32 + (hasPad ? L.pad[0] : 16)) * k) + 'px';
    }
    if (L.kind === 'banner' && Array.isArray(L.bsides) && L.bsides.every(w => !w)) {
      target.toggleAttribute('data-borderless', true);
    }
    const borderCol = resolveColor(L.bc || (isGroup && L.gs === 'accent' ? 'token:pt' : isGroup && ['surface', 'muted'].includes(L.gs) ? 'token:line' : ''));
    const bstyle = L.bstyle || 'solid';
    if (Array.isArray(L.bsides)) {
      ['Top', 'Right', 'Bottom', 'Left'].forEach((side, idx) => {
        const w = L.bsides[idx] || 0;
        s['border' + side] = w > 0 ? `${Math.max(1, w * k)}px ${bstyle} ${borderCol || 'currentColor'}` : '0';
      });
    } else if (L.bw && (borderCol || modular())) {
      s.border = `${Math.max(1, L.bw * k)}px ${bstyle} ${borderCol || 'currentColor'}`;
    }
    if (L.rad) s.borderRadius = L.rad * k + 'px';
    if (L.shd || L.shx || L.shy) {
      const col = L.shc || '#000000';
      const alpha = (col.startsWith('token:') || col.length === 7) ? (L.shd ? 35 : 100) : 100;
      const offX = (L.shx || 0) * k;
      const offY = (L.shy ?? (L.shd && !L.shx ? L.shd * .4 : 0)) * k;
      s.boxShadow = `${offX}px ${offY}px ${L.shd * k}px ${resolveColor(col, alpha)}`;
    }
    if (L.blur) s.backdropFilter = s.webkitBackdropFilter = `blur(${L.blur * k}px) saturate(1.25)`;
    const cs = L.clipSize || 18;
    const clips = {
      'cut-tr': `polygon(0 0,calc(100% - ${cs}px) 0,100% ${cs}px,100% 100%,0 100%)`,
      'cut-tl': `polygon(${cs}px 0,100% 0,100% 100%,0 100%,0 ${cs}px)`,
      'cut-br': `polygon(0 0,100% 0,100% calc(100% - ${cs}px),calc(100% - ${cs}px) 100%,0 100%)`,
      'cut-bl': `polygon(0 0,100% 0,100% 100%,${cs}px 100%,0 calc(100% - ${cs}px))`,
      'chamfer': `polygon(${cs}px 0,calc(100% - ${cs}px) 0,100% ${cs}px,100% calc(100% - ${cs}px),calc(100% - ${cs}px) 100%,${cs}px 100%,0 calc(100% - ${cs}px),0 ${cs}px)`,
    };
    if (clips[L.clip]) s.clipPath = clips[L.clip];
    else if (L.clip === 'skew-r') s.transform = (s.transform ? s.transform + ' ' : '') + 'skewX(-9deg)';
    else if (L.clip === 'skew-l') s.transform = (s.transform ? s.transform + ' ' : '') + 'skewX(9deg)';
    if (!isGroup && L.bgc && L.kind !== 'shape') {
      s.background = resolveColor(L.bgc, L.bga ?? 100);
      if (!hasPad && !modular() && L.kind !== 'button') s.padding = '.3em .55em';
    }
  }
  function loadHomeData() {
    return homeData ??= fetch(new URL('api/index.php?r=home', root), { credentials: 'same-origin' })
      .then(response => response.json()).then(out => out.data || {}).catch(() => ({}));
  }
  async function fillRecent(box, L) {
    if (L.recentStyle) box.classList.add('rc-' + L.recentStyle);
    const recent = (await loadHomeData()).recent || [];
    box.replaceChildren();
    if (!recent.length) { box.append(Object.assign(mk('p'), { textContent: '아직 도착한 소식이 없어요.' })); return; }
    for (const row of recent.slice(0, L.rows || 3)) {
      const guest = row.type === 'guestbook', a = mk('a');
      a.href = new URL(`${row.type}/?${guest ? 'book' : 'board'}=${encodeURIComponent(row.slug)}` + (guest ? `&entry=${row.id}#/p/${row.page}` : `#/post/${row.id}`), root);
      const t = Object.assign(mk('time'), { textContent: row.created_at.slice(5, 10) });
      if (L.board !== false) a.append(Object.assign(mk('span', 'rc-board'), { textContent: row.board_title }));
      a.append(Object.assign(mk('span', 'rc-label'), { textContent: row.label || '이미지 메시지' }));
      if (L.date !== false) a.append(t);
      if (!['dotted', 'card'].includes(L.recentStyle)) {
        a.style.gridTemplateColumns = (L.board !== false ? 'minmax(0,auto) ' : '') + 'minmax(0,1fr)' + (L.date !== false ? ' auto' : '');
      }
      box.append(a);
    }
  }
  function fillDate(box, L) {
    const now = new Date(), pad = n => String(n).padStart(2, '0');
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const wdaysEn = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const wdaysKo = '일월화수목금토';
    const fmt = L.dateFmt || 'dd';
    if (fmt === 'badge') {
      box.classList.add('dt-badge');
      box.replaceChildren(
        Object.assign(mk('span', 'dt-mon'), { textContent: months[now.getMonth()] }),
        Object.assign(mk('span', 'dt-num'), { textContent: pad(now.getDate()) }),
        Object.assign(mk('span', 'dt-wday'), { textContent: wdaysEn[now.getDay()] }),
      );
      return;
    }
    const map = {
      d: () => String(now.getDate()),
      dd: () => pad(now.getDate()),
      md: () => `${pad(now.getMonth() + 1)}.${pad(now.getDate())}`,
      'm.dd': () => `${pad(now.getMonth() + 1)}.${pad(now.getDate())}`,
      'm.dd-w': () => `${pad(now.getMonth() + 1)}.${pad(now.getDate())} ${wdaysEn[now.getDay()]}`,
      ko: () => `${now.getMonth() + 1}월 ${now.getDate()}일`,
      short: () => `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())}`,
      en: () => `${['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'][now.getMonth()]} ${now.getDate()}, ${now.getFullYear()}`,
    };
    const main = Object.assign(mk('div', 'dt-main'), { textContent: (map[fmt] || map.dd)() });
    box.replaceChildren(main);
    if (L.dateSub) {
      box.append(Object.assign(mk('div', 'dt-sub'), { textContent: `${now.getFullYear()}년 ${now.getMonth() + 1}월 · ${wdaysKo[now.getDay()]}요일` }));
    }
  }
  async function fillMenu(box, L) {
    if (L.menuStyle) box.classList.add('mn-' + L.menuStyle);
    const data = await loadSiteData();
    const boards = data.boards || [], pages = data.pages || [], menus = data.menus || [];
    const queryKey = type => type === 'guestbook' ? 'book' : type === 'calendar' ? 'calendar' : type === 'album' ? 'album' : 'board';
    const makeHref = menu => {
      if (menu.target === 'home') return new URL('./', root).href;
      const board = boards.find(b => 'board:' + b.id === menu.target);
      if (board) return new URL(`${board.type}/?${queryKey(board.type)}=${encodeURIComponent(board.slug)}`, root).href;
      if (menu.target.startsWith('page:')) {
        const pg = pages.find(p => 'page:' + p.slug === menu.target);
        if (pg) return new URL(pg.slug === 'intro' ? 'themes/mono/intro.html' : 'themes/mono/intro.html?page=' + encodeURIComponent(pg.slug), root).href;
      }
      return null;
    };
    const ul = mk('ul');
    const topMenus = menus.filter(m => !+m.parent_id);
    const items = [];
    for (const menu of topMenus) {
      if (menu.target === 'group') {
        for (const kid of menus.filter(m => +m.parent_id === +menu.id)) {
          const href = makeHref(kid); if (href) items.push({ label: kid.label || 'LINK', href, active: false });
        }
      } else {
        const href = makeHref(menu); if (href) items.push({ label: menu.label || 'HOME', href, active: menu.target === 'home' });
      }
    }
    if (!items.length) items.push({ label: 'HOME', href: new URL('./', root).href, active: true });
    for (const item of items) {
      const li = mk('li'), a = Object.assign(mk('a', item.active ? 'cur' : ''), { textContent: item.label, href: item.href });
      li.append(a); ul.append(li);
    }
    if (!box.isConnected && !data) return;
    box.replaceChildren(ul);
  }
  async function fillInlineBanners(box, L) {
    const home = await loadHomeData();
    const norm = u => (u || '').trim().replace(/\/+$/, '');
    const ownRaw = L.bannerOwn && home.own_banner && (home.own_banner.image_url || home.own_banner.name)
      ? { ...home.own_banner, _own: true } : null;
    const base = (home.banners || []).filter(r => !(ownRaw && ownRaw.image_url && norm(r.image_url) === norm(ownRaw.image_url) && norm(r.site_url) === norm(ownRaw.site_url)));
    const rows = (ownRaw ? [ownRaw, ...base] : base).slice(0, L.bannerCount || 4);
    box.replaceChildren();
    if (!rows.length) {
      box.append(Object.assign(mk('span'), { textContent: '아직 연결된 배너가 없어요.' }));
      return;
    }
    box.dataset.bannerLines = String(L.bannerLines || 1);
    if (L.bannerLook) box.dataset.bannerLook = L.bannerLook;
    else delete box.dataset.bannerLook;
    const fillBox = L.bannerFit === 'cover' || L.bannerFit === 'fill' || (!!L.bannerRatio && L.bannerRatio !== 'auto');
    if (fillBox) box.dataset.biFill = '1';
    else delete box.dataset.biFill;
    box.style.setProperty('--inline-banner-columns', Math.ceil(rows.length / (L.bannerLines || 1)));
    const nOpt = (v, min = 0) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) && Number(v) >= min ? Number(v) : null);
    const gap = nOpt(L.bannerGap, 0), h = nOpt(L.bannerH, 1), pad = nOpt(L.bannerPad, 0), bw = nOpt(L.bannerBw, 0), rad = nOpt(L.bannerRad, 1);
    const imgFill = L.bannerFit === 'cover' || L.bannerFit === 'fill';
    const imgScaleH = !imgFill && h !== null && (L.bannerLines || 1) === 1 && (!L.bannerRatio || L.bannerRatio === 'auto');
    const biVars = {
      '--bi-gap': gap !== null ? gap + 'px' : '',
      '--bi-h': h !== null ? h + 'px' : '',
      '--bi-ratio': L.bannerRatio || '',
      '--bi-fit': L.bannerFit || '',
      '--bi-img-w': imgFill ? '100%' : '',
      '--bi-img-h': imgFill || imgScaleH ? '100%' : '',
      '--bi-align': fillBox ? 'stretch' : '',
      '--bi-pad': pad !== null ? pad + 'px' : '',
      '--bi-bw': bw !== null ? bw + 'px' : '',
      '--bi-bc': resolveColor(L.bannerBc || ''),
      '--bi-rad': rad !== null ? rad + 'px' : '',
      '--bi-bg': resolveColor(L.bannerBg || ''),
    };
    for (const [k, val] of Object.entries(biVars)) val ? box.style.setProperty(k, val) : box.style.removeProperty(k);
    for (const row of rows) {
      const link = mk('a', row._own ? 'ly-banner-own' : '');
      if (row._own) link.dataset.ownBanner = '1';
      if (row.site_url) {
        link.href = row.site_url;
        link.target = '_blank'; link.rel = 'noopener noreferrer';
      }
      link.title = row._own ? `${row.name || '내 배너'} (내 배너)` : (row.name || 'BANNER');
      const image = mk('img');
      image.alt = row.name || '내 배너'; image.referrerPolicy = 'no-referrer';
      const addNewBadge = () => {
        if (!row.has_new) return;
        const b = mk('em', 'banner-new-badge'); b.textContent = 'N'; b.setAttribute('aria-label', '새 글');
        link.append(b);
      };
      const fallback = () => { link.replaceChildren(Object.assign(mk('span'), { textContent: row.name || '내 배너' })); addNewBadge(); };
      image.onerror = fallback;
      if (row.image_url) { link.append(image); image.src = row.image_url; addNewBadge(); }
      else fallback();
      box.append(link);
    }
  }
  // 현재 시간: 1초마다 갱신. fmt 24/12 = 시계만, full = 날짜 + 시계
  function fillClock(box, L) {
    const p = n => String(n).padStart(2, '0'), day = '일월화수목금토';
    const tick = () => {
      const d = new Date(); let h = d.getHours(), ap = '';
      if (L.fmt === '12') { ap = h < 12 ? 'AM ' : 'PM '; h = h % 12 || 12; }
      const time = ap + p(h) + ':' + p(d.getMinutes()) + (L.sec ? ':' + p(d.getSeconds()) : '');
      if (L.fmt === 'date') box.textContent = `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} (${day[d.getDay()]})`;
      else if (L.fmt === 'full') box.replaceChildren(Object.assign(mk('div', 'ck-date'), { textContent: `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} (${day[d.getDay()]})` }), Object.assign(mk('div', 'ck-time'), { textContent: time }));
      else box.textContent = time;
    };
    tick(); timers.push(setInterval(tick, 1000));
  }
  // 캘린더: 이번 달 달력(오늘 표시)
  function fillCalendar(box) {
    const d = new Date(), y = d.getFullYear(), m = d.getMonth(), first = new Date(y, m, 1).getDay(), last = new Date(y, m + 1, 0).getDate();
    const t = mk('table'), head = t.createTHead().insertRow();
    [...'일월화수목금토'].forEach(c => head.append(Object.assign(mk('th'), { textContent: c })));
    let tr = t.createTBody().insertRow();
    for (let i = 0; i < first; i++) tr.insertCell();
    for (let n = 1; n <= last; n++) {
      if (tr.cells.length === 7) tr = t.tBodies[0].insertRow();
      const td = tr.insertCell(); td.textContent = n; if (n === d.getDate()) td.className = 'today';
    }
    box.replaceChildren(Object.assign(mk('div', 'cal-title'), { textContent: `${y}.${String(m + 1).padStart(2, '0')}` }), t);
  }
  // D-day: 날짜까지 남은 일수 (지나면 D+N). 라벨은 text.
  function fillDday(box, L) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(L.due || '');
    const tick = () => {
      let n = '날짜를 정해 주세요';
      if (m) {
        const t = new Date(), diff = Math.round((new Date(+m[1], m[2] - 1, +m[3]) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5);
        n = diff === 0 ? 'D-DAY' : diff > 0 ? 'D-' + diff : 'D+' + -diff;
      }
      box.replaceChildren(Object.assign(mk('div', 'dd-n'), { textContent: n }), Object.assign(mk('div', 'dd-l'), { textContent: L.text || '' }));
    };
    tick(); timers.push(setInterval(tick, 60000));
  }
  // 전광판: 줄마다 한 문구. marquee = 오른쪽→왼쪽으로 흐름, fade = 문구가 돌아가며 나타남. 속도는 아래 "움직임"의 속도.
  function fillTicker(box, L) {
    const lines = (L.text || '').split('\n').map(s => s.trim()).filter(Boolean);
    if (!lines.length) { if (opts.edit) box.textContent = '(전광판 문구를 입력해 주세요)'; return; }
    if (L.mode === 'fade') {
      let i = 0; const s = mk('span', 'tk-f'); box.append(s);
      const next = () => { s.style.opacity = 0; setTimeout(() => { s.textContent = lines[i++ % lines.length]; s.style.opacity = 1; }, 350); };
      s.textContent = lines[i++ % lines.length]; timers.push(setInterval(next, 3000 * 100 / (L.speed || 100)));
    } else {
      const s = Object.assign(mk('span', 'tk-m'), { textContent: lines.join('      ·      ') });
      s.style.animationDuration = Math.max(4, s.textContent.length * .5 * 100 / (L.speed || 100)) + 's';
      s.style.animationDelay = '-2s';
      box.append(s);
    }
  }
  // 구분선·도형: 색(없으면 포인트색)으로 칠해요. look=outline이면 테두리만. sh = 선 굵기 / 사각형 높이.
  function fillShape(box, L) {
    const col = resolveColor(L.color) || 'var(--fa,var(--pt,#33fff8))', k = scale(), s = box.style;
    s.setProperty('--sc', col);
    if (L.glow) s.boxShadow = `0 0 10px ${L.glow},0 0 24px ${L.glow}`;
    if (['corners', 'ruler', 'crosshair', 'barcode', 'stripes', 'gridlines', 'letterbox'].includes(L.shape)) {
      box.classList.add('sh-' + L.shape);
      if (L.shape === 'letterbox' || L.shape === 'stripes' || L.shape === 'barcode') s.height = (L.sh || (L.shape === 'barcode' ? 28 : 12)) * k + 'px';
      return;
    }
    if (L.shape === 'line' || L.shape === 'dashed') { s.height = '0'; s.borderTop = `${Math.max(1, L.sh * k)}px ${L.shape === 'dashed' ? 'dashed' : 'solid'} ${col}`; return; }
    if (L.shape === 'rect') s.height = L.sh * k + 'px'; else s.aspectRatio = '1';
    if (L.shape === 'circle') s.borderRadius = '50%';
    if (L.shape === 'diamond') s.transform = 'rotate(45deg) scale(.7)';
    if (L.look === 'outline') s.border = `${Math.max(1, 2 * k)}px solid ${col}`; else s.background = col;
  }
  // 음악 미니: 사이트 플레이어(껍데기)를 같이 써요. 스튜디오 미리보기에는 플레이어가 없어서 모양만 보여요.
  function fillMusic(box, L) {
    const player = () => { try { return window.parent !== window && window.parent.WakkuMusic || window.WakkuMusic; } catch { return window.WakkuMusic; } };
    const layout = ['bar', 'dashboard', 'vertical', 'cover-row'].includes(L.musicLayout) ? L.musicLayout : '';
    const cover = L.musicCover || (L.look === 'round' ? 'round' : 'square');
    box.classList.add('ms-cover-' + cover);
    if (L.musicCoverSize) box.style.setProperty('--preset-cover-size', L.musicCoverSize + 'px');
    const art = mk('div', 'ms-art'), tt = mk('b'), ar = mk('small'), txt = mk('div', 'ms-t');
    txt.append(tt, ar);
    const b = (t, title, fn, cls = '') => Object.assign(mk('button', cls), { type: 'button', textContent: t, title, onclick: e => { e.stopPropagation(); fn(); } });
    const play = b('▶︎', '재생/일시정지', () => player()?.toggle(), 'ms-play');
    const prev = b('⏮︎', '이전 곡', () => player()?.prev()), next = b('⏭︎', '다음 곡', () => player()?.next());
    let elapsed, duration, meter;
    if (layout) {
      box.classList.add('ms-layout-' + layout);
      const controls = mk('div', 'ms-controls'); controls.append(prev, play, next);
      if (layout === 'bar') {
        box.append(txt, controls);
      } else if (layout === 'cover-row') {
        box.append(art, txt, controls);
      } else {
        elapsed = mk('span'); duration = mk('span'); meter = mk('progress');
        meter.max = 1; meter.setAttribute('aria-label', '재생 진행률');
        const progress = mk('div', 'ms-progress'); progress.append(elapsed, meter, duration);
        if (layout === 'dashboard') box.append(Object.assign(mk('div', 'ms-kicker'), { textContent: 'NOW PLAYING' }), progress, txt, controls);
        else box.append(art, txt, progress, controls);
      }
    } else box.append(art, txt, prev, play, next);
    const paint = () => {
      const M = player();
      const n = M?.now() || window.WakkuPresetMusic?.preview?.(root);
      tt.textContent = n?.has ? n.title : M ? '재생할 곡이 없어요' : '음악 미니 (사이트에서 재생돼요)'; ar.textContent = n?.artist || '';
      art.style.backgroundImage = n?.art ? `url("${n.art}")` : ''; play.textContent = n?.playing ? '❚❚' : '▶︎'; box.classList.toggle('on', !!n?.playing);
      if (meter) {
        elapsed.textContent = n?.elapsedLabel || '0:00'; duration.textContent = n?.durationLabel || '--:--';
        meter.value = n?.progress || 0;
      }
    };
    paint(); timers.push(setInterval(paint, 700));
  }
  // 그룹: 배경(색·그라데이션·이미지) + 모양. 자식은 이 상자(.ly-group) 안에 absolute로 들어가요. 높이는 너비×ar%.
  function styleGroup(g, L) {
    const k = scale(), s = g.style, mix = (c, a) => `color-mix(in srgb,${c} ${a}%,transparent)`, a = L.ga ?? 100;
    const layout = L.layout || 'free';
    const hMode = L.hMode || (layout !== 'free' ? 'auto' : 'ratio');
    if (layout !== 'free') g.classList.add('ly-layout-' + layout);
    g.dataset.mStack = L.mStack === false ? '0' : '1';
    if (L.winTitle) g.dataset.winTitle = L.winTitle;
    const defaultClip = layout === 'free' || L.rad > 0 || !!L.clip || !!L.groupShape || L.gs === 'polaroid' || L.gs === 'window';
    s.overflow = (typeof L.gClip === 'boolean' ? L.gClip : defaultClip) ? 'clip' : 'visible';
    if (L.groupShape) {
      g.classList.add('shape-group');
      g.dataset.groupShape = L.groupShape;
    }
    if (hMode === 'ratio') s.aspectRatio = `100 / ${posOf(L).ar || L.ar || 60}`;
    if (L.gs) g.classList.add('gs-' + L.gs);
    const gap = L.gap ?? 12;
    const cssGap = Math.max(0, gap) + 'px';
    if (gap < 0) {
      g.classList.add('ly-neg-gap');
      s.setProperty('--ly-neg-gap', gap + 'px');
    } else {
      g.classList.remove('ly-neg-gap');
      s.removeProperty('--ly-neg-gap');
    }
    if (layout === 'row') {
      Object.assign(s, { display: 'flex', flexDirection: 'row', gap: cssGap, alignItems: L.gAlign || 'stretch', justifyContent: JUSTIFY_MAP[L.gJustify || 'start'], flexWrap: L.gWrap ? 'wrap' : 'nowrap' });
    } else if (layout === 'col') {
      Object.assign(s, { display: 'flex', flexDirection: 'column', gap: cssGap, alignItems: L.gAlign || 'stretch', justifyContent: JUSTIFY_MAP[L.gJustify || 'start'] });
    } else if (layout === 'grid') {
      Object.assign(s, { display: 'grid', gridTemplateColumns: L.colTemplate || `repeat(${L.cols || 2}, minmax(0, 1fr))`, gap: cssGap, alignItems: L.gAlign || 'stretch', alignContent: 'start' });
    }
    const paint = [];
    const img = L.gimg ? `url("${new URL(L.gimg, root)}") center/${L.gfit === 'contain' ? 'contain' : 'cover'} no-repeat` : '';
    const tokenBg = L.gs === 'accent' ? 'var(--pt,#111111)' : L.gs === 'surface' ? 'var(--pbg,#ffffff)' : L.gs === 'muted' ? 'color-mix(in srgb,var(--pt2,#555555) 16%,var(--bg,#f2f1ed))' : '';
    const baseCol = resolveColor(L.gc || (!L.gc && L.bgc ? L.bgc : '')) || tokenBg;
    const gc2 = resolveColor(L.gc2);
    const col = baseCol ? (L.gc && gc2 ? `linear-gradient(${L.gang ?? 135}deg,${mix(baseCol, a)},${mix(gc2, a)})` : `linear-gradient(${mix(baseCol, a)},${mix(baseCol, a)})`) : '';
    if (L.gs === 'polaroid') { if (img) paint.push(img + ' content-box'); paint.push((col || 'linear-gradient(#fafafa,#fafafa)') + ' padding-box'); }
    else { if (img) paint.push(img); if (col) paint.push(col); }
    if (paint.length) s.background = paint.join(',');
    if (L.gs === 'accent') s.color = 'var(--pbg,#ffffff)';
    else if (L.gs === 'surface') s.color = 'var(--pnk,var(--ink,#111111))';
    if (L.gs === 'neon') s.setProperty('--gl', resolveColor(L.bc || L.gc) || '#33fff8');
    applyBoxStyle(g, L, true);
  }
  function build(L, rawL = L) {
    const o = mk('div', 'ly'), p = mk('div', 'ly-p'), a = mk('div', 'ly-a');
    o.dataset.id = rawL.id; o.append(p); p.append(a);
    let inner;
    if (L.type === 'image') {
      inner = mk('img'); inner.src = new URL(L.src, root); inner.alt = L.name || ''; inner.draggable = false;
      const image = inner;
      const rememberAspect = () => {
        if (!image.naturalWidth) return;
        o.dataset.imageAspect = image.naturalHeight / image.naturalWidth;
        if (o.isConnected && !dragging) place(o, posOf(rawL), L, rawL.parent ? eff(layerById(rawL.parent)) : null);
      };
      if (inner.complete) rememberAspect();
      else inner.addEventListener('load', rememberAspect, { once: true });
      if (L.flip) inner.style.transform = 'scaleX(-1)';
      applyBoxStyle(inner, L, false);
    } else if (L.type === 'group') {
      inner = mk('div', 'ly-group'); styleGroup(inner, L);
    } else {
      const kindCls = { clock: 'clock', date: 'date', calendar: 'cal', dday: 'dday', ticker: 'ticker', shape: 'shape', music: 'music', button: 'btn', menu: 'menu' }[L.kind] || 'recent';
      inner = L.kind === 'events' ? mk('ul', 'ly-events') : mk('div', L.type !== 'widget' ? 'ly-text' : 'ly-' + kindCls);
      if (L.type !== 'widget') {
        inner.textContent = resolveBindingText(L);
        if (L.binding && !L.text && !siteData) loadSiteData().then(() => { if (inner.isConnected) inner.textContent = resolveBindingText(L); });
      }
      else if (L.kind === 'button') {
        inner.textContent = L.text || '버튼';
        if (L.openMode === 'popup') {
          if (!opts.edit) {
            inner.setAttribute('role', 'button');
            inner.tabIndex = 0;
            inner.addEventListener('keydown', e => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault(); e.stopPropagation();
              ensureIntroPopup();
              window.WakkuIntroOpen?.(L.link);
            });
          }
          inner.addEventListener('click', e => {
            if (opts.edit) return;
            e.preventDefault(); e.stopPropagation();
            ensureIntroPopup();
            window.WakkuIntroOpen?.(L.link);
          });
        }
      }
      else if (L.kind === 'banner') {
        const button = mk('button', 'ly-banner'); button.type = 'button'; button.textContent = L.text || 'BANNER ↑';
        button.addEventListener('click', () => { if (!opts.edit) window.WakkuBannerOpen?.(button, L.banner); });
        inner = button;
      }
      else if (L.kind === 'banner-list') {
        inner = mk('div', 'ly-banner-inline');
        inner.setAttribute('aria-label', '배너 목록');
        fillInlineBanners(inner, L);
      }
      else if (L.kind === 'dday') fillDday(inner, L);
      else if (L.kind === 'ticker') fillTicker(inner, L);
      else if (L.kind === 'music') fillMusic(inner, L);
      else if (L.kind === 'clock') fillClock(inner, L);
      else if (L.kind === 'date') fillDate(inner, L);
      else if (L.kind === 'calendar') fillCalendar(inner);
      else if (L.kind === 'menu') fillMenu(inner, L);
      else if (L.kind === 'recent' || !L.kind) fillRecent(inner, L);
      else if (L.kind === 'events') window.WakkuTodayEvents.load().then(ev => {
        if (inner.isConnected) window.WakkuTodayEvents.render(inner, ev, L);
      }).catch(() => { if (inner.isConnected) inner.textContent = '일정을 불러올 수 없어요.'; });
      textStyle(inner, L);
      if (L.look) inner.classList.add('lk-' + L.look);
      if (L.kind === 'shape') fillShape(inner, L);
      applyBoxStyle(L.kind === 'shape' ? a : inner, L, false);
    }
    if (L.link && !opts.edit && L.kind !== 'banner-list' && !(L.kind === 'button' && L.openMode === 'popup')) {
      const link = mk('a'); link.href = new URL(L.link, root);
      if (/^https?:/i.test(L.link)) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
      link.append(inner); inner = link;
    }
    a.append(inner);
    if (L.anim !== 'none' && !still) {
      const spin = L.anim === 'spin';
      a.style.setProperty('--a', L.amp / 100);
      a.style.transformOrigin = ['sway', 'breathe'].includes(L.anim) ? '50% 100%' : '50% 50%';
      a.style.animation = `nt-${L.anim} ${(600 / L.speed).toFixed(2)}s ${spin ? 'linear' : 'ease-in-out'} ${-(hash(L.id) % 100) / 10}s infinite ${spin ? 'normal' : 'alternate'}`;
    }
    o.style.opacity = (L.opacity ?? 100) / 100;
    if (opts.edit) {
      o.addEventListener('pointerdown', e => edit(e, rawL, o));
    }
    return o;
  }
  const layerById = id => data?.layers?.find(x => x.id === id);
  function place(o, q, L = eff(layerById(o.dataset.id)), parentGroup = L?.parent ? eff(layerById(L.parent)) : null) {
    o.toggleAttribute('data-deco', !!L?.deco);
    o.toggleAttribute('data-m-hidden', !!L?.mHidden);
    o.toggleAttribute('data-m-indep', !!L?.mobileIndependent);
    o.classList.remove('ly-anchor-full', 'ly-flow-root');
    o.style.removeProperty('--flow-max');
    o.style.marginTop = o.style.marginBottom = '';
    if (parentGroup && parentGroup.layout && parentGroup.layout !== 'free' && !L?.anchor) {
      o.classList.add('ly-flow-item');
      const isShapeGroup = L?.type === 'group' && (L.groupShape === 'circle' || L.groupShape === 'square') && L.maxW;
      o.toggleAttribute('data-sized-height', !!(q.h || isShapeGroup));
      Object.assign(o.style, {
        left: '', top: '', right: '', bottom: '',
        width: isShapeGroup ? L.maxW + 'px' : parentGroup.layout === 'col' && q.w && q.w < 100 ? q.w + '%' : '',
        maxWidth: L?.maxW ? L.maxW + 'px' : '',
        height: isShapeGroup ? L.maxW + 'px' : q.h ? q.h + 'px' : '',
        flex: parentGroup.layout === 'row' && L?.grow ? `${L.grow} 1 0%` : '',
        gridColumn: parentGroup.layout === 'grid' && L?.grow > 1 ? `span ${L.grow}` : '',
        alignSelf: parentGroup.layout === 'col' && L?.maxW && L?.align === 'center' ? 'center' : '',
        transform: q.r ? `rotate(${q.r}deg)` : '',
      });
      return;
    }
    o.classList.remove('ly-flow-item');
    o.style.flex = o.style.gridColumn = o.style.alignSelf = '';
    const basis = Number(o.dataset.imageWidthBasis);
    const imageWidth = q.w * basis / 100;
    const anchor = L?.anchor || '';
    const isShapeGroup = L?.type === 'group' && (L.groupShape === 'circle' || L.groupShape === 'square') && L.maxW;
    const unit = parentGroup ? 'px' : '%';
    if (anchor === 'full') {
      o.classList.add('ly-anchor-full');
      o.toggleAttribute('data-sized-height', false);
      Object.assign(o.style, {
        left: '', right: '', top: '', bottom: '', width: '', maxWidth: '', height: '',
        transform: q.r ? `rotate(${q.r}deg)` : '',
      });
      return;
    }
    if (anchor === 'flow') {
      o.classList.add('ly-flow-root');
      o.style.setProperty('--flow-max', (L?.maxW || 1100) + 'px');
      o.toggleAttribute('data-sized-height', !!q.h);
      Object.assign(o.style, {
        left: '', right: '', top: '', bottom: '', width: '', maxWidth: '',
        height: q.h ? q.h + 'px' : '',
        marginTop: (q.y || 0) + 'px',
        marginBottom: data?.frame === 'w' ? '110px' : '32px',
        transform: q.r ? `rotate(${q.r}deg)` : '',
      });
      return;
    }
    let width = basis ? `${imageWidth}px` : isShapeGroup ? L.maxW + 'px' : q.w + '%';
    let height = isShapeGroup ? L.maxW + 'px' : q.h ? q.h + 'px' : '';
    let left = q.x + '%', top = q.y + '%', right = '', bottom = '';
    let baseTransform = '';
    if (anchor === 'bottom-full') {
      left = '0'; right = '0'; top = 'auto'; bottom = (q.y || 0) + 'px'; width = 'auto';
    } else if (anchor === 'top-full') {
      left = '0'; right = '0'; top = (q.y || 0) + 'px'; bottom = 'auto'; width = 'auto';
    } else if (anchor === 'top-left') {
      left = q.x + unit; top = q.y + unit;
    } else if (anchor === 'top-right') {
      left = ''; right = q.x + unit; top = q.y + unit;
    } else if (anchor === 'bottom-left') {
      left = q.x + unit; top = ''; bottom = q.y + unit;
    } else if (anchor === 'bottom-right') {
      left = ''; right = q.x + unit; top = ''; bottom = q.y + unit;
    } else if (anchor === 'center') {
      left = '50%'; top = '50%'; baseTransform = 'translate(-50%,-50%)';
    } else if (o.hasAttribute('data-viewport-image')) {
      const referenceViewport = mobile() ? 375 : 1280;
      const referenceHeight = mobile() ? 667 : 720;
      const mCanvasScale = mobile() && !dashboard() && (data?.bg?.mCanvasH || 0) > 100 ? data.bg.mCanvasH / 100 : 1;
      const referenceSceneHeight = dashboard() ? (mobile() ? 1050 : 1130 * 9 / 16) : referenceHeight * mCanvasScale;
      const stageRect = stage.getBoundingClientRect();
      const stageLeft = stageRect.left + stage.clientLeft, stageTop = stageRect.top + scrollY + stage.clientTop;
      const extra = mobile() ? 0 : Math.max(0, referenceViewport - innerWidth);
      const moveWidth = (innerWidth - extra) * basis / referenceViewport;
      o.dataset.imageMoveWidth = moveWidth;
      const center = q.x / 100 + q.w / 200;
      const screenLeft = innerWidth / 2 + (center - .5) * moveWidth - imageWidth / 2;
      left = `${screenLeft - stageLeft}px`;
      const halfHeight = imageWidth * (Number(o.dataset.imageAspect) || 0) / 2;
      const moveHeight = innerHeight * referenceSceneHeight / referenceHeight;
      o.dataset.imageMoveHeight = moveHeight;
      const screenTop = ((dashboard() ? 52 : 0) + halfHeight) * innerHeight / referenceHeight + q.y * moveHeight / 100 - halfHeight;
      top = `${screenTop - stageTop}px`;
    } else if (basis) {
      left = `calc(${q.x + q.w / 2}% - ${imageWidth / 2}px)`;
    }
    o.toggleAttribute('data-sized-height', !!(q.h || isShapeGroup));
    const rot = q.r ? `rotate(${q.r}deg)` : '';
    const transform = [baseTransform, rot].filter(Boolean).join(' ');
    Object.assign(o.style, { left, right, top, bottom, width, maxWidth: L?.maxW ? L.maxW + 'px' : '', height, transform });
  }

  // ---- 패럴랙스: 깊이 값만큼 마우스 반대/같은 방향으로 살짝 움직여요 ----
  const mouse = { x: 0, y: 0 }, sm = { x: 0, y: 0 };
  let praf = 0;
  function parallax() {
    sm.x += (mouse.x - sm.x) * .08; sm.y += (mouse.y - sm.y) * .08;
    for (const L of data?.layers || []) {
      const d = eff(L).depth;
      const n = nodes.get(L.id); if (!n || !d || (dragging && L.id === sel)) continue;
      n.firstChild.style.transform = `translate(${sm.x * d * .8}px,${sm.y * d * .8}px)`;   // 깊이 100 = 화면 끝에서 ±80px
    }
    praf = requestAnimationFrame(parallax);
  }
  addEventListener('pointermove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1; });

  // ---- 편집: 끌어서 이동, 손잡이로 크기·회전 ----
  let controls = null;
  function resizeSpec(L) {
    const anc = eff(L)?.anchor || '';
    if (anc === 'top-right') return { corner: 'bl', xSign: -1, ySign: 1, cursor: 'nesw-resize', axis: 'both' };
    if (anc === 'bottom-left') return { corner: 'tr', xSign: 1, ySign: -1, cursor: 'nesw-resize', axis: 'both' };
    if (anc === 'bottom-right') return { corner: 'tl', xSign: -1, ySign: -1, cursor: 'nwse-resize', axis: 'both' };
    if (anc === 'bottom-full') return { corner: 'tc', xSign: 0, ySign: -1, cursor: 'ns-resize', axis: 'y' };
    if (anc === 'top-full' || anc === 'flow') return { corner: 'bc', xSign: 0, ySign: 1, cursor: 'ns-resize', axis: 'y' };
    if (anc === 'center') return { corner: 'br', xSign: 2, ySign: 2, cursor: 'nwse-resize', axis: 'both' };
    if (anc === 'full') return { corner: 'none', xSign: 0, ySign: 0, cursor: 'default', axis: 'none' };
    return { corner: 'br', xSign: 1, ySign: 1, cursor: 'nwse-resize', axis: 'both' };
  }
  function positionControls(o) {
    if (!controls || !o) return;
    const b = o.getBoundingClientRect();
    const spec = resizeSpec(layerById(o.dataset.id));
    const hs = controls.children[0];
    hs.hidden = spec.axis === 'none';
    hs.style.cursor = spec.cursor;
    if (spec.axis !== 'none') {
      const lx = spec.corner === 'bl' || spec.corner === 'tl' ? b.left - 6
        : spec.corner === 'tc' || spec.corner === 'bc' ? b.left + b.width / 2 - 6
        : b.right - 6;
      const ty = spec.corner === 'tr' || spec.corner === 'tl' || spec.corner === 'tc' ? b.top - 6 : b.bottom - 6;
      Object.assign(hs.style, { left: lx + 'px', top: ty + 'px' });
    }
    Object.assign(controls.children[1].style, { left: b.left + b.width / 2 - 6 + 'px', top: b.top - 30 + 'px' });
  }
  addEventListener('scroll', () => { if (controls) positionControls(nodes.get(sel)); }, { passive: true });
  // 선택은 sel(대표) + multi(Shift+클릭으로 모은 전체). 손잡이·설정창은 대표 하나일 때만 써요.
  function select(id, add) {
    if (add && id) {
      if (multi.delete(id)) sel = [...multi].pop() ?? null; else { multi.add(id); sel = id; }
    } else { sel = id; multi = new Set(id ? [id] : []); }
    paint();
  }
  function paint() {
    nodes.forEach((n, k) => n.classList.toggle('ly-sel', multi.has(k)));
    controls?.remove(); controls = null;
    const o = nodes.get(sel), L = data?.layers.find(x => x.id === sel);
    if (!opts.edit || !o || !L || isLocked(L) || multi.size > 1) return;
    // 선택한 요소의 손잡이만 맨 앞에 놓고 실제 레이어 겹침 순서는 유지해요.
    controls = mk('div', 'ct-edit-controls');
    for (const [cls, title] of [['ly-hs', '크기'], ['ly-hr', '회전 (Shift: 15°)']]) {
      const handle = Object.assign(mk('i', 'ly-h ' + cls), { title });
      handle.addEventListener('pointerdown', e => edit(e, L, o)); controls.append(handle);
    }
    document.body.append(controls); positionControls(o);
  }
  // 함께 움직일 요소들: 선택된 그룹 안에 든 요소는 그룹과 같이 움직이니 빼요.
  function picked() {
    const ids = new Set([...multi].filter(k => nodes.has(k)));
    return data.layers.filter(x => ids.has(x.id) && ![...ids].some(k => k !== x.id && isInside(x, k)));
  }
  function isInside(L, gid) { for (let p = L.parent, n = 0; p && n < 20; n++) { if (p === gid) return true; p = data.layers.find(x => x.id === p)?.parent; } return false; }
  function edit(e, L, o) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const mode = e.target.classList.contains('ly-hs') ? 'size' : e.target.classList.contains('ly-hr') ? 'rot' : 'move';
    if (e.shiftKey && mode === 'move') { opts.onSelect?.(L.id, true); return; }
    if (mode === 'move' && !isLocked(L) && window.WakkuStudioDragSelection?.(e, L.id, o)) return;
    const keep = multi.size > 1 && multi.has(L.id) && mode !== 'rot';
    if (keep) sel = L.id; else select(L.id);
    opts.onSelect?.(L.id, false, keep);
    if (isLocked(L)) return;
    const isFlow = o.classList.contains('ly-flow-item');
    const parentGroup = L.parent ? eff(layerById(L.parent)) : null;
    if (isFlow && mode === 'move') {
      const sx = e.clientX, sy = e.clientY, parentEl = o.parentElement;
      const parentRect = parentEl.getBoundingClientRect(), stageRect = stage.getBoundingClientRect();
      let moved = false;
      dragging = true;
      o.setPointerCapture(e.pointerId);
      const move = ev => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        moved = true;
        o.style.translate = `${dx}px ${dy}px`;
        o.style.zIndex = '999';
      };
      const up = ev => {
        dragging = false;
        o.removeEventListener('pointermove', move); o.removeEventListener('pointerup', up); o.removeEventListener('pointercancel', up);
        o.style.translate = ''; o.style.zIndex = '';
        if (!moved) return;
        const out = ev.clientX < parentRect.left - 24 || ev.clientX > parentRect.right + 24 || ev.clientY < parentRect.top - 24 || ev.clientY > parentRect.bottom + 24;
        if (out && opts.onDetachToRoot) {
          const rect = o.getBoundingClientRect();
          const W = Math.max(1, stageRect.width), H = Math.max(1, stageRect.height);
          opts.onDetachToRoot(L.id, view(), {
            x: r2((rect.left + (ev.clientX - sx) - stageRect.left) / W * 100),
            y: r2((rect.top + (ev.clientY - sy) - stageRect.top) / H * 100),
            w: r2(Math.max(5, rect.width / W * 100)), r: posOf(L).r || 0,
          });
          return;
        }
        const sibs = data.layers.filter(x => x.parent === L.parent && !x.hidden && x.id !== L.id);
        let best = null, bestDist = Infinity, after = false;
        const axis = parentGroup?.layout === 'row' ? 'x' : 'y';
        for (const sib of sibs) {
          const sn = nodes.get(sib.id); if (!sn) continue;
          const r = sn.getBoundingClientRect();
          const mid = axis === 'x' ? r.left + r.width / 2 : r.top + r.height / 2;
          const ptr = axis === 'x' ? ev.clientX : ev.clientY;
          const dist = Math.abs(ptr - mid);
          if (dist < bestDist) { bestDist = dist; best = sib.id; after = ptr >= mid; }
        }
        if (best) opts.onReorder?.(L.id, best, after);
      };
      o.addEventListener('pointermove', move); o.addEventListener('pointerup', up); o.addEventListener('pointercancel', up);
      return;
    }
    const group = keep ? picked().filter(item => !isLocked(item)) : [L];
    const items = group.map(x => {
      const n = nodes.get(x.id), sr = n.getBoundingClientRect();
      return {
        L: x, o: n, q: { ...posOf(x) },
        W: n.parentElement.clientWidth || innerWidth, H: n.parentElement.clientHeight || innerHeight,
        startW: n.offsetWidth || sr.width || 1, startH: n.offsetHeight || sr.height || 40, startRect: sr,
        cur: null,
      };
    });   // 그룹 안 요소는 그룹 크기 기준 %
    const sx = e.clientX, sy = e.clientY, b = o.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    const snap = mode === 'move' ? window.WakkuStudioGridSnap?.(o, items.map(item => item.o)) : null;
    const snapEdge = mode === 'size' && window.WakkuStudioResizeSnap;
    dragging = true;
    try { o.setPointerCapture(e.pointerId); } catch {}
    const move = ev => {
      const delta = [ev.clientX - sx, ev.clientY - sy];
      if (mode === 'move' && !items.some(item => item.cur) && Math.hypot(...delta) < 2) return;
      const [dx, dy] = snap ? snap(...delta) : delta;
      for (const t of items) {
        const cur = t.cur = { ...t.q };
        const eL = eff(t.L);
        const anc = eL.anchor || '';
        if (mode === 'move') {
          if (anc === 'bottom-full' || anc === 'top-full') {
            cur.y = Math.max(0, Math.round((t.q.y || 0) + (anc === 'bottom-full' ? -dy : dy)));
          } else {
            const xSign = anc === 'top-right' || anc === 'bottom-right' ? -1 : 1;
            const ySign = anc === 'bottom-left' || anc === 'bottom-right' ? -1 : 1;
            cur.x = r2(t.q.x + xSign * dx / (Number(t.o.dataset.imageMoveWidth) || t.W) * 100);
            cur.y = r2(t.q.y + ySign * dy / (Number(t.o.dataset.imageMoveHeight) || t.H) * 100);
          }
        }
        else if (mode === 'size') {
          const spec = resizeSpec(t.L);
          const rad = (t.q.r || 0) * Math.PI / 180;
          const ldx = rad ? dx * Math.cos(rad) + dy * Math.sin(rad) : dx;
          const ldy = rad ? -dx * Math.sin(rad) + dy * Math.cos(rad) : dy;
          if (spec.axis === 'y') {
            cur.h = Math.max(24, Math.round(t.startH + spec.ySign * ldy));
          } else if (spec.axis === 'both') {
            const width = Number(t.o.dataset.imageWidthBasis) || t.W;
            const factor = keep ? 1 + (ev.clientX - sx) / Math.max(1, b.width) : 1;
            if (keep) {
              cur.w = r2(Math.max(.01, t.q.w * factor));
              if (t.q.h > 0) cur.h = Math.max(24, Math.round(t.q.h * factor));
            } else {
              const imageEdgeScale = t.o.dataset.imageWidthBasis ? (1 + (Number(t.o.dataset.imageMoveWidth) || t.W) / width) / 2 : 1;
              const isRatio = eL.type === 'image' || (eL.type === 'group' && (eL.hMode || (eL.layout && eL.layout !== 'free' ? 'auto' : 'ratio')) === 'ratio');
              if (isRatio) {
                const proj = (ldx * spec.xSign * t.startW + ldy * spec.ySign * t.startH) / Math.max(1, t.startW * t.startW + t.startH * t.startH);
                let rawDw = proj * t.startW;
                if (snapEdge && spec.xSign === 1) rawDw = snapEdge(t.startRect.right, rawDw * imageEdgeScale) / imageEdgeScale;
                cur.w = r2(Math.max(.01, t.q.w + rawDw / width * 100));
              } else {
                let rawDw = ldx * spec.xSign;
                if (snapEdge) {
                  if (spec.xSign === 1) rawDw = snapEdge(t.startRect.right, rawDw * imageEdgeScale) / imageEdgeScale;
                  else if (spec.xSign === -1) rawDw = -snapEdge(t.startRect.left, -rawDw * imageEdgeScale) / imageEdgeScale;
                }
                cur.w = r2(Math.max(.01, t.q.w + rawDw / width * 100));
                if ((eL.type === 'group' && eL.hMode === 'fixed') || t.q.h > 0) {
                  let rawDh = ldy * spec.ySign;
                  if (snapEdge) {
                    if (spec.ySign === 1) rawDh = snapEdge(t.startRect.bottom, rawDh);
                    else if (spec.ySign === -1) rawDh = -snapEdge(t.startRect.top, -rawDh);
                  }
                  cur.h = Math.max(24, Math.round(t.startH + rawDh));
                }
              }
            }
          }
        }
        else {
          let ang = Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180 / Math.PI + 90;
          if (ev.shiftKey) ang = Math.round(ang / 15) * 15;
          cur.r = r2(((ang + 180) % 360 + 360) % 360 - 180);
        }
        place(t.o, cur, eL, t.L.parent ? eff(layerById(t.L.parent)) : null);
      }
      positionControls(o);
    };
    const up = () => { dragging = false; removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); items.forEach(t => { if (t.cur) opts.onChange?.(t.L.id, view(), t.cur); }); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  stage.addEventListener('pointerdown', e => { if (opts.edit && e.target === stage) { select(null); opts.onSelect?.(null); } });
  addEventListener('keydown', e => {   // Delete/Backspace: 선택한 요소 삭제
    if (e.target?.closest?.('input,textarea,select,[contenteditable]')) return;
    if (opts.edit && sel && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); [...multi].forEach(k => opts.onDelete?.(k)); }
  });
  addEventListener('keydown', e => {   // 방향키로 0.5% (Shift: 2%) 이동
    if (e.target?.closest?.('input,textarea,select,[contenteditable]')) return;
    if (!opts.edit || !sel || !e.key.startsWith('Arrow')) return;
    const list = multi.size > 1 ? picked() : data.layers.filter(x => x.id === sel); if (!list.length) return;
    e.preventDefault();
    const s = e.shiftKey ? 2 : .5;
    for (const L of list) {
      if (isLocked(L)) continue;
      const q = { ...posOf(L) };
      if (e.key === 'ArrowLeft') q.x = r2(q.x - s); if (e.key === 'ArrowRight') q.x = r2(q.x + s);
      if (e.key === 'ArrowUp') q.y = r2(q.y - s); if (e.key === 'ArrowDown') q.y = r2(q.y + s);
      opts.onChange?.(L.id, view(), q);
    }
  });

  function ensureIntroPopup() {
    if (overlay || window.WakkuIntroOpen || !window.WakkuBindIntroPopup) return;
    if (document.getElementById('intro-panel')) {
      window.WakkuBindIntroPopup(root, document.createElement('a'), () => ({ openMode: 'popup' }));
    }
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', ensureIntroPopup, { once: true });

  function render(d, o = {}) {
    data = d; opts = o;
    timers.splice(0).forEach(clearInterval);
    stage.replaceChildren(); nodes.clear();
    stage.classList.toggle('ct-edit', !!o.edit);
    document.documentElement.classList.toggle('ct-modular', modular());
    document.body.classList.toggle('ct-modular', modular());
    document.documentElement.classList.toggle('ct-dashboard', dashboard());
    document.body.classList.toggle('ct-nonav', d.nav === false);
    document.body.classList.toggle('ct-banner-element', !!d.bannerElement || d.layers.some(L => L.kind === 'banner'));
    if (!overlay && d.bannerElement && !d.layers.some(L => L.kind === 'banner' && !L.hidden)) document.getElementById('banner-panel')?.close();
    ensureIntroPopup();
    // 그룹은 안쪽에 자식을 재귀로 붙여요. 부모가 없거나 그룹이 아니면 맨 위(무대)에 둬요. 숨긴 그룹은 자식까지 숨겨요.
    const gids = new Set(d.layers.filter(x => x.type === 'group').map(x => x.id));
    const roots = d.layers.filter(L => !L.parent || !gids.has(L.parent));
    const frameCards = overlay && d.frame && window.WakkuFrameCards || [];
    const mixed = frameCards.length > 0 && roots.some(L => L.cardSlot > 0);
    const stride = d.layers.length + 1;
    stage.classList.toggle('ct-mixed-stack', mixed);
    if (mixed) {
      const ids = frameCards.map(([id]) => id);
      const order = (d.dashboard?.order || []).filter(id => ids.includes(id));
      const stack = [...order, ...ids.filter(id => !order.includes(id))];
      stack.forEach((id, i) => {
        stage.parentElement.querySelector(`[data-card="${id}"]`)?.style.setProperty('--layer-stack-z', (stack.length - i) * stride);
      });
    }
    const mount = (L, i, host, referenceWidth, parentGroup = null) => {
      if (L.hidden) return;
      const pos = posOf(L), eL = eff(L);
      const n = build(eL, L); n.style.zIndex = i + 1;
      if (L.type === 'image') {
        n.dataset.imageWidthBasis = referenceWidth;
        if (host === stage) n.dataset.viewportImage = '';
      }
      nodes.set(L.id, n); host.append(n); place(n, pos, eL, eff(parentGroup));
      if (L.type === 'group') {
        const box = n.querySelector('.ly-group'), groupReference = referenceWidth * pos.w / 100;
        d.layers.filter(c => c.parent === L.id).forEach((c, j) => mount(c, j, box, groupReference, L));
      }
    };
    roots.forEach((L, i) => {
      const slot = Math.min(frameCards.length, L.cardSlot || 0);
      mount(L, mixed ? (frameCards.length - slot) * stride + i : i, stage, imageReferenceWidth(), null);
    });
    loadModule(d.bg?.module);
    if (o.edit || new URLSearchParams(location.search).has('studio')) window.WakkuTheme?.apply(d);
    multi = new Set([...multi].filter(k => nodes.has(k))); if (!nodes.has(sel)) sel = [...multi].pop() ?? null;
    paint();
    cancelAnimationFrame(praf);
    if (!still && d.layers.some(L => eff(L).depth)) praf = requestAnimationFrame(parallax);
  }
  let rt = 0;
  addEventListener('resize', () => {
    for (const L of data?.layers || []) {
      const node = nodes.get(L.id);
      if (node?.hasAttribute('data-viewport-image')) place(node, posOf(L));
    }
    clearTimeout(rt); rt = setTimeout(() => { if (data) render(data, opts); }, 150);
  });

  window.NHRender = { render, select, previewPosition: (id, pos) => {
    const node = nodes.get(id);
    if (node) { place(node, pos); positionControls(nodes.get(sel)); }
  }, setSelection: (ids, primary) => {
    multi = new Set(ids.filter(id => nodes.has(id)));
    sel = multi.has(primary) ? primary : [...multi].at(-1) || null;
    paint();
  }, module: () => module, openBanner: id => { const L = eff(data?.layers.find(x => x.id === id)); if (L) window.WakkuBannerOpen?.(nodes.get(id)?.querySelector('.ly-banner'), L.banner); }, refreshRecent: () => { homeData = null; if (data) render(data, opts); } };
  const params = new URLSearchParams(location.search);
  if (window.WakkuStudioDraft || params.has('edit') || params.has('studio')) return;   // 스튜디오가 직접 그려요
  const boot = window.WakkuBoot?.theme;
  const renderSaved = theme => { if (theme && (!overlay || theme.dashboard)) render(theme); };
  if (boot || (overlay && window.WakkuBoot)) renderSaved(boot);
  else fetch(new URL('api/index.php?r=site', root), { credentials: 'same-origin' }).then(r => r.json()).then(out => renderSaved(out.data?.theme)).catch(() => {});
})();
