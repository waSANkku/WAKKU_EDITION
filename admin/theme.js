'use strict';
// 관리자 > 테마 스튜디오 (코어): 상태, 미리보기 연결, 테마 고르기, 저장·적용, 내보내기·가져오기.
// 패널 UI는 theme-ui.js.
//  - 기본 테마(SPACE ODDITY·MONO)는 코드로 된 화면이라 그대로 미리보고 적용만 해요. 스티커·배경 보정(메인 꾸미기)이 들어간 실제 화면이 보여요.
//    자유롭게 고치려면 "복제해서 편집" → 스티커까지 레이어로 옮긴 내 테마가 만들어져요.
//  - 내 테마 편집본(draft)은 적용 중인 테마와 별개라, "적용"을 누르기 전까지 사이트는 그대로예요.
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const clone = o => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 10);
const S = { csrf: '', lib: null, id: null, builtin: null, draft: null, sel: null, view: 'd', dirty: false, site: null, home: null, bg: null };
const BUILTIN = {
  c: { name: 'SPACE ODDITY', desc: '우주·행성 포스터 · 메인 꾸미기(스티커·배경 보정) 포함' },
  m: { name: 'MONO', desc: '밝은 흑백' },
  d: { name: 'DASHBOARD', desc: '흑백 모노톤 대시보드' },
  // frame: MONO 게시판 스킨은 그대로 두고 바깥 틀만 바꾸는 테마. 복제하면 data.frame 이 붙은 내 테마가 돼요.
  w: { name: 'DESKTOP', desc: '창과 독이 있는 흑백 데스크톱', frame: true },
  n: { name: 'NEWSPAPER', desc: '제호와 괘선이 있는 흑백 신문', frame: true },
  // 그림 위 오버레이 틀: 배경 이미지(배경 탭)를 열어 둔 채 장식만 얹어요. accent·paper는 복제본의 포인트·지면 색 기본값이에요.
  k: { name: 'KEY VISUAL', desc: '극장판 포스터 · 레터박스와 크레딧', frame: true, accent: '#e63946', paper: '#f4f2ee', bg: '#12182b', grad: '#3a2233' },
  j: { name: 'MAG COVER', desc: '잡지 표지 · 거대 제호와 목차', frame: true, accent: '#e6261f', paper: '#faf8f3', bg: '#2a3150', grad: '#3a2440' },
  o: { name: 'OBI', desc: '단행본 띠지 · 책갈피 탭과 명패', frame: true, accent: '#c83e2b', paper: '#f5f0e4', bg: '#3a3550', grad: '#2a2622' },
  // HUD·GRID: 포인트(accent)는 게시판 글자에도 쓰여서 진한 색, 형광 틀 강조색은 보조 포인트(accent2)예요.
  s: { name: 'HUD', desc: '게임 티저 · 사선 메뉴와 조준선', frame: true, accent: '#557200', accent2: '#d6ff38', paper: '#f3f4f1', bg: '#12182b', grad: '#0b0d10' },
  g: { name: 'GRID', desc: '투명 헤어라인 그리드 · 갤러리', frame: true, accent: '#8a5a00', accent2: '#ffd166', paper: '#f6f5f1', bg: '#2a3040', grad: '#141820' },
};

const notice = (text, bad = false) => { clearTimeout(notice.t); $('status').textContent = text; $('status').className = bad ? 'status error' : 'status'; if (text && !bad) notice.t = setTimeout(() => { $('status').textContent = ''; }, 3500); };
async function api(route, data, query = '') {
  const res = await fetch('../api/index.php?r=' + route + query, { method: data === undefined ? 'GET' : 'POST', credentials: 'same-origin',
    headers: data === undefined ? { 'X-CSRF-Token': S.csrf } : { 'Content-Type': 'application/json', 'X-CSRF-Token': S.csrf }, body: data === undefined ? undefined : JSON.stringify(data) });
  let out; try { out = await res.json(); } catch { throw new Error('서버 응답을 확인할 수 없어요. 새로고침해 주세요.'); }
  if (!out.success) throw new Error(out.error); return out.data;
}
const run = fn => fn().catch(e => notice(e.message || '연결에 실패했어요.', true));
async function upload(file, host = '') {
  const fd = new FormData(); fd.append('file', file);
  const res = await fetch('../api/index.php?r=' + (host === 'imgur' ? 'thumb_upload&host=imgur' : 'upload'), { method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF-Token': S.csrf }, body: fd });
  const out = await res.json(); if (!out.success) throw new Error(out.error);
  if (out.data.type === 'pdf') throw new Error('이미지 파일만 쓸 수 있어요.');
  return host === 'imgur' ? out.data.url : 'uploads/' + out.data.name;
}

// Local File objects stay in this tab until a referenced image is actually saved.
const pendingImages = new Map();
function stageImage(file, host = '') {
  if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type)) throw new Error('PNG, JPG, GIF, WEBP 이미지만 선택해 주세요.');
  const src = URL.createObjectURL(file);
  pendingImages.set(src, { file, host, uploaded: '' }); return src;
}
const allImageSrcs = d => [...new Set([d?.bg?.image, ...(d?.layers || []).flatMap(L => [L.type === 'image' ? L.src : '', L.gimg])].filter(Boolean))];
function replaceImageSrcs(d, map) {
  if (!d) return;
  if (d.bg && map[d.bg.image]) d.bg.image = map[d.bg.image];
  for (const L of d.layers || []) { if (map[L.src]) L.src = map[L.src]; if (map[L.gimg]) L.gimg = map[L.gimg]; }
}
async function prepareSavedImages(data) {
  const map = {};
  for (const src of allImageSrcs(data)) {
    if (!src.startsWith('blob:')) continue;
    const pending = pendingImages.get(src);
    if (!pending) throw new Error('임시 이미지를 찾을 수 없어요. 파일을 다시 선택해 주세요.');
    if (!pending.uploaded) pending.uploaded = await upload(pending.file, pending.host);
    map[src] = pending.uploaded;
  }
  replaceImageSrcs(data, map); return map;
}

