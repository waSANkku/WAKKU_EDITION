'use strict';
// 후세터 스킨(방명록): 사진 확장 버튼(외부 링크 / 직접 첨부 / IMGUR, 최대 4장), 비밀글, 접은 글, 공유 링크 복사.
// 기본 도구(NHActivity)를 감싸서 이모티콘·비밀글·글자 수·사진 선택/미리보기는 그대로 재사용해요. 화면 문자열은 textContent로만 넣어요.
window.NHFuse = (() => {
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  // 후세터식 숨김표: [가려질 글] → ○○○○ (공백 포함 글자 수만큼, 줄바꿈은 유지). 대괄호는 사라져요.
  const MASK = /\[([^\[\]]+)\]/g;
  const hasMask = text => /\[[^\[\]]+\]/.test(text);
  const mask = text => text.replace(MASK, (all, inner) => Array.from(inner).map(c => (c === String.fromCharCode(10) ? c : '○')).join(''));
  // 스포일러 글을 가리는 동안은 글자 모양만 남기고(공백·줄바꿈 유지) 전부 ○로 바꿔 보여줘요. 원문은 화면에 올리지 않아요.
  const maskAll = text => text.replace(/[^\s]/gu, '○');
  const EXTRA_MAX = 5000;
  const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
  const IMAGES_MAX = 4, FILE_MAX = 2 * 1024 * 1024, FILE_BEST = 1.5 * 1024 * 1024, TOTAL_MAX = 7 * 1024 * 1024;   // 서버(api/fuse.php·activity.php)와 같은 기준
  const CROP_SRC = new URL('../../assets/image-crop.js?v=20261217-2', document.currentScript.src).href;
  let cropLoader = null;
  function loadCrop() {
    if (window.NHImageCrop) return Promise.resolve(window.NHImageCrop);
    if (!cropLoader) cropLoader = new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = CROP_SRC;
      s.onload = () => ok(window.NHImageCrop);
      s.onerror = () => { cropLoader = null; no(new Error('이미지 편집기를 불러오지 못했어요.')); };
      document.head.append(s);
    });
    return cropLoader;
  }
  const SOURCES = [['link', '외부 링크'], ['upload', '직접 첨부'], ['imgur', 'IMGUR']];

  function check(name, label) {
    const wrap = el('label', null, 'compose-secret');
    const box = el('input'); box.type = 'checkbox'; box.name = name;
    const mark = el('span', null, 'compose-check'); mark.setAttribute('aria-hidden', 'true');
    wrap.append(box, mark, el('span', label));
    return { wrap, box };
  }

  function tools(form, textarea) {
    const base = NHActivity.tools(form, textarea);
    const root = base.el;
    const toolbar = root.querySelector('.compose-toolbar');
    const secretWrap = toolbar.querySelector('.compose-secret');

    // 사진 버튼: 기본 동작(바로 파일 선택)을 떼고, 누르면 아래에 올리는 방법 패널이 펼쳐지게 해요.
    const oldPhoto = toolbar.querySelector('.compose-tool');
    const photo = oldPhoto.cloneNode(true);
    oldPhoto.replaceWith(photo);
    photo.setAttribute('aria-expanded', 'false');


    // 비밀글: 체크하면 열람 비밀번호 칸이 나와요. 이 비밀번호를 아는 사람만 [ ] 안 글과 접은 글을 볼 수 있어요.
    const secretBox = secretWrap.querySelector('input[name=is_secret]');
    const secretPw = el('input', null, 'in fuse-secret-pw'); secretPw.type = 'password'; secretPw.maxLength = 72;
    secretPw.placeholder = '비밀글 비밀번호'; secretPw.autocomplete = 'new-password'; secretPw.hidden = true;
    secretPw.setAttribute('aria-label', '비밀글 열람 비밀번호');
    secretBox.addEventListener('change', () => {
      secretPw.hidden = !secretBox.checked;
      if (secretBox.checked) secretPw.focus(); else secretPw.value = '';
    });
    secretWrap.after(secretPw);

    // [ ] 버튼: 선택한 글을 [ ]로 감싸요(선택이 없으면 빈 [ ]를 넣고 안에 커서를 둬요).
    textarea.placeholder = '내용을 입력하세요. [ ]로 감싼 글은 ○로 가려져요.';
    const bracket = el('button', '[ ] 숨김표', 'compose-tool'); bracket.type = 'button';
    bracket.setAttribute('aria-label', '선택한 글을 [ ]로 감싸 숨김표로 만들기');
    bracket.addEventListener('click', () => {
      const a = textarea.selectionStart, b = textarea.selectionEnd, sel = textarea.value.slice(a, b);
      textarea.setRangeText('[' + sel + ']', a, b, 'end');
      if (!sel) textarea.setSelectionRange(a + 1, a + 1);
      textarea.dispatchEvent(new Event('input')); textarea.focus();
    });
    photo.after(bracket);

    // 접은 글: 본문과 따로 쓰는 긴 글. 비워 두면 글 카드에 아무것도 표시되지 않아요.
    const extraWrap = el('label', null, 'fuse-extra-field');
    const extra = el('textarea', null, 'in'); extra.rows = 2; extra.maxLength = EXTRA_MAX; extra.name = 'extra';
    extra.placeholder = '접은 글 (선택) — 다 못 쓴 말은 여기에 쓰면 접어서 보여줘요.';
    extra.setAttribute('aria-label', '접은 글');
    extraWrap.append(extra);
    root.prepend(extraWrap);

    // 이미지: 최대 4장. 외부 링크·직접 첨부·IMGUR를 섞어 넣을 수 있고, 맨 앞 이미지가 썸네일(공유 카드)이에요.
    let mode = 'link', shots = [];        // shots: { url } 또는 { file, raw, host, src(미리보기 주소) }
    const panel = el('div', null, 'fuse-src'); panel.hidden = true;
    const tabs = el('div', null, 'fuse-src-tabs'); tabs.setAttribute('role', 'tablist');
    const tabBtns = {};
    for (const [key, label] of SOURCES) {
      const b = el('button', label, 'fuse-src-tab'); b.type = 'button'; b.setAttribute('role', 'tab');
      b.addEventListener('click', () => setMode(key));
      tabBtns[key] = b; tabs.append(b);
    }
    const msg = el('p', null, 'fuse-hint'); msg.setAttribute('role', 'status');
    // 외부 링크
    const linkBox = el('div', null, 'fuse-src-body');
    const link = el('input', null, 'in'); link.type = 'url'; link.placeholder = 'https://… 이미지 주소'; link.setAttribute('aria-label', '이미지 주소');
    link.autocomplete = 'off'; link.maxLength = 2048;
    const linkAdd = el('button', '추가', 'btn sm'); linkAdd.type = 'button';
    const linkRow = el('div', null, 'fuse-link-row'); linkRow.append(link, linkAdd);
    linkBox.append(linkRow);
    // 직접 첨부 / IMGUR
    const file = el('input'); file.type = 'file'; file.multiple = true; file.accept = IMAGE_TYPES.join(','); file.hidden = true;
    file.setAttribute('aria-label', '첨부 이미지 선택');
    const pickBox = el('div', null, 'fuse-src-body');
    const pick = el('button', '파일 선택', 'btn sm'); pick.type = 'button';
    pick.addEventListener('click', () => file.click());
    const pickHint = el('p', null, 'fuse-hint');
    pickBox.append(pick, pickHint, file);
    const strip = el('div', null, 'fuse-shots'); strip.hidden = true;
    panel.append(tabs, linkBox, pickBox, msg);
    root.insertBefore(panel, toolbar); root.insertBefore(strip, toolbar);

    const release = shot => { if (shot.src) URL.revokeObjectURL(shot.src); };
    const drop = shot => { release(shot); shots = shots.filter(x => x !== shot); paintShots(); };
    const totalBytes = list => list.reduce((sum, x) => sum + (x.file ? x.file.size : 0), 0);
    function paintShots() {
      strip.hidden = !shots.length;
      strip.replaceChildren(...shots.map((shot, i) => {
        const box = el('div', null, 'fuse-shot');
        const img = el('img'); img.alt = `첨부 이미지 ${i + 1}`; img.referrerPolicy = 'no-referrer';
        if (shot.url) img.addEventListener('error', () => { if (!shots.includes(shot)) return; drop(shot); msg.textContent = '이미지를 불러올 수 없어서 뺐어요. 주소를 확인해 주세요.'; panel.hidden = false; });
        img.src = shot.url || shot.src;
        const act = (label, title, fn) => { const b = el('button', label); b.type = 'button'; b.title = title; b.setAttribute('aria-label', `이미지 ${i + 1} ${title}`); b.addEventListener('click', fn); return b; };
        const acts = el('div', null, 'fuse-shot-acts');
        if (i > 0) acts.append(act('←', '앞으로 옮기기', () => { shots.splice(i - 1, 0, shots.splice(i, 1)[0]); paintShots(); }));
        if (shot.file) acts.append(act('편집', '자르기 · 회전', () => edit(shot)));
        acts.append(act('×', '빼기', () => drop(shot)));
        box.append(img, acts);
        if (i === 0) box.append(el('span', '대표', 'fuse-shot-first'));
        else if (shot.host) box.append(el('span', 'IMGUR', 'fuse-shot-first'));
        return box;
      }));
      pick.disabled = linkAdd.disabled = shots.length >= IMAGES_MAX;
    }
    function addLink() {
      const v = link.value.trim();
      if (!v) return;
      if (!/^https:\/\/[^\s<>"']+$/i.test(v)) { msg.textContent = '주소는 https://로 시작해야 해요.'; return; }
      if (shots.length >= IMAGES_MAX) { msg.textContent = `이미지는 ${IMAGES_MAX}장까지 넣을 수 있어요.`; return; }
      link.value = '';
      if (shots.some(x => x.url === v)) { msg.textContent = '이미 넣은 이미지예요.'; return; }
      msg.textContent = '';
      shots.push({ url: v }); paintShots();
    }
    linkAdd.addEventListener('click', addLink);
    link.addEventListener('change', addLink);      // 「추가」를 누르지 않고 바로 등록해도 빠지지 않게 해요
    link.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } });

    const CROP = { aspect: null, allowAspectSwitch: true, maxDim: 1600, maxBytes: FILE_BEST, format: 'auto' };
    async function edit(shot) {
      try {
        const edited = await (await loadCrop()).open(shot.raw, { title: '첨부 이미지 편집', ...CROP });
        if (!edited || !shots.includes(shot)) return;
        release(shot); shot.file = edited; shot.src = URL.createObjectURL(edited); paintShots();
      } catch (e) { msg.textContent = e.message || '이미지를 편집하지 못했어요.'; }
    }
    // 큰 사진은 기본 도구와 같은 기준으로 줄여요. 2MB가 넘는 GIF는 정지 이미지로 잘라 넣어요.
    async function prepare(raw) {
      if (!IMAGE_TYPES.includes(raw.type) || raw.size > 25 * 1024 * 1024) throw new Error('JPG, PNG, GIF, WEBP 사진을 25MB 이하로 선택해 주세요.');
      let ready = raw;
      if (raw.type === 'image/gif') {
        if (raw.size > FILE_MAX) ready = await (await loadCrop()).open(raw, { title: '2MB 초과 GIF — 자르기/축소해 정지 이미지로 첨부', ...CROP });
      } else if (raw.size > FILE_BEST || raw.type !== 'image/jpeg') {
        try { ready = await (await loadCrop()).shrink(raw, { maxDim: 1600, maxBytes: FILE_BEST, format: 'auto' }); } catch (e) { ready = raw; }
      }
      if (ready && ready.size > FILE_MAX) throw new Error('이미지는 한 장에 2MB 이하만 첨부할 수 있어요.');
      return ready;
    }
    file.addEventListener('change', async () => {
      const chosen = [...file.files], host = mode === 'imgur' ? 'imgur' : '', notes = [];
      file.value = '';
      if (!chosen.length) return;
      pick.disabled = true; busy++; msg.textContent = '이미지를 준비하는 중이에요…';
      try {
        for (const raw of chosen) {
          if (shots.length >= IMAGES_MAX) { notes.push(`이미지는 ${IMAGES_MAX}장까지 넣을 수 있어요.`); break; }
          try {
            const ready = await prepare(raw);
            if (!ready) continue;
            if (totalBytes(shots) + ready.size > TOTAL_MAX) { notes.push('이미지를 모두 합쳐 7MB까지 넣을 수 있어요.'); break; }
            shots.push({ file: ready, raw, host, src: URL.createObjectURL(ready) });
          } catch (e) { notes.push(`${raw.name}: ${e.message}`); }
        }
      } finally { busy--; }
      msg.textContent = [...new Set(notes)].join(' ');
      paintShots();
    });
    let busy = 0;
    const clearShots = () => { shots.forEach(release); shots = []; paintShots(); };
    function setMode(next) {
      mode = next;
      for (const key in tabBtns) { tabBtns[key].classList.toggle('on', key === mode); tabBtns[key].setAttribute('aria-selected', String(key === mode)); }
      linkBox.hidden = mode !== 'link'; pickBox.hidden = mode === 'link';
      pickHint.textContent = (mode === 'imgur' ? 'IMGUR에 올리고 그 주소로 표시돼요. ' : '') + `JPG·PNG·GIF·WEBP, 한 장에 2MB 이하, 최대 ${IMAGES_MAX}장.`;
    }
    photo.addEventListener('click', () => {
      panel.hidden = !panel.hidden; photo.setAttribute('aria-expanded', String(!panel.hidden));
    });
    setMode('link');

    return {
      el: root,
      hasImage: () => shots.length > 0,
      hasExtra: () => extra.value.trim() !== '',
      extraTooLong: () => Array.from(extra.value.trim()).length > EXTRA_MAX,
      payload(values) {
        if (busy) throw new Error('이미지를 준비하는 중이에요. 잠시 뒤 다시 눌러 주세요.');
        const data = { ...values, extra: extra.value.trim() };
        if (secretBox.checked) data.secret_pw = secretPw.value;
        const all = base.payload(data);
        if (!shots.length) return all;
        const images = shots.map((x, i) => (x.url ? { url: x.url } : { file: i, host: x.host }));
        if (shots.every(x => x.url)) return { ...all, images };
        const body = new FormData();
        for (const [key, value] of Object.entries(all)) body.append(key, typeof value === 'boolean' ? (value ? '1' : '0') : value);
        body.append('images', JSON.stringify(images));
        shots.forEach((x, i) => { if (x.file) body.append('image_' + i, x.file, x.file.name || 'image'); });
        return body;
      },
      reset() {
        base.reset(); clearShots(); link.value = ''; msg.textContent = ''; extra.value = ''; setMode('link');
        secretPw.value = ''; secretPw.hidden = true;
        panel.hidden = true; photo.setAttribute('aria-expanded', 'false');
      },
      dispose() { shots.forEach(release); base.dispose(); }
    };
  }

  // 목록 카드. 스포일러 글은 가리는 동안 글을 ○로, 사진을 서버가 만든 블러본으로 바꿔 그려요(원본은 '눌러서 보기' 때 처음 불러와요).
  // [ ] 숨김표는 ○로 보이고 버튼으로 풀 수 있어요. 접은 글은 있을 때만 접힌 상태로 붙어요.
  // 비밀번호 비밀글(pw_locked)은 서버가 [ ] 안 글·접은 글·사진을 빼고 보내요. 숨김 글 보기·접은 글 보기·사진 보기를 누르면 비밀번호를 물어보고,
  // 맞으면 ctx.unlock이 돌려준 원문으로 다시 그려요.
  function render(host, item, cls, book, anchor, ctx) {
    let cur = item;
    const spoiler = !!item.is_spoiler && !item.locked;
    const gated = () => !!cur.pw_locked;
    const masked = () => !cur.locked && (gated() ? !!cur.has_mask : hasMask(cur.msg));
    const hasExtra = () => !cur.locked && (gated() ? !!cur.has_extra : !!cur.extra);
    let open = !!(ctx && ctx.admin), extraOpen = !!(ctx && ctx.admin), asking = null;      // asking: 비밀번호를 묻는 중인 동작('mask' | 'extra')
    // 숨김 글 보기 버튼은 접은 글과 헷갈리지 않게 닉네임 옆(anchor)에 한 번만 만들어 둬요.
    const toggle = el('button', '○ 숨김 글 보기', 'fuse-mask-toggle'); toggle.type = 'button'; toggle.hidden = true;
    toggle.addEventListener('click', () => { if (gated()) ask('mask'); else { open = !open; paint(); } });
    if (masked()) (anchor || host).append(toggle);

    // 비밀번호 입력 줄. paint가 카드 내용을 다시 그려도 입력값이 남도록 한 번만 만들어 둬요.
    const pwForm = el('form', null, 'fuse-unlock');
    const pwIn = el('input', null, 'in'); pwIn.type = 'password'; pwIn.maxLength = 72; pwIn.autocomplete = 'off';
    pwIn.placeholder = '비밀번호'; pwIn.setAttribute('aria-label', `${item.nick}님 비밀글의 비밀번호`);
    const pwOk = el('button', '확인', 'btn sm'); pwOk.type = 'submit';
    const pwNo = el('button', '취소', 'btn sm'); pwNo.type = 'button';
    const pwMsg = el('p', null, 'fuse-hint'); pwMsg.setAttribute('role', 'status');
    pwForm.append(el('span', '비밀번호를 입력하면 볼 수 있어요.', 'fuse-unlock-label'), pwIn, pwOk, pwNo, pwMsg);
    pwNo.addEventListener('click', () => { asking = null; pwIn.value = ''; pwMsg.textContent = ''; paint(); });
    pwForm.addEventListener('submit', async event => {
      event.preventDefault();
      if (!pwIn.value) { pwMsg.textContent = '비밀번호를 입력해 주세요.'; pwIn.focus(); return; }
      if (!ctx || !ctx.unlock) { pwMsg.textContent = '이 화면에서는 열 수 없어요.'; return; }
      pwOk.disabled = true; pwMsg.textContent = '';
      try {
        const result = await ctx.unlock(cur.id, pwIn.value);
        cur = result.data;
        open = true; extraOpen = !!cur.extra;     // 비밀번호를 풀면 숨김 글과 접은 글을 함께 보여줘요.
        asking = null; pwIn.value = '';
        paint();
        if (ctx.onUnlocked) ctx.onUnlocked(cur);
      } catch (error) { pwMsg.textContent = error.message; pwIn.select(); }
      finally { pwOk.disabled = false; }
    });
    function ask(what) { asking = what; pwMsg.textContent = ''; paint(); pwIn.focus(); }

    const blurUrl = `../api/index.php?r=fuse_og_image&book=${encodeURIComponent(book || 'guestbook')}&id=${item.id}`;
    const paint = () => {
      const hidden = spoiler && !host.classList.contains('revealed');
      let view = cur;
      if (hidden) view = { ...cur, msg: maskAll(cur.msg), image_url: cur.image_url ? blurUrl : null };
      else if (masked() && !open && !gated()) view = { ...cur, msg: mask(cur.msg) };
      NHActivity.render(host, view, cls);
      if (!hidden && view.images && view.images.length > 1) {      // 여러 장이면 바둑판으로. 누르면 원본이 새 탭에 열려요
        const grid = el('div', null, 'fuse-images n' + view.images.length);
        host.querySelector('.activity-image').replaceWith(grid);
        view.images.forEach((src, i) => {
          const a = el('a', null, 'activity-image'); a.href = src; a.target = '_blank'; a.rel = 'noopener';
          const img = el('img'); img.referrerPolicy = 'no-referrer'; img.loading = 'lazy'; img.alt = `${cur.nick}님이 첨부한 사진 ${i + 1}`; img.src = src;
          a.append(img); grid.append(a);
        });
      }
      host.querySelectorAll('.activity-image img').forEach(img => { img.referrerPolicy = 'no-referrer'; });
      if (hidden) host.querySelectorAll('.activity-image').forEach(a => { a.removeAttribute('href'); a.classList.add('fuse-blurred'); });
      if (gated() && cur.has_photo) {       // 잠긴 비밀글의 사진은 받지 않고 자리만 보여줘요. 누르면 비밀번호를 물어봐요.
        const photo = el('button', null, 'fuse-photo-lock'); photo.type = 'button';
        photo.append(NHActivity.icon('lock'), el('span', cur.photo_count > 1 ? `사진 ${cur.photo_count}장 보기` : '사진 보기'));
        photo.setAttribute('aria-label', '비밀번호를 입력해 사진 보기');
        photo.addEventListener('click', () => ask('photo'));
        host.append(photo);
      }
      if (hasExtra()) {
        const d = el('details', null, 'fuse-extra');
        const sum = el('summary', '접은 글 보기'); d.append(sum);
        if (gated()) {          // 잠긴 동안은 펼치지 않고 비밀번호를 물어봐요(접은 글 내용은 아직 받지 않았어요)
          sum.addEventListener('click', event => { event.preventDefault(); if (!hidden) ask('extra'); });
        } else {
          const fill = () => { if (!d.querySelector('.fuse-extra-body')) d.append(el('p', cur.extra, 'fuse-extra-body')); };
          d.open = extraOpen && !hidden;
          if (d.open) fill();
          d.addEventListener('toggle', () => { extraOpen = d.open; if (d.open) fill(); });
        }
        host.append(d);     // 가리는 동안은 닫힌 채 흐리게만 보이고, 열린 글자는 풀기 전에 만들지 않아요
      }
      if (asking && gated() && !hidden) host.append(pwForm);
      if (spoiler) {
        const btn = el('button', hidden ? '스포일러 · 눌러서 보기' : '다시 가리기', 'fuse-reveal'); btn.type = 'button';
        btn.setAttribute('aria-pressed', String(!hidden));
        btn.addEventListener('click', () => { host.classList.toggle('revealed'); paint(); });
        host.append(btn);
      }
      toggle.hidden = !masked() || hidden;       // 스포일러로 가리는 동안은 의미가 없어서 숨겨요
      toggle.textContent = open && !gated() ? '○ 다시 가리기' : '○ 숨김 글 보기';
      toggle.setAttribute('aria-pressed', String(open && !gated()));
    };
    if (spoiler) {
      host.classList.add('fuse-spoiler');
      if (ctx && ctx.admin) host.classList.add('revealed');
    }
    paint();
  }

  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise((ok, no) => {
      const t = el('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.append(t); t.select();
      try { document.execCommand('copy') ? ok() : no(new Error('copy')); } catch (e) { no(e); } finally { t.remove(); }
    });
  }

  // 닉네임 옆 SPOILER 표식(h2 안에 붙여요).
  function nameExtras(item) { return item.is_spoiler ? [el('span', 'SPOILER', 'fuse-badge')] : []; }

  // 링크 복사: "○로 가린 본문 + 링크"를 복사해요. 스포일러 글은 본문 전체를 ○로, 비밀글은 링크만 복사해요.
  function shareText(item) {
    if (item.locked || !item.msg) return '';
    return item.is_spoiler ? maskAll(item.msg) : mask(item.msg);
  }

  // 카드 머리말의 공유 버튼. 링크는 링크 카드(OG)가 붙는 서버 페이지 주소예요.
  function headerExtras(item, book, say) {
    const share = el('button', '링크 복사', 'btn sm'); share.type = 'button';
    share.setAttribute('aria-label', `${item.nick}님의 글 본문과 링크 복사`);
    share.addEventListener('click', async () => {
      const url = new URL(`../api/index.php?r=fuse_share&book=${encodeURIComponent(book)}&id=${item.id}`, location.href).href;
      const body = shareText(item).trim();
      const text = body ? `${body} ${url}` : url;
      try { await copy(text); say('본문과 링크를 복사했어요. 트위터 등에 붙여 넣어 보세요.'); }
      catch (e) { say('복사하지 못했어요: ' + text); }
    });
    return [share];
  }

  return { tools, render, headerExtras, nameExtras };
})();
