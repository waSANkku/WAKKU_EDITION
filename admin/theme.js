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
const S = { csrf: '', lib: null, id: null, builtin: null, builtinVariant: {}, draft: null, sel: null, multi: new Set(), view: 'd', dirty: false, site: null, home: null, bg: null };
const hasVariants = k => !!(k && window.WakkuThemePresets?.keys?.includes(k) && window.WakkuThemePresets?.variants?.includes('v2'));
const variantOf = k => hasVariants(k) && S.builtinVariant[k] === 'v2' ? 'v2' : 'v1';
const isBuiltinV2 = () => !!(S.builtin && variantOf(S.builtin) === 'v2');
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
const allImageSrcs = d => [...new Set([d?.bg?.image, d?.bg?.mImage, ...(d?.layers || []).flatMap(L => [L.type === 'image' ? L.src : '', L.gimg])].filter(Boolean))];
function replaceImageSrcs(d, map) {
  if (!d) return;
  if (d.bg && map[d.bg.image]) d.bg.image = map[d.bg.image];
  if (d.bg && map[d.bg.mImage]) d.bg.mImage = map[d.bg.mImage];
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
const boxDefaults = { bgc: '', bga: 100, pad: [0, 0, 0, 0], bw: 0, bc: '', bstyle: 'solid', bsides: null,
  rad: 0, shd: 0, shx: 0, shy: 0, shc: '', blur: 0, clip: '', clipSize: 18, anchor: '', deco: false, mHidden: false, grow: 0, maxW: 0 };
const textLayer = (text, o = {}) => ({ id: uid(), type: 'text', name: text.slice(0, 20) || '글자', hidden: false, d: { x: 10, y: 40, w: 40, r: 0 }, m: null,
  opacity: 100, anim: 'none', amp: 30, speed: 100, depth: 0, link: '', text, size: 32, color: '', font: '', weight: 400, align: 'left',
  spacing: 0, lh: 140, glow: '', italic: false, vertical: false, strokeW: 0, strokeC: '', skewX: 0, binding: '', openMode: 'page', ms: 0, ...boxDefaults, ...o });
const recentLayer = o => textLayer('', { type: 'widget', kind: 'recent', name: '최근 글', size: 14, rows: 3, board: true, date: true, recentStyle: '',
  d: { x: 72, y: 72, w: 24, r: 0 }, m: { x: 7, y: 36, w: 86, r: 0 }, ...o });
const clockLayer = o => textLayer('', { type: 'widget', kind: 'clock', name: '현재 시간', size: 56, weight: 700, fmt: '24', sec: true,
  d: { x: 35, y: 40, w: 30, r: 0 }, m: { x: 7, y: 30, w: 86, r: 0 }, ...o });
const dateLayer = o => textLayer('', { type: 'widget', kind: 'date', name: '날짜', size: 36, weight: 800, dateFmt: 'dd', dateSub: true,
  d: { x: 35, y: 40, w: 24, r: 0 }, m: { x: 7, y: 30, w: 86, r: 0 }, ...o });
const calendarLayer = o => textLayer('', { type: 'widget', kind: 'calendar', name: '캘린더', size: 14,
  d: { x: 70, y: 25, w: 24, r: 0 }, m: { x: 7, y: 40, w: 86, r: 0 }, ...o });
const menuLayer = o => textLayer('', { type: 'widget', kind: 'menu', name: '사이트 메뉴', size: 13, weight: 600, menuStyle: 'vertical',
  d: { x: 6, y: 20, w: 22, r: 0 }, m: { x: 7, y: 20, w: 86, r: 0 }, ...o });
const buttonLayer = o => textLayer('버튼', { type: 'widget', kind: 'button', name: '버튼', size: 18, weight: 700, align: 'center', look: '',
  d: { x: 40, y: 80, w: 20, r: 0 }, m: { x: 25, y: 80, w: 50, r: 0 }, ...o });
const bannerLayer = o => textLayer('BANNER ↑', { type: 'widget', kind: 'banner', name: '배너 전체 보기', size: 18, align: 'center', d: { x: 78, y: 88, w: 18, r: 0 }, banner: {}, ...o });
const bannerListLayer = () => textLayer('', { type: 'widget', kind: 'banner-list', name: '배너 목록', size: 14, d: { x: 55, y: 74, w: 40, r: 0 }, bannerCount: 4, bannerLines: 1, bannerOwn: false, bannerLook: '', bannerGap: -1, bannerH: 0, bannerRatio: '', bannerFit: '', bannerPad: -1, bannerBw: -1, bannerBc: '', bannerRad: 0, bannerBg: '' });
const layerPos = (L, view) => view === 'm' && L.mobileIndependent && L.m ? L.m : L.d;
const MOBILE_SHARED_KEYS = new Set(['id', 'parent', 'type', 'kind', 'name', 'hidden', 'locked', 'deco', 'cardSlot', 'd', 'm', 'mo', 'mobileIndependent', 'mHidden', 'link', 'openMode', 'binding', 'src', 'due', 'text']);
const mobileOverrideCount = L => (L?.mo ? Object.keys(L.mo).length : 0) + (L?.ms > 0 ? 1 : 0) + (L?.mobileIndependent && L?.m ? 1 : 0);
function mobileProxy(L) {
  return new Proxy(L, {
    get(t, k) {
      if (typeof k === 'string' && !MOBILE_SHARED_KEYS.has(k) && t.mo && Object.prototype.hasOwnProperty.call(t.mo, k)) return t.mo[k];
      if (k === 'size' && t.ms > 0) return t.ms;
      return t[k];
    },
    set(t, k, val) {
      if (typeof k !== 'string' || MOBILE_SHARED_KEYS.has(k)) { t[k] = val; return true; }
      if (!t.mo || typeof t.mo !== 'object') t.mo = {};
      t.mo[k] = val;
      if (k === 'size') t.ms = 0;
      if (t.type === 'group' && ['layout', 'cols', 'colTemplate'].includes(k) && !Object.prototype.hasOwnProperty.call(t.mo, 'mStack')) {
        t.mo.mStack = false;
      }
      if (k === 'anchor' && !t.parent) t.mobileIndependent = true;
      return true;
    },
  });
}
function resetMobileOverrides(L) {
  if (!L) return;
  delete L.mo;
  L.ms = 0;
  L.m = null;
  L.mobileIndependent = false;
  push(); UI.list(); UI.props();
  notice('이 요소의 모바일 전용 설정을 PC와 같게 되돌렸어요.');
}
const ddayLayer = o => textLayer('', { type: 'widget', kind: 'dday', name: 'D-day', size: 64, weight: 800, due: '', align: 'center',
  d: { x: 35, y: 40, w: 30, r: 0 }, m: { x: 7, y: 30, w: 86, r: 0 }, ...o });
const tickerLayer = o => textLayer('소식을 여기에 적어 주세요.', { type: 'widget', kind: 'ticker', name: '전광판', size: 22, weight: 600, mode: 'marquee',
  d: { x: 10, y: 80, w: 80, r: 0 }, m: { x: 5, y: 80, w: 90, r: 0 }, ...o });
const shapeLayer = o => textLayer('', { type: 'widget', kind: 'shape', name: '구분선', shape: 'line', sh: 2, color: '', look: '',
  d: { x: 20, y: 50, w: 60, r: 0 }, m: { x: 7, y: 50, w: 86, r: 0 }, ...o });
const musicLayer = o => textLayer('', { type: 'widget', kind: 'music', name: '음악 미니', size: 14, look: '',
  d: { x: 70, y: 82, w: 26, r: 0 }, m: { x: 7, y: 85, w: 86, r: 0 }, ...o });
// 그룹: 자식 요소(parent = 이 그룹 id)의 x·y·너비는 그룹 안쪽 기준 %예요. layout=row/col/grid는 자동 배치.
const groupLayer = o => ({ id: uid(), type: 'group', parent: '', name: '그룹', hidden: false, d: { x: 25, y: 20, w: 50, r: 0 }, m: { x: 7, y: 20, w: 86, r: 0 },
  opacity: 100, anim: 'none', amp: 30, speed: 100, depth: 0, link: '', ar: 60, gc: '#ffffff', gc2: '', gang: 135, ga: 12, gfit: 'cover', gimg: '',
  gs: '', layout: 'free', hMode: 'ratio', gClip: null, gap: 12, gAlign: 'stretch', gJustify: 'start', gWrap: false, cols: 2, colTemplate: '', mStack: true, winTitle: '',
  ...boxDefaults, rad: 16, bw: 1, bc: '#ffffff', ...o });
const imageLayer = src => ({ id: uid(), type: 'image', name: '이미지', hidden: false, d: { x: 37, y: 20, w: 26, r: 0 }, m: null,
  opacity: 100, anim: 'none', amp: 30, speed: 100, depth: 0, link: '', src, flip: false, ...boxDefaults });
// 새 테마의 기본 바탕은 MONO 색(밝은 종이색 + 검정 글자)이에요. 색을 비워 두면 어두운 사이트 기본색이 되니, 처음부터 값을 채워 둬요.
const baseData = () => ({ v: 1, bg: { color: '#f2f1ed', grad: '', angle: 180, image: '', fit: 'cover', dim: 0, module: '' },
  colors: { title: '#111111', ink: '#111111', pt: '#111111', pt2: '#555555', pa: '#111111', pbg: '#ffffff', pnk: '#111111' }, font: '', nav: true, fx: [], layers: [], page: {} });

// 기본 테마를 내 테마로 옮긴 모양: 제목·소개·INTRO·최근 글 + 메인 꾸미기 스티커(이미지 레이어)
function posterLayers(ink, sub) {
  return [
    textLayer('MONO', { name: '제목', d: { x: 4.4, y: 63, w: 70, r: 0 }, m: { x: 7, y: 50, w: 90, r: 0 }, mobileIndependent: true, size: 87, weight: 800, spacing: -4, lh: 98, color: ink }),
    textLayer('나만의 홈페이지에 오신 것을 환영해요.', { name: '소개 문구', d: { x: 4.4, y: 77, w: 42, r: 0 }, m: { x: 7, y: 58, w: 86, r: 0 }, mobileIndependent: true, size: 14, lh: 180, color: sub }),
    textLayer('INTRO ↗', { name: 'INTRO 링크', d: { x: 4.4, y: 84, w: 20, r: 0 }, m: { x: 7, y: 64, w: 60, r: 0 }, mobileIndependent: true, size: 47, weight: 800, spacing: -4, color: ink, link: 'themes/mono/intro.html' }),
    textLayer('RECENT SIGNALS', { name: '최근 글 제목', d: { x: 72, y: 67, w: 24, r: 0 }, m: { x: 7, y: 72, w: 86, r: 0 }, mobileIndependent: true, size: 12, weight: 500, spacing: 12, color: ink }),
    recentLayer({ color: ink, size: 13, d: { x: 72, y: 71, w: 24, r: 0 }, m: { x: 7, y: 76, w: 86, r: 0 }, mobileIndependent: true }),
  ];
}
function stickerLayers() {
  return (S.home?.stickers?.items || []).filter(s => /^[a-f0-9]{32}\.(png|jpg|gif|webp)$/.test(s.file)).map((s, i) => {
    const pos = p => p ? { x: +p.x || 0, y: +p.y || 0, w: +p.w || 10, r: +p.r || 0 } : null;
    const m = pos(s.mobile);
    return { ...imageLayer('uploads/' + s.file), name: '스티커 ' + (i + 1), d: pos(s.desktop) || { x: 40, y: 30, w: 10, r: 0 }, m, mobileIndependent: !!m };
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
  const originals = Object.entries((S.draft.frame ? window.WakkuFrameElements : window.WakkuDashboardElements) || {})
    .filter(([element, spec]) => (!spec.frames || spec.frames.includes(S.draft.frame)) && !S.draft.dashboard.elements?.[element]?.deleted).map(([element, spec]) => ({
    ...spec, parentElement: spec.parents?.[S.draft.frame] || spec.parentElement, element, id: 'dash-el-' + element, type: 'dashboard-element', hidden: S.draft.dashboard.elements?.[element]?.hidden === true,
  }));
  const specs = S.draft.frame ? window.WakkuFrameElements : window.WakkuDashboardElements;
  for (const [key, copy] of Object.entries(S.draft.dashboard.copies || {})) {
    const root = dashboardItemData('dash-el-' + key);
    if (root.deleted) continue;
    const sourceKey = copy.source.replace(/^dash-(el-)?/, '');
    const spec = copy.source.startsWith('dash-el-') ? specs?.[sourceKey] : null;
    const card = spec?.card || sourceKey;
    const name = spec?.name || dashboardCardLayers().find(item => item.card === card)?.name || card;
    originals.push({ ...spec, card, id: 'dash-el-' + key, element: key, type: 'dashboard-element',
      kind: spec?.kind || 'group', name: name + ' 사본', copyRoot: true, copyOfCard: !spec, copySource: sourceKey, hidden: root.hidden === true });
    for (const [part, source] of Object.entries(copy.parts || {})) {
      const child = specs?.[source], data = dashboardItemData('dash-el-' + part);
      if (!child || data.deleted) continue;
      const parent = child.parents?.[S.draft.frame] || child.parentElement;
      const parentElement = Object.keys(copy.parts).find(value => copy.parts[value] === parent) || key;
      originals.push({ ...child, card, id: 'dash-el-' + part, element: part, parentElement, type: 'dashboard-element',
        copySource: source, hidden: data.hidden === true });
    }
  }
  return originals;
}
function dashboardItemData(id) {
  return (id.startsWith('dash-el-') ? S.draft.dashboard.elements?.[id.slice(8)] : S.draft.dashboard[id.slice(5)]) || {};
}
function inheritsLayerLock(layer) {
  if (layer.element) {
    if (dashboardItemData(layer.id).detached) return false;
    const specs = S.draft.frame ? window.WakkuFrameElements : window.WakkuDashboardElements;
    for (let parent = layer.parentElement; parent; parent = specs?.[parent]?.parentElement) {
      if (dashboardItemData('dash-el-' + parent).locked) return true;
      if (dashboardItemData('dash-el-' + parent).detached) return false;
    }
    if (dashboardItemData('dash-' + layer.card).locked) return true;
  }
  const visited = new Set();
  for (let id = layer.parent; id && !visited.has(id);) {
    visited.add(id);
    const parent = S.draft.layers.find(item => item.id === id);
    if (parent?.locked) return true;
    id = parent?.parent;
  }
  return false;
}
function isLayerLocked(layer) {
  return !!(layer.card ? dashboardItemData(layer.id).locked : layer.locked) || inheritsLayerLock(layer);
}
const dashboardItemPos = (id, view) => {
  const value = dashboardItemData(id), floating = value.floating;
  return (value.detached ? floating?.[view] || floating?.d || floating?.m : value[view]) || { x: 0, y: 0, w: 100, r: 0 };
};
function setDashboardItemPosition(id, view, position) {
  const value = dashboardItemData(id);
  if (value.detached) setDashboardItem(id, 'floating', { ...value.floating, [view]: position });
  else setDashboardItem(id, view, position);
}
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
  blank: () => ({ name: '새 테마', data: { ...baseData(), homeMode: 'layers', layers: [
    textLayer('새 테마', { name: '제목', d: { x: 8, y: 58, w: 70, r: 0 }, m: { x: 7, y: 60, w: 86, r: 0 }, mobileIndependent: true, size: 96, weight: 800 }),
    textLayer('오른쪽 “요소” 탭에서 글자·이미지를 추가하고, 미리보기에서 끌어 배치해 보세요.', { name: '설명', d: { x: 8, y: 76, w: 50, r: 0 }, m: { x: 7, y: 76, w: 86, r: 0 }, mobileIndependent: true, size: 16 })] } }),
  c: () => ({ name: 'SPACE ODDITY', data: { ...baseData(), homeMode: 'layers', bg: { ...baseData().bg, color: S.bg?.bgc || '#05060f', module: 'c-orbit', opts: { 'c-orbit': Object.fromEntries(['hue','sat','bri','op','star','starn','planet','comet','pl1','pl2','pl3'].filter(k => S.bg?.[k] !== undefined).map(k => [k, S.bg[k]])) } },
    colors: Object.fromEntries(['ink', 'pt', 'pt2', 'pa', 'pbg', 'pnk'].map(k => [k, S.bg?.[k] || ''])), layers: [...stickerLayers(), ...posterLayers('#e8ecff', '#bccbe5')] } }),
  m: () => ({ name: 'MONO 편집본', data: { ...baseData(), homeMode: 'layers', layers: [...stickerLayers(), ...posterLayers('#111111', '#77756f')] } }),
  d: (variant = 'v1') => window.WakkuThemePresets?.build('d', variant) || { name: 'DASHBOARD 편집본', data: dashboardPreset() },
  ...Object.fromEntries(['w', 'n', 'k', 'j', 'o', 's', 'g'].map(k => [k, (variant = 'v1') => window.WakkuThemePresets?.build(k, variant) || frameTemplate(k, BUILTIN[k].bg)])),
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
  if (window.WakkuFrameCards.some(([card]) => S.draft.dashboard[card]?.locked)) return notice('카드의 위치 잠금을 해제한 뒤 기본 배치로 되돌릴 수 있어요.');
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
const EDITOR_GRID_STEP = 16;
let editorGridOn = false;
let editorClickAllowed = false;
let editorMusicOn = true;
let playerPaneActive = false, playerPreviewOpen = false;
const MUSIC_PREVIEW_MINI_H = 53;
const MUSIC_PREVIEW_VARS = ['--pt', '--pt-rgb', '--pt2', '--ink', '--bg'];
const playerForm = $('tm-player-form');
const playerPreview = playerForm ? el('iframe', { title: '뮤직 플레이어 미리보기' }) : null;
const playerWindow = playerPreview ? el('div', { className: 'tm-player-window', hidden: true }, playerPreview) : null;
if (playerWindow) $('tm-viewport').append(playerWindow);
const playerColors = { background: ['--bg', '#080c22'], text: ['--ink', '#e8ecff'], accent: ['--pt', '#33fff8'] };
const playerOptions = ['shape', 'buttonSize', 'tabShape'];
const playerFields = [...Object.keys(playerColors), ...playerOptions];
let savedPlayerColors = {}, playerDrafts = {}, appliedPlayerSkin = '';
const isPlayerHex = value => /^#[0-9a-f]{6}$/i.test(value);
const playerDirty = () => (appliedPlayerSkin && playerForm.elements.skin.value !== appliedPlayerSkin) ||
  Object.entries(playerDrafts).some(([skin, draft]) =>
    playerFields.some(key => (draft[key] || '') !== (savedPlayerColors[skin]?.[key] || '')));
function paintPlayerColors() {
  if (!playerForm) return;
  const vp = $('tm-viewport'), skin = playerForm.elements.skin.value;
  const colors = playerDrafts[skin] || {}, overrides = {};
  const sitePoint = S.draft?.colors?.pt || S.bg?.pt || S.site?.bg?.pt || '';
  if (isPlayerHex(sitePoint)) overrides.sitePoint = sitePoint;
  for (const [key, [themeVar, fallback]] of Object.entries(playerColors)) {
    const override = isPlayerHex(colors[key]) ? colors[key] : '';
    if (override) overrides[key] = override;
    const themeValue = vp.style.getPropertyValue(themeVar).trim();
    const resolved = override || (key === 'accent' && overrides.sitePoint) || themeValue || fallback;
    const picker = playerForm.querySelector(`[data-color="${key}"]`);
    picker.value = isPlayerHex(resolved) ? resolved : fallback;
    vp.style.setProperty('--tm-mp-' + key, resolved);
  }
  for (const key of playerOptions) overrides[key] = colors[key] || '';
  $('tm-mp-tab').dataset.tabShape = overrides.tabShape;
  if (playerPreview.hasAttribute('src')) {
    const theme = Object.fromEntries(MUSIC_PREVIEW_VARS.map(key => [key, vp.style.getPropertyValue(key)]));
    playerPreview.contentWindow?.postMessage({ wakkuStudioMusic: { skin, colors: overrides, theme } }, location.origin);
  }
}
function setStudioPlayerPane(active) {
  if (playerPaneActive === active) return;
  playerPaneActive = active;
  playerPreviewOpen = active;
  fit();
}
if (playerPreview) {
  playerPreview.addEventListener('load', paintPlayerColors);
  addEventListener('message', e => {
    if (e.origin !== location.origin || e.source !== playerPreview.contentWindow || e.data?.wakkuStudioMusicClose !== true) return;
    playerPreviewOpen = false;
    fit();
    $('tm-editor-music').focus();
  });
}
function selectPlayerColors() {
  const colors = playerDrafts[playerForm.elements.skin.value] || {};
  for (const key of playerFields) playerForm.elements[key].value = colors[key] || '';
  paintPlayerColors();
}
function readPlayerColors() {
  const colors = {};
  for (const key of playerFields) colors[key] = playerForm.elements[key].value;
  playerDrafts[playerForm.elements.skin.value] = colors;
  paintPlayerColors();
}
if (playerForm) {
  for (const key of playerOptions) playerForm.elements[key].onchange = readPlayerColors;
  playerForm.elements.skin.onchange = selectPlayerColors;
  for (const key of Object.keys(playerColors)) {
    playerForm.elements[key].oninput = readPlayerColors;
    playerForm.querySelector(`[data-color="${key}"]`).oninput = e => {
      playerForm.elements[key].value = e.currentTarget.value;
      readPlayerColors();
    };
  }
  $('tm-player-reset').onclick = () => {
    for (const key of Object.keys(playerColors)) playerForm.elements[key].value = '';
    readPlayerColors();
  };
  playerForm.onsubmit = e => {
    e.preventDefault();
    const skin = playerForm.elements.skin.value;
    const submit = playerForm.querySelector('[type=submit]');
    const submitted = { ...playerDrafts[skin] };
    run(async () => {
      submit.disabled = true;
      try {
        const saved = await api('music_colors_save', { skin, colors: submitted, apply: true });
        appliedPlayerSkin = skin;
        savedPlayerColors[skin] = saved;
        if (playerFields.every(key => playerDrafts[skin]?.[key] === submitted[key])) {
          playerDrafts[skin] = { ...saved };
          if (playerForm.elements.skin.value === skin) selectPlayerColors();
        }
        notice('뮤직 플레이어 스킨을 사이트에 적용했어요.');
      } finally { submit.disabled = false; }
    });
  };
}
function previewMusicTrack() {
  const pls = Array.isArray(S.site?.music) ? S.site.music : [];
  const pl = pls.find(p => p?.default && p.items?.length) || pls.find(p => p?.items?.length);
  return pl?.items?.[0] || null;
}
function syncMusicPreview() {
  const titleEl = $('tm-mp-title'), artistEl = $('tm-mp-artist'), artEl = $('tm-mp-art');
  if (!titleEl || !artistEl || !artEl) return;
  const track = previewMusicTrack();
  titleEl.textContent = track ? (track.title || track.id || 'MUSIC') : '곡 없음';
  artistEl.textContent = track ? (track.artist || '') : '플레이리스트에 곡을 추가해 보세요';
  if (track) {
    const thumb = track.thumb ? (/^(?:https?:|data:|\/|\.\.)/i.test(track.thumb) ? track.thumb : '../' + track.thumb)
      : (track.id ? `https://i.ytimg.com/vi/${track.id}/hqdefault.jpg` : '');
    artEl.style.backgroundImage = thumb ? `url("${thumb}")` : '';
  } else artEl.style.backgroundImage = '';
}
function syncMusicPreviewTheme(w = fwin()) {
  const vp = $('tm-viewport');
  if (!vp?.style || !w?.document?.documentElement) return;
  const docEl = w.document.documentElement;
  const cs = typeof w.getComputedStyle === 'function' ? w.getComputedStyle(docEl) : null;
  for (const k of MUSIC_PREVIEW_VARS) {
    const val = docEl.style?.getPropertyValue?.(k)?.trim() || cs?.getPropertyValue?.(k)?.trim() || '';
    if (val) vp.style.setProperty(k, val);
    else vp.style.removeProperty(k);
  }
  paintPlayerColors();
}
const guardedPreviewDocuments = new WeakSet();
function guardPreviewNavigation(e) {
  if (editorClickAllowed) return;
  if (e.type === 'keydown' && e.key !== 'Enter') return;
  const target = e.target;
  if (!target.closest?.('a[href],area[href]') && !(e.type === 'keydown' && target.closest?.('.cmd-panel'))) return;
  e.preventDefault();
  e.stopImmediatePropagation();
}
function bindPreviewInput(w) {
  let doc;
  try { doc = w?.document; } catch { return; }
  if (!doc || guardedPreviewDocuments.has(doc)) return;
  guardedPreviewDocuments.add(doc);
  w.addEventListener('contextmenu', e => {
    if (!S.draft || S.builtin || w !== fwin()) return;
    const node = e.target.closest?.('.ly[data-id],[data-dash-id],[data-card]');
    if (!node) return;
    openLayerActions(e, node.dataset.id || node.dataset.dashId || 'dash-' + node.dataset.card);
  }, true);
  for (const type of ['click', 'auxclick', 'keydown', 'contextmenu']) w.addEventListener(type, guardPreviewNavigation, true);
  const editable = 'input,textarea,[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]';
  const style = doc.createElement('style');
  style.textContent = `html,html body *{user-select:none!important;-webkit-user-select:none!important}html body :is(${editable}),html body :is(${editable}) *{user-select:text!important;-webkit-user-select:text!important}`;
  doc.head?.append(style);
  for (const type of ['selectstart', 'dragstart']) w.addEventListener(type, e => {
    if (!e.target.closest?.(editable)) e.preventDefault();
  }, true);
  doc.addEventListener('load', e => {
    if (e.target.tagName === 'IFRAME') bindPreviewInput(e.target.contentWindow);
  }, true);
  for (const iframe of doc.querySelectorAll('iframe')) bindPreviewInput(iframe.contentWindow);
}
function syncPreviewInput(w) {
  try { if (w?.document) w.WakkuStudioClickAllowed = editorClickAllowed; } catch {}
}
$('tm-editor-click').onclick = e => {
  editorClickAllowed = !editorClickAllowed;
  e.currentTarget.setAttribute('aria-pressed', String(editorClickAllowed));
  syncPreviewInput(fwin());
};
if ($('tm-editor-music')) {
  $('tm-editor-music').onclick = () => {
    if (playerPaneActive) playerPreviewOpen = !playerPreviewOpen;
    else editorMusicOn = !editorMusicOn;
    fit();
    if (S.draft && !S.builtin) { cancelAnimationFrame(raf); raf = requestAnimationFrame(preview); }
  };
}
addEventListener('message', e => {
  if (e.source === frame.contentWindow && e.data && typeof e.data.wakkuNav === 'string') syncMusicPreviewTheme(frame.contentWindow);
});
function createGridSnap(node, moving = [node]) {
  const rect = node.getBoundingClientRect();
  const axes = rect => [[rect.left, rect.left + rect.width / 2, rect.right], [rect.top, rect.top + rect.height / 2, rect.bottom]];
  const guides = [[], []];
  for (const other of node.ownerDocument.querySelectorAll('[data-card],[data-dash-id],.ly')) {
    if (moving.some(item => item.contains(other) || other.contains(item))) continue;
    const b = other.getBoundingClientRect();
    if (b.width && b.height) axes(b).forEach((points, i) => guides[i].push(...points));
  }
  const origin = axes(rect);
  return (dx, dy) => [dx, dy].map((delta, i) => {
    let tolerance = 6, shift;
    for (const edge of origin[i]) for (const guide of guides[i]) {
      const gap = guide - edge - delta;
      if (Math.abs(gap) >= tolerance) continue;
      tolerance = Math.abs(gap);
      shift = gap;
    }
    const start = origin[i][0];
    return shift === undefined ? Math.round((start + delta) / EDITOR_GRID_STEP) * EDITOR_GRID_STEP - start : delta + shift;
  });
}
function snapResizeEdge(edge, delta) {
  return Math.round((edge + delta) / EDITOR_GRID_STEP) * EDITOR_GRID_STEP - edge;
}
function snapResizeRatio(right, bottom, width, height, ratio) {
  const dx = width * (ratio - 1), dy = height * (ratio - 1);
  const x = snapResizeEdge(right, dx), y = snapResizeEdge(bottom, dy);
  const scaleX = x / width, scaleY = y / height;
  return 1 + (Math.abs(scaleX - (ratio - 1)) <= Math.abs(scaleY - (ratio - 1)) ? scaleX : scaleY);
}
function syncEditorGrid(w = fwin()) {
  let doc;
  try { doc = w?.document; } catch { return; }
  if (!doc?.body) return;
  let overlay = doc.getElementById('wakku-studio-grid');
  if (!editorGridOn) {
    overlay?.remove();
    w.WakkuStudioGridSnap = null;
    w.WakkuStudioResizeSnap = null;
    return;
  }
  if (!overlay) {
    overlay = doc.createElement('div');
    overlay.id = 'wakku-studio-grid';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.cssText = `position:fixed;inset:0;z-index:999;pointer-events:none;background-image:linear-gradient(#63acc455 1px,transparent 1px),linear-gradient(90deg,#63acc455 1px,transparent 1px);background-size:${EDITOR_GRID_STEP}px ${EDITOR_GRID_STEP}px`;
    doc.body.append(overlay);
  }
  w.WakkuStudioGridSnap = createGridSnap;
  w.WakkuStudioResizeSnap = snapResizeEdge;
}
$('tm-editor-grid').onclick = e => {
  editorGridOn = !editorGridOn;
  e.currentTarget.setAttribute('aria-pressed', String(editorGridOn));
  syncEditorGrid();
};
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
  syncMusicPreviewTheme(fwin());
}
$('tm-loading-retry').onclick = () => loadFrame(true);
frame.onerror = () => previewLoadFailed();
window.WakkuStudioPreview = source => source === frame.contentWindow
  ? { draft: S.draft ? clone(S.draft) : null, builtin: isBuiltinV2() ? null : S.builtin, bg: S.bg ? clone(S.bg) : null } : null;
const fwin = () => { try { return frame.contentWindow; } catch { return null; } };
const PAGES = { home: null, board: '../board/index.html', guestbook: '../guestbook/index.html' };
function pageSrc() {
  const p = $('tm-page').value, nav = S.navPreview ? '&navpreview=' + encodeURIComponent(S.navPreview) : '';   // 메뉴 스타일 미리보기(저장 전)
  if (isBuiltinV2()) return (PAGES[p] ? PAGES[p] + '?studio=1' : '../themes/custom/index.html?studio=1') + nav;
  if (S.builtin) {
    const homeUrl = S.builtin === 'd' ? '../themes/dashboard/index.html'
      : BUILTIN[S.builtin].frame ? '../themes/mono/frame.html' : '../themes/mono/poster.html';
    return (PAGES[p] || homeUrl) + '?studio=1&look=' + S.builtin + nav;
  }
  if (!PAGES[p] && S.draft?.homeMode === 'layers') return '../themes/custom/index.html?edit=1&studio=1' + nav;
  if (!PAGES[p] && S.draft?.frame) return '../themes/mono/frame.html?studio=1' + nav;
  if (!PAGES[p] && S.draft?.dashboard) return '../themes/dashboard/index.html?studio=1' + nav;
  return (PAGES[p] ? PAGES[p] + '?studio=1' : '../themes/custom/index.html?edit=1&studio=1') + nav;
}
function loadFrame(force = false) {
  fit();
  const src = pageSrc();
  if (force || frame.getAttribute('src') !== src) { previewLoading(); frame.setAttribute('src', src); } else preview();
}
let raf = 0;
function preview() {
  const w = fwin(); if (!w || !S.draft) return;
  if (isBuiltinV2()) {
    if (w.NHRender) w.NHRender.render(S.draft, { edit: false });
    else w.WakkuTheme?.apply(S.draft);
    syncMusicPreviewTheme(w);
    return;
  }
  if (S.draft.dashboard && S.draft.homeMode !== 'layers') {
    w.WakkuDashboard?.apply(S.draft.dashboard, {
      onSelect: (id, extend) => selectLayer(id, true, extend),
      onMove: (id, view, position) => { setDashboardItemPosition(id, view, position); push(); UI.props(); },
      onDetach: (id, view, position) => {
        setDashboardItem(id, 'floating', { [view]: position });
        setDashboardItem(id, 'detached', true);
        push(); UI.list(); UI.props();
      },
      onLayout: setFrameLayout,
    });
  }
  if (w.NHRender) {
    const m = w.NHRender.module();   // 우주 배경 효과는 스크립트라 바꾸면 새로 불러와요
    if (m && m !== S.draft.bg.module) { loadFrame(true); return; }
    w.NHRender.render(S.draft, {
      edit: true,
      onSelect: (id, extend, keep) => selectLayer(id, true, extend, keep),
      onChange,
      onDelete: deleteLayer,
      onReorder: reorderLayer,
      onDetachToRoot: detachLayerToRoot,
    });
  } else w.WakkuTheme?.apply(S.draft);
  syncMusicPreviewTheme(w);
  syncLayerSelection(w);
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
  S.sel = state.sel; S.multi.clear(); $('tm-name').value = state.name; S.dirty = true;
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
  historyRecord(); S.dirty = true; UI.foot(); UI.mobileSync?.();
  if (S.builtin && !S.draft) { fwin()?.WakkuBg?.apply(S.bg, true); syncMusicPreviewTheme(); return; }   // SPACE ODDITY 색감: 실제 화면에 바로 입혀 봐요
  cancelAnimationFrame(raf); raf = requestAnimationFrame(preview);
}
function deleteLayer(id) {   // 요소 삭제 (그룹이면 안에 든 요소도 함께). Delete/Backspace·목록 ×·설정 패널 공통
  if (!S.draft || !id) return;
  const preset = [...dashboardCardLayers(), ...dashboardElementLayers()].find(item => item.id === id);
  if (!preset && !S.draft.layers.some(x => x.id === id)) return;
  const gone = new Set([id]);
  if (preset?.copyRoot) {
    const copy = S.draft.dashboard.copies[preset.element];
    for (const key of [preset.element, ...Object.keys(copy.parts || {})]) delete S.draft.dashboard.elements?.[key];
    delete S.draft.dashboard.copies[preset.element];
  } else if (preset) {
    const children = dashboardElementLayers().filter(item => item.card === preset.card && !dashboardItemData(item.id).detached);
    for (let n = -1; n !== gone.size;) {
      n = gone.size;
      for (const child of children) {
        const parent = child.parentElement ? 'dash-el-' + child.parentElement : 'dash-' + child.card;
        if (gone.has(parent)) gone.add(child.id);
      }
    }
    for (const key of gone) setDashboardItem(key, 'deleted', true);
  } else {
    for (let n = -1; n !== gone.size;) { n = gone.size; S.draft.layers.forEach(x => { if (gone.has(x.parent)) gone.add(x.id); }); }
    S.draft.layers = S.draft.layers.filter(x => !gone.has(x.id));
  }
  S.sel = null; S.multi.clear(); push(); UI.list(); UI.props();
}
function duplicateLayer(layer) {
  const all = S.draft.layers;
  const copies = new Map();
  const copy = (item, parent) => {
    if (copies.has(item.id)) return;
    const result = { ...clone(item), id: uid(), parent };
    copies.set(item.id, result);
    for (const child of all.filter(candidate => candidate.parent === item.id)) copy(child, result.id);
  };
  copy(layer, layer.parent || '');
  if (all.length + copies.size > 150) return notice('요소는 최대 150개까지 추가할 수 있어요.', true);
  const root = copies.get(layer.id);
  root.name = (layer.name || '요소').slice(0, 37) + ' 사본';
  for (const pos of [root.d, root.m].filter(Boolean)) { pos.x += 2; pos.y += 2; }
  all.push(...copies.values());
  S.sel = root.id; push(); selectLayer(root.id, true);
}
function duplicatePresetLayer(layer) {
  const w = fwin(), api = w?.WakkuPresetCopies;
  const copies = S.draft.dashboard.copies ??= {};
  if (Object.keys(copies).length >= 16) return notice('프리셋 사본은 최대 16개까지 만들 수 있어요.');
  const source = layer.copyRoot ? copies[layer.element].source : layer.copySource ? 'dash-el-' + layer.copySource : layer.id;
  const geometry = api?.measure(layer.id);
  if (!geometry) return notice('홈 미리보기에서 요소를 불러온 뒤 다시 시도해 주세요.');
  const key = 'copy-' + uid().slice(0, 12), id = 'dash-el-' + key;
  const parts = {};
  api.parts(source).slice(0, 30).forEach((original, index) => {
    const part = key + '-' + index;
    parts[part] = original;
    const previous = layer.copyRoot && Object.keys(copies[layer.element].parts).find(item => copies[layer.element].parts[item] === original);
    const data = clone(dashboardItemData('dash-el-' + (previous || original)));
    const elements = S.draft.dashboard.elements ??= {};
    elements[part] = { ...data, detached: false };
  });
  copies[key] = { source, parts };
  const data = clone(dashboardItemData(layer.id));
  geometry.x += 2; geometry.y += 2;
  setDashboardItem(id, 'detached', true);
  S.draft.dashboard.elements[key] = { ...data, hidden: false, deleted: false, locked: false, detached: true, floating: { [S.view]: geometry } };
  S.sel = id; push(); selectLayer(id, true);
}
function groupableSelection(ids = selectedIds()) {
  if (!S.draft?.layers) return [];
  const chosen = new Set(ids.filter(id => S.draft.layers.some(x => x.id === id && !isLayerLocked(x))));
  const hasSelectedAncestor = L => {
    for (let p = L.parent, n = 0; p && n < 20; n++) {
      if (chosen.has(p)) return true;
      p = S.draft.layers.find(x => x.id === p)?.parent || '';
    }
    return false;
  };
  return S.draft.layers.filter(L => chosen.has(L.id) && !hasSelectedAncestor(L));
}
function groupSelectedLayers(ids = selectedIds()) {
  const targets = groupableSelection(ids);
  if (targets.length < 2) return;
  if (S.draft.layers.length >= 150) return notice('요소는 최대 150개까지 추가할 수 있어요.', true);
  const all = S.draft.layers;
  const firstParent = targets[0].parent || '';
  const commonParent = targets.every(L => (L.parent || '') === firstParent) ? firstParent : '';
  const parentGroup = commonParent ? all.find(x => x.id === commonParent && x.type === 'group') : null;
  let parentDepth = 0;
  for (let p = commonParent; p && parentDepth < 10;) {
    const par = all.find(x => x.id === p);
    if (!par) break;
    parentDepth++; p = par.parent || '';
  }
  const subtreeDepth = id => {
    const kids = all.filter(x => x.parent === id);
    return kids.length ? Math.max(...kids.map(k => subtreeDepth(k.id))) + 1 : 0;
  };
  const maxSub = Math.max(...targets.map(L => L.type === 'group' ? 1 + subtreeDepth(L.id) : 1));
  if (parentDepth + 1 + maxSub > 5) return notice('그룹은 최대 4단계까지만 중첩할 수 있어요.', true);

  const insertAt = Math.min(...targets.map(L => all.indexOf(L)));
  const isFlow = !!(parentGroup && parentGroup.layout && parentGroup.layout !== 'free');
  const v = S.view;
  const r2 = n => Math.round(n * 100) / 100;
  let grp;
  if (isFlow) {
    const maxW = Math.min(100, Math.max(...targets.map(t => layerPos(t, v).w || 100)));
    grp = groupLayer({
      parent: commonParent, name: '그룹', layout: parentGroup.layout === 'row' ? 'row' : 'col', hMode: 'auto', gClip: false,
      d: { x: 0, y: 0, w: maxW, r: 0 }, gap: 8, gc: '', ga: 0, bw: 0, bc: '', rad: 0, pad: [0, 0, 0, 0],
    });
    for (const t of targets) { t.parent = grp.id; t.anchor = ''; }
  } else {
    const doc = fwin()?.document;
    const hostEl = doc ? (commonParent ? previewLayerNode(doc, commonParent)?.querySelector('.ly-group') : doc.getElementById('ct-stage')) : null;
    const hostRect = hostEl?.getBoundingClientRect();
    const tRects = doc ? targets.map(t => previewLayerNode(doc, t.id)?.getBoundingClientRect()) : [];
    const canMeasure = !!(hostRect && hostRect.width > 0 && hostRect.height > 0 && tRects.every(r => r && r.width > 0 && r.height > 0));
    if (canMeasure) {
      const cLeft = hostRect.left + (hostEl.clientLeft || 0), cTop = hostRect.top + (hostEl.clientTop || 0);
      const cW = hostEl.clientWidth || hostRect.width, cH = hostEl.clientHeight || hostRect.height;
      const minL = Math.min(...tRects.map(r => r.left));
      const minT = Math.min(...tRects.map(r => r.top));
      const maxR = Math.max(...tRects.map(r => r.right));
      const maxB = Math.max(...tRects.map(r => r.bottom));
      const boxW = Math.max(10, maxR - minL), boxH = Math.max(10, maxB - minT);
      const pos = {
        x: r2((minL - cLeft) / cW * 100),
        y: r2((minT - cTop) / cH * 100),
        w: Math.max(1, r2(boxW / cW * 100)),
        h: Math.round(boxH),
        r: 0,
      };
      grp = groupLayer({
        parent: commonParent, name: '그룹', layout: 'free', hMode: 'fixed', gClip: false,
        ar: Math.max(10, Math.min(300, Math.round(boxH / boxW * 100))),
        d: clone(pos), ...(v === 'm' ? { m: clone(pos), mobileIndependent: true } : {}),
        gc: '', ga: 0, bw: 0, bc: '', rad: 0, pad: [0, 0, 0, 0],
      });
      targets.forEach((t, i) => {
        const tr = tRects[i], prev = layerPos(t, v);
        const np = { x: r2((tr.left - minL) / boxW * 100), y: r2((tr.top - minT) / boxH * 100), w: Math.max(1, r2(tr.width / boxW * 100)), r: prev.r || 0, ...(prev.h ? { h: prev.h } : {}) };
        if (v === 'm') { t.m = np; t.mobileIndependent = true; if (!t.d) t.d = clone(np); }
        else { t.d = np; t.m = null; t.mobileIndependent = false; }
        t.parent = grp.id; t.anchor = '';
      });
    } else {
      const refH = v === 'm' ? 667 : 720;
      const boxes = targets.map(t => {
        const q = layerPos(t, v);
        const hPct = q.h ? (q.h / refH * 100) : 14;
        return { q, x2: (q.x || 0) + (q.w || 20), y2: (q.y || 0) + hPct };
      });
      const minX = Math.min(...boxes.map(b => b.q.x || 0)), minY = Math.min(...boxes.map(b => b.q.y || 0));
      const maxX = Math.max(...boxes.map(b => b.x2)), gw = Math.max(10, r2(maxX - minX));
      const gh = Math.max(10, r2(Math.max(...boxes.map(b => b.y2)) - minY));
      const ghPx = Math.max(24, Math.round(gh / 100 * refH));
      const pos = { x: r2(minX), y: r2(minY), w: gw, h: ghPx, r: 0 };
      grp = groupLayer({
        parent: commonParent, name: '그룹', layout: 'free', hMode: 'fixed', ar: Math.max(10, Math.min(300, Math.round(gh / gw * 100))), gClip: false,
        d: clone(pos), ...(v === 'm' ? { m: clone(pos), mobileIndependent: true } : {}),
        gc: '', ga: 0, bw: 0, bc: '', rad: 0, pad: [0, 0, 0, 0],
      });
      targets.forEach(t => {
        const q = layerPos(t, v);
        const np = { x: r2(((q.x || 0) - minX) / gw * 100), y: r2(((q.y || 0) - minY) / gh * 100), w: Math.max(1, r2((q.w || 20) / gw * 100)), r: q.r || 0, ...(q.h ? { h: q.h } : {}) };
        if (v === 'm') { t.m = np; t.mobileIndependent = true; if (!t.d) t.d = clone(np); }
        else { t.d = np; t.m = null; t.mobileIndependent = false; }
        t.parent = grp.id; t.anchor = '';
      });
    }
  }
  all.splice(Math.max(0, insertAt), 0, grp);
  S.sel = grp.id; S.multi = new Set([grp.id]);
  push(); UI.list(); UI.props(); syncLayerSelection();
  notice(`${targets.length}개 요소를 그룹으로 묶었어요.`);
}
function ungroupLayer(group) {
  if (!group || group.type !== 'group' || !S.draft?.layers) return;
  const all = S.draft.layers, idx = all.indexOf(group);
  if (idx < 0) return;
  const children = all.filter(x => x.parent === group.id);
  const v = S.view, gp = layerPos(group, v);
  const parentGroup = group.parent ? all.find(x => x.id === group.parent && x.type === 'group') : null;
  const inFlow = !!(parentGroup && parentGroup.layout && parentGroup.layout !== 'free');
  const r2 = n => Math.round(n * 100) / 100;
  const doc = fwin()?.document;
  const hostEl = !inFlow && doc ? (group.parent ? previewLayerNode(doc, group.parent)?.querySelector('.ly-group') : doc.getElementById('ct-stage')) : null;
  const hostRect = hostEl?.getBoundingClientRect();
  for (const ch of children) {
    if (!inFlow) {
      const chRect = doc && hostRect?.width && hostRect?.height ? previewLayerNode(doc, ch.id)?.getBoundingClientRect() : null;
      const cur = layerPos(ch, v);
      let np;
      if (chRect && chRect.width > 0 && chRect.height > 0) {
        const cLeft = hostRect.left + (hostEl.clientLeft || 0), cTop = hostRect.top + (hostEl.clientTop || 0);
        const cW = hostEl.clientWidth || hostRect.width, cH = hostEl.clientHeight || hostRect.height;
        np = { x: r2((chRect.left - cLeft) / cW * 100), y: r2((chRect.top - cTop) / cH * 100), w: Math.max(1, r2(chRect.width / cW * 100)), r: cur.r || 0, ...(cur.h ? { h: cur.h } : {}) };
      } else {
        const refH = v === 'm' ? 667 : 720, ghPct = gp.h ? gp.h / refH * 100 : (gp.w || 50) * (group.ar || 60) / 100;
        np = { x: r2((gp.x || 0) + (cur.x || 0) * (gp.w || 50) / 100), y: r2((gp.y || 0) + (cur.y || 0) * ghPct / 100), w: Math.max(1, r2((cur.w || 20) * (gp.w || 50) / 100)), r: cur.r || 0, ...(cur.h ? { h: cur.h } : {}) };
      }
      if (v === 'm') { ch.m = np; ch.mobileIndependent = true; }
      else { ch.d = np; ch.m = null; ch.mobileIndependent = false; }
    }
    ch.parent = group.parent || '';
  }
  all.splice(idx, 1);
  S.multi = new Set(children.map(c => c.id));
  S.sel = children[0]?.id || null;
  push(); UI.list(); UI.props(); syncLayerSelection();
  notice('그룹을 해제했어요.');
}
const CONVERTIBLE_TYPES = [
  ['text', 'T', '글자', () => textLayer('새 글자'), 'core'],
  ['button', '▭', '버튼', () => buttonLayer({}), 'core'],
  ['group', '▢', '그룹', () => groupLayer({ gc: S.draft?.colors?.ink || '#ffffff', bc: S.draft?.colors?.ink || '#ffffff' }), 'core'],
  ['recent', '≡', '최근 글', () => recentLayer({}), 'widget'],
  ['clock', '◷', '현재 시간', () => clockLayer({}), 'widget'],
  ['date', '◫', '날짜', () => dateLayer({}), 'widget'],
  ['calendar', '▦', '캘린더', () => calendarLayer({}), 'widget'],
  ['events', '≡', '오늘 일정', () => textLayer('', { type: 'widget', kind: 'events', name: '오늘 일정', size: 14 }), 'widget'],
  ['menu', '☰', '사이트 메뉴', () => menuLayer({}), 'widget'],
  ['dday', '⏳', 'D-day', () => ddayLayer({}), 'widget'],
  ['ticker', '⇆', '전광판', () => tickerLayer({}), 'widget'],
  ['shape', '◇', '구분선·도형', () => shapeLayer({}), 'widget'],
  ['music', '♪', '음악 미니', () => musicLayer({}), 'widget'],
  ['banner', '↗', '배너 전체 보기', () => bannerLayer({}), 'widget'],
  ['banner-list', '≡', '배너 목록', () => bannerListLayer(), 'widget'],
];
const DEFAULT_TYPE_NAMES = new Set(['글자', '새 글자', '버튼', '그룹', '이미지', '최근 글', '현재 시간', '날짜', '캘린더', '오늘 일정', '사이트 메뉴', 'D-day', '전광판', '구분선', '구분선·도형', '음악 미니', '배너 전체 보기', '배너 목록']);
const layerTypeKey = L => !L ? '' : L.type === 'widget' ? (L.kind || 'recent') : L.type;
const hasGroupChildren = L => !!(L && L.type === 'group' && S.draft?.layers?.some(c => c.parent === L.id));
const canConvertLayer = L => !!L && !L.card && !isLayerLocked(L) && !hasGroupChildren(L);
function buildConvertedLayer(layer, targetKey) {
  const entry = CONVERTIBLE_TYPES.find(([key]) => key === targetKey);
  if (!entry) return layer;
  const next = entry[3]();
  const customName = layer.name && !DEFAULT_TYPE_NAMES.has(layer.name) ? layer.name : '';
  next.id = layer.id;
  if (Object.prototype.hasOwnProperty.call(layer, 'parent') || layer.parent) next.parent = layer.parent || '';
  if (Object.prototype.hasOwnProperty.call(layer, 'cardSlot') && layer.cardSlot !== undefined) next.cardSlot = layer.cardSlot;
  next.locked = !!layer.locked;
  next.hidden = !!layer.hidden;
  next.d = layer.d ? { ...layer.d } : next.d;
  next.m = layer.m ? { ...layer.m } : null;
  next.mobileIndependent = !!layer.mobileIndependent;
  next.mHidden = !!layer.mHidden;
  next.deco = !!layer.deco;
  next.anchor = layer.anchor || '';
  next.grow = layer.grow || 0;
  next.maxW = layer.maxW || 0;
  next.opacity = layer.opacity ?? 100;
  next.anim = layer.anim || 'none';
  next.amp = layer.amp ?? 30;
  next.speed = layer.speed ?? 100;
  next.depth = layer.depth ?? 0;
  next.link = layer.link || '';
  next.openMode = layer.openMode || 'page';
  next.pad = Array.isArray(layer.pad) ? [...layer.pad] : [0, 0, 0, 0];
  next.bstyle = layer.bstyle || 'solid';
  next.bsides = Array.isArray(layer.bsides) ? [...layer.bsides] : null;
  next.shd = layer.shd || 0;
  next.shx = layer.shx || 0;
  next.shy = layer.shy || 0;
  next.shc = layer.shc || '';
  next.blur = layer.blur || 0;
  next.clip = layer.clip || '';
  next.clipSize = layer.clipSize ?? 18;
  if (customName) next.name = customName;
  if (targetKey === 'group') {
    if (layer.bgc) { next.gc = layer.bgc; next.ga = layer.bga ?? 100; }
    if (layer.bw > 0) { next.bw = layer.bw; next.bc = layer.bc || ''; }
    if (layer.rad > 0) next.rad = layer.rad;
    next.hMode = next.d?.h ? 'fixed' : 'ratio';
  } else {
    next.bw = layer.bw || 0;
    next.bc = layer.bc || '';
    next.rad = layer.rad || 0;
    if (layer.type === 'group') {
      if (layer.gc) { next.bgc = layer.gc; next.bga = layer.ga ?? 100; }
    } else {
      next.bgc = layer.bgc || '';
      next.bga = layer.bga ?? 100;
    }
    if (layer.type !== 'group' && layer.type !== 'image') {
      if (layer.size > 0) next.size = layer.size;
      next.ms = layer.ms || 0;
      next.color = layer.color || '';
      next.font = layer.font || '';
      if (layer.weight) next.weight = layer.weight;
      if (layer.align) next.align = layer.align;
      next.spacing = layer.spacing ?? 0;
      if (layer.lh) next.lh = layer.lh;
      next.glow = layer.glow || '';
      next.italic = !!layer.italic;
      next.vertical = !!layer.vertical;
      next.strokeW = layer.strokeW || 0;
      next.strokeC = layer.strokeC || '';
      next.skewX = layer.skewX || 0;
      next.binding = layer.binding || '';
      if (targetKey === 'text') next.text = layer.text || customName || '새 글자';
      else if (targetKey === 'button') next.text = layer.text || customName || '버튼';
      else if (targetKey === 'ticker') next.text = layer.text || '소식을 여기에 적어 주세요.';
      else if (targetKey === 'banner') next.text = layer.text || 'BANNER ↑';
      else next.text = layer.text || '';
    } else if (customName && ['text', 'button', 'ticker', 'banner'].includes(targetKey)) {
      next.text = customName;
    }
  }
  if (layer.mo && typeof layer.mo === 'object') {
    const nextMo = {};
    for (const [k, val] of Object.entries(layer.mo)) {
      const cloned = Array.isArray(val) ? [...val] : val;
      if (targetKey === 'group' && (k === 'bgc' || k === 'bga')) {
        nextMo[k === 'bgc' ? 'gc' : 'ga'] = cloned;
      } else if (layer.type === 'group' && targetKey !== 'group' && (k === 'gc' || k === 'ga')) {
        nextMo[k === 'gc' ? 'bgc' : 'bga'] = cloned;
      } else if (Object.prototype.hasOwnProperty.call(next, k) && !MOBILE_SHARED_KEYS.has(k)) {
        nextMo[k] = cloned;
      }
    }
    if (Object.keys(nextMo).length) next.mo = nextMo;
  }
  return next;
}
function convertLayersType(layers, targetKey) {
  const entry = CONVERTIBLE_TYPES.find(([key]) => key === targetKey);
  if (!entry || !S.draft?.layers) return false;
  const list = (Array.isArray(layers) ? layers : [layers]).filter(Boolean);
  if (list.length === 1 && hasGroupChildren(list[0])) {
    notice('안에 요소가 들어 있는 그룹은 먼저 그룹 해제한 뒤 변경해 주세요.', true);
    return false;
  }
  const targets = list.filter(L => canConvertLayer(L) && layerTypeKey(L) !== targetKey);
  if (!targets.length) return false;
  const targetSet = new Set(targets.map(x => x.id));
  for (let i = 0; i < S.draft.layers.length; i++) {
    if (targetSet.has(S.draft.layers[i].id)) S.draft.layers[i] = buildConvertedLayer(S.draft.layers[i], targetKey);
  }
  S.sel = targets[0].id;
  S.multi = new Set(list.map(x => x.id));
  push(); UI.list(); UI.props(); syncLayerSelection();
  notice(targets.length > 1 ? `${targets.length}개 요소를 “${entry[2]}”(으)로 변경했어요.` : `요소를 “${entry[2]}”(으)로 변경했어요.`);
  return true;
}
let closeLayerActions = () => {};
function openLayerActions(event, id) {
  const layer = S.draft?.layers.find(item => item.id === id)
    || dashboardElementLayers().find(item => item.id === id)
    || dashboardCardLayers().find(item => item.id === id);
  if (!layer || S.builtin) return;
  event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
  if (!selectedIds().includes(id)) {
    S.sel = id; S.multi = new Set([id]);
    UI.list(); UI.props(); syncLayerSelection();
  }
  closeLayerActions();
  const doc = event.target.ownerDocument, w = doc.defaultView;
  const menu = doc.createElement('div');
  menu.setAttribute('aria-label', layer.name + ' 메뉴');
  menu.style.cssText = 'position:fixed;inset:auto;margin:0;z-index:2147483647;padding:4px;min-width:128px;border:1px solid #aebbd0;border-radius:6px;background:#fff;color:#182849;box-shadow:0 5px 18px #18284930';
  const controller = new w.AbortController(), options = { capture: true, signal: controller.signal };
  closeLayerActions = () => { controller.abort(); menu.remove(); closeLayerActions = () => {}; };
  const duplicate = !layer.card ? () => duplicateLayer(layer) : () => duplicatePresetLayer(layer);
  const ids = selectedIds();
  const multiHit = ids.length >= 2 && ids.includes(id);
  const groupTargets = multiHit ? groupableSelection(ids) : [];
  const rawConvertTargets = multiHit ? ids.map(i => S.draft.layers.find(x => x.id === i)).filter(Boolean) : (!layer.card ? [layer] : []);
  const showConvert = rawConvertTargets.length > 0 && rawConvertTargets.some(L => !L.card && !isLayerLocked(L));
  const convertible = showConvert ? rawConvertTargets.filter(canConvertLayer) : [];
  const hasBlockedGroup = showConvert && rawConvertTargets.some(hasGroupChildren);
  let sub = null;
  const hideSub = () => { if (sub) { sub.remove(); sub = null; } };
  const openSub = trigger => {
    if (sub) return;
    const keys = new Set(convertible.map(layerTypeKey));
    const sameKey = keys.size === 1 ? [...keys][0] : '';
    sub = doc.createElement('div');
    sub.setAttribute('role', 'menu');
    sub.setAttribute('aria-label', '요소 변경');
    sub.style.cssText = 'position:fixed;inset:auto;margin:0;z-index:2147483647;padding:4px;min-width:154px;max-height:calc(100vh - 8px);overflow-y:auto;border:1px solid #aebbd0;border-radius:6px;background:#fff;color:#182849;box-shadow:0 5px 18px #18284930';
    let lastSection = '';
    for (const [key, icon, label, , section] of CONVERTIBLE_TYPES) {
      if (lastSection && lastSection !== section) {
        const sep = doc.createElement('div');
        sep.style.cssText = 'height:1px;margin:4px 6px;background:#e2e8f2';
        sub.append(sep);
      }
      lastSection = section;
      const isCurrent = sameKey === key;
      const opt = doc.createElement('button');
      opt.type = 'button';
      opt.disabled = isCurrent;
      opt.style.cssText = 'display:flex;align-items:center;gap:6px;width:100%;min-height:28px;padding:3px 10px;text-align:left;font:inherit;color:inherit;background:transparent;border:0;border-radius:4px;cursor:pointer';
      if (isCurrent) opt.style.opacity = '.48';
      const icSpan = doc.createElement('span');
      icSpan.textContent = icon;
      icSpan.style.cssText = 'width:16px;text-align:center;opacity:.75;flex:none';
      const txtSpan = doc.createElement('span');
      txtSpan.textContent = label;
      txtSpan.style.cssText = 'flex:1';
      opt.append(icSpan, txtSpan);
      if (isCurrent) {
        const mark = doc.createElement('span');
        mark.textContent = '✓';
        mark.style.cssText = 'margin-left:8px;font-weight:700';
        opt.append(mark);
      } else {
        opt.onpointerenter = () => { opt.style.backgroundColor = '#eaf0fa'; };
        opt.onpointerleave = () => { opt.style.backgroundColor = ''; };
        opt.onclick = e => {
          e.stopPropagation();
          closeLayerActions();
          convertLayersType(convertible, key);
        };
      }
      sub.append(opt);
    }
    menu.append(sub);
    const menuRect = menu.getBoundingClientRect();
    const trigRect = trigger.getBoundingClientRect();
    const subW = sub.offsetWidth, subH = sub.offsetHeight;
    let left = menuRect.right - 2;
    if (left + subW > w.innerWidth - 4) left = Math.max(4, menuRect.left - subW + 2);
    const top = Math.max(4, Math.min(trigRect.top - 4, w.innerHeight - subH - 4));
    sub.style.left = left + 'px';
    sub.style.top = top + 'px';
  };
  const actions = [
    ...(multiHit ? [[`그룹화 (${groupTargets.length}개)`, groupTargets.length >= 2 ? () => groupSelectedLayers(ids) : null, '잠기지 않은 커스텀 요소 2개 이상을 선택해야 그룹화할 수 있어요.']] : []),
    ...(!multiHit && !layer.card && layer.type === 'group' && !isLayerLocked(layer) ? [['그룹 해제', () => ungroupLayer(layer), '']] : []),
    ...(showConvert ? [['요소 변경', convertible.length ? 'submenu' : null, hasBlockedGroup ? '안에 요소가 들어 있는 그룹은 먼저 그룹 해제한 뒤 변경해 주세요.' : '잠기지 않은 커스텀 요소만 변경할 수 있어요.']] : []),
    ['복제', duplicate, '이 프리셋 항목은 개별 복제를 지원하지 않아요.'],
    ['삭제', () => deleteLayer(id), ''],
  ];
  for (const [label, action, tip] of actions) {
    const button = doc.createElement('button');
    button.type = 'button'; button.disabled = !action;
    if (action === 'submenu') {
      const txt = doc.createElement('span'); txt.textContent = label;
      const arr = doc.createElement('span'); arr.textContent = '▸'; arr.style.cssText = 'opacity:.7;margin-left:12px';
      button.append(txt, arr);
      button.setAttribute('aria-haspopup', 'menu');
      button.style.cssText = 'display:flex;align-items:center;justify-content:space-between;width:100%;min-height:30px;padding:3px 10px;text-align:left;font:inherit;color:inherit;background:transparent;border:0;cursor:pointer';
      button.onpointerenter = () => { button.style.backgroundColor = '#eaf0fa'; openSub(button); };
      button.onpointerleave = e => { if (!sub || !sub.contains(e.relatedTarget)) button.style.backgroundColor = ''; };
      button.onclick = e => { e.stopPropagation(); openSub(button); };
    } else {
      button.textContent = label;
      if (!action && tip) button.title = tip;
      button.style.cssText = 'display:block;width:100%;min-height:30px;padding:3px 10px;text-align:left;font:inherit;color:inherit;background:transparent;border:0;cursor:pointer';
      if (action) {
        button.onpointerenter = () => { hideSub(); button.style.backgroundColor = '#eaf0fa'; };
        button.onpointerleave = () => { button.style.backgroundColor = ''; };
        button.onclick = () => { closeLayerActions(); action(); };
      } else {
        button.onpointerenter = hideSub;
        button.style.opacity = '.45';
      }
    }
    menu.append(button);
  }
  doc.documentElement.append(menu);
  menu.style.left = Math.max(0, Math.min(event.clientX, w.innerWidth - menu.offsetWidth - 4)) + 'px';
  menu.style.top = Math.max(0, Math.min(event.clientY, w.innerHeight - menu.offsetHeight - 4)) + 'px';
  w.addEventListener('pointerdown', e => { if (!menu.contains(e.target)) closeLayerActions(); }, options);
  w.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeLayerActions(); } }, options);
  w.addEventListener('blur', closeLayerActions, { signal: controller.signal });
  w.addEventListener('scroll', closeLayerActions, { passive: true, signal: controller.signal });
  doc.querySelector?.('.tm-panes')?.addEventListener('scroll', closeLayerActions, { passive: true, signal: controller.signal });
  menu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
}
addEventListener('keydown', e => {
  if (e.key !== 'Delete' && e.key !== 'Backspace') return;
  if (e.target.closest?.('input,textarea,select,[contenteditable]')) return;
  if (S.sel && !S.builtin) { e.preventDefault(); deleteLayer(S.sel); }
});
function onChange(id, view, q) {
  const L = S.draft.layers.find(x => x.id === id); if (!L || isLayerLocked(L)) return;
  if (view === 'm') L.mobileIndependent = true;
  L[view] = q; push(); if (S.sel === id) UI.props();
}
function reorderLayer(id, targetId, after) {
  const L = S.draft.layers, src = L.find(x => x.id === id), dst = L.find(x => x.id === targetId);
  if (!src || !dst || src === dst || src.parent !== dst.parent) return;
  L.splice(L.indexOf(src), 1);
  const idx = L.indexOf(dst) + (after ? 1 : 0);
  L.splice(idx, 0, src);
  S.sel = id; push(); UI.list(); UI.props();
}
function detachLayerToRoot(id, view, q) {
  const L = S.draft.layers.find(x => x.id === id);
  if (!L || isLayerLocked(L)) return;
  L.parent = '';
  L[view] = q;
  if (view === 'm') L.mobileIndependent = true;
  S.sel = id; push(); UI.list(); UI.props();
}
const selectedIds = () => S.multi.has(S.sel) ? [...S.multi] : S.sel ? [S.sel] : [];
function previewLayerNode(doc, id) {
  if (id.startsWith('dash-el-')) return doc.querySelector(`[data-dash-id="${id}"]`);
  if (id.startsWith('dash-')) return doc.querySelector(`[data-card="${id.slice(5)}"]`);
  return doc.querySelector(`.ly[data-id="${id}"]`);
}
function applyBulkLayerSize(chosen, width, height) {
  const w = fwin();
  if (!w?.document) return;
  const setWidth = Number.isFinite(width), setHeight = Number.isFinite(height);
  if (!setWidth && !setHeight) return;
  const view = S.view;
  const targets = chosen.filter(item => !isLayerLocked(item)).flatMap(item => {
    const node = previewLayerNode(w.document, item.id);
    return node?.getClientRects().length ? [{ item, node }] : [];
  });
  if (!targets.length) return notice('크기를 조정할 수 있는 요소가 미리보기에 없어요.');
  const frameCards = targets.some(({ item }) => S.draft.frame && item.card && !item.element)
    ? w.WakkuDashboard?.layout() : null;
  const grid = frameCards && w.document.querySelector('.home-grid');
  const selectedNodes = new Set(targets.map(({ node }) => node));
  for (const { item, node } of targets) {
    const card = !item.element && frameCards?.[item.card];
    const next = { ...(card || (item.card ? dashboardItemPos(item.id, view) : layerPos(item, view))) };
    if (setWidth) {
      const parent = card ? grid : node.hasAttribute('data-preset-loose')
        ? node.closest('.preset-loose-stage')
        : w.getComputedStyle(node).position === 'absolute' ? node.offsetParent : node.parentElement;
      const selectedParent = parent?.closest('.ly[data-id],[data-card],[data-dash-id]');
      const parentWidth = selectedNodes.has(selectedParent)
        ? width * (parent.clientWidth || selectedParent.offsetWidth) / Math.max(1, selectedParent.offsetWidth)
        : parent?.clientWidth;
      const basis = Number(node.dataset.imageWidthBasis) || parentWidth || node.offsetWidth || 1;
      next.w = Math.max(.01, Math.round(width / basis * 10000) / 100);
      if (item.card && !card) next.sizedWidth = true;
    }
    if (setHeight) next.h = height;
    if (card) frameCards[item.card] = next;
    else if (item.card) setDashboardItemPosition(item.id, view, next);
    else {
      item[view] = next;
      if (view === 'm') item.mobileIndependent = true;
    }
  }
  if (frameCards) setFrameLayout(view, frameCards);
  else push();
}
function paintMultiSelection(w = fwin()) {
  const doc = w?.document;
  if (!doc?.body) return;
  const ids = selectedIds();
  const single = ids.length === 1 && [...dashboardElementLayers(), ...dashboardCardLayers()].find(item => item.id === ids[0] && !isLayerLocked(item));
  let marks = doc.getElementById('wakku-multi-selection');
  if (ids.length < 2 && !single) { marks?.remove(); return; }
  if (!marks) {
    marks = doc.createElement('div');
    marks.id = 'wakku-multi-selection';
    marks.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
    const outlines = doc.createElement('div');
    outlines.setAttribute('aria-hidden', 'true');
    const handle = doc.createElement('button');
    handle.type = 'button';
    handle.title = '선택 영역 크기 조절';
    handle.setAttribute('aria-label', handle.title);
    handle.style.cssText = 'position:absolute;width:16px;height:16px;padding:0;border:2px solid white;border-radius:3px;background:#367eca;pointer-events:auto;touch-action:none;cursor:nwse-resize';
    handle.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      startSelectionDrag(e, S.sel, handle, w, true);
    });
    const rotate = doc.createElement('button');
    rotate.type = 'button'; rotate.title = '끌어서 회전 (Shift: 15°)';
    rotate.setAttribute('aria-label', rotate.title); rotate.textContent = '↻';
    rotate.style.cssText = 'position:absolute;width:22px;height:22px;padding:0;border:2px solid white;border-radius:50%;background:#367eca;color:white;pointer-events:auto;touch-action:none;cursor:grab;font:14px/1 sans-serif';
    rotate.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      startPresetRotation(e, S.sel, rotate, w);
    });
    marks.append(outlines, handle, rotate);
    doc.documentElement.append(marks);
  }
  const rects = ids.map(id => previewLayerNode(doc, id)?.getBoundingClientRect()).filter(rect => rect?.width && rect.height);
  const [outlines, handle, rotate] = marks.children;
  outlines.replaceChildren(...rects.map(rect => {
    const mark = doc.createElement('div');
    mark.style.cssText = `position:absolute;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;border:1px dashed #68b0ff;box-shadow:inset 0 0 0 1px #0c244b8c`;
    return mark;
  }));
  handle.hidden = rects.length < (single?.element ? 1 : 2);
  if (!handle.hidden) {
    handle.style.left = Math.max(0, Math.min(w.innerWidth - 16, Math.max(...rects.map(rect => rect.right)) - 5)) + 'px';
    handle.style.top = Math.max(0, Math.min(w.innerHeight - 16, Math.max(...rects.map(rect => rect.bottom)) - 5)) + 'px';
  }
  rotate.hidden = !single || !rects.length;
  if (!rotate.hidden) {
    const rect = rects[0];
    rotate.style.left = Math.max(0, Math.min(w.innerWidth - 22, rect.left + rect.width / 2 - 11)) + 'px';
    rotate.style.top = Math.max(0, Math.min(w.innerHeight - 22, rect.top - 26)) + 'px';
  }
}
function startPresetRotation(event, id, handle, w) {
  const item = [...dashboardElementLayers(), ...dashboardCardLayers()].find(layer => layer.id === id);
  const node = previewLayerNode(w.document, id), api = w.WakkuDashboard;
  if (!item || !node || !api || isLayerLocked(item)) return;
  const cards = S.draft.frame && !item.element ? api.layout() : null;
  const view = S.view, start = cards?.[item.card] || dashboardItemPos(id, view);
  const rect = node.getBoundingClientRect(), cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
  const angle = e => Math.atan2(e.clientY - cy, e.clientX - cx) * 180 / Math.PI;
  const initial = angle(event);
  let next;
  const move = e => {
    if (e.pointerId !== event.pointerId) return;
    const degrees = (start.r || 0) + angle(e) - initial;
    const snap = e.shiftKey ? 15 : 1;
    next = { ...start, r: ((Math.round(degrees / snap) * snap + 540) % 360) - 180 };
    if (cards) api.previewLayout({ ...cards, [item.card]: next });
    else api.previewPosition(id, next);
    paintMultiSelection(w);
  };
  const end = e => {
    if (e.pointerId !== event.pointerId) return;
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', end);
    handle.removeEventListener('lostpointercapture', end);
    if (!next) return;
    if (e.type !== 'pointerup') { preview(); return; }
    if (cards) setFrameLayout(view, { ...cards, [item.card]: next });
    else { setDashboardItemPosition(id, view, next); push(); UI.props(); }
  };
  handle.setPointerCapture(event.pointerId);
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', end);
  handle.addEventListener('lostpointercapture', end);
}
function startSelectionDrag(event, id, source, w, resize = false) {
  const ids = selectedIds();
  const singleResize = ids.length === 1 && resize && id.startsWith('dash-el-');
  if ((ids.length < 2 && !singleResize) || !ids.includes(id)) return false;
  const items = [...S.draft.layers, ...dashboardCardLayers(), ...dashboardElementLayers()];
  const candidates = ids.flatMap(key => {
    const item = items.find(layer => layer.id === key);
    const node = previewLayerNode(w.document, key);
    return item && node?.getBoundingClientRect().width && (singleResize || !item.fixed || dashboardItemData(key).detached) && !isLayerLocked(item) ? [{ item, node }] : [];
  });
  const roots = candidates.filter(({ node }) => !candidates.some(other => other.node !== node && other.node.contains(node)));
  if (!roots.length) return true;
  const view = S.view, api = w.WakkuDashboard, renderer = w.NHRender;
  const grid = w.document.querySelector('.home-grid');
  const cards = S.draft.frame && roots.some(({ item }) => item.card && !item.element) ? api?.layout() : null;
  const targets = roots.flatMap(({ item, node }) => {
    const cardPos = item.element ? null : cards?.[item.card];
    const pos = cardPos || (item.card ? dashboardItemPos(item.id, view) : layerPos(item, view));
    if (!pos) return [];
    const bounds = cardPos ? grid : node.matches('[data-preset-loose]') ? node.closest('.preset-loose-stage')
      : !item.card || node.matches('[data-shape-part]') ? node.parentElement : node;
    if (!bounds) return [];
    const rect = node.getBoundingClientRect();
    const containingBlock = w.getComputedStyle(node).position === 'absolute' ? node.offsetParent : node.parentElement;
    const sizeBasis = containingBlock?.clientWidth || rect.width;
    const resizeWidth = node.hasAttribute('data-preset-loose') ? bounds.clientWidth || sizeBasis : sizeBasis;
    return [{ item, pos, cardPos, rect, resizeWidth, layoutWidth: node.offsetWidth || rect.width, layoutHeight: node.offsetHeight || rect.height, width: Math.max(1, Number(node.dataset.imageMoveWidth) || bounds.offsetWidth || rect.width), height: Math.max(1, Number(node.dataset.imageMoveHeight) || bounds.offsetHeight || rect.height), next: null }];
  });
  if (!targets.length) return true;
  const snap = resize ? null : w.WakkuStudioGridSnap?.(source, candidates.map(target => target.node));
  const left = Math.min(...targets.map(t => t.rect.left)), top = Math.min(...targets.map(t => t.rect.top));
  const width = Math.max(1, Math.max(...targets.map(t => t.rect.right)) - left);
  const height = Math.max(1, Math.max(...targets.map(t => t.rect.bottom)) - top);
  let moved = false;
  const move = evt => {
    if (evt.pointerId !== event.pointerId) return;
    const delta = [evt.clientX - event.clientX, evt.clientY - event.clientY];
    if (!moved && Math.hypot(...delta) < 3) return;
    moved = true;
    const [dx, dy] = snap ? snap(...delta) : delta;
    let ratio = resize ? 1 + (dx * width + dy * height) / (width * width + height * height) : 1;
    if (resize && w.WakkuStudioResizeSnap) ratio = snapResizeRatio(left + width, top + height, width, height, ratio);
    ratio = Math.max(.01, ratio);
    for (const target of targets) {
      const { item, pos, cardPos, rect, width, height } = target;
      const anc = !item.card ? (view === 'm' && item.mo?.anchor !== undefined ? item.mo.anchor : item.anchor) || '' : '';
      const xSign = anc === 'top-right' || anc === 'bottom-right' ? -1 : 1;
      const ySign = anc === 'bottom-left' || anc === 'bottom-right' ? -1 : 1;
      const moveX = resize ? (anc === 'top-right' || anc === 'bottom-right' ? (left + width - rect.right) * (ratio - 1) : (rect.left - left) * (ratio - 1)) : xSign * dx;
      const moveY = resize ? (anc === 'bottom-left' || anc === 'bottom-right' ? (top + height - rect.bottom) * (ratio - 1) : (rect.top - top) * (ratio - 1)) : ySign * dy;
      target.next = { ...pos, x: pos.x + moveX / width * 100, y: pos.y + (cardPos ? moveY : moveY / height * 100) };
      if (singleResize) {
        const snapEdge = w.WakkuStudioResizeSnap;
        const dw = snapEdge ? snapEdge(rect.right, dx) : dx;
        const dh = snapEdge ? snapEdge(rect.bottom, dy) : dy;
        target.next.w = Math.max(.01, (target.layoutWidth + dw) / target.resizeWidth * 100);
        target.next.h = Math.max(1, Math.round(target.layoutHeight + dh));
        target.next.sizedWidth = true;
      } else if (resize) {
        target.next.w = Math.max(.01, pos.w * ratio);
        if (cardPos) target.next.h = Math.max(1, pos.h * ratio);
        else if (item.card) target.next.sizedWidth = true;
        else if (pos.h > 0) target.next.h = Math.max(24, Math.round(pos.h * ratio));
      }
      if (!cardPos) {
        if (item.card) api?.previewPosition?.(item.id, target.next);
        else renderer?.previewPosition?.(item.id, target.next);
      }
    }
    if (cards) api.previewLayout({ ...cards, ...Object.fromEntries(targets.filter(t => t.cardPos).map(t => [t.item.card, t.next])) });
    paintMultiSelection(w);
  };
  const end = evt => {
    if (evt.pointerId !== event.pointerId) return;
    source.removeEventListener('pointermove', move);
    source.removeEventListener('pointerup', end);
    source.removeEventListener('lostpointercapture', end);
    if (!moved) return;
    if (evt.type !== 'pointerup') { preview(); return; }
    for (const { item, cardPos, next } of targets) {
      if (cardPos) cards[item.card] = next;
      else if (item.card) setDashboardItemPosition(item.id, view, next);
      else { item[view] = next; if (view === 'm') item.mobileIndependent = true; }
    }
    if (cards) setFrameLayout(view, cards);
    else { push(); UI.props(); }
  };
  source.setPointerCapture(event.pointerId);
  source.addEventListener('pointermove', move);
  source.addEventListener('pointerup', end);
  source.addEventListener('lostpointercapture', end);
  return true;
}
function syncLayerSelection(w = fwin()) {
  const ids = selectedIds();
  w?.WakkuDashboard?.select(S.sel, ids);
  w?.NHRender?.setSelection?.(ids, S.sel);
  paintMultiSelection(w);
}
function selectLayer(id, fromPreview = false, extend = false, keep = false) {
  if (extend && id) {
    S.multi = new Set(selectedIds());
    if (S.multi.has(id)) { S.multi.delete(id); id = [...S.multi].at(-1) || null; }
    else S.multi.add(id);
  } else if (!keep || !S.multi.has(id)) S.multi = new Set(id ? [id] : []);
  S.sel = id;
  if (fromPreview && id?.startsWith('dash-el-')) {
    const elements = dashboardElementLayers(), layer = elements.find(item => item.id === id);
    if (layer) {
      folded.delete('dash-' + layer.card);
      for (let parent = layer.parentElement; parent; parent = elements.find(item => item.element === parent)?.parentElement) {
        folded.delete('dash-el-' + parent);
      }
    }
  }
  UI.list(); UI.props();
  if (id) UI.show('layers');
  syncLayerSelection();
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
  bindPreviewInput(w);
  syncPreviewInput(w);
  for (const t of ['pointerdown', 'pointerup', 'click', 'auxclick']) w.addEventListener(t, jumpToEditor, true);
  clearInterval(frameReadyTimer);
  w.addEventListener('beforeunload', () => previewLoading(), { once: true });
  w.addEventListener('keydown', historyKey);
  w.addEventListener('keydown', layerClipboardKey);
  w.addEventListener('keydown', e => {
    if (S.builtin || !S.sel?.startsWith('dash-') || !['Delete', 'Backspace'].includes(e.key)) return;
    if (e.target.closest?.('input,textarea,select,[contenteditable]')) return;
    e.preventDefault(); e.stopImmediatePropagation(); deleteLayer(S.sel);
  }, true);
  w.WakkuThemeLock = true;
  let rendered = false;
  frameReadyTimer = setInterval(() => {
    if (token !== frameLoad) return;
    const doc = w.document;
    if (!w.WakkuTheme || !doc.documentElement.classList.contains('site-ready')) return;
    if ((!S.builtin || isBuiltinV2()) && doc.getElementById('ct-stage') && !w.NHRender) return;
    if (S.draft?.dashboard && doc.querySelector('#dashboard-container, .frame-home') && !w.WakkuDashboard) return;
    if (!rendered) {
      rendered = true;
      syncEditorGrid(w);
      w.WakkuStudioDragSelection = (event, id, source, resize) => startSelectionDrag(event, id, source, w, resize);
      w.addEventListener('resize', () => paintMultiSelection(w));
      w.addEventListener('scroll', () => paintMultiSelection(w), { passive: true });
      if (S.builtin && !S.draft) { if (S.builtin === 'c' && S.dirty && S.bg) w.WakkuBg?.apply(S.bg, true); }
      else preview();
    }
    if (token !== frameLoad || doc.documentElement.classList.contains('theme-loading')) return;
    clearInterval(frameReadyTimer);
    requestAnimationFrame(() => requestAnimationFrame(() => previewLoaded(token)));
  }, 50);
};
let previewView = 'd';
function fit() {
  const [W, H] = previewView === 'm' ? [375, 667] : [innerWidth, innerHeight];
  const framed = S.draft?.frame || S.draft?.dashboard || S.draft?.layout === 'dashboard' || BUILTIN[S.builtin]?.frame || S.builtin === 'd';
  const nextView = (framed ? W <= 740 : W < 700) ? 'm' : 'd';
  const changed = S.view !== nextView;
  S.view = nextView;
  const wrap = $('tm-wrap'), vp = $('tm-viewport'), tab = $('tm-mp-tab'), mini = $('tm-mp-mini');
  const showPlayer = playerPaneActive && playerPreviewOpen;
  const showMini = !showPlayer && editorMusicOn && previewView === 'm';
  const showTab = !showPlayer && editorMusicOn && previewView !== 'm';
  const miniH = showMini ? MUSIC_PREVIEW_MINI_H : 0;
  const s = Math.min(1, wrap.clientWidth / W, wrap.clientHeight / H);
  Object.assign((vp || frame).style, { width: W + 'px', height: H + 'px', transform: `scale(${s})`, left: (wrap.clientWidth - W * s) / 2 + 'px', top: (wrap.clientHeight - H * s) / 2 + 'px' });
  if (vp) Object.assign(frame.style, { width: W + 'px', height: (H - miniH) + 'px', transform: '', left: '0', top: '0' });
  if (tab) tab.hidden = !showTab;
  if (mini) mini.hidden = !showMini;
  if (playerWindow) {
    playerWindow.dataset.view = previewView;
    playerWindow.hidden = !showPlayer;
    if (showPlayer && !playerPreview.hasAttribute('src')) playerPreview.src = '../index.php?music_preview=1';
  }
  $('tm-editor-music')?.setAttribute('aria-pressed', String(playerPaneActive ? showPlayer : editorMusicOn));
  syncMusicPreview();
  if (changed) { UI.props(); if (!S.builtin && S.draft) UI.global(); }
}
addEventListener('resize', fit);
function setView(v) {
  previewView = v; fit();
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
  if (S.draft && !S.builtin) { cancelAnimationFrame(raf); raf = requestAnimationFrame(preview); }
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
function legacyThemeKind(d) {
  if (!d || d.homeMode === 'layers') return null;
  if (d.frame) return 'frame';
  if (d.dashboard) return 'dashboard';
  if (d.layout === 'dashboard' && !(Array.isArray(d.layers) && d.layers.length)) return 'dashboard';
  return 'canvas';
}
function normalizeLegacyLayer(L, isRoot) {
  const merged = { ...boxDefaults, ...clone(L) };
  merged.pad = Array.isArray(L.pad) && L.pad.length === 4 ? L.pad.map(v => Number(v) || 0) : [0, 0, 0, 0];
  merged.bga = L.bga ?? 100;
  if (merged.type !== 'group' && merged.bgc && merged.kind !== 'shape' && merged.kind !== 'button' && merged.pad.every(v => !v)) {
    const fs = Number(merged.size) || 16;
    merged.pad = [Math.round(fs * 0.3), Math.round(fs * 0.55), Math.round(fs * 0.3), Math.round(fs * 0.55)];
  }
  if (merged.bw > 0 && !merged.bc && !Array.isArray(merged.bsides) && !['accent', 'surface', 'muted'].includes(merged.gs)) {
    merged.bw = 0;
  }
  if (merged.type === 'group') {
    Object.assign(merged, {
      groupShape: L.groupShape || '', ar: L.ar ?? 60, gc: L.gc || '', gc2: L.gc2 || '', gang: L.gang ?? 135,
      ga: L.ga ?? 100, gfit: L.gfit || 'cover', gimg: L.gimg || '', gs: L.gs || '',
      layout: L.layout || 'free', hMode: L.hMode || 'ratio', gClip: typeof L.gClip === 'boolean' ? L.gClip : null, gap: L.gap ?? 12,
      gAlign: L.gAlign || 'stretch', gJustify: L.gJustify || 'start', gWrap: !!L.gWrap,
      cols: L.cols || 2, colTemplate: L.colTemplate || '', mStack: L.mStack !== false, winTitle: L.winTitle || '',
    });
  }
  if (isRoot) {
    merged.mobileIndependent = true;
    if (!merged.m || typeof merged.m !== 'object') merged.m = clone(merged.d);
  } else if (merged.m && typeof merged.m === 'object') {
    merged.mobileIndependent = true;
  }
  if (Number(merged.ms) > 0) {
    merged.mo = { ...(merged.mo && typeof merged.mo === 'object' ? merged.mo : {}), size: Number(merged.ms) };
    merged.ms = 0;
  }
  return merged;
}
function migrateLegacyTheme(src) {
  const kind = legacyThemeKind(src);
  if (!kind) return clone(src);
  if (kind === 'canvas') {
    const next = clone(src);
    next.homeMode = 'layers';
    next.dashboard = null;
    next.layers = (next.layers || []).map(L => normalizeLegacyLayer(L, !L.parent));
    return next;
  }
  const key = src.frame || 'd';
  const built = window.WakkuThemePresets?.build(key, 'v1');
  if (!built) return { ...clone(src), homeMode: 'layers' };
  const next = clone(built.data);
  if (src.bg && typeof src.bg === 'object') {
    const hasCustomBg = !!(src.bg.grad || (src.bg.color && (src.bg.color.toLowerCase() !== '#f2f1ed' || next.bg.color.toLowerCase() === '#f2f1ed')));
    for (const k of ['image', 'fit', 'dim', 'bw', 'bh', 'px', 'py', 'zoom', 'module', 'opts', 'grid', 'gridOp']) {
      if (src.bg[k] !== undefined && !(k === 'grid' && src.bg[k] === null)) next.bg[k] = clone(src.bg[k]);
    }
    if (hasCustomBg) {
      if (src.bg.color) next.bg.color = src.bg.color;
      if (src.bg.grad !== undefined) next.bg.grad = src.bg.grad;
      if (src.bg.angle !== undefined) next.bg.angle = src.bg.angle;
    }
  }
  next.colors = { ...next.colors };
  for (const [k, v] of Object.entries(src.colors || {})) {
    if (v === '' || v === undefined || v === null) continue;
    if (k === 'logoHeight' && !v) continue;
    if (k === 'navBgOpacity' && v === 100 && !src.colors.navBg) continue;
    next.colors[k] = v;
  }
  if (src.font) next.font = src.font;
  if (src.nav !== undefined) next.nav = src.nav;
  if (Array.isArray(src.fx)) next.fx = clone(src.fx);
  if (src.page && typeof src.page === 'object') next.page = clone(src.page);

  const dash = src.dashboard && typeof src.dashboard === 'object' ? src.dashboard : {};
  const els = dash.elements && typeof dash.elements === 'object' ? dash.elements : {};
  const explicitColorIds = new Set();
  const explicitTextIds = new Set();
  const matchers = {
    'clock-time': L => L.kind === 'clock',
    'clock-greeting': L => L.name === '인사말',
    'clock-subtitle': L => L.name === '사이트 부제',
    'sidebar-mark': L => L.name === '이니셜',
    'sidebar-name': L => L.name === '사이트 이름',
    'sidebar-menu': L => L.kind === 'menu',
    'intro-label': L => /소개 (제목|라벨|머리말)/.test(L.name),
    'intro-title': key === 'd' ? (L => L.name === '소개 라벨') : (L => L.type === 'text' && L.binding === 'site.title' && L.name !== '명패 제목 (세로)'),
    'intro-body': L => /(소개 문구|소개 본문|띠지 본문|소개 리드문)/.test(L.name),
    'intro-link': L => L.kind === 'button',
    'intro-mark': L => L.name === '프로필 이니셜',
    'music-label': L => /음악 (제목|라벨)/.test(L.name),
    'music-title': L => L.kind === 'music',
    'recent-label': L => /^(최근 글 제목|목차 제목|최근 글 라벨)$/.test(L.name),
    'recent-title': L => /^(최근 글 제목|목차 제목|최근 글 라벨)$/.test(L.name),
    'recent-feed': L => L.kind === 'recent',
    'date-label': L => /오늘 (제목|라벨)/.test(L.name),
    'date-today': L => L.kind === 'date',
    'date-events': L => L.kind === 'events',
    'date-badge': L => L.name === '날짜 도형 그룹',
    'banners-label': L => /배너 (제목|라벨)/.test(L.name),
    'banners-title': L => /배너 (제목|라벨)/.test(L.name),
    'banners-list': L => L.kind === 'banner-list',
    'banners-open': L => L.kind === 'banner',
    'kv-presents': L => /머리말 \(왼쪽 위\)/.test(L.name),
    'kv-copywrap': L => L.name === '세로 캐치프레이즈 그룹',
    'kv-copy': L => L.name === '세로 캐치프레이즈',
    'kv-sub': L => L.name === '세로 부제',
    'kv-kicker': L => /타이틀 머리말/.test(L.name),
    'kv-en': L => L.name === '영문 부제',
    'kv-credit': L => /크레딧/.test(L.name),
    'mag-issue': L => /호수 · 계절/.test(L.name),
    'mag-cover': L => L.name === '표지 헤드라인',
    'obi-plaque': L => L.name === '권수 명패 그룹',
    'obi-title': L => L.name === '명패 제목 (세로)',
    'obi-author': L => L.name === '명패 지은이',
    'obi-vol-group': L => L.name === '권수 도형 그룹',
    'obi-vol': L => L.name === '권수 숫자',
    'obi-vol-unit': L => L.name === '권수 단위',
    'obi-kicker': L => /띠지 머리말/.test(L.name),
    'obi-catch': L => L.name === '띠지 큰 문구',
    'obi-isbn': L => L.name === 'ISBN' || /바코드 아래/.test(L.name),
    'hud-kicker': L => /에피소드 문구/.test(L.name),
    'hud-tickerbar': L => L.name === '아래 흐르는 띠 그룹',
    'hud-ticker': L => L.kind === 'ticker',
    'grid-sub': L => L.name === '세로 부제',
  };
  const applyOv = (L, ov, opts = {}) => {
    if (!ov || typeof ov !== 'object') return;
    if (!opts.skipHide && (ov.hidden || ov.deleted)) L.hidden = true;
    if (!opts.skipText && typeof ov.text === 'string') { L.text = ov.text; explicitTextIds.add(L.id); }
    if (Number(ov.size) > 0) L.size = Number(ov.size);
    if (Number(ov.ms) > 0) {
      L.mo = { ...(L.mo && typeof L.mo === 'object' ? L.mo : {}), size: Number(ov.ms) };
      L.ms = 0;
    }
    if (Number(ov.weight) > 0) L.weight = Number(ov.weight);
    if (typeof ov.spacing === 'number' && ov.spacing !== 0) L.spacing = ov.spacing;
    if (typeof ov.opacity === 'number' && ov.opacity < 100) L.opacity = ov.opacity;
    if (typeof ov.italic === 'boolean') L.italic = ov.italic;
    for (const k of ['color', 'font', 'align', 'link', 'groupShape']) {
      if (typeof ov[k] === 'string' && ov[k] !== '') {
        L[k] = ov[k];
        if (k === 'color') explicitColorIds.add(L.id);
      }
    }
    if (typeof ov.bgc === 'string' && ov.bgc !== '') {
      L.bgc = ov.bgc;
      if (L.type === 'group') { L.gc = ov.bgc; L.ga = 100; }
    }
    if (ov.openMode === 'popup') L.openMode = 'popup';
    else if (ov.openMode === 'page' && ov.link) L.openMode = 'page';
    if (ov.anim && ov.anim !== 'none') {
      L.anim = ov.anim;
      if (ov.amp !== undefined) L.amp = ov.amp;
      if (ov.speed !== undefined) L.speed = ov.speed;
    }
    if (typeof ov.depth === 'number' && ov.depth !== 0) L.depth = ov.depth;
    if (L.kind === 'recent') {
      if (Number(ov.rows) > 0) L.rows = Number(ov.rows);
      if (ov.board === false) L.board = false;
      if (ov.date === false) L.date = false;
    } else if (L.kind === 'date') {
      if (ov.fmt) L.dateFmt = ov.fmt;
    } else if (L.kind === 'clock') {
      if (ov.fmt) L.fmt = ov.fmt;
      if (ov.sec === true) L.sec = true;
    } else if (L.kind === 'banner-list') {
      if (Number(ov.rows) > 0) L.bannerCount = Number(ov.rows);
      if (Number(ov.bannerLines) > 0) L.bannerLines = Number(ov.bannerLines);
      if (ov.bannerOwn === true) L.bannerOwn = true;
    } else if (L.kind === 'events') {
      if (Number(ov.eventLimit) > 0) L.eventLimit = Number(ov.eventLimit);
      if (ov.eventLayout) L.eventLayout = ov.eventLayout;
      if (ov.eventStyle) L.eventStyle = ov.eventStyle;
      if (ov.eventTime === false) L.eventTime = false;
    }
    if (!opts.skipPos && ov.detached && (ov.floating?.d || ov.floating?.m)) {
      const fd = ov.floating.d || ov.floating.m;
      L.parent = ''; L.anchor = '';
      L.d = { x: fd.x, y: fd.y, w: fd.w, r: fd.r || 0, ...(fd.h ? { h: fd.h } : {}) };
      if (ov.floating.m) {
        const fm = ov.floating.m;
        L.m = { x: fm.x, y: fm.y, w: fm.w, r: fm.r || 0, ...(fm.h ? { h: fm.h } : {}) };
        L.mobileIndependent = true;
      }
    } else if (!opts.skipPos && !ov.detached && ov.d) {
      if (ov.d.r) L.d.r = ov.d.r;
      if (!L.parent && (ov.d.x || ov.d.y)) L.d.x = +(L.d.x + ov.d.x * (L.d.w || 20) / 100).toFixed(2);
    }
  };
  for (const [elKey, ov] of Object.entries(els)) {
    if (elKey === 'hud-badge') {
      const badgeGroup = next.layers.find(L => L.name === '왼쪽 위 배지');
      const badgeText = next.layers.find(L => L.name === '배지 글자');
      if (badgeGroup) applyOv(badgeGroup, ov, { skipText: true });
      if (badgeText) applyOv(badgeText, ov, { skipHide: true, skipPos: true });
      continue;
    }
    const fn = matchers[elKey];
    if (!fn) continue;
    const opt = elKey === 'music-title' ? { skipHide: true, skipText: true } : {};
    for (const L of next.layers) if (fn(L)) applyOv(L, ov, opt);
  }
  const mt = els['music-title'], mc = els['music-controls'];
  if ((mt?.hidden || mt?.deleted) && (mc?.hidden || mc?.deleted)) {
    for (const L of next.layers) if (L.kind === 'music') L.hidden = true;
  }
  const bm = els['date-badge-month'], bw = els['date-badge-weekday'];
  if ((bm?.hidden || bm?.deleted) && (bw?.hidden || bw?.deleted)) {
    for (const L of next.layers) if (L.kind === 'date') L.dateSub = false;
  }
  const cardMatchers = {
    sidebar: L => L.type === 'group' && /사이드바/.test(L.name),
    clock: L => L.type === 'group' && /시계/.test(L.name),
    music: L => L.type === 'group' && /음악 (칸|창|카드|HUD 바)/.test(L.name),
    intro: L => L.type === 'group' && /(소개 (그룹|칸|창|카드|타이틀|리본)|1단 · 소개|줄거리|표지 소개|띠지 캐치|열린 소개|포스터 타이틀)/.test(L.name),
    recent: L => L.type === 'group' && /(최근 글|목차)/.test(L.name),
    date: L => L.type === 'group' && /(오늘 칸|오늘 창|3단 · 오늘|날짜 스티커|개봉일 칸|오늘 · 요일|날짜 · 일정 카드|워터마크 날짜)/.test(L.name),
    banners: L => L.type === 'group' && /(배너 (칸|창|카드|HUD 바)|크레딧 · 배너|바코드 · 배너)/.test(L.name),
  };
  const descendantsOf = gid => {
    const out = [], queue = [gid];
    while (queue.length) {
      const cur = queue.shift();
      for (const L of next.layers) if (L.parent === cur) { out.push(L); if (L.type === 'group') queue.push(L.id); }
    }
    return out;
  };
  for (const [cardId, cardOv] of Object.entries(dash)) {
    if (!cardOv || typeof cardOv !== 'object' || ['elements', 'copies', 'order', 'subLayout', 'side'].includes(cardId)) continue;
    const fn = cardMatchers[cardId];
    if (!fn) continue;
    const groups = next.layers.filter(fn);
    for (const g of groups) {
      if (cardOv.hidden || cardOv.deleted) g.hidden = true;
      if (cardOv.tone && ['white', 'gray', 'black'].includes(cardOv.tone)) {
        g.gc = cardOv.tone === 'white' ? '#ffffff' : cardOv.tone === 'gray' ? '#f3f2ee' : '#111111';
        g.ga = 100;
        const toneInk = cardOv.tone === 'black' ? '#ffffff' : '#111111';
        for (const c of descendantsOf(g.id)) {
          if (c.type !== 'image' && c.type !== 'group' && !explicitColorIds.has(c.id)) c.color = toneInk;
        }
      }
      if (cardOv.background) { g.gc = cardOv.background; g.ga = 100; }
      if (cardOv.ink) {
        for (const c of descendantsOf(g.id)) {
          if (c.type !== 'image' && c.type !== 'group' && !explicitColorIds.has(c.id)) c.color = cardOv.ink;
        }
      }
      const trimmedTitle = typeof cardOv.title === 'string' ? cardOv.title.trim() : '';
      if (trimmedTitle) {
        if (g.winTitle !== undefined && key === 'w') g.winTitle = trimmedTitle;
        else {
          const labelChild = next.layers.find(L => L.parent === g.id && L.type === 'text' && !explicitTextIds.has(L.id));
          if (labelChild) labelChild.text = trimmedTitle;
        }
      }
      if (cardOv.anim && cardOv.anim !== 'none') {
        g.anim = cardOv.anim;
        if (cardOv.amp !== undefined) g.amp = cardOv.amp;
        if (cardOv.speed !== undefined) g.speed = cardOv.speed;
      }
      if (typeof cardOv.depth === 'number' && cardOv.depth !== 0) g.depth = cardOv.depth;
    }
    if (cardId === 'music') {
      for (const L of next.layers) if (L.kind === 'music') {
        if (cardOv.musicLayout) L.musicLayout = cardOv.musicLayout;
        if (cardOv.musicCover) L.musicCover = cardOv.musicCover;
        if (Number(cardOv.musicCoverSize) > 0) L.musicCoverSize = Number(cardOv.musicCoverSize);
      }
    }
  }
  if (key === 'd' && Number(dash.side) >= 120) {
    const shell = next.layers.find(L => L.name === '대시보드 전체 틀');
    if (shell) shell.colTemplate = `${Number(dash.side)}px minmax(0,1fr)`;
  }
  if (Array.isArray(dash.order) && dash.order.length) {
    const matched = dash.order.map(cid => cardMatchers[cid] ? next.layers.find(cardMatchers[cid]) : null).filter(Boolean);
    if (matched.length > 1) {
      const parentId = matched[0].parent;
      if (matched.every(g => g.parent === parentId)) {
        const slots = matched.map(g => next.layers.indexOf(g)).sort((a, b) => a - b);
        slots.forEach((slotIdx, i) => { next.layers[slotIdx] = matched[i]; });
      }
    }
  }
  const hasFreeCards = Object.entries(dash).some(([cid, cv]) => cardMatchers[cid] && cv?.free?.d);
  if (hasFreeCards) {
    const topOffset = key === 'w' ? 58 : key === 'n' ? 140 : 60;
    const liftedZ = new Map();
    for (const [cid, cv] of Object.entries(dash)) {
      if (!cardMatchers[cid] || !cv?.free?.d) continue;
      for (const g of next.layers.filter(cardMatchers[cid])) {
        const fd = cv.free.d;
        g.parent = ''; g.anchor = ''; g.hMode = 'auto';
        g.d = { x: fd.x, y: +((fd.y + topOffset) / (fd.refH || 720) * 100).toFixed(2), w: fd.w, h: Math.round(fd.h), r: fd.r || 0 };
        if (cv.free.m) {
          const fm = cv.free.m;
          g.m = { x: fm.x, y: +((fm.y + 52) / (fm.refH || 760) * 100).toFixed(2), w: fm.w, h: Math.round(fm.h), r: fm.r || 0 };
          g.mobileIndependent = true;
        }
        liftedZ.set(g.id, Number(fd.z) || 1);
      }
    }
    if (liftedZ.size) {
      const lifted = next.layers.filter(L => liftedZ.has(L.id)).sort((a, b) => liftedZ.get(a.id) - liftedZ.get(b.id));
      const rest = next.layers.filter(L => !liftedZ.has(L.id));
      next.layers = [...rest, ...lifted];
      let pruned = true;
      while (pruned) {
        pruned = false;
        const parentCounts = new Map();
        for (const L of next.layers) if (L.parent) parentCounts.set(L.parent, (parentCounts.get(L.parent) || 0) + 1);
        const dropIds = new Set(next.layers.filter(L => L.type === 'group' && ['데스크톱 창 보드', '오른쪽 창 칼럼', '신문 본문 지면', '상단 3단 지면'].includes(L.name) && !parentCounts.get(L.id)).map(L => L.id));
        if (dropIds.size) { next.layers = next.layers.filter(L => !dropIds.has(L.id)); pruned = true; }
      }
    }
  }
  // 사용자가 추가했던 커스텀 레이어 보존
  const extraRaw = Array.isArray(src.layers) ? src.layers : [];
  if (extraRaw.length) {
    const idMap = new Map(extraRaw.map(L => [L.id, uid()]));
    const extras = extraRaw.map(L => {
      const nextParent = L.parent && idMap.has(L.parent) ? idMap.get(L.parent) : '';
      const copy = normalizeLegacyLayer(L, !nextParent);
      copy.id = idMap.get(L.id);
      copy.parent = nextParent;
      return copy;
    });
    const byId = new Map(extras.map(x => [x.id, x]));
    for (const x of extras) {
      for (let p = x.parent, depth = 0; p; p = byId.get(p)?.parent || '') {
        if (!byId.has(p) || byId.get(p).type !== 'group' || p === x.id || ++depth > 4) { x.parent = ''; break; }
      }
    }
    const room = Math.max(0, 150 - next.layers.length);
    next.layers.push(...extras.slice(0, room));
  }
  next.dashboard = null;
  next.homeMode = 'layers';
  return next;
}
function convertCurrentTheme(asCopy = true) {
  if (!S.draft || !legacyThemeKind(S.draft)) return;
  const migrated = migrateLegacyTheme(S.draft);
  if (asCopy) {
    const baseName = ($('tm-name').value.trim() || '내 테마').replace(/\s*\(신버전\)$/, '').slice(0, 34) + ' (신버전)';
    S.id = null; S.draft = migrated; S.sel = null; S.multi.clear();
    $('tm-name').value = baseName;
    S.dirty = true; UI.all(); historyReset(); loadFrame(true);
    notice('사본을 신버전으로 변환했어요. 미리보기를 확인한 뒤 저장해 주세요.');
  } else {
    S.draft = migrated; S.sel = null; S.multi.clear();
    push(); UI.all(); loadFrame(true);
    notice('신버전으로 변환했어요. 마음에 들지 않으면 되돌리기(Ctrl+Z)로 복구할 수 있어요.');
  }
}
function openDraft(id, name, data) {
  ++themeRequest;
  if (S.builtin && S.dirty) S.bg = { ...S.home.bg };
  S.builtin = null; S.id = id; S.draft = clone(data); S.sel = null; S.multi.clear(); S.dirty = false;
  if (!S.draft.dashboard && !S.draft.layout && S.draft.homeMode !== 'layers') {
    // 이전 복제본은 기본 카드 이름으로 식별하고, 편집한 위치는 그대로 써요.
    const groups = LEGACY_DASHBOARD_GROUPS.map(name =>
      S.draft.layers.find(L => L.type === 'group' && !L.parent && L.name === name));
    if (groups.every(Boolean)) {
      setDashboardLayout(S.draft, groups);
      S.dirty = true;
    }
  }
  if (!S.draft.dashboard && S.draft.homeMode !== 'layers' && !S.draft.bannerElement && (S.draft.layers.some(L => L.kind === 'banner') || S.draft.layers.length < 150)) {
    if (!S.draft.layers.some(L => L.kind === 'banner')) S.draft.layers.push(bannerLayer({ banner: Object.fromEntries(Object.entries(S.draft.page || {}).filter(([k]) => k.startsWith('banner'))) }));
    S.draft.bannerElement = true; S.dirty = true;
  }
  $('tm-name').value = name; UI.all(); historyReset(); loadFrame(true);
  if (legacyThemeKind(S.draft)) notice('구버전 방식으로 제작된 테마예요. 요소·배경 탭의 안내에서 신버전으로 변환할 수 있어요.');
}
function setBuiltinVariant(key, variant) {
  const next = variant === 'v2' && hasVariants(key) ? 'v2' : 'v1';
  if (S.builtin === key && variantOf(key) === next) return;
  if (S.builtin === key && S.dirty && !leave()) return;
  const prev = S.builtinVariant[key];
  S.builtinVariant[key] = next;
  if (S.builtin !== key) {
    if (!openBuiltin(key)) S.builtinVariant[key] = prev;
    return;
  }
  S.draft = next === 'v2' ? window.WakkuThemePresets.build(key, 'v2').data : key === 'd' ? dashboardPreset() : null;
  S.sel = null; S.multi.clear(); S.dirty = false;
  UI.all(); historyReset(); loadFrame(true);
}
function openBuiltin(key) {
  if (key === 'c') return newTheme('c');
  if (!leave()) return;
  ++themeRequest;
  if (S.dirty) S.bg = { ...S.home.bg };   // 저장 안 한 색감은 버려요
  S.builtin = key; S.id = null;
  S.draft = variantOf(key) === 'v2' ? window.WakkuThemePresets.build(key, 'v2').data : key === 'd' ? dashboardPreset() : null;
  S.sel = null; S.multi.clear(); S.dirty = false;
  UI.all(); historyReset(); loadFrame(true);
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
async function newTheme(key, layout, variant = 'v1') {
  if (!leave()) return;
  if (key === 'c' && !S.home) S.home = await api('home');
  const t = TEMPLATES[key](variant); if (layout) t.name = ('MONO ' + layout).slice(0, 40);
  const cardTheme = key === 'd' || !!BUILTIN[key]?.frame || t.data.homeMode === 'layers';   // 메인이 카드로 된 테마는 바로 요소 탭을 열어요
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
  if (isBuiltinV2()) return newTheme(S.builtin, null, 'v2');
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
  notice(legacyThemeKind(d) ? '가져왔어요. 구버전 테마입니다 — 신버전으로 변환 후 편집해 보세요.' : '가져왔어요. 저장하면 내 테마에 추가돼요.');
}
$('tm-import').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) run(() => importTheme(f)); };