// ---- 요소 틀 ----
const textLayer = (text, o = {}) => ({ id: uid(), type: 'text', name: text.slice(0, 20) || '글자', hidden: false, d: { x: 10, y: 40, w: 40, r: 0 }, m: null,
  opacity: 100, anim: 'none', amp: 30, speed: 100, depth: 0, link: '', text, size: 32, color: '', font: '', weight: 400, align: 'left',
  spacing: 0, lh: 140, glow: '', italic: false, bgc: '', ms: 0, ...o });
const recentLayer = o => textLayer('', { type: 'widget', kind: 'recent', name: '최근 글', size: 14, rows: 3, board: true, date: true,
  d: { x: 72, y: 72, w: 24, r: 0 }, m: { x: 7, y: 36, w: 86, r: 0 }, ...o });
const clockLayer = o => textLayer('', { type: 'widget', kind: 'clock', name: '현재 시간', size: 56, weight: 700, fmt: '24', sec: true,
  d: { x: 35, y: 40, w: 30, r: 0 }, m: { x: 7, y: 30, w: 86, r: 0 }, ...o });
const calendarLayer = o => textLayer('', { type: 'widget', kind: 'calendar', name: '캘린더', size: 14,
  d: { x: 70, y: 25, w: 24, r: 0 }, m: { x: 7, y: 40, w: 86, r: 0 }, ...o });
const buttonLayer = o => textLayer('버튼', { type: 'widget', kind: 'button', name: '버튼', size: 18, weight: 700, align: 'center', look: '',
  d: { x: 40, y: 80, w: 20, r: 0 }, m: { x: 25, y: 80, w: 50, r: 0 }, ...o });
const bannerLayer = o => textLayer('BANNER ↑', { type: 'widget', kind: 'banner', name: '배너', size: 18, align: 'center', d: { x: 78, y: 88, w: 18, r: 0 }, banner: {}, ...o });
const layerPos = (L, view) => view === 'm' && L.mobileIndependent && L.m ? L.m : L.d;
const ddayLayer = o => textLayer('', { type: 'widget', kind: 'dday', name: 'D-day', size: 64, weight: 800, due: '', align: 'center',
  d: { x: 35, y: 40, w: 30, r: 0 }, m: { x: 7, y: 30, w: 86, r: 0 }, ...o });
const tickerLayer = o => textLayer('소식을 여기에 적어 주세요.', { type: 'widget', kind: 'ticker', name: '전광판', size: 22, weight: 600, mode: 'marquee',
  d: { x: 10, y: 80, w: 80, r: 0 }, m: { x: 5, y: 80, w: 90, r: 0 }, ...o });
const shapeLayer = o => textLayer('', { type: 'widget', kind: 'shape', name: '구분선', shape: 'line', sh: 2, color: '', look: '',
  d: { x: 20, y: 50, w: 60, r: 0 }, m: { x: 7, y: 50, w: 86, r: 0 }, ...o });
const musicLayer = o => textLayer('', { type: 'widget', kind: 'music', name: '음악 미니', size: 14, look: '',
  d: { x: 70, y: 82, w: 26, r: 0 }, m: { x: 7, y: 85, w: 86, r: 0 }, ...o });
// 그룹: 자식 요소(parent = 이 그룹 id)의 x·y·너비는 그룹 안쪽 기준 %예요. ar = 높이/너비 비율(%).
const groupLayer = o => ({ id: uid(), type: 'group', parent: '', name: '그룹', hidden: false, d: { x: 25, y: 20, w: 50, r: 0 }, m: { x: 7, y: 20, w: 86, r: 0 },
  opacity: 100, anim: 'none', amp: 30, speed: 100, depth: 0, link: '', ar: 60, gc: '#ffffff', gc2: '', gang: 135, ga: 12, gfit: 'cover', gimg: '',
  rad: 16, bw: 1, bc: '#ffffff', shd: 0, shc: '', blur: 0, gs: '', ...o });
const imageLayer = src => ({ id: uid(), type: 'image', name: '이미지', hidden: false, d: { x: 37, y: 20, w: 26, r: 0 }, m: null,
  opacity: 100, anim: 'none', amp: 30, speed: 100, depth: 0, link: '', src, flip: false });
// 새 테마의 기본 바탕은 MONO 색(밝은 종이색 + 검정 글자)이에요. 색을 비워 두면 어두운 사이트 기본색이 되니, 처음부터 값을 채워 둬요.
const baseData = () => ({ v: 1, bg: { color: '#f2f1ed', grad: '', angle: 180, image: '', fit: 'cover', dim: 0, module: '' },
  colors: { title: '#111111', ink: '#111111', pt: '#111111', pt2: '#555555', pa: '#111111', pbg: '#ffffff', pnk: '#111111' }, font: '', nav: true, fx: [], layers: [], page: {} });

