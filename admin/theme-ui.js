'use strict';
// 관리자 > 테마 스튜디오 (패널): 테마 고르기 · 요소(목록 + 선택한 요소 설정) · 배경·색. 상태와 저장은 theme.js(S, push…).
const ANIMS = [['none', '없음'], ['float', '둥실 (위아래)'], ['drift', '좌우 흔들림'], ['sway', '살랑 (기울기)'], ['breathe', '숨쉬기'], ['pulse', '두근 (커졌다 작아짐)'], ['spin', '회전'], ['blink', '깜빡임']];
const FX_TYPES = [['snow', '눈'], ['sakura', '벚꽃'], ['leaf', '낙엽'], ['rain', '비'], ['firefly', '반딧불'], ['confetti', '컨페티'], ['heart', '하트'], ['bubble', '물방울'],
  ['stars', '별빛 (우주)'], ['meteor', '별똥별 (우주)'], ['nebula', '성운 (우주)'], ['aurora', '오로라'], ['prism', '프리즘']];
// 종류별 기본 색 (assets/theme.js의 PAL과 같아야 해요). "기본 색 불러와 고치기"에 써요.
const FX_PAL = { snow: ['#ffffff'], sakura: ['#ffc8dd', '#ffafcc', '#ffd6e5'], leaf: ['#d9822b', '#b5451b', '#e8b04a', '#8c5a1f'], rain: ['#a9c8ff'], firefly: ['#d6ff7a', '#fff3a0'],
  confetti: ['#ff5d8f', '#ffd23f', '#3bceac', '#5aa9ff', '#b980f0'], heart: ['#ff6b8b', '#ff9fb5', '#ffc2d1'], bubble: ['#bfe6ff'], stars: ['#ffffff', '#cfe3ff', '#fff3c9'],
  meteor: ['#ffffff', '#9fd2ff'], aurora: ['#4dff9f', '#2fe0c0', '#b266ff'], prism: ['#ffb3c7', '#ffd9a0', '#b8f0d8', '#a9d4ff', '#d4bfff'], nebula: ['#7a3cff', '#ff4fa3', '#2ec5ff'] };
// 효과 색 여러 개 (최대 5): 입자마다 이 중 하나를 써요. 비우면 종류별 기본 색.
function fxColors(f) {
  if (f.color && !f.colors?.length) f.colors = [f.color];
  f.colors = f.colors || []; f.color = '';
  const aurora = f.type === 'aurora';   // 오로라는 색마다 비중(그 색이 커튼에서 차지하는 높이)을 정해요. 순서: 아래 → 위
  f.weights = f.colors.map((_, i) => f.weights?.[i] ?? 50);
  const box = el('div', { className: aurora ? '' : 'tm-row2' });
  f.colors.forEach((c, i) => {
    const inp = el('input', { type: 'color', value: c, title: '색 바꾸기' }); inp.oninput = () => { f.colors[i] = inp.value; push(); };
    const del = btn('×', () => { f.colors.splice(i, 1); f.weights.splice(i, 1); push(); UI.global(); }, 'danger');
    if (!aurora) { box.append(inp, del); return; }
    const w = el('input', { type: 'range', min: 5, max: 100, step: 5, value: f.weights[i] }), o = el('output', { textContent: f.weights[i] + '%' });
    w.oninput = () => { f.weights[i] = +w.value; o.textContent = w.value + '%'; push(); };
    box.append(row(i === 0 ? '아래 색' : i === f.colors.length - 1 ? '위 색' : `가운데 색 ${i}`, inp, w, o, del));
  });
  const tools = el('div', { className: 'tm-row2' });
  if (f.colors.length < 5) tools.append(btn('+ 색', () => { f.colors.push(f.colors.at(-1) || '#ffffff'); f.weights.push(50); push(); UI.global(); }));
  tools.append(btn(f.colors.length ? '기본 색으로' : '기본 색 불러와 고치기', () => { f.colors = f.colors.length ? [] : [...FX_PAL[f.type]]; f.weights = []; push(); UI.global(); }));
  return aurora ? el('div', {}, box, tools, hint('비중이 클수록 그 색이 커튼에서 차지하는 높이가 커요. 색은 아래(밝은 쪽)부터 위로 쌓여요.')) : row('색', box, tools);
}
// 요소 색 선택기의 "기본"은 실제로 그려지는 색과 같아야 해요: 테마에서 정한 글자색·포인트색, 없으면 사이트 기본.
const inkNow = () => S.draft?.colors?.ink || '#111111', ptNow = () => S.draft?.colors?.pt || '#111111';
const lum = h => /^#[0-9a-f]{6}$/i.test(h) ? (.2126 * parseInt(h.slice(1, 3), 16) + .7152 * parseInt(h.slice(3, 5), 16) + .0722 * parseInt(h.slice(5, 7), 16)) / 255 : 0;
const MODULES = [['', '없음'], ['c-sky', '우주'], ['deep', '심해'], ['nature', '자연 · 나뭇잎 사이로']];
const WEIGHTS = [[100, '100 가장 얇게'], [300, '300 얇게'], [400, '400 보통'], [500, '500'], [600, '600'], [700, '700 굵게'], [800, '800'], [900, '900 가장 굵게']];
const BG_DEFAULT = { pt: '#33fff8', pt2: '#7aa5ff', ink: '#e8ecff', bgc: '#05060f', pa: '#3556c9', pbg: '#f5f7fc', pnk: '#10162e', pl1: '#96c8ff', pl2: '#78aaff', pl3: '#33fff8' };
const BG_RESET = { ...Object.fromEntries(Object.keys(BG_DEFAULT).map(k => [k, ''])), hue: 0, sat: 100, bri: 100, op: 100, star: 100, starn: 100, planet: 100, comet: 100 };
const BGP = (pt, pt2, ink, bgc, pa, pnk, pl1, pl2, pl3, hue = 0, sat = 100, bri = 100, pbg = '#f5f7fc') => ({ pt, pt2, ink, bgc, pa, pbg, pnk, pl1, pl2, pl3, hue, sat, bri, op: 100, star: 100, starn: 100, planet: 100, comet: 100 });
const BG_PRESETS = { '기본(네온)': BGP('#33fff8', '#7aa5ff', '#e8ecff', '#05060f', '#3556c9', '#10162e', '#96c8ff', '#78aaff', '#33fff8'),
  '석양': BGP('#ff9a5a', '#ffcf6e', '#fff1e6', '#120806', '#c2491d', '#2a120a', '#ffb48a', '#ff8f5a', '#ffd36e', -20),
  '숲': BGP('#6dffa8', '#9be37a', '#e8fff0', '#050f0a', '#1f8a52', '#0d2418', '#8affc0', '#5ed38f', '#c5ff8a', -60),
  '장미': BGP('#ff7ac8', '#c79bff', '#fff0f8', '#10050c', '#b2307f', '#2a0f20', '#ffb0dc', '#e48cff', '#ff7ac8', 60),
  '모노': BGP('#d8d8d8', '#9a9a9a', '#f2f2f2', '#080808', '#444444', '#151515', '#cfcfcf', '#9a9a9a', '#e8e8e8', 0, 0, 100, '#ffffff') };
// 타이포 프리셋: 글자 요소를 역할(제목·라벨·본문)로 나눠 글꼴·굵기·자간·줄간격을 한 번에 입혀요. 색·크기·위치는 그대로.
const T = (font, weight, spacing, lh) => ({ font, weight, spacing, lh });
const TYPO = {
  '모던 산세리프': { desc: 'Pretendard 굵은 제목', base: 'Pretendard Variable', title: T('Pretendard Variable', 800, -4, 98), label: T('Pretendard Variable', 500, 12, 140), body: T('Pretendard Variable', 400, 0, 180) },
  '에디토리얼 세리프': { desc: '잡지 같은 고전 제목', base: 'Noto Serif KR', title: T('Playfair Display', 700, -2, 105), label: T('Playfair Display', 500, 14, 140), body: T('Noto Serif KR', 400, 0, 185) },
  '클래식 명조': { desc: '단정한 한글 명조', base: 'Nanum Myeongjo', title: T('Nanum Myeongjo', 800, -2, 110), label: T('Nanum Myeongjo', 700, 10, 140), body: T('Gowun Batang', 400, 0, 190) },
  '테크 · 사이버': { desc: '각진 SF 느낌', base: 'Chakra Petch', title: T('Orbitron', 800, 0, 100), label: T('Chakra Petch', 500, 18, 140), body: T('Chakra Petch', 400, 2, 175) },
  '레트로 픽셀': { desc: '8비트 게임 화면', base: 'Do Hyeon', title: T('Press Start 2P', 400, 0, 130), label: T('Press Start 2P', 400, 4, 140), body: T('Do Hyeon', 400, 0, 170) },
  '임팩트': { desc: '두껍고 꽉 찬 제목', base: 'Pretendard Variable', title: T('Black Han Sans', 400, -2, 95), label: T('Do Hyeon', 400, 10, 140), body: T('Pretendard Variable', 400, 0, 175) },
  '손글씨': { desc: '펜으로 쓴 듯한', base: 'Gaegu', title: T('Nanum Pen Script', 400, 0, 105), label: T('Gaegu', 700, 6, 140), body: T('Gaegu', 400, 0, 170) },
};
const roleOf = L => L.type === 'widget' ? 'body' : L.size >= 40 ? 'title' : L.spacing >= 8 ? 'label' : 'body';
function applyTypo(name) {
  const P = TYPO[name]; if (!P || !S.draft) return;
  S.draft.font = P.base;
  for (const L of S.draft.layers) if (L.type !== 'image' && L.type !== 'group') Object.assign(L, P[roleOf(L)]);
  push(); UI.props(); notice(`타이포 “${name}”을(를) 입혔어요. 글자 크기·색·위치는 그대로예요.`);
}
// 배치 시안: 제목·소개·INTRO·라벨·최근 글의 위치·크기·정렬을 포스터 시안처럼 통째로 바꿔요. 이름이 같은 요소를 찾아 옮기고, 없으면 새로 만들어요. 이미지·내가 추가한 요소는 그대로.
// 칸: [PC x,y,w] [모바일 x,y,w] {글자 옵션}
const LAYOUTS = {
  '좌하단 클래식': { desc: '제목 크게 왼쪽 아래, 최근 글 오른쪽', 제목: [[4.4, 63, 70], [7, 50, 90], { size: 87, weight: 800, spacing: -4, lh: 98 }], 소개: [[4.4, 77, 42], [7, 58, 86], { size: 14, lh: 180 }],
    intro: [[4.4, 84, 20], [7, 64, 60], { size: 47, weight: 800, spacing: -4 }], 라벨: [[72, 67, 24], [7, 72, 86], { size: 12, weight: 500, spacing: 12 }], 최근: [[72, 71, 24], [7, 76, 86], { size: 13 }] },
  '가운데 정렬': { desc: '모든 글을 화면 중앙에', 제목: [[10, 28, 80], [7, 22, 86], { size: 110, weight: 800, spacing: -4, lh: 98, align: 'center' }], 소개: [[25, 56, 50], [10, 40, 80], { size: 15, lh: 180, align: 'center' }],
    intro: [[40, 68, 20], [25, 52, 50], { size: 36, weight: 800, spacing: -3, align: 'center' }], 라벨: [[30, 80, 40], [7, 66, 86], { size: 12, weight: 500, spacing: 12, align: 'center' }], 최근: [[30, 84, 40], [7, 70, 86], { size: 13 }] },
  '에디토리얼': { desc: '맨 위 초대형 제목, 오른쪽 단에 소개', 제목: [[4, 5, 92], [7, 8, 86], { size: 150, weight: 700, spacing: -5, lh: 92 }], 소개: [[54, 52, 38], [7, 36, 86], { size: 15, lh: 185 }],
    intro: [[4, 86, 24], [7, 50, 60], { size: 40, weight: 800, spacing: -3 }], 라벨: [[54, 72, 40], [7, 62, 86], { size: 12, weight: 500, spacing: 14 }], 최근: [[54, 76, 40], [7, 66, 86], { size: 13 }] },
  '거대 타이포': { desc: '화면을 꽉 채우는 두 줄 제목', 제목: [[3, 12, 94], [5, 12, 90], { size: 170, weight: 900, spacing: -6, lh: 88 }], 소개: [[4.4, 62, 40], [7, 52, 86], { size: 14, lh: 180 }],
    intro: [[4.4, 78, 20], [7, 62, 60], { size: 36, weight: 800, spacing: -3 }], 라벨: [[60, 62, 36], [7, 72, 86], { size: 12, weight: 500, spacing: 12 }], 최근: [[60, 66, 36], [7, 76, 86], { size: 13 }] },
  '오른쪽 정렬': { desc: '글은 오른쪽 아래, 최근 글은 왼쪽', 제목: [[26, 60, 70], [7, 50, 86], { size: 87, weight: 800, spacing: -4, lh: 98, align: 'right' }], 소개: [[50, 76, 46], [7, 58, 86], { size: 14, lh: 180, align: 'right' }],
    intro: [[76, 84, 20], [7, 64, 86], { size: 47, weight: 800, spacing: -4, align: 'right' }], 라벨: [[4, 67, 24], [7, 72, 86], { size: 12, weight: 500, spacing: 12 }], 최근: [[4, 71, 24], [7, 76, 86], { size: 13 }] },
  '미니멀 좌상단': { desc: '작은 제목, 넓은 여백', 제목: [[4.4, 8, 50], [7, 8, 86], { size: 40, weight: 800, spacing: -2, lh: 110 }], 소개: [[4.4, 16, 36], [7, 16, 86], { size: 13, lh: 185 }],
    intro: [[4.4, 24, 20], [7, 26, 60], { size: 20, weight: 800, spacing: -1 }], 라벨: [[4.4, 78, 30], [7, 70, 86], { size: 12, weight: 500, spacing: 12 }], 최근: [[4.4, 82, 34], [7, 74, 86], { size: 13 }] },
};
const LAYOUT_ROLE = { 제목: ['제목', 'MONO'], 소개: ['소개 문구', '나만의 홈페이지에 오신 것을 환영해요.'],
  intro: ['INTRO 링크', 'INTRO ↗', 'themes/mono/intro.html'], 라벨: ['최근 글 제목', 'RECENT SIGNALS'], 최근: ['최근 글', '', ''] };
function applyLayout(name) {
  const P = LAYOUTS[name]; if (!P || !S.draft) return;
  const col = S.draft.colors.ink || '#111111', sub = S.draft.colors.sub || '#77756f', pos = a => ({ x: a[0], y: a[1], w: a[2], r: 0 });
  for (const [role, [nm, text, link]] of Object.entries(LAYOUT_ROLE)) {
    const [d, m, o] = P[role];
    let L = S.draft.layers.find(x => x.name === nm);
    if (!L) {
      L = role === '최근' ? recentLayer({ color: col }) : textLayer(text, { name: nm, color: role === '소개' ? sub : col, link: link || '' });
      S.draft.layers.push(L);
    }
    Object.assign(L, { d: pos(d), m: pos(m), ms: 0, align: 'left' }, o);
  }
  push(); UI.list(); UI.props(); notice(`배치 “${name}”을(를) 적용했어요. 이름이 같은 요소만 옮기고, 이미지·추가한 요소는 그대로예요.`);
}
const layoutChips = () => el('div', { className: 'tm-row2' }, ...Object.entries(LAYOUTS).map(([n, P]) => { const b = btn(n, () => applyLayout(n)); b.title = P.desc; return b; }));
const typoChips = () => el('div', { className: 'tm-row2' }, ...Object.entries(TYPO).map(([n, P]) => { const b = btn(n, () => applyTypo(n)); b.title = P.desc; return b; }));
function bulkTextColor(value) {
  S.draft.colors.ink = value;
  for (const layer of S.draft.layers) {
    if (layer.type === 'text' || (layer.type === 'widget' && layer.kind !== 'shape')) layer.color = value;
  }
  UI.props();
}
// 시간·날짜·캘린더 디자인 프리셋: 글꼴·굵기·자간·색·빛 번짐·바탕·형식을 한 번에 입혀요. 크기·위치는 그대로.
const WP = {
  clock: {
    '디지털 LED': { font: 'Orbitron', weight: 700, spacing: 6, glow: '#33fff8', color: '#33fff8', bgc: '', fmt: '24', sec: true },
    '미니멀 얇게': { font: 'Pretendard Variable', weight: 200, spacing: -2, glow: '', color: '', bgc: '', fmt: '24', sec: false },
    '레트로 픽셀': { font: 'Press Start 2P', weight: 400, spacing: 0, glow: '', color: '#ffd23f', bgc: '#000000', fmt: '24', sec: true },
    '네온 사인': { font: 'Chakra Petch', weight: 600, spacing: 10, glow: '#ff3b7a', color: '#ffffff', bgc: '', fmt: '24', sec: true },
    '에디토리얼': { font: 'Playfair Display', weight: 700, spacing: -1, glow: '', color: '', bgc: '', fmt: 'full', sec: false },
    '오전/오후': { font: 'Chakra Petch', weight: 500, spacing: 4, glow: '', color: '', bgc: '', fmt: '12', sec: false },
  },
  date: {
    '숫자 날짜': { font: 'Chakra Petch', weight: 500, spacing: 8, glow: '', color: '', bgc: '', fmt: 'date' },
    '큰 날짜': { font: 'Pretendard Variable', weight: 800, spacing: -3, glow: '', color: '', bgc: '', fmt: 'date' },
    '손글씨': { font: 'Nanum Pen Script', weight: 400, spacing: 0, glow: '', color: '', bgc: '', fmt: 'date' },
  },
  calendar: {
    '기본 표': { look: '', font: 'Pretendard Variable', weight: 400, spacing: 0, glow: '', bgc: '' },
    '라인': { look: 'line', font: 'Pretendard Variable', weight: 300, spacing: 4, glow: '', bgc: '' },
    '박스': { look: 'box', font: 'Chakra Petch', weight: 500, spacing: 2, glow: '', bgc: '' },
    '둥근 점': { look: 'round', font: 'Pretendard Variable', weight: 500, spacing: 0, glow: '', bgc: '' },
    '레트로': { look: 'box', font: 'Press Start 2P', weight: 400, spacing: 0, glow: '', bgc: '#000000' },
  },
};
const presetKey = L => L.kind === 'calendar' ? 'calendar' : L.fmt === 'date' ? 'date' : 'clock';
const widgetChips = L => el('div', { className: 'tm-row2' }, ...Object.entries(WP[presetKey(L)]).map(([n, P]) =>
  btn(n, () => { Object.assign(L, P); push(); UI.props(); })));
