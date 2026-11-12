'use strict';
// Shared file picker component (drag & drop zone + progress + result card).
//   const fp = NHFilePicker.create({ accept:'application/pdf', hint:'PDF · 최대 20MB', maxSize, upload:(file,onProgress)=>Promise<data>,
//                                    onDone(data,file), onClear(), existing:'기존 파일 유지' });   fp.el / fp.value / fp.reset()
//   NHFilePicker.choose('image/*', multiple)  ->  Promise<File[]>   (plain "pick files" button helper for toolbars, albums, ...)
(function () {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const fmt = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
  const ICON_UP = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V5"/><path d="M7.5 9.5 12 5l4.5 4.5"/><path d="M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15"/></svg>';
  const ICON_FILE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z"/><path d="M14 3v4h4"/></svg>';

  function matches(file, accept) {
    if (!accept) return true;
    return accept.split(',').map(s => s.trim()).some(a =>
      a.endsWith('/*') ? file.type.startsWith(a.slice(0, -1)) : a.startsWith('.') ? file.name.toLowerCase().endsWith(a) : file.type === a);
  }

  function choose(accept, multiple) {
    return new Promise(resolve => {
      const input = el('input'); input.type = 'file'; if (accept) input.accept = accept; input.multiple = !!multiple;
      input.onchange = () => resolve([...input.files]);
      input.addEventListener('cancel', () => resolve([]));
      input.click();
    });
  }

  function create(opts) {
    const o = Object.assign({ accept: '', hint: '', maxSize: 0, upload: null, onDone: null, onClear: null, existing: '' }, opts);
    const root = el('div', 'fp');
    const zone = el('button', 'fp-zone'); zone.type = 'button';
    const ic = el('span', 'fp-ic'); ic.innerHTML = ICON_UP;                           // static, trusted markup
    zone.append(ic, el('span', 'fp-t', '파일을 끌어다 놓거나 클릭해서 선택'), el('span', 'fp-h', o.hint));
    const card = el('div', 'fp-card');
    const cic = el('span', 'fp-ic sm'); cic.innerHTML = ICON_FILE;
    const name = el('div', 'fp-name'), meta = el('div', 'fp-meta'), fill = el('i'), bar = el('div', 'fp-bar'); bar.append(fill);
    const info = el('div', 'fp-info'); info.append(name, meta, bar);
    const swap = el('button', 'fp-btn', '교체'), clear = el('button', 'fp-btn danger', '삭제');
    swap.type = clear.type = 'button';
    const act = el('div', 'fp-act'); act.append(swap, clear);
    card.append(cic, info, act);
    const err = el('div', 'fp-err'); err.hidden = true;
    root.append(zone, card, err);

    let value = null, busy = false;
    const state = s => { root.dataset.state = s; zone.hidden = s !== 'idle'; card.hidden = s === 'idle'; };
    const fail = m => { err.textContent = m; err.hidden = !m; };

    async function handle(file) {
      if (!file || busy) return;
      fail('');
      if (!matches(file, o.accept)) return fail('이 형식은 올릴 수 없어요.');
      if (o.maxSize && file.size > o.maxSize) return fail(`파일이 너무 커요. (최대 ${fmt(o.maxSize)})`);
      busy = true; state('uploading');
      name.textContent = file.name; meta.textContent = fmt(file.size) + ' · 올리는 중…'; fill.style.width = '2%';
      try {
        value = await o.upload(file, p => { fill.style.width = Math.max(2, p) + '%'; });
        fill.style.width = '100%'; meta.textContent = fmt(file.size) + ' · 업로드 완료'; state('done');
        if (o.onDone) o.onDone(value, file);
      } catch (e) {
        value = null; state('idle'); fail(e.message || '업로드에 실패했어요.');
      } finally { busy = false; }
    }
    const pick = async () => { const [f] = await choose(o.accept, false); handle(f); };
    zone.onclick = pick; swap.onclick = pick;
    clear.onclick = () => { value = null; fail(''); state('idle'); if (o.onClear) o.onClear(); };
    for (const t of ['dragenter', 'dragover']) zone.addEventListener(t, e => { e.preventDefault(); zone.classList.add('over'); });
    for (const t of ['dragleave', 'drop']) zone.addEventListener(t, e => { e.preventDefault(); zone.classList.remove('over'); });
    zone.addEventListener('drop', e => handle(e.dataTransfer.files[0]));

    if (o.existing) { name.textContent = o.existing; meta.textContent = '이미 올려둔 파일이에요. 교체하려면 버튼을 누르세요.'; fill.style.width = '100%'; state('done'); }
    else state('idle');

    return { el: root, get value() { return value; }, reset() { value = null; fail(''); state('idle'); } };
  }

  window.NHFilePicker = { create, choose };
})();