// 기본 테마를 내 테마로 옮긴 모양: 제목·소개·INTRO·최근 글 + 메인 꾸미기 스티커(이미지 레이어)
function posterLayers(ink, sub) {
  return [
    textLayer('MONO', { name: '제목', d: { x: 4.4, y: 63, w: 70, r: 0 }, m: { x: 7, y: 50, w: 90, r: 0 }, size: 87, weight: 800, spacing: -4, lh: 98, color: ink }),
    textLayer('나만의 홈페이지에 오신 것을 환영해요.', { name: '소개 문구', d: { x: 4.4, y: 77, w: 42, r: 0 }, m: { x: 7, y: 58, w: 86, r: 0 }, size: 14, lh: 180, color: sub }),
    textLayer('INTRO ↗', { name: 'INTRO 링크', d: { x: 4.4, y: 84, w: 20, r: 0 }, m: { x: 7, y: 64, w: 60, r: 0 }, size: 47, weight: 800, spacing: -4, color: ink, link: 'themes/mono/intro.html' }),
    textLayer('RECENT SIGNALS', { name: '최근 글 제목', d: { x: 72, y: 67, w: 24, r: 0 }, m: { x: 7, y: 72, w: 86, r: 0 }, size: 12, weight: 500, spacing: 12, color: ink }),
    recentLayer({ color: ink, size: 13, d: { x: 72, y: 71, w: 24, r: 0 }, m: { x: 7, y: 76, w: 86, r: 0 } }),
  ];
}
function stickerLayers() {
  return (S.home?.stickers?.items || []).filter(s => /^[a-f0-9]{32}\.(png|jpg|gif|webp)$/.test(s.file)).map((s, i) => {
    const pos = p => p ? { x: +p.x || 0, y: +p.y || 0, w: +p.w || 10, r: +p.r || 0 } : null;
    return { ...imageLayer('uploads/' + s.file), name: '스티커 ' + (i + 1), d: pos(s.desktop) || { x: 40, y: 30, w: 10, r: 0 }, m: pos(s.mobile) };
  });
}
const LEGACY_DASHBOARD_GROUPS = ['사이드바', '시계 · 인사 카드', '뮤직 카드', '인트로 카드', '날짜 · 캘린더 카드', '최근 글 카드', '배너 카드'];
const DASHBOARD_CARDS = [
  ['sidebar', '사이드바'], ['clock', '시계 · 인사'], ['music', '뮤직 플레이어'], ['intro', '인트로'],
  ['date', '날짜 · 일정'], ['recent', '최근 글'], ['banners', '배너'],
];
function dashboardCardLayers() {
  if (!S.draft?.dashboard) return [];
  return (S.draft.frame ? window.WakkuFrameCards : DASHBOARD_CARDS).map(([key, name]) => ({
    id: 'dash-' + key, card: key, type: 'dashboard', name, hidden: S.draft.dashboard[key]?.hidden === true,
  }));
}
function dashboardElementLayers() {
  if (!S.draft?.dashboard) return [];
  return Object.entries((S.draft.frame ? window.WakkuFrameElements : window.WakkuDashboardElements) || {})
    .filter(([, spec]) => !spec.frames || spec.frames.includes(S.draft.frame)).map(([element, spec]) => ({
    ...spec, element, id: 'dash-el-' + element, type: 'dashboard-element', hidden: S.draft.dashboard.elements?.[element]?.hidden === true,
  }));
}
function dashboardItemData(id) {
  return (id.startsWith('dash-el-') ? S.draft.dashboard.elements?.[id.slice(8)] : S.draft.dashboard[id.slice(5)]) || {};
}
const dashboardItemPos = (id, view) => dashboardItemData(id)[view] || { x: 0, y: 0, w: 100, r: 0 };
function setDashboardItem(id, key, value) {
  const items = id.startsWith('dash-el-') ? (S.draft.dashboard.elements ??= {}) : S.draft.dashboard;
  const name = id.slice(id.startsWith('dash-el-') ? 8 : 5);
  if (value === null) delete items[name]?.[key];
  else items[name] = { ...items[name], [key]: value };
}
function setDashboardLayout(draft, groups) {
  draft.layout = 'dashboard';
  let top = 12;
  // 모바일 캔버스 390×1050, 카드 너비 94%, 사이 간격 12px.
  const ratios = [48, 32, 37, 34, 22, 44, 33];
  groups.forEach((group, i) => {
    const ar = ratios[i];
    if (!group.mobileIndependent) {
      group.m = { x: 3, y: Math.round(top * 10000 / 1050) / 100, w: 94, r: group.d.r, ar };
      group.mobileIndependent = true;
    }
    top += 390 * .94 * ar / 100 + 12;
  });
}
function dashboardPreset() {
  let grid = S.lib?.dashboardGrid;
  if (grid == null) {
    try { grid = JSON.parse(localStorage.getItem('wakku-dash-grid')); } catch { /* 기본 카드 설정 */ }
  }
  return { ...baseData(), dashboard: !grid || Array.isArray(grid) || typeof grid !== 'object' ? {} : clone(grid) };
}
const TEMPLATES = {
  blank: () => ({ name: '새 테마', data: { ...baseData(), layers: [
    textLayer('새 테마', { name: '제목', d: { x: 8, y: 58, w: 70, r: 0 }, m: { x: 7, y: 60, w: 86, r: 0 }, size: 96, weight: 800 }),
    textLayer('오른쪽 “요소” 탭에서 글자·이미지를 추가하고, 미리보기에서 끌어 배치해 보세요.', { name: '설명', d: { x: 8, y: 76, w: 50, r: 0 }, m: { x: 7, y: 76, w: 86, r: 0 }, size: 16 })] } }),
  c: () => ({ name: 'SPACE ODDITY', data: { ...baseData(), bg: { ...baseData().bg, color: S.bg?.bgc || '#05060f', module: 'c-orbit', opts: { 'c-orbit': Object.fromEntries(['hue','sat','bri','op','star','starn','planet','comet','pl1','pl2','pl3'].filter(k => S.bg?.[k] !== undefined).map(k => [k, S.bg[k]])) } },
    colors: Object.fromEntries(['ink', 'pt', 'pt2', 'pa', 'pbg', 'pnk'].map(k => [k, S.bg?.[k] || ''])), layers: [...stickerLayers(), ...posterLayers('#e8ecff', '#bccbe5')] } }),
  m: () => ({ name: 'MONO 편집본', data: { ...baseData(), layers: [...stickerLayers(), ...posterLayers('#111111', '#77756f')] } }),
  d: () => ({ name: 'DASHBOARD 편집본', data: dashboardPreset() }),
  w: () => frameTemplate('w', '#dedcd5'),
  n: () => frameTemplate('n', '#111111'),
  ...Object.fromEntries(['k', 'j', 'o', 's', 'g'].map(k => [k, () => frameTemplate(k, BUILTIN[k].bg, { pt: BUILTIN[k].accent, pa: BUILTIN[k].accent, pt2: BUILTIN[k].accent2, paper: BUILTIN[k].paper, grad: BUILTIN[k].grad })])),
};
// 틀 테마 복제본: 바깥 바탕색만 원본에 맞추고, 카드 설정은 비워 두면 원본 모양 그대로예요.
const frameTemplate = (frame, color, seed = {}) => ({ name: BUILTIN[frame].name + ' 편집본',
  data: { ...baseData(), frame, dashboard: {}, bg: { ...baseData().bg, color, ...(seed.grad ? { grad: seed.grad, angle: 155 } : {}) },
    colors: Object.fromEntries(['paper', 'win', 'winInk', 'titleInk', 'dot1', 'dot2', 'dot3', 'title', 'ink', 'pt', 'pt2', 'pa', 'pbg', 'pnk'].map(k => [k, seed[k] || ''])) } });
