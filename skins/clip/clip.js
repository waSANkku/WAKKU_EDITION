'use strict';

window.NHClip = (() => {
  let saving = false;

  async function savePaste(event, status) {
    event.preventDefault();
    if (saving) {
      toast('저장 중이에요. 잠시 후 다시 붙여넣어 주세요.', true);
      return;
    }
    const clipboard = event.clipboardData;
    const files = Array.from(clipboard?.files || []);
    const image = files.length === 1 && files[0].type.startsWith('image/') ? files[0] : null;
    const text = clipboard?.getData('text/plain') || '';
    if ((files.length && !image) || (!image && !text.trim())) {
      status.textContent = '문장이나 이미지 한 장을 붙여넣어 주세요.';
      return;
    }
    const form = new FormData();
    if (image) form.append('image', image);
    else form.append('text', text);
    const currentHash = location.hash;
    saving = true;
    status.textContent = '저장하는 중…';
    try {
      await api('clip_save', { method: 'POST', form });
    } catch (error) {
      status.textContent = error.message;
      toast(error.message, true);
      return;
    } finally {
      saving = false;
    }
    toast('박제했어요.');
    if (location.hash !== currentHash) return;
    if (currentHash && currentHash !== '#/') location.hash = '#/';
    else await route();
  }

  function pasteBox(focus) {
    const field = h('textarea', {
      class: 'clip-field in', rows: 1, 'aria-label': '박제할 문장이나 이미지 붙여넣기',
      'aria-describedby': 'clip-status', placeholder: '문장이나 이미지 한 장을 붙여넣기',
      onbeforeinput: event => event.preventDefault()
    });
    const status = h('p', { class: 'clip-status', id: 'clip-status', role: 'status' }, '붙여넣는 즉시 카드로 저장돼요.');
    const paste = event => {
      const target = event.target;
      if (target !== field && (target.isContentEditable || target.closest?.('input, textarea, select'))) return;
      savePaste(event, status);
    };
    document.addEventListener('paste', paste);
    cleanups.push(() => document.removeEventListener('paste', paste));
    if (focus) requestAnimationFrame(() => field.focus());
    return h('div', { class: 'clip-paste' }, field, status);
  }

  function card(item, single) {
    const date = h('time', { datetime: item.date }, item.date);
    const header = h('header', { class: 'clip-card-head' },
      single ? date : h('a', { href: `#/post/${item.id}`, 'aria-label': `${item.date} 카드 열기` }, date),
      S.admin && btn('삭제', async () => {
        if (!confirm('이 카드를 삭제할까요?')) return;
        try {
          await api('delete', { method: 'POST', json: { id: item.id } });
          toast('삭제했어요.');
          if (single) location.hash = '#/';
          else await route();
        } catch (error) { toast(error.message, true); }
      }, 'clip-delete'));
    const image = item.image && h('img', { src: item.image, alt: '붙여넣은 이미지', loading: single ? 'eager' : 'lazy' });
    const content = image
      ? h('a', { class: 'clip-image', href: single ? item.image : `#/post/${item.id}` }, image)
      : h('p', { class: 'clip-text' }, item.text);
    return h('article', { class: 'clip-card' }, header, content);
  }

  return {
    async route(action, value) {
      if (action === 'login') return showLogin();
      const single = action === 'post';
      const page = action === 'p' ? Math.max(1, parseInt(value, 10) || 1) : 1;
      const id = Math.max(0, parseInt(value, 10) || 0);
      if (single && !id) throw new Error('카드를 찾을 수 없어요.');
      const hash = location.hash;
      const { data, meta } = await api('clip_cards', { query: single ? `&id=${id}` : `&page=${page}` });
      if (location.hash !== hash) return;
      const pages = Math.ceil(meta.total / meta.limit);
      const pager = !single && pages > 1 && h('nav', { class: 'pager', 'aria-label': '카드 페이지' },
        meta.page > 1 && h('a', { class: 'pg', href: `#/p/${meta.page - 1}` }, '이전'),
        h('span', { class: 'pg on', 'aria-current': 'page' }, `${meta.page} / ${pages}`),
        meta.page < pages && h('a', { class: 'pg', href: `#/p/${meta.page + 1}` }, '다음'));
      view.replaceChildren(h('div', { class: single ? 'clip-board clip-single' : 'clip-board' },
        single && h('a', { class: 'btn', href: '#/' }, '목록'),
        !single && S.admin && pasteBox(action === 'write'),
        data.length
          ? h('div', { class: 'clip-grid' }, data.map(item => card(item, single)))
          : h('p', { class: 'dim empty' }, '아직 박제한 카드가 없어요.'),
        pager));
    }
  };
})();
