'use strict';
// 게시판과 방명록이 같은 댓글 작성·삭제 UI를 사용해요.
window.NHComments = (() => {
  const make = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  function field(label, type) {
    const wrap = make('label', label);
    const input = document.createElement(type === 'textarea' ? 'textarea' : 'input');
    if (type !== 'textarea') input.type = type;
    input.className = 'in'; input.required = true;
    input.autocomplete = type === 'password' ? 'new-password' : 'off';
    wrap.append(input);
    return { wrap, input };
  }
  function button(text, action) {
    const node = make('button', text, 'btn sm'); node.type = 'button';
    node.addEventListener('click', action); return node;
  }
  function mount(host, { target, id, session, onCountChange }) {
    host.classList.add('comments', 'comment-surface');
    const heading = make('h3', '댓글');
    const list = make('div', null, 'comment-list');
    const status = make('p', '', 'comment-status'); status.setAttribute('role', 'status');
    const pager = make('nav', null, 'pager'); pager.setAttribute('aria-label', '댓글 페이지');
    let page = 1;
    async function api(route, data) {
      let response, result;
      const multipart = data instanceof FormData;
      try {
        response = await fetch(`../api/index.php?r=${route}&target=${target}&target_id=${id}&page=${page}`, {
          method: data ? 'POST' : 'GET', credentials: 'same-origin',
          headers: data ? { ...(multipart ? {} : { 'Content-Type': 'application/json' }), 'X-CSRF-Token': session().csrf } : {},
          body: data ? (multipart ? data : JSON.stringify(data)) : undefined
        });
      } catch (error) { throw new Error('서버에 연결할 수 없어요. 다시 시도해 주세요.'); }
      try { result = await response.json(); }
      catch (error) { throw new Error('서버 응답을 읽을 수 없어요.'); }
      if (!response.ok || !result.success) throw new Error(result.error || '댓글 요청에 실패했어요.');
      return result;
    }
    function deleteControl(item) {
      const box = make('details', null, 'comment-delete');
      box.append(make('summary', '삭제'));
      const form = make('form');
      const pw = field('삭제 비밀번호', 'password');
      if (!session().admin) form.append(pw.wrap);
      else form.append(make('p', '관리자 권한으로 삭제할까요?'));
      const submit = make('button', '삭제 확인', 'btn sm'); submit.type = 'submit';
      const error = make('p'); error.setAttribute('role', 'status');
      form.append(submit, error);
      form.addEventListener('submit', async event => {
        event.preventDefault(); submit.disabled = true;
        try { await api('comment_delete', { id: item.id, password: pw.input.value }); await load(); }
        catch (e) { error.textContent = e.message; }
        finally { submit.disabled = false; }
      });
      box.append(form); return box;
    }
    async function load() {
      status.textContent = '댓글을 불러오는 중이에요…';
      try {
        const result = await api('comments');
        const pages = Math.max(1, Math.ceil(result.meta.total / 20));
        if (page > pages) { page = pages; return load(); }
        heading.textContent = `댓글 ${result.meta.total}`;
        if (onCountChange) onCountChange(result.meta.total);
        list.replaceChildren();
        for (const item of result.data) {
          const row = make('article', null, 'comment-row');
          const meta = make('header');
          meta.append(make('strong', item.nick), make('time', item.created_at, 'meta'), deleteControl(item));
          const content = make('div', null, 'comment-content');
          NHActivity.render(content, item);
          const avatar = make('span', Array.from(item.nick)[0] || '·', 'comment-avatar');
          avatar.setAttribute('aria-hidden', 'true');
          row.append(avatar, meta, content); list.append(row);
        }
        status.textContent = result.meta.total ? '' : '첫 댓글을 남겨 주세요.';
        pager.replaceChildren();
        if (pages > 1) {
          const prev = button('이전 댓글', () => { page--; load(); }); prev.disabled = page === 1;
          const next = button('다음 댓글', () => { page++; load(); }); next.disabled = page === pages;
          pager.append(prev, make('span', `${page} / ${pages}`), next);
        }
      } catch (error) {
        status.textContent = error.message;
        pager.replaceChildren(button('댓글 다시 불러오기', load));
      }
    }
    const form = make('form', null, 'comment-form blog-composer');
    const nick = field('닉네임', 'text');
    const password = field('비밀번호', 'password');
    const message = field('', 'textarea');
    message.wrap.className = 'compose-message';
    message.input.setAttribute('aria-label', '내용');
    message.input.rows = 2; message.input.placeholder = '내용을 입력하세요.';
    message.input.required = false;
    const media = NHActivity.tools(form, message.input);
    const trap = field('웹사이트', 'text'); trap.wrap.className = 'comment-trap';
    trap.wrap.setAttribute('aria-hidden', 'true'); trap.input.tabIndex = -1; trap.input.required = false;
    const submit = make('button', '등록', 'btn solid'); submit.type = 'submit';
    const result = make('p'); result.setAttribute('role', 'status');
    const identity = make('div', null, 'compose-identity'); identity.append(nick.wrap, password.wrap);
    media.el.querySelector('.compose-toolbar').append(submit);
    form.append(identity, message.wrap, trap.wrap, media.el, result);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const n = nick.input.value.trim(), m = message.input.value.trim(), pw = password.input.value;
      if (!n || (!m && !media.hasImage()) || [...n].length > 20 || [...m].length > 300 || [...pw].length < 4 || new TextEncoder().encode(pw).length > 72 || !pw.trim()) {
        result.textContent = '닉네임 1~20자, 댓글 1~300자, 비밀번호 4자 이상·72바이트 이하를 확인해 주세요.'; return;
      }
      submit.disabled = true; result.textContent = '';
      try {
        await api('comment_save', media.payload({ target, target_id: id, nick: n, msg: m, password: pw, website: trap.input.value }));
        message.input.value = ''; password.input.value = ''; media.reset();
        result.textContent = '';
        const latest = await api('comments'); page = Math.max(1, Math.ceil(latest.meta.total / 20)); await load();
      } catch (error) { result.textContent = error.message; }
      finally { submit.disabled = false; }
    });
    host.append(heading, status, list, pager, form); load();
    return () => media.dispose();
  }
  return { mount };
})();