// 창 자유 배치(미리보기에서 끌기·크기 조절)를 카드별 설정으로 저장해요.
function setFrameLayout(view, positions) {
  for (const [card, position] of Object.entries(positions)) {
    setDashboardItem('dash-' + card, 'free', { ...S.draft.dashboard[card]?.free, [view]: position });
  }
  push(); UI.props();
}
function resetFrameLayout(view) {
  for (const [card] of window.WakkuFrameCards) {
    const settings = S.draft.dashboard[card];
    if (!settings) continue;
    delete settings[view];
    if (settings.free) delete settings.free[view];
    if (settings.free && !Object.keys(settings.free).length) delete settings.free;
  }
  push(); UI.props();
}

// ---- 미리보기 ----
const frame = $('tm-frame');
let frameLoad = 0, frameReadyTimer = 0, frameLoadTimeout = 0;
function previewLoading() {
  const token = ++frameLoad;
  clearInterval(frameReadyTimer); clearTimeout(frameLoadTimeout);
  $('tm-wrap').setAttribute('aria-busy', 'true'); $('tm-loading').hidden = false;
  $('tm-loading-text').textContent = '미리보기를 불러오는 중…'; $('tm-loading-retry').hidden = true;
  frameLoadTimeout = setTimeout(() => previewLoadFailed(token), 20000);
  return token;
}
function previewLoadFailed(token = frameLoad) {
  if (token !== frameLoad) return;
  clearInterval(frameReadyTimer); clearTimeout(frameLoadTimeout);
  $('tm-loading-text').textContent = '미리보기를 불러오지 못했어요. 다시 시도해 주세요.';
  $('tm-loading-retry').hidden = false;
}
function previewLoaded(token) {
  if (token !== frameLoad) return;
  clearInterval(frameReadyTimer); clearTimeout(frameLoadTimeout);
  $('tm-wrap').setAttribute('aria-busy', 'false'); $('tm-loading').hidden = true;
}
$('tm-loading-retry').onclick = () => loadFrame(true);
frame.onerror = () => previewLoadFailed();
window.WakkuStudioPreview = source => source === frame.contentWindow
  ? { draft: S.draft ? clone(S.draft) : null, builtin: S.builtin, bg: S.bg ? clone(S.bg) : null } : null;
