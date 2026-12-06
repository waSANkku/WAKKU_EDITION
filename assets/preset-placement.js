'use strict';
const presetDepth = new Map();
const presetStill = matchMedia('(prefers-reduced-motion:reduce)');
let presetPointer = [0, 0], presetDepthFrame = 0;
function paintPresetDepth() {
  presetDepthFrame = 0;
  for (const { animation, amount } of presetDepth.values()) {
    const [x, y] = presetStill.matches ? [0, 0] : presetPointer;
    const keyframe = { transform: `translate(${x * amount * .8}px,${y * amount * .8}px)`, composite: 'add' };
    animation.effect.setKeyframes([keyframe, keyframe]);
  }
}
function schedulePresetDepth() {
  if (presetDepth.size && !presetDepthFrame) presetDepthFrame = requestAnimationFrame(paintPresetDepth);
}
addEventListener('pointermove', e => {
  presetPointer = [e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1];
  schedulePresetDepth();
});
addEventListener('pointerout', e => {
  if (!e.relatedTarget) { presetPointer = [0, 0]; schedulePresetDepth(); }
});
presetStill.addEventListener('change', schedulePresetDepth);

window.WakkuPresetMusic = {
  layout(card, value) {
    if (value.musicLayout) card.dataset.musicLayout = value.musicLayout;
    else delete card.dataset.musicLayout;
    card.dataset.musicCover = value.musicCover || 'square';
    if (value.musicCoverSize) card.style.setProperty('--preset-cover-size', value.musicCoverSize + 'px');
    else card.style.removeProperty('--preset-cover-size');
  },
  preview(root) {
    if (!window.WakkuStudioDraft) return null;
    const lists = window.WakkuBoot?.music || [];
    const track = (lists.find(list => list.default && list.items?.length) || lists.find(list => list.items?.length))?.items[0];
    if (!track) return null;
    const art = track.thumb ? new URL(track.thumb, root).href : `https://i.ytimg.com/vi/${encodeURIComponent(track.id)}/hqdefault.jpg`;
    return { has: true, title: track.title || '재생곡', artist: track.artist, art };
  },
  cover(image, source) {
    if (image.dataset.source === (source || '')) return;
    image.dataset.source = source || '';
    image.hidden = !source;
    image.onerror = () => { image.hidden = true; };
    if (source) image.src = source;
    else image.removeAttribute('src');
  },
};

