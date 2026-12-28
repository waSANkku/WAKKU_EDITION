'use strict';
// 댓글과 방명록이 공유하는 사진·사용자 정의 이모티콘·비밀글 도구.
window.NHActivity = (() => {
  const BASE = document.currentScript ? document.currentScript.src : location.href;   // assets/activity.js 기준으로 ../api 를 풀어요(어느 폴더의 페이지든 동작)
  const abs = u => new URL(u, BASE).href;
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const DEFAULT_EMO_SIZE = { width: 100, height: 100 };
  let emoSize = { ...DEFAULT_EMO_SIZE };
  function applyEmoSize(size) {
    const w = Math.max(16, Math.min(320, parseInt(size && size.width, 10) || DEFAULT_EMO_SIZE.width));
    const h = Math.max(16, Math.min(320, parseInt(size && size.height, 10) || DEFAULT_EMO_SIZE.height));
    emoSize = { width: w, height: h };
    document.documentElement.style.setProperty('--emo-w', w + 'px');
    document.documentElement.style.setProperty('--emo-h', h + 'px');
  }
  applyEmoSize(DEFAULT_EMO_SIZE);
  let catalog;
  function emoticons() {
    if (!catalog) catalog = fetch(abs('../api/index.php?r=emoticons'), { credentials: 'same-origin' })
      .then(async response => {
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error('이모티콘을 불러오지 못했어요. 다시 눌러 주세요.');
        applyEmoSize(result.meta && result.meta.size ? result.meta.size : DEFAULT_EMO_SIZE);
        return result.data;
      }).catch(error => { catalog = null; throw error; });
    return catalog;
  }
  // @{이름} (예전 :이름: 도 함께) 을 이모티콘 이미지로 바꿔요. 이름은 관리자 > 이모티콘에서 등록해요.
  const TOKEN = /(@\{[\p{L}\p{N}_-]{1,32}\}|:[A-Za-z0-9_]{1,32}:)/u;
  const codeOf = part => part[0] === '@' ? part.slice(2, -1) : part.slice(1, -1);
  function emoticonNodes(text, items) {
    const map = new Map(items.map(i => [i.code, i]));
    return text.split(TOKEN).map(part => {
      const emo = part && TOKEN.test(part) ? map.get(codeOf(part)) : null;
      if (!emo) return part ? el('span', part) : document.createTextNode('');
      const img = el('img'); img.src = abs(emo.url); img.alt = part; img.title = emo.label; img.className = 'custom-emoticon';
      img.style.cssText = `display:inline-block;width:${emoSize.width}px;height:${emoSize.height}px;max-width:100%;object-fit:contain;vertical-align:middle;border:0`;
      return img;
    });
  }
  // 이미 그려진 DOM(리치 글 본문)의 글자 노드 안 @{이름}을 이모티콘으로 바꿔요. 코드·링크 안은 건드리지 않아요.
  // 스포일러로 표시한 줄(ql-sp-1)을 이어진 것끼리 묶어 접어 둬요. 화면에서만 가리는 기능이라 비공개 수단은 아니에요.
  function foldSpoilers(root) {
    const marked = n => n.classList.contains('ql-sp-1') || (/^[OU]L$/.test(n.tagName) && [...n.children].some(li => li.classList.contains('ql-sp-1')));
    let box = null;
    for (const node of [...root.children]) {
      if (!marked(node)) { box = null; continue; }
      if (!box) {
        const fold = document.createElement('details'), label = document.createElement('summary');
        fold.className = 'nh-sp';
        label.textContent = '스포일러';
        box = document.createElement('div');
        fold.append(label, box);
        node.before(fold);
      }
      box.append(node);
    }
  }
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  function noteBody(node) {                              // 각주 내용(글자 서식 포함). 인터넷 주소는 링크로
    const body = make('span');
    body.append(...[...node.childNodes].map(n => n.cloneNode(true)));
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT), texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    texts.forEach(n => {
      const parts = n.nodeValue.replace(/\uFEFF/g, '').split(/(https?:\/\/[^\s<>"']+)/);
      n.replaceWith(...parts.map((part, k) => {
        if (k % 2 === 0) return part;
        const a = make('a', '', part); a.href = part; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow'; return a;
      }));
    });
    return body;
  }
  // 각주 내용 보기: 휴대폰은 번호를 누르면 팝업, PC는 번호에 마우스를 올리면 말풍선
  const noteOnTap = () => matchMedia('(hover: none)').matches;   // 창 폭이 아니라 마우스가 있는지로 구분해요
  function openNotePopup(no, node) {
    const events = new AbortController(), box = make('dialog', 'nh-note nh-note-popup'), close = make('button', 'nh-note-x', '✕');
    close.type = 'button'; close.setAttribute('aria-label', '닫기');
    close.onclick = () => box.close();
    box.setAttribute('aria-label', `각주 ${no}`);
    box.append(make('strong', '', no), noteBody(node), close);
    box.onclick = e => { if (e.target === box) box.close(); };
    box.onclose = () => { events.abort(); box.remove(); };
    addEventListener('hashchange', () => box.close(), { signal: events.signal });   // 다른 글로 넘어가면 닫아요
    document.body.append(box);
    box.showModal();
  }
  let closeBubble = () => {};
  function openNoteBubble(mark, no, node) {
    closeBubble();
    const events = new AbortController(), on = (target, type, fn) => target.addEventListener(type, fn, { signal: events.signal, passive: true });
    const box = make('div', 'nh-note nh-note-bubble');
    let timer = 0;
    const close = () => { clearTimeout(timer); events.abort(); box.remove(); };
    const later = () => { clearTimeout(timer); timer = setTimeout(close, 180); };   // 말풍선 안의 링크로 옮겨 갈 틈
    closeBubble = close;
    box.setAttribute('role', 'tooltip');
    box.append(make('strong', '', no), noteBody(node));
    document.body.append(box);
    const at = mark.getBoundingClientRect(), mid = at.left + at.width / 2, wide = document.documentElement.clientWidth, below = at.bottom + box.offsetHeight + 18 < innerHeight;
    const left = Math.max(8, Math.min(wide - box.offsetWidth - 8, mid - box.offsetWidth / 2));
    box.classList.toggle('is-above', !below);
    box.style.left = left + 'px';
    box.style.top = (below ? at.bottom + 9 : at.top - box.offsetHeight - 9) + 'px';
    box.style.setProperty('--tip', Math.max(12, Math.min(box.offsetWidth - 12, mid - left)) + 'px');
    on(mark, 'pointerleave', later); on(box, 'pointerleave', later);
    on(mark, 'pointerenter', () => clearTimeout(timer)); on(box, 'pointerenter', () => clearTimeout(timer));
    on(mark, 'blur', later); on(window, 'scroll', close); on(window, 'hashchange', close);
    on(document, 'keydown', e => { if (e.key === 'Escape') close(); });
  }
  // 각주(ql-fn)를 [1] 번호로 바꾸고 목록을 만들어 돌려줘요. 없으면 null. 스포일러를 접은 뒤에 불러야 해요.
  // 스포일러 안의 각주는 그 구간이 펼쳐져 있을 때만 말풍선 · 팝업과 목록에 나와요.
  function goNote(target, focus) {
    closeBubble();
    for (let f = target.closest('details'); f; f = f.parentElement.closest('details')) f.open = true;
    target.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    target.classList.remove('on'); void target.offsetWidth; target.classList.add('on');
    focus.focus({ preventScroll: true });
  }
  function footnotes(root) {
    const notes = [...root.querySelectorAll('.ql-fn')];
    if (!notes.length) return null;
    const section = make('section', 'nh-fns'), list = make('ol'), rows = [];
    section.setAttribute('aria-label', '각주');
    section.append(make('strong', '', '각주'), list);
    const sync = () => { rows.forEach(({ row, folds }) => { row.hidden = folds.some(f => !f.open); }); section.hidden = rows.every(({ row }) => row.hidden); };
    notes.forEach((node, i) => {
      const no = `[${i + 1}]`, folds = [];
      for (let f = node.closest('details'); f; f = f.parentElement?.closest('details')) if (f.matches('.nh-sp, .is-sp')) folds.push(f);
      const mark = make('button', 'nh-fn', no), row = make('li'), back = make('button', '', no);
      mark.type = back.type = 'button';
      mark.setAttribute('aria-label', `각주 ${i + 1} 보기`);
      back.title = '본문으로 돌아가기'; back.setAttribute('aria-label', `각주 ${i + 1}, 본문으로 돌아가기`);
      mark.onclick = e => {
        e.preventDefault(); e.stopPropagation();
        if (folds.some(f => !f.open)) { folds.forEach(f => { f.open = true; }); return; }   // 접힌 스포일러 제목에 달린 각주: 그 구간부터 펼쳐요
        if (noteOnTap()) openNotePopup(no, node); else goNote(row, back);
      };
      const hint = () => { if (!noteOnTap() && folds.every(f => f.open)) openNoteBubble(mark, no, node); };
      mark.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !document.querySelector('.nh-note-bubble')?.contains(e.relatedTarget)) hint(); });
      mark.addEventListener('focus', () => { if (mark.matches(':focus-visible')) hint(); });   // 키보드로 옮겨 다닐 때
      back.onclick = () => goNote(mark, mark);
      folds.forEach(f => f.addEventListener('toggle', sync));
      row.append(back, noteBody(node));
      rows.push({ row, folds });
      list.append(row);
      node.replaceWith(mark);
    });
    sync();
    return section;
  }
  async function emoticonize(root) {
    if (!root || !/@\{/.test(root.textContent)) return;
    let items; try { items = await emoticons(); } catch { return; }
    if (!items.length) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => /@\{[^}]+\}/.test(n.nodeValue) && !n.parentElement.closest('code,pre,a,textarea') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const n of nodes) { const frag = document.createDocumentFragment(); frag.append(...emoticonNodes(n.nodeValue, items).map(x => x.tagName === 'SPAN' ? document.createTextNode(x.textContent) : x)); n.replaceWith(frag); }
  }
  // HTML 글(샌드박스 iframe에 들어가는 원문 문자열): 태그 바깥의 글자에서만 @{이름}을 <img>로 바꿔요.
  async function emoticonHtml(html) {
    if (!/@\{/.test(html)) return html;
    let items; try { items = await emoticons(); } catch { return html; }
    if (!items.length) return html;
    const map = new Map(items.map(i => [i.code, i]));
    const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const parts = html.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]*>)/gi);
    return parts.map((p, i) => i % 2 ? p : p.replace(/@\{([\p{L}\p{N}_-]{1,32})\}/gu, (all, code) => {
      const emo = map.get(code); if (!emo) return all;
      return '<img class="custom-emoticon" src="' + esc(abs(emo.url)) + '" alt="' + esc(all) + '" title="' + esc(emo.label) + '" style="display:inline-block;width:' + emoSize.width + 'px;height:' + emoSize.height + 'px;max-width:100%;object-fit:contain;vertical-align:middle;border:0">';
    })).join('');
  }
  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    const paths = {
      image: 'M3 4h18v16H3z M3 16l5-5 5 5 3-3 5 5 M16 8h.01',
      emoji: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M8 9h.01 M16 9h.01 M8 14c2 3 6 3 8 0',
      lock: 'M6 10h12v11H6z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
      comment: 'M4 4h16v12H10l-6 4z'
    };
    path.setAttribute('d', paths[name]); svg.classList.add('activity-icon');
    svg.append(path); return svg;
  }
  function tools(form, textarea, limit = 300) {      // limit: 글자수 제한(방명록 글 300, 덧글 1000)
    const root = el('div', null, 'activity-tools');
    const toolbar = el('div', null, 'compose-toolbar');
    const file = el('input'); file.type = 'file'; file.accept = 'image/jpeg,image/png,image/gif,image/webp';
    file.hidden = true; file.setAttribute('aria-label', '첨부 이미지 선택');
    const photo = el('button', null, 'compose-tool'); photo.type = 'button'; photo.append(icon('image'), el('span', '사진'));
    photo.addEventListener('click', () => file.click());
    const emoji = el('button', null, 'compose-tool'); emoji.type = 'button'; emoji.append(icon('emoji'), el('span', '이모티콘'));
    emoji.setAttribute('aria-expanded', 'false');
    const privacy = el('label', null, 'compose-secret');
    const secret = el('input'); secret.type = 'checkbox'; secret.name = 'is_secret';
    const check = el('span', null, 'compose-check'); check.setAttribute('aria-hidden', 'true');
    privacy.append(secret, check, el('span', '비밀글'));
    const count = el('span', `0 / ${limit}`, 'compose-count');
    textarea.addEventListener('input', () => { count.textContent = `${[...textarea.value.trim()].length} / ${limit}`; });
    const notice = el('p', '', 'compose-notice'); notice.setAttribute('role', 'status');
    const preview = el('div', null, 'attachment-preview'); preview.hidden = true;
    const picker = el('div', null, 'emoticon-picker'); picker.hidden = true;
    picker.setAttribute('aria-label', '사용자 정의 이모티콘 선택');
    let image = null, rawImage = null, url = null, cropLoader = null;
    const loadCrop = () => {
      if (window.NHImageCrop) return Promise.resolve(window.NHImageCrop);
      if (!cropLoader) cropLoader = new Promise((ok, fail) => {
        const s = document.createElement('script');
        s.src = abs('../assets/image-crop.js?v=20261217-2');
        s.onload = () => ok(window.NHImageCrop);
        s.onerror = () => { cropLoader = null; fail(new Error('이미지 편집기를 불러오지 못했어요.')); };
        document.head.append(s);
      });
      return cropLoader;
    };
    const dispose = () => { if (url) URL.revokeObjectURL(url); url = null; };
    function resetImage() { dispose(); image = null; rawImage = null; file.value = ''; preview.replaceChildren(); preview.hidden = true; }
    function showPreview(imgFile) {
      dispose();
      image = imgFile; url = URL.createObjectURL(imgFile);
      const img = el('img'); img.src = url; img.alt = '첨부할 사진 미리보기';
      const sizeText = window.NHImageCrop ? ` (${NHImageCrop.formatBytes(imgFile.size)})` : '';
      const editBtn = el('button', '자르기 · 회전', 'compose-crop'); editBtn.type = 'button';
      editBtn.addEventListener('click', async () => {
        try {
          const crop = await loadCrop();
          const edited = await crop.open(rawImage || image, {
            title: '첨부 이미지 편집',
            aspect: null,
            allowAspectSwitch: true,
            maxDim: 1600,
            maxBytes: 1.5 * 1024 * 1024,
            format: 'auto',
          });
          if (edited) showPreview(edited);
        } catch (err) { notice.textContent = err.message || '이미지를 편집하지 못했어요.'; }
      });
      const remove = el('button', '사진 삭제', 'compose-tool'); remove.type = 'button'; remove.addEventListener('click', resetImage);
      preview.replaceChildren(img, el('span', imgFile.name + sizeText), editBtn, remove);
      preview.hidden = false; notice.textContent = '';
    }
    file.addEventListener('change', async () => {
      const selected = file.files[0]; resetImage();
      if (!selected) return;
      if (!['image/jpeg','image/png','image/gif','image/webp'].includes(selected.type) || selected.size > 25 * 1024 * 1024) {
        notice.textContent = 'JPG, PNG, GIF, WEBP 사진 한 장을 25MB 이하로 선택해 주세요.'; return;
      }
      rawImage = selected;
      let ready = selected;
      if (selected.type !== 'image/gif' && (selected.size > 1.5 * 1024 * 1024 || selected.type === 'image/png' || selected.type === 'image/webp')) {
        notice.textContent = '이미지를 최적화하는 중이에요…';
        try {
          const crop = await loadCrop();
          ready = await crop.shrink(selected, { maxDim: 1600, maxBytes: 1.5 * 1024 * 1024, format: 'auto' });
        } catch {}
      } else if (selected.type === 'image/gif' && selected.size > 2 * 1024 * 1024) {
        try {
          const crop = await loadCrop();
          ready = await crop.open(selected, {
            title: '2MB 초과 GIF — 자르기/축소해 정지 이미지로 첨부',
            aspect: null,
            allowAspectSwitch: true,
            maxDim: 1600,
            maxBytes: 1.5 * 1024 * 1024,
            format: 'auto',
          });
          if (!ready) { resetImage(); return; }
        } catch { ready = selected; }
      }
      if (ready.size > 2 * 1024 * 1024) {
        resetImage();
        notice.textContent = '이미지는 2MB 이하만 첨부할 수 있어요.'; return;
      }
      showPreview(ready);
    });
    emoji.addEventListener('click', async () => {
      picker.hidden = !picker.hidden; emoji.setAttribute('aria-expanded', String(!picker.hidden));
      if (picker.hidden) return;
      picker.textContent = '이모티콘을 불러오는 중이에요…';
      try {
        const items = await emoticons(); picker.replaceChildren();
        if (!items.length) { picker.append(el('p', '아직 등록된 이모티콘이 없어요. 관리자가 추가하면 여기에 표시돼요.')); return; }
        for (const item of items) {
          const choice = el('button', null, 'emoticon-choice'); choice.type = 'button';
          choice.setAttribute('aria-label', `${item.label} @{${item.code}} 삽입`);
          const img = el('img'); img.src = abs(item.url); img.alt = item.label; img.loading = 'lazy';
          choice.append(img, el('span', '@{' + item.code + '}'));
          choice.addEventListener('click', () => {
            const token = `@{${item.code}}`;
            const start = textarea.selectionStart, end = textarea.selectionEnd;
            const next = textarea.value.slice(0, start) + token + textarea.value.slice(end);
            if ([...next.trim()].length > limit) { notice.textContent = `메시지는 최대 ${limit}자까지 남길 수 있어요.`; return; }
            textarea.setRangeText(token, start, end, 'end'); textarea.dispatchEvent(new Event('input'));
            textarea.focus(); picker.hidden = true; emoji.setAttribute('aria-expanded', 'false');
          });
          picker.append(choice);
        }
      } catch (error) { picker.textContent = error.message; }
    });
    toolbar.append(photo, emoji, privacy, count);
    root.append(preview, picker, toolbar, notice, file);
    return {
      el: root, hasImage: () => image !== null,
      payload(values) {
        const data = { ...values, is_secret: secret.checked };
        if (!image) return data;
        const body = new FormData();
        for (const [key, value] of Object.entries(data)) body.append(key, typeof value === 'boolean' ? (value ? '1' : '0') : value);
        body.append('image', image, image.name); return body;
      },
      reset() { resetImage(); secret.checked = false; notice.textContent = ''; count.textContent = `0 / ${limit}`; picker.hidden = true; emoji.setAttribute('aria-expanded', 'false'); },
      dispose
    };
  }
  function render(host, item, messageClass) {
    host.replaceChildren();
    if (item.is_secret) {
      const lock = el('span', null, 'private-lock');
      lock.setAttribute('role', 'img'); lock.setAttribute('aria-label', item.locked ? '비밀글입니다.' : '관리자만 확인할 수 있는 비밀글');
      lock.append(icon('lock'));
      if (item.locked) lock.append(el('span', '비밀글입니다.'));
      host.append(lock);
    }
    if (item.locked) { host.classList.add('activity-locked'); return; }
    const body = el('p', item.msg, messageClass || 'comment-message'); host.append(body);
    emoticons().then(items => {
      if (!body.isConnected || !items.length) return;
      body.replaceChildren(...emoticonNodes(item.msg, items));
    }).catch(() => { /* 목록 통신 실패 시에도 원문 코드와 본문은 계속 보여줘요. */ });
    if (item.image_url) {
      const link = el('a', null, 'activity-image'); link.href = item.image_url; link.target = '_blank'; link.rel = 'noopener';
      const img = el('img'); img.src = item.image_url; img.alt = `${item.nick}님이 첨부한 사진`; img.loading = 'lazy';
      link.append(img); host.append(link);
    }
  }
  return { tools, render, icon, emoticons, emoticonize, emoticonHtml, foldSpoilers, footnotes };
})();