const fwin = () => { try { return frame.contentWindow; } catch { return null; } };
const PAGES = { home: null, board: '../board/index.html', guestbook: '../guestbook/index.html' };
function pageSrc() {
  const p = $('tm-page').value, nav = S.navPreview ? '&navpreview=' + encodeURIComponent(S.navPreview) : '';   // 메뉴 스타일 미리보기(저장 전)
  if (S.builtin) {
    const homeUrl = S.builtin === 'd' ? '../themes/dashboard/index.html'
      : BUILTIN[S.builtin].frame ? '../themes/mono/frame.html' : '../themes/mono/poster.html';
    return (PAGES[p] || homeUrl) + '?studio=1&look=' + S.builtin + nav;
  }
  if (!PAGES[p] && S.draft?.frame) return '../themes/mono/frame.html?studio=1' + nav;
  if (!PAGES[p] && S.draft?.dashboard) return '../themes/dashboard/index.html?studio=1' + nav;
  return (PAGES[p] ? PAGES[p] + '?studio=1' : '../themes/custom/index.html?edit=1&studio=1') + nav;
}
function loadFrame(force = false) {
  const src = pageSrc();
  if (force || frame.getAttribute('src') !== src) { previewLoading(); frame.setAttribute('src', src); } else preview();
}
let raf = 0;
function preview() {
  const w = fwin(); if (!w || !S.draft) return;
  if (S.draft.dashboard) {
    w.WakkuDashboard?.apply(S.draft.dashboard, {
      onSelect: id => selectLayer(id, true),
      onMove: (id, view, position) => { setDashboardItem(id, view, position); push(); UI.props(); },
      onLayout: setFrameLayout,
    });
    w.WakkuDashboard?.select(S.sel);
  }
  if (w.NHRender) {
    const m = w.NHRender.module();   // 우주 배경 효과는 스크립트라 바꾸면 새로 불러와요
    if (m && m !== S.draft.bg.module) { loadFrame(true); return; }
    w.NHRender.render(S.draft, { edit: true, onSelect: id => selectLayer(id, true), onChange, onDelete: deleteLayer });
  } else w.WakkuTheme?.apply(S.draft);
}
// 편집 기록은 현재 테마에서만 유지하며 서버 저장·적용은 되돌리지 않아요.
const history = { items: [], index: -1, target: null, at: 0 };
const historySnapshot = () => JSON.stringify({ draft: S.draft, bg: S.builtin ? S.bg : null, name: $('tm-name').value, sel: S.sel });
function historyButtons() {
  $('tm-undo').disabled = history.index <= 0;
  $('tm-redo').disabled = history.index >= history.items.length - 1;
}
function historyReset() {
  history.items = [historySnapshot()]; history.index = 0; history.target = null; history.at = 0; historyButtons();
}
function historyRecord() {
  const snapshot = historySnapshot();
  if (snapshot === history.items[history.index]) return;
  const target = document.activeElement, now = Date.now();
  const merge = history.index > 0 && history.index === history.items.length - 1 && target === history.target
    && target?.matches('input,textarea') && now - history.at < 400;
  history.items.splice(history.index + 1);
  if (merge) history.items[history.index] = snapshot;
  else { history.items.push(snapshot); history.index++; }
  if (history.items.length > 101) { history.items.shift(); history.index--; }
  history.target = target; history.at = now; historyButtons();
}
function historyRestore(step) {
  const next = history.index + step;
  if (next < 0 || next >= history.items.length) return;
  const state = JSON.parse(history.items[next]); history.index = next; history.target = null;
  S.draft = state.draft; if (S.builtin) S.bg = state.bg;
  S.sel = state.sel; $('tm-name').value = state.name; S.dirty = true;
  UI.all(); historyButtons();
  if (S.builtin && !S.draft) fwin()?.WakkuBg?.apply(S.bg, true);
  else preview();
}
function historyKey(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing) return;
  if (e.target?.closest?.('input,textarea,select,[contenteditable="true"]')) return;
  const key = e.key.toLowerCase();
  if (key === 'z' || key === 'y') {
    e.preventDefault(); historyRestore(key === 'y' || e.shiftKey ? 1 : -1);
  }
}
addEventListener('keydown', historyKey);
let layerClipboard = null;
function layerClipboardKey(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing || !S.draft || S.builtin) return;
  if (e.target?.closest?.('input,textarea,select,[contenteditable]')) return;
  const key = e.key.toLowerCase();
  if (key === 'c' && S.sel) {
    const ids = new Set([S.sel]);
    for (let n = -1; n !== ids.size;) { n = ids.size; S.draft.layers.forEach(x => { if (ids.has(x.parent)) ids.add(x.id); }); }
    const layers = S.draft.layers.filter(x => ids.has(x.id));
    if (!layers.length) return;
    e.preventDefault(); layerClipboard = { root: S.sel, layers: clone(layers) }; notice('요소를 복사했어요. Ctrl+V로 붙여넣으세요.');
  } else if (key === 'v' && layerClipboard) {
    e.preventDefault();
    if (S.draft.layers.length + layerClipboard.layers.length > 150) { notice('요소는 최대 150개까지 추가할 수 있어요.', true); return; }
    const layers = clone(layerClipboard.layers), ids = new Map(layers.map(x => [x.id, uid()]));
    for (const L of layers) {
      const root = L.id === layerClipboard.root;
      L.id = ids.get(L.id);
      if (ids.has(L.parent)) L.parent = ids.get(L.parent);
      else if (!S.draft.layers.some(x => x.id === L.parent && x.type === 'group')) L.parent = '';
      if (root) { L.name = (L.name || '요소') + ' 복사'; for (const v of ['d', 'm']) if (L[v]) { L[v].x += 2; L[v].y += 2; } }
    }
    S.draft.layers.push(...layers); S.sel = ids.get(layerClipboard.root); push(); selectLayer(S.sel, true); notice('요소를 붙여넣었어요.');
  }
}
addEventListener('keydown', layerClipboardKey);
$('tm-undo').onclick = () => historyRestore(-1);
$('tm-redo').onclick = () => historyRestore(1);
function push() {   // 값이 바뀔 때마다: 표시 갱신 + 다음 프레임에 미리보기 다시 그리기
  historyRecord(); S.dirty = true; UI.foot();
  if (S.builtin && !S.draft) { fwin()?.WakkuBg?.apply(S.bg, true); return; }   // SPACE ODDITY 색감: 실제 화면에 바로 입혀 봐요
  cancelAnimationFrame(raf); raf = requestAnimationFrame(preview);
}
function deleteLayer(id) {   // 요소 삭제 (그룹이면 안에 든 요소도 함께). Delete/Backspace·목록 ×·설정 패널 공통
  if (!S.draft || !id || !S.draft.layers.some(x => x.id === id)) return;
  const gone = new Set([id]);
  for (let n = -1; n !== gone.size;) { n = gone.size; S.draft.layers.forEach(x => { if (gone.has(x.parent)) gone.add(x.id); }); }
  S.draft.layers = S.draft.layers.filter(x => !gone.has(x.id)); S.sel = null; push(); UI.list(); UI.props();
}
addEventListener('keydown', e => {
  if (e.key !== 'Delete' && e.key !== 'Backspace') return;
  if (e.target.closest?.('input,textarea,select,[contenteditable]')) return;
  if (S.sel && !S.builtin) { e.preventDefault(); deleteLayer(S.sel); }
});
function onChange(id, view, q) {
  const L = S.draft.layers.find(x => x.id === id); if (!L) return;
  if (view === 'm') L.mobileIndependent = true;
  L[view] = q; push(); if (S.sel === id) UI.props();
}
function selectLayer(id, fromPreview = false) {
  S.sel = id; UI.list(); UI.props();
  if (id) UI.show('layers');   // 선택해도 설정 패널로 자동 스크롤하지 않아요(목록 위치가 유지돼요)
  const w = fwin();
  w?.WakkuDashboard?.select(id);
  if (id?.startsWith('dash-')) w?.NHRender?.select(null);
  else if (!fromPreview) w?.NHRender?.select(id);
}
// Ctrl(⌘)+클릭: 미리보기에서 누른 요소의 설정 화면으로 바로 이동 (요소 → '요소' 탭 설정, 그 밖 → '배경 · 색' 탭)
function jumpToEditor(e) {
  if (!(e.ctrlKey || e.metaKey)) return;
  e.preventDefault(); e.stopPropagation();   // 끌기·링크 이동은 막고
  if (e.type !== 'pointerdown') return;      // 이동은 pointerdown 한 번만
  const id = !S.builtin && e.target.closest?.('.ly[data-id]')?.dataset.id;
  const card = S.draft?.dashboard && e.target.closest?.('[data-dash-id], [data-card]');
  if (card || (id && S.draft?.layers.some(x => x.id === id))) { selectLayer(card ? card.dataset.dashId || 'dash-' + card.dataset.card : id); return; }
  gotoColor(e.target);
}
// 누른 요소가 쓰는 색(--pt 등)을 찾아 '배경 · 색' 탭의 그 색 칸으로 이동 + 잠깐 깜빡여 알려줘요.
// 요소의 실제 색과 사이트 색 변수를 비교해서 찾으니 요소마다 따로 연결해 둘 필요가 없어요. (같은 색이면 앞 순서가 이겨요)
const COLOR_TOKENS = { pt: ['--pt', '포인트'], pt2: ['--pt2', '보조 포인트'], ink: ['--ink', '글자'], pbg: ['--pbg', '카드 배경'],
  pnk: ['--pnk', '카드 글자'], pa: ['--pa', '카드 포인트'], bg: ['--bg', null] };
