'use strict';
// 클라이언트 이미지 자르기 · 90도 회전 · 자동 용량/해상도 축소 도구.
window.NHImageCrop = (() => {
  const CSS_ID = 'nh-crop-style';
  function ensureStyle() {
    if (document.getElementById(CSS_ID)) return;
    const s = document.createElement('style');
    s.id = CSS_ID;
    s.textContent = `
.nh-crop-dialog{--nc-bg:var(--pbg,#ffffff);--nc-ink:var(--pnk,#17233e);--nc-line:color-mix(in srgb,var(--nc-ink) 18%,transparent);--nc-r:var(--dash-radius,4px);margin:auto;padding:0;width:min(600px,calc(100vw - 20px));max-height:calc(100dvh - 20px);border:1px solid var(--nc-line);border-radius:var(--nc-r);background:var(--nc-bg);color:var(--nc-ink);box-shadow:0 22px 60px rgba(0,0,0,.45);display:grid;grid-template-rows:auto auto minmax(0,1fr) auto;overflow:hidden;font:400 13.5px/1.5 'Pretendard Variable','Pretendard','Malgun Gothic',sans-serif;z-index:2147483647}
.nh-crop-dialog::backdrop{background:rgba(5,8,20,.65);backdrop-filter:blur(3px)}
.nh-crop-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-bottom:1px solid var(--nc-line)}
.nh-crop-head h3{margin:0;font-size:15px;font-weight:700;line-height:1.3}
.nh-crop-tools{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:10px 16px;border-bottom:1px solid var(--nc-line);background:color-mix(in srgb,var(--nc-ink) 4%,transparent)}
.nh-crop-ratios{display:inline-flex;gap:4px;margin-left:auto;flex-wrap:wrap}
.nh-crop-dialog button{border:1px solid var(--nc-line);border-radius:var(--nc-r);background:var(--nc-bg);color:var(--nc-ink);padding:5px 10px;font:600 12px/1.4 inherit;cursor:pointer;white-space:nowrap}
.nh-crop-dialog button:hover{border-color:var(--nc-ink)}
.nh-crop-dialog button:disabled{opacity:.45;cursor:wait}
.nh-crop-dialog button[aria-pressed="true"],.nh-crop-dialog button.nh-crop-ok{background:var(--nc-ink);border-color:var(--nc-ink);color:var(--nc-bg)}
.nh-crop-dialog button.nh-crop-ok:hover{opacity:.88}
.nh-crop-stage{position:relative;display:grid;place-items:center;padding:12px;background:#111622;min-height:240px;max-height:58dvh;overflow:hidden}
.nh-crop-canvas{display:block;max-width:100%;max-height:100%;touch-action:none;user-select:none}
.nh-crop-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:12px 16px;border-top:1px solid var(--nc-line)}
.nh-crop-info{font-size:12px;opacity:.78;margin-right:auto}
.nh-crop-actions{display:flex;gap:8px;align-items:center}
@media(max-width:540px){
  .nh-crop-ratios{margin-left:0;width:100%}
  .nh-crop-stage{min-height:200px}
}`;
    document.head.append(s);
  }

  function formatBytes(n) {
    if (!Number.isFinite(n) || n < 0) return '0 B';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function decodeFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      const clean = () => URL.revokeObjectURL(url);
      img.onload = () => { clean(); resolve(img); };
      img.onerror = () => { clean(); reject(new Error('이미지를 읽을 수 없어요.')); };
      img.src = url;
    });
  }

  function canvasHasAlpha(canvas) {
    const t = document.createElement('canvas');
    t.width = 48; t.height = 48;
    const ctx = t.getContext('2d');
    ctx.drawImage(canvas, 0, 0, 48, 48);
    const data = ctx.getImageData(0, 0, 48, 48).data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 250) return true;
    }
    return false;
  }

  function toBlobAsync(canvas, mime, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error('이미지를 변환하지 못했어요.'))), mime, quality);
    });
  }

  function renderScaled(srcCanvas, sx, sy, sw, sh, outW, outH, flattenWhite) {
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(outW));
    out.height = Math.max(1, Math.round(outH));
    const ctx = out.getContext('2d');
    if (flattenWhite) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, out.width, out.height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
    return out;
  }

  async function encodeRegion(srcCanvas, sx, sy, sw, sh, opts, origFile) {
    const maxDim = opts.maxDim || 1600;
    const maxBytes = opts.maxBytes || 1.5 * 1024 * 1024;
    let targetW, targetH;
    if (opts.outWidth && opts.outHeight) {
      const k = Math.min(1, opts.outWidth / sw, opts.outHeight / sh);
      targetW = Math.max(1, Math.round(sw * k));
      targetH = Math.max(1, Math.round(sh * k));
    } else {
      const k = Math.min(1, maxDim / Math.max(sw, sh));
      targetW = Math.max(1, Math.round(sw * k));
      targetH = Math.max(1, Math.round(sh * k));
    }

    let fmt = opts.format || 'auto';
    if (fmt === 'auto') {
      const mayAlpha = origFile && (origFile.type === 'image/png' || origFile.type === 'image/webp');
      const probe = renderScaled(srcCanvas, sx, sy, sw, sh, Math.min(48, targetW), Math.min(48, targetH), false);
      fmt = (mayAlpha && canvasHasAlpha(probe)) ? 'image/webp' : 'image/jpeg';
    }

    const runPass = async (w, h, mime) => {
      const c = renderScaled(srcCanvas, sx, sy, sw, sh, w, h, mime === 'image/jpeg');
      if (mime === 'image/png') {
        return toBlobAsync(c, 'image/png');
      }
      const qualities = [0.86, 0.76, 0.65, 0.54, 0.42];
      let blob = await toBlobAsync(c, mime, qualities[0]);
      if (blob.type !== mime && mime === 'image/webp') {
        // webp 인코딩 미지원 브라우저는 png로 폴백
        return toBlobAsync(c, 'image/png');
      }
      for (let i = 1; i < qualities.length && blob.size > maxBytes; i++) {
        blob = await toBlobAsync(c, mime, qualities[i]);
      }
      return blob;
    };

    let blob = await runPass(targetW, targetH, fmt);
    for (const scale of [0.75, 0.55]) {
      if (blob.size <= maxBytes) break;
      const nw = Math.max(32, Math.round(targetW * scale));
      const nh = Math.max(32, Math.round(targetH * scale));
      blob = await runPass(nw, nh, blob.type === 'image/png' ? 'image/png' : fmt);
    }

    const extMap = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
    const base = (origFile?.name || 'image').replace(/\.[^.]+$/, '') || 'image';
    const ext = extMap[blob.type] || '.jpg';
    return new File([blob], base + ext, { type: blob.type, lastModified: Date.now() });
  }

  function makeRotatedCanvas(img, rot) {
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    const s = Math.min(1, 2400 / Math.max(natW, natH));
    const w = Math.max(1, Math.round(natW * s));
    const h = Math.max(1, Math.round(natH * s));
    const swap = rot === 90 || rot === 270;
    const c = document.createElement('canvas');
    c.width = swap ? h : w;
    c.height = swap ? w : h;
    const ctx = c.getContext('2d');
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    return c;
  }

  async function shrink(file, opts = {}) {
    if (!file) return file;
    const maxBytes = opts.maxBytes || 1.5 * 1024 * 1024;
    const maxDim = opts.maxDim || 1600;
    if (file.type === 'image/gif') {
      return file;
    }
    let img;
    try {
      img = await decodeFile(file);
    } catch {
      return file;
    }
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (Math.max(natW, natH) <= maxDim && file.size <= maxBytes && !opts.forceReencode) {
      return file;
    }
    const src = makeRotatedCanvas(img, 0);
    return encodeRegion(src, 0, 0, src.width, src.height, opts, file);
  }

  function defaultBox(rw, rh, aspect) {
    if (!aspect) return { x: 0, y: 0, w: rw, h: rh };
    let w = rw, h = w / aspect;
    if (h > rh) { h = rh; w = h * aspect; }
    return { x: (rw - w) / 2, y: (rh - h) / 2, w, h };
  }

  async function open(file, opts = {}) {
    ensureStyle();
    const img = await decodeFile(file);
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    const isGif = file.type === 'image/gif';

    return new Promise(resolve => {
      const dlg = document.createElement('dialog');
      dlg.className = 'nh-crop-dialog';
      dlg.setAttribute('aria-label', opts.title || '이미지 편집');

      const head = document.createElement('div'); head.className = 'nh-crop-head';
      const title = document.createElement('h3'); title.textContent = opts.title || '이미지 편집';
      const closeX = document.createElement('button'); closeX.type = 'button'; closeX.textContent = '닫기';
      head.append(title, closeX);

      const tools = document.createElement('div'); tools.className = 'nh-crop-tools';
      const btnL = document.createElement('button'); btnL.type = 'button'; btnL.textContent = '↺ 90° 왼쪽';
      const btnR = document.createElement('button'); btnR.type = 'button'; btnR.textContent = '↻ 90° 오른쪽';
      const btnReset = document.createElement('button'); btnReset.type = 'button'; btnReset.textContent = '초기화';
      tools.append(btnL, btnR, btnReset);

      let aspect = opts.aspect || null;
      if (opts.allowAspectSwitch) {
        const ratioBox = document.createElement('div'); ratioBox.className = 'nh-crop-ratios';
        const defs = [['자유', null], ['1:1', 1], ['4:3', 4 / 3], ['16:9', 16 / 9]];
        const rBtns = [];
        for (const [label, val] of defs) {
          const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
          b.setAttribute('aria-pressed', String(val === aspect));
          b.onclick = () => {
            aspect = val;
            rBtns.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
            box = defaultBox(rotCanvas.width, rotCanvas.height, aspect);
            draw();
          };
          rBtns.push(b);
          ratioBox.append(b);
        }
        tools.append(ratioBox);
      }

      const stage = document.createElement('div'); stage.className = 'nh-crop-stage';
      const canvas = document.createElement('canvas'); canvas.className = 'nh-crop-canvas';
      stage.append(canvas);

      const foot = document.createElement('div'); foot.className = 'nh-crop-foot';
      const info = document.createElement('span'); info.className = 'nh-crop-info';
      const maxLabel = opts.outWidth && opts.outHeight
        ? `${opts.outWidth}×${opts.outHeight}`
        : `최대 ${opts.maxDim || 1600}px`;
      info.textContent = `원본 ${natW}×${natH} (${formatBytes(file.size)}) · 자동 최적화(${maxLabel})`;

      const actions = document.createElement('div'); actions.className = 'nh-crop-actions';
      const btnCancel = document.createElement('button'); btnCancel.type = 'button'; btnCancel.textContent = '취소';
      const btnApply = document.createElement('button'); btnApply.type = 'button'; btnApply.className = 'nh-crop-ok'; btnApply.textContent = '적용';
      if (isGif && opts.allowOriginalGif && file.size <= 2 * 1024 * 1024) {
        const btnGif = document.createElement('button'); btnGif.type = 'button'; btnGif.textContent = '원본 GIF 유지';
        btnGif.onclick = () => finish(file);
        actions.append(btnGif);
      }
      actions.append(btnCancel, btnApply);
      foot.append(info, actions);

      dlg.append(head, tools, stage, foot);
      document.body.append(dlg);

      let rot = 0;
      let rotCanvas = makeRotatedCanvas(img, rot);
      let box = defaultBox(rotCanvas.width, rotCanvas.height, aspect);
      let view = { cw: 1, ch: 1, scale: 1, ox: 0, oy: 0, dw: 1, dh: 1 };

      const draw = () => {
        const maxW = Math.max(240, stage.clientWidth - 24);
        const maxH = Math.max(180, Math.min(window.innerHeight * 0.52, 420));
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const s = Math.min(maxW / rotCanvas.width, maxH / rotCanvas.height);
        const dw = Math.max(1, Math.round(rotCanvas.width * s));
        const dh = Math.max(1, Math.round(rotCanvas.height * s));
        const pad = 12;
        const cw = dw + pad * 2, ch = dh + pad * 2;
        canvas.style.width = cw + 'px';
        canvas.style.height = ch + 'px';
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
        view = { cw, ch, scale: s, ox: pad, oy: pad, dw, dh };

        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cw, ch);
        ctx.drawImage(rotCanvas, pad, pad, dw, dh);

        const bx = pad + box.x * s, by = pad + box.y * s;
        const bw = box.w * s, bh = box.h * s;

        ctx.fillStyle = 'rgba(0,0,0,0.54)';
        ctx.fillRect(pad, pad, dw, by - pad);
        ctx.fillRect(pad, by + bh, dw, pad + dh - (by + bh));
        ctx.fillRect(pad, by, bx - pad, bh);
        ctx.fillRect(bx + bw, by, pad + dw - (bx + bw), bh);

        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx, by, bw, bh);

        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1;
        for (let i = 1; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(bx + (bw * i) / 3, by); ctx.lineTo(bx + (bw * i) / 3, by + bh);
          ctx.moveTo(bx, by + (bh * i) / 3); ctx.lineTo(bx + bw, by + (bh * i) / 3);
          ctx.stroke();
        }

        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#17233e';
        ctx.lineWidth = 1.5;
        for (const [hx, hy] of [[bx, by], [bx + bw, by], [bx, by + bh], [bx + bw, by + bh]]) {
          ctx.fillRect(hx - 5, hy - 5, 10, 10);
          ctx.strokeRect(hx - 5, hy - 5, 10, 10);
        }
      };

      const toRot = e => {
        const rect = canvas.getBoundingClientRect();
        return {
          x: (e.clientX - rect.left - view.ox) / view.scale,
          y: (e.clientY - rect.top - view.oy) / view.scale,
        };
      };

      const hitTest = (rx, ry) => {
        const tol = 18 / view.scale;
        const corners = [
          ['tl', box.x, box.y],
          ['tr', box.x + box.w, box.y],
          ['bl', box.x, box.y + box.h],
          ['br', box.x + box.w, box.y + box.h],
        ];
        for (const [name, cx, cy] of corners) {
          if (Math.abs(rx - cx) <= tol && Math.abs(ry - cy) <= tol) return name;
        }
        if (rx >= box.x && rx <= box.x + box.w && ry >= box.y && ry <= box.y + box.h) return 'move';
        return null;
      };

      let drag = null;
      canvas.addEventListener('pointerdown', e => {
        const p = toRot(e);
        const mode = hitTest(p.x, p.y);
        if (!mode) return;
        e.preventDefault();
        try { canvas.setPointerCapture(e.pointerId); } catch {}
        drag = { mode, startX: p.x, startY: p.y, orig: { ...box } };
      });
      canvas.addEventListener('pointermove', e => {
        const p = toRot(e);
        if (!drag) {
          const h = hitTest(p.x, p.y);
          canvas.style.cursor = h === 'move' ? 'grab' : h ? (h === 'tl' || h === 'br' ? 'nwse-resize' : 'nesw-resize') : 'default';
          return;
        }
        const rw = rotCanvas.width, rh = rotCanvas.height;
        const minSize = Math.min(40, rw, rh);
        if (drag.mode === 'move') {
          box.x = Math.max(0, Math.min(rw - drag.orig.w, drag.orig.x + (p.x - drag.startX)));
          box.y = Math.max(0, Math.min(rh - drag.orig.h, drag.orig.y + (p.y - drag.startY)));
          draw();
          return;
        }
        const o = drag.orig;
        const ax = (drag.mode === 'tl' || drag.mode === 'bl') ? (o.x + o.w) : o.x;
        const ay = (drag.mode === 'tl' || drag.mode === 'tr') ? (o.y + o.h) : o.y;
        const dirX = (drag.mode === 'tl' || drag.mode === 'bl') ? -1 : 1;
        const dirY = (drag.mode === 'tl' || drag.mode === 'tr') ? -1 : 1;
        const maxW = dirX < 0 ? ax : (rw - ax);
        const maxH = dirY < 0 ? ay : (rh - ay);
        let nw = Math.max(minSize, Math.min(maxW, (p.x - ax) * dirX));
        let nh = Math.max(minSize, Math.min(maxH, (p.y - ay) * dirY));
        if (aspect) {
          if (nw / aspect <= maxH) {
            nh = nw / aspect;
          } else {
            nh = maxH;
            nw = nh * aspect;
          }
          if (nw < minSize || nh < minSize) {
            nw = Math.min(maxW, maxH * aspect);
            nh = nw / aspect;
          }
        }
        box = {
          x: dirX < 0 ? ax - nw : ax,
          y: dirY < 0 ? ay - nh : ay,
          w: nw,
          h: nh,
        };
        draw();
      });
      const endDrag = () => { drag = null; };
      canvas.addEventListener('pointerup', endDrag);
      canvas.addEventListener('pointercancel', endDrag);

      const rotateBy = delta => {
        rot = (rot + delta + 360) % 360;
        rotCanvas = makeRotatedCanvas(img, rot);
        box = defaultBox(rotCanvas.width, rotCanvas.height, aspect);
        draw();
      };
      btnL.onclick = () => rotateBy(-90);
      btnR.onclick = () => rotateBy(90);
      btnReset.onclick = () => {
        rot = 0;
        rotCanvas = makeRotatedCanvas(img, 0);
        box = defaultBox(rotCanvas.width, rotCanvas.height, aspect);
        draw();
      };

      let settled = false;
      const onResize = () => draw();
      window.addEventListener('resize', onResize);
      const finish = result => {
        if (settled) return;
        settled = true;
        window.removeEventListener('resize', onResize);
        if (dlg.open) dlg.close();
        dlg.remove();
        resolve(result);
      };

      btnCancel.onclick = () => finish(null);
      closeX.onclick = () => finish(null);
      dlg.addEventListener('cancel', e => { e.preventDefault(); finish(null); });
      dlg.addEventListener('click', e => { if (e.target === dlg) finish(null); });

      btnApply.onclick = async () => {
        btnApply.disabled = true; btnCancel.disabled = true;
        try {
          const outFile = await encodeRegion(rotCanvas, box.x, box.y, box.w, box.h, opts, file);
          finish(outFile);
        } catch (err) {
          info.textContent = err.message || '이미지 처리 중 오류가 났어요.';
          btnApply.disabled = false; btnCancel.disabled = false;
        }
      };

      dlg.showModal();
      requestAnimationFrame(draw);
    });
  }

  return { open, shrink, formatBytes };
})();