// 배경 효과 세부 조절: [키, 이름, 최소, 최대, 기본, 단위] / 색 [키, 이름, 기본] / 고르기 [키, 이름, [[값, 이름]…], 기본]. 서버(THEME_BG_OPTS)·스크립트(DEF)의 기본값과 같아야 해요.
const BG_OPTS = {
  'c-orbit': { n: [['hue','성운 색조',-180,180,0,'°'],['sat','성운 채도',0,200,100,'%'],['bri','성운 밝기',0,200,100,'%'],['op','성운 세기',0,100,100,'%'],['star','별 밝기',0,100,100,'%'],['starn','별 개수',0,100,100,'%'],['planet','행성 불투명도',0,100,100,'%'],['comet','혜성 빈도',0,200,100,'%']], c: [['pl1','큰 행성','#7aa5ff'],['pl2','중간 행성','#c4b5ff'],['pl3','작은 행성','#33fff8']] },
  'c-sky': { n: [['starn', '별 개수', 0, 200, 100, '%'], ['star', '별 밝기', 0, 200, 100, '%'], ['comet', '혜성', 0, 200, 100, '%'], ['op', '성운 세기', 0, 200, 100, '%'], ['hue', '성운 색조', -180, 180, 0, '°']] },
  deep: { n: [['light', '빛 양', 0, 100, 60, '%'], ['lightBlur', '빛 흐림', 0, 100, 30, '%'], ['rays', '빛줄기 수', 0, 12, 7, '개'], ['fishSpread', '무리 가로 범위', 30, 180, 100, '%'], ['fish', '물고기 양', 0, 100, 60, '%'], ['fishSpeed', '물고기 속도', 10, 300, 100, '%'],
    ['fishSize', '물고기 크기', 50, 200, 100, '%'], ['bubbles', '물방울', 0, 100, 60, '%'], ['snow', '떠다니는 입자', 0, 100, 60, '%']],
    c: [['waterTop', '물 위쪽 색', '#0e6d9c'], ['waterBottom', '물 아래쪽 색', '#020e1c']],
    e: [['fishPath', '물고기 동선', [['across', '좌우로 오가며'], ['ltr', '왼쪽 → 오른쪽'], ['rtl', '오른쪽 → 왼쪽'], ['wave', '물결치며 가로질러'], ['circle', '큰 원을 돌며'], ['rise', '비스듬히 떠오르며'], ['dive', '비스듬히 내려가며']], 'across']] },
};
function settingsBlock(title, ...controls) {
  return el('div', { className: 'tm-settings-block' }, h3(title), ...controls);
}
const activeCategory = {};
function categoryPanels(p, key, labels) {
  const bar = el('div', { className: 'tm-categories' });
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', '설정 분류');
  const panels = labels.map(() => el('div', { className: 'tm-category-panel' }));
  function select(index) {
    activeCategory[key] = index;
    panels.forEach((panel, i) => {
      panel.hidden = i !== index;
      bar.children[i].setAttribute('aria-pressed', String(i === index));
    });
  }
  labels.forEach((label, i) => bar.append(btn(label, () => select(i))));
  p.append(bar, ...panels);
  select(activeCategory[key] ?? 0);
  return panels;
}
function bgOptsFold(b) {   // 접어 두는 세부 조절. 값은 bg.opts[효과]에 저장돼요
  const spec = BG_OPTS[b.module]; if (!spec) return null;
  if (!b.opts || Array.isArray(b.opts)) b.opts = {};
  const o = b.opts[b.module] = b.opts[b.module] || {};
  return settingsBlock('효과 세부 조절',
    ...(spec.e || []).map(([k, t, list, def]) => row(t, pick(list, () => o[k] ?? def, x => { o[k] = x; }))),
    ...spec.n.map(([k, t, lo, hi, def, u]) => row(t, ...range(() => o[k] ?? def, x => { o[k] = x; }, lo, hi, 1, x => x + u))),
    ...(spec.c || []).map(([k, t, def]) => row(t, ...color(() => o[k], x => { o[k] = x; }, def, '기본'))),
    btn('세부 값 초기화', () => { b.opts[b.module] = {}; push(); UI.global(); }),
    ...(b.module === 'deep' ? [hint('무리 가로 범위: 낮추면 짧게, 높이면 길게 퍼져요. 물고기 양: 무리 수와 실제 마릿수를 조절해요. 각 무리의 마릿수와 배치는 무작위로 달라져요.')] : []),
    hint('값을 바꾸면 미리보기에 바로 반영되고, 사이트의 모든 페이지에 적용돼요.'));
}
// 이동할 곳: 목록에서 게시판·페이지를 고르거나 주소를 직접 쓰고, 게시글은 게시판 → 글 순서로 골라요.
function linkRows(L) {
  const link = textIn(() => L.link, x => { L.link = x; }, { placeholder: '게시판·페이지를 고르거나 주소를 입력 (비우면 이동 없음)', maxLength: 500 }); link.setAttribute('list', 'tm-links');
  const bs = el('select'), ps = el('select'), none = t => new Option(t, '');
  bs.append(none('게시판 고르기…')); S.site.boards.filter(b => b.type === 'board').forEach(b => bs.append(new Option(b.title, b.slug)));
  ps.append(none('게시글 고르기…')); ps.disabled = true;
  bs.onchange = () => run(async () => {
    ps.replaceChildren(none('게시글 고르기…')); ps.disabled = !bs.value; if (!bs.value) return;
    (await api('posts', undefined, '&board=' + encodeURIComponent(bs.value))).forEach(r => ps.append(new Option(`#${r.id} ${r.title}`.slice(0, 50), r.id)));
    ps.disabled = false;
  });
  ps.onchange = () => { if (!ps.value) return; L.link = `board/?board=${bs.value}#/post/${ps.value}`; link.value = L.link; push(); };
  return [row('이동할 곳', link), fold('게시글로 연결', false, row('게시판', bs), row('게시글', ps), hint('최신 글 중에서 골라요. 더 오래된 글은 주소 뒤에 #/post/글번호를 직접 적으면 돼요.'))];
}
function introLinkRow(get, set, popup = false) {
  const pages = studioPages();
  const page = el('select', { ariaLabel: '이동할 페이지 선택' },
    new Option('페이지 선택…', ''), ...pages.map(item => new Option(item.title, item.url)));
  if (popup) {
    page.options[0].textContent = '기본 인트로 페이지';
    page.value = pages.some(item => item.url === get()) ? get() : '';
    page.onchange = () => { set(page.value); push(); };
    return row('팝업에 표시할 페이지', page);
  }
  const link = textIn(get, set, { ariaLabel: '이동할 주소', maxLength: 500, placeholder: '주소를 입력하거나 페이지 선택' },
    () => { page.value = link.value; });
  page.value = link.value;
  page.onchange = () => {
    if (!page.value) return;
    link.value = page.value;
    set(link.value);
    push();
  };
  return row('이동할 곳', link, page);
}
// 배경 이미지 위치: 결과 미리보기(화면 16:9)를 끌어서 보일 부분을 옮겨요. px·py는 CSS background-position(%)와 같은 값이라, 끈 만큼 이미지가 따라 움직여요.
// 손을 떼면 위치·크기·확대를 작은 미리보기에도 반영해요.
function bgSliders(b) {
  const slide = (label, key, min, max, def, fmt) => {
    const r = row(label, ...range(() => b[key] ?? def, x => { b[key] = x; }, min, max, 1, fmt));
    r.querySelector('input').onchange = () => UI.global(); return r;
  };
  return [
    slide('확대', 'zoom', 100, 400, 100, x => x + '%'),
    slide('가로 위치', 'px', 0, 100, 50, x => x + '%'),
    slide('세로 위치', 'py', 0, 100, 50, x => x + '%'),
    slide('가로 이동', 'ox', -100, 100, 0, x => (x > 0 ? '+' : '') + x + '%'),
    slide('세로 이동', 'oy', -100, 100, 0, x => (x > 0 ? '+' : '') + x + '%'),
    ...(b.fit === 'size' ? [slide('너비', 'bw', 5, 400, 100, x => x + '%'), slide('높이', 'bh', 0, 400, 0, x => x ? x + '%' : '비율 유지')] : [])];
}
function bgFocus(b, mobileBox = false) {
  const box = el('div', { title: '끌어서 보일 부분을 옮겨요 (끝에서 더 끌면 화면 밖으로도 이동)' }), inner = el('div'), im = new Image();
  const clamp = v => Math.max(0, Math.min(100, Math.round(v * 10) / 10));
  const clampOff = v => Math.max(-100, Math.min(100, Math.round(v)));
  const dragAxis = (p0, off0, delta, size, slack) => {
    if (Math.abs(slack) <= 1) return [p0, clampOff(off0 + delta / size * 100)];
    const cur = (p0 / 100) * slack + (off0 / 100) * size + delta;
    const lo = Math.min(0, slack), hi = Math.max(0, slack);
    if (cur >= lo && cur <= hi) return [clamp(cur / slack * 100), 0];
    if (cur < lo) return [slack < 0 ? 100 : 0, clampOff((cur - lo) / size * 100)];
    return [slack < 0 ? 0 : 100, clampOff((cur - hi) / size * 100)];
  };
  const src = new URL(b.image, new URL('../', document.baseURI)).href;
  const status = el('span', { textContent: '배경 이미지 불러오는 중…' });
  box.style.cssText = mobileBox
    ? 'position:relative;width:100%;max-width:180px;aspect-ratio:375/667;margin:0 auto;overflow:hidden;border:1px solid #888;cursor:grab;touch-action:none;background:#000'
    : 'position:relative;width:100%;aspect-ratio:16/9;overflow:hidden;border:1px solid #888;cursor:grab;touch-action:none;background:#000';
  status.style.cssText = 'position:absolute;inset:auto 8px 8px;padding:4px 8px;background:#000;color:#fff;pointer-events:none';
  const paint = () => {
    const px = b.px ?? 50, py = b.py ?? 50, ox = b.ox || 0, oy = b.oy || 0;
    const tr = ox || oy ? `translate(${ox}%,${oy}%) ` : '';
    inner.style.cssText = `position:absolute;inset:0;background:url(${JSON.stringify(src)}) ${px}% ${py}%/${b.fit === 'repeat' ? 'auto' : b.fit === 'size' ? `${b.bw || 100}% ${b.bh ? b.bh + '%' : 'auto'}` : b.fit || 'cover'} ${b.fit === 'repeat' ? 'repeat' : 'no-repeat'};transform:${tr}scale(${(b.zoom || 100) / 100});transform-origin:${px}% ${py}%`;
  };
  im.onload = () => { status.hidden = true; };
  im.onerror = () => { status.textContent = '배경 이미지를 불러올 수 없어요.'; box.style.cursor = 'default'; };
  im.src = src; box.append(inner, status); paint();
  box.onpointerdown = e => {
    if (e.button !== 0 || !im.naturalWidth) return;
    const W = box.clientWidth, H = box.clientHeight, z = (b.zoom || 100) / 100;
    const iw = im.naturalWidth, ih = im.naturalHeight;
    const scale = b.fit === 'repeat' ? 1 : (b.fit === 'contain' ? Math.min : Math.max)(W / iw, H / ih);
    const drawnWidth = b.fit === 'size' ? W * (b.bw || 100) / 100 : iw * scale;
    const drawnHeight = b.fit === 'size' ? (b.bh ? H * b.bh / 100 : drawnWidth * ih / iw) : ih * scale;
    const slackX = W - drawnWidth * z, slackY = H - drawnHeight * z;
    e.preventDefault(); box.setPointerCapture(e.pointerId); box.style.cursor = 'grabbing';
    const sx = e.clientX, sy = e.clientY, x0 = b.px ?? 50, y0 = b.py ?? 50, ox0 = b.ox || 0, oy0 = b.oy || 0;
    let changed = false;
    const move = ev => {
      if (ev.pointerId !== e.pointerId) return;
      const [x, ox] = dragAxis(x0, ox0, ev.clientX - sx, W, slackX);
      const [y, oy] = dragAxis(y0, oy0, ev.clientY - sy, H, slackY);
      if (x === (b.px ?? 50) && y === (b.py ?? 50) && ox === (b.ox || 0) && oy === (b.oy || 0)) return;
      b.px = x; b.py = y; b.ox = ox; b.oy = oy; changed = true;
      paint(); push();
    };
    const up = ev => {
      if (ev.pointerId !== e.pointerId) return;
      box.style.cursor = 'grab'; box.removeEventListener('pointermove', move); box.removeEventListener('lostpointercapture', up);
      if (changed) UI.global();
    };
    box.addEventListener('pointermove', move); box.addEventListener('lostpointercapture', up);
  };
  return box;
}
// ---- 그룹: 모양 프리셋 · 박스 모델 · 레이아웃 · 소속 · 정렬 ----
const GP = {   // rot = 그룹 회전°. 나머지는 그룹 필드를 그대로 덮어써요 (크기·위치는 그대로)
  '유리': { gs: 'glass', gc: '#ffffff', gc2: '', ga: 14, rad: 24, bw: 1, bc: '#ffffff', shd: 0, blur: 16, rot: 0 },
  '폴라로이드': { gs: 'polaroid', gc: '#fafafa', gc2: '', ga: 100, rad: 2, bw: 0, shd: 0, blur: 0, ar: 120, rot: -3 },
  '테이프 사진': { gs: 'tape', gc: '#ffffff', gc2: '', ga: 100, rad: 4, bw: 6, bc: '#ffffff', shd: 40, shc: '#000000', blur: 0, rot: 2 },
  '네온 테두리': { gs: 'neon', gc: '#000000', gc2: '', ga: 35, rad: 14, bw: 2, bc: '#33fff8', shd: 0, blur: 0, rot: 0 },
  '포스트잇': { gs: 'note', gc: '#ffe66d', gc2: '', ga: 100, rad: 0, bw: 0, shd: 0, blur: 0, ar: 100, rot: -2 },
  '레트로 창': { gs: 'window', gc: '#101428', gc2: '', ga: 90, rad: 0, bw: 0, shd: 0, blur: 0, rot: 0 },
  '라운드 카드': { gs: '', gc: '#ffffff', gc2: '', ga: 92, rad: 40, bw: 0, shd: 50, shc: '#000000', blur: 0, rot: 0 },
  '그라데이션 알약': { gs: '', gc: '#ff5d8f', gc2: '#5aa9ff', gang: 100, ga: 100, rad: 300, bw: 0, shd: 30, shc: '#000000', blur: 0, ar: 22, rot: 0 },
  '하단 띠지': { gs: '', layout: 'grid', cols: 2, colTemplate: '1fr 1fr', hMode: 'auto', anchor: 'bottom-full', gc: 'token:paper', gc2: '', ga: 100, bsides: [3, 0, 0, 0], bc: 'token:fa', pad: [14, 24, 16, 24], rad: 0, bw: 0, shd: 0, blur: 0, mStack: true, rot: 0 },
  '초기화': { gs: '', gc: '', gc2: '', ga: 100, rad: 0, bw: 0, bsides: null, pad: [0, 0, 0, 0], shd: 0, shx: 0, shy: 0, blur: 0, gimg: '', clip: '', rot: 0 },
};
const COLOR_TOKEN_LABELS = { 'token:pt': '포인트', 'token:pt2': '보조', 'token:fa': '강조', 'token:paper': '지면', 'token:pbg': '카드배경', 'token:pnk': '카드글자', 'token:ink': '글자', 'token:line': '구분선' };
function tokenChips(get, set, includeEmpty = true, after) {
  const chips = [['token:pt', '포인트'], ['token:pt2', '보조'], ['token:fa', '강조'], ['token:paper', '지면'], ['token:ink', '글자']];
  if (includeEmpty) chips.push(['', '없음']);
  const box = el('div', { className: 'tm-token-chips' });
  const sync = () => {
    const cur = get() || '';
    [...box.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tok === cur)));
  };
  for (const [tok, label] of chips) {
    const b = btn(label, () => { set(tok); sync(); push(); after?.(); });
    b.dataset.tok = tok;
    box.append(b);
  }
  sync();
  return box;
}
function quadInputs(values, onChange, max = 200) {
  const cur = [0, 1, 2, 3].map(i => Number(values[i]) || 0);
  const box = el('div', { className: 'tm-quad' });
  ['위', '오른쪽', '아래', '왼쪽'].forEach((label, i) => {
    const inp = el('input', { type: 'number', min: 0, max, step: 1, value: cur[i], ariaLabel: label });
    const apply = commit => {
      if (inp.value === '') {
        if (!commit) return;
        cur[i] = 0; inp.value = 0;
      } else if (Number.isFinite(inp.valueAsNumber)) {
        cur[i] = Math.max(0, Math.min(max, Math.round(inp.valueAsNumber)));
        if (commit) inp.value = cur[i];
      } else {
        if (commit) inp.value = cur[i];
        return;
      }
      onChange([...cur]);
    };
    inp.oninput = () => apply(false);
    inp.onchange = () => apply(true);
    inp.onblur = () => apply(true);
    box.append(el('label', {}, label, inp));
  });
  return box;
}
function styleFolds(L) {
  const isGroup = L.type === 'group';
  const pad = Array.isArray(L.pad) && L.pad.length === 4 ? L.pad : [0, 0, 0, 0];
  const padDiff = new Set(pad).size > 1;
  const padWrap = el('div', { style: 'display:grid;gap:6px' });
  const renderPad = perSide => {
    const curPad = Array.isArray(L.pad) && L.pad.length === 4 ? [...L.pad] : [0, 0, 0, 0];
    padWrap.replaceChildren();
    padWrap.append(check('방향별 여백 조절', () => perSide, v => renderPad(v)));
    if (perSide) {
      padWrap.append(quadInputs(curPad, next => { L.pad = next; push(); }, 200));
    } else {
      padWrap.append(row('안쪽 여백', ...sizeRange(() => curPad[0], v => { L.pad = [v, v, v, v]; }, 0, 200, '안쪽 여백')));
    }
  };
  renderPad(padDiff);

  const gradExtra = el('div', { style: 'display:grid;gap:8px', hidden: !L.gc2 },
    row('그라데이션 각도', ...range(() => L.gang ?? 135, v => { L.gang = v; }, 0, 360, 5, x => x + '°')));
  const fitExtra = el('div', { style: 'display:grid;gap:8px', hidden: !L.gimg },
    row('이미지 맞춤', pick([['cover', '꽉 채우기'], ['contain', '전체 보이기']], () => L.gfit || 'cover', v => { L.gfit = v; })));

  const bgControls = isGroup ? [
    row('배경색', ...alphaColor(() => withAlpha(L.gc, L.ga ?? 100), x => { L.gc2 = withAlpha(L.gc2, L.ga ?? 100); L.gc = x; L.ga = 100; }, '#ffffff')),
    tokenChips(() => L.gc || '', v => { L.gc = v; L.ga = 100; }, true, () => UI.props()),
    row('그라데이션 끝', ...alphaColor(() => withAlpha(L.gc2, L.ga ?? 100), x => {
      L.gc = withAlpha(L.gc, L.ga ?? 100); L.gc2 = x; L.ga = 100; gradExtra.hidden = !x;
    }, '#5aa9ff')),
    gradExtra,
    row('배경 이미지', el('div', { className: 'tm-row2' }, btn(L.gimg ? '이미지 바꾸기' : '이미지 올리기', () => chooseStudioImage({ group: L.id })),
      ...(L.gimg ? [btn('이미지 빼기', () => { L.gimg = ''; push(); UI.props(); }, 'danger')] : []))),
    fitExtra,
  ] : [
    row('배경색', ...alphaColor(() => L.bgc || '', v => { L.bgc = v; L.bga = 100; }, '#ffffff')),
    tokenChips(() => L.bgc || '', v => { L.bgc = v; L.bga = 100; }, true, () => UI.props()),
  ];

  const hasSides = Array.isArray(L.bsides) && L.bsides.length === 4;
  const hasBorder = () => (L.bw || 0) > 0 || (Array.isArray(L.bsides) && L.bsides.some(n => n > 0));
  const borderExtra = el('div', { style: 'display:grid;gap:8px', hidden: !hasBorder() },
    row('테두리 선', pick([['solid', '실선'], ['dashed', '점선'], ['dotted', '도트'], ['double', '이중선']], () => L.bstyle || 'solid', v => { L.bstyle = v; })),
    row('테두리 색', ...color(() => L.bc || '', v => { L.bc = v; }, '#ffffff', '없음')),
    tokenChips(() => L.bc || '', v => { L.bc = v; }, true, () => UI.props()));
  const borderWrap = el('div', { style: 'display:grid;gap:6px' });
  const renderBorder = perSide => {
    borderWrap.replaceChildren();
    borderWrap.append(check('방향별 테두리 조절', () => perSide, v => {
      if (v && !Array.isArray(L.bsides)) { const w = L.bw || 0; L.bsides = [w, w, w, w]; }
      else if (!v && Array.isArray(L.bsides)) { L.bw = Math.max(...L.bsides); L.bsides = null; }
      borderExtra.hidden = !hasBorder();
      push(); renderBorder(v);
    }));
    if (perSide) {
      const sides = Array.isArray(L.bsides) ? L.bsides : [L.bw || 0, L.bw || 0, L.bw || 0, L.bw || 0];
      borderWrap.append(quadInputs(sides, next => { L.bsides = next; L.bw = Math.max(...next); borderExtra.hidden = !hasBorder(); push(); }, 30));
    } else {
      borderWrap.append(row('테두리 굵기', ...range(() => L.bw || 0, v => { L.bw = v; L.bsides = null; borderExtra.hidden = !hasBorder(); }, 0, 30, 1, x => x + 'px')));
    }
  };
  renderBorder(hasSides);

  const hasShadow = () => !!(L.shd || L.shx || L.shy);
  const shadowExtra = el('div', { style: 'display:grid;gap:8px', hidden: !hasShadow() },
    row('그림자 가로', ...range(() => L.shx || 0, v => { L.shx = v; shadowExtra.hidden = !hasShadow(); }, -40, 40, 1, x => x + 'px')),
    row('그림자 세로', ...range(() => L.shy || 0, v => { L.shy = v; shadowExtra.hidden = !hasShadow(); }, -40, 40, 1, x => x + 'px')),
    row('그림자 색', ...color(() => L.shc || '', v => { L.shc = v; }, '#000000', '검정')),
    tokenChips(() => L.shc || '', v => { L.shc = v; }, true, () => UI.props()));

  const clips = [['', '기본 (사각형)'], ['cut-tr', '우상단 사선 컷'], ['cut-tl', '좌상단 사선 컷'], ['cut-br', '우하단 사선 컷'], ['cut-bl', '좌하단 사선 컷'], ['chamfer', '팔각 모서리 컷'], ['skew-r', '사선 리본 (우)'], ['skew-l', '사선 리본 (좌)']];
  const hasAnim = (L.anim && L.anim !== 'none');

  return [
    fold('배경 · 여백', true,
      padWrap,
      ...bgControls,
      row('유리 흐림', ...range(() => L.blur || 0, v => { L.blur = v; }, 0, 40, 1, x => x ? x + 'px' : '없음'))),
    fold('테두리 · 모서리', hasBorder() || (L.rad || 0) > 0,
      borderWrap,
      borderExtra,
      row('모서리 둥글기', ...range(() => L.rad || 0, v => { L.rad = v; }, 0, 300, 1, x => x + 'px'))),
    fold('그림자 · 모양 · 움직임', hasShadow() || !!L.clip || hasAnim || !!L.depth,
      row('그림자 번짐', ...range(() => L.shd || 0, v => { L.shd = v; shadowExtra.hidden = !hasShadow(); }, 0, 100, 1)),
      shadowExtra,
      row('모양 컷 · 기울기', pick(clips, () => L.clip || '', v => { L.clip = v; }, () => UI.props())),
      ...(['cut-tr', 'cut-tl', 'cut-br', 'cut-bl', 'chamfer'].includes(L.clip)
        ? [row('컷 크기', ...range(() => L.clipSize ?? 18, v => { L.clipSize = v; }, 4, 80, 1, x => x + 'px'))] : []),
      ...(isGroup ? [groupPresetRow(L)] : []),
      row('움직임', pick(ANIMS, () => L.anim, v => { L.anim = v; }, () => UI.props())),
      ...(hasAnim ? [
        row('세기', ...range(() => L.amp, v => { L.amp = v; }, 0, 100)),
        row('속도', ...range(() => L.speed, v => { L.speed = v; }, 10, 300, 5, x => x + '%')),
      ] : []),
      row('깊이감', ...range(() => L.depth, v => { L.depth = v; }, -100, 100, 5)),
      row('투명도', ...range(() => L.opacity, v => { L.opacity = v; }, 0, 100, 1, x => x + '%'))),
  ];
}
const descendants = id => { const out = new Set(); for (let n = -1; n !== out.size;) { n = out.size; S.draft.layers.forEach(x => { if (x.parent === id || out.has(x.parent)) out.add(x.id); }); } return out; };
function setLayerParent(layer, parent, offsetIdx = 0) {
  layer.parent = parent;
  if (parent) layer.anchor = '';
  const pos = parent ? { x: 8 + (offsetIdx % 6) * 4, y: 8 + (offsetIdx % 6) * 10 } : { x: 18 + (offsetIdx % 6) * 3, y: 18 + (offsetIdx % 6) * 6 };
  layer.d = { ...layer.d, ...pos };
  if (layer.m) layer.m = { ...layer.m, ...pos };
}
function canReparentLayers(sources, targetParentId) {
  if (!sources?.length || !S.draft?.layers) return false;
  const layers = S.draft.layers;
  const blocked = new Set();
  for (const s of sources) {
    if (!s || isLayerLocked(s)) return false;
    blocked.add(s.id);
    descendants(s.id).forEach(id => blocked.add(id));
  }
  if (targetParentId && blocked.has(targetParentId)) return false;
  let parentDepth = 0;
  for (let p = targetParentId; p && parentDepth < 10;) {
    const par = layers.find(x => x.id === p);
    if (!par) return false;
    parentDepth++; p = par.parent || '';
  }
  const subtreeDepth = id => {
    const kids = layers.filter(x => x.parent === id);
    return kids.length ? Math.max(...kids.map(k => 1 + subtreeDepth(k.id))) : 0;
  };
  const maxSub = Math.max(...sources.map(s => subtreeDepth(s.id)));
  return parentDepth + maxSub <= 4;
}
function parentRow(L) {   // 소속 그룹 바꾸기 (자기 자신·자기 안의 그룹은 못 고르게)
  const bad = descendants(L.id), groups = S.draft.layers.filter(g => g.type === 'group' && g.id !== L.id && !bad.has(g.id));
  if (!groups.length && !L.parent) return hint('그룹이 있으면 여기서 요소를 그룹 안으로 옮길 수 있어요.');
  return row('소속 그룹', pick([['', '없음 (화면)'], ...groups.map(g => [g.id, g.name || '그룹'])], () => L.parent || '', x => {
    setLayerParent(L, x);
  }, () => { UI.list(); UI.props(); }));
}
const round2 = v => Math.round(v * 100) / 100;
const nodeOf = id => fwin()?.document.querySelector(`.ly[data-id="${id}"]`);
function alignRow(L, v) {   // 부모(그룹 또는 화면) 안에서 가로·세로 정렬. 미리보기에 그려진 실제 크기를 기준으로 해요.
  const go = (axis, mode) => {
    const n = nodeOf(L.id); if (!n) return notice('미리보기에 보이는 요소만 정렬할 수 있어요.');
    const PW = n.parentElement.clientWidth, PH = n.parentElement.clientHeight, q = { ...layerPos(L, v) };
    if (axis === 'x' && n.dataset.imageMoveWidth) {
      const travel = n.ownerDocument.defaultView.innerWidth - n.offsetWidth;
      const target = { s: 0, c: travel / 2, e: travel }[mode];
      q.x = round2(q.x + (target - n.getBoundingClientRect().left) / Number(n.dataset.imageMoveWidth) * 100);
    } else if (axis === 'x') q.x = round2({ s: 0, c: (PW - n.offsetWidth) / 2, e: PW - n.offsetWidth }[mode] / PW * 100);
    else if (n.dataset.imageMoveHeight) {
      const w = n.ownerDocument.defaultView;
      const travel = w.innerHeight - n.offsetHeight;
      const target = { s: 0, c: travel / 2, e: travel }[mode];
      q.y = round2(q.y + (target - n.getBoundingClientRect().top - w.scrollY) / Number(n.dataset.imageMoveHeight) * 100);
    } else q.y = round2({ s: 0, c: (PH - n.offsetHeight) / 2, e: PH - n.offsetHeight }[mode] / PH * 100);
    L[v] = q; if (v === 'm') L.mobileIndependent = true; push(); UI.props();
  };
  const b = (t, title, axis, mode) => { const x = btn(t, () => go(axis, mode)); x.title = title; return x; };
  return el('div', {}, row('정렬', el('div', { className: 'tm-align-bar' },
    b('⇤', '왼쪽', 'x', 's'), b('↔', '가로 가운데', 'x', 'c'), b('⇥', '오른쪽', 'x', 'e'),
    el('i', { className: 'tm-align-sep', ariaHidden: 'true' }),
    b('⤒', '위쪽', 'y', 's'), b('↕', '세로 가운데', 'y', 'c'), b('⤓', '아래쪽', 'y', 'e'))),
    hint(L.parent ? '소속 그룹 안에서 정렬해요.' : '화면 안에서 정렬해요.'));
}
function distribute(G, axis, v) {   // 그룹 안 요소를 같은 간격으로 펼쳐요 (3개 이상)
  const kids = S.draft.layers.filter(c => c.parent === G.id && !c.hidden && !isLayerLocked(c)).map(c => ({ c, n: nodeOf(c.id) })).filter(k => k.n);
  if (kids.length < 3) return notice('균등 분배는 보이는 요소가 3개 이상일 때 돼요.');
  const x = axis === 'x', size = k => x ? k.n.offsetWidth : k.n.offsetHeight, P = x ? kids[0].n.parentElement.clientWidth : kids[0].n.parentElement.clientHeight;
  kids.forEach(k => { k.at = x ? k.n.offsetLeft : k.n.offsetTop; }); kids.sort((a, b) => a.at - b.at);
  const first = kids[0].at, end = kids.at(-1).at + size(kids.at(-1)), gap = (end - first - kids.reduce((s, k) => s + size(k), 0)) / (kids.length - 1);
  let cur = first; kids.forEach(k => { k.c[v] = { ...(k.c[v] || k.c.d), [axis]: round2(cur / P * 100) }; cur += size(k) + gap; });
  push(); UI.props();
}
const groupShapeRow = (get, set) => row('도형', pick([['', '기본'], ['circle', '원형'], ['square', '사각형']], get, set));
function groupPresetRow(G) {
  const v = S.view, locked = isLayerLocked(G);
  const mobileRatio = v === 'm' && S.draft.layout === 'dashboard' && S.draft.homeMode !== 'layers';
  const setRatio = mobileRatio ? ar => { G.m = { ...layerPos(G, 'm'), ar }; G.mobileIndependent = true; } : val => { G.ar = val; };
  const chips = el('div', { className: 'tm-row2' }, ...Object.entries(GP).map(([n, P]) => btn(n, () => {
    const { ar, rot, ...f } = P; Object.assign(G, f);
    if (ar !== undefined && !locked) setRatio(ar);
    if (rot !== undefined && !locked) {
      if (mobileRatio) { G.m = { ...layerPos(G, 'm'), r: rot }; G.mobileIndependent = true; }
      else G.d = { ...G.d, r: rot };
    }
    push(); UI.props();
  })));
  return el('div', { style: 'display:grid;gap:6px' }, row('빠른 스타일', chips), hint('유리·폴라로이드·하단 띠지처럼 한 번에 입혀요.'));
}
function groupLayoutControls(G) {
  const v = S.view, set = k => val => { G[k] = val; };
  const rawG = S.draft?.layers.find(x => x.id === G.id) || G;
  const locked = isLayerLocked(rawG);
  const mobileRatio = v === 'm' && S.draft.layout === 'dashboard' && S.draft.homeMode !== 'layers';
  const setRatio = mobileRatio ? ar => { G.m = { ...layerPos(G, 'm'), ar }; G.mobileIndependent = true; } : set('ar');
  const setFixedH = h => {
    const cur = { ...layerPos(rawG, v) };
    if (h > 0) cur.h = h; else delete cur.h;
    rawG[v] = cur;
    if (v === 'm') rawG.mobileIndependent = true;
  };
  const layout = G.layout || 'free';
  const hMode = G.hMode || (layout !== 'free' ? 'auto' : 'ratio');
  const defaultClip = layout === 'free' || G.rad > 0 || !!G.clip || !!G.groupShape || G.gs === 'polaroid' || G.gs === 'window';
  return [
    row('그룹 배치', pick([['free', '자유 좌표'], ['row', '가로 나열 (Row)'], ['col', '세로 쌓기 (Col)'], ['grid', '격자 (Grid)']], () => layout, x => {
      G.layout = x;
      if (x !== 'free' && (!G.hMode || G.hMode === 'ratio')) G.hMode = 'auto';
    }, () => UI.props())),
    ...(layout !== 'free' ? [
      row('요소 간격', ...range(() => G.gap ?? 12, set('gap'), -80, 80, 1, x => x + 'px')),
      row('교차 정렬', pick([['stretch', '늘리기 (꽉 채움)'], ['start', '시작'], ['center', '가운데'], ['end', '끝']], () => G.gAlign || 'stretch', set('gAlign'))),
      ...(layout === 'grid' ? [
        row('열 개수', ...range(() => G.cols || 2, set('cols'), 1, 6, 1, x => x + '열')),
        row('열 비율', textIn(() => G.colTemplate || '', set('colTemplate'), { maxLength: 60, placeholder: '예: 2fr 1fr (비우면 균등)' })),
      ] : [
        row('줄 맞춤', pick([['start', '시작'], ['center', '가운데'], ['end', '끝'], ['between', '양끝 벌리기']], () => G.gJustify || 'start', set('gJustify'))),
        ...(layout === 'row' ? [check('공간 부족 시 줄바꿈', () => G.gWrap, set('gWrap'))] : []),
      ]),
      ...(S.view === 'm' ? [check('모바일에서 1열 세로 쌓기', () => G.mStack !== false, set('mStack'))] : []),
    ] : []),
    groupShapeRow(() => G.groupShape || '', value => { G.groupShape = value; }),
    row('높이 방식', pick([['auto', '내용에 맞춤 (자동)'], ['ratio', '비율 고정'], ['fixed', '직접 지정 (px)']], () => hMode, set('hMode'), () => UI.props())),
    ...(!locked && hMode === 'ratio' ? [row(mobileRatio ? '모바일 비율' : '높이 비율', ...range(() => (mobileRatio ? layerPos(G, 'm').ar : null) ?? G.ar, setRatio, 10, 300, 1, x => x + '%'))] : []),
    ...(!locked && hMode === 'fixed' ? [row('높이 (px)', ...sizeRange(() => layerPos(rawG, v).h || 0, setFixedH, 0, 2000, '그룹 높이', '자동'))] : []),
    check('높이를 넘치는 내용 자르기', () => typeof G.gClip === 'boolean' ? G.gClip : defaultClip, set('gClip')),
    ...(G.gs === 'window' ? [row('창 제목 바', textIn(() => G.winTitle || '', set('winTitle'), { maxLength: 40, placeholder: '비우면 기본 dots 바' }))] : []),
  ];
}
const KIND = { text: ['T', '글자'], image: ['▣', '이미지'], recent: ['≡', '최근 글'], clock: ['◷', '현재 시간'], date: ['◫', '날짜'], calendar: ['▦', '캘린더'], events: ['≡', '오늘 일정'],
  menu: ['☰', '사이트 메뉴'], group: ['▢', '그룹'], dashboard: ['▢', '대시보드 카드'], button: ['▭', '버튼'], dday: ['⏳', 'D-day'], ticker: ['⇆', '전광판'], shape: ['◇', '구분선·도형'], banner: ['↗', '배너 전체 보기'], 'banner-list': ['≡', '배너 목록'], music: ['♪', '음악 미니'] };