const ORDER_BG = ['pt', 'pt2', 'pa', 'pbg', 'pnk', 'ink', 'bg'], ORDER_FG = ['ink', 'pnk', 'pt', 'pt2', 'pa', 'pbg', 'bg'];
function colorTokenOf(node) {
  const w = node.ownerDocument.defaultView, doc = w.document, probe = doc.createElement('i');
  doc.body.append(probe);
  const rgb = v => { probe.style.color = `var(${v})`; return w.getComputedStyle(probe).color; };
  const tone = Object.fromEntries(Object.entries(COLOR_TOKENS).map(([k, [v]]) => [k, rgb(v)]));
  probe.remove();
  for (let n = node, i = 0; n && i < 6; n = n.parentElement, i++) {
    const cs = w.getComputedStyle(n);
    for (const [prop, order] of [['backgroundColor', ORDER_BG], ['color', ORDER_FG], ['borderTopColor', ORDER_BG]]) {
      if (prop === 'borderTopColor' && !parseFloat(cs.borderTopWidth)) continue;
      const hit = order.find(k => tone[k] === cs[prop]);
      if (hit) return hit;
    }
  }
  return 'bg';
}
function gotoColor(node) {
  const key = colorTokenOf(node), label = key === 'bg' ? (S.builtin === 'c' ? '페이지 배경' : '색') : COLOR_TOKENS[key][1];
  UI.show('global');
  const pane = $('pane-global'), name = [...pane.querySelectorAll('.tm-f>span')].find(s => s.textContent === label);
  if (!name) { pane.scrollIntoView({ block: 'start', behavior: 'smooth' }); if (S.builtin) notice('MONO는 정해진 흑백 팔레트라 색을 직접 바꿀 수 없어요. 복제해서 내 테마로 만들면 바꿀 수 있어요.'); return; }
  const rowEl = name.parentElement; rowEl.closest('details')?.setAttribute('open', '');
  rowEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
  rowEl.classList.remove('tm-flash'); void rowEl.offsetWidth; rowEl.classList.add('tm-flash');
  notice(`이 요소는 '${label}' 색을 써요. 표시된 칸에서 바꿔 주세요.`);
}
frame.onload = () => {
  const w = fwin(); if (!w) return;
  const token = frameLoad;
  for (const t of ['pointerdown', 'pointerup', 'click', 'auxclick']) w.addEventListener(t, jumpToEditor, true);
  clearInterval(frameReadyTimer);
  w.addEventListener('beforeunload', () => previewLoading(), { once: true });
  w.addEventListener('keydown', historyKey);
  w.addEventListener('keydown', layerClipboardKey);
  w.WakkuThemeLock = true;
  let rendered = false;
  frameReadyTimer = setInterval(() => {
    if (token !== frameLoad) return;
    const doc = w.document;
    if (!w.WakkuTheme || !doc.documentElement.classList.contains('site-ready')) return;
    if (!S.builtin && doc.getElementById('ct-stage') && !w.NHRender) return;
    if (S.draft?.dashboard && doc.querySelector('#dashboard-container, .frame-home') && !w.WakkuDashboard) return;
    if (!rendered) {
      rendered = true;
      if (S.builtin && !S.draft) { if (S.builtin === 'c' && S.dirty && S.bg) w.WakkuBg?.apply(S.bg, true); }
      else preview();
    }
    if (token !== frameLoad || doc.documentElement.classList.contains('theme-loading')) return;
    clearInterval(frameReadyTimer);
    requestAnimationFrame(() => requestAnimationFrame(() => previewLoaded(token)));
  }, 50);
};
function fit() {   // 미리보기는 실제 화면 크기(PC 1280×720 / 모바일 390×760)로 그리고 칸에 맞춰 축소해요
  const wrap = $('tm-wrap'), [W, H] = S.view === 'm' ? [390, 760] : [1280, 720];
  const s = Math.min(1, wrap.clientWidth / W, wrap.clientHeight / H);
  Object.assign(frame.style, { width: W + 'px', height: H + 'px', transform: `scale(${s})`, left: (wrap.clientWidth - W * s) / 2 + 'px', top: (wrap.clientHeight - H * s) / 2 + 'px' });
}
addEventListener('resize', fit);
function setView(v) {
  S.view = v; fit();
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
  UI.props();
}
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => setView(b.dataset.view));
$('tm-page').onchange = () => loadFrame();
$('tm-home-preview').onclick = () => { $('tm-page').value = 'home'; loadFrame(true); };
$('tm-name').oninput = () => push();

