'use strict';
// 글 자동 임시저장(이 브라우저의 IndexedDB). 게시판 글쓰기(board.js)와 TRPG 편집기가 같이 써요.
//   const draft = await NHDraft.open(id, post.updated_at);   쓰던 글이 있으면 먼저 물어봐요. draft.data = 이어 쓸 내용 | null
//   draft.watch(() => 저장할 내용);                           3초마다, 화면을 떠날 때 바뀐 내용을 저장해요
//   draft.clear();                                           글 저장에 성공했을 때, 화면을 옮기기 전에 불러요
// 비밀번호는 절대 넣지 마세요(평문으로 남아요). board.js의 전역(h, btn, S, view, toast, cleanups, BOARD)을 사용해요.
window.NHDraft = (() => {
  const EVERY = 3000;
  let dbp = null;
  const openDb = () => dbp || (dbp = new Promise((ok, no) => {
    const r = indexedDB.open('nh-drafts', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('drafts');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { dbp = null; no(r.error); };
  }));
  async function run(mode, fn) {
    const db = await openDb();
    return new Promise((ok, no) => {
      const tx = db.transaction('drafts', mode), req = fn(tx.objectStore('drafts'));
      tx.oncomplete = () => ok(req.result);
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  }
  const pad = n => String(n).padStart(2, '0');
  const clock = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

  function ask(rec, id, stale) {
    return new Promise(ok => {
      const at = new Date(rec.at);
      const drop = () => { if (confirm('임시저장한 글을 지울까요? 되돌릴 수 없어요.')) ok(false); };
      view.replaceChildren(h('div', { class: 'paper' }, h('div', { class: 'ed-draft' },
        h('strong', null, '쓰던 글이 있어요'),
        h('p', null, `${rec.data.title || '(제목 없음)'} · ${at.getMonth() + 1}월 ${at.getDate()}일 ${clock(at)}에 임시저장`),
        stale ? h('p', { class: 'warn' }, '임시저장한 뒤에 이 글이 다른 곳에서 수정됐어요. 이어 써서 저장하면 그 수정 내용을 덮어써요.') : null,
        h('div', { class: 'ed-draft-btns' }, btn('이어 쓰기', () => ok(true), 'solid'), btn(id ? '지우고 저장된 글 열기' : '지우고 새로 쓰기', drop)))));
    });
  }

  async function open(id, base) {
    const key = [BOARD, id || 0, S.admin ? 'admin' : 'm' + S.member.id].join(':');
    const status = h('span', { class: 'ed-hint', role: 'status' });
    let broken = false, queue = Promise.resolve();
    const fail = () => {
      status.textContent = '임시저장 안 됨';
      if (!broken) toast('이 브라우저에 임시저장하지 못했어요. 글을 따로 복사해 두세요.', true);
      broken = true;
    };
    const remove = () => run('readwrite', s => s.delete(key));

    let rec = null;
    try { rec = await run('readonly', s => s.get(key)); } catch (e) { fail(); }
    if (rec && !(await ask(rec, id, !!id && rec.base !== (base || '')))) { rec = null; await remove().catch(fail); }

    let stop = () => {}, cleared = false;
    return {
      data: rec ? rec.data : null,
      status,
      watch(snapshot) {
        const first = JSON.stringify(snapshot());
        let last = first;
        const tick = () => {
          const data = snapshot(), now = JSON.stringify(data);   // ponytail: 통째로 비교해요. 수십 MB 글에서 버벅이면 변경 이벤트 방식으로 바꾸기
          if (now === last) return;
          last = now;
          const undone = !rec && now === first;   // 처음 상태로 되돌렸으면 임시본도 필요 없어요
          queue = queue.then(() => (undone ? remove() : run('readwrite', s => s.put({ at: Date.now(), base: base || '', data }, key))))
            .then(() => { broken = false; status.textContent = undone ? '' : `임시저장됨 ${clock(new Date())}`; }, fail);
        };
        const onHide = () => { if (document.visibilityState === 'hidden') tick(); };
        const timer = setInterval(tick, EVERY);
        document.addEventListener('visibilitychange', onHide);
        addEventListener('pagehide', tick);
        stop = () => { clearInterval(timer); document.removeEventListener('visibilitychange', onHide); removeEventListener('pagehide', tick); };
        cleanups.push(() => { if (!cleared) tick(); stop(); });
      },
      async clear() { cleared = true; stop(); await queue; await remove().catch(() => {}); }
    };
  }
  return { open };
})();
