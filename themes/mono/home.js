'use strict';
(() => {
  // Self-contained: banner rendering must not depend on a separately uploaded helper.
  function renderBanners(data, user, api) {
  const $ = id => document.getElementById(id);
  const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const message = (id, text) => { $(id).textContent = text; };
  async function run(id, fn) { try { await fn(); } catch (e) { message(id, e.message || '요청을 처리하지 못했어요.'); } }
  function button(text, fn) { const b = el('button', text); b.type = 'button'; b.onclick = fn; return b; }
  async function copyBanner(text, field) {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else {
        const input = field || el('textarea');
        if (!field) { input.value = text; $('own-banner').append(input); }
        input.hidden = false; input.focus(); input.select();
        const copied = document.execCommand('copy');
        if (!field) input.remove(); else input.hidden = true;
        if (!copied) throw new Error();
      }
      const feedback = $('banner-copy-feedback');
      clearTimeout(feedback.hideTimer);
      feedback.textContent = '✓ 이미지 주소를 복사했어요';
      feedback.classList.add('is-visible');
      feedback.hideTimer = setTimeout(() => { feedback.classList.remove('is-visible'); feedback.textContent = ''; }, 2800);
    } catch {
      field.hidden = false; field.focus(); field.select();
      message('banner-status', '자동 복사가 지원되지 않아요. 선택된 내용을 직접 복사해 주세요.');
    }
  }
  function ownBanner() {
    const box = $('own-banner'); box.replaceChildren();
    const row = data.own_banner; box.hidden = !row?.image_url;
    if (box.hidden) return;
    const address = el('input'); address.readOnly = true; address.value = row.site_url; address.setAttribute('aria-label', '내 홈페이지 주소');
    address.onclick = () => { address.select(); };
    const imageAddress = el('textarea'); imageAddress.value = row.image_url; imageAddress.readOnly = true; imageAddress.hidden = true; imageAddress.setAttribute('aria-label', '복사할 배너 이미지 주소');
    const image = el('img'); image.src = row.image_url; image.alt = row.name + ' 배너'; image.referrerPolicy = 'no-referrer';
    image.onerror = () => image.replaceWith(el('span', '배너 이미지를 불러올 수 없어요.', 'banner-failed'));
    const preview = button('', () => copyBanner(row.image_url, imageAddress)); preview.className = 'own-banner-copy'; preview.setAttribute('aria-label', row.name + ' 배너 이미지 주소 복사'); preview.append(image);
    const feedback = el('p', '', 'banner-copy-feedback'); feedback.id = 'banner-copy-feedback'; feedback.setAttribute('role', 'status'); feedback.setAttribute('aria-live', 'polite');
    preview.title = '클릭하면 배너 이미지 주소가 복사됩니다';
    box.append(preview, address, imageAddress, feedback);
  }
  function banners() {
    const notice = $('banner-notice'); notice.replaceChildren();
    const body = data.banner_notice?.body || ''; notice.hidden = !body.trim();
    if (!notice.hidden) {
      const frame = el('iframe'); frame.title = '배너 공지'; frame.setAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox');
      const color = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#111';
      frame.srcdoc = '<!doctype html><meta charset="utf-8"><base target="_blank"><style>body{margin:0;padding:0;color:'+color+';font:14px/1.7 sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}a{color:inherit}</style>'+body;
      notice.append(frame);
    }
    ownBanner();
    const list = $('banner-list'); list.replaceChildren();
    if (!data.banners.length) list.append(el('p', '아직 연결된 배너가 없어요.', 'home-muted'));
    for (const row of data.banners) {
      const entry = el('article', undefined, 'banner-entry'), a = el('a');
      a.href = row.site_url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.setAttribute('aria-label', row.name + ' 홈페이지 (새 창)' + (row.has_new ? ' · 새 글 있음' : ''));
      const img = el('img'); img.src = row.image_url; img.alt = row.name + ' 배너'; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      img.onerror = () => img.replaceWith(el('span', '배너 이미지를 불러올 수 없어요.', 'banner-failed'));
      a.append(img, el('span', row.name, 'banner-name'));
      if (row.has_new) { const b = el('em', 'N', 'banner-new-badge'); b.setAttribute('aria-label', '새 글'); a.append(b); }
      entry.append(a);
      list.append(entry);
    }
    $('banner-form').hidden = !user.admin;
  }

  banners();
  }
  const root = new URL('../../', document.currentScript.src), $ = id => document.getElementById(id);
  const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  let introPanel = null;
  let user = {}, data, editing = false, draft = [], selected = null, layout = '', busy = false;
  const mobile = matchMedia('(max-width:700px)'), stage = $('sticker-stage');
  async function api(route, body) {
    const form = body instanceof FormData;
    const res = await fetch(new URL('api/index.php?r=' + route, root), {
      method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin',
      headers: body === undefined ? {} : { 'X-CSRF-Token': user.csrf, ...(form ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body)
    });
    const out = await res.json();
    if (!res.ok || !out.success) throw new Error(out.error || '요청을 처리하지 못했어요.');
    return out.data;
  }
  const key = () => editing ? layout : mobile.matches ? 'mobile' : 'desktop';
  const chosen = () => draft.find(s => s.id === selected);
  const message = (id, text) => { $(id).textContent = text; };
  async function run(id, fn) { try { await fn(); } catch (e) { message(id, e.message || '연결에 실패했어요. 다시 시도해 주세요.'); } }
  function button(text, fn) { const b = el('button', text); b.type = 'button'; b.onclick = fn; return b; }
  function recent() {
    const list = $('recent-list'); list.replaceChildren();
    if (!data.recent.length) { list.append(el('p', '아직 도착한 소식이 없어요.', 'home-muted')); return; }
    for (const row of data.recent.slice(0, 3)) {
      const guest = row.type === 'guestbook';
      const href = `${row.type}/?${guest ? 'book' : 'board'}=${encodeURIComponent(row.slug)}` + (guest ? `&entry=${row.id}#/p/${row.page}` : `#/post/${row.id}`);
      const a = el('a'); a.href = new URL(href, root);
      a.append(el('span', row.board_title, 'recent-board'), el('span', row.label || '이미지 메시지', 'recent-label'));
      const t = el('time', row.created_at.slice(5, 10)); t.dateTime = row.created_at.replace(' ', 'T'); a.append(t); list.append(a);
    }
  }
  function banners() { (window.NHBanners ? window.NHBanners.render : renderBanners)(data, user, api); }
  function tools() {
    const item = chosen();
    for (const id of ['sticker-size', 'sticker-rotate', 'sticker-tint', 'sticker-front', 'sticker-delete']) $(id).disabled = !item || busy;
    if (item) { $('sticker-size').value = item[key()].w; $('sticker-rotate').value = item[key()].r || 0; $('sticker-tint').value = item.t || 0; }
  }
  function stickers() {
    if (!stage) return;
    stage.replaceChildren();
    for (const item of editing ? draft : data.stickers.items) {
      const n = el('div', undefined, 'home-sticker' + (editing && item.id === selected ? ' selected' : ''));
      n.dataset.id = item.id; const p = item[key()];
      n.style.left = p.x + '%'; n.style.top = p.y + '%'; n.style.width = p.w + '%';
      if (p.r) n.style.transform = `rotate(${p.r}deg)`;
      const src = new URL('uploads/' + item.file, root), img = el('img'); img.src = src; img.alt = ''; img.draggable = false; n.append(img);
      if (item.t) {   // background-matched grade: nebula gradient masked to the sticker's own pixels, blended softly on top
        const tint = el('span', undefined, 'sticker-tint'); tint.style.opacity = item.t / 100 * .6;
        tint.style.webkitMaskImage = tint.style.maskImage = `url("${src}")`; n.append(tint);
      }
      if (editing) {
        n.tabIndex = 0; n.setAttribute('role', 'button'); n.setAttribute('aria-label', '스티커 선택 및 이동'); n.setAttribute('aria-pressed', String(item.id === selected));
        n.append(el('span', undefined, 'sticker-handle'), el('span', undefined, 'sticker-rotator'));
        n.onfocus = () => { selected = item.id; stage.querySelectorAll('.home-sticker').forEach(s => { s.classList.toggle('selected', s === n); s.setAttribute('aria-pressed', String(s === n)); }); tools(); };
      }
      stage.append(n);
    }
    if (editing) tools();
  }
  function preview() {
    document.body.classList.toggle('preview-mobile', editing && layout === 'mobile' && !mobile.matches);
    document.body.classList.toggle('preview-desktop', editing && layout === 'desktop' && mobile.matches);
  }
  function edit(value) {
    editing = value; selected = null;
    if (value) { draft = JSON.parse(JSON.stringify(data.stickers.items)); layout = mobile.matches ? 'mobile' : 'desktop'; $('sticker-layout').value = layout; bgDraft = { ...data.bg }; bgInputs(); }
    else window.WakkuBg?.apply(data.bg);
    document.body.classList.toggle('sticker-edit', value); $('sticker-tools').hidden = !value; $('bg-tools').hidden = !value; $('decorate').hidden = value;
    preview(); stickers(); message('sticker-status', '');
  }
  // 배경 색감 HUD: 슬라이더를 움직이면 바로 미리 보기, 저장하면 전 페이지에 적용돼요.
  const BG = { hue: 'bg-hue', sat: 'bg-sat', bri: 'bg-bri', op: 'bg-op', star: 'bg-star', starn: 'bg-starn', planet: 'bg-planet', comet: 'bg-comet' },
    BG0 = { hue: 0, sat: 100, bri: 100, op: 100, star: 100, starn: 100, planet: 100, comet: 100 };
  const PL = { pl1: ['bg-pl1', '#96c8ff'], pl2: ['bg-pl2', '#78aaff'], pl3: ['bg-pl3', '#33fff8'] };   // 행성 색(건드린 것만 저장)
  let bgDraft = null;
  function bgInputs() { for (const k in BG) $(BG[k]).value = bgDraft[k]; for (const k in PL) $(PL[k][0]).value = bgDraft[k] || PL[k][1]; window.WakkuBg?.apply(bgDraft); }
  function clamp(item) {
    const p = item[key()]; p.w = Math.max(2, Math.min(80, p.w)); p.x = Math.max(0, Math.min(100 - p.w, p.x));
    const img = stage.querySelector(`[data-id="${item.id}"] img`), ratio = img?.naturalWidth ? img.naturalHeight / img.naturalWidth : 1;
    const height = p.w / 100 * stage.clientWidth * ratio / stage.clientHeight * 100;
    p.y = Math.max(0, Math.min(Math.max(0, 100 - height), p.y));
  }
  function setBusy(value) {
    busy = value;
    for (const id of ['sticker-upload', 'sticker-save', 'sticker-cancel', 'sticker-layout', 'bg-save']) $(id).disabled = value;
    tools();
  }
  function bindEditor() {
    $('decorate').hidden = false; $('decorate').onclick = () => edit(true);
    $('sticker-layout').onchange = e => { layout = e.target.value; preview(); stickers(); };
    for (const k in BG) $(BG[k]).oninput = e => { bgDraft[k] = Number(e.target.value); window.WakkuBg?.apply(bgDraft); };
    for (const k in PL) $(PL[k][0]).oninput = e => { bgDraft[k] = e.target.value; window.WakkuBg?.apply(bgDraft); };
    $('bg-reset').onclick = () => { bgDraft = { ...BG0, pl1: '', pl2: '', pl3: '' }; bgInputs(); };
    $('bg-save').onclick = () => run('bg-status', async () => {
      if (busy) return; setBusy(true);
      try { data.bg = (await api('bg_save', bgDraft)).bg; try { localStorage.setItem('wakku-bg', JSON.stringify(data.bg)); } catch (e) { /* 저장 불가 */ } message('bg-status', '배경을 저장했어요.'); }
      finally { setBusy(false); }
    });
    $('sticker-cancel').onclick = () => { if (!busy) edit(false); };
    $('sticker-save').onclick = () => run('sticker-status', async () => {
      if (busy) return; setBusy(true);
      try { data.stickers = await api('stickers_save', { revision: data.stickers.revision, items: draft });
        data.bg = (await api('bg_save', bgDraft)).bg; try { localStorage.setItem('wakku-bg', JSON.stringify(data.bg)); } catch (e) { /* 저장 불가 */ }
        edit(false); }
      finally { setBusy(false); }
    });
    $('sticker-upload').onclick = () => $('sticker-file').click();
    $('sticker-file').onchange = () => run('sticker-status', async () => {
      const file = $('sticker-file').files[0]; if (!file) return; $('sticker-file').value = '';
      if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type)) throw new Error('PNG, JPG, GIF, WEBP 이미지를 선택해 주세요.');
      if (draft.length >= 50) throw new Error('스티커는 최대 50개까지 추가할 수 있어요.');
      setBusy(true); message('sticker-status', '이미지를 올리는 중…');
      try {
        const form = new FormData(); form.append('file', file); const out = await api('upload', form);
        const item = { id: 's' + Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16)).join(''), file: out.name, desktop: { x: 40, y: 30, w: 12 }, mobile: { x: 35, y: 28, w: 24 } };
        draft.push(item); selected = item.id; stickers(); message('sticker-status', '추가했어요. 저장하면 방문자에게도 표시됩니다.');
      } finally { setBusy(false); }
    });
    $('sticker-delete').onclick = () => { if (!busy) { draft = draft.filter(s => s.id !== selected); selected = null; stickers(); } };
    $('sticker-front').onclick = () => { const item = chosen(); if (!item || busy) return; draft = draft.filter(s => s !== item); draft.push(item); stickers(); };
    const norm = d => ((Math.round(d) + 180) % 360 + 360) % 360 - 180;
    $('sticker-rotate').oninput = e => { const item = chosen(); if (item) { item[key()].r = Number(e.target.value); stickers(); } };
    $('sticker-tint').oninput = e => { const item = chosen(); if (item) { item.t = Number(e.target.value); stickers(); } };
    $('sticker-size').oninput = e => { const item = chosen(); if (item) { item[key()].w = Number(e.target.value); clamp(item); stickers(); } };
    let drag = null;
    stage.onpointerdown = e => {
      if (!editing || busy || e.button !== 0) return;
      const n = e.target.closest('.home-sticker'); selected = n?.dataset.id || null;
      if (!n) { stickers(); return; }
      const item = chosen(); drag = { x: e.clientX, y: e.clientY, p: { ...item[key()] }, resize: e.target.classList.contains('sticker-handle'), rotate: e.target.classList.contains('sticker-rotator') };
      stage.setPointerCapture(e.pointerId); e.preventDefault(); stickers();
    };
    stage.onpointermove = e => {
      if (!drag) return; const item = chosen(); if (!item) return;
      const dx = (e.clientX - drag.x) / stage.clientWidth * 100, dy = (e.clientY - drag.y) / stage.clientHeight * 100;
      if (drag.rotate) {
        const b = stage.querySelector(`[data-id="${item.id}"]`).getBoundingClientRect(), a = Math.atan2(e.clientY - (b.top + b.height / 2), e.clientX - (b.left + b.width / 2)) * 180 / Math.PI + 90;
        item[key()].r = e.shiftKey ? norm(Math.round(a / 15) * 15) : norm(a); stickers(); return;
      }
      if (drag.resize) item[key()].w = drag.p.w + dx;
      else { item[key()].x = drag.p.x + dx; item[key()].y = drag.p.y + dy; }
      clamp(item); stickers();
    };
    stage.onpointerup = stage.onpointercancel = () => { drag = null; };
    stage.onkeydown = e => {
      const n = e.target.closest('.home-sticker'); if (!n || !editing || busy) return;
      selected = n.dataset.id; const item = chosen(), p = item[key()], step = e.shiftKey ? 2 : .5;
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Delete', 'Enter', ' ', '[', ']'].includes(e.key)) return;
      e.preventDefault(); if (e.key === 'Delete') { $('sticker-delete').click(); return; }
      if (e.key === '[' || e.key === ']') { p.r = norm((p.r || 0) + (e.key === ']' ? 1 : -1) * (e.shiftKey ? 15 : 5)); stickers(); stage.querySelector(`[data-id="${selected}"]`)?.focus(); return; }
      if (e.key === 'ArrowLeft') p.x -= step; if (e.key === 'ArrowRight') p.x += step;
      if (e.key === 'ArrowUp') p.y -= step; if (e.key === 'ArrowDown') p.y += step;
      clamp(item); stickers(); stage.querySelector(`[data-id="${selected}"]`)?.focus();
    };
    addEventListener('beforeunload', e => { if (editing && (busy || JSON.stringify(draft) !== JSON.stringify(data.stickers.items))) { e.preventDefault(); e.returnValue = ''; } });
  }
  // INTRO color tone ({paper, ink, accent} hex, each optional). While the tone editor is open its draft wins.
  const HEX = /^#[0-9a-f]{6}$/i;
  let toneDraft = null;
  const tone = () => { const c = toneDraft || (data && data.intro.colors) || {}; return { paper: HEX.test(c.paper) ? c.paper : '', ink: HEX.test(c.ink) ? c.ink : '', accent: HEX.test(c.accent) ? c.accent : '' }; };
  function paintIntro(paper) {
    if (!paper) return; const c = tone();
    for (const k of ['paper', 'ink', 'accent']) { if (c[k]) { paper.style.setProperty('--ip-' + k, c[k]); paper.dataset[k === 'paper' ? 'paper' : k] = ''; } else { paper.style.removeProperty('--ip-' + k); delete paper.dataset[k]; } }
    paper.style.background = c.paper; paper.style.color = c.ink;   // the full page's board paper does not read the vars
    if (paper.closest('.intro-panel')) { const pn = paper.closest('.intro-panel'); for (const k of ['paper', 'ink', 'accent']) c[k] ? pn.style.setProperty('--ip-' + k, c[k]) : pn.style.removeProperty('--ip-' + k); }
  }
  // Owner-authored intro HTML runs isolated (scripts allowed, no same-origin access) and grows to its content.
  // Defaults match a normal post (dark text on the light paper card); the author's own CSS can override them.
  function introFrame(body, fit = true) {
    if (!/<[a-z!\/]/i.test(body)) body = body.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/\n/g, '<br>\n');   // legacy plain text
    const id = Math.random().toString(36).slice(2), f = el('iframe', undefined, 'intro-frame');
    f.sandbox = 'allow-scripts'; f.title = data.intro.title; if (fit) f.scrolling = 'no';   // full page grows to its content: no inner scrollbar
    const on = e => {
      if (!f.isConnected) { removeEventListener('message', on); return; }
      if (fit && e.source === f.contentWindow && e.data && e.data.nhIntro === id) f.style.height = Math.min(Math.max(+e.data.h || 0, 60), 40000) + 'px';
    };
    addEventListener('message', on);
    f.srcdoc = '<meta charset="utf-8"><base target="_blank"><link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">' +
      '<style>html{color:' + (tone().ink || '#10162e') + ';font:16px/1.85 "Pretendard Variable",Pretendard,sans-serif;overflow-wrap:anywhere' + (fit ? ';overflow:hidden' : '') + '}body{margin:0}a{color:' + (tone().accent || '#1d4ed8') + '}img{max-width:100%;height:auto}</style>' + body +
      `<script>(function(){function s(){parent.postMessage({nhIntro:'${id}',h:document.documentElement.scrollHeight},'*')}addEventListener('load',s);if(window.ResizeObserver)new ResizeObserver(s).observe(document.documentElement);s()})()<\/script>`;
    return f;
  }
  // RICH intro: server-sanitized allow-list HTML in the same Quill-styled card as a board post.
  const QUILL_CSS = 'https://cdnjs.cloudflare.com/ajax/libs/quill/1.3.7/quill.snow.css';
  function introContent(fit) {
    const { body, kind } = data.intro;
    if (kind !== 'rich') return introFrame(body, fit);
    if (!document.querySelector(`link[href="${QUILL_CSS}"]`)) document.head.append(Object.assign(el('link'), { rel: 'stylesheet', href: QUILL_CSS }));
    const inner = el('div', undefined, 'ql-editor rich'); inner.innerHTML = body;
    if (window.NHActivity) NHActivity.emoticonize(inner);   // @{이모티콘명} → 이미지
    inner.querySelectorAll('img').forEach(img => {   // uploads are stored relative to the editor page; make them absolute for this page
      const m = /^(?:\.\.\/|\/)?uploads\/([A-Za-z0-9._-]+)$/.exec(img.getAttribute('src') || '');
      if (m) img.src = new URL('uploads/' + m[1], root);
    });
    inner.querySelectorAll('a').forEach(a => { a.target = '_blank'; a.rel = 'noopener noreferrer'; });
    const wrap = el('div', undefined, 'ql-snow'); wrap.append(inner); return wrap;
  }
  // 이모티콘(@{이름}) 치환기: 홈에는 없어서 필요할 때 한 번만 불러와요. 실패해도 글은 그대로 보여요.
  function loadEmoticons() {
    if (window.NHActivity) return Promise.resolve();
    return new Promise(done => { const s = document.createElement('script'); s.src = new URL('assets/activity.js?v=20261215-emo', root).href; s.onload = s.onerror = () => done(); document.head.append(s); });
  }
  async function init() {
    data = await api('home');
    await loadEmoticons();
    if (window.NHActivity && data.intro && data.intro.kind !== 'rich' && data.intro.body) data.intro.body = await NHActivity.emoticonHtml(data.intro.body);
    if ($('intro-body')) {
      const pg = new URLSearchParams(location.search).get('page');
      if (pg && pg !== 'intro') {   // 페이지 관리에서 만든 단독 페이지
        data.intro = await api('page_get&slug=' + encodeURIComponent(pg));
        if (window.NHActivity && data.intro.kind !== 'rich' && data.intro.body) data.intro.body = await NHActivity.emoticonHtml(data.intro.body);
        document.title = data.intro.title + ' · ' + document.title.split(' · ').pop();
        const h = document.querySelector('.head h1'), k = document.querySelector('.crumb'), kind = document.querySelector('.post .kind'), meta = document.querySelector('.post .meta');
        if (h) h.textContent = data.intro.title; if (k) k.textContent = 'PAGE'; if (kind) kind.textContent = 'PAGE'; if (meta) meta.textContent = '';
      }
      $('intro-title').textContent = data.intro.title; paintIntro($('intro-body').closest('.paper'));
      if (data.intro.body) $('intro-body').replaceChildren(introContent(true)); else $('intro-body').textContent = '아직 소개글이 작성되지 않았어요.';
      if ((await api('me')).admin) { $('intro-edit').hidden = false; $('intro-edit').href = '../../admin/#pages'; }
      return;
    }
    recent(); stickers(); banners(); user = await api('me'); banners(); if (user.admin && stage) bindEditor();
  }
  if ($('banner-panel')) {   // 메인(포스터) 전용. MONO에는 스티커 무대가 없어도 배너·소개는 동작해요
    const panel = $('banner-panel'), trigger = $('banner-open');
    const still = matchMedia('(prefers-reduced-motion:reduce)');
    const closeBanner = () => {
      if (!panel.open) return;
      panel.close();
      trigger.setAttribute('aria-expanded', 'false');
    };
    const openBanner = () => {
      closeIntro();
      panel.showModal();
      trigger.setAttribute('aria-expanded', 'true');
    };
    trigger.onclick = () => { if (panel.open) closeBanner(); else openBanner(); };
    window.WakkuBannerOpen = () => { if (panel.open) closeBanner(); else openBanner(); };
    panel.addEventListener('click', e => { if (e.target === panel) closeBanner(); });
    panel.addEventListener('close', () => trigger.setAttribute('aria-expanded', 'false'));
    document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => { closeBanner(); trigger.focus(); });
    $('banner-form').onsubmit = e => { e.preventDefault(); run('banner-status', async () => {
      const b = e.target.querySelector('button'); b.disabled = true;
      try { const values = Object.fromEntries(new FormData(e.target)); const out = await api('banner_save', values); data.banners.push({ ...values, id: out.id }); banners(); e.target.reset(); message('banner-status', '배너를 추가했어요.'); }
      finally { b.disabled = false; }
    }); };
    const ip = $('intro-panel'), it = $('intro-open');
    const closeIntro = () => {
      if (!ip.open || ip.classList.contains('closing')) return;
      it.setAttribute('aria-expanded', 'false');
      if (still.matches) { ip.close(); return; }
      ip.classList.add('closing');
      const done = () => { clearTimeout(timer); ip.removeEventListener('animationend', done); if (!ip.classList.contains('closing')) return; ip.classList.remove('closing'); ip.close(); };
      const timer = setTimeout(done, 400);   // animationend can be skipped (hidden tab); never leave the panel stuck open
      ip.addEventListener('animationend', done);
    };
    const openIntro = () => {
      if (!data) return;
      closeBanner();
      const body = $('intro-dialog-body');
      $('intro-dialog-title').textContent = data.intro.title; paintIntro(ip.querySelector('.paper'));
      body.classList.toggle('is-rich', data.intro.kind === 'rich');
      if (data.intro.body) body.replaceChildren(introContent(false)); else body.textContent = '아직 소개글이 작성되지 않았어요.';
      $('intro-dialog-edit').hidden = !user.admin;
      ip.show(); ip.scrollTop = 0; it.setAttribute('aria-expanded', 'true');
    };
    it.onclick = e => {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;   // modified clicks still open the full page
      e.preventDefault();
      if (ip.open && !ip.classList.contains('closing')) closeIntro(); else if (!ip.open) openIntro();
    };
    ip.addEventListener('close', () => { it.setAttribute('aria-expanded', 'false'); $('intro-dialog-body').replaceChildren(); });
    ip.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeIntro(); it.focus(); } });
    document.querySelectorAll('[data-close-intro]').forEach(b => b.onclick = () => { closeIntro(); it.focus(); });
    document.addEventListener('pointerdown', e => { if (ip.open && !document.body.classList.contains('intro-style-edit') && !ip.contains(e.target) && !it.contains(e.target)) closeIntro(); });
    introPanel = { open: () => { if (!ip.open) openIntro(); else { paintIntro(ip.querySelector('.paper')); } }, close: closeIntro, rerender: () => { if (ip.open) { $('intro-dialog-body').replaceChildren(introContent(false)); } } };
    mobile.addEventListener('change', () => { if (data) { preview(); stickers(); } });
  }
  init().catch(e => {
    const target = $('intro-body') || $('recent-list');
    target.replaceChildren(el('p', e.message || '콘텐츠를 불러오지 못했어요.', 'home-muted'), button('다시 불러오기', () => location.reload()));
    if ($('banner-status')) message('banner-status', '콘텐츠를 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.');
  });
})();
