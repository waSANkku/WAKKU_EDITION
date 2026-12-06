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
  const dashboard = () => !overlay && data?.layout === 'dashboard';
  const mobile = () => overlay || dashboard() ? matchMedia('(max-width: 740px)').matches : innerWidth < 700;
  const view = () => mobile() ? 'm' : 'd';
  const posOf = L => mobile() && L.mobileIndependent && L.m ? L.m : L.d;
  const scale = () => dashboard() ? stage.clientWidth / (mobile() ? 390 : 1130) : innerWidth / (mobile() ? 390 : 1280);
  const imageReferenceWidth = () => {
    if (mobile()) return 390;
    if (dashboard()) return 1130;
    if (data?.frame === 'w') return 1120;
    if (data?.frame === 'n') return 1240;
    return overlay && !data?.frame ? 1040 : 1280;
  };
  // 모바일 글자 크기: 따로 정했으면 그 값, 아니면 큰 글자만 40%로 줄여요(24px 아래로는 안 줄임).
  const sizeOf = L => !mobile() ? L.size : L.ms || (L.size <= 24 ? L.size : Math.max(24, Math.round(L.size * .4)));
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
    Object.assign(n.style, { fontSize: sizeOf(L) * scale() + 'px', fontWeight: L.weight, textAlign: L.align, letterSpacing: L.spacing / 100 + 'em',
      lineHeight: L.lh / 100, fontStyle: L.italic ? 'italic' : '', color: L.color || (dashboard() ? 'var(--ct-card-ink, var(--ink))' : ''), textShadow: L.glow ? `0 0 8px ${L.glow},0 0 22px ${L.glow}` : '',
      background: L.bgc || '', padding: L.bgc ? '.3em .55em' : '', fontFamily: L.font ? `'${L.font}','Pretendard Variable',sans-serif` : '' });
    if (L.font && L.font !== 'Pretendard Variable' && !document.querySelector(`link[data-nt-font="${L.font}"]`)) {
      const l = mk('link'); l.rel = 'stylesheet'; l.dataset.ntFont = L.font;
      l.href = L.font === 'Y이드스트릿' ? new URL('assets/fonts/yde-street.css', root).href : 'https://fonts.googleapis.com/css2?family=' + L.font.replace(/ /g, '+') + '&display=swap'; document.head.append(l);
    }
  }
  function loadHomeData() {
    return homeData ??= fetch(new URL('api/index.php?r=home', root), { credentials: 'same-origin' })
      .then(response => response.json()).then(out => out.data || {}).catch(() => ({}));
  }
  async function fillRecent(box, L) {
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
      a.style.gridTemplateColumns = (L.board !== false ? 'minmax(0,auto) ' : '') + 'minmax(0,1fr)' + (L.date !== false ? ' auto' : '');
      box.append(a);
    }
  }
  async function fillInlineBanners(box, L) {
    const rows = ((await loadHomeData()).banners || []).slice(0, L.bannerCount || 4);
    if (!rows.length) {
      box.append(Object.assign(mk('span'), { textContent: '아직 연결된 배너가 없어요.' }));
      return;
    }
    box.style.setProperty('--inline-banner-columns', Math.ceil(rows.length / (L.bannerLines || 1)));
    for (const row of rows) {
      const link = mk('a');
      link.href = row.site_url;
      link.target = '_blank'; link.rel = 'noopener noreferrer'; link.title = row.name;
      const image = mk('img');
      image.alt = row.name; image.referrerPolicy = 'no-referrer';
      const fallback = () => link.replaceChildren(Object.assign(mk('span'), { textContent: row.name }));
      image.onerror = fallback;
      if (row.image_url) { link.append(image); image.src = row.image_url; }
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
    const col = L.color || 'var(--pt,#33fff8)', k = scale(), s = box.style;
    s.setProperty('--sc', col);
    if (L.glow) s.boxShadow = `0 0 10px ${L.glow},0 0 24px ${L.glow}`;
    if (L.shape === 'line' || L.shape === 'dashed') { s.height = '0'; s.borderTop = `${Math.max(1, L.sh * k)}px ${L.shape === 'dashed' ? 'dashed' : 'solid'} ${col}`; return; }
    if (L.shape === 'rect') s.height = L.sh * k + 'px'; else s.aspectRatio = '1';
    if (L.shape === 'circle') s.borderRadius = '50%';
    if (L.shape === 'diamond') s.transform = 'rotate(45deg) scale(.7)';
    if (L.look === 'outline') s.border = `${Math.max(1, 2 * k)}px solid ${col}`; else s.background = col;
  }
  // 음악 미니: 사이트 플레이어(껍데기)를 같이 써요. 스튜디오 미리보기에는 플레이어가 없어서 모양만 보여요.
  function fillMusic(box, L) {
    const player = () => { try { return window.parent !== window && window.parent.WakkuMusic || window.WakkuMusic; } catch { return window.WakkuMusic; } };
    const layout = L.musicLayout === 'dashboard' || L.musicLayout === 'vertical' ? L.musicLayout : '';
    const art = mk('div', 'ms-art'), tt = mk('b'), ar = mk('small'), txt = mk('div', 'ms-t');
    txt.append(tt, ar);
    const b = (t, title, fn) => Object.assign(mk('button'), { type: 'button', textContent: t, title, onclick: e => { e.stopPropagation(); fn(); } });
    const play = b('▶︎', '재생/일시정지', () => player()?.toggle());
    const prev = b('⏮︎', '이전 곡', () => player()?.prev()), next = b('⏭︎', '다음 곡', () => player()?.next());
    let elapsed, duration, meter;
    if (layout) {
      box.classList.add('ms-layout-' + layout);
      elapsed = mk('span'); duration = mk('span'); meter = mk('progress');
      meter.max = 1; meter.setAttribute('aria-label', '재생 진행률');
      const progress = mk('div', 'ms-progress'); progress.append(elapsed, meter, duration);
      const controls = mk('div', 'ms-controls'); controls.append(prev, play, next);
      if (layout === 'dashboard') box.append(Object.assign(mk('div', 'ms-kicker'), { textContent: 'NOW PLAYING' }), progress, txt, controls);
      else box.append(art, txt, progress, controls);
    } else box.append(art, txt, prev, play, next);
    const paint = () => {
      const M = player();
      const n = M?.now();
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
    s.overflow = 'clip';
    if (L.groupShape) {
      g.classList.add('shape-group');
      g.dataset.groupShape = L.groupShape;
    }
    s.aspectRatio = `100 / ${posOf(L).ar || L.ar || 60}`;
    if (L.gs) g.classList.add('gs-' + L.gs);
    const paint = [];
    const img = L.gimg ? `url("${new URL(L.gimg, root)}") center/${L.gfit === 'contain' ? 'contain' : 'cover'} no-repeat` : '';
    const tokenBg = L.gs === 'accent' ? 'var(--pt,#111111)' : L.gs === 'surface' ? 'var(--pbg,#ffffff)' : L.gs === 'muted' ? 'color-mix(in srgb,var(--pt2,#555555) 16%,var(--bg,#f2f1ed))' : '';
    const baseCol = L.gc || tokenBg;
    const col = baseCol ? (L.gc && L.gc2 ? `linear-gradient(${L.gang ?? 135}deg,${mix(L.gc, a)},${mix(L.gc2, a)})` : `linear-gradient(${mix(baseCol, a)},${mix(baseCol, a)})`) : '';
    if (L.gs === 'polaroid') { if (img) paint.push(img + ' content-box'); paint.push((col || 'linear-gradient(#fafafa,#fafafa)') + ' padding-box'); }
    else { if (img) paint.push(img); if (col) paint.push(col); }
    if (paint.length) s.background = paint.join(',');
    if (L.rad) s.borderRadius = L.rad * k + 'px';
    const borderCol = L.bc || (L.gs === 'accent' ? 'var(--pt,#111111)' : ['surface', 'muted'].includes(L.gs) ? 'var(--line,rgba(17,17,17,.14))' : '');
    if (L.bw && borderCol) s.border = `${Math.max(1, L.bw * k)}px solid ${borderCol}`;
    if (L.gs === 'accent') s.color = 'var(--pbg,#ffffff)';
    else if (L.gs === 'surface') s.color = 'var(--pnk,var(--ink,#111111))';
    const shadows = [];
    if (L.shd) shadows.push(`0 ${L.shd * k * .4}px ${L.shd * k}px ${mix(L.shc || '#000000', 55)}`);
    if (shadows.length) s.boxShadow = shadows.join(',');
    if (L.blur) s.backdropFilter = s.webkitBackdropFilter = `blur(${L.blur * k}px) saturate(1.3)`;
    if (L.gs === 'neon') s.setProperty('--gl', L.bc || L.gc || '#33fff8');
  }
  function build(L) {
    const o = mk('div', 'ly'), p = mk('div', 'ly-p'), a = mk('div', 'ly-a');
    o.dataset.id = L.id; o.append(p); p.append(a);
    let inner;
    if (L.type === 'image') {
      inner = mk('img'); inner.src = new URL(L.src, root); inner.alt = L.name || ''; inner.draggable = false;
      const image = inner;
      const rememberAspect = () => {
        if (!image.naturalWidth) return;
        o.dataset.imageAspect = image.naturalHeight / image.naturalWidth;
        if (o.isConnected && !dragging) place(o, posOf(L));
      };
      if (inner.complete) rememberAspect();
      else inner.addEventListener('load', rememberAspect, { once: true });
      if (L.flip) inner.style.transform = 'scaleX(-1)';
    } else if (L.type === 'group') {
      inner = mk('div', 'ly-group'); styleGroup(inner, L);
    } else {
      inner = L.kind === 'events' ? mk('ul', 'ly-events') : mk('div', L.type !== 'widget' ? 'ly-text' : 'ly-' + ({ clock: 'clock', calendar: 'cal', dday: 'dday', ticker: 'ticker', shape: 'shape', music: 'music', button: 'btn' }[L.kind] || 'recent'));
      if (L.type !== 'widget') inner.textContent = L.text;
      else if (L.kind === 'button') inner.textContent = L.text || '버튼';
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
      else if (L.kind === 'calendar') fillCalendar(inner);
      else if (L.kind === 'recent' || !L.kind) fillRecent(inner, L);
      else if (L.kind === 'events') window.WakkuTodayEvents.load().then(data => {
        if (inner.isConnected) window.WakkuTodayEvents.render(inner, data, L);
      }).catch(() => { if (inner.isConnected) inner.textContent = '일정을 불러올 수 없어요.'; });
      textStyle(inner, L);
      if (L.kind === 'button') inner.style.padding = '';   // textStyle이 바탕색이 있으면 좁은 여백을 줘서, 버튼은 CSS 여백을 써요
      if (L.look) inner.classList.add('lk-' + L.look);
      if (L.kind === 'shape') fillShape(inner, L);   // textStyle이 background를 비우므로 그 뒤에 칠해요
      if (L.kind === 'shape') a.style.background = L.bgc || '';
    }
    if (L.link && !opts.edit && L.kind !== 'banner-list') {
      const link = mk('a'); link.href = new URL(L.link, root);
      if (/^https?:/i.test(L.link)) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
      link.append(inner); inner = link;
    }
    if (L.type === 'image') inner.style.background = L.bgc || '';
    a.append(inner);
    if (L.anim !== 'none' && !still) {
      const spin = L.anim === 'spin';
      a.style.setProperty('--a', L.amp / 100);
      a.style.transformOrigin = ['sway', 'breathe'].includes(L.anim) ? '50% 100%' : '50% 50%';
      a.style.animation = `nt-${L.anim} ${(600 / L.speed).toFixed(2)}s ${spin ? 'linear' : 'ease-in-out'} ${-(hash(L.id) % 100) / 10}s infinite ${spin ? 'normal' : 'alternate'}`;
    }
    o.style.opacity = (L.opacity ?? 100) / 100;
    if (opts.edit) {
      o.addEventListener('pointerdown', e => edit(e, L, o));
    }
    return o;
  }
  function place(o, q) {
    const basis = Number(o.dataset.imageWidthBasis);
    const imageWidth = q.w * basis / 100;
    const width = basis ? `${imageWidth}px` : q.w + '%';
    let left = q.x + '%', top = q.y + '%';
    if (o.hasAttribute('data-viewport-image')) {
      const referenceViewport = mobile() ? 390 : 1280;
      const referenceHeight = mobile() ? 760 : 720;
      const referenceSceneHeight = dashboard() ? (mobile() ? 1050 : 1130 * 9 / 16) : referenceHeight;
      const stageRect = stage.getBoundingClientRect();
      const stageLeft = stageRect.left + stage.clientLeft, stageTop = stageRect.top + scrollY + stage.clientTop;
      // Below the desktop reference width, draw the anchors closer together as the window narrows.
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
    o.toggleAttribute('data-sized-height', !!q.h);
    Object.assign(o.style, { left, top, width, height: q.h ? q.h + 'px' : '', transform: q.r ? `rotate(${q.r}deg)` : '' });
  }

  // ---- 패럴랙스: 깊이 값만큼 마우스 반대/같은 방향으로 살짝 움직여요 ----
  const mouse = { x: 0, y: 0 }, sm = { x: 0, y: 0 };
  let praf = 0;
  function parallax() {
    sm.x += (mouse.x - sm.x) * .08; sm.y += (mouse.y - sm.y) * .08;
    for (const L of data?.layers || []) {
      const n = nodes.get(L.id); if (!n || !L.depth || (dragging && L.id === sel)) continue;
      n.firstChild.style.transform = `translate(${sm.x * L.depth * .8}px,${sm.y * L.depth * .8}px)`;   // 깊이 100 = 화면 끝에서 ±80px
    }
    praf = requestAnimationFrame(parallax);
  }
  addEventListener('pointermove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1; });

  // ---- 편집: 끌어서 이동, 오른쪽 아래 손잡이로 크기, 위 손잡이로 회전 ----
  let controls = null;
  function positionControls(o) {
    if (!controls || !o) return;
    const b = o.getBoundingClientRect();
    Object.assign(controls.children[0].style, { left: b.right - 6 + 'px', top: b.bottom - 6 + 'px' });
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
    e.preventDefault(); e.stopPropagation();
    const mode = e.target.classList.contains('ly-hs') ? 'size' : e.target.classList.contains('ly-hr') ? 'rot' : 'move';
    if (e.shiftKey && mode === 'move') { opts.onSelect?.(L.id, true); return; }
    if (mode === 'move' && !isLocked(L) && window.WakkuStudioDragSelection?.(e, L.id, o)) return;
    const keep = multi.size > 1 && multi.has(L.id) && mode !== 'rot';
    if (keep) sel = L.id; else select(L.id);
    opts.onSelect?.(L.id, false, keep);
    if (isLocked(L)) return;
    const group = keep ? picked().filter(item => !isLocked(item)) : [L];
    const items = group.map(x => { const n = nodes.get(x.id); return { L: x, o: n, q: { ...posOf(x) }, W: n.parentElement.clientWidth || innerWidth, H: n.parentElement.clientHeight || innerHeight, cur: null }; });   // 그룹 안 요소는 그룹 크기 기준 %
    const sx = e.clientX, sy = e.clientY, b = o.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    const snap = mode === 'move' ? window.WakkuStudioGridSnap?.(o, items.map(item => item.o)) : null;
    const snapEdge = mode === 'size' && window.WakkuStudioResizeSnap;
    dragging = true;
    o.setPointerCapture(e.pointerId);
    const move = ev => {
      const delta = [ev.clientX - sx, ev.clientY - sy];
      if (mode === 'move' && !items.some(item => item.cur) && Math.hypot(...delta) < 2) return;
      const [dx, dy] = snap ? snap(...delta) : delta;
      for (const t of items) {
        const cur = t.cur = { ...t.q };
        if (mode === 'move') { cur.x = r2(t.q.x + dx / (Number(t.o.dataset.imageMoveWidth) || t.W) * 100); cur.y = r2(t.q.y + dy / (Number(t.o.dataset.imageMoveHeight) || t.H) * 100); }
        else if (mode === 'size') {
          const width = Number(t.o.dataset.imageWidthBasis) || t.W;
          const factor = keep ? 1 + (ev.clientX - sx) / Math.max(1, b.width) : 1;
          const imageEdgeScale = t.o.dataset.imageWidthBasis ? (1 + (Number(t.o.dataset.imageMoveWidth) || t.W) / width) / 2 : 1;
          const sizeDelta = snapEdge ? snapEdge(b.right, dx * imageEdgeScale) / imageEdgeScale : dx;
          cur.w = r2(Math.max(.01, keep ? t.q.w * factor : t.q.w + sizeDelta / width * 100));
        }
        else {
          let ang = Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180 / Math.PI + 90;
          if (ev.shiftKey) ang = Math.round(ang / 15) * 15;
          cur.r = r2(((ang + 180) % 360 + 360) % 360 - 180);
        }
        place(t.o, cur);
      }
      positionControls(o);
    };
    const up = () => { dragging = false; o.removeEventListener('pointermove', move); o.removeEventListener('pointerup', up); o.removeEventListener('pointercancel', up); items.forEach(t => { if (t.cur) opts.onChange?.(t.L.id, view(), t.cur); }); };
    o.addEventListener('pointermove', move); o.addEventListener('pointerup', up); o.addEventListener('pointercancel', up);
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

  function render(d, o = {}) {
    data = d; opts = o;
    timers.splice(0).forEach(clearInterval);
    stage.replaceChildren(); nodes.clear();
    stage.classList.toggle('ct-edit', !!o.edit);
    document.documentElement.classList.toggle('ct-dashboard', dashboard());
    document.body.classList.toggle('ct-nonav', d.nav === false);
    document.body.classList.toggle('ct-banner-element', !!d.bannerElement || d.layers.some(L => L.kind === 'banner'));
    if (!overlay && d.bannerElement && !d.layers.some(L => L.kind === 'banner' && !L.hidden)) document.getElementById('banner-panel')?.close();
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
    const mount = (L, i, host, referenceWidth) => {
      if (L.hidden) return;
      const pos = posOf(L);
      const n = build(L); n.style.zIndex = i + 1;
      if (L.type === 'image') {
        n.dataset.imageWidthBasis = referenceWidth;
        if (host === stage) n.dataset.viewportImage = '';
      }
      nodes.set(L.id, n); host.append(n); place(n, pos);
      if (L.type === 'group') {
        const box = n.querySelector('.ly-group'), groupReference = referenceWidth * pos.w / 100;
        d.layers.forEach((c, j) => { if (c.parent === L.id) mount(c, j, box, groupReference); });
      }
    };
    roots.forEach((L, i) => {
      const slot = Math.min(frameCards.length, L.cardSlot || 0);
      mount(L, mixed ? (frameCards.length - slot) * stride + i : i, stage, imageReferenceWidth());
    });
    loadModule(d.bg?.module);
    if (o.edit) window.WakkuTheme?.apply(d);
    multi = new Set([...multi].filter(k => nodes.has(k))); if (!nodes.has(sel)) sel = [...multi].pop() ?? null;
    paint();
    cancelAnimationFrame(praf);
    if (!still && d.layers.some(L => L.depth)) praf = requestAnimationFrame(parallax);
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
  }, module: () => module, openBanner: id => { const L = data?.layers.find(x => x.id === id); if (L) window.WakkuBannerOpen?.(nodes.get(id)?.querySelector('.ly-banner'), L.banner); }, refreshRecent: () => { homeData = null; if (data) render(data, opts); } };
  const params = new URLSearchParams(location.search);
  if (window.WakkuStudioDraft || params.has('edit') || (overlay && params.has('studio'))) return;   // 스튜디오가 직접 그려요
  const boot = window.WakkuBoot?.theme;
  const renderSaved = theme => { if (theme && (!overlay || theme.dashboard)) render(theme); };
  if (boot || (overlay && window.WakkuBoot)) renderSaved(boot);
  else fetch(new URL('api/index.php?r=site', root), { credentials: 'same-origin' }).then(r => r.json()).then(out => renderSaved(out.data?.theme)).catch(() => {});
})();