const kindOf = L => L.element ? KIND[L.kind === 'link' ? 'button' : L.kind] || KIND.group : KIND[L.type === 'widget' ? L.kind || 'recent' : L.type];

// ---- 입력 부품 (값이 바뀌면 push) ----
const row = (label, ...ctrls) => el('div', { className: 'tm-f' }, el('span', { textContent: label }), ...ctrls);
function range(get, set, min, max, step = 1, fmt = v => v) {
  const i = el('input', { type: 'range', min, max, step, value: get() }), o = el('output', { textContent: fmt(get()) });
  i.oninput = () => { set(+i.value); o.textContent = fmt(+i.value); push(); };
  return [i, o];
}
// fallback: 값을 정하지 않았을 때 화면에 실제로 보이는 크기(px). 슬라이더가 0이 아니라 지금 크기에서 시작해서,
// 살짝 움직여도 글자가 갑자기 작아지지 않아요. 손대기 전까지는 “기본”으로 남아(저장하지 않아) 반응형 크기가 유지돼요.
function sizeRange(get, set, min, max, label, emptyLabel = '', fallback = () => 0) {
  const unset = () => !Number(get());
  const initial = () => Number(get()) || Math.min(max, Math.max(min, Math.round(fallback() || 0))) || min;
  const slider = el('input', { type: 'range', min, max, step: 1, value: initial(), ariaLabel: label });
  const number = el('input', { type: 'number', className: 'tm-size-number', min, max, step: 1, value: initial(), ariaLabel: label + ' (px 직접 입력)' });
  const unit = el('span', { className: 'tm-size-unit', textContent: unset() && emptyLabel ? emptyLabel : 'px' });
  const apply = value => {
    slider.value = value; unit.textContent = !value && emptyLabel ? emptyLabel : 'px';
    if (unset() && value === initial()) return;      // 기본 크기를 그대로 둔 채 칸만 눌렀다 나가면 저장하지 않아요
    if (Number(get()) !== value) { set(value); push(); }
  };
  slider.oninput = () => { number.value = slider.value; apply(+slider.value); };
  number.oninput = () => {
    if (number.value === '') return;
    const value = Math.round(number.valueAsNumber);
    if (Number.isFinite(value) && value >= min && value <= max) apply(value);
  };
  const commit = () => {
    const value = number.value === '' || !Number.isFinite(number.valueAsNumber) ? initial() : Math.max(min, Math.min(max, Math.round(number.valueAsNumber)));
    number.value = value; apply(value);
  };
  number.onchange = commit; number.onblur = commit;
  number.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } };
  return [slider, el('span', { className: 'tm-size-entry' }, number, unit)];
}
function color(get, set, def, emptyLabel = '기본') {
  const isTok = () => String(get() || '').startsWith('token:');
  const hexVal = () => isTok() ? def : (get() || def);
  const i = el('input', { type: 'color', value: hexVal() }), x = el('button', { type: 'button', className: 'tm-x', textContent: emptyLabel, hidden: !get() });
  const mark = () => {
    const v = get();
    i.classList.toggle('unset', !v || isTok());
    i.title = isTok() ? `테마 색 연동: ${COLOR_TOKEN_LABELS[v] || v}` : v ? '' : '지정 안 함 (누르면 고를 수 있어요)';
  };
  mark();
  i.oninput = () => { set(i.value); x.hidden = false; mark(); push(); };
  x.onclick = () => { set(''); i.value = def; x.hidden = true; mark(); push(); };
  return [i, x];
}
function withAlpha(value, percent = 100) {
  if (!value || String(value).startsWith('token:')) return value || '';
  const alpha = value.length === 9 ? parseInt(value.slice(7), 16) / 255 : 1;
  return value.slice(0, 7) + Math.round(alpha * percent / 100 * 255).toString(16).padStart(2, '0');
}
function alphaColor(get, set, def = '#ffffff') {
  const picker = el('details', { className: 'tm-alpha-picker' });
  const swatch = el('span', { className: 'tm-color-swatch' }), label = el('span');
  const trigger = el('summary', {}, swatch, label);
  const isTok = v => String(v || '').startsWith('token:');
  const hue = el('input', { type: 'color', value: isTok(get()) ? def : (get() || def).slice(0, 7) }); hue.setAttribute('aria-label', '배경 색상');
  const hex = el('input', { type: 'text', maxLength: 16, value: get() || '', spellcheck: false }); hex.setAttribute('aria-label', 'HEX 색상 (#RRGGBB 또는 #RRGGBBAA)');
  const alpha = el('input', { type: 'range', min: 0, max: 100, step: 1 }); alpha.setAttribute('aria-label', '배경 불투명도');
  const output = el('output');
  const sync = () => {
    const value = get();
    if (isTok(value)) {
      swatch.style.backgroundColor = def;
      label.textContent = '테마: ' + (COLOR_TOKEN_LABELS[value] || value);
      hue.value = def; hex.value = value; alpha.value = 100; output.textContent = '연동';
      return;
    }
    swatch.style.backgroundColor = value || 'transparent';
    label.textContent = value || '없음'; hue.value = (value || def).slice(0, 7); hex.value = value || '';
    alpha.value = value?.length === 9 ? Math.round(parseInt(value.slice(7), 16) / 255 * 100) : 100;
    output.textContent = alpha.value + '%';
  };
  const commit = value => { set(value); sync(); push(); };
  const paint = () => commit(hue.value + Math.round(+alpha.value / 100 * 255).toString(16).padStart(2, '0'));
  hue.oninput = paint; alpha.oninput = paint;
  hex.onchange = () => { const value = hex.value.trim(); if (/^#(?:[\da-f]{6}|[\da-f]{8})$/i.test(value)) commit(value.toLowerCase()); else if (!value) commit(''); else sync(); };
  const panel = el('div', { className: 'tm-color-panel' }, hue, hex, el('label', {}, '불투명도', alpha, output), btn('배경색 없음', () => commit('')));
  picker.append(trigger, panel); sync(); return [picker];
}
function pick(opts, get, set, after) {
  const s = el('select'); opts.forEach(([v, l]) => s.append(new Option(l, v))); s.value = String(get());
  s.onchange = () => { set(s.value); push(); after?.(); }; return s;
}
function check(label, get, set, after) {
  const i = el('input', { type: 'checkbox', checked: !!get() });
  i.onchange = () => { set(i.checked); push(); after?.(); };
  return el('label', { className: 'tm-check' }, i, label);
}
function textIn(get, set, props = {}, after) {
  const i = el(props.rows ? 'textarea' : 'input', { value: get(), ...props });
  i.oninput = () => { set(i.value); push(); after?.(); }; return i;
}
const btn = (text, fn, cls = '') => { const b = el('button', { type: 'button', textContent: text, className: cls }); b.onclick = e => { e.stopPropagation(); run(async () => fn()); }; return b; };
const h3 = (t, ...right) => el('h3', {}, t, ...right);
const hint = t => el('p', { className: 'hint', textContent: t });
const fold = (title, open, ...kids) => {
  const sum = Array.isArray(title)
    ? el('summary', {}, ...title.map(t => typeof t === 'string' ? el('span', { className: 'tm-fold-title', textContent: t }) : t))
    : el('summary', {}, el('span', { className: 'tm-fold-title', textContent: title }));
  return el('details', { className: 'tm-fold', open }, sum, el('div', {}, ...kids));
};
// 요소 목록에서 접어 둔 카드·그룹 (이 창에서만 기억해요)
const folded = new Set();
const globalFoldOpen = new Set([
  'bg-pc', 'bg-mobile', 'fx-bg', 'fx-screen',
  'pal-dash', 'pal-frame', 'pal-site', 'pal-card',
  'pg-body', 'pg-space',
  'c-presets', 'c-common', 'c-card', 'c-planet', 'c-grad', 'c-star',
]);
function globalFold(key, title, ...kids) {
  const f = fold(title, globalFoldOpen.has(key), ...kids);
  f.dataset.foldKey = key;
  f.ontoggle = () => { if (f.open) globalFoldOpen.add(key); else globalFoldOpen.delete(key); };
  return f;
}
const devBadge = (mode, text) => el('span', { className: 'tm-dev-badge ' + (mode === 'm' ? 'is-m' : 'is-pc'), textContent: text || (mode === 'm' ? '모바일 CSS' : 'PC') });
const devBox = (mode, scopeText, refText, ...kids) => el('div', { className: 'tm-dev-box ' + (mode === 'm' ? 'is-m' : 'is-pc') },
  el('div', { className: 'tm-dev-box-head' },
    el('span', { style: 'display:inline-flex;align-items:center;gap:6px' }, devBadge(mode), scopeText),
    ...(refText ? [el('span', { className: 'tm-dev-ref', textContent: refText })] : [])),
  ...kids);
function devSwitch(mCount = 0) {
  const isM = S.view === 'm';
  const pcBtn = btn('PC · 데스크톱', () => setView('d'));
  pcBtn.dataset.dev = 'd'; pcBtn.setAttribute('aria-pressed', String(!isM));
  const mBtn = btn('모바일 CSS', () => setView('m'));
  mBtn.dataset.dev = 'm'; mBtn.setAttribute('aria-pressed', String(isM));
  if (mCount > 0) mBtn.append(el('span', { className: 'tm-dev-cnt', textContent: String(mCount) }));
  return el('div', { className: 'tm-dev-switch', role: 'group', 'aria-label': '편집 화면 기기 전환' }, pcBtn, mBtn);
}
function eventDisplayFields(get, set, limit, presetDefault = false) {
  return [
    row('일정 스타일', pick([...(presetDefault ? [['', '프리셋 기본']] : []), ['plain', '기본 목록'], ['highlight', '첫 일정 강조']], () => get('eventStyle') || (presetDefault ? '' : 'plain'), set('eventStyle'))),
    row('최대 표시 개수', pick([[0, `기본 (${limit}개)`], ...Array.from({ length: 10 }, (_, i) => [i + 1, (i + 1) + '개'])], () => get('eventLimit') || 0, value => set('eventLimit')(Number(value)))),
    row('일정 배치', pick([['', '기본'], ['list', '일정마다 한 줄'], ['inline', '한 줄에 모아 표시']], () => get('eventLayout') || '', set('eventLayout'))),
    check('일정 시작 시간 표시', () => get('eventTime') !== false, set('eventTime')),
  ];
}
// 복제본 카드 순서 바꾸기: 목록의 위·아래 버튼. 메인에서는 카드끼리 자리를 바꿔요(frame-edit.js·dashboard.js의 applyCardOrder).
function moveCard(card, step) {
  const grid = S.draft.dashboard, ids = dashboardCardLayers().map(c => c.card).filter(id => id !== 'sidebar');
  const order = [...(grid.order || []).filter(id => ids.includes(id)), ...ids.filter(id => !(grid.order || []).includes(id))];
  const from = order.indexOf(card), to = from + step;
  if (from < 0 || to < 0 || to >= order.length) return;
  const other = order[to];
  if (grid[card]?.locked || grid[other]?.locked) return notice('카드의 위치 잠금을 해제한 뒤 순서를 바꿀 수 있어요.');
  [order[from], order[to]] = [order[to], order[from]];
  grid.order = order;
  // 자유 배치(미리보기에서 카드를 끌어 옮긴 화면)는 격자 자리가 없어서, 두 카드의 위치·크기를 맞바꿔요.
  for (const view of ['d', 'm']) {
    const a = grid[card]?.free?.[view], b = grid[other]?.free?.[view];
    if (!a || !b) continue;
    grid[card] = { ...grid[card], free: { ...grid[card].free, [view]: { ...b, z: a.z } } };
    grid[other] = { ...grid[other], free: { ...grid[other].free, [view]: { ...a, z: b.z } } };
  }
  push(); UI.list(); UI.props();
}
function dashboardProps(layer) {
  const { id, name, element, kind } = layer, view = S.view;
  const get = key => () => dashboardItemData(id)[key];
  const set = key => value => setDashboardItem(id, key, value);
  const reset = key => { set(key)(null); push(); UI.props(); };
  const fields = [el('div', { className: 'tm-props-head' }, el('strong', { textContent: name + ' 설정' }))];
  fields.push(hint('구버전 프리셋 구조예요. 상단의 “사본으로 신버전 변환” 버튼을 누르면 그룹·여백·테두리를 자유롭게 편집할 수 있어요.'));
  if (!element || layer.copyOfCard) {
    if (layer.card === 'banners') {
      const list = layer.copyOfCard
        ? dashboardElementLayers().find(item => item.parentElement === element && item.copySource === 'banners-list')
        : dashboardElementLayers().find(item => item.element === 'banners-list');
      if (list) fields.push(check('홈에 배너 목록 표시', () => !dashboardItemData(list.id).hidden,
        show => setDashboardItem(list.id, 'hidden', !show), () => UI.list()));
    }
    if (layer.card === 'music') fields.push(fold('음악 디자인', true,
      row('배치', pick([['', '프리셋 기본'], ['vertical', '세로 앨범형'], ['cover-row', '가로 앨범형']], () => get('musicLayout')() || '', set('musicLayout'), () => UI.props())),
      ...(get('musicLayout')() ? [
        row('커버 모양', pick([['square', '정사각형'], ['wide', '와이드'], ['round', '원형']], () => get('musicCover')() || 'square', set('musicCover'))),
        row('커버 크기', ...sizeRange(get('musicCoverSize'), set('musicCoverSize'), 0, 400, '앨범 커버 크기', '자동')),
      ] : [])));
    if (!S.draft.frame) fields.push(row('색상', pick([['', '기본 톤'], ['white', '화이트'], ['gray', '웜 그레이'], ['black', '블랙']], () => get('tone')() || '', set('tone'))));
    for (const [key, label, fallback] of [['background', '배경색', '#ffffff'], ['ink', '글자색', '#111111'], ['accent', '강조색', '#111111']]) {
      fields.push(row(label, ...color(() => get(key)() || '', set(key), fallback, '톤 기본색')));
    }
  } else {
    if (S.draft.frame === 'k' && (layer.copySource || element) === 'kv-copy') {
      fields.push(
        row('포인트선과 글자 간격 (px)', ...sizeRange(() => get('lineGap')() ?? 14, set('lineGap'), 0, 120, '포인트선과 글자 간격')),
        row('포인트선 두께 (px)', ...sizeRange(() => get('lineWidth')() ?? 2, set('lineWidth'), 0, 20, '포인트선 두께')),
        row('포인트선 길이 (px)', ...sizeRange(get('lineLength'), set('lineLength'), 0, 1000, '포인트선 길이', '자동')),
      );
    }
    if (kind === 'group' && layer.shape) fields.push(groupShapeRow(() => get('groupShape')() || '', set('groupShape')));
    if (kind === 'text' || kind === 'link') {
      fields.push(row('내용', textIn(() => get('text')() ?? fwin()?.WakkuDashboard?.defaultText(id) ?? '', set('text'), { rows: 2, maxLength: 2000 })),
        btn('원래 문구 사용', () => reset('text')));
    }
    const introLink = (layer.copySource || element) === 'intro-link';
    if (introLink) fields.push(row('소개 열기', pick([['page', '페이지 이동'], ['popup', '팝업']], () => get('openMode')() || 'page', set('openMode'), () => UI.props())));
    const popup = introLink && get('openMode')() === 'popup';
    if (kind === 'link') {
      fields.push(introLink
        ? introLinkRow(() => get('link')() || '', set('link'), popup)
        : row('이동할 곳', textIn(() => get('link')() || '', set('link'), { maxLength: 500 })));
    }
    if (popup) fields.push(btn('소개 팝업 미리보기', () => fwin()?.WakkuIntroOpen?.(get('link')())));
    if (kind === 'clock') fields.push(row('형식', pick([['', '기본'], ['12', '12시간 (AM/PM)'], ['24', '24시간']], () => get('fmt')() || '', set('fmt'))),
      check('초 표시', get('sec'), set('sec')));
    if (kind === 'date') fields.push(row('날짜 형식', pick(S.draft.frame
      ? [['', '기본 (틀 디자인)'], ['d', '5'], ['dd', '05'], ['md', '12.05 (월.일)'], ['ko', '12월 5일'], ['short', '2026.12.05']]
      : [['', '기본'], ['short', '연.월.일'], ['ko', '한글 날짜']], () => get('fmt')() || '', set('fmt'))));
    if (kind === 'recent' || kind === 'banners') {
      fields.push(row(kind === 'recent' ? '보일 글 수' : '보일 배너 수', ...range(() => get('rows')() || (kind === 'recent' ? 5 : 6), set('rows'), 1, kind === 'recent' ? 10 : 6)));
    }
    if (kind === 'banners') fields.push(
      row('배너 표시 줄', pick([[0, '기본'], [1, '1줄 표시'], [2, '2줄 표시']], () => get('bannerLines')() || 0, value => set('bannerLines')(Number(value)))),
      check('최상위에 내 배너 표시', () => !!get('bannerOwn')(), set('bannerOwn')));
    if ((layer.copySource || element) === 'date-events') fields.push(...eventDisplayFields(key => get(key)(), set, S.draft.frame ? 3 : 1, true));
    if (kind === 'recent') fields.push(check('게시판 이름', () => get('board')() !== false, set('board')),
      check('날짜', () => get('date')() !== false, set('date')));
    const size = view === 'm' ? 'ms' : 'size';
    // 정하지 않은 크기는 미리보기에 지금 보이는 크기에서 시작해요(틀·카드마다 기본 크기가 달라요).
    const shown = () => { try { const n = fwin()?.document.querySelector(`[data-dash-id="${id}"]`); return n ? parseFloat(fwin().getComputedStyle(n).fontSize) : 0; } catch { return 0; } };
    fields.push(fold('글자 꾸미기', true,
      row(view === 'm' ? '모바일 글자 크기' : '글자 크기', ...sizeRange(get(size), set(size), 0, 400, '글자 크기', '기본', shown)),
      row('글자색', ...color(() => get('color')() || '', set('color'), inkNow(), '기본')),
      row('글꼴', fontPicker(() => get('font')() || '', set('font'))),
      row('굵기', pick([['', '기본'], ...WEIGHTS], () => get('weight')() || '', set('weight'))),
      check('기울임', get('italic'), set('italic')),
      row('정렬', pick([['', '기본'], ['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']], () => get('align')() || '', set('align'))),
      row('자간', ...range(() => get('spacing')() ?? 0, set('spacing'), -20, 60, 1, x => (x / 100).toFixed(2) + 'em'))),
      row('배경색', ...alphaColor(() => get('bgc')() || '', set('bgc'), '#ffffff')),
      row('투명도', ...range(() => get('opacity')() ?? 100, set('opacity'), 0, 100)));
  }
  fields.push(check(element ? '요소 표시' : '카드 표시', () => !layer.hidden, show => set('hidden')(!show), () => UI.list()));
  fields.push(fold('움직임', false, ...motionControls(key => get(key)(), (key, value) => set(key)(value))));
  if (isLayerLocked(layer)) return fields;
  const detached = !!get('detached')();
  if (element && !layer.copySource) fields[0].append(btn(detached ? '원래 그룹으로 돌려보내기' : '카드·그룹 밖으로 분리', () => {
    if (!detached) {
      const geometry = fwin()?.WakkuDashboard?.measureElement(id);
      if (!geometry) return notice('미리보기를 불러온 뒤 다시 시도해 주세요.');
      set('floating')({ [view]: geometry });
    }
    set('detached')(!detached);
    push(); UI.list(); UI.props();
  }));
  if (S.draft.frame) {
    if (!element) return fields.concat(frameCardProps(layer, view));
    if (window.WakkuFrameElements[element]?.fixed) return fields.concat(
      hint('타이틀 바의 위치는 고정돼요. 미리보기의 파란 모서리를 끌어 크기를 바꿀 수 있어요.'),
      btn('기본 크기로 되돌리기', () => reset(view)),
    );
  }
  const pos = el('div', { className: 'tm-pos' });
  for (const [key, label, min] of [['x', detached ? '화면 가로 위치 %' : '가로 이동 %'], ['y', detached ? '화면 세로 위치 %' : '세로 이동 %'], ['w', '너비 %', .01], ['r', '회전°']]) {
    const input = el('input', { type: 'number', step: 'any', min: min ?? '', value: dashboardItemPos(id, view)[key] });
    const apply = commit => {
      const current = dashboardItemPos(id, view);
      if (input.value === '') {
        if (!commit) return;
        input.value = current[key]; return;
      }
      if (!Number.isFinite(input.valueAsNumber)) { if (commit) input.value = current[key]; return; }
      const next = Math.max(min ?? -Infinity, input.valueAsNumber);
      if (commit) input.value = next;
      setDashboardItemPosition(id, view, { ...current, [key]: next, ...(key === 'w' ? { sizedWidth: true } : {}) });
      push();
    };
    input.oninput = () => apply(false);
    input.onchange = () => apply(true);
    input.onblur = () => apply(true);
    pos.append(el('label', {}, label, input));
  }
  fields.push(fold(view === 'm' ? '위치 · 크기 (모바일)' : '위치 · 크기 (PC)', !element || detached, pos,
    ...(detached ? [] : [btn('기본 배치로 되돌리기', () => reset(view))])));
  return fields;
}
// DASHBOARD 왼쪽 메뉴 너비: 메인과 게시판 같은 하위 화면 모두 이 너비로 고정되고, 본문은 나머지를 채워요.
function dashboardSideBlock() {
  const grid = S.draft.dashboard;
  return globalFold('pal-dash', '하위 화면 · 왼쪽 메뉴',
    row('하위 화면 모양', pick([['', '1안 · 전체 화면, 메뉴 왼쪽 고정'], ['frame', '2안 · 메인 틀 유지, 오른쪽에 내용']], () => grid.subLayout || '', x => { if (x) grid.subLayout = x; else delete grid.subLayout; })),
    row('메뉴 너비', ...range(() => grid.side || 196, x => { grid.side = x; }, 120, 360, 4, x => x + 'px')),
    btn('기본 너비로', () => { delete grid.side; push(); UI.global(); }),
    hint('1안은 메뉴가 화면 왼쪽에 고정되고 본문이 남은 폭을 채워요. 2안은 메인과 같은 카드 틀 안에서 메뉴는 왼쪽, 게시판 내용은 오른쪽 카드에 나와요. 메뉴를 넓히면 본문이 그만큼 좁아져요.'));
}
// DESKTOP·NEWSPAPER 창: 타이틀 바 표시와 자유 배치(위치·크기·겹침 순서)
function frameCardProps(layer, view) {
  const card = layer.card, title = `dash-el-${card}-label`;
  const saved = () => S.draft.dashboard[card]?.free?.[view];
  const now = () => fwin()?.WakkuDashboard?.layout() || {};
  const change = (key, value) => {
    const positions = now(), base = positions[card] || saved();
    if (!base) return notice('숨긴 창은 먼저 “카드 표시”를 켜 주세요.', true);
    setFrameLayout(view, { ...positions, [card]: { ...base, [key]: value } });
  };
  const pos = el('div', { className: 'tm-pos' }), shown = now()[card] || saved() || {};
  for (const [key, label, min] of [['x', '가로 위치 %'], ['y', '세로 위치 px'], ['w', '너비 %', .01], ['h', '높이 px', 1]]) {
    const input = el('input', { type: 'number', step: 'any', min: min ?? '', value: shown[key] ?? '' });
    const apply = commit => {
      if (input.value === '' || !Number.isFinite(input.valueAsNumber)) return;
      const value = Math.max(min ?? -Infinity, input.valueAsNumber);
      if (commit) input.value = value;
      change(key, value);
    };
    input.oninput = () => apply(false);
    input.onchange = () => apply(true);
    input.onblur = () => apply(true);
    pos.append(el('label', {}, label, input));
  }
  return [
    check('타이틀 바 표시', () => !S.draft.dashboard.elements?.[card + '-label']?.hidden, show => setDashboardItem(title, 'hidden', !show), () => UI.list()),
    fold(view === 'm' ? '위치 · 크기 (모바일)' : '위치 · 크기 (PC)', true,
      hint('미리보기에서 창을 끌어 옮기고, 오른쪽 아래 모서리를 끌어 크기를 바꿔요. 한 번 바꾸면 이 화면은 자유 배치가 돼요.'), pos,
      btn('맨 앞으로', () => change('z', Math.min(99, Math.max(1, ...Object.values(now()).map(p => p.z || 1)) + 1))),
      btn('모든 창을 기본 배치로', () => resetFrameLayout(view))),
  ];
}
function motionControls(get, set, multiple = false) {
  return [
    row('움직임', pick([['', multiple ? '개별 설정' : '프리셋 기본'], ...ANIMS], () => get('anim') || '', value => { if (value || !multiple) set('anim', value); })),
    row('세기', ...range(() => get('amp') ?? 30, value => set('amp', value), 0, 100)),
    row('속도', ...range(() => get('speed') ?? 100, value => set('speed', value), 10, 300, 5, value => value + '%')),
    row('깊이감', ...range(() => get('depth') ?? 0, value => set('depth', value), -100, 100, 5)),
  ];
}
function bulkLayerProps(chosen) {
  const settings = item => item.card ? dashboardItemData(item.id) : item;
  const get = key => {
    const value = settings(chosen[0])[key];
    return chosen.every(item => settings(item)[key] === value) ? value : undefined;
  };
  const set = (key, value) => {
    for (const item of chosen) {
      if (item.card) setDashboardItem(item.id, key, value);
      else item[key] = value;
    }
  };
  const width = el('input', { type: 'number', min: 1, max: 10000, placeholder: '유지', ariaLabel: '일괄 너비 (px)' });
  const height = el('input', { type: 'number', min: 1, max: 10000, placeholder: '유지', ariaLabel: '일괄 높이 (px)' });
  const applySize = btn('크기 적용', () => {
    if (!width.reportValidity() || !height.reportValidity()) return;
    if (width.value || height.value) applyBulkLayerSize(chosen, width.valueAsNumber, height.valueAsNumber);
  });
  const movable = groupableSelection(chosen.map(c => c.id));
  const validGroups = movable.length >= 2 && S.draft?.layers ? S.draft.layers.filter(g => g.type === 'group' && canReparentLayers(movable, g.id)) : [];
  const moveRow = movable.length >= 2 && (validGroups.length > 0 || movable.some(item => item.parent))
    ? [row('소속 그룹', pick([['__keep__', '그룹으로 일괄 이동…'], ['', '없음 (화면)'], ...validGroups.map(g => [g.id, g.name || '그룹'])], () => '__keep__', target => {
      if (target === '__keep__') return;
      movable.forEach((item, idx) => { if ((item.parent || '') !== target) setLayerParent(item, target, idx); });
      if (target) folded.delete(target);
    }, () => { UI.list(); UI.props(); syncLayerSelection(); notice(`${movable.length}개 요소를 이동했어요.`); }))] : [];
  const canGroup = movable.length >= 2;
  return fold(chosen.length + '개 요소 일괄 편집', true,
    row('너비 (px)', width), row('높이 (px)', height),
    el('div', { className: 'tm-row2' }, applySize, ...(canGroup ? [btn('그룹으로 묶기', () => groupSelectedLayers(chosen.map(c => c.id)))] : [])),
    ...moveRow,
    ...motionControls(get, set, true));
}
function fontPicker(get, set) {
  const family = f => `"${f || S.draft?.font || 'Pretendard Variable'}",'Pretendard Variable',sans-serif`;
  const load = f => {
    if (!f || f === 'Pretendard Variable' || document.querySelector(`link[data-font-preview="${f}"]`)) return;
    const link = el('link', { rel: 'stylesheet', href: f === 'Y이드스트릿' ? '../assets/fonts/yde-street.css' : 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(f) + '&display=swap' });
    link.dataset.fontPreview = f; document.head.append(link);
  };
  const id = 'tm-font-' + uid();
  const trigger = el('button', { type: 'button', className: 'tm-font-select', ariaLabel: '글꼴 선택', ariaHasPopup: 'listbox', ariaExpanded: 'false' });
  trigger.setAttribute('aria-controls', id);
  const list = el('div', { id, className: 'tm-font-options', popover: 'auto', role: 'listbox', ariaLabel: '글꼴' });
  const update = () => {
    const f = get() || ''; load(f || S.draft?.font);
    trigger.textContent = (f || '기본') + ' ▾'; trigger.style.fontFamily = family(f);
    [...list.children].forEach(b => b.setAttribute('aria-selected', String(b.dataset.font === f)));
  };
  const open = () => {
    if (!list.children.length) fonts().forEach(([f, label]) => {
      load(f || S.draft?.font);
      const option = el('button', { type: 'button', role: 'option', className: 'tm-font-option' });
      option.dataset.font = f; option.style.fontFamily = family(f);
      option.append(el('span', { textContent: label }), el('small', { textContent: '가나다 Aa 123' }));
      option.onclick = () => { set(f); update(); list.hidePopover(); trigger.focus(); push(); };
      option.onkeydown = e => {
        const buttons = [...list.children], i = buttons.indexOf(option);
        const next = { ArrowDown: (i + 1) % buttons.length, ArrowUp: (i - 1 + buttons.length) % buttons.length, Home: 0, End: buttons.length - 1 }[e.key];
        if (next !== undefined) { e.preventDefault(); buttons[next].focus(); }
        if (e.key === 'Escape') { e.preventDefault(); list.hidePopover(); trigger.focus(); }
      };
      list.append(option);
    });
    update();
    const r = trigger.getBoundingClientRect(), space = innerHeight - r.bottom - 12;
    const height = Math.min(320, Math.max(space, r.top - 12));
    Object.assign(list.style, { left: Math.max(8, Math.min(r.left, innerWidth - r.width - 8)) + 'px', width: r.width + 'px', maxHeight: height + 'px', top: space >= Math.min(200, height) ? r.bottom + 4 + 'px' : Math.max(8, r.top - height - 4) + 'px' });
    list.showPopover(); trigger.setAttribute('aria-expanded', 'true');
    (list.querySelector('[aria-selected="true"]') || list.firstChild)?.focus();
  };
  trigger.onclick = () => list.matches(':popover-open') ? list.hidePopover() : open();
  trigger.onkeydown = e => { if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); open(); } };
  list.addEventListener('toggle', e => trigger.setAttribute('aria-expanded', String(e.newState === 'open')));
  update();
  return el('div', { className: 'tm-font-picker' }, trigger, list);
}
const fonts = () => [['', '기본'], ...S.lib.fonts.map(f => [f, f])];
const badge = (t, cls = '') => el('span', { className: 'tm-badge ' + cls, textContent: t });

