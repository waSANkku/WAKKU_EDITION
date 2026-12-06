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
  const loose = window.WakkuPresetPlacement(grid);
  const floatingPos = (value, at) => value.floating?.[at] || value.floating?.d || value.floating?.m;
  const frame = new URLSearchParams(location.search).get('look') || window.WakkuStudioDraft?.frame || window.WakkuBoot?.theme?.frame || (document.documentElement.classList.contains('f-mag') ? 'j' : '');
  const cards = window.WakkuFrameCards.map(([id]) => ({ id, node: document.querySelector(`[data-card="${id}"]`) }));
  const elements = Object.entries(window.WakkuFrameElements).flatMap(([key, spec]) => {
    if (spec.frames && !spec.frames.includes(frame)) return [];
    const node = document.querySelector(spec.selectors?.[frame] || spec.selector);
    if (!node) return [];
    node.dataset.dashId = 'dash-el-' + key;
    const parent = spec.parents?.[frame] || spec.parentElement;
    if (window.WakkuFrameElements[parent]?.shape) node.dataset.shapePart = '';
    if (spec.shape) {
      node.classList.add('shape-group');
      node.dataset.groupShape = spec.shape;
    }
    if (spec.kind === 'text' || spec.kind === 'link') defaultText.set(node, node.textContent);
    return [{ key, id: 'dash-el-' + key, node, kind: spec.kind, shape: spec.shape, fixed: !!spec.fixed, href: node.getAttribute('href') }];
  });
  let config = {}, editor, selected;
  const round = value => Math.round(value * 100) / 100;
  const within = (value, min, max) => Math.max(min, Math.min(max, round(value)));
  const screenY = pos => round(pos.y * innerHeight / (pos.refH || (view() === 'm' ? 760 : 720)));

  // 데이터로 채우는 글자도 관리자가 정한 문구가 있으면 그 문구를 유지해요.
  function setText(node, text) {
    defaultText.set(node, text);
    const next = customText.get(node) ?? text;
    if (node.textContent !== next) node.textContent = next;
  }
  function place(node, pos = defaultPos) {
    const part = node.hasAttribute('data-shape-part');
    node.style.translate = pos.x || pos.y ? (part ? `${pos.x}cqw ${pos.y}cqh` : `${pos.x}% ${pos.y}%`) : '';
    node.style.width = pos.w === 100 && !pos.sizedWidth ? '' : pos.w + '%';
    node.style.height = pos.h ? pos.h + 'px' : '';
    node.style.maxWidth = pos.sizedWidth ? 'none' : '';
    node.style.minWidth = pos.sizedWidth ? '0' : '';
    node.style.maxHeight = pos.h ? 'none' : '';
    node.style.minHeight = pos.h ? '0' : '';
    node.style.rotate = pos.r ? pos.r + 'deg' : '';
    node.classList.toggle('positioned', !!(node.style.translate || node.style.rotate || node.style.width));
  }
  function freePlace(node, pos) {
    Object.assign(node.style, { translate: '', rotate: pos.r ? pos.r + 'deg' : '', left: pos.x + '%', top: pos.y + 'px', width: pos.w + '%', height: pos.h + 'px', zIndex: pos.z || 1, padding: '', borderWidth: '' });
    const style = getComputedStyle(node);
    const sides = ['Top', 'Right', 'Bottom', 'Left'];
    const padding = sides.map(side => parseFloat(style['padding' + side]) || 0);
    const borders = sides.map(side => parseFloat(style['border' + side + 'Width']) || 0);
    const width = grid.clientWidth * pos.w / 100;
    const fit = (size, total) => total > size ? size / total : 1;
    const bx = fit(width, borders[1] + borders[3]), by = fit(pos.h, borders[0] + borders[2]);
    // 브라우저는 0보다 큰 소수점 테두리를 1px로 그릴 수 있어요.
    const fittedBorders = borders.map((value, i) => {
      const scale = i % 2 ? bx : by;
      return scale < 1 ? Math.floor(value * scale) : value;
    });
    const px = fit(width - fittedBorders[1] - fittedBorders[3], padding[1] + padding[3]);
    const py = fit(pos.h - fittedBorders[0] - fittedBorders[2], padding[0] + padding[2]);
    node.classList.toggle('frame-tight', px < 1 || py < 1 || bx < 1 || by < 1);
    if (bx < 1 || by < 1) node.style.borderWidth = fittedBorders.map(value => value + 'px').join(' ');
    if (px < 1 || py < 1) node.style.padding = padding.map((value, i) => value * (i % 2 ? px : py) + 'px').join(' ');
  }
  // 지금 화면에 보이는 카드 위치를 자유 배치 좌표(그리드 안쪽 기준)로 읽어요.
  function layout() {
    const box = grid.getBoundingClientRect(), width = grid.clientWidth;
    const zoom = box.width / grid.offsetWidth || 1;
    const left = box.left + grid.clientLeft * zoom, top = box.top + grid.clientTop * zoom;
    return Object.fromEntries(cards.flatMap(({ id, node }) => {
      const r = node.getBoundingClientRect();
      if (!r.width) return [];
      const saved = config[id]?.free?.[view()];
      if (saved) return [[id, { ...saved, y: screenY(saved), refH: innerHeight }]];
      const z = within((Number.parseInt(getComputedStyle(node).zIndex, 10) || 0) + 1, 1, 99);
      return [[id, { x: round((r.left - left) / zoom / width * 100), y: Math.round((r.top - top) / zoom), refH: innerHeight, w: round(r.width / zoom / width * 100), h: Math.round(r.height / zoom), z }]];
    }));
  }
  function showFree(positions) {
    grid.classList.add('free');
    const visible = Object.fromEntries(Object.entries(positions).map(([id, pos]) => [id, { ...pos, y: screenY(pos) }]));
    if (document.documentElement.classList.contains('f-obi')) {
      const anchors = ['recent', 'date', 'music', 'banners'].filter(id => visible[id] && !config[id]?.hidden && !config[id]?.deleted);
      const offset = view() === 'd' ? 22 : 0;
      const bandTop = anchors.length ? Math.min(...anchors.map(id => visible[id].y)) - offset : visible.intro?.y || 0;
      grid.style.setProperty('--obi-band-top', Math.max(0, bandTop) + 'px');
    }
    let bottom = 0;
    for (const { id, node } of cards) if (visible[id]) {
      freePlace(node, visible[id]);
      if (!config[id]?.hidden && !config[id]?.deleted) bottom = Math.max(bottom, visible[id].y + visible[id].h);
    }
    // 배치가 없는 카드(숨겼다가 다시 보인 카드)는 맨 아래에 놓아요.
    for (const { id, node } of cards) {
      if (visible[id] || config[id]?.hidden || config[id]?.deleted) continue;
      freePlace(node, { x: 2, y: bottom + 20, w: view() === 'm' ? 96 : 40, h: 220, z: 1 });
      bottom += 240;
    }
    // 맨 아래 카드 밑 여유: 틀 CSS의 --free-extra(없으면 140px, DESKTOP 독 자리). 너무 크면 화면이 늘 넘쳐 스크롤이 생겨요.
    const extra = parseFloat(getComputedStyle(grid).getPropertyValue('--free-extra'));
    const screenBottom = innerHeight - grid.getBoundingClientRect().top - scrollY;
    grid.style.height = Math.max(screenBottom, bottom + (Number.isFinite(extra) ? extra : 140)) + 'px';
  }
  function applyCard(node, value) {
    window.WakkuPresetMotion(node, value);
    if (node.dataset.card === 'music') window.WakkuPresetMusic.layout(node, value);
    node.classList.toggle('card-hidden', value.hidden === true || value.deleted === true);
    for (const [key, name, prop] of [['background', 'card-bg', '--card-bg'], ['ink', 'card-ink', '--card-ink'], ['accent', 'card-accent', '--pt']]) {
      const color = /^#[a-f0-9]{6}$/i.test(value[key] || '') ? value[key] : '';
      node.classList.toggle(name, !!color);
      if (color) node.style.setProperty(prop, color); else node.style.removeProperty(prop);
    }
  }
  function applyElement({ node, kind, shape, fixed, href }, value) {
    window.WakkuPresetMotion(node, value);
    const size = view() === 'm' ? value.ms || value.size : value.size, style = node.style;
    node.classList.toggle('card-hidden', value.hidden === true || value.deleted === true);
    style.fontSize = size ? size + 'px' : '';
    // 요소마다 고른 글꼴은 사이트 “기본 글꼴”(theme.js가 !important로 거는 규칙)보다 앞서요.
    if (value.font) style.setProperty('font-family', `"${value.font}", "Pretendard Variable", sans-serif`, 'important'); else style.removeProperty('font-family');
    style.fontWeight = value.weight || '';
    style.fontStyle = typeof value.italic === 'boolean' ? (value.italic ? 'italic' : 'normal') : '';
    style.letterSpacing = value.spacing ? value.spacing / 100 + 'em' : '';
    style.textAlign = value.align || '';
    style.backgroundColor = value.bgc || '';
    if ((node.dataset.copyOriginalId || node.id) === 'kv-copy') {
      for (const [key, prop] of [['lineGap', '--kv-copy-line-gap'], ['lineWidth', '--kv-copy-line-width']]) {
        if (value[key] == null) style.removeProperty(prop);
        else style.setProperty(prop, value[key] + 'px');
      }
      if (value.lineLength > 0) style.setProperty('--kv-copy-line-length', value.lineLength + 'px');
      else style.removeProperty('--kv-copy-line-length');
    }
    if (shape) {
      node.classList.add('shape-group');
      node.dataset.groupShape = value.groupShape || shape;
    }
    style.opacity = value.opacity == null || value.opacity === 100 ? '' : value.opacity / 100;
    style.setProperty('color', value.color || '', 'important');
    node.classList.toggle('element-ink', !!value.color);
    if (value.color) style.setProperty('--element-ink', value.color); else style.removeProperty('--element-ink');
    if (kind === 'text' || kind === 'link') {
      if (typeof value.text === 'string') customText.set(node, value.text); else customText.delete(node);
      if ((node.dataset.copyOriginalId || node.id) === 'kv-kicker') style.textTransform = customText.has(node) ? 'none' : '';
      setText(node, defaultText.get(node));
    }
    if (kind === 'link') {
      let link;
      try { if (value.link) link = new URL(value.link, root); } catch { /* 입력 중에는 원래 링크를 둬요. */ }
      const popup = value.openMode === 'popup';
      node.setAttribute('href', !popup && link && /^https?:$/.test(link.protocol) ? link.href : href);
      if (popup) {
        node.setAttribute('aria-haspopup', 'dialog');
        node.setAttribute('aria-controls', 'intro-panel');
      } else {
        node.removeAttribute('aria-haspopup');
        node.removeAttribute('aria-controls');
      }
    }
    if (kind === 'date') node.classList.toggle('fmt-custom', !!value.fmt);   // 형식을 고르면 틀의 덧붙임 표기(월·요일)는 빼요
    const position = value[view()] || defaultPos;
    place(node, fixed ? { ...defaultPos, w: position.w, h: position.h, r: position.r, sizedWidth: position.sizedWidth } : position);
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
  const copies = window.WakkuPresetCopies = window.WakkuCreatePresetCopies(grid, view, (source, node, value) => {
    const spec = elements.find(item => item.node === source);
    if (!spec) return;
    defaultText.set(node, source.textContent);
    applyElement({ ...spec, node, fixed: false }, value);
    window.WakkuFrame.renderCopy?.(spec.key, node, value);
  }, (_, node, value) => {
    applyCard(node, value);
    if (node.dataset.card === 'music') window.WakkuPresetMusic.layout(node, value);
  });
  function apply(next, nextEditor = editor) {
    loose.restore();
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
      grid.style.removeProperty('--obi-band-top');
      for (const { id, node } of cards) {
        node.classList.remove('frame-tight');
        Object.assign(node.style, { left: '', top: '', height: '', zIndex: '', padding: '', borderWidth: '' });
        place(node, config[id]?.[at] || defaultPos);
      }
    }
    window.WakkuFrame.onApply?.();
    for (const { key, node } of elements) {
      const value = config.elements?.[key];
      if (value?.detached) loose.detach(node, floatingPos(value, at) || loose.measure(node));
    }
    copies.apply(config, editor);
  }
  window.WakkuFrame = { setText, element: key => config.elements?.[key] || {} };

  const draft = studio ? window.WakkuStudioDraft : window.WakkuBoot?.theme;
  const active = draft?.frame ? draft.dashboard || {} : null;
  if (active) { apply(active); addEventListener('resize', () => apply(config)); }
  if (!studio || !draft?.frame) return;

  document.body.classList.add('frame-studio');
  const editable = [
    ...cards.map(({ id, node }) => ({ id: 'dash-' + id, node })),
    ...elements.map(({ id, key, node, fixed }) => ({ id, node, fixed, element: true, position: () => {
      const value = config.elements?.[key] || {};
      return value.detached ? floatingPos(value, view()) || loose.measure(node) : value[view()];
    } })),
  ];
  // 스튜디오 코어는 DASHBOARD와 같은 이름의 조종기를 써요. layout 은 창 자유 배치용이에요.
  window.WakkuDashboard = {
    apply, layout, previewLayout: showFree,
    previewPosition: (id, pos) => {
      if (copies.position(id, pos)) return;
      const node = elements.find(item => item.id === id)?.node;
      if (node) { if (loose.has(node)) loose.place(node, pos); else place(node, pos); }
    },
    measureElement: id => {
      const node = elements.find(item => item.id === id)?.node;
      return node ? loose.measure(node) : copies.measure(id);
    },
    select: (id, ids = [id]) => {
      selected = editable.find(item => item.id === id);
      copies.select(ids);
      for (const item of editable) item.node.classList.toggle('card-selected', ids.includes(item.id));
    },
    defaultText: id => copies.defaultText(id) ?? defaultText.get(elements.find(item => item.id === id)?.node),
  };

  const isLocked = id => {
    if (!id.startsWith('dash-el-')) return config[id.slice(5)]?.locked;
    const idKey = id.slice(8), specs = window.WakkuFrameElements;
    for (let key = idKey; key; key = specs[key]?.parents?.[frame] || specs[key]?.parentElement) {
      if (config.elements?.[key]?.locked) return true;
      if (config.elements?.[key]?.detached) return false;
    }
    return config[specs[idKey]?.card]?.locked;
  };
  const moveBounds = node => node.hasAttribute('data-shape-part') ? node.parentElement : node;
  addEventListener('keydown', e => {
    if (!selected || !editor || e.target.closest?.('input,textarea,select,[contenteditable]')) return;
    const shift = { ArrowLeft: ['x', -1], ArrowRight: ['x', 1], ArrowUp: ['y', -1], ArrowDown: ['y', 1] }[e.key];
    if (!shift) return;
    if (isLocked(selected.id)) return;
    e.preventDefault();
    const [axis, sign] = shift, big = e.shiftKey ? 5 : 1;
    if (selected.element) {
      if (selected.fixed) return;
      const position = selected.position() || defaultPos;
      editor.onMove(selected.id, view(), { ...position, [axis]: round(position[axis] + sign * .5 * big) });
      return;
    }
    const positions = layout(), id = selected.id.slice(5), pos = positions[id];
    if (!pos) return;
    pos[axis] = round(pos[axis] + sign * (axis === 'x' ? .5 : 2) * big);
    editor.onLayout(view(), positions);
  });

  for (const { id, node } of cards) {
    const handle = Object.assign(document.createElement('span'), { className: 'frame-resize', title: '끌어서 크기 조절' });
    node.append(handle);
    node.addEventListener('click', e => {
      if (window.WakkuStudioClickAllowed && e.target.closest('a[href]')) return;
      e.preventDefault(); e.stopPropagation();
    }, true);
    // 창 어디를 끌어도 창이 움직여요. 먼저 선택해 둔 요소(타이틀 제외)를 끌 때만 그 요소가 움직여요.
    node.addEventListener('pointerdown', e => {
      if (!editor || e.button !== 0) return;
      e.stopPropagation();
      const inner = e.target.closest('[data-dash-id]');
      const element = editable.find(item => item.element && item.node === inner);
      const resize = e.target === handle;
      const pick = () => editor.onSelect(resize || !element ? 'dash-' + id : element.id, e.shiftKey);
      const at = view(), moveElement = !resize && element && !element.fixed;
      const targetId = resize || !element ? 'dash-' + id : element.id;
      if (!e.shiftKey && !isLocked(targetId) && window.WakkuStudioDragSelection?.(e, targetId, resize ? handle : node, resize)) {
        e.preventDefault();
        return;
      }
      pick();
      if (e.shiftKey) return;
      if (e.pointerType === 'touch' || isLocked(resize || !element ? 'dash-' + id : element.id) || (!moveElement && isLocked('dash-' + id))) return;
      e.preventDefault();
      const origin = element?.position?.() || defaultPos;
      const snap = resize ? null : window.WakkuStudioGridSnap?.(moveElement ? element.node : node);
      const snapEdge = resize && window.WakkuStudioResizeSnap;
      const resizeRect = snapEdge ? node.getBoundingClientRect() : null;
      let positions, start, next;
      const move = evt => {
        const delta = [evt.clientX - e.clientX, evt.clientY - e.clientY];
        if (!next && Math.hypot(...delta) < 3) return;
        const [dx, dy] = snapEdge
          ? [snapEdge(resizeRect.right, delta[0]), snapEdge(resizeRect.bottom, delta[1])]
          : snap ? snap(...delta) : delta;
        if (moveElement) {
          const bounds = moveBounds(element.node);
          next = { ...origin, x: round(origin.x + dx / Math.max(1, bounds.offsetWidth) * 100), y: round(origin.y + dy / Math.max(1, bounds.offsetHeight) * 100) };
          place(element.node, next);
          return;
        }
        if (!positions) {
          positions = layout();
          start = positions[id];
        }
        const width = grid.clientWidth;
        next = resize
          ? { ...start, w: Math.max(.01, round(start.w + dx / width * 100)), h: Math.max(1, Math.round(start.h + dy)) }
          : { ...start, x: round(start.x + dx / width * 100), y: round(start.y + dy) };
        showFree({ ...positions, [id]: next });
      };
      const end = evt => {
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', end);
        node.removeEventListener('lostpointercapture', end);
        if (evt.type !== 'pointerup') { apply(config); return; }
        if (!next) return;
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
  // 요소는 원래 카드의 안과 밖을 오가므로 요소에 직접 드래그를 연결해요.
  for (const element of editable.filter(item => item.element)) {
    element.node.addEventListener('pointerdown', e => {
      if (!editor || e.button !== 0 || e.target.closest('[data-dash-id]') !== element.node) return;
      e.preventDefault(); e.stopPropagation();
      if (!e.shiftKey && !isLocked(element.id) && window.WakkuStudioDragSelection?.(e, element.id, element.node)) return;
      editor.onSelect(element.id, e.shiftKey);
      if (e.shiftKey || isLocked(element.id) || element.fixed) return;
      const origin = element.position() || defaultPos, at = view();
      const snap = window.WakkuStudioGridSnap?.(element.node);
      let next;
      const move = evt => {
        const bounds = loose.has(element.node) ? loose.bounds() : moveBounds(element.node);
        const delta = [evt.clientX - e.clientX, evt.clientY - e.clientY];
        if (!next && Math.hypot(...delta) < 3) return;
        const [dx, dy] = snap ? snap(...delta) : delta;
        next = { ...origin, x: round(origin.x + dx / Math.max(1, bounds.offsetWidth) * 100),
          y: round(origin.y + dy / Math.max(1, bounds.offsetHeight) * 100) };
        if (loose.has(element.node)) loose.place(element.node, next);
        else place(element.node, next);
      };
      const end = evt => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', end);
        if (!next) return;
        if (editor.onDetach && loose.outsideCard(element.node, evt.clientX, evt.clientY)) {
          editor.onDetach(element.id, at, loose.measure(element.node));
        } else editor.onMove(element.id, at, next);
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', end);
    });
  }
})();
