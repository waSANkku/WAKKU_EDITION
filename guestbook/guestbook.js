'use strict';
// 방명록의 모든 화면 문자열은 textContent로 출력해요.
const BOOK = new URLSearchParams(location.search).get('book') || 'guestbook';
const state = { admin: false, member: null, membership: { mode: 'off' }, board: null, csrf: '', page: 1, skin: 'default' };
const byId = id => document.getElementById(id);
const form = byId('guest-form');
let media, tk = NHActivity;               // tk: 이 방명록이 쓰는 도구 모음(후세터 스킨이면 NHFuse)
const loadCss = href => new Promise(done => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; l.onload = l.onerror = done; document.head.append(l); });
const loadScript = src => new Promise((done, fail) => { const s = document.createElement('script'); s.src = src; s.onload = done; s.onerror = () => fail(new Error('스킨을 불러오지 못했어요.')); document.head.append(s); });
async function setupSkin() {
  try {
    const siteData = (await api('site')).data;
    const boards = siteData.boards.concat(siteData.hidden_boards || []);
    const board = boards.find(b => b.type === 'guestbook' && b.slug === BOOK) || {};
    state.board = board;
    state.skin = board.skin || 'default';
  } catch (error) { /* 스킨을 알 수 없으면 기본 방명록으로 열어요. */ }
  if (state.skin === 'fuse') {
    await Promise.all([loadCss('../skins/fuse/fuse.css?v=20261216-1'), loadScript('../skins/fuse/fuse.js?v=20261108-2')]);
    tk = NHFuse;
    byId('view').closest('section').before(form);      // 후세터: 입력란을 맨 위에
    form.classList.add('fuse-top');
  }
  media = tk.tools(form, byId('msg'));
  const identity = form.querySelector('.compose-identity');
  const loggedMember = !!state.member && !state.admin;
  identity.hidden = state.admin || loggedMember;
  byId('nick').required = !state.admin && !loggedMember;
  byId('notice-field').hidden = !state.admin || state.skin === 'fuse';   // 후세터는 공지 등록 없음
  byId('delete-password-field').hidden = state.admin || loggedMember;      // 비회원 사용자는 글 비밀번호를 정해요(회원은 계정 본인 확인)
  byId('delete-password').required = !state.admin && !loggedMember;
  if (state.skin !== 'fuse') byId('delete-password-field').firstChild.textContent = '비밀번호 ';      // 덧글 폼과 같은 이름
  media.el.querySelector('.compose-toolbar').append(byId('send'));
  form.insertBefore(media.el, byId('form-status'));
  const policy = state.board?.write_policy || 'public';
  if (!state.admin && (policy === 'admin' || (policy === 'member' && !state.member))) {
    form.hidden = true;
    if (policy === 'member') {
      const gate = el('div', null, 'paper member-gate-box');
      gate.append(el('p', '회원 로그인 후 방명록을 남길 수 있어요.'), button('회원 로그인 / 가입', () => window.WakkuMemberOpen?.('login')));
      form.after(gate);
    }
  }
}
// 잠긴 비밀글에 열람 비밀번호를 넣어 여는 입력란. 맞으면 이 세션에서 글·사진·댓글이 열려요.
function unlockBox(item) {
  const box = el('form', null, 'guest-unlock');
  const input = el('input', null, 'in'); input.type = 'password'; input.maxLength = 72; input.autocomplete = 'off';
  input.placeholder = '비밀글 비밀번호'; input.setAttribute('aria-label', `${item.nick}님 비밀글의 비밀번호`);
  const submit = el('button', '열기', 'btn sm'); submit.type = 'submit';
  const note = el('span', null, 'meta'); note.setAttribute('role', 'status');
  box.append(input, submit, note);
  box.addEventListener('submit', async event => {
    event.preventDefault();
    if (!input.value) { note.textContent = '비밀번호를 입력해 주세요.'; return; }
    submit.disabled = true; note.textContent = '';
    try { await api('fuse_unlock', { id: item.id, password: input.value }); await load(); }
    catch (error) { note.textContent = error.message; submit.disabled = false; }
  });
  return box;
}
let threadCleanups = [];
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
async function api(route, data, page) {
  let response;
  const multipart = data instanceof FormData;
  try {
    response = await fetch(`../api/index.php?r=${route}&book=${encodeURIComponent(BOOK)}${page ? '&page=' + page : ''}`, {
      method: data ? 'POST' : 'GET', credentials: 'same-origin',
      headers: data ? { ...(multipart ? {} : { 'Content-Type': 'application/json' }), 'X-CSRF-Token': state.csrf } : {},
      body: data ? (multipart ? data : JSON.stringify(data)) : undefined
    });
  } catch (error) { throw new Error('서버에 연결할 수 없어요. 잠시 뒤 다시 시도해 주세요.'); }
  let result;
  try { result = await response.json(); }
  catch (error) { throw new Error('서버 응답을 읽을 수 없어요. 새로고침해 주세요.'); }
  if (!response.ok || !result.success) {
    const err = new Error(result.error || '요청을 처리하지 못했어요.');
    err.status = response.status;
    throw err;
  }
  return result;
}
function button(text, action) {
  const node = el('button', text, 'btn sm');
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}
async function removeEntry(id, node, own) {      // own: 비밀번호로 연 비밀글 작성자 본인(비밀번호를 다시 묻지 않아요)
  const password = state.admin || own ? '' : prompt('글 삭제 비밀번호를 입력해 주세요.');
  if (!state.admin && !own && !password) return;
  if (!confirm('이 메시지를 삭제할까요?')) return;
  node.disabled = true;
  try { await api('guestbook_delete', { id, password }); await load(); }
  catch (error) { byId('list-status').textContent = error.message; }
  finally { node.disabled = false; }
}
// 편집: 팝업 없이 글 자리에서 바로 고쳐요. 글쓰기 폼(blog-composer)과 같은 모양을 재사용해요. own: 작성자 본인 수정(내용·비밀글 여부만).
function editEntry(item, content, trigger, own) {
  const box = el('form', null, 'guest-edit blog-composer');
  const close = () => { box.remove(); content.hidden = false; trigger.disabled = false; };
  let pw = null;
  if (own && !item.mine) {      // 글 비밀번호로 본인 확인(비밀번호로 연 비밀글 작성자는 묻지 않아요)
    const identity = el('div', null, 'compose-identity'); const label = el('label', '비밀번호 ');
    pw = el('input', null, 'in'); pw.type = 'password'; pw.maxLength = 72; pw.required = true; pw.autocomplete = 'off'; pw.setAttribute('aria-label', '글 비밀번호');
    label.append(pw); identity.append(label); box.append(identity);
  }
  const maskedEdit = !!(item.locked || item.pw_locked);
  const msgWrap = el('label', null, 'compose-message');
  const area = el('textarea', null, 'in'); area.rows = 2; area.maxLength = 300; area.setAttribute('aria-label', '내용 수정');
  if (maskedEdit) area.placeholder = '새 내용을 입력하세요.';      // 가려진 글은 원문을 모르니 비워 두고 새로 쓰게 해요
  else area.value = item.msg;
  msgWrap.append(area);
  let extraArea = null, extraWrap = null;
  if (state.skin === 'fuse') {
    extraWrap = el('label', null, 'fuse-extra-field');
    extraArea = el('textarea', null, 'in'); extraArea.name = 'extra'; extraArea.rows = 4; extraArea.maxLength = 5000;
    extraArea.setAttribute('aria-label', '접은 글');
    if (maskedEdit) {
      extraArea.placeholder = '접은 글 (새로 입력 시 덮어쓰기 · 비워 두면 기존 내용 유지)';
    } else {
      extraArea.value = item.extra || '';
      extraArea.placeholder = '접은 글 (선택) — 비워 두면 접은 글이 삭제돼요.';
    }
    extraWrap.append(extraArea);
  }
  const toolbar = el('div', null, 'compose-toolbar');
  const secretLabel = el('label', null, 'compose-secret');      // 글쓰기 툴바와 같은 커스텀 체크박스
  const secretBox = el('input'); secretBox.type = 'checkbox'; secretBox.checked = !!item.is_secret;
  const secretCheck = el('span', null, 'compose-check'); secretCheck.setAttribute('aria-hidden', 'true');
  secretLabel.append(secretBox, secretCheck, el('span', '비밀글'));
  const cancel = el('button', '취소', 'btn cancel'); cancel.type = 'button'; cancel.addEventListener('click', close);
  const save = el('button', '저장', 'btn solid'); save.type = 'submit';
  toolbar.append(secretLabel, cancel, save);
  const note = el('p'); note.setAttribute('role', 'status');
  box.append(...[msgWrap, extraWrap, toolbar, note].filter(Boolean));
  box.addEventListener('submit', async event => {
    event.preventDefault();
    const msg = area.value.trim();
    const extraVal = extraArea ? extraArea.value.trim() : '';
    const hasMedia = !!item.image_url || !!item.has_photo || (extraArea && maskedEdit && !!item.has_extra);
    if (!msg && !extraVal && !hasMedia) { note.textContent = '내용을 입력해 주세요.'; return; }
    if (Array.from(msg).length > 300) { note.textContent = '본문은 300자까지 쓸 수 있어요.'; return; }
    if (extraArea && Array.from(extraVal).length > 5000) { note.textContent = '접은 글은 5000자까지 쓸 수 있어요.'; return; }
    save.disabled = true;
    try {
      const payload = {
        id: item.id, nick: item.nick, msg, is_secret: secretBox.checked,
        ...(extraArea && (!maskedEdit || extraVal !== '') ? { extra: extraVal } : {}),
        ...(pw ? { password: pw.value } : {})
      };
      await api(own ? 'guestbook_edit_own' : 'guestbook_edit', payload);
      await load();
    } catch (error) { note.textContent = error.message; save.disabled = false; }
  });
  content.hidden = true; trigger.disabled = true; content.after(box); area.focus();
}
let request = 0;
async function load() {
  const current = ++request;
  byId('list-status').textContent = '메시지를 불러오는 중이에요…';
  try {
    const result = await api('guestbook', null, state.page);
    if (current !== request) return;
    const pages = Math.max(1, Math.ceil(result.meta.total / result.meta.limit));
    if (state.page > pages) { location.hash = '#/p/' + pages; return; }
    threadCleanups.forEach(dispose => dispose()); threadCleanups = [];
    byId('view').replaceChildren();
    const notices = result.data.filter(i => i.is_notice), normal = result.data.filter(i => !i.is_notice);
    const classicStyle = (state.board?.author_style || 'blog') === 'classic';
    // 공지는 항상 맨 위, 나머지는 후세터는 최신 글이 위
    for (const item of [...notices, ...(state.skin === 'fuse' ? normal : normal.reverse())]) {
      const card = el('article', null, item.is_notice ? 'guest-card notice' : 'guest-card');
      card.id = 'entry-' + item.id;
      const content = el('div', null, 'guest-content');
      const actionNodes = [];
      if (state.admin) { const edit = button('편집', () => editEntry(item, content, edit)); actionNodes.push(edit); }
      else if (item.mine || +item.can_delete > 0) { const edit = button('편집', () => editEntry(item, content, edit, true)); actionNodes.push(edit); }      // 비밀번호로 연 작성자 본인
      if (state.admin || item.mine || +item.can_delete > 0) {
        const del = button('삭제', () => removeEntry(item.id, del, !state.admin && item.mine));
        del.setAttribute('aria-label', item.nick + '님의 메시지 삭제');
        actionNodes.push(del);
      }
      if (state.admin && item.can_ban_ip) {
        const ban = button('IP 차단', async () => {
          if (!confirm(`"${item.nick}" 작성자의 IP를 차단할까요?\n(쓰기·가입·로그인 영구 차단 · 관리자 > 보안 설정에서 해제·변경 가능)`)) return;
          ban.disabled = true;
          try {
            const res = await api('ip_ban_save', { source_type: 'guestbook', source_id: item.id, scope: 'write', duration: 'perm', reason: `방명록 #${item.id} (${item.nick})` });
            byId('list-status').textContent = `IP 차단을 등록했어요 (${res.data.target_type === 'hash' ? '작성자 해시' : res.data.target}).`;
          } catch (error) { byId('list-status').textContent = error.message; }
          finally { ban.disabled = false; }
        });
        actionNodes.push(ban);
      }
      if (tk.headerExtras) actionNodes.push(...tk.headerExtras(item, BOOK, text => { byId('list-status').textContent = text; }));
      const name = el('h2', item.nick);
      let header;
      if (classicStyle) {
        header = el('header', null, 'guest-head-classic');
        if (item.is_notice) header.append(el('span', '공지', 'notice-badge'));
        if (tk.nameExtras) name.append(...tk.nameExtras(item));      // 후세터: 닉네임 옆 SPOILER 표식
        header.append(name, el('time', item.created_at, 'meta'));
        if (state.admin && item.author_ip) header.append(el('span', item.author_ip, 'meta'));
        if (actionNodes.length) header.append(...actionNodes);
      } else {
        header = el('header', null, 'guest-head');
        const author = el('div', null, 'guest-author');
        const fallbackChar = Array.from(item.nick)[0] || '·';
        let avatar;
        if (item.avatar_url) {
          avatar = el('span', null, 'guest-avatar has-img');
          const img = document.createElement('img'); img.src = item.avatar_url; img.alt = ''; img.loading = 'lazy';
          img.addEventListener('error', () => { avatar.classList.remove('has-img'); avatar.textContent = fallbackChar; });
          avatar.append(img);
        } else {
          avatar = el('span', fallbackChar, 'guest-avatar');
        }
        avatar.setAttribute('aria-hidden', 'true');
        const authorMeta = el('div', null, 'guest-author-meta');
        const nameRow = el('div', null, 'guest-author-name');
        if (item.is_notice) nameRow.append(el('span', '공지', 'notice-badge'));
        if (item.is_admin) name.append(el('span', '관리자', 'comment-badge is-admin'));
        if (tk.nameExtras) name.append(...tk.nameExtras(item));      // 후세터: 닉네임 옆 SPOILER 표식
        nameRow.append(name);
        const subRow = el('div', null, 'guest-author-sub');
        subRow.append(el('time', item.created_at, 'meta'));
        if (state.admin && item.author_ip) subRow.append(el('span', item.author_ip, 'meta'));
        authorMeta.append(nameRow, subRow);
        author.append(avatar, authorMeta);
        header.append(author);
        if (actionNodes.length) {
          const actions = el('div', null, 'guest-actions');
          actions.append(...actionNodes);
          header.append(actions);
        }
      }
      let addThread = () => {};
      // 후세터 비밀번호 비밀글: 비밀번호를 맞히면 원문을 받아 다시 그리고, 그때부터 댓글도 열어요.
      tk.render(content, item, 'guest-message', BOOK, name, {
        admin: !!state.admin,
        unlock: (id, password) => api('fuse_unlock', { id, password }),
        onUnlocked: unlocked => { if (unlocked) Object.assign(item, unlocked); addThread(); }
      });
      if (state.skin !== 'fuse' && item.locked && item.can_unlock) {
        const disclosure = el('details', null, 'guest-unlock-disclosure');
        const summary = el('summary');
        const lock = content.querySelector('.private-lock');
        if (lock) summary.append(lock);
        summary.append(el('span', '비밀번호 입력', 'guest-unlock-toggle'));
        disclosure.append(summary, unlockBox(item));
        content.append(disclosure);
      }
      card.append(header, content);
      const thread = el('details', null, 'guest-thread');
      const summary = el('summary');
      const count = el('span', item.comment_count || 0, 'thread-count');
      const updateCount = total => {
        count.textContent = total;
        summary.setAttribute('aria-label', `댓글 ${total}개 보기`);
      };
      updateCount(item.comment_count || 0);
      summary.append(NHActivity.icon('comment'), count); thread.append(summary);
      let mounted = false;
      thread.addEventListener('toggle', () => {
        if (!thread.open || mounted) return;
        mounted = true;
        const host = el('section'); thread.append(host);
        threadCleanups.push(NHComments.mount(host, { target: 'guestbook', id: item.id, session: () => state, onCountChange: updateCount }));
      });
      if (item.is_notice) { /* 공지: 댓글 비활성화 */ }
      else if (!item.locked && !item.pw_locked) card.append(thread);
      else if (item.pw_locked) addThread = () => { if (!thread.isConnected) card.append(thread); };
      byId('view').append(card);
    }
    const entry = new URLSearchParams(location.search).get('entry');
    if (entry && /^\d+$/.test(entry)) document.getElementById('entry-' + entry)?.scrollIntoView({ block: 'center' });
    byId('list-status').textContent = result.meta.total ? `남겨진 메시지 ${result.meta.total}개` : '아직 메시지가 없어요. 첫 인사를 남겨 주세요.';
    const pager = byId('pager');
    pager.replaceChildren();
    for (const [text, page] of [['이전', state.page - 1], ['다음', state.page + 1]]) {
      const node = button(text, () => { location.hash = '#/p/' + page; });
      node.disabled = page < 1 || page > pages;
      if (text === '다음') pager.append(el('span', `${state.page} / ${pages}`, 'meta'));
      pager.append(node);
    }
  } catch (error) {
    if (current !== request) return;
    byId('list-status').textContent = error.message;
    if (error.status === 401 && window.WakkuMemberOpen) {
      form.hidden = true;
      byId('pager').replaceChildren(button('회원 로그인 / 가입', () => window.WakkuMemberOpen('login')));
    } else {
      byId('pager').replaceChildren(button('다시 불러오기', load));
    }
  }
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  const loggedMember = !!state.member && !state.admin;
  const nick = state.admin ? '관리자' : (loggedMember ? state.member.nick : byId('nick').value.trim()), msg = byId('msg').value.trim();
  const deletePassword = loggedMember ? '' : byId('delete-password').value;
  const status = byId('form-status');
  const hasExtra = !!(media.hasExtra && media.hasExtra());
  if (!nick || (!msg && !media.hasImage() && !hasExtra) || Array.from(nick).length > 20 || Array.from(msg).length > 300 || (media.extraTooLong && media.extraTooLong())) {
    status.textContent = '닉네임은 1~20자, 메시지는 1~300자(접은 글은 5000자까지)로 입력해 주세요.';
    return;
  }
  byId('send').disabled = true;
  status.textContent = '';
  try {
    if (!state.admin && !loggedMember && (!deletePassword || new TextEncoder().encode(deletePassword).length > 72)) {
      throw new Error('비밀번호는 1자 이상, 72바이트 이하로 입력해 주세요.');
    }
    const saved = await api('guestbook_save', media.payload({ nick, msg, delete_password: deletePassword, website: byId('website').value, notice: state.admin && byId('notice').checked }));
    if (hasExtra && saved.data.extra_saved !== true) {
      throw new Error('글은 등록되었지만 서버에서 접은 글 저장을 확인하지 못했어요. 입력 내용은 남겨 두었습니다. 서버의 api/guestbook.php와 api/fuse.php를 확인해 주세요.');
    }
    byId('msg').value = ''; media.reset();
    byId('delete-password').value = ''; byId('notice').checked = false;
    status.textContent = '';
    state.page = 1;
    if (location.hash !== '#/p/1') location.hash = '#/p/1';
    else await load();
  } catch (error) { status.textContent = error.message; }
  finally { byId('send').disabled = false; }
});
function route() {
  const match = location.hash.match(/^#\/p\/(\d+)$/);
  state.page = match ? Math.max(1, Number(match[1])) : 1;
  load();
}
async function init() {
  try { Object.assign(state, (await api('me')).data); await setupSkin(); route(); }
  catch (error) {
    byId('list-status').textContent = error.message;
    byId('pager').replaceChildren(button('다시 연결하기', init));
  }
}
window.addEventListener('hashchange', route);
init();
