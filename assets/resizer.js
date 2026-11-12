'use strict';
// Drag handle that makes an element's height user-adjustable (mouse, touch, or arrow keys). Remembers the last height.
//   parent.append(NHResize.attach(targetEl, { min: 240, key: 'nhEdRich', onResize(h) {} }))
(function () {
  function attach(target, opts) {
    const o = Object.assign({ min: 240, max: () => innerHeight * 2, key: '', onResize: null }, opts);
    const grip = document.createElement('div');
    grip.className = 'ed-grip'; grip.tabIndex = 0; grip.title = '드래그해서 에디터 높이를 조절하세요';
    grip.setAttribute('role', 'separator'); grip.setAttribute('aria-orientation', 'horizontal'); grip.setAttribute('aria-label', '에디터 높이 조절');
    grip.append(document.createElement('i'));

    const set = (h, save) => {
      h = Math.round(Math.min(o.max(), Math.max(o.min, h)));
      target.style.height = h + 'px';
      if (o.onResize) o.onResize(h);
      if (save && o.key) { try { localStorage.setItem(o.key, String(h)); } catch (e) { /* storage may be blocked */ } }
    };
    if (o.key) { try { const v = +localStorage.getItem(o.key); if (v) set(v, false); } catch (e) { /* ignore */ } }

    grip.addEventListener('pointerdown', e => {
      e.preventDefault();
      try { grip.setPointerCapture(e.pointerId); } catch (err) { /* synthetic/ended pointer: still works without capture */ }
      const y0 = e.clientY, h0 = target.getBoundingClientRect().height;
      grip.classList.add('drag'); document.body.classList.add('resizing');
      const move = ev => set(h0 + ev.clientY - y0, false);
      const up = () => {
        grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up);
        grip.classList.remove('drag'); document.body.classList.remove('resizing');
        set(target.getBoundingClientRect().height, true);
      };
      grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up);
    });
    grip.addEventListener('keydown', e => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      set(target.getBoundingClientRect().height + (e.key === 'ArrowDown' ? 40 : -40), true);
    });
    return grip;
  }
  window.NHResize = { attach };
})();
