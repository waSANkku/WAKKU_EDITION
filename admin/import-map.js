'use strict';
// 그누보드 필드 전체 → 이 사이트 필드 매칭. 기본 항목(제목·본문·작성일 등)과 여분 필드(ca_name, wr_1~10) 모두 직접 고를 수 있고,
// 값 모양으로 기본 매칭을 추천해요. 고른 매칭대로 값을 바꿔요.
// 매칭 하나 = { key, to, label, left, right, base }. to가 'split'이면 "앞@뒤"를 나눠 앞은 left, 뒤는 right로 보내요.
const G5Map = (() => {
  const FIELDS = {
    board: [],
    trpg: [['rule', '룰 종류'], ['campaign', '캠페인 명'], ['ep_no', '부 (숫자, 캠페인 글만)'], ['writer', '라이터'], ['gm', 'GM'], ['pcs', 'PC (쉼표로 나눔)'],
      ['period', '진행 날짜 (시작 ~ 종료)'], ['thumb', '썸네일 주소'], ['session_url', '세션룸 URL'], ['synopsis', '시나리오 개요'],
      ['spoiler', '스포일러 (시나리오 명·썸네일·개요 모두)'], ['spoiler_thumb', '스포일러 (썸네일만)'], ['spoiler_syn', '스포일러 (개요만)']],
    review: [['category', '분류'], ['rating', '평점 (0~5)'], ['plot', '줄거리'], ['thumb', '표지 주소'], ['spoiler', '스포일러 여부']],
  };
  // 어느 스킨이든 있는 글 기본 항목. [넣을 곳, 화면 이름]
  const CORE = [['title', '제목'], ['body', '본문'], ['created', '작성일'], ['updated', '수정일'], ['hit', '조회수']];
  // 원본 기본 컬럼 → [이름, 기본으로 넣을 곳]. 작성자 이름은 옮길 곳이 없어 기본은 무시예요.
  const BASE = [['title', '제목', 'title'], ['body', '본문', 'body'], ['name', '작성자 이름', 'ignore'], ['created', '작성일', 'created'], ['updated', '수정일', 'updated'], ['hit', '조회수', 'hit']];
  const BASE_KEYS = BASE.map(b => b[0]);
  // 미리보기에 쓰는 이름 (서버로 가는 열 이름 기준)
  const NAMES = { rule: '룰', campaign: '캠페인', ep_no: '회차', writer: '라이터', gm: 'GM', pcs: 'PC', date_start: '시작일', date_end: '종료일', thumb: '썸네일',
    session_url: '세션룸', synopsis: '개요', spoiler: '스포일러', spoiler_thumb: '스포일러(썸네일)', spoiler_syn: '스포일러(개요)', category: '분류', rating: '평점', plot: '줄거리',
    title: '제목', body: '본문', created: '작성일', updated: '수정일', hit: '조회수' };
  const LABEL = { ca_name: '분류' };
  const val = (post, key) => String(BASE_KEYS.includes(key) ? post[key] ?? '' : post.extra[key] ?? '');
  const FLAG = /^(on|off|y|n|yes|no|1|0|true|false|사용|사용안함|사용 안함)$/i;
  const ON = /^(on|y|yes|1|true|사용)$/i;
  const IMAGE = /^https?:\/\/\S+(\.(png|jpe?g|gif|webp)(\?\S*)?$|imgur\.com\/\S+$)/i;
  const PERIOD = /^(\d{4}-\d{2}-\d{2})(?:\s*~\s*(\d{4}-\d{2}-\d{2}))?$/;

  // 이 게시판 글에서 값이 있는 여분 필드와 예시 값(서로 다른 값 3개)
  function sources(board) {
    return board.extras.map(key => {
      const values = board.posts.map(p => val(p, key).trim()).filter(Boolean);
      return { key, values, samples: [...new Set(values)].slice(0, 3) };
    });
  }
  // 기본 항목 줄(제목·본문 …). 값이 하나도 없는 항목은 빼요.
  function baseSources(board) {
    return BASE.map(([key, label, to]) => {
      const values = board.posts.map(p => val(p, key).trim()).filter(Boolean);
      return { key, label, to, values, samples: [...new Set(values)].slice(0, 3) };
    }).filter(s => s.values.length);
  }

  function guess(src, skin) {
    const v = src.values, all = re => v.length > 0 && v.every(x => re.test(x));
    const long = v.some(x => x.length > 50 || x.includes('\n')), short = v.every(x => x.length <= 20);
    const to = t => ({ to: t });
    if (src.key === 'ca_name') { return to(skin === 'trpg' ? 'rule' : skin === 'review' ? 'category' : 'append'); }
    if (all(/\.(css|js)$/i)) { return to('ignore'); }
    if (all(FLAG)) { return to(skin === 'board' ? 'ignore' : 'spoiler'); }
    if (all(IMAGE)) { return to(skin === 'board' ? 'append' : 'thumb'); }
    if (all(/^https?:\/\/\S+$/)) { return to(skin === 'trpg' ? 'session_url' : 'append'); }
    if (all(PERIOD)) { return to(skin === 'trpg' ? 'period' : 'append'); }
    if (skin === 'review' && all(/^[0-5](\.[05]0*)?$/)) { return to('rating'); }
    // 아보카도 스킨은 "앞@뒤"로 두 값을 묶어 두는 경우가 많아요. 값 절반 이상이 "짧은 이름@…" 꼴이면 나누기로 추천 (PC가 많아 길어도).
    if (v.length && v.filter(x => /^[^@\n]{1,30}@/.test(x)).length * 2 >= v.length) {
      if (skin === 'trpg' && all(/^\d+\s*@/)) { return { to: 'split', left: 'ep_no', right: 'campaign' }; }   // "2@캠페인" (회차@이름)
      if (skin === 'trpg') { return { to: 'split', left: 'gm', right: 'pcs' }; }                                  // "GM@PC, PC"
      return { to: 'split', left: 'append', right: 'append' };
    }
    if (long) { return to(skin === 'trpg' ? 'synopsis' : skin === 'review' ? 'plot' : 'append'); }
    if (skin === 'trpg' && short) { return to('gm'); }
    return to('append');
  }

  const claims = m => (m.to === 'split' ? [m.left, m.right] : [m.to]).filter(t => t !== 'append' && t !== 'ignore');

  // 필드마다 한 번만 쓰이게, 먼저 나온 필드가 가져가요. "@ 나누기"가 GM을 채우면, 이름만 있는 짧은 필드는 라이터로 추천해요.
  function suggest(board, skin) {
    // ca_name·wr_1~10 말고 원본에만 있는 컬럼(optional)은 추측하지 않고 무시로 두고, 화면에서는 접어서 보여줘요.
    const taken = new Set(), guesses = sources(board).map(src => ({ src, g: /^(ca_name|wr_\d+)$/.test(src.key) ? guess(src, skin) : { to: 'ignore', optional: true } }));
    const gmBySplit = guesses.some(x => x.g.to === 'split' && x.g.left === 'gm');   // ponytail: 추측은 ca_name·wr_n만, 나머지는 사용자가 직접
    const base = baseSources(board).map(s => ({ key: s.key, label: s.label, samples: s.samples, left: 'ignore', right: 'append', to: s.to, base: true }));
    // TRPG 옛 스킨은 제목 칸에 시나리오 명 또는 "캠페인@이 부의 제목"을 같이 써요. 제목이 하나라도 "@" 꼴이면 앞=캠페인 명, 뒤=제목으로 추천해요. 글마다 따로 판단해서 @ 없는 글은 통째로 제목이에요 (캠페인이 일부여도 돼요).
    const titleRow = base.find(m => m.key === 'title');
    if (skin === 'trpg' && titleRow && board.posts.some(p => /^[^@\n]{1,80}@./.test(p.title))) { Object.assign(titleRow, { to: 'split', left: 'campaign', right: 'title' }); }
    base.forEach(m => claims(m).forEach(c => taken.add(c)));
    return base.concat(guesses.map(({ src, g }) => {
      const m = { key: src.key, label: LABEL[src.key] || src.key, samples: src.samples, left: 'ignore', right: 'append', ...g };
      if (gmBySplit && m.to === 'gm') { m.to = 'writer'; }
      if (claims(m).some(c => taken.has(c))) { m.to = 'append'; }
      claims(m).forEach(c => taken.add(c));
      return m;
    }));
  }

  // "아토@신카이 나기, 쿠니모토 이치로" → 앞 [아토], 뒤 [신카이 나기, 쿠니모토 이치로]. @ 없는 조각은 뒤로 봐요.
  // sep로 나눌 키워드를 바꿀 수 있어요 (기본 @). 키워드에 쉼표가 있으면 줄바꿈으로만 항목을 나눠요.
  function splitAt(v, sep, whole) {      // whole: 제목처럼 쉼표가 들어가도 한 덩어리로 봐요
    sep = sep || '@';
    const left = [], right = [];
    for (const part of (whole ? [v] : v.split(sep.includes(',') ? /\n/ : /[,\n]/)).map(x => x.trim()).filter(Boolean)) {
      const i = part.indexOf(sep);
      if (i < 0) { right.push(part); continue; }
      if (part.slice(0, i).trim()) { left.push(part.slice(0, i).trim()); }
      if (part.slice(i + sep.length).trim()) { right.push(part.slice(i + sep.length).trim()); }
    }
    return { left: [...new Set(left)].join(', '), right: right.join(', ') };
  }

  // 글 하나에 매칭을 적용 → 서버로 보낼 meta(스킨 필드)와 append(본문 아래에 붙일 항목)
  function apply(post, maps) {
    const meta = {}, append = [];
    // 기본 항목 매칭이 있으면 제목·본문·날짜·조회수는 매칭대로(비운 항목은 빈 값), 없으면 원본 그대로 써요.
    const core = maps.some(m => m.base) ? { title: '', body: '', created: '', updated: '', hit: 0 } : null;
    const put = (to, v, label) => {
      if (!v || to === 'ignore') { return; }
      if (to === 'append') { append.push({ label, value: v }); return; }
      if (CORE.some(c => c[0] === to)) {
        if (core) { core[to] = to === 'hit' ? Math.max(0, parseInt(v, 10) || 0) : v; }
        return;
      }
      if (to === 'period') {
        const d = /(\d{4}-\d{2}-\d{2})(?:\s*~\s*(\d{4}-\d{2}-\d{2}))?/.exec(v);
        if (d) { meta.date_start = d[1]; meta.date_end = d[2] || ''; } else { append.push({ label, value: v }); }
      } else if (to === 'pcs') { meta.pcs = [...(meta.pcs || []), ...v.split(/[,\n]/).map(x => x.trim()).filter(Boolean)]; }
      else if (to === 'spoiler' || to === 'spoiler_thumb' || to === 'spoiler_syn') { meta[to] = ON.test(v); }
      else if (to === 'rating') { const n = parseFloat(v); if (!isNaN(n)) { meta.rating = Math.max(0, Math.min(5, Math.round(n * 2) / 2)); } }
      else { meta[to] = v; }
    };
    for (const m of maps) {
      const v = val(post, m.key).trim(), label = m.label || m.key;
      if (m.to !== 'split') { put(m.to, v, label); continue; }
      const sep = m.sep || '@', s = splitAt(v, sep, m.base && m.key === 'title');
      put(m.left, s.left, `${label} (${sep} 앞)`);
      put(m.right, s.right, `${label} (${sep} 뒤)`);
    }
    // 제목 자리가 비는 글(예: 제목→캠페인 명으로 매칭했는데 실제 제목 칸 wr_4가 빈 글)은 캠페인이 아니라 일반 시나리오예요: 캠페인 명을 제목으로 돌려요.
    if (core && !core.title && meta.campaign) { core.title = meta.campaign; delete meta.campaign; }
    return { meta, append, core };
  }

  return { FIELDS, CORE, NAMES, sources, suggest, apply, splitAt, val };
})();
if (typeof module !== 'undefined') { module.exports = G5Map; }
