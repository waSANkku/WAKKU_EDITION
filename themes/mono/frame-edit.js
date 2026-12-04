'use strict';
// 틀 테마 복제본의 카드(창)·요소 설정을 입혀요. 테마 스튜디오 미리보기에서는 클릭·끌기·크기 조절·방향키 편집도 해요.
// 설정: { 카드: {hidden, background, ink, accent, free: {d, m}}, elements: { 요소: {...} } }
// free[화면] = {x: 가로 %, y: 세로 px, w: 너비 %, h: 높이 px, z: 겹침 순서}. 하나라도 있으면 그 화면은 그리드 대신 자유 배치예요.
(() => {
  const root = new URL('../../', document.currentScript.src);
  const studio = new URLSearchParams(location.search).has('studio');
  const defaultText = new WeakMap(), customText = new WeakMap();
  const defaultPos = { x: 0, y: 0, w: 100, r: 0 };
  const view = () => matchMedia('(max-width: 740px)').matches ? 'm' : 'd';
  const grid = document.querySelector('.home-grid');
  const cards = window.WakkuFrameCards.map(([id]) => ({ id, node: document.querySelector(`[data-card="${id}"]`) }));
  const elements = Object.entries(window.WakkuFrameElements).flatMap(([key, spec]) => {
    const node = document.querySelector(spec.selector);
    if (!node) return [];
    node.dataset.dashId = 'dash-el-' + key;
    if (spec.kind === 'text' || spec.kind === 'link') defaultText.set(node, node.textContent);
    return [{ key, id: 'dash-el-' + key, node, kind: spec.kind, fixed: !!spec.fixed, href: node.getAttribute('href') }];
  });
  let config = {}, editor, selected;
  const round = value => Math.round(value * 100) / 100;
  const within = (value, min, max) => Math.max(min, Math.min(max, round(value)));

  // 데이터로 채우는 글자도 관리자가 정한 문구가 있으면 그 문구를 유지해요.
  function setText(node, text) {
    defaultText.set(node, text);
    const next = customText.get(node) ?? text;
    if (node.textContent !== next) node.textContent = next;
  }
  function place(node, pos = defaultPos) {
    node.style.translate = pos.x || pos.y ? `${pos.x}% ${pos.y}%` : '';
    node.style.width = pos.w === 100 ? '' : pos.w + '%';
    node.style.rotate = pos.r ? pos.r + 'deg' : '';
  }
  function freePlace(node, pos) {
    Object.assign(node.style, { translate: '', rotate: '', left: pos.x + '%', top: pos.y + 'px', width: pos.w + '%', height: pos.h + 'px', zIndex: pos.z || 1 });
  }
  // 지금 화면에 보이는 카드 위치를 자유 배치 좌표(그리드 안쪽 기준)로 읽어요.
  function layout() {
    const box = grid.getBoundingClientRect(), left = box.left + grid.clientLeft, top = box.top + grid.clientTop, width = grid.clientWidth;
    return Object.fromEntries(cards.flatMap(({ id, node }) => {
      const r = node.getBoundingClientRect();
      if (!r.width) return [];
      return [[id, { x: round((r.left - left) / width * 100), y: Math.round(r.top - top), w: round(r.width / width * 100), h: Math.round(r.height), z: config[id]?.free?.[view()]?.z || 1 }]];
    }));
  }
  function showFree(positions) {
    grid.classList.add('free');
    let bottom = 0;
    for (const { id, node } of cards) if (positions[id]) { freePlace(node, positions[id]); bottom = Math.max(bottom, positions[id].y + positions[id].h); }
    // 배치가 없는 카드(숨겼다가 다시 보인 카드)는 맨 아래에 놓아요.
    for (const { id, node } of cards) {
      if (positions[id] || config[id]?.hidden) continue;
      freePlace(node, { x: 2, y: bottom + 20, w: view() === 'm' ? 96 : 40, h: 220, z: 1 });
      bottom += 240;
    }
    // 맨 아래 카드 밑 여유: 틀 CSS의 --free-extra(없으면 140px, DESKTOP 독 자리). 너무 크면 화면이 늘 넘쳐 스크롤이 생겨요.
    const extra = parseFloat(getComputedStyle(grid).getPropertyValue('--free-extra'));
    grid.style.height = bottom + (Number.isFinite(extra) ? extra : 140) + 'px';
  }
  function applyCard(node, value) {
    node.classList.toggle('card-hidden', value.hidden === true);
    for (const [key, name, prop] of [['background', 'card-bg', '--card-bg'], ['ink', 'card-ink', '--card-ink'], ['accent', 'card-accent', '--pt']]) {
      const color = /^#[a-f0-9]{6}$/i.test(value[key] || '') ? value[key] : '';
      node.classList.toggle(name, !!color);
      if (color) node.style.setProperty(prop, color); else node.style.removeProperty(prop);
    }
  }
  function applyElement({ node, kind, fixed, href }, value) {
    const size = view() === 'm' ? value.ms || value.size : value.size, style = node.style;
    node.classList.toggle('card-hidden', value.hidden === true);
    style.fontSize = size ? size + 'px' : '';
    // 요소마다 고른 글꼴은 사이트 “기본 글꼴”(theme.js가 !important로 거는 규칙)보다 앞서요.
    if (value.font) style.setProperty('font-family', `"${value.font}", "Pretendard Variable", sans-serif`, 'important'); else style.removeProperty('font-family');
    style.fontWeight = value.weight || '';
    style.letterSpacing = value.spacing ? value.spacing / 100 + 'em' : '';
    style.textAlign = value.align || '';
    style.backgroundColor = value.bgc || '';
    style.opacity = value.opacity == null || value.opacity === 100 ? '' : value.opacity / 100;
    style.setProperty('color', value.color || '', 'important');
    node.classList.toggle('element-ink', !!value.color);
    if (value.color) style.setProperty('--element-ink', value.color); else style.removeProperty('--element-ink');
    if (kind === 'text' || kind === 'link') {
      if (typeof value.text === 'string') customText.set(node, value.text); else customText.delete(node);
      setText(node, defaultText.get(node));
    }
    if (kind === 'link') {
      let link;
      try { if (value.link) link = new URL(value.link, root); } catch { /* 입력 중에는 원래 링크를 둬요. */ }
      node.setAttribute('href', link && /^https?:$/.test(link.protocol) ? link.href : href);
    }
    if (kind === 'date') node.classList.toggle('fmt-custom', !!value.fmt);   // 형식을 고르면 틀의 덧붙임 표기(월·요일)는 빼요
    if (!fixed) place(node, value[view()] || defaultPos);   // 타이틀 바는 창에 고정이에요
    node.classList.toggle('positioned', !!node.style.translate || !!node.style.rotate || !!node.style.width);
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
  function apply(next, nextEditor = editor) {
    config = next || {};
    editor = nextEditor;
    for (const { id, node } of cards) applyCard(node, config[id] || {});
    applyCardOrder(cards, config.order);
    for (const element of elements) applyElement(element, config.elements?.[element.key] || {});
    const at = view();
    const positions = Object.fromEntries(cards.flatMap(({ id }) => config[id]?.free?.[at] ? [[id, config[id].free[at]]] : []));
    if (Object.keys(positions).length) showFree(positions);
    else {
      grid.classList.remove('free'); grid.style.height = '';
      for (const { id, node } of cards) {
        Object.assign(node.style, { left: '', top: '', height: '', zIndex: '' });
        place(node, config[id]?.[at] || defaultPos);
      }
    }
    window.WakkuFrame.onApply?.();
  }
  window.WakkuFrame = { setText, element: key => config.elements?.[key] || {} };

  const draft = studio ? window.WakkuStudioDraft : window.WakkuBoot?.theme;
  const active = draft?.frame ? draft.dashboard || {} : null;
  if (active) { apply(active); addEventListener('resize', () => apply(config)); }
  if (!studio || !draft?.frame) return;

  document.body.classList.add('frame-studio');
  const editable = [
    ...cards.map(({ id, node }) => ({ id: 'dash-' + id, node })),
    ...elements.map(({ id, key, node, fixed }) => ({ id, node, fixed, element: true, position: () => config.elements?.[key]?.[view()] })),
  ];
  const topZ = positions => Math.min(99, Math.max(1, ...Object.values(positions).map(p => p.z || 1)) + 1);
  // 스튜디오 코어는 DASHBOARD와 같은 이름의 조종기를 써요. layout 은 창 자유 배치용이에요.
  window.WakkuDashboard = {
    apply, layout,
    select: id => {
      selected = editable.find(item => item.id === id);
      for (const item of editable) item.node.classList.toggle('card-selected', item === selected);
    },
    defaultText: id => defaultText.get(elements.find(item => item.id === id)?.node),
  };

  addEventListener('keydown', e => {
    if (!selected || !editor || e.target.closest?.('input,textarea,select,[contenteditable]')) return;
    const shift = { ArrowLeft: ['x', -1], ArrowRight: ['x', 1], ArrowUp: ['y', -1], ArrowDown: ['y', 1] }[e.key];
    if (!shift) return;
    e.preventDefault();
    const [axis, sign] = shift, big = e.shiftKey ? 5 : 1;
    if (selected.element) {
      if (selected.fixed) return;
      const position = selected.position() || defaultPos;
      editor.onMove(selected.id, view(), { ...position, [axis]: within(position[axis] + sign * .5 * big, -50, 150) });
      return;
    }
    const positions = layout(), id = selected.id.slice(5), pos = positions[id];
    if (!pos) return;
    pos[axis] = axis === 'x' ? within(pos.x + sign * .5 * big, -20, 100) : within(pos.y + sign * 2 * big, 0, 4000);
    editor.onLayout(view(), positions);
  });

  for (const { id, node } of cards) {
    const handle = Object.assign(document.createElement('span'), { className: 'frame-resize', title: '끌어서 크기 조절' });
    node.append(handle);
    node.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); }, true);
    // 창 어디를 끌어도 창이 움직여요. 먼저 선택해 둔 요소(타이틀 제외)를 끌 때만 그 요소가 움직여요.
    node.addEventListener('pointerdown', e => {
      if (!editor || e.button !== 0) return;
      e.stopPropagation();
      const inner = e.target.closest('[data-dash-id]');
      const element = editable.find(item => item.element && item.node === inner);
      const resize = e.target === handle;
      const pick = () => editor.onSelect(resize || !element ? 'dash-' + id : element.id);
      if (e.pointerType === 'touch') { pick(); return; }
      e.preventDefault();
      const at = view(), moveElement = !resize && element && element === selected && !element.fixed;
      const origin = element?.position?.() || defaultPos;
      let positions, start, next;
      const move = evt => {
        const dx = evt.clientX - e.clientX, dy = evt.clientY - e.clientY;
        if (!next && Math.hypot(dx, dy) < 3) return;
        if (moveElement) {
          next = { ...origin, x: within(origin.x + dx / Math.max(1, element.node.offsetWidth) * 100, -50, 150), y: within(origin.y + dy / Math.max(1, element.node.offsetHeight) * 100, -50, 150) };
          place(element.node, next);
          return;
        }
        if (!positions) {
          positions = layout();
          start = { ...positions[id], z: topZ(positions) };
        }
        const width = grid.clientWidth;
        next = resize
          ? { ...start, w: within(start.w + dx / width * 100, 10, 100), h: Math.round(within(start.h + dy, 60, 2000)) }
          : { ...start, x: within(start.x + dx / width * 100, -20, 100), y: Math.round(within(start.y + dy, 0, 4000)) };
        showFree({ ...positions, [id]: next });
      };
      const end = evt => {
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', end);
        node.removeEventListener('lostpointercapture', end);
        if (evt.type !== 'pointerup') { apply(config); return; }
        if (!next) { pick(); return; }
        if (moveElement) { editor.onMove(element.id, at, next); return; }
        editor.onLayout(at, { ...positions, [id]: next });
        editor.onSelect('dash-' + id);
      };
      node.setPointerCapture(e.pointerId);
      node.addEventListener('pointermove', move);
      node.addEventListener('pointerup', end);
      node.addEventListener('lostpointercapture', end);
    });
  }
  // 카드 밖 틀 장식 문구(.fdeco): 누르면 선택하고, 선택한 채로 끌면 옮겨요.
  for (const element of editable.filter(item => item.element && !item.node.closest('[data-card]'))) {
    element.node.addEventListener('pointerdown', e => {
      if (!editor || e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      if (element !== selected) { editor.onSelect(element.id); return; }
      const origin = element.position() || defaultPos, at = view();
      let next;
      const move = evt => {
        next = { ...origin, x: within(origin.x + (evt.clientX - e.clientX) / Math.max(1, element.node.offsetWidth) * 100, -50, 150),
          y: within(origin.y + (evt.clientY - e.clientY) / Math.max(1, element.node.offsetHeight) * 100, -50, 150) };
        place(element.node, next);
      };
      const end = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); if (next) editor.onMove(element.id, at, next); };
      addEventListener('pointermove', move);
      addEventListener('pointerup', end);
    });
  }
})();