function variantToggle(key, compact = true) {
  if (!hasVariants(key)) return null;
  const cur = variantOf(key);
  const seg = el('span', { className: 'tm-vseg', role: 'group', ariaLabel: '프리셋 안 선택' });
  for (const [v, label] of compact ? [['v1', '1안'], ['v2', '2안']] : [['v1', '1안 · 원본'], ['v2', '2안 · 모던']]) {
    const b = btn(label, () => setBuiltinVariant(key, v));
    b.setAttribute('aria-pressed', String(cur === v));
    seg.append(b);
  }
  return seg;
}

function legacyWarningBanner() {
  if (S.builtin || !legacyThemeKind(S.draft)) return null;
  return el('div', { className: 'tm-warn' },
    el('strong', { textContent: '구버전 방식으로 제작된 테마예요' }),
    el('p', { textContent: '예전 카드·프리셋 구조로 저장되어 있어 일부 새 그룹 편집이나 정렬 기능이 제한됩니다. 신버전 구조로 변환하면 모든 요소를 자유롭게 수정할 수 있어요.' }),
    el('div', { className: 'tm-row2' },
      btn('사본으로 신버전 변환', () => convertCurrentTheme(true), 'primary'),
      btn('이 테마 바로 변환', () => convertCurrentTheme(false))));
}

// 기본 테마를 열었을 때 요소·배경 탭에 보이는 안내
function builtinCallout() {
  const k = S.builtin, b = BUILTIN[k];
  const v = variantOf(k), toggle = variantToggle(k, false);
  const actions = el('div', { className: 'tm-row2' },
    ...(toggle ? [toggle] : []),
    btn(hasVariants(k) ? `${v === 'v2' ? '2안' : '1안'} 복제해서 편집` : '복제해서 내 테마로 편집', () => newTheme(k, null, v), 'primary'));
  if (b.frame || v === 'v2') return el('div', { className: 'tm-callout' },
    el('strong', { textContent: `${b.name}${hasVariants(k) ? ` (${v === 'v2' ? '2안' : '1안'})` : ''}은(는) 미리보기 중이에요` }),
    el('p', { textContent: v === 'v2'
      ? '2안(모던 재구성) 시안을 미리 보고 있어요. 복제 버튼을 누르면 바로 수정 가능한 내 테마로 열려요.'
      : '바깥 틀을 바꾸는 테마예요. 1안(원본 구성) 또는 2안(모던 구성)을 골라 미리 본 뒤 복제하면 자유롭게 편집할 수 있어요.' }),
    actions);
  return el('div', { className: 'tm-callout' },
    el('strong', { textContent: `${b.name}은(는) 기본 테마예요` }),
    el('ul', {},
      el('li', { textContent: '코드로 된 원본이라 글자·위치·배경을 이 화면에서 바로 고칠 수는 없어요.' }),
      ...(k === 'c' ? [el('li', { textContent: '스티커와 배경 색감(성운·별·행성)은 미리보기 오른쪽 위 “메인 꾸미기”에서 고치면 사이트에 바로 저장돼요.' })] : []),
      el('li', { textContent: '자유롭게 바꾸고 싶으면 아래 버튼으로 내 테마를 만들어요. ' + (k === 'c' ? '지금 붙어 있는 스티커까지 그대로 옮겨 와요.' : '') })),
    actions);
}

// 최근 글에 보일 게시판 선택: 예전 관리자 > 자기소개·메인 꾸미기에 있던 설정이에요. 체크하면 바로 저장돼요.
function recentBoards() {
  const box = el('div', { className: 'tm-checks' });
  (async () => {
    S.boards ??= (await api('manage')).boards.filter(b => ['board', 'guestbook'].includes(b.type));
    for (const b of S.boards) {
      const i = el('input', { type: 'checkbox', checked: !!+b.show_recent });
      i.onchange = () => run(async () => {
        b.show_recent = i.checked ? 1 : 0;
        await api('recent_boards_save', { ids: S.boards.filter(x => +x.show_recent).map(x => +x.id) });
        fwin()?.NHRender?.refreshRecent?.(); notice('최근 글 표시 게시판을 저장했어요.');
      });
      box.append(el('label', { className: 'tm-check' }, i, b.title + (+b.enabled ? '' : ' (비활성)')));
    }
    if (!S.boards.length) box.append(hint('게시판이 없어요.'));
  })().catch(e => notice(e.message || '게시판 목록을 불러오지 못했어요.', true));
  return box;
}