// A preset copy owns its layout and settings. Live content and widget actions
// use the original widget, so copies do not start additional players or requests.
window.WakkuCreatePresetCopies = function (stage, view, styleElement, styleCard) {
  const layer = document.createElement('div');
  layer.className = 'preset-loose-stage';
  layer.dataset.presetCopies = '';
  layer.style.zIndex = '801';
  if (getComputedStyle(stage).position === 'static') stage.style.position = 'relative';
  stage.append(layer);
  const cloneStyles = document.createElement('style');
  document.head.append(cloneStyles);
  let styleKey = '';
  const nodes = new Map(), positions = new Map(), defaults = new Map();
  const originals = new WeakMap();
  let config = {}, editor, queued = 0, dragging = false, selection = [];
  const sourceNode = id => id.startsWith('dash-el-')
    ? stage.ownerDocument.querySelector(`[data-dash-id="${id}"]`)
    : stage.querySelector(`[data-card="${id.slice(5)}"]`);
  const observer = new MutationObserver(() => {
    if (!queued && !dragging) queued = requestAnimationFrame(render);
  });
  const position = (id, pos) => {
    const node = nodes.get(id);
    if (!node) return false;
    if (node.hasAttribute('data-copy-root')) {
      Object.assign(node.parentElement.style, { left: pos.x + '%', top: pos.y + '%', width: pos.w + '%', rotate: (pos.r || 0) + 'deg' });
      node.style.height = pos.h ? pos.h + 'px' : '';
    } else {
      node.style.translate = pos.x || pos.y ? `${pos.x}% ${pos.y}%` : '';
      node.style.width = pos.w === 100 && !pos.sizedWidth ? '' : pos.w + '%';
      node.style.height = pos.h ? pos.h + 'px' : '';
      node.style.rotate = pos.r ? pos.r + 'deg' : '';
    }
    return true;
  };
  const settings = id => config.elements?.[id.slice(8)] || {};
  function locked(id) {
    for (let node = nodes.get(id); node; node = node.parentElement?.closest('[data-dash-id]')) {
      if (settings(node.dataset.dashId).locked) return true;
    }
    return false;
  }
  function select(ids) {
    selection = ids;
    for (const [id, node] of nodes) node.style.outline = ids.includes(id) ? '2px dashed #3a7bd5' : '';
  }
  function render() {
    queued = 0;
    if (dragging) return;
    observer.disconnect();
    for (const node of nodes.values()) {
      presetDepth.get(node)?.animation.cancel();
      presetDepth.delete(node);
    }
    layer.replaceChildren(); nodes.clear(); positions.clear(); defaults.clear();
    const observed = new Set();
    const originalIds = new Set();
    for (const [key, copy] of Object.entries(config.copies || {})) {
      const id = 'dash-el-' + key, value = settings(id), source = sourceNode(copy.source);
      if (!source || value.deleted || value.hidden) continue;
      observed.add(source);
      const clone = source.cloneNode(true), box = document.createElement('div');
      const children = [source, ...source.querySelectorAll('*')];
      const twins = [clone, ...clone.querySelectorAll('*')];
      const copiedParts = new Map(Object.entries(copy.parts || {}).map(([part, original]) => ['dash-el-' + original, 'dash-el-' + part]));
      const sourceByCopyId = new Map();
      const idMap = new Map();
      for (let i = 0; i < children.length; i++) {
        const original = children[i], twin = twins[i];
        originals.set(twin, original);
        if (original.id) {
          const nextId = key + '-node-' + i;
          idMap.set(original.id, nextId); twin.id = nextId;
          twin.dataset.copyOriginalId = original.id;
          originalIds.add(original.id);
        }
        if (twin.hasAttribute('data-dash-id')) twin.removeAttribute('data-dash-id');
        const mapped = i === 0 ? id : copiedParts.get(original.dataset.dashId);
        if (!mapped) continue;
        twin.dataset.dashId = mapped;
        nodes.set(mapped, twin);
        sourceByCopyId.set(mapped, original);
        defaults.set(mapped, original.textContent);
      }
      for (const twin of twins) {
        for (const attr of ['for', 'aria-labelledby', 'aria-describedby', 'aria-controls']) {
          const text = twin.getAttribute(attr);
          if (text) twin.setAttribute(attr, text.split(/\s+/).map(token => idMap.get(token) || token).join(' '));
        }
      }
      clone.classList.remove('card-hidden', 'dash-element-hidden', 'dash-card-hidden', 'card-selected', 'dash-card-selected');
      clone.querySelectorAll('.frame-resize').forEach(handle => handle.remove());
      clone.dataset.copyRoot = '';
      clone.dataset.presetLoose = key;
      clone.style.maxWidth = 'none';
      clone.style.minWidth = '0';
      Object.assign(clone.style, { translate: '', rotate: '', left: '', top: '', width: '', zIndex: '' });
      box.className = 'preset-loose-box';
      box.append(clone); layer.append(box);
      if (copy.source.startsWith('dash-el-')) styleElement(source, clone, value);
      else styleCard(source, clone, value);
      const floating = value.floating || {};
      const pos = floating[view()] || floating.d || floating.m;
      if (pos) { positions.set(id, pos); position(id, pos); }
      for (const [part, original] of sourceByCopyId) {
        if (part === id) continue;
        const twin = nodes.get(part), data = settings(part);
        twin.classList.remove('card-selected', 'dash-card-selected');
        styleElement(original, twin, data);
        twin.hidden = !!(data.hidden || data.deleted);
        if (twin.hidden) twin.style.setProperty('display', 'none', 'important');
        positions.set(part, data[view()] || { x: 0, y: 0, w: 100, r: 0 });
      }
    }
    const nextStyleKey = [...originalIds].sort().join(' ');
    if (nextStyleKey !== styleKey) {
      styleKey = nextStyleKey;
      const rewrite = rules => [...rules].map(rule => {
        if (rule.selectorText) {
          let changed = false;
          const selectors = rule.selectorText.replace(/#([a-zA-Z0-9_-]+)/g, (token, id) => {
            if (!originalIds.has(id)) return token;
            changed = true;
            return `:is(#preset-unmatched,[data-copy-original-id="${id}"])`;
          });
          if (!changed) return '';
          // Keep selector specificity and pseudo-elements intact.
          return rule.style.cssText ? `${selectors}{${rule.style.cssText}}` : '';
        }
        if (!rule.cssRules || !/^@(media|supports|container)\b/i.test(rule.cssText)) return '';
        const body = rewrite(rule.cssRules);
        return body ? rule.cssText.slice(0, rule.cssText.indexOf('{')) + '{' + body + '}' : '';
      }).join('\n');
      cloneStyles.textContent = [...document.styleSheets].filter(sheet => sheet.ownerNode !== cloneStyles).map(sheet => {
        try { return rewrite(sheet.cssRules); } catch { return ''; }
      }).join('\n');
    }
    for (const source of observed) observer.observe(source, { subtree: true, childList: true, characterData: true, attributes: true });
    select(selection);
  }
  layer.addEventListener('click', e => {
    if (editor && !window.WakkuStudioClickAllowed) { e.preventDefault(); return; }
    const target = e.target.closest('a,button,input,summary,[role="button"]');
    const original = originals.get(target);
    if (!original) return;
    const data = target.dataset.dashId ? settings(target.dataset.dashId) : {};
    if (target.getAttribute('aria-controls') === 'intro-panel' && data.openMode === 'popup') {
      e.preventDefault(); window.WakkuIntroOpen?.(data.link); return;
    }
    if (target.matches('a[href]') && target.href !== original.href && !target.getAttribute('aria-haspopup')) return;
    e.preventDefault();
    if (target.matches('button') && typeof original.onclick === 'function') {
      original.onclick.call(original, e);
      return;
    }
    original.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: e.button, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey }));
  });
  layer.addEventListener('pointerdown', e => {
    const node = e.target.closest('[data-dash-id]');
    if (!editor || !node || e.button !== 0) return;
    const id = node.dataset.dashId;
    if (!e.shiftKey && !locked(id) && window.WakkuStudioDragSelection?.(e, id, node)) return;
    editor.onSelect(id, e.shiftKey);
    if (e.shiftKey || locked(id) || (window.WakkuStudioClickAllowed && e.target.closest('a,button'))) return;
    const start = positions.get(id);
    if (!start) return;
    e.preventDefault();
    const bounds = node.hasAttribute('data-copy-root') ? stage : node;
    const width = bounds.clientWidth || 1, height = bounds.clientHeight || 1;
    const snap = window.WakkuStudioGridSnap?.(node);
    let next;
    dragging = true;
    layer.setPointerCapture(e.pointerId);
    const move = evt => {
      if (evt.pointerId !== e.pointerId) return;
      const delta = [evt.clientX - e.clientX, evt.clientY - e.clientY];
      if (!next && Math.hypot(...delta) < 3) return;
      const [dx, dy] = snap ? snap(...delta) : delta;
      next = { ...start, x: start.x + dx / width * 100, y: start.y + dy / height * 100 };
      position(id, next);
    };
    const end = evt => {
      if (evt.pointerId !== e.pointerId) return;
      dragging = false;
      layer.removeEventListener('pointermove', move);
      layer.removeEventListener('pointerup', end);
      layer.removeEventListener('lostpointercapture', end);
      if (evt.type === 'pointerup' && next) editor.onMove(id, view(), next);
      else if (next) render();
    };
    layer.addEventListener('pointermove', move);
    layer.addEventListener('pointerup', end);
    layer.addEventListener('lostpointercapture', end);
  });
  return {
    apply(cfg, callbacks) { config = cfg; editor = callbacks; render(); },
    position, select, defaultText: id => defaults.get(id),
    parts(id) { return [...(sourceNode(id)?.querySelectorAll('[data-dash-id]') || [])].map(node => node.dataset.dashId.slice(8)); },
    measure(id) {
      const node = nodes.get(id) || sourceNode(id);
      if (!node) return null;
      const box = node.getBoundingClientRect(), bounds = stage.getBoundingClientRect();
      if (!stage.clientWidth || !stage.clientHeight) return null;
      if (!box.width) return { x: 10, y: 10, w: 25, r: 0 };
      return { x: (box.left - bounds.left) / stage.clientWidth * 100, y: (box.top - bounds.top) / stage.clientHeight * 100,
        w: box.width / stage.clientWidth * 100, h: Math.max(1, Math.round(box.height)), r: 0 };
    },
  };
};

