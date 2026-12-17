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
      if (!session().admin && !item.mine) form.append(pw.wrap);
      else form.append(make('p', session().admin ? '관리자 권한으로 삭제할까요?' : '작성한 댓글을 삭제할까요?'));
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
    // 덧글 수정: 글쓰기 폼(blog-composer)과 같은 모양을 덧글 자리에서 열어요. 관리자는 바로, 작성자는 덧글을 쓸 때 정한 비밀번호로 고쳐요.
    function editControl(item, row) {
      const trigger = make('button', '수정'); trigger.type = 'button';
      Object.assign(trigger.style, { marginLeft: 'auto', padding: '0', border: '0', background: 'none', color: 'var(--comment-muted)', font: 'inherit', fontSize: '12px', textDecoration: 'underline', textUnderlineOffset: '3px', cursor: 'pointer' });
      trigger.addEventListener('click', () => {
        const content = row.querySelector('.comment-content');
        const open = row.querySelector('.comment-edit-form');
        if (open) { open.remove(); content.hidden = false; return; }
        const form = make('form', null, 'comment-edit-form blog-composer');
        form.style.gridColumn = '2'; form.style.marginTop = '10px';
        const pw = field('수정 비밀번호', 'password');
        if (!session().admin && !item.mine) { const identity = make('div', null, 'compose-identity'); identity.append(pw.wrap); form.append(identity); }
        const msgWrap = make('label', null, 'compose-message');
        const area = document.createElement('textarea'); area.className = 'in'; area.rows = 2; area.maxLength = 1000;
        area.setAttribute('aria-label', '덧글 내용 수정');
        area.value = item.locked ? '' : item.msg;      // 잠긴 비밀글은 원문을 모르니 비워 두고 새로 쓰게 해요(관리자는 항상 원문이 와요)
        if (item.locked) area.placeholder = '새 내용을 입력하세요.';
        msgWrap.append(area);
        const toolbar = make('div', null, 'compose-toolbar');
        const secretLabel = make('label', null, 'compose-secret');      // 글쓰기 툴바와 같은 커스텀 체크박스
        const secret = document.createElement('input'); secret.type = 'checkbox'; secret.checked = !!item.is_secret;
        const secretCheck = make('span', null, 'compose-check'); secretCheck.setAttribute('aria-hidden', 'true');
        secretLabel.append(secret, secretCheck, make('span', '비밀글'));
        const close = () => { form.remove(); content.hidden = false; };
        const cancel = make('button', '취소', 'btn cancel'); cancel.type = 'button'; cancel.addEventListener('click', close);
        const save = make('button', '저장', 'btn solid'); save.type = 'submit';
        toolbar.append(secretLabel, cancel, save);
        const error = make('p'); error.setAttribute('role', 'status');
        form.append(msgWrap, toolbar, error);
        form.addEventListener('submit', async event => {
          event.preventDefault();
          if ([...area.value.trim()].length > 1000) { error.textContent = '댓글은 최대 1000자까지 쓸 수 있어요.'; return; }
          save.disabled = true; error.textContent = '';
          try { await api('comment_edit', { id: item.id, msg: area.value, is_secret: secret.checked, password: pw.input.value }); await load(); }
          catch (e) { error.textContent = e.message; save.disabled = false; }
        });
        content.hidden = true; content.after(form); area.focus();
      });
      return trigger;
    }
    async function load() {
      status.textContent = '댓글을 불러오는 중이에요…';
      try {
        const result = await api('comments');
        const pages = Math.max(1, Math.ceil(result.meta.total / 20));
        if (page > pages) { page = pages; return load(); }
        const classic = (result.meta?.author_style || session()?.board?.author_style || 'blog') === 'classic';
        host.classList.toggle('comment-classic', classic);
        heading.textContent = `댓글 ${result.meta.total}`;
        if (onCountChange) onCountChange(result.meta.total);
        list.replaceChildren();
        for (const item of result.data) {
          const row = make('article', null, 'comment-row');
          const meta = make('header');
          const del = deleteControl(item); del.style.marginLeft = '0';      // 수정·삭제 사이 8px
          const banBtn = (session().admin && item.can_ban_ip) ? (() => {
            const ban = make('button', 'IP 차단'); ban.type = 'button';
            Object.assign(ban.style, { marginLeft: '0', padding: '0', border: '0', background: 'none', color: 'var(--comment-muted)', font: 'inherit', fontSize: '12px', textDecoration: 'underline', textUnderlineOffset: '3px', cursor: 'pointer' });
            ban.addEventListener('click', async () => {
              if (!confirm(`"${item.nick}" 작성자의 IP를 차단할까요?\n(쓰기·가입·로그인 영구 차단 · 관리자 > 보안 설정에서 해제·변경 가능)`)) return;
              ban.disabled = true;
              try {
                const res = await api('ip_ban_save', { source_type: 'comment', source_id: item.id, scope: 'write', duration: 'perm', reason: `댓글 #${item.id} (${item.nick})` });
                status.textContent = `IP 차단을 등록했어요 (${res.data.target_type === 'hash' ? '작성자 해시' : res.data.target}).`;
              } catch (e) { status.textContent = e.message; }
              finally { ban.disabled = false; }
            });
            return ban;
          })() : null;
          const content = make('div', null, 'comment-content');
          NHActivity.render(content, item);
          const fallbackChar = Array.from(item.nick)[0] || '·';
          let avatar;
          if (classic) {
            meta.append(make('strong', item.nick), make('time', item.created_at, 'meta'));
            if (session().admin && item.author_ip) meta.append(make('span', item.author_ip, 'meta'));
            meta.append(editControl(item, row), del);
            if (banBtn) meta.append(banBtn);
            avatar = make('span', fallbackChar, 'comment-avatar');
            avatar.setAttribute('aria-hidden', 'true');
            row.append(avatar, meta, content);
          } else {
            meta.append(make('strong', item.nick));
            if (item.is_admin) meta.append(make('span', '관리자', 'comment-badge is-admin'));
            else if (item.is_author) meta.append(make('span', '작성자', 'comment-badge is-author'));
            meta.append(editControl(item, row), del);
            if (banBtn) meta.append(banBtn);
            const foot = make('div', null, 'comment-foot');
            foot.append(make('time', item.created_at, 'meta'));
            if (session().admin && item.author_ip) foot.append(make('span', item.author_ip, 'meta'));
            if (item.avatar_url) {
              avatar = make('span', null, 'comment-avatar has-img');
              const img = document.createElement('img');
              img.src = item.avatar_url; img.alt = ''; img.loading = 'lazy';
              img.addEventListener('error', () => { avatar.classList.remove('has-img'); avatar.textContent = fallbackChar; });
              avatar.append(img);
            } else {
              avatar = make('span', fallbackChar, 'comment-avatar');
            }
            avatar.setAttribute('aria-hidden', 'true');
            row.append(avatar, meta, content, foot);
          }
          list.append(row);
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
    const media = NHActivity.tools(form, message.input, 1000);      // 덧글은 1000자까지
    const trap = field('웹사이트', 'text'); trap.wrap.className = 'comment-trap';
    trap.wrap.setAttribute('aria-hidden', 'true'); trap.input.tabIndex = -1; trap.input.required = false;
    const submit = make('button', '등록', 'btn solid'); submit.type = 'submit';
    const result = make('p'); result.setAttribute('role', 'status');
    const identity = make('div', null, 'compose-identity'); identity.append(nick.wrap, password.wrap);
    // 관리자·로그인 회원은 닉네임·비밀번호 없이 써요(회원은 가입 닉네임, 수정·삭제는 계정 본인 확인).
    const isLogged = () => !!session().admin || !!session().member;
    if (isLogged()) { identity.style.display = 'none'; nick.input.required = false; password.input.required = false; }
    media.el.querySelector('.compose-toolbar').append(submit);
    form.append(identity, message.wrap, trap.wrap, media.el, result);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const admin = !!session().admin, member = !admin && session().member;
      const n = admin ? '관리자' : (member ? member.nick : nick.input.value.trim()), m = message.input.value.trim(), pw = (admin || member) ? '' : password.input.value;
      if (!n || (!m && !media.hasImage()) || [...n].length > 20 || [...m].length > 1000 || (!admin && !member && ([...pw].length < 4 || new TextEncoder().encode(pw).length > 72 || !pw.trim()))) {
        result.textContent = '닉네임 1~20자, 댓글 1~1000자, 비밀번호 4자 이상·72바이트 이하를 확인해 주세요.'; return;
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
