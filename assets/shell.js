'use strict';
// 껍데기: 뮤직 플레이어를 가진 채 기존 페이지를 iframe으로 보여줘요. 주소창은 ?p=<안쪽 주소>로 맞춰요.
(() => {
  const f = document.getElementById('f'), home = f.dataset.home;
  // 껍데기 안에 껍데기가 뜨면(예: 로고 링크가 루트를 가리킬 때) 안쪽 페이지로 바꿔요.
  if (window.top !== window.self) { location.replace(f.src); return; }
  const root = new URL('./', location.href);
  window.WakkuRoot = root;
  const PAGES = /^(?:board|guestbook|calendar|album|themes\/mono|themes\/dashboard|themes\/custom)\//;
  const sync = d => {
    const path = d.wakkuNav.split(/[?#]/)[0];
    history.replaceState(null, '', path === home ? location.pathname : location.pathname + '?p=' + encodeURIComponent(d.wakkuNav));
    if (d.title) document.title = d.title;
    const st = document.documentElement.style;
    (d.vars || []).forEach(([k, v]) => v ? st.setProperty(k, v) : st.removeProperty(k));   // 테마 색을 플레이어에도 적용
  };
  addEventListener('message', e => { if (e.origin === location.origin && e.source === f.contentWindow && e.data && typeof e.data.wakkuNav === 'string') sync(e.data); });
  f.addEventListener('load', () => {
    try {
      const w = f.contentWindow, path = w.location.pathname.slice(root.pathname.length);
      if (!PAGES.test(path)) { top.location.href = w.location.href; return; }   // 관리자·설치 화면은 껍데기 밖에서 열어요.
      ['pointerdown', 'keydown'].forEach(ev => w.addEventListener(ev, () => window.wakkuMusicKick && window.wakkuMusicKick(), { once: true, capture: true }));
    } catch (e) { /* 다른 출처면 그대로 둬요 */ }
  });
  const version = new URL(document.currentScript.src).search;
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('assets/music.css' + version, root) }));
  document.head.append(Object.assign(document.createElement('script'), { src: new URL('assets/music.js' + version, root) }));
})();