function bannerPanelControls(getB, patchB, onReset) {
  const ps = k => x => patchB({ [k]: x });
  const auto = (k, label, max, step = 1) => row(label, ...range(() => getB()[k] || 0, ps(k), 0, max, step, x => x ? x + 'px' : '기본'));
  return [
    h3('배너 항목 표시'),
    row('표시 형태', pick([['', '기본 (테두리 카드)'], ['image', '이미지만 (테두리·여백 없음)'], ['box', '박스형 (카드·배경)']], () => getB().bannerItemLook || '', ps('bannerItemLook'))),
    row('배너 이름', pick([['', '이미지 아래 표시'], ['hover', '마우스 올릴 때 표시'], ['hide', '숨기기']], () => getB().bannerName || '', ps('bannerName'))),
    row('배너 열 수', pick([[0, '자동'], [1, '1열'], [2, '2열'], [3, '3열'], [4, '4열'], [5, '5열'], [6, '6열']], () => getB().bannerColumns > 1 || getB().bannerColumnsFixed ? getB().bannerColumns : 0, x => {
      patchB({ bannerColumns: +x, bannerColumnsFixed: +x > 0 });
    })),
    row('배너 간격', ...range(() => getB().bannerGap ?? 12, ps('bannerGap'), 0, 40, 1, x => x + 'px')),
    row('이미지 비율', pick([['', '기본'], ['auto', '원본 비율 (auto)'], ['5/1', '5:1'], ['4/1', '4:1'], ['3/1', '3:1'], ['16/9', '16:9'], ['2/1', '2:1'], ['1/1', '1:1']], () => getB().bannerRatio || '', ps('bannerRatio'))),
    auto('bannerImageHeight', '이미지 높이', 300),
    row('이미지 맞춤', pick([['contain', '전체 보이기 (contain)'], ['cover', '칸 채우기 (cover)'], ['fill', '늘려 채움 (fill)']], () => getB().bannerFit || 'contain', ps('bannerFit'))),
    auto('bannerRadius', '모서리 둥글기', 60),
    row('항목 여백', ...range(() => getB().bannerItemPad ?? -1, ps('bannerItemPad'), -1, 40, 1, x => x < 0 ? '기본' : x + 'px')),
    row('항목 테두리', ...range(() => getB().bannerItemBw ?? -1, ps('bannerItemBw'), -1, 12, 1, x => x < 0 ? '기본' : x + 'px')),
    row('항목 테두리 색', ...color(() => getB().bannerItemBc || '', ps('bannerItemBc'), '#c9d3ea', '기본')),
    row('항목 배경색', ...alphaColor(() => getB().bannerItemBg || '', ps('bannerItemBg'), '#ffffff')),
    h3('패널 창 스타일'),
    row('프리셋', pick([['', '기본'], ['minimal', '미니멀'], ['glass', '유리'], ['card', '라운드 카드'], ['neon', '네온'], ['retro', '레트로 창']], () => getB().bannerStyle || '', ps('bannerStyle'))),
    auto('bannerWidth', '패널 너비', 1000, 10),
    row('패널 배경', ...alphaColor(() => getB().bannerBg || '', ps('bannerBg'), '#f2f1ed')),
    row('패널 글자', ...color(() => getB().bannerInk || '', ps('bannerInk'), '#111111')),
    row('패널 테두리', ...color(() => getB().bannerBorder || '', ps('bannerBorder'), '#111111')),
    ...(onReset ? [el('div', { className: 'tm-row2' }, btn('배너 패널 미리보기', () => fwin()?.WakkuBannerOpen?.()), btn('배너 패널 초기화', onReset))] : []),
  ];
}

function bannerProps(L) {
  const getB = () => L.banner || {}, patchB = obj => { L.banner = { ...getB(), ...obj }; };
  return fold('배너 디자인', true,
      hint('이 버튼으로 여는 파도타기 패널과 버튼 모양을 따로 꾸며요. 버튼은 바로 바뀌고, 패널은 아래 ‘배너 패널 미리보기’를 눌러 확인하세요.'),
      ...bannerPanelControls(getB, patchB));
}