window.WakkuBindIntroPopup = function (root, link, getSettings) {
  const dialog = document.getElementById('intro-panel');
  const content = dialog.querySelector('iframe');
  window.WakkuIntroOpen = (url = getSettings().link) => {
    const page = new URL('themes/mono/intro.html', root);
    if (url) {
      try {
        const selected = new URL(url, root);
        const slug = selected.searchParams.get('page');
        if (selected.origin === page.origin && selected.pathname === page.pathname && slug) page.searchParams.set('page', slug);
      } catch {}
    }
    page.searchParams.set('embed', '1');
    if (content.src !== page.href) content.src = page.href;
    if (!dialog.open) dialog.showModal();
  };
  link.addEventListener('click', event => {
    if (getSettings().openMode !== 'popup' || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); window.WakkuIntroOpen();
  });
  dialog.querySelector('[data-intro-close],#frame-intro-close').onclick = () => dialog.close();
};
window.WakkuPresetMotion = function (node, value) {
  const depth = Number(value.depth) || 0;
  const existing = presetDepth.get(node);
  if (depth && node.animate) {
    if (existing) existing.amount = depth;
    else {
      const animation = node.animate([{ transform: 'translate(0,0)', composite: 'add' }], { duration: 1, fill: 'both' });
      animation.pause();
      animation.currentTime = 0;
      presetDepth.set(node, { animation, amount: depth });
    }
    schedulePresetDepth();
  } else if (existing) {
    existing.animation.cancel();
    presetDepth.delete(node);
  }
  const effects = ['float', 'drift', 'sway', 'breathe', 'pulse', 'spin', 'blink'];
  const active = effects.includes(value.anim);
  node.classList.toggle('preset-motion', active);
  node.style.animation = active
    ? `nt-${value.anim} ${600 / (value.speed || 100)}s ${value.anim === 'spin' ? 'linear infinite' : 'ease-in-out infinite alternate'}`
    : value.anim === 'none' ? 'none' : '';
  node.style.animationComposition = active && value.anim !== 'blink' ? 'add' : '';
  if (active) node.style.setProperty('--a', (value.amp ?? 30) / 100);
  else node.style.removeProperty('--a');
};
window.WakkuPresetPlacement = function (stage) {
  const mounted = new Map();
  const inherited = ['color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing',
    'text-align', 'background-color', 'background-image', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius', 'padding', 'box-shadow',
    'text-shadow', 'display', 'align-items', 'justify-content', 'gap', 'white-space', 'clip-path'];
  let layer, styles;
  function measure(node) {
    const source = node.getBoundingClientRect(), bounds = stage.getBoundingClientRect();
    if (!source.width || !stage.clientWidth || !stage.clientHeight) return { x: 10, y: 10, w: 20, r: 0 };
    const pct = (value, total) => Math.round(value / total * 10000) / 100;
    return { x: pct(source.left - bounds.left - stage.clientLeft, stage.clientWidth), y: pct(source.top - bounds.top - stage.clientTop, stage.clientHeight), w: pct(source.width, stage.clientWidth), r: 0, ...(node.style.height ? { h: node.offsetHeight } : {}) };
  }
  function restore() {
    for (const [node, { marker, box }] of mounted) {
      marker.replaceWith(node);
      box.remove();
      delete node.dataset.presetLoose;
    }
    mounted.clear();
    if (styles) styles.textContent = '';
  }
  function place(node, pos) {
    const box = mounted.get(node)?.box;
    if (!box) return;
    Object.assign(box.style, { left: pos.x + '%', top: pos.y + '%', width: pos.w + '%', rotate: pos.r + 'deg' });
    node.style.height = pos.h ? pos.h + 'px' : '';
  }
  function detach(node, pos) {
    if (!layer) {
      layer = Object.assign(document.createElement('div'), { className: 'preset-loose-stage' });
      styles = document.head.appendChild(document.createElement('style'));
      stage.append(layer);
    }
    const key = node.dataset.dashId, computed = getComputedStyle(node);
    const declarations = inherited.map(prop => [prop, computed.getPropertyValue(prop)]).filter(([, value]) => value);
    styles.textContent += `[data-preset-loose="${key}"]{${declarations.map(([prop, value]) => prop + ':' + value).join(';')}}`;
    const marker = document.createComment(key);
    const box = Object.assign(document.createElement('div'), { className: 'preset-loose-box' });
    node.replaceWith(marker);
    node.dataset.presetLoose = key;
    Object.assign(node.style, { translate: '', rotate: '', width: '' });
    box.append(node); layer.append(box);
    mounted.set(node, { marker, box });
    place(node, pos);
  }
  function outsideCard(node, x, y) {
    const card = node.closest('[data-card]');
    if (!card) return false;
    const b = card.getBoundingClientRect();
    return x < b.left || x > b.right || y < b.top || y > b.bottom;
  }
  return { restore, detach, place, measure, outsideCard, bounds: () => stage, has: node => mounted.has(node) };
};
