'use strict';
// 공유 아이콘 버튼: 누르면 현재 글 링크를 클립보드에 복사해요(공유 시스템 창은 열지 않아요).
//   NHShare.button({ cls:'btn icon', title: '제목', done: msg => toast(msg) })  ->  <button>
(function () {
  const ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter"><circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="5.5" r="2.4"/><circle cx="18" cy="18.5" r="2.4"/><path d="M8.2 10.9l7.6-4.3M8.2 13.1l7.6 4.3"/></svg>';

  function copy(text) {
    const legacy = () => new Promise((ok, no) => {                       // http·권한 거부 환경 대비
      const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', '');
      t.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.append(t); t.select();
      try { document.execCommand('copy') ? ok() : no(new Error('copy')); } catch (e) { no(e); } finally { t.remove(); }
    });
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).catch(legacy);
    return legacy();
  }

  function button(opts) {
    const o = Object.assign({ cls: 'btn icon', title: document.title, done: null, url: null }, opts);   // url: 문자열 또는 () => 문자열 (기본은 현재 주소)
    const b = document.createElement('button');
    b.type = 'button'; b.className = o.cls + ' share-btn'; b.title = '링크 복사'; b.setAttribute('aria-label', '링크 복사');
    b.innerHTML = ICON;                                                  // 정적 아이콘 마크업
    b.addEventListener('click', async () => {
      const url = typeof o.url === 'function' ? o.url() : (o.url || location.href), say = m => { if (o.done) o.done(m); };
      try { await copy(url); say('링크를 복사했어요.'); } catch (e) { say('링크를 복사하지 못했어요. 주소창의 주소를 사용해 주세요.'); }
    });
    return b;
  }

  window.NHShare = { button };
})();