const UI = {
  show(name) {
    document.querySelectorAll('[data-pane]').forEach(t => {
      const on = t.dataset.pane === name;
      t.setAttribute('aria-selected', String(on));
      $('pane-' + t.dataset.pane).hidden = !on;
    });
    setStudioPlayerPane(name === 'player');
  },
  all() { UI.head(); UI.lib(); UI.layers(); UI.global(); UI.foot(); },

  // ---- 위 막대: 이름 ----
  head() {
    const b = S.builtin;
    $('tm-name').hidden = !!b; $('tm-name-fixed').hidden = !b;
    if (b) $('tm-name-fixed').textContent = BUILTIN[b].name;
    $('tm-kind').textContent = b
      ? `기본 테마 · ${hasVariants(b) ? (variantOf(b) === 'v2' ? '2안 미리보기' : '1안 미리보기') : '미리보기'}`
      : S.id ? '내 테마' : '내 테마 · 새로 만드는 중';
  },

  // ---- 아래 막대: 상태 + 저장 · 적용 ----
  foot() {
    if (!S.lib) return;
    const st = $('tm-state'), save = $('tm-save'), apply = $('tm-apply');
    st.classList.remove('dirty');
    if (isBuiltinV2()) {
      save.hidden = true;
      apply.disabled = false;
      apply.textContent = '2안 복제해서 편집';
      st.textContent = '2안 미리보기 중 · 복제하면 내 테마로 편집할 수 있어요';
      return;
    }
    if (S.builtin) {
      const live = isLive(S.builtin);
      save.hidden = !['c', 'd'].includes(S.builtin);
      save.textContent = S.builtin === 'd' ? '요소 설정 저장' : '색감 저장'; save.disabled = !S.dirty;
      apply.disabled = live; apply.textContent = live ? '적용 중' : S.dirty ? '저장하고 적용' : '이 테마 적용';
      if (S.dirty) { st.textContent = S.builtin === 'd' ? '● 저장 안 한 요소 변경이 있어요' : '● 저장 안 한 색감 변경이 있어요'; st.classList.add('dirty'); }
      else st.textContent = live ? '지금 사이트에 보이는 테마예요' : '';
      return;
    }
    save.textContent = '저장';
    save.hidden = false;
    const live = isLive(null, S.id) && !liveStale();
    save.disabled = !S.dirty && !!S.id;
    apply.disabled = live && !S.dirty;
    apply.textContent = live && !S.dirty ? '적용 중' : S.dirty || !S.id ? '저장하고 적용' : '적용';
    if (S.dirty) { st.textContent = '● 저장 안 한 변경이 있어요'; st.classList.add('dirty'); }
    else st.textContent = live ? '저장됨 · 사이트에 적용 중' : isLive(null, S.id) ? '저장됨 · 사이트에는 아직 이전 버전이 보여요' : '저장됨 · 아직 사이트에 적용 안 됨';
  },

  // ---- 테마 고르기 ----
  lib() {
    const p = $('pane-lib'); p.replaceChildren(); if (!S.lib) return;
    const act = S.lib.active, home = BUILTIN[S.lib.home] ? S.lib.home : 'm';
    const liveName = act ? act.name : BUILTIN[home].name;
    p.append(el('div', { className: 'tm-now' }, el('small', { textContent: '● 지금 사이트에 보이는 테마' }), el('strong', { textContent: liveName }),
      el('p', { textContent: act ? '내 테마' + (liveStale() ? ' · 저장한 뒤 다시 적용하지 않은 변경이 있어요' : '') : '기본 테마 · ' + BUILTIN[home].desc })));

    p.append(h3('내 테마', el('span', { className: 'tm-row2' }, btn('+ 새 테마', () => newTheme('blank')), btn('파일 가져오기', () => $('tm-import').click()))));
    const card = ({ on, thumb, name, sub, badges, acts, open }) => {
      const c = el('div', { className: 'tm-card' + (on ? ' on' : ''), tabIndex: 0, role: 'button' },
        thumb, el('div', { className: 'tm-card-body' }, el('div', { className: 'tm-card-top' }, el('strong', { textContent: name }), ...badges),
          el('small', { textContent: sub }), el('div', { className: 'tm-card-acts' }, ...acts)));
      c.onclick = () => run(async () => open?.());
      c.onkeydown = e => { if (e.key === 'Enter' && e.target === c) c.click(); };
      return c;
    };

    const myCards = el('div', { className: 'tm-cards' });
    for (const t of S.lib.themes) {
      const live = isLive(null, t.id), on = S.id === t.id && !S.builtin, lk = t.look || {};
      const thumb = el('i', { className: 'tm-thumb' + (lk.module ? ' c' : '') });
      if (!lk.module) thumb.style.background = lk.grad ? `linear-gradient(160deg,${lk.color},${lk.grad})` : lk.color;
      const a = btn(live && !liveStale() ? '적용 중' : '적용', () => applyTheme(t)); a.disabled = live && !liveStale();
      const kind = lk.frame ? `${BUILTIN[lk.frame].name} 틀` : lk.dashboard ? '대시보드 카드' : `요소 ${lk.layers ?? 0}개`;
      const isLegacy = lk.homeMode !== 'layers';
      myCards.append(card({ on, thumb, name: t.name, sub: `${kind} · ${t.updated.slice(0, 16)} 저장`,
        badges: [...(live ? [badge('적용 중')] : []), ...(on ? [badge('편집 중', 'edit')] : []), ...(isLegacy ? [badge('구버전', 'legacy')] : [])],
        acts: [a, btn('복제', () => duplicateTheme(t)), btn('내보내기', () => exportById(t)), btn('삭제', () => removeTheme(t), 'danger')],
        open: () => openTheme(t.id) }));
    }
    if (S.id === null && S.draft && !S.builtin) myCards.append(card({ on: true, thumb: el('i', { className: 'tm-thumb' }), name: $('tm-name').value || '새 테마', sub: '아직 저장 안 한 새 테마',
      badges: [badge('편집 중', 'edit'), ...(legacyThemeKind(S.draft) ? [badge('구버전', 'legacy')] : [])], acts: [] }));
    if (myCards.children.length) p.append(myCards);
    else p.append(el('p', { className: 'tm-empty', textContent: '아직 저장한 내 테마가 없어요. 아래 기본 프리셋을 복제해 시작해 보세요.' }));

    p.append(h3('기본 프리셋'));
    const builtinCards = el('div', { className: 'tm-cards' });
    for (const k of ['c', 'm', 'd', 'w', 'n', 'k', 'j', 'o', 's', 'g']) {
      if (k === 'c' && !S.lib.space) continue;   // SPACE ODDITY 폴더(themes/space-oddity)가 없는 배포본에서는 MONO만 보여요
      const live = isLive(k), on = S.builtin === k;
      const a = btn(live ? '적용 중' : '적용', () => applyBuiltin(k)); a.disabled = live;
      const toggle = variantToggle(k, true), curVar = variantOf(k);
      builtinCards.append(card({ on, thumb: el('i', { className: 'tm-thumb ' + k }), name: BUILTIN[k].name, sub: BUILTIN[k].desc,
        badges: [...(live ? [badge('적용 중')] : []), ...(on ? [badge(hasVariants(k) && curVar === 'v2' ? '2안 미리보기' : '보는 중', 'edit')] : [])],
        acts: [...(toggle ? [toggle] : []),
          btn(k === 'c' ? '요소 편집' : '복제해서 편집', () => newTheme(k, null, curVar)),
          ...(k === 'd' && curVar !== 'v2' ? [btn('요소 편집', () => { if (S.builtin === 'd' || openBuiltin(k)) UI.show('layers'); })] : []),
          a],
        open: () => openBuiltin(k) }));
    }
    p.append(builtinCards);

    p.append(fold('빠른 시안 · 타이포 프리셋', false,
      hint('배치 시안을 누르면 새 테마로 열려요.'),
      el('div', { className: 'tm-row2' }, ...Object.entries(LAYOUTS).map(([n, P]) => { const b = btn(n, () => newTheme('m', n)); b.title = P.desc; return b; })),
      ...(S.draft && !S.builtin ? [hint('현재 테마의 글꼴 세트를 한 번에 바꿔요.'), typoChips()] : [])));
    p.append(hint('카드를 누르면 왼쪽에 미리보기가 떠요. 1안·2안 버튼으로 디자인을 비교한 뒤 복제해서 편집해 보세요.'));
  },

  // ---- 요소: 추가 + 목록(위가 앞) + 선택한 요소 설정 ----
  layers() {
    const p = $('pane-layers'); p.replaceChildren();
    if (S.builtin && (S.builtin !== 'd' || isBuiltinV2())) { p.append(builtinCallout()); return; }
    if (!S.draft) return;
    const warn = legacyWarningBanner();
    if (warn) p.append(warn);
    const add = (ic, t, fn) => { const b = btn('', fn); b.append(el('b', { textContent: ic }), t); return b; };
    // 그룹(또는 그룹 안 요소)을 선택한 채 추가하면 그 그룹 안에 들어가요. 선택이 없으면 화면에 바로 놓여요.
    const put = n => {
      const s = S.draft.layers.find(x => x.id === S.sel), host = s && (s.type === 'group' ? s : S.draft.layers.find(x => x.id === s.parent && x.type === 'group'));
      if (host) { n.parent = host.id; n.d = { x: 10, y: 10, w: Math.min(n.d.w, 60), r: 0 }; n.m = null; }
      S.draft.layers.push(n); push(); selectLayer(n.id, true);
    };
    if (!S.builtin) p.append(
      el('div', { className: 'tm-quick-add' },
        add('T', '글자', () => put(textLayer('새 글자', { d: { x: 30, y: 40, w: 40, r: 0 } }))),
        add('▣', '이미지', () => chooseStudioImage()),
        add('▢', '그룹', () => put(groupLayer({ gc: inkNow(), bc: inkNow() }))),
        add('▭', '버튼', () => put(buttonLayer({})))),
      fold('위젯 추가 (최근 글 · 시계 · 음악 등)', false,
        hint('그룹을 선택한 채 누르면 그 그룹 안에 들어가요.'),
        el('div', { className: 'tm-add' },
          add('≡', '최근 글', () => put(recentLayer({}))),
          add('◷', '현재 시간', () => put(clockLayer({}))),
          add('◫', '날짜', () => put(dateLayer({}))),
          add('▦', '캘린더', () => put(calendarLayer({}))),
          add('≡', '오늘 일정', () => put(textLayer('', { type: 'widget', kind: 'events', name: '오늘 일정', size: 14 }))),
          add('☰', '사이트 메뉴', () => put(menuLayer({}))),
          add('⏳', 'D-day', () => put(ddayLayer({}))),
          add('⇆', '전광판', () => put(tickerLayer({}))),
          add('◇', '구분선·도형', () => put(shapeLayer({}))),
          add('♪', '음악 미니', () => put(musicLayer({}))),
          add('↗', '배너 전체 보기', () => put(bannerLayer({}))),
          add('≡', '배너 목록', () => put(bannerListLayer())))));
    // 요소 목록: 카드·그룹마다 접을 수 있고, 머리의 버튼으로 한꺼번에 접고 펼쳐요.
    const foldAll = btn('모두 접기', () => {
      const parents = [...dashboardCardLayers().map(c => c.id), ...S.draft.layers.filter(x => x.type === 'group').map(x => x.id)];
      const close = parents.some(id => !folded.has(id));
      parents.forEach(id => close ? folded.add(id) : folded.delete(id));
      foldAll.textContent = close ? '모두 펼치기' : '모두 접기'; UI.list();
    });
    p.append(el('div', { id: 'tm-props' }),
      h3('요소 목록', foldAll),
      el('div', { id: 'tm-list', className: 'tm-list' }));
    UI.list(); UI.props();
  },
  list() {
    const box = $('tm-list'); if (!box || !S.draft) return; box.replaceChildren();
    box.oncontextmenu = e => {
      const row = e.target.closest?.('.tm-item[data-layer-id]');
      if (row) { openLayerActions(e, row.dataset.layerId); return; }
      const ids = selectedIds();
      if (ids.length) openLayerActions(e, S.sel || ids[0]);
    };
    const toggle = (id, has) => {
      if (!has) return el('span', { className: 'tm-fold-gap' });
      const b = btn(folded.has(id) ? '▸' : '▾', () => { folded.has(id) ? folded.delete(id) : folded.add(id); UI.list(); }, 'tm-fold-btn');
      b.title = folded.has(id) ? '펼치기' : '접기'; b.setAttribute('aria-expanded', String(!folded.has(id))); return b;
    };
    const L = S.draft.layers, gids = new Set(L.filter(x => x.type === 'group').map(x => x.id));
    const top = x => !x.parent || !gids.has(x.parent), key = x => top(x) ? '' : x.parent;   // 같은 부모끼리가 형제
    const grid = S.draft.dashboard || {}, rank = id => id === 'sidebar' ? -1 : (grid.order || []).includes(id) ? grid.order.indexOf(id) : 99;
    const cards = dashboardCardLayers().map((c, i) => ({ c, i })).sort((a, b) => (rank(a.c.card) - rank(b.c.card)) || a.i - b.i).map(x => x.c);
    const stackCards = !!S.draft.frame && S.draft.homeMode !== 'layers';
    const elements = dashboardElementLayers();
    const slot = layer => Math.min(cards.length, layer.cardSlot || 0);
    const move = (layer, step, edge = false) => {
      const siblings = L.filter(x => key(x) === key(layer) && (!stackCards || !top(layer) || slot(x) === slot(layer))), from = siblings.indexOf(layer);
      const to = edge ? (step > 0 ? siblings.length - 1 : 0) : from + step;
      if (to < 0 || to >= siblings.length || to === from) return;
      // 형제 자리만 재배열해서 다른 그룹의 요소는 그대로 둬요.
      const slots = siblings.map(x => L.indexOf(x));
      siblings.splice(from, 1); siblings.splice(to, 0, layer);
      slots.forEach((slot, i) => { L[slot] = siblings[i]; });
      S.sel = layer.id; push(); UI.list(); UI.props();
    };
    let dragged = null, draggedList = [];
    const dropClasses = ['drop-before', 'drop-after', 'drop-inside'];
    const clearDrop = () => box.querySelectorAll('.drop-before,.drop-after,.drop-inside').forEach(n => n.classList.remove(...dropClasses));
    const commitDrop = sources => {
      const list = Array.isArray(sources) ? sources : [sources];
      dragged = null; draggedList = []; clearDrop();
      box.querySelectorAll('.tm-item.dragging').forEach(n => n.classList.remove('dragging'));
      S.multi = new Set(list.map(x => x.id));
      S.sel = list[0]?.id || null;
      push(); UI.list(); UI.props(); syncLayerSelection();
      if (list.length > 1) notice(`${list.length}개 요소를 이동했어요.`);
    };
    const dropTarget = (row, target, drop) => {
      row.ondragover = e => {
        const zone = dragged && target(e);
        clearDrop();
        if (!zone) return;
        e.preventDefault(); e.dataTransfer.dropEffect = 'move';
        row.classList.add('drop-' + zone);
      };
      row.ondragleave = e => { if (!row.contains(e.relatedTarget)) row.classList.remove(...dropClasses); };
      row.ondrop = e => {
        const source = dragged, zone = source && target(e);
        clearDrop();
        if (!zone) return;
        e.preventDefault();
        drop(source, zone);
      };
    };
    const item = (layer, depth) => {
      const [ic, kind] = kindOf(layer);
      const layoutTag = !layer.card && layer.type === 'group' ? { row: '가로', col: '세로', grid: '격자', free: '자유' }[layer.layout || 'free'] : '';
      const hasMo = !layer.card && mobileOverrideCount(layer) > 0;
      const name = el('button', { type: 'button', className: 'tm-item-name' }, el('span', { className: 'tm-ic', textContent: ic }), layer.name || kind,
        ...(hasMo ? [el('span', { className: 'tm-tree-m', textContent: 'M', title: '모바일 전용 설정 있음' })] : []),
        ...(layoutTag ? [el('span', { className: 'tm-tree-tag', textContent: layoutTag })] : []));
      name.onclick = e => {
        const extend = e.shiftKey || e.ctrlKey || e.metaKey;
        selectLayer(!extend && S.sel === layer.id && selectedIds().length === 1 ? null : layer.id, false, extend);
      };
      const eye = btn(layer.hidden ? '○' : '●', () => {
        if (layer.card) setDashboardItem(layer.id, 'hidden', !layer.hidden);
        else layer.hidden = !layer.hidden;
        push(); UI.list(); if (layer.card) UI.props();
      });
      eye.title = layer.hidden ? '보이기' : '숨기기';
      const locked = isLayerLocked(layer), inherited = inheritsLayerLock(layer);
      const lock = btn('', () => {
        if (inheritsLayerLock(layer)) return;
        if (layer.card) setDashboardItem(layer.id, 'locked', !locked);
        else layer.locked = !locked;
        push();
        UI.list(); UI.props();
        box.querySelector(`[data-layer-id="${layer.id}"] .tm-lock-btn`)?.focus();
      }, 'tm-lock-btn');
      lock.setAttribute('aria-label', (layer.name || kind) + ' 위치 · 크기 잠금');
      lock.textContent = locked ? '🔒' : '🔓';
      lock.title = inherited ? '상위 그룹에서 잠근 요소' : locked ? '위치 · 크기 잠금 해제' : '위치 · 크기 잠금';
      lock.setAttribute('aria-pressed', String(locked));
      lock.setAttribute('aria-disabled', String(inherited));
      if (layer.card) {
        const hasChildren = layer.element ? elements.some(x => x.parentElement === layer.element && !dashboardItemData(x.id).detached) : elements.some(x => x.card === layer.card && !dashboardItemData(x.id).detached);
        const kids = !depth || hasChildren ? [toggle(layer.id, hasChildren)] : [];
        const order = layer.type === 'dashboard' && layer.card !== 'sidebar' ? [btn('↑', () => moveCard(layer.card, -1)), btn('↓', () => moveCard(layer.card, 1))] : [];
        order.forEach((b, i) => { b.title = i ? '아래로 (카드 자리 바꾸기)' : '위로 (카드 자리 바꾸기)'; b.classList.add('tm-order-btn'); });
        const del = btn('×', () => deleteLayer(layer.id), 'danger');
        del.title = '삭제';
        del.setAttribute('aria-label', layer.name + ' 삭제');
        const row = el('div', { className: 'tm-item' + (selectedIds().includes(layer.id) ? ' on' : '') + (layer.hidden ? ' off' : '') }, ...kids, name, ...order, eye, lock, del);
        row.dataset.layerId = layer.id;
        if (stackCards && !depth && !layer.element) dropTarget(row, e => {
          if (draggedList.some(d => isLayerLocked(d) && key(d))) return '';
          const bounds = row.getBoundingClientRect();
          return e.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after';
        }, (source, zone) => {
          const sources = draggedList.length ? [...draggedList] : [source];
          sources.forEach((s, idx) => {
            if (key(s)) setLayerParent(s, '', idx);
            s.cardSlot = cards.indexOf(layer) + (zone === 'after' ? 1 : 0);
            const pos = L.indexOf(s);
            if (pos >= 0) L.splice(pos, 1);
          });
          if (zone === 'before') L.unshift(...sources);
          else L.push(...sources);
          commitDrop(sources);
        });
        if (depth) row.style.marginLeft = depth * 14 + 'px';
        box.append(row);
        return;
      }
      const del = btn('×', () => deleteLayer(layer.id), 'danger'); del.title = layer.type === 'group' ? '삭제 (안에 든 요소도 함께)' : '삭제';
      const handle = el('span', { className: 'tm-drag', textContent: '⋮⋮', ariaHidden: 'true' });
      const fold = layer.type === 'group' ? [toggle(layer.id, L.some(c => c.parent === layer.id))] : [];
      const row = el('div', { className: 'tm-item' + (selectedIds().includes(layer.id) ? ' on' : '') + (layer.hidden ? ' off' : '') }, handle, ...fold, name, eye, lock, del);
      name.draggable = true;
      name.title = '항목 위·아래에 놓아 순서 바꾸기 · 그룹 가운데에 놓아 넣기 · Alt+↑/↓로 한 칸 이동';
      name.onkeydown = e => {
        if (e.altKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
          e.preventDefault();
          const dir = isFlowParent(key(layer)) ? (e.key === 'ArrowUp' ? -1 : 1) : (e.key === 'ArrowUp' ? 1 : -1);
          move(layer, dir);
          box.querySelector(`[data-layer-id="${layer.id}"] .tm-item-name`)?.focus();
        }
      };
      row.dataset.layerId = layer.id;
      const startDrag = e => {
        const curIds = selectedIds();
        draggedList = curIds.length >= 2 && curIds.includes(layer.id) ? groupableSelection(curIds) : [layer];
        if (!draggedList.length) draggedList = [layer];
        dragged = layer;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', draggedList.map(x => x.id).join(','));
        const dragIds = new Set(draggedList.map(x => x.id));
        box.querySelectorAll('.tm-item[data-layer-id]').forEach(n => { if (dragIds.has(n.dataset.layerId)) n.classList.add('dragging'); });
      };
      handle.draggable = true; handle.ondragstart = name.ondragstart = startDrag;
      const endDrag = () => {
        dragged = null; draggedList = []; clearDrop();
        box.querySelectorAll('.tm-item.dragging').forEach(n => n.classList.remove('dragging'));
      };
      handle.ondragend = name.ondragend = endDrag;
      dropTarget(row, e => {
        if (!draggedList.length || draggedList.some(d => d.id === layer.id || descendants(d.id).has(layer.id))) return '';
        const bounds = row.getBoundingClientRect();
        const y = (e.clientY - bounds.top) / bounds.height;
        if (layer.type === 'group' && y >= .25 && y <= .75) {
          return draggedList.some(d => d.parent !== layer.id) && canReparentLayers(draggedList, layer.id) ? 'inside' : '';
        }
        const targetParent = key(layer);
        if (draggedList.some(d => key(d) !== targetParent) && !canReparentLayers(draggedList, targetParent)) return '';
        return y < .5 ? 'before' : 'after';
      }, (source, zone) => {
        const sources = draggedList.length ? [...draggedList] : [source];
        if (zone === 'inside') {
          sources.forEach((s, idx) => { if (s.parent !== layer.id) setLayerParent(s, layer.id, idx); });
          for (const s of sources) { const i = L.indexOf(s); if (i >= 0) L.splice(i, 1); }
          L.push(...sources);
          folded.delete(layer.id);
          commitDrop(sources);
          return;
        }
        const targetParent = key(layer);
        const crossParent = sources.some(s => key(s) !== targetParent);
        const sameSlotChange = stackCards && top(layer) && sources.some(s => !top(s) || slot(s) !== slot(layer));
        if (crossParent || sameSlotChange || sources.length > 1) {
          sources.forEach((s, idx) => {
            if (stackCards && top(layer)) s.cardSlot = slot(layer);
            if (key(s) !== targetParent) setLayerParent(s, targetParent, idx);
          });
          for (const s of sources) { const i = L.indexOf(s); if (i >= 0) L.splice(i, 1); }
          const flow = isFlowParent(targetParent);
          const at = L.indexOf(layer) + (flow ? (zone === 'after' ? 1 : 0) : (zone === 'before' ? 1 : 0));
          L.splice(Math.max(0, at), 0, ...sources);
          commitDrop(sources);
          return;
        }
        endDrag();
        const siblings = L.filter(x => key(x) === key(source) && (!stackCards || !top(source) || slot(x) === slot(source)));
        const remaining = siblings.filter(x => x !== source);
        const flow = isFlowParent(key(source));
        const destination = remaining.indexOf(layer) + (flow ? (zone === 'after' ? 1 : 0) : (zone === 'before' ? 1 : 0));
        const step = destination - siblings.indexOf(source);
        if (step) move(source, step);
      });
      if (depth) row.style.marginLeft = depth * 14 + 'px';
      box.append(row);
    };
    const isFlowParent = id => {
      const p = L.find(x => x.id === id);
      return p?.type === 'group' && p.layout && p.layout !== 'free';
    };
    const walk = (sibs, depth, flow = false) => (flow ? sibs : [...sibs].reverse()).forEach(layer => {
      item(layer, depth);
      if (layer.type === 'group' && !folded.has(layer.id)) walk(L.filter(c => c.parent === layer.id), depth + 1, isFlowParent(layer.id));
    });
    const roots = L.filter(top);
    if (!stackCards) walk(roots, 0);
    const walkPreset = (card, parentElement, depth) => {
      elements.filter(layer => layer.card === card && layer.parentElement === parentElement && !dashboardItemData(layer.id).detached).forEach(layer => {
        item(layer, depth);
        if (!folded.has(layer.id)) walkPreset(card, layer.element, depth + 1);
      });
    };
    for (const layer of elements.filter(layer => dashboardItemData(layer.id).detached)) {
      item(layer, 0);
      if (!folded.has(layer.id)) walkPreset(layer.card, layer.element, 1);
    }
    cards.forEach((card, i) => {
      if (stackCards) walk(roots.filter(layer => slot(layer) === i), 0);
      if (dashboardItemData(card.id).deleted) return;
      item(card, 0);
      if (!folded.has(card.id)) walkPreset(card.card, undefined, 1);
    });
    if (stackCards) walk(roots.filter(layer => slot(layer) === cards.length), 0);
    if (grid.order?.length) box.append(btn('카드 기본 순서로', () => { delete grid.order; push(); UI.list(); }));
    if (!L.length && !cards.length) box.append(el('p', { className: 'tm-empty', textContent: '요소가 없어요. 위에서 추가해 보세요.' }));
  },

  props() {
    const p = $('tm-props'); if (!p) return; p.replaceChildren(); p.className = '';
    const ids = selectedIds();
    if (ids.length > 1) {
      const chosen = [...S.draft.layers, ...dashboardCardLayers(), ...dashboardElementLayers()].filter(layer => ids.includes(layer.id));
      if (chosen.length > 1) { p.className = 'tm-props'; p.append(bulkLayerProps(chosen)); return; }
    }
    const L = S.draft?.layers.find(x => x.id === S.sel) || dashboardCardLayers().find(x => x.id === S.sel) || dashboardElementLayers().find(x => x.id === S.sel);
    if (!L) { p.append(el('p', { className: 'tm-empty', textContent: '미리보기에서 요소를 클릭하거나 목록에서 고르면 여기서 설정할 수 있어요.' })); return; }
    p.className = 'tm-props';
    if (L.card) { p.append(...dashboardProps(L)); return; }
    const v = S.view, E = v === 'm' ? mobileProxy(L) : L, q = layerPos(L, v), set = k => val => { E[k] = val; }, [, kind] = kindOf(L);
    const isText = L.type === 'text' || L.type === 'widget';
    const parentGroup = L.parent ? S.draft.layers.find(x => x.id === L.parent && x.type === 'group') : null;
    const parentLayout = v === 'm' && parentGroup?.mo?.layout ? parentGroup.mo.layout : parentGroup?.layout;
    const inFlow = !!(parentLayout && parentLayout !== 'free');
    const locked = isLayerLocked(L);

    // 1. 헤더 + 기기 전환 스위치 + 모바일 전용 편집 배너
    p.append(el('div', { className: 'tm-props-head' }, el('strong', { textContent: kind + ' 설정' }), el('span', { className: 'tm-row2' },
      btn('복제', () => duplicateLayer(L)), btn('삭제', () => deleteLayer(L.id), 'danger'))));
    const mCount = mobileOverrideCount(L);
    p.append(devSwitch(mCount));
    if (v === 'm') {
      const mText = el('span', { id: 'tm-m-count', textContent: mCount ? `모바일 전용 설정 ${mCount}개 적용 중` : '모바일에서 바꾼 설정은 모바일에만 적용돼요' });
      const resetBtn = btn('PC 설정으로 초기화', () => resetMobileOverrides(L));
      resetBtn.id = 'tm-m-reset';
      resetBtn.hidden = !mCount;
      p.append(el('div', { className: 'tm-m-bar' },
        el('div', {}, el('strong', { textContent: '모바일 전용 편집 중' }), el('br'), mText),
        resetBtn));
    } else if (mCount > 0) {
      p.append(el('div', { className: 'tm-m-pill' },
        el('span', { textContent: `모바일 전용 설정 ${mCount}개 적용 중` }),
        el('span', { className: 'tm-row2' },
          btn('모바일 편집', () => setView('m')),
          btn('초기화', () => resetMobileOverrides(L)))));
    }
    if (L.deco) p.append(hint('장식 요소입니다. 목록의 자물쇠를 풀면 자유롭게 옮기거나 수정할 수 있어요.'));

    const [basicTab, styleTab, layoutTab] = categoryPanels(p, 'layer-props', ['기본', '스타일', '배치']);

    // 2. [기본] 탭: 이름 · 내용/위젯 · 그룹 배치 · 핵심 글자 꾸미기
    basicTab.append(row('이름', textIn(() => L.name, val => { L.name = val; }, { maxLength: 40 }, () => UI.list())));
    if (L.kind === 'events') basicTab.append(...eventDisplayFields(key => E[key], set, 3));
    if (L.kind === 'banner') basicTab.append(row('버튼 문구', textIn(() => L.text, val => { L.text = val; }, { maxLength: 60 })), bannerProps(E), btn('배너 패널 미리보기', () => fwin()?.NHRender?.openBanner(L.id)));
    if (L.kind === 'banner-list') basicTab.append(
      row('보일 배너 수', ...range(() => E.bannerCount || 4, set('bannerCount'), 1, 6)),
      row('배너 표시 줄', pick([[1, '1줄 표시'], [2, '2줄 표시']], () => E.bannerLines || 1, lines => set('bannerLines')(Number(lines)))),
      check('최상위에 내 배너 표시', () => !!E.bannerOwn, set('bannerOwn')),
      hint(S.home?.own_banner?.image_url
        ? '관리자 > 홈 꾸미기에 등록한 내 배너를 목록 맨 앞에 표시해요.'
        : '관리자 > 홈 꾸미기에서 내 배너를 등록하면 목록 맨 앞에 표시돼요.'),
      fold('배너 항목 스타일', true,
        row('표시 형태', pick([['', '기본 (테마)'], ['image', '이미지만 (테두리·여백 없음)'], ['box', '박스형 (테두리·배경)']], () => E.bannerLook || '', set('bannerLook'))),
        row('항목 비율', pick([['', '기본 (테마)'], ['5/1', '5:1 (기본)'], ['4/1', '4:1'], ['3/1', '3:1'], ['16/9', '16:9'], ['2/1', '2:1'], ['1/1', '1:1 (정사각)'], ['auto', '자동 (auto)']], () => E.bannerRatio || '', set('bannerRatio'))),
        row('항목 높이', ...sizeRange(() => E.bannerH ?? 0, set('bannerH'), 0, 240, '배너 항목 높이', '자동')),
        row('이미지 맞춤', pick([['', '전체 맞춤 (contain)'], ['cover', '꽉 채움 (cover)'], ['fill', '늘려 채움 (fill)']], () => E.bannerFit || '', set('bannerFit'))),
        row('배너 간격', ...range(() => E.bannerGap ?? -1, set('bannerGap'), -1, 60, 1, x => x < 0 ? '기본' : x + 'px')),
        row('안쪽 여백', ...range(() => E.bannerPad ?? -1, set('bannerPad'), -1, 40, 1, x => x < 0 ? '기본' : x + 'px')),
        row('테두리 두께', ...range(() => E.bannerBw ?? -1, set('bannerBw'), -1, 12, 1, x => x < 0 ? '기본' : x + 'px')),
        row('테두리 색', ...color(() => E.bannerBc || '', set('bannerBc'), inkNow(), '기본')),
        row('모서리 둥글기', ...range(() => E.bannerRad ?? 0, set('bannerRad'), 0, 100, 1, x => x + 'px')),
        row('항목 배경색', ...alphaColor(() => E.bannerBg || '', set('bannerBg'), '#ffffff')),
        btn('항목 스타일 기본으로', () => {
          Object.assign(E, { bannerLook: '', bannerGap: -1, bannerH: 0, bannerRatio: '', bannerFit: '', bannerPad: -1, bannerBw: -1, bannerBc: '', bannerRad: 0, bannerBg: '' });
          push(); UI.props();
        }),
        hint('“이미지만”을 고르면 테두리·여백이 자동으로 사라지고 모서리 둥글기가 이미지 자체에 바로 적용돼요. “기본”으로 두면 현재 테마 스타일을 따라가요.')));
    if (L.type === 'text') {
      basicTab.append(
        row('연동', pick([['', '직접 입력'], ['site.title', '사이트 이름 자동'], ['site.initials', '사이트 이니셜 자동']], () => L.binding || '', val => { L.binding = val; }, () => UI.props())),
        row('내용', textIn(() => L.text, val => { L.text = val; }, { rows: 3, maxLength: 2000, placeholder: L.binding ? '비우면 사이트 이름이 자동으로 표시돼요' : '' })));
    }
    if (L.type === 'widget' && L.kind === 'clock') {
      basicTab.append(fold('디자인 프리셋', true, widgetChips(E), hint('누르면 글꼴·색·형식이 한 번에 바뀌어요. 크기·위치는 그대로예요.')),
        row('형식', pick([['24', '24시간'], ['12', '12시간 (AM/PM)'], ['full', '날짜 + 시간'], ['date', '날짜만']], () => E.fmt || '24', set('fmt'))), check('초 표시', () => E.sec, set('sec')));
    }
    if (L.type === 'widget' && L.kind === 'date') {
      basicTab.append(
        row('날짜 형식', pick([['dd', '05 (두 자리)'], ['d', '5'], ['md', '12.05'], ['m.dd-w', '12.05 FRI'], ['ko', '12월 5일'], ['short', '2026.12.05'], ['en', 'DECEMBER 5, 2026'], ['badge', '사각 배지 (월·일·요일)']], () => E.dateFmt || 'dd', set('dateFmt'))),
        check('년·월·요일 보조 줄 표시', () => !!E.dateSub, set('dateSub')));
    }
    if (L.type === 'widget' && L.kind === 'menu') {
      basicTab.append(row('메뉴 방향', pick([['vertical', '세로 목록'], ['horizontal', '가로 나열']], () => E.menuStyle || 'vertical', set('menuStyle'))));
    }
    if (L.type === 'widget' && L.kind === 'calendar') basicTab.append(fold('디자인 프리셋', true, widgetChips(E), hint('이번 달 달력이에요. 오늘 날짜가 포인트 색으로 표시돼요.')));
    if (L.type === 'widget' && L.kind === 'dday') {
      const due = el('input', { type: 'date', value: L.due || '' }); due.onchange = () => { L.due = due.value; push(); };
      basicTab.append(row('기준 날짜', due), row('라벨', textIn(() => L.text, val => { L.text = val; }, { maxLength: 60, placeholder: '숫자 아래에 붙는 글자 (예: 컴백까지, 시험까지)' })),
        hint('라벨은 D-30 같은 숫자 아래에 작게 나오는 글자예요.'));
    }
    if (L.type === 'widget' && L.kind === 'ticker') {
      basicTab.append(row('문구', textIn(() => L.text, val => { L.text = val; }, { rows: 4, maxLength: 2000, placeholder: '전광판에 나올 문구 (한 줄에 하나씩)' })),
        row('방식', pick([['marquee', '오른쪽→왼쪽 흐르기'], ['fade', '문구 돌아가며 나타나기']], () => E.mode || 'marquee', set('mode'))),
        hint('줄을 바꾸면 문구가 여러 개가 돼요. 속도는 “스타일” 탭에서 바꿔요.'));
    }
    if (L.type === 'widget' && L.kind === 'shape') {
      const shapeOpts = [['line', '실선'], ['dashed', '점선'], ['rect', '사각형'], ['circle', '원'], ['diamond', '마름모'],
        ['corners', '모서리 프레임'], ['ruler', '눈금자'], ['crosshair', '조준선'], ['barcode', '바코드'], ['stripes', '사선 빗금'], ['gridlines', '4열 격자선'], ['letterbox', '레터박스 바']];
      basicTab.append(row('모양', pick(shapeOpts, () => E.shape || 'line', x => { E.shape = x; UI.props(); })),
        ...(['line', 'dashed', 'rect', 'barcode', 'stripes', 'letterbox'].includes(E.shape) ? [row(['rect', 'barcode', 'stripes', 'letterbox'].includes(E.shape) ? '높이' : '굵기', ...range(() => E.sh, set('sh'), 1, 600, 1, x => x + 'px'))] : []),
        ...(['rect', 'circle', 'diamond'].includes(E.shape) ? [row('채우기', pick([['', '채우기'], ['outline', '테두리만']], () => E.look || '', set('look')))] : []),
        row('색', ...color(() => E.color, set('color'), ptNow(), '강조색')),
        tokenChips(() => E.color || '', val => { E.color = val; }, true, () => UI.props()),
        row('빛 번짐', ...color(() => E.glow, set('glow'), ptNow(), '없음')));
    }
    if (L.type === 'widget' && L.kind === 'button') {
      basicTab.append(row('버튼 글자', textIn(() => L.text, val => { L.text = val; }, { maxLength: 60, placeholder: '버튼에 쓸 글자 (예: 방명록 쓰기)' })),
        row('열기 방식', pick([['page', '페이지 이동'], ['popup', '인트로 팝업']], () => L.openMode || 'page', val => { L.openMode = val; })),
        row('모양', pick([['', '기본'], ['box', '각지게'], ['round', '알약'], ['outline', '테두리만']], () => E.look || '', set('look'))));
    }
    if (L.type === 'widget' && L.kind === 'music') {
      basicTab.append(row('디자인', pick([['', '미니 기본'], ['bar', '가로 바'], ['cover-row', '가로 앨범형'], ['vertical', '세로 앨범형'], ['dashboard', '대시보드형']],
        () => E.musicLayout || '', set('musicLayout'), () => UI.props())));
      if (['cover-row', 'vertical'].includes(E.musicLayout)) {
        basicTab.append(
          row('커버 모양', pick([['square', '정사각형'], ['wide', '와이드'], ['round', '원형']], () => E.musicCover || 'square', set('musicCover'))),
          row('커버 크기', ...sizeRange(() => E.musicCoverSize || 0, set('musicCoverSize'), 0, 400, '앨범 커버 크기', '자동')));
      } else if (E.musicLayout !== 'dashboard' && E.musicLayout !== 'bar') {
        basicTab.append(row('앨범 모양', pick([['', '네모'], ['round', '동그랗게 (재생 중 회전)']], () => E.look || '', set('look'))));
      }
      basicTab.append(hint('사이트의 ♪ 플레이어와 연동돼요.'));
    }
    if (L.type === 'widget' && (L.kind || 'recent') === 'recent') {
      basicTab.append(
        row('목록 스타일', pick([['', '기본'], ['dotted', '점선 목차 (OBI)'], ['hud', '좌측 강조선 (HUD)'], ['card', '2줄 카드 (MAG)']], () => E.recentStyle || '', set('recentStyle'))),
        row('보일 글 수', ...range(() => E.rows ?? 3, set('rows'), 1, 10, 1, x => x + '줄')),
        el('div', { className: 'tm-checks' }, check('게시판 이름', () => E.board !== false, set('board')), check('날짜', () => E.date !== false, set('date'))),
        fold('표시할 게시판', false, recentBoards(), hint('체크하면 바로 사이트에 저장돼요.')));
    }
    if (L.type === 'image') {
      basicTab.append(el('div', { className: 'tm-row2' }, btn('이미지 바꾸기', () => chooseStudioImage({ replace: L.id }))),
        hint(L.src.startsWith('blob:') ? '브라우저에 임시 보관 중 · 테마 저장 시 업로드됩니다.' : L.src.startsWith('https://') ? '외부 이미지: ' + L.src : '서버에 첨부한 이미지'),
        check('좌우 반전', () => E.flip, set('flip')));
    }
    if (L.type === 'text' || L.type === 'image' || (L.type === 'widget' && L.kind === 'button')) basicTab.append(...linkRows(L));
    if (L.type === 'group') basicTab.append(...groupLayoutControls(E));
    if (isText) {
      basicTab.append(fold('글자 스타일', L.type === 'text',
        v === 'm'
          ? row('모바일 크기', ...sizeRange(() => (L.mo && Number(L.mo.size) > 0 ? Number(L.mo.size) : L.ms || 0), set('size'), 0, 400, '모바일 글자 크기', '자동', () => (L.size <= 24 ? L.size : Math.max(24, Math.round(L.size * .4)))))
          : row('글자 크기', ...sizeRange(() => L.size, set('size'), 6, 400, '글자 크기')),
        row('색', ...color(() => E.color, set('color'), inkNow(), '기본')),
        tokenChips(() => E.color || '', val => { E.color = val; }, true, () => UI.props()),
        row('글꼴', fontPicker(() => E.font, set('font'))),
        row('굵기', pick(WEIGHTS, () => E.weight, x => { E.weight = +x; })),
        row('정렬', pick([['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']], () => E.align, set('align'))),
        fold('세부 글자 효과', !!(E.glow || E.strokeW || E.skewX || E.italic || E.vertical),
          row('줄간격', ...range(() => E.lh ?? 140, set('lh'), 80, 300, 5, x => (x / 100).toFixed(2))),
          row('자간', ...range(() => E.spacing, set('spacing'), -20, 60, 1, x => (x / 100).toFixed(2) + 'em')),
          row('빛 번짐', ...color(() => E.glow, set('glow'), ptNow(), '없음')),
          row('외곽선 굵기', ...range(() => E.strokeW || 0, set('strokeW'), 0, 10, 1, x => x ? x + 'px' : '없음')),
          ...(E.strokeW ? [row('외곽선 색', ...color(() => E.strokeC || '', set('strokeC'), inkNow(), '기본')), tokenChips(() => E.strokeC || '', val => { E.strokeC = val; }, true, () => UI.props())] : []),
          row('글자 기울기', ...range(() => E.skewX || 0, set('skewX'), -30, 30, 1, x => x + '°')),
          el('div', { className: 'tm-checks' },
            check('기울임(이탤릭)', () => E.italic, set('italic')),
            check('세로쓰기', () => !!E.vertical, set('vertical'))))));
    }

    // 3. [스타일] 탭: 배경·여백 / 테두리·모서리 / 그림자·모양·움직임
    styleTab.append(...styleFolds(E));

    // 4. [배치] 탭: 순서/앵커 · 정렬 · 좌표/크기 · 소속 그룹
    if (locked) {
      layoutTab.append(hint('위치·크기가 잠긴 요소입니다. 왼쪽 목록의 자물쇠(🔒)를 풀면 옮기거나 크기를 바꿀 수 있어요.'));
    } else {
      if (inFlow) {
        const sibs = S.draft.layers.filter(x => x.parent === parentGroup.id);
        const idx = sibs.indexOf(L);
        layoutTab.append(
          el('div', { className: 'tm-row2' },
            btn('▲ 앞으로', () => { if (idx > 0) reorderLayer(L.id, sibs[idx - 1].id, false); }),
            btn('▼ 뒤로', () => { if (idx < sibs.length - 1) reorderLayer(L.id, sibs[idx + 1].id, true); }),
            btn('그룹 밖으로', () => detachLayerToRoot(L.id, v, { x: 20, y: 20, w: 30, r: q.r || 0 }))),
          ...(parentLayout === 'row' || parentLayout === 'grid'
            ? [row('칸 비중', ...range(() => E.grow || 0, set('grow'), 0, 6, 1, x => x ? x + '칸' : '기본'))] : []),
          ...(parentLayout === 'col' ? [row('너비 %', ...range(() => q.w || 100, val => {
            L[v] = { ...layerPos(L, v), w: val }; if (v === 'm') L.mobileIndependent = true;
          }, 10, 100, 1, x => x + '%'))] : []),
          row('최대 너비 (px)', ...sizeRange(() => E.maxW || 0, set('maxW'), 0, 2000, '최대 너비', '자동')));
      } else {
        const anchors = [['', '자유 좌표 (기본)'], ['bottom-full', '하단 띠지 (전체 폭)'], ['top-full', '상단 바 (전체 폭)'],
          ['top-left', '좌상단 기준'], ['top-right', '우상단 기준'], ['bottom-left', '좌하단 기준'], ['bottom-right', '우하단 기준'], ['center', '화면 중앙'],
          ['full', '화면 전체 채움'], ['flow', '본문 중앙 흐름']];
        const curAnchor = E.anchor || '';
        const fullBand = curAnchor === 'bottom-full' || curAnchor === 'top-full' || curAnchor === 'full' || curAnchor === 'flow';
        const pos = el('div', { className: 'tm-pos' });
        const fieldsList = curAnchor === 'full'
          ? [['r', '회전°']]
          : fullBand
            ? [['y', curAnchor === 'bottom-full' ? '아래 여백 px' : '위 여백 px'], ['r', '회전°']]
            : [['x', '가로 %'], ['y', '세로 %'], ['w', '너비 %'], ['r', '회전°']];
        pos.dataset.cols = String(Math.min(4, fieldsList.length));
        for (const [k, label] of fieldsList) {
          const i = el('input', { type: 'number', step: 'any', min: k === 'w' ? .01 : '', value: q[k] ?? 0 });
          const apply = commit => {
            const cur = layerPos(L, v);
            if (i.value === '') {
              if (!commit) return;
              i.value = cur[k] ?? 0; return;
            }
            if (!Number.isFinite(i.valueAsNumber)) { if (commit) i.value = cur[k] ?? 0; return; }
            const val = k === 'w' ? Math.max(.01, i.valueAsNumber) : i.valueAsNumber;
            if (commit) i.value = val;
            L[v] = { ...cur, [k]: val };
            if (v === 'm') L.mobileIndependent = true;
            push();
          };
          i.oninput = () => apply(false);
          i.onchange = () => apply(true);
          i.onblur = () => apply(true);
          pos.append(el('label', {}, label, i));
        }
        layoutTab.append(
          ...(!L.parent ? [row('고정 기준', pick(anchors, () => curAnchor, val => {
            E.anchor = val;
            if ((val === 'bottom-full' || val === 'top-full') && q.y > 40) L[v] = { ...q, y: 0 };
          }, () => UI.props()))] : []),
          ...(!fullBand ? [alignRow(L, v)] : []),
          pos,
          row('최대 너비 (px)', ...sizeRange(() => E.maxW || 0, set('maxW'), 0, 2000, '최대 너비', '자동')));
      }
      if (L.type === 'group' && (E.layout || 'free') === 'free') {
        layoutTab.append(
          el('div', { className: 'tm-row2' }, btn('가로 균등 분배', () => distribute(L, 'x', v)), btn('세로 균등 분배', () => distribute(L, 'y', v))),
          hint('그룹 안 자유 배치 요소가 3개 이상일 때 같은 간격으로 펼쳐요.'));
      }
      layoutTab.append(parentRow(L));
      if (v === 'm') layoutTab.append(check('모바일에서 숨기기', () => !!L.mHidden, val => { L.mHidden = val; }));
      if (!inFlow && v === 'm') {
        layoutTab.append(L.mobileIndependent
          ? btn('PC 배치를 따라가게 되돌리기', () => { L.m = null; L.mobileIndependent = false; push(); UI.props(); })
          : hint('지금은 PC 배치를 따라가요. 모바일 미리보기에서 옮기면 모바일 배치가 따로 저장돼요.'));
      }
    }
  },
  mobileSync() {
    const L = S.draft?.layers.find(x => x.id === S.sel);
    if (!L || S.view !== 'm') return;
    const cnt = mobileOverrideCount(L);
    const elCount = $('tm-m-count'), elReset = $('tm-m-reset');
    if (elCount) elCount.textContent = cnt ? `모바일 전용 설정 ${cnt}개 적용 중` : '모바일에서 바꾼 설정은 모바일에만 적용돼요';
    if (elReset) elReset.hidden = !cnt;
  },

  // ---- SPACE ODDITY 색감 (예전 관리자 > 사이트 설정 > 색감). 저장하면 사이트에 바로 반영돼요 ----
  async colors(p) {
    const b = S.bg, D = BG_DEFAULT;
    const col = (label, k) => row(label, ...color(() => b[k], x => { b[k] = x; }, D[k]));
    const rng = (label, k, min, max, fmt = x => x) => row(label, ...range(() => b[k], x => { b[k] = x; }, min, max, 1, fmt));
    const presets = el('div', { className: 'tm-row2' });
    const [palette, scene] = categoryPanels(p, 'builtin', ['팔레트', '우주 효과']);
    palette.append(globalFold('c-presets', '색상 프리셋', presets),
      globalFold('c-common', '공통 색', col('포인트', 'pt'), hint('뱃지·태그·선택한 페이지 번호에 쓰여요.'), col('보조 포인트', 'pt2'), col('글자', 'ink'), col('페이지 배경', 'bgc')),
      globalFold('c-card', '종이 카드', col('카드 배경', 'pbg'), col('카드 글자', 'pnk'), col('카드 포인트', 'pa')));
    scene.append(globalFold('c-planet', '행성 (메인)', col('큰 행성', 'pl1'), col('중간 행성', 'pl2'), col('작은 행성', 'pl3'), rng('투명도', 'planet', 0, 100, x => x + '%')),
      globalFold('c-grad', '배경 그라데이션', rng('색조', 'hue', -180, 180, x => x + '°'), rng('채도', 'sat', 0, 200, x => x + '%'), rng('밝기', 'bri', 0, 200, x => x + '%'), rng('투명도', 'op', 0, 100, x => x + '%')),
      globalFold('c-star', '별 · 혜성', rng('별 밝기', 'star', 0, 100, x => x + '%'), rng('별 개수', 'starn', 0, 100, x => x + '%'), rng('혜성 빈도', 'comet', 0, 200, x => x ? x + '%' : '없음')));
    palette.append(el('div', { className: 'tm-row2' }, btn('전체 색감 초기화', () => { Object.assign(b, BG_RESET); push(); UI.global(); })));
    const K = Object.keys(BG_RESET);
    const same = v => K.every(k => v[k] === undefined || String(v[k]).toLowerCase() === String(b[k] === '' ? D[k] : b[k]).toLowerCase());
    const chip = (name, v, del) => {
      const c = btn(name, () => { Object.assign(b, v); push(); UI.global(); });
      if (same(v)) c.className = 'primary';
      if (!del) return c;
      const x = btn('×', async () => { const next = { ...S.presets }; delete next[name]; S.presets = (await api('bg_presets_save', { presets: next })).presets; UI.global(); }); x.title = '삭제';
      return el('span', { className: 'tm-chip' }, c, x);
    };
    const draw = () => presets.replaceChildren(...Object.entries(BG_PRESETS).map(([n, v]) => chip(n, v)), ...Object.entries(S.presets || {}).map(([n, v]) => chip(n, v, 1)),
      btn('+ 지금 값 저장', async () => {
        const n = (prompt('프리셋 이름 (20자 이내)') || '').trim(); if (!n) return;
        const v = Object.fromEntries(K.map(k => [k, typeof BG_RESET[k] === 'number' ? b[k] : (b[k] || D[k])]));
        S.presets = (await api('bg_presets_save', { presets: { ...S.presets, [n]: v } })).presets; UI.global();
      }));
    draw();
    if (!S.presets) { try { S.presets = (await api('bg_presets')).presets || {}; } catch { S.presets = {}; } if (S.builtin === 'c') draw(); }
  },

  // ---- 메뉴 탭: 테마에 저장되는 메뉴 설정 (표시 여부 · 색). 호출하는 쪽은 theme-menu.js ----
  menuTheme() {
    const d = S.draft, c = d.colors, b = d.bg;
    return [fold('메뉴 색', true,
      row('메뉴 글자', ...color(() => c.navInk, x => { c.navInk = x; }, inkNow())),
      row('강조 · 선택 색', ...color(() => c.navAccent, x => { c.navAccent = x; }, ptNow())),
      row('메뉴 배경', ...alphaColor(() => withAlpha(c.navBg || ((c.navBgOpacity ?? 100) < 100 ? b.color || '#f2f1ed' : ''), c.navBgOpacity ?? 100), x => { c.navBg = x.slice(0, 7); c.navBgOpacity = x.length === 9 ? Math.round(parseInt(x.slice(7), 16) / 255 * 100) : 100; }, b.color || '#f2f1ed')),
      row('메뉴 구분선', ...color(() => c.navLine, x => { c.navLine = x; }, '#8993aa')),
      ...(d.frame === 'j' ? [row('로고 높이', ...sizeRange(() => c.logoHeight || 0, x => { c.logoHeight = x; }, 0, 240, '로고 높이', '기본'))] : []),
      hint('로고·메뉴·하위 메뉴에 적용돼요. 강조 색은 마우스를 올렸을 때와 현재 메뉴에 사용해요. “기본”을 누르면 기존 테마 색으로 돌아가요.'))];
  },

  // ---- 배경 · 색: 배경 · 우주 배경 효과 · 사이트 색·글꼴 · 스크린 FX 효과 ----
  global() {
    const p = $('pane-global'); p.replaceChildren();
    if (isBuiltinV2()) { p.append(builtinCallout()); return; }
    if (S.builtin === 'c') return UI.colors(p);
    if (S.builtin === 'd') {
      p.append(hint('카드의 배경색·글자색·강조색은 요소 탭에서 바꿀 수 있어요.'), btn('요소 편집', () => UI.show('layers'), 'primary'), dashboardSideBlock());
      return;
    }
    if (BUILTIN[S.builtin]?.frame) { p.append(builtinCallout()); return; }
    if (S.builtin) {
      const bName = BUILTIN[S.builtin]?.name || '기본 테마';
      const curVar = variantOf(S.builtin);
      p.append(el('div', { className: 'tm-callout' }, el('strong', { textContent: `${bName}은(는) 정해진 흑백 팔레트를 써요` }),
        el('p', { textContent: `색감 설정은 ${bName} 기본 원본에 쓰이지 않아요. 색을 자유롭게 바꾸고 싶으면 복제해서 내 테마로 만들어요.` }),
        el('div', { className: 'tm-row2' },
          btn(hasVariants(S.builtin) ? `${curVar === 'v2' ? '2안' : '1안'} 복제해서 편집` : '복제해서 내 테마로 편집', () => newTheme(S.builtin, null, curVar), 'primary'))));
      return;
    }
    if (!S.draft) return;
    const warn = legacyWarningBanner();
    if (warn) p.append(warn);
    const d = S.draft, b = d.bg, c = d.colors;
    const isM = S.view === 'm';
    const [background, effects, palette, pages] = categoryPanels(p, 'custom', ['배경', '효과', '색 · 글꼴', '페이지']);
    const ensureMCustom = () => {
      if (b.mCustom) return;
      b.mCustom = true;
      if (!b.mFit) b.mFit = b.fit || 'cover';
      if (b.mPx == null) b.mPx = b.px ?? 50;
      if (b.mPy == null) b.mPy = b.py ?? 50;
      if (b.mZoom == null) b.mZoom = b.zoom ?? 100;
      if (b.mOx == null) b.mOx = b.ox || 0;
      if (b.mOy == null) b.mOy = b.oy || 0;
      if (b.mBw == null) b.mBw = b.bw ?? 100;
      if (b.mBh == null) b.mBh = b.bh ?? 0;
    };
    const mb = {
      get image() { return b.mImage || b.image || ''; },
      get fit() { return b.mFit || b.fit || 'cover'; },
      set fit(v) { ensureMCustom(); b.mFit = v; },
      get px() { return b.mPx ?? (b.px ?? 50); },
      set px(v) { ensureMCustom(); b.mPx = v; },
      get py() { return b.mPy ?? (b.py ?? 50); },
      set py(v) { ensureMCustom(); b.mPy = v; },
      get zoom() { return b.mZoom ?? (b.zoom ?? 100); },
      set zoom(v) { ensureMCustom(); b.mZoom = v; },
      get ox() { return b.mOx ?? (b.ox || 0); },
      set ox(v) { ensureMCustom(); b.mOx = v; },
      get oy() { return b.mOy ?? (b.oy || 0); },
      set oy(v) { ensureMCustom(); b.mOy = v; },
      get bw() { return b.mBw ?? (b.bw ?? 100); },
      set bw(v) { ensureMCustom(); b.mBw = v; },
      get bh() { return b.mBh ?? (b.bh ?? 0); },
      set bh(v) { ensureMCustom(); b.mBh = v; },
    };
    const mBgCount = (b.mCanvasH > 100 ? 1 : 0) + (b.mCustom ? 1 : 0);
    const resetMobileBg = () => {
      Object.assign(b, { mCanvasH: 0, mCustom: false, mImage: '', mFit: '', mPx: 50, mPy: 50, mOx: 0, mOy: 0, mZoom: 100, mBw: 100, mBh: 0 });
      push(); UI.global();
    };
    background.append(devSwitch(mBgCount));
    if (isM) {
      const bgMobFold = globalFold('bg-mobile', ['모바일 배경 · 캔버스', devBadge('m', '모바일 CSS')],
        devBox('m', '폭 740px 이하(모바일)에만 적용', '',
          row('캔버스 높이', ...range(() => Math.max(100, b.mCanvasH || 100), x => { b.mCanvasH = x <= 100 ? 0 : x; }, 100, 500, 10, x => x <= 100 ? '기본 (1화면)' : `${x}% (${(x / 100).toFixed(1)}화면)`)),
          hint('모바일(iPhone SE 375×667 기준) 메인 화면을 세로로 몇 화면 길이까지 늘릴지 정해요(예: 200% = 2화면 스크롤).'),
          row('모바일 이미지',
            btn(b.mImage ? '바꾸기' : '따로 올리기', () => chooseStudioImage({ bg: 'm' })),
            ...(b.mImage ? [btn('PC 이미지 쓰기', () => { b.mImage = ''; push(); UI.global(); })] : [])),
          row('맞춤 · 비율', pick([['cover', '화면 채우기'], ['contain', '전체 보이기'], ['repeat', '바둑판'], ['size', '직접 비율·크기']], () => mb.fit, x => { mb.fit = x; }, () => UI.global())),
          ...(mb.image ? [
            bgFocus(mb, true),
            el('div', { className: 'tm-row2' }, btn('가운데로', () => { ensureMCustom(); mb.px = 50; mb.py = 50; mb.ox = 0; mb.oy = 0; mb.zoom = 100; push(); UI.global(); })),
            ...bgSliders(mb),
          ] : [hint('PC 배경 이미지가 없거나, 모바일 전용 이미지를 따로 올리면 세로 비율에 맞춰 조절할 수 있어요.')]),
          ...(mBgCount ? [el('div', { className: 'tm-row2' }, btn('모바일 배경 초기화', resetMobileBg))] : [])));
      bgMobFold.classList.add('is-m');
      background.append(
        el('div', { className: 'tm-m-bar' },
          el('div', {}, el('strong', { textContent: '모바일 CSS 편집 중' }), ' · 폭 740px 이하(모바일) 화면에만 적용돼요.'),
          ...(mBgCount ? [btn('모바일 초기화', resetMobileBg)] : [])),
        bgMobFold);
    } else {
      if (mBgCount > 0) {
        background.append(el('div', { className: 'tm-m-pill' },
          el('span', { textContent: `모바일 전용 배경 설정 ${mBgCount}개 적용 중` }),
          btn('모바일 편집', () => setView('m'))));
      }
      background.append(globalFold('bg-pc', ['PC 배경', devBadge('pc', 'PC')],
        devBox('pc', 'PC 화면 적용', '',
          row('색', ...color(() => b.color, x => { b.color = x || '#f2f1ed'; }, '#f2f1ed')),
          row('그라데이션', ...color(() => b.grad, x => { b.grad = x; }, '#1a2a5a', '없음')),
          row('각도', ...range(() => b.angle, x => { b.angle = x; }, 0, 360, 5, x => x + '°')),
          row('이미지', btn(b.image ? '바꾸기' : '올리기', () => chooseStudioImage({ bg: '1' })),
            ...(b.image ? [btn('지우기', () => { b.image = ''; push(); UI.global(); })] : [])),
          row('맞춤', pick([['cover', '화면 채우기'], ['contain', '전체 보이기'], ['repeat', '바둑판'], ['size', '직접 크기']], () => b.fit, x => { b.fit = x; }, () => UI.global())),
          ...(b.image ? [bgFocus(b),
            el('div', { className: 'tm-row2' }, btn('가운데로', () => { b.px = 50; b.py = 50; b.ox = 0; b.oy = 0; b.zoom = 100; push(); UI.global(); })),
            // 위치·크기 슬라이더: 끌기는 넘치는 방향으로만 움직여서, 어느 방향이든 정확히 맞출 수 있게 숫자로도 조정해요.
            ...bgSliders(b),
            hint('위 작은 화면을 끌거나 슬라이더로 위치·이동을 조절하세요. 끝에서 더 끌거나 세로 이동(-)을 줄이면 이미지가 위로 올라가며 위쪽이 크롭돼요.')] : []),
          row('어둡게', ...range(() => b.dim, x => { b.dim = x; }, 0, 90, 1, x => x + '%')),
          row('격자', pick([[0, '없음'], [1, '켜기']], () => (b.grid ?? ['c-sky', 'c-orbit'].includes(b.module)) ? 1 : 0, x => { b.grid = !!+x; }, () => UI.global())),
          ...((b.grid ?? ['c-sky', 'c-orbit'].includes(b.module)) ? [row('격자 진하기', ...range(() => b.gridOp ?? 100, x => { b.gridOp = x; }, 10, 100, 5, x => x + '%'))] : []))));
    }
    effects.append(globalFold('fx-bg', '배경 효과',
      row('효과', pick(MODULES, () => b.module, x => {
        b.module = x;
        if (['c-sky', 'deep'].includes(x) && lum(b.color) > .45) {   // 우주·심해는 어두운 장면이라 → 어두운 배경과 밝은 글자색으로 바꿔요
          b.color = '#05060f'; b.grad = ''; b.image = ''; b.dim = 0; Object.assign(c, { ink: '', pt: '', pt2: '' });
          notice('이 효과는 어두운 장면이라, 배경색과 글자색을 어둡게·밝게 바꿨어요.');
        }
      }, () => UI.global())),
      hint('선택한 장면은 메인과 공통 페이지의 배경에 표시돼요.'),
      ...(BG_OPTS[b.module] ? [bgOptsFold(b)] : [])));
    if (d.dashboard && !d.frame) palette.append(dashboardSideBlock());
    if (d.frame) palette.append(globalFold('pal-frame', '틀 색',
      ...(d.frame === 'w' ? [row('창 배경', ...color(() => c.win, x => { c.win = x; }, '#ffffff')),
        row('타이틀 글자', ...color(() => c.titleInk, x => { c.titleInk = x; }, '#111111')),
        row('창 안 글자', ...color(() => c.winInk, x => { c.winInk = x; }, '#111111'))] : []),
      row(d.frame === 'w' ? '제목 줄 · 메뉴' : '지면', ...color(() => c.paper, x => { c.paper = x; }, '#f2f1ed')),
      hint(d.frame === 'w' ? '타이틀 글자는 창 제목 줄의 글자만, 창 안 글자는 창 안쪽 글자만 바꿔요. 게시글·방명록 카드는 아래 “카드 배경·카드 글자”로 따로 정해요. 바깥 바탕은 “배경” 탭, 테두리는 “글자”, 검은 블록은 “포인트” 색을 따라요.'
        : d.frame === 'n' ? '바깥 바탕은 “배경” 탭의 색·그라데이션·이미지예요. 지면은 게시판 바탕에도 쓰여요. 카드는 아래 “카드 배경·카드 글자”로 정해요.'
        : `그림은 “배경” 탭에서 이미지로 올려요(메인 전체에 깔려요). 지면은 게시판·띠지 같은 종이 면의 색이에요. 틀의 강조색(띠·리본·탭)은 아래 ${['s', 'g'].includes(d.frame) ? '“보조 포인트” 색을 따르고, “포인트” 색은 게시판 글자·배지에 쓰여요(밝은 형광색은 종이 위에서 안 읽혀서 나눠 두었어요)' : '“포인트” 색을 따르고, 게시판 버튼·배지·링크에도 같은 색이 쓰여요'}. 캐치프레이즈·크레딧 같은 장식 문구는 “요소” 탭에서 고쳐요.`)));
    if (d.frame === 'w') {
      const dots = v => () => { Object.assign(c, v); push(); UI.global(); };
      palette.append(globalFold('pal-dots', '창 버튼 색',
        ...[['dot1', '왼쪽 버튼', '#111111'], ['dot2', '가운데 버튼', '#77756f'], ['dot3', '오른쪽 버튼', '#ffffff']].map(([k, label, fallback]) => row(label, ...color(() => c[k], x => { c[k] = x; }, fallback))),
        el('div', { className: 'tm-row2' }, btn('Mac 신호등 색', dots({ dot1: '#ff5f57', dot2: '#febc2e', dot3: '#28c840' })), btn('기본 흑백', dots({ dot1: '', dot2: '', dot3: '' }))),
        hint('메인과 게시판의 모든 창에 적용돼요.')));
    }
    palette.append(globalFold('pal-site', '사이트 색 · 글꼴',
      row('글자',...color(() => c.ink, x => { c.ink = x; }, '#111111')),
      row('포인트', ...color(() => c.pt, x => { c.pt = x; }, '#111111')),
      row('보조 포인트', ...color(() => c.pt2, x => { c.pt2 = x; }, '#555555')),
      row('기본 글꼴', fontPicker(() => d.font, x => { d.font = x; }))));
    palette.append(globalFold('pal-card', '게시글 카드 · 페이지 제목',
      row('카드 배경', ...color(() => c.pbg, x => { c.pbg = x; }, '#f5f7fc')),
      row('카드 글자', ...color(() => c.pnk, x => { c.pnk = x; }, '#10162e')),
      row('카드 포인트', ...color(() => c.pa, x => { c.pa = x; }, '#3556c9')),
      row('페이지 제목', ...color(() => c.title, x => { c.title = x; }, '#111111', '기본 그라데이션')),
      hint('게시판·방명록 같은 페이지 제목(h1)이에요. 비워 두면 SPACE ODDITY의 포인트색 그라데이션이 나오고, 색을 고르면 그 한 색으로 칠해요.'),
      hint('색·글꼴·배경·스크린 FX 효과는 게시판·방명록에도 적용돼요. 요소 배치는 메인 화면에만 있어요. (위 “보기”에서 다른 페이지를 미리볼 수 있어요)')));
    palette.append(globalFold('pal-bulk', '모든 요소의 글자색 변경', row('전체 글자 색', ...color(() => c.ink, bulkTextColor, '#111111')), hint('모든 글자와 위젯의 개별 글자색을 함께 바꿔요.')));
    // 게시판·방명록·캘린더·앨범에 공통으로 쓰이는 요소 꾸미기. 비워 두면(0·기본) 건드리지 않아요. 위 “보기”에서 게시판·방명록으로 바꿔 보며 고쳐요.
    const pg = d.page = d.page || {}, ps = k => x => { pg[k] = x; };
    const mObj = () => (pg.m && typeof pg.m === 'object') ? pg.m : {};
    const setM = (k, v) => { pg.m = mObj(); pg.m[k] = v; };
    const getVal = (k, def) => (isM && k in mObj() ? mObj()[k] : (pg[k] !== undefined ? pg[k] : def));
    const setVal = (k, dropEmpty = false) => x => {
      if (isM) {
        if (dropEmpty && (x === '' || x == null)) delete mObj()[k];
        else setM(k, x);
      } else {
        pg[k] = x;
      }
    };
    const PAGE_RESET = { h1Font: '', h1Size: 0, h1SizeM: 0, h1Weight: 0, h1Color: '', h1Spacing: 0, h1Align: '', h1Hide: false, crumbColor: '', crumbSize: 0, crumbHide: false, lineColor: '', lineWidth: 0, lineHide: false, wrapWidth: 0, paperRadius: 0, paperShadow: 0, paperCorners: true, btnRadius: 0,
      bodySize: 0, bodySizeM: 0, bodyLh: 0, wrapMarginX: -1, wrapMarginXM: -1, wrapPadX: -1, wrapPadXM: -1, paperMarginX: null, paperMarginXM: null, paperPadX: -1, paperPadY: -1, paperPadXM: -1, paperPadYM: -1 };
    // 0 = 기본(테마 CSS 그대로)인 슬라이더 / -1 = 기본인 여백 슬라이더
    const auto = (label, k, max, step = 1, unit = 'px') => row(label, ...range(() => pg[k] || 0, ps(k), 0, max, step, x => x ? x + unit : '기본'));
    const mAuto = (label, k, max, step = 1, unit = 'px') => row(label, ...range(() => getVal(k, 0) || 0, setVal(k), 0, max, step, x => x ? x + unit : '기본'));
    const size = (label, k, max, fallback, emptyLabel = '기본') => row(label, ...sizeRange(() => pg[k] || 0, ps(k), 0, max, label, emptyLabel, () => fallback));
    const mSize = (label, k, max, fallback, emptyLabel = '기본') => row(label, ...sizeRange(() => getVal(k, 0) || 0, setVal(k), 0, max, label, emptyLabel, () => fallback));
    const pad = (label, k, max) => row(label, ...range(() => pg[k] ?? -1, ps(k), -1, max, 1, x => x < 0 ? '기본' : x + 'px'));
    const mCheck = (label, k, def = false) => check(label, () => !!getVal(k, def), setVal(k), () => { if (isM) UI.global(); });
    const mColor = (label, k, def, emptyLabel = '기본') => row(label, ...color(() => getVal(k, '') || '', setVal(k, true), def, emptyLabel));
    const signedOpt = (label, k, min, max) => {
      const inp = el('input', { type: 'range', min, max, step: 1, value: pg[k] ?? 0 });
      const out = el('output', { textContent: pg[k] == null ? '기본' : pg[k] + 'px' });
      const clr = el('button', { type: 'button', className: 'tm-x', textContent: '기본', hidden: pg[k] == null });
      inp.oninput = () => { const v = +inp.value; pg[k] = v; out.textContent = v + 'px'; clr.hidden = false; push(); };
      clr.onclick = () => { pg[k] = null; inp.value = 0; out.textContent = '기본'; clr.hidden = true; push(); };
      return row(label, inp, out, clr);
    };
    const sub = t => el('p', { className: 'tm-sub', textContent: t });
    const viewPage = pgName => { $('tm-page').value = pgName; loadFrame(); };
    const BANNER_PANEL_RESET = { bannerStyle: '', bannerWidth: 0, bannerRadius: 0, bannerColumns: 0, bannerColumnsFixed: false, bannerGap: 12, bannerImageHeight: 0, bannerFit: 'contain', bannerItemLook: '', bannerName: '', bannerRatio: '', bannerItemPad: -1, bannerItemBw: -1, bannerItemBc: '', bannerItemBg: '', bannerBg: '', bannerInk: '', bannerBorder: '' };
    const PG_FOLD_KEYS = ['pg-body', 'pg-space', 'pg-h1', 'pg-head', 'pg-card', 'pg-banner', 'pg-scroll', 'pg-css'];
    const PAGE_M_RESET = { bodySizeM: 0, h1SizeM: 0, wrapMarginXM: -1, wrapPadXM: -1, paperMarginXM: null, paperPadYM: -1, paperPadXM: -1 };
    const LEGACY_M_MAP = { bodySize: 'bodySizeM', h1Size: 'h1SizeM', wrapMarginX: 'wrapMarginXM', wrapPadX: 'wrapPadXM', paperMarginX: 'paperMarginXM', paperPadY: 'paperPadYM', paperPadX: 'paperPadXM' };
    const mPageCount = (pg.bodySizeM > 0 ? 1 : 0) + (pg.h1SizeM > 0 ? 1 : 0)
      + ((pg.wrapMarginXM ?? -1) >= 0 ? 1 : 0) + ((pg.wrapPadXM ?? -1) >= 0 ? 1 : 0)
      + (pg.paperMarginXM != null ? 1 : 0)
      + ((pg.paperPadYM ?? -1) >= 0 ? 1 : 0) + ((pg.paperPadXM ?? -1) >= 0 ? 1 : 0)
      + Object.keys(mObj()).filter(k => !(k in LEGACY_M_MAP)).length;
    const foldAllBtn = btn('모두 접기', () => {
      const anyOpen = PG_FOLD_KEYS.some(k => globalFoldOpen.has(k));
      PG_FOLD_KEYS.forEach(k => anyOpen ? globalFoldOpen.delete(k) : globalFoldOpen.add(k));
      pages.querySelectorAll('details[data-fold-key]').forEach(f => { f.open = !anyOpen; });
      syncFoldBtn();
    });
    const syncFoldBtn = () => {
      foldAllBtn.textContent = PG_FOLD_KEYS.some(k => globalFoldOpen.has(k)) ? '모두 접기' : '모두 펼치기';
    };
    pages.addEventListener('toggle', syncFoldBtn, true);
    syncFoldBtn();
    const mFold = (key, title, ...kids) => {
      const f = globalFold(key, [title, devBadge(isM ? 'm' : 'pc')], ...kids);
      if (isM) f.classList.add('is-m');
      return f;
    };
    const devWrap = (refText, ...kids) => devBox(isM ? 'm' : 'pc', isM ? '폭 740px 이하(모바일)에만 적용' : 'PC 화면 적용', refText, ...kids);
    const getBannerM = () => ({ ...pg, ...mObj() });
    const patchBannerM = obj => { pg.m = mObj(); Object.assign(pg.m, obj); };
    const resetBanner = () => {
      if (isM) {
        const m = mObj();
        Object.keys(BANNER_PANEL_RESET).forEach(k => { delete m[k]; });
      } else {
        Object.assign(pg, BANNER_PANEL_RESET);
      }
      push(); UI.global();
    };
    pages.append(
      devSwitch(mPageCount),
      ...(isM ? [el('div', { className: 'tm-m-bar' },
        el('div', {}, el('strong', { textContent: '모바일 CSS 편집 중' }), ' · 폭 740px 이하(모바일) 화면에만 적용돼요.'),
        ...(mPageCount ? [btn('모바일 초기화', () => { Object.assign(pg, PAGE_M_RESET); delete pg.m; push(); UI.global(); })] : []))]
        : (mPageCount > 0 ? [el('div', { className: 'tm-m-pill' },
          el('span', { textContent: `모바일 전용 CSS ${mPageCount}개 적용 중` }),
          btn('모바일 편집', () => setView('m')))] : [])),
      el('div', { className: 'tm-row2' },
        btn('게시판 보기', () => viewPage('board')),
        btn('방명록 보기', () => viewPage('guestbook')),
        foldAllBtn),
      hint('모바일 CSS 모드에서는 모든 페이지 설정이 모바일(폭 740px 이하) 전용으로 저장돼요. 비워 둔(기본) 항목은 PC/테마 원래 값을 따라요.'),
      mFold('pg-body', '본문 글자',
        devWrap(isM ? `PC: ${pg.bodySize ? pg.bodySize + 'px' : '기본 16px'}` : (pg.bodySizeM ? `모바일: ${pg.bodySizeM}px` : ''),
          isM
            ? size('본문 크기', 'bodySizeM', 30, pg.bodySize || 16, 'PC와 같음')
            : size('본문 크기', 'bodySize', 30, 16),
          row('줄 간격', ...range(() => Math.max(100, getVal('bodyLh', 0) || 100), x => setVal('bodyLh')(x <= 100 ? 0 : x), 100, 260, 5, x => x <= 100 ? '기본' : (x / 100).toFixed(2)))),
        hint('게시글 본문·방명록 글·TRPG 개요에 적용돼요. 모바일(폭 740px 이하)은 비워 두면 PC 크기를 그대로 써요. 기본은 16px · 줄 간격 1.85예요.')),
      mFold('pg-space', '여백 · 마진 · 본문 폭',
        devWrap('',
          ...(isM ? [
            pad('틀 좌우 마진', 'wrapMarginXM', 80),
            pad('틀 좌우 패딩', 'wrapPadXM', 60),
            signedOpt('카드 좌우 마진', 'paperMarginXM', -60, 80),
            pad('카드 안쪽 세로', 'paperPadYM', 60),
            pad('카드 안쪽 가로', 'paperPadXM', 60),
          ] : [
            pad('틀 좌우 마진', 'wrapMarginX', 200),
            pad('틀 좌우 패딩', 'wrapPadX', 160),
            signedOpt('카드 좌우 마진', 'paperMarginX', -120, 200),
            pad('카드 안쪽 세로', 'paperPadY', 120),
            pad('카드 안쪽 가로', 'paperPadX', 120),
          ]),
          mAuto('본문 최대 폭', 'wrapWidth', 1800, 20)),
        hint('틀 좌우 마진은 본문 영역(main.wrap) 바깥 여백(0px = 화면 꽉 채움, 틀 테마 모바일 기본 10px), 틀 좌우 패딩은 본문 안쪽 여백, 카드 항목은 게시글·방명록 카드예요.')),
      mFold('pg-h1', '페이지 제목 (h1)',
        devWrap(isM ? `PC: ${pg.h1Size ? pg.h1Size + 'px' : '기본'}` : (pg.h1SizeM ? `모바일: ${pg.h1SizeM}px` : ''),
          isM
            ? size('제목 크기', 'h1SizeM', 120, pg.h1Size ? Math.max(20, Math.round(pg.h1Size * .65)) : 30, '자동')
            : size('제목 크기', 'h1Size', 120, 44),
          row('글꼴', fontPicker(() => getVal('h1Font', '') || '', setVal('h1Font', true))),
          row('굵기', pick([[0, '기본'], ...WEIGHTS], () => getVal('h1Weight', 0) || 0, x => setVal('h1Weight')(+x))),
          mColor('색', 'h1Color', inkNow(), '기본'),
          row('자간', ...range(() => getVal('h1Spacing', 0) || 0, setVal('h1Spacing'), -20, 60, 1, x => (x / 100).toFixed(2) + 'em')),
          row('정렬', pick([['', '기본'], ['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']], () => getVal('h1Align', '') || '', setVal('h1Align', true))),
          mCheck('제목 숨기기', 'h1Hide', false)),
        hint('모바일 크기를 비워 두면(자동) PC 크기의 65%(최소 20px)로 줄어요.')),
      mFold('pg-head', '경로 · 머리 아래 선',
        devWrap('',
          sub('경로 표시 (BOARD 같은 작은 글자)'),
          mColor('색', 'crumbColor', inkNow(), '기본'),
          mSize('크기', 'crumbSize', 24, 11),
          mCheck('경로 숨기기', 'crumbHide', false),
          sub('머리 아래 선'),
          mColor('색', 'lineColor', inkNow(), '기본'),
          mAuto('굵기', 'lineWidth', 8),
          mCheck('선 없애기', 'lineHide', false))),
      mFold('pg-card', '카드 · 버튼 모양',
        devWrap('',
          mAuto('카드 둥글기', 'paperRadius', 60),
          mAuto('카드 그림자', 'paperShadow', 100, 1, ''),
          mCheck('카드 모서리 장식(네모 표시) 보이기', 'paperCorners', true),
          mAuto('버튼 둥글기', 'btnRadius', 60))),
      mFold('pg-banner', '배너 패널 디자인',
        hint('파도타기(BANNER ↑) 창 안의 배너 카드·이미지 표시 형태·이름·열 수·라운딩과 창 스타일을 설정해요.'),
        devWrap('',
          ...bannerPanelControls(isM ? getBannerM : () => pg, isM ? patchBannerM : obj => Object.assign(pg, obj), resetBanner))),
      globalFold('pg-scroll', ['스크롤바 디자인', el('span', { className: 'tm-tree-tag', textContent: '공통' })],
        row('프리셋', pick([['', '브라우저 기본'], ['grid', '격자 · 눈금자 (기존 스타일)'], ['slim', '얇은 선'], ['round', '라운드'], ['square', '사각'], ['neon', '네온'], ['stripe', '스트라이프']], () => pg.scrollStyle || '', ps('scrollStyle'))),
        row('너비', ...range(() => pg.scrollWidth || 10, ps('scrollWidth'), 6, 20, 1, x => x + 'px')),
        row('손잡이', ...color(() => pg.scrollThumb || '', ps('scrollThumb'), '#111111')),
        row('트랙', ...color(() => pg.scrollTrack || '', ps('scrollTrack'), '#f2f1ed')),
        hint('게시판·방명록과 배너 패널에도 적용돼요. 운영체제와 브라우저에 따라 표시 방식이 달라질 수 있어요.')),
      mFold('pg-css', '추가 CSS (고급)',
        devWrap('',
          textIn(() => (isM ? mObj().css : pg.css) || '', setVal('css', true), { rows: 6, maxLength: 4000, placeholder: isM ? '.paper { box-shadow: none; }  .head h1 { text-align: center; }' : '.head h1 { text-shadow: 0 0 12px #f0f; }  .wrap { padding-top: 140px; }', spellcheck: false }),
          hint(isM ? '여기에 적는 CSS는 모바일(폭 740px 이하) @media 규칙 안에만 적용돼요.' : '위에 없는 요소는 직접 CSS로 고쳐요. 외부 주소(url(http…))·@import·스크립트성 구문은 저장할 때 지워져요.'))),
      el('div', { className: 'tm-row2' }, btn('페이지 설정 초기화', () => { Object.assign(pg, PAGE_RESET, { css: '' }); delete pg.m; push(); UI.global(); })));
    const fx = el('div', { style: 'display:grid;gap:8px' });
    d.fx.forEach((f, i) => {
      fx.append(el('div', { className: 'tm-fx' }, el('header', {}, pick(FX_TYPES, () => f.type, x => { f.type = x; }, () => UI.global()), btn('삭제', () => { d.fx.splice(i, 1); push(); UI.global(); }, 'danger')),
        row('양', ...range(() => f.count, x => { f.count = x; }, 0, 300, 5, x => x + '%')),
        row('속도', ...range(() => f.speed, x => { f.speed = x; }, 10, 300, 5, x => x + '%')),
        row('크기', ...range(() => f.size, x => { f.size = x; }, 50, 300, 5, x => x + '%')),
        ...(f.type === 'rain' ? [row('각도', ...range(() => f.angle ?? 100, x => { f.angle = x; }, 0, 360, 5, x => x + '°')), row('빗줄기 굵기', ...range(() => f.thick ?? 10, x => { f.thick = x; }, 1, 60, 1, x => (x / 10).toFixed(1) + 'px')), hint('각도 90° = 곧게 아래로, 100°~110° = 살짝 왼쪽으로 기울어진 비. 크기 = 빗줄기 길이예요.')] : []),
        ...(f.type === 'prism' ? [row('각도', ...range(() => f.angle ?? 65, x => { f.angle = x; }, 0, 360, 5, x => x + '°')), hint('0° = 오른쪽, 90° = 아래로, 180° = 왼쪽. 파스텔로 번진 큰 원이 이 방향으로 떨어져요. 양 = 원 개수, 크기 = 원 크기.')] : []),
        ...(f.type === 'aurora' ? [hint('양 = 밝기, 크기 = 커튼 높이.')] : []),
        fxColors(f),
        row('불투명도', ...range(() => f.op ?? 100, x => { f.op = x; }, 5, 100, 5, x => x + '%')),
        check('카드·게시판 아래에 표시 (배경으로)', () => f.back, x => { f.back = x; }),
        row('범위', pick([['all', '모든 페이지'], ['home', '메인 화면만']], () => f.pages, x => { f.pages = x; }))));
    });
    const add = btn('+ 효과 추가', () => { d.fx.push({ type: 'snow', count: 100, speed: 100, size: 100, angle: 65, thick: 10, color: '', colors: [], pages: 'all' }); push(); UI.global(); });
    add.disabled = d.fx.length >= 4;
    effects.append(globalFold('fx-screen', `스크린 효과 · ${d.fx.length}개`, fx, add));
  },
};
document.querySelectorAll('[data-pane]').forEach(t => t.onclick = () => UI.show(t.dataset.pane));