addEventListener('beforeunload', e => { if (S.dirty || playerDirty()) e.preventDefault(); });
const studioPages = () => (S.site?.pages?.length ? S.site.pages : [{ slug: 'intro', title: 'INTRO' }]).map(page => ({
  title: page.title,
  url: 'themes/mono/intro.html' + (page.slug === 'intro' ? '' : '?page=' + encodeURIComponent(page.slug)),
}));
const bootStudio = () => run(async () => {
  const me = await api('me'); S.csrf = me.csrf;
  if (!me.admin) { $('tm-login').hidden = false; return; }
  $('tm-app').hidden = false; fit();
  const [site, home, player] = await Promise.all([api('site'), api('home'), api('music_colors'), refreshLib()]);
  S.site = site; S.home = home;
  if (playerForm) {
    savedPlayerColors = player.colors;
    playerDrafts = clone(savedPlayerColors);
    appliedPlayerSkin = player.skin;
    playerForm.elements.skin.value = appliedPlayerSkin;
    selectPlayerColors();
  }
  syncMusicPreview();
  S.bg = { ...S.home.bg };
  $('tm-links').replaceChildren(
    ...studioPages().map(page => el('option', { value: page.url, label: '페이지: ' + page.title })),
    ...S.site.boards.map(b => el('option', { value: `${b.type}/?${{ board: 'board', calendar: 'calendar', album: 'album' }[b.type] || 'book'}=${b.slug}`, label: b.title })));
  // 지금 사이트에 보이는 테마를 열어요: 내 테마면 편집 화면, 기본 테마면 실제 화면 미리보기.
  const act = S.lib.active && S.lib.themes.find(t => t.id === S.lib.active.id);
  if (location.hash === '#colors') { if (act) await openTheme(act.id); else openBuiltin(S.lib.space ? 'c' : 'm'); UI.show('global'); }   // 관리자 > 사이트 설정 > 색감에서 왔을 때
  else if (act) await openTheme(act.id); else openBuiltin(BUILTIN[S.lib.home] && (S.lib.home !== 'c' || S.lib.space) ? S.lib.home : 'm');
});
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootStudio, { once: true });
else bootStudio();