// ---- 테마 고르기 ----
const isLive = (key, id) => key ? !S.lib.active && S.lib.home === key : S.lib.active?.id === id;
const liveStale = () => {   // 적용 중인 내 테마를 저장만 하고 다시 적용하지 않았는지
  const t = S.lib.active && S.lib.themes.find(x => x.id === S.lib.active.id);
  return !!t && !!S.lib.active.at && t.updated > S.lib.active.at;
};
const leave = () => !S.dirty || confirm('저장하지 않은 변경이 있어요. 버리고 계속할까요?');
let themeRequest = 0;
function openDraft(id, name, data) {
  ++themeRequest;
  if (S.builtin && S.dirty) S.bg = { ...S.home.bg };
  S.builtin = null; S.id = id; S.draft = clone(data); S.sel = null; S.dirty = false;
  if (!S.draft.dashboard && !S.draft.layout) {
    // 이전 복제본은 기본 카드 이름으로 식별하고, 편집한 위치는 그대로 써요.
    const groups = LEGACY_DASHBOARD_GROUPS.map(name =>
      S.draft.layers.find(L => L.type === 'group' && !L.parent && L.name === name));
    if (groups.every(Boolean)) {
      setDashboardLayout(S.draft, groups);
      S.dirty = true;
    }
  }
  if (!S.draft.dashboard && !S.draft.bannerElement && (S.draft.layers.some(L => L.kind === 'banner') || S.draft.layers.length < 150)) {
    if (!S.draft.layers.some(L => L.kind === 'banner')) S.draft.layers.push(bannerLayer({ banner: Object.fromEntries(Object.entries(S.draft.page || {}).filter(([k]) => k.startsWith('banner'))) }));
    S.draft.bannerElement = true; S.dirty = true;
  }
  $('tm-name').value = name; UI.all(); historyReset(); loadFrame(true);
}
function openBuiltin(key) {
  if (key === 'c') return newTheme('c');
  if (!leave()) return;
  ++themeRequest;
  if (S.dirty) S.bg = { ...S.home.bg };   // 저장 안 한 색감은 버려요
  S.builtin = key; S.id = null; S.draft = key === 'd' ? dashboardPreset() : null; S.sel = null; S.dirty = false;
  UI.all(); historyReset(); loadFrame();
  return true;
}
async function refreshLib() { S.lib = await api('themes'); UI.lib(); UI.foot(); }
async function openTheme(id) {
  if (!leave()) return;
  const request = ++themeRequest, token = previewLoading();
  try {
    const t = await api('theme_load', undefined, '&id=' + id);
    if (request === themeRequest) openDraft(t.id, t.name, t.data);
  } catch (error) { if (request === themeRequest) previewLoaded(token); throw error; }
}
async function newTheme(key, layout) {
  if (!leave()) return;
  if (key === 'c' && !S.home) S.home = await api('home');
  const t = TEMPLATES[key](); if (layout) t.name = ('MONO ' + layout).slice(0, 40);
  const cardTheme = key === 'd' || !!BUILTIN[key]?.frame;   // 메인이 카드로 된 테마는 바로 요소 탭을 열어요
  if (cardTheme) $('tm-page').value = 'home';
  openDraft(null, t.name, t.data); S.dirty = true; UI.foot();
  if (cardTheme) UI.show('layers');
  if (layout) applyLayout(layout);
  else notice('편집용 새 테마를 만들었어요. 저장하면 내 테마 목록에 추가돼요.');
}
async function duplicateTheme(t) {
  if (!leave()) return;
  const full = await api('theme_load', undefined, '&id=' + t.id);
  openDraft(null, (full.name + ' 사본').slice(0, 40), full.data); S.dirty = true; UI.foot();
  notice('사본을 열었어요. 저장하면 새 테마로 추가돼요.');
}
let saveInFlight = null;
async function save() {
  if (saveInFlight) return saveInFlight;
  saveInFlight = (S.builtin === 'd' ? saveDashboardGrid() : saveDraft()).finally(() => { saveInFlight = null; });
  return saveInFlight;
}
async function saveDashboardGrid() {
  const request = themeRequest, revision = historySnapshot();
  await api('dashboard_grid_save', { grid: S.draft.dashboard });
  if (request === themeRequest) S.dirty = historySnapshot() !== revision;
  await refreshLib();
}
async function saveDraft() {
  const name = $('tm-name').value.trim(); if (!name) { $('tm-name').focus(); throw new Error('테마 이름을 입력해 주세요.'); }
  const request = themeRequest, revision = historySnapshot(), data = clone(S.draft), id = S.id;
  notice('테마와 사용 중인 이미지를 저장하는 중…');
  const map = await prepareSavedImages(data);
  const out = await api('theme_store', { id, name, data });
  if (request === themeRequest) {
    const changed = historySnapshot() !== revision;
    replaceImageSrcs(S.draft, map);
    history.items = history.items.map(item => { const state = JSON.parse(item); replaceImageSrcs(state.draft, map); return JSON.stringify(state); });
    S.id = out.id; S.dirty = changed; preview(); UI.props();
  }
  await refreshLib();
}
async function applyTheme(t) {   // 목록에서 바로 적용(편집 중이 아닌 내 테마)
  await api('theme_apply', { id: t.id }); await refreshLib(); notice(`“${t.name}” 테마를 사이트에 적용했어요.`);
}
async function applyBuiltin(key) {
  if (!confirm(`기본 테마 ${BUILTIN[key].name}(으)로 바꿀까요?\n내 테마 적용은 해제돼요(내 테마는 목록에 그대로 남아요).`)) return;
  if (key === 'c' && S.builtin === key && S.dirty) await saveColors();
  if (key === 'd' && S.builtin === key && S.dirty) await save();
  await api('theme_apply', { builtin: key }); await refreshLib(); notice(`${BUILTIN[key].name} 테마를 적용했어요.`);
}
async function removeTheme(t) {
  if (!confirm(`“${t.name}” 테마를 삭제할까요?` + (S.lib.active?.id === t.id ? '\n지금 적용 중이에요. 다른 테마를 적용하기 전까지 사이트는 그대로 보여요.' : ''))) return;
  await api('theme_remove', { id: t.id });
  if (S.id === t.id) { S.id = null; S.dirty = true; }
  await refreshLib(); notice('삭제했어요.');
}
async function saveColors() {
  const palette = S.bg, submitted = { ...palette };
  const { bg } = await api('bg_save', submitted);
  S.home.bg = { ...bg };
  if (S.builtin === 'c' && S.bg === palette) {
    for (const key of Object.keys(bg)) {
      if (palette[key] === submitted[key]) palette[key] = bg[key];
    }
    S.dirty = Object.keys(bg).some(key => palette[key] !== bg[key]);
    UI.foot();
  }
  notice('색감을 저장했어요.');
}
$('tm-save').onclick = () => run(async () => {
  if (S.builtin && S.builtin !== 'd') return saveColors();
  const builtinDashboard = S.builtin === 'd';
  await save();
  notice(builtinDashboard ? '기본 DASHBOARD의 요소 설정을 저장했어요.' : '저장했어요. 사이트에 보이게 하려면 “적용”을 눌러 주세요.');
});
$('tm-apply').onclick = () => run(async () => {
  if (S.builtin) return applyBuiltin(S.builtin);
  if (S.dirty || !S.id) await save();
  await api('theme_apply', { id: S.id }); await refreshLib(); notice('사이트에 적용했어요.');
});

