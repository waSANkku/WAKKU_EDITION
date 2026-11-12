'use strict';
// 후세터 스킨(방명록): 사진 확장 버튼(외부 링크 / 직접 첨부 / IMGUR), 비밀글, 접은 글, 공유 링크 복사.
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
    const file = root.querySelector('input[type=file]');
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

    let mode = 'link', linkUrl = '';
    const panel = el('div', null, 'fuse-src'); panel.hidden = true;
    const tabs = el('div', null, 'fuse-src-tabs'); tabs.setAttribute('role', 'tablist');
    const tabBtns = {};
    for (const [key, label] of SOURCES) {
      const b = el('button', label, 'fuse-src-tab'); b.type = 'button'; b.setAttribute('role', 'tab');
      b.addEventListener('click', () => setMode(key));
      tabBtns[key] = b; tabs.append(b);
    }
    // 외부 링크
    const linkBox = el('div', null, 'fuse-src-body');
    const link = el('input', null, 'in'); link.type = 'url'; link.placeholder = 'https://… 이미지 주소'; link.setAttribute('aria-label', '이미지 주소');
    link.autocomplete = 'off'; link.maxLength = 2048;
    const linkPrev = el('div', null, 'fuse-link-prev'); linkPrev.hidden = true;
    const linkMsg = el('p', null, 'fuse-hint'); linkMsg.setAttribute('role', 'status');
    linkBox.append(link, linkMsg, linkPrev);
    // 직접 첨부 / IMGUR: 파일 선택은 기본 도구의 파일 입력을 같이 써요(미리보기·삭제도 기본 도구가 그려요).
    const pickBox = el('div', null, 'fuse-src-body');
    const pick = el('button', '파일 선택', 'btn sm'); pick.type = 'button';
    pick.addEventListener('click', () => file.click());
    const pickHint = el('p', null, 'fuse-hint');
    pickBox.append(pick, pickHint);
    panel.append(tabs, linkBox, pickBox);
    root.insertBefore(panel, toolbar);

    function clearFile() {          // 기본 도구의 '사진 삭제' 버튼을 눌러 선택한 파일을 비워요.
      const remove = root.querySelector('.attachment-preview .compose-tool');
      if (remove) remove.click();
    }
    function clearLink() { link.value = ''; linkUrl = ''; linkPrev.replaceChildren(); linkPrev.hidden = true; linkMsg.textContent = ''; }
    function setMode(next) {
      if (next !== mode) { if (next === 'link') clearFile(); else clearLink(); }
      mode = next;
      for (const key in tabBtns) { tabBtns[key].classList.toggle('on', key === mode); tabBtns[key].setAttribute('aria-selected', String(key === mode)); }
      linkBox.hidden = mode !== 'link'; pickBox.hidden = mode === 'link';
      pickHint.textContent = mode === 'imgur' ? 'IMGUR에 올리고 그 주소로 표시돼요. JPG·PNG·GIF·WEBP, 2MB 이하.' : 'JPG·PNG·GIF·WEBP, 2MB 이하 한 장.';
    }
    let timer = 0;
    link.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const v = link.value.trim();
        linkUrl = ''; linkPrev.replaceChildren(); linkPrev.hidden = true; linkMsg.textContent = '';
        if (!v) return;
        if (!/^https:\/\/[^\s<>"']+$/i.test(v)) { linkMsg.textContent = '주소는 https://로 시작해야 해요.'; return; }
        const img = el('img'); img.alt = '외부 이미지 미리보기'; img.referrerPolicy = 'no-referrer';
        img.addEventListener('load', () => { linkUrl = v; linkPrev.hidden = false; linkMsg.textContent = ''; });
        img.addEventListener('error', () => { linkUrl = ''; linkPrev.hidden = true; linkMsg.textContent = '이미지를 불러올 수 없어요. 주소를 확인해 주세요.'; });
        linkPrev.append(img); img.src = v;
      }, 350);
    });
    photo.addEventListener('click', () => {
      panel.hidden = !panel.hidden; photo.setAttribute('aria-expanded', String(!panel.hidden));
      if (!panel.hidden) setMode(mode);
    });
    setMode('link');

    return {
      el: root,
      hasImage: () => base.hasImage() || linkUrl !== '',
      hasExtra: () => extra.value.trim() !== '',
      extraTooLong: () => Array.from(extra.value.trim()).length > EXTRA_MAX,
      payload(values) {
        const data = { ...values, extra: extra.value.trim() };
        if (secretBox.checked) data.secret_pw = secretPw.value;
        if (mode === 'link' && linkUrl) data.image_url = linkUrl;
        if (mode === 'imgur' && base.hasImage()) data.image_host = 'imgur';
        return base.payload(data);
      },
      reset() {
        base.reset(); clearLink(); extra.value = ''; setMode('link');
        secretPw.value = ''; secretPw.hidden = true;
        panel.hidden = true; photo.setAttribute('aria-expanded', 'false');
      },
      dispose: base.dispose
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
      host.querySelectorAll('.activity-image img').forEach(img => { img.referrerPolicy = 'no-referrer'; });
      if (hidden) host.querySelectorAll('.activity-image').forEach(a => { a.removeAttribute('href'); a.classList.add('fuse-blurred'); });
      if (gated() && cur.has_photo) {       // 잠긴 비밀글의 사진은 받지 않고 자리만 보여줘요. 누르면 비밀번호를 물어봐요.
        const photo = el('button', null, 'fuse-photo-lock'); photo.type = 'button';
        photo.append(NHActivity.icon('lock'), el('span', '사진 보기'));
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