// 이미지 올리기: 요소 추가(여러 장) / 이미지 바꾸기 / 배경 이미지
function validStudioImageUrl(value) {
  if (value.length > 2048 || !/^https:\/\/[^\s<>"'\\()]+$/i.test(value)) return false;
  try { const u = new URL(value); return !!u.hostname && !u.username && !u.password; } catch { return false; }
}
function applyStudioImage(src, target, name = '이미지') {
  if (target.group) { const L = S.draft.layers.find(x => x.id === target.group); if (L) (S.view === 'm' ? mobileProxy(L) : L).gimg = src; }
  else if (target.bg === 'm') { S.draft.bg.mImage = src; S.draft.bg.mCustom = true; }
  else if (target.bg) S.draft.bg.image = src;
  else if (target.replace) { const L = S.draft.layers.find(x => x.id === target.replace); if (L) L.src = src; }
  else {
    if (S.draft.layers.length >= 150) throw new Error('요소는 최대 150개까지 추가할 수 있어요.');
    const L = imageLayer(src), selected = S.draft.layers.find(x => x.id === S.sel);
    const group = selected?.type === 'group' ? selected : S.draft.layers.find(x => x.id === selected?.parent && x.type === 'group');
    if (group) { L.parent = group.id; L.d = { x: 10, y: 10, w: 40, r: 0 }; }
    L.name = name; S.draft.layers.push(L); S.sel = L.id;
  }
  push(); UI.list(); UI.props(); if (target.bg) UI.global();
  if (!target.bg && !target.group && !target.replace) selectLayer(S.sel, true);
}
function chooseStudioImage(target = {}) {
  const dialog = el('dialog', { className: 'tm-image-dialog' });
  const mode = el('select', { 'aria-label': '이미지 추가 방식' }, ...[['url', '외부 이미지 URL'], ['local', '파일 첨부 · 저장 시 서버 업로드'], ['imgur', '파일 첨부 · 저장 시 Imgur 업로드']].map(([value, textContent]) => el('option', { value, textContent })));
  const url = el('input', { type: 'url', placeholder: 'https://i.imgur.com/…png', maxLength: 2048 });
  mode.setAttribute('aria-label', '이미지 추가 방식'); url.setAttribute('aria-label', '외부 이미지 URL');
  const error = el('p', { role: 'status', className: 'hint' });
  const close = () => { dialog.close(); dialog.remove(); };
  mode.onchange = () => { url.hidden = mode.value !== 'url'; };
  const submit = btn('선택한 방식으로 추가', () => {
    if (mode.value === 'url') {
      const value = url.value.trim();
      if (!validStudioImageUrl(value)) { error.textContent = 'https://로 시작하는 이미지 직접 주소를 입력해 주세요.'; return; }
      applyStudioImage(value, target); close();
    } else {
      const file = $('tm-file');
      for (const k of Object.keys(file.dataset)) delete file.dataset[k];
      Object.assign(file.dataset, target, { host: mode.value === 'imgur' ? 'imgur' : '' });
      file.multiple = !Object.keys(target).length; close(); file.click();
    }
  }, 'primary');
  dialog.append(h3('이미지 추가 방식'), mode, url, hint('선택한 파일은 브라우저에 임시 보관하고, 테마 저장 시 사용 중인 이미지만 업로드해요. 저장 전 새로고침하거나 창을 닫으면 사라져요. 외부 URL과 Imgur는 사이트 저장 공간을 사용하지 않아요.'), error, el('div', { className: 'tm-row2' }, submit, btn('취소', close)));
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  document.body.append(dialog); dialog.showModal(); url.focus();
}
$('tm-file').onchange = e => run(async () => {
  const input = e.target, files = [...input.files], replace = input.dataset.replace, bg = input.dataset.bg, grp = input.dataset.group, host = input.dataset.host || '';
  input.value = ''; delete input.dataset.replace; delete input.dataset.bg; delete input.dataset.group; input.multiple = true;
  if (!files.length) return;
  notice('이미지를 준비하는 중…');
  const target = grp ? { group: grp } : bg ? { bg } : replace ? { replace } : {};
  if (!Object.keys(target).length && S.draft.layers.length + files.length > 150) throw new Error('요소는 최대 150개까지 추가할 수 있어요.');
  for (const f of files) applyStudioImage(stageImage(f, host), target, f.name.replace(/\.[^.]+$/, '').slice(0, 40) || '이미지');
  notice('브라우저에 이미지를 임시 추가했어요. 저장 시 사용 중인 파일만 업로드돼요.');
});