// ---- 내보내기 · 가져오기: 이미지까지 한 파일(JSON)에 담아 다른 사이트로 옮길 수 있어요 ----
const imageSrcs = d => allImageSrcs(d).filter(src => src.startsWith('uploads/') || pendingImages.has(src));
const toDataUrl = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
async function exportTheme(name, data) {
  const assets = {};
  for (const src of imageSrcs(data)) assets[src] = await toDataUrl(pendingImages.get(src)?.file || await (await fetch('../' + src)).blob());
  const blob = new Blob([JSON.stringify({ format: 'wakku-theme', v: 1, name, data, assets })], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: name.replace(/[\\/:*?"<>|]/g, '_') + '.wakku-theme.json' });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function exportById(t) {
  if (S.id === t.id && S.draft) return exportTheme($('tm-name').value.trim() || t.name, S.draft);
  const full = await api('theme_load', undefined, '&id=' + t.id); return exportTheme(full.name, full.data);
}
async function importTheme(file) {
  if (!leave()) return;
  let pkg; try { pkg = JSON.parse(await file.text()); } catch { throw new Error('테마 파일을 읽을 수 없어요.'); }
  if (!['wakku-theme', 'nebula-theme'].includes(pkg?.format) || !pkg.data?.layers) throw new Error('WAKKU 테마 파일이 아니에요.');
  notice('테마 파일의 이미지를 준비하는 중…');
  const map = {};
  for (const [src, url] of Object.entries(pkg.assets || {})) {
    if (!/^data:image\/(png|jpeg|gif|webp);base64,/.test(url)) continue;
    const blob = await (await fetch(url)).blob();
    map[src] = stageImage(new File([blob], 'theme.' + blob.type.split('/')[1], { type: blob.type }));
  }
  const d = { ...baseData(), ...pkg.data };
  const image = src => map[src] || (typeof src === 'string' && validStudioImageUrl(src) ? src : '');
  d.bg = { ...baseData().bg, ...(d.bg || {}), image: image(d.bg?.image) };
  d.layers = d.layers.filter(L => L.type !== 'image' || image(L.src)).map(L => L.type === 'image' ? { ...L, src: image(L.src) } : L.type === 'group' ? { ...L, gimg: image(L.gimg) } : L);
  openDraft(null, String(pkg.name || '가져온 테마').slice(0, 34) + ' (가져옴)', d); S.dirty = true; UI.foot();
  notice('가져왔어요. 저장하면 내 테마에 추가돼요.');
}
$('tm-import').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) run(() => importTheme(f)); };

addEventListener('beforeunload', e => { if (S.dirty) e.preventDefault(); });
run(async () => {
  const me = await api('me'); S.csrf = me.csrf;
  if (!me.admin) { $('tm-login').hidden = false; return; }
  $('tm-app').hidden = false; fit();
  [S.site, S.home] = await Promise.all([api('site'), api('home'), refreshLib()]);
  S.bg = { ...S.home.bg };
  $('tm-links').replaceChildren(
    ...(S.site.pages?.length ? S.site.pages : [{ slug: 'intro', title: 'INTRO' }]).map(pg => el('option', { value: 'themes/mono/intro.html' + (pg.slug === 'intro' ? '' : '?page=' + encodeURIComponent(pg.slug)), label: '페이지: ' + pg.title })),
    ...S.site.boards.map(b => el('option', { value: `${b.type}/?${{ board: 'board', calendar: 'calendar', album: 'album' }[b.type] || 'book'}=${b.slug}`, label: b.title })));
  // 지금 사이트에 보이는 테마를 열어요: 내 테마면 편집 화면, 기본 테마면 실제 화면 미리보기.
  const act = S.lib.active && S.lib.themes.find(t => t.id === S.lib.active.id);
  if (location.hash === '#colors') { if (act) await openTheme(act.id); else openBuiltin(S.lib.space ? 'c' : 'm'); UI.show('global'); }   // 관리자 > 사이트 설정 > 색감에서 왔을 때
  else if (act) await openTheme(act.id); else openBuiltin(BUILTIN[S.lib.home] && (S.lib.home !== 'c' || S.lib.space) ? S.lib.home : 'm');
});
