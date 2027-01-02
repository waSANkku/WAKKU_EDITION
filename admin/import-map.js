'use strict';
// 그누보드 필드 전체 → 이 사이트 필드 매칭. 기본 항목(제목·본문·작성일 등)과 여분 필드(ca_name, wr_1~10) 모두 직접 고를 수 있고,
// 값 모양으로 기본 매칭을 추천해요. 고른 매칭대로 값을 바꿔요.
// 매칭 하나 = { key, to, label, left, right, base }. to가 'split'이면 "앞@뒤"를 나눠 앞은 left, 뒤는 right로 보내요.
const G5Map = (() => {
  const FIELDS = {
    board: [],
    trpg: [['rule', '룰 종류'], ['campaign', '캠페인 명'], ['ep_no', '부 (숫자, 캠페인 글만)'], ['writer', '라이터'], ['gm', 'GM'], ['pcs', 'PC (쉼표로 나눔)'],
      ['period', '진행 날짜 (시작 ~ 종료)'], ['thumb', '썸네일 주소'], ['session_url', '세션룸 URL'], ['synopsis', '시나리오 개요'],
      ['spoiler', '스포일러 (시나리오 명·썸네일·개요 모두)'], ['spoiler_thumb', '스포일러 (썸네일만)'], ['spoiler_syn', '스포일러 (개요만)'], ['password', '글 비밀번호']],
    review: [['category', '분류'], ['rating', '평점 (0~5)'], ['plot', '줄거리'], ['thumb', '표지 주소'], ['spoiler', '스포일러 여부']],
  };
  // 어느 스킨이든 있는 글 기본 항목. [넣을 곳, 화면 이름]
  const CORE = [['title', '제목'], ['body', '본문'], ['created', '작성일'], ['updated', '수정일'], ['hit', '조회수'], ['images', '본문에 이미지로 넣기']];
  // 원본 기본 컬럼 → [이름, 기본으로 넣을 곳]. 작성자 이름은 옮길 곳이 없어 기본은 무시예요.
  const BASE = [['title', '제목', 'title'], ['body', '본문', 'body'], ['name', '작성자 이름', 'ignore'], ['created', '작성일', 'created'], ['updated', '수정일', 'updated'], ['hit', '조회수', 'hit']];
  const BASE_KEYS = BASE.map(b => b[0]);
  // 미리보기에 쓰는 이름 (서버로 가는 열 이름 기준)
  const NAMES = { rule: '룰', campaign: '캠페인', ep_no: '회차', writer: '라이터', gm: 'GM', pcs: 'PC', date_start: '시작일', date_end: '종료일', thumb: '썸네일',
    session_url: '세션룸', synopsis: '개요', spoiler: '스포일러', spoiler_thumb: '스포일러(썸네일)', spoiler_syn: '스포일러(개요)', password: '비밀번호', category: '분류', rating: '평점', plot: '줄거리',
    title: '제목', body: '본문', created: '작성일', updated: '수정일', hit: '조회수', images: '본문 이미지' };
  const LABEL = { ca_name: '분류' };
  const val = (post, key) => String(BASE_KEYS.includes(key) ? post[key] ?? '' : post.extra[key] ?? '');
  const FLAG = /^(on|off|y|n|yes|no|1|0|true|false|사용|사용안함|사용 안함)$/i;
  const ON = /^(on|y|yes|1|true|사용)$/i;
  const IMAGE = /^https?:\/\/\S+(\.(png|jpe?g|gif|webp)(\?\S*)?$|imgur\.com\/\S+$)/i;
  const IMAGE_KEY = /^이미지( · |$)/;      // 이미지 서브 표에서 온 값 (한 줄에 주소 하나, G5Parse.analyze가 만들어요)
  const IMAGE_PATH = /^\S+\.(png|jpe?g|gif|webp)(\?\S*)?$/i;
  const PERIOD = /^(\d{4}-\d{2}-\d{2})(?:\s*~\s*(\d{4}-\d{2}-\d{2}))?$/;

  // 본문을 여러 칸에 나눠 저장한 컬럼 (wr_1_txt, wr_2_txt …). 번호순으로 본문에 이어 붙여요.
  const BODY_PART = /^wr_(\d+)_txt$/;
  const looksHtml = s => /<(?:!doctype|!--|\/?(?:html|head|body|style|p|div|br|span|table|t[rdh]|ul|ol|li|h[1-6]|img|a|b|i|u|s|strong|em|font|hr|pre|blockquote|section|article|details|summary)\b[^<>]*>)/i.test(s);
  const textToHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/\r?\n/g, '<br>\n');
  // 본문 조각 사이에 넣을 것
  const BODY_SEPS = [['auto', '자동 (글마다 판단)'], ['line', '줄바꿈'], ['none', '없음 (그대로 잇기)'], ['rule', '구분선']];

  // 조각이 태그·<style>·&문자; 한가운데에서 끝났는지 봐요. 끝나지 않은 태그가 시작된 자리를 돌려줘요 (없으면 -1). 본문에 통째로 든 이미지는 태그 하나가 수십만 자예요.
  const openTag = s => { const i = s.lastIndexOf('<'); return i > s.lastIndexOf('>') && /^<(?:[/a-z!]|$)/i.test(s.slice(i, i + 2)) ? i : -1; };
  const openStyle = s => { const low = s.toLowerCase(); return low.lastIndexOf('<style') > low.lastIndexOf('</style'); };
  const cutEntity = (a, b) => /&[a-z0-9#]{0,8}$/i.test(a.slice(-10)) && /^[a-z0-9#]{0,8};/i.test(b.slice(0, 10));
  const midTag = (a, b) => openTag(a) >= 0 && /^[^<]*>/.test(b);

  // 기계적으로 자른 조각이면 사이에 아무것도 넣지 않아야 원본과 같아요: 글자 수나 바이트 수가 일정하거나(마지막만 짧음), 태그 한가운데에서 잘린 곳이 있어요.
  // 한 게시판에 긴 로그와 짧게 나눠 쓴 글이 섞여 있어서 글마다 판단하고, 게시판 전체에서는 한 칸에 담는 크기(chunk)만 알아내요.
  const sizes = parts => { const bytes = new TextEncoder(); return [parts.map(v => v.length), parts.map(v => bytes.encode(v).length)]; };
  const SLACK = [0, 8];                // 바이트로 자르면 글자 경계 때문에 몇 바이트씩 달라요
  function chunkSize(posts) {
    const chunk = [0, 0];
    for (const parts of posts) {
      if (parts.length < 2) { continue; }
      sizes(parts).forEach((list, k) => {
        const last = list.pop(), max = Math.max(...list);
        if (max >= 1000 && last <= max && list.every(n => max - n <= SLACK[k]) && (list.length > 1 || max % 1000 === 0 || (max > 65500 && max <= 65535))) { chunk[k] = Math.max(chunk[k], max); }
      });
    }
    return chunk;
  }
  function autoSep(parts, chunk) {
    if (parts.some((v, i) => i && (midTag(parts[i - 1], v) || cutEntity(parts[i - 1], v)))) { return 'none'; }
    return parts.length > 1 && sizes(parts).some((list, k) => chunk[k] && list.slice(0, -1).every(n => Math.abs(chunk[k] - n) <= SLACK[k])) ? 'none' : 'line';
  }
  // 원래 본문 칸이 나머지 조각의 앞부분과 같으면 (64KB에서 잘린 중복본) 빼요.
  function dropCopy(parts) {
    const own = parts.find(p => p.own), rest = parts.filter(p => !p.own).map(p => p.v).join('').trimStart();
    if (!own || !rest) { return parts; }
    const head = own.v.trim();
    return rest.startsWith(head.length > 100 ? head.slice(0, -3) : head) ? parts.filter(p => p !== own) : parts;
  }

  const unescapeHtml = s => s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(lt|gt|quot|apos|nbsp|amp));/gi, (all, dec, hex, name) => {
    if (name) { return { lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', amp: '&' }[name.toLowerCase()]; }
    const code = dec ? +dec : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
  const hasHtml = s => looksHtml(s) || /&(?:nbsp|lt|gt|amp|quot|#\d+);/i.test(s);
  // 저장할 때 망가진 HTML 되돌리기: 태그가 통째로 &lt;p&gt;로 바뀌었거나, 따옴표마다 \" 가 붙은 채 저장된 로그예요.
  function repairHtml(s) {
    if (!looksHtml(s) && /&lt;[/!]?[a-z]/i.test(s)) { const raw = unescapeHtml(s); if (looksHtml(raw)) { s = raw; } }
    return /<[a-z][^<>]*=\\["']/i.test(s) ? s.replace(/\\(["'\\])/g, '$1') : s;
  }
  // HTML → 글자만. 꾸밈(<style>)과 스크립트는 내용까지 빼고, 줄바꿈은 지켜요.
  function htmlToText(s) {
    return unescapeHtml(repairHtml(s).replace(/<!--[\s\S]*?-->|<(style|script|title)\b[\s\S]*?<\/\1\s*>/gi, '').replace(/\r\n?/g, '\n')
      .replace(/<br\b[^<>]*>[ \t]*\n?|<\/(?:p|div|li|tr|h[1-6]|blockquote|section|article|dd|dt|ul|ol|table)\s*>[ \t]*\n?|<hr\b[^<>]*>/gi, '\n')
      .replace(/<(?:[/!]?[a-z](?:"[^"<]*"|'[^'<]*'|[^'"<>])*)>/gi, '').replace(/<[/!]?[a-z][^<>]*>/gi, ''))
      .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // 조각 둘을 이어요. 태그·<style>·&문자; 한가운데에서 잘렸으면 무엇을 골랐든 사이에 아무것도 끼우지 않아요.
  function glue(out, v, sep, html) {
    if (html) {
      const at = openTag(out);
      if (at >= 0) {
        if (/^\s*<[/a-z!]/i.test(v)) { out = out.slice(0, at); }            // 태그의 뒷부분이 원본 DB에서 사라진 경우: 남은 반쪽이 다음 조각을 삼키지 않게 버려요
        else { return out + (/(?:[^=\s]["']|<[a-z][a-z0-9]*)$/i.test(out.slice(-20)) && /^[a-z-]+=["']/i.test(v) ? ' ' : '') + v; }   // 저장할 때 다듬어져 사라진 띄어쓰기
      } else if (openStyle(out)) {
        return out + (/^\s*<(?!\/style)[a-z!]/i.test(v) ? '</style>\n' : '') + v;
      }
    }
    if (sep === 'none') { return out.replace(/\ufffd+$/, '') + v.replace(/^\ufffd+/, ''); }      // 바이트 단위로 잘려 반쪽만 남은 글자
    if (cutEntity(out, v)) { return out + v; }
    if (!html) { return out + (sep === 'rule' ? '\n\n――――――――――\n\n' : '\n') + v; }
    return out + (sep === 'rule' ? '\n<hr>\n' : />\s*$/.test(out.slice(-200)) ? '\n' : '<br>\n') + v;
  }

  // 조각 = { v, own }. own은 원래 본문 칸. 글 옵션에 HTML 표시가 없어도 내용에 태그가 있으면 HTML로 봐요 (옵션 없이 HTML을 그대로 출력하는 스킨이 많아요).
  function joinBody(parts, sep, ownHtml) {
    const groups = [];                 // 나뉜 조각끼리 먼저 이은 뒤에 고쳐야, 잘린 자리에 걸친 \" 나 &lt; 도 되돌아와요
    for (const p of parts) {
      const last = groups[groups.length - 1];
      if (last && last.own === p.own) { last.list.push(p.v); } else { groups.push({ own: p.own, list: [p.v] }); }
    }
    for (const g of groups) {
      const tags = looksHtml(g.list.join(''));
      g.v = repairHtml(g.list.reduce((out, v) => glue(out, v, sep, tags)));
      g.html = looksHtml(g.v) || (g.own && ownHtml);
    }
    const html = groups.some(g => g.html);
    return { body: groups.map(g => (html && !g.html ? textToHtml(g.v) : g.v)).reduce((out, v) => glue(out, v, sep, html)).trim(), html };
  }

  // 이 게시판 글에서 값이 있는 여분 필드와 예시 값(서로 다른 값 3개)
  function sources(board) {
    return board.extras.map(key => {
      const values = board.posts.map(p => val(p, key).trim()).filter(Boolean);
      return { key, values, tagged: values.some(hasHtml), samples: [...new Set(values)].slice(0, 3) };
    });
  }
  // 기본 항목 줄(제목·본문 …). 값이 하나도 없는 항목은 빼요.
  function baseSources(board) {
    return BASE.map(([key, label, to]) => {
      const values = board.posts.map(p => val(p, key).trim()).filter(Boolean);
      return { key, label, to, values, tagged: values.some(hasHtml) || (key === 'body' && board.posts.some(p => p.html)), samples: [...new Set(values)].slice(0, 3) };
    }).filter(s => s.values.length);
  }

  function guess(src, skin) {
    const v = src.values, all = re => v.length > 0 && v.every(x => re.test(x));
    const long = v.some(x => x.length > 50 || x.includes('\n')), short = v.every(x => x.length <= 20);
    const to = t => ({ to: t });
    if (IMAGE_KEY.test(src.key)) { return to(/사용 안 함$/.test(src.key) ? 'ignore' : skin === 'board' ? 'images' : 'thumb'); }
    if (src.key === 'wr_img' || src.key === 'wr_url') { return all(IMAGE) || all(IMAGE_PATH) ? to(skin === 'board' ? 'images' : 'thumb') : { to: 'ignore', optional: true }; }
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

  const claims = m => (m.to === 'split' ? [m.left, m.right] : [m.to]).filter(t => t !== 'append' && t !== 'ignore' && t !== 'body' && t !== 'images');   // 본문은 여러 필드를 이어 붙일 수 있어요

  // 필드마다 한 번만 쓰이게, 먼저 나온 필드가 가져가요. "@ 나누기"가 GM을 채우면, 이름만 있는 짧은 필드는 라이터로 추천해요.
  function suggest(board, skin) {
    // ca_name·wr_1~10 말고 원본에만 있는 컬럼(optional)은 추측하지 않고 무시로 두고, 화면에서는 접어서 보여줘요.
    const taken = new Set(), guesses = sources(board).map(src => ({ src, g: BODY_PART.test(src.key) ? { to: 'body' } : IMAGE_KEY.test(src.key) || /^(ca_name|wr_\d+|wr_img|wr_url)$/.test(src.key) ? guess(src, skin) : { to: 'ignore', optional: true } }));
    // 비밀글 스킨은 wr_secret에 글 비밀번호를 그대로 적어 둬요. 켬/끔 표시(0·1)로만 쓰는 스킨이면 추천하지 않아요.
    const secret = guesses.find(x => x.src.key === 'wr_secret');
    if (skin === 'trpg' && secret && board.posts.some(p => p.secret) && !secret.src.values.every(v => FLAG.test(v))) { secret.g = { to: 'password' }; }
    const order = x => { const n = BODY_PART.exec(x.src.key); return n ? +n[1] : Infinity; };      // 본문 조각을 번호순으로 맨 앞에 (10이 2보다 뒤)
    guesses.sort((a, b) => (order(a) === order(b) ? 0 : order(a) - order(b)));
    // 이미지 종류가 여럿이면 썸네일·표지라고 적힌 것이 썸네일 자리를 먼저 가져가요.
    const cover = guesses.find(x => x.g.to === 'thumb' && IMAGE_KEY.test(x.src.key) && /thumb|cover|main|썸네일|표지|대표/i.test(x.src.key));
    if (cover) { guesses.forEach(x => { if (x !== cover && x.g.to === 'thumb') { x.g = { to: IMAGE_KEY.test(x.src.key) ? 'images' : 'append' }; } }); }
    const gmBySplit = guesses.some(x => x.g.to === 'split' && x.g.left === 'gm');   // ponytail: 추측은 ca_name·wr_n만, 나머지는 사용자가 직접
    const base = baseSources(board).map(s => ({ key: s.key, label: s.label, samples: s.samples, tagged: s.tagged, text: s.tagged, left: 'ignore', right: 'append', to: s.to, base: true }));
    // TRPG 옛 스킨은 제목 칸에 시나리오 명 또는 "캠페인@이 부의 제목"을 같이 써요. 제목이 하나라도 "@" 꼴이면 앞=캠페인 명, 뒤=제목으로 추천해요. 글마다 따로 판단해서 @ 없는 글은 통째로 제목이에요 (캠페인이 일부여도 돼요).
    const titleRow = base.find(m => m.key === 'title');
    if (skin === 'trpg' && titleRow && board.posts.some(p => /^[^@\n]{1,80}@./.test(p.title))) { Object.assign(titleRow, { to: 'split', left: 'campaign', right: 'title' }); }
    base.forEach(m => claims(m).forEach(c => taken.add(c)));
    const maps = base.concat(guesses.map(({ src, g }) => {
      const m = { key: src.key, label: LABEL[src.key] || src.key, samples: src.samples, tagged: src.tagged, text: src.tagged, left: 'ignore', right: 'append', ...g };
      if (gmBySplit && m.to === 'gm') { m.to = 'writer'; }
      if (claims(m).some(c => taken.has(c))) { m.to = IMAGE_KEY.test(m.key) ? 'images' : /^wr_(img|url)$/.test(m.key) ? 'ignore' : 'append'; }
      claims(m).forEach(c => taken.add(c));
      return m;
    }));
const pieces = guesses.filter(x => BODY_PART.test(x.src.key)).map(x => x.src.key);
    maps.bodySep = 'auto';
    maps.chunk = chunkSize(board.posts.map(p => pieces.map(k => val(p, k)).filter(Boolean)));
    maps.bodyText = false;             // 본문도 태그를 빼고 글자만 가져올지
    return maps;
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

  // maps.bodySep: 본문 조각 사이에 넣을 것 (BODY_SEPS, 기본 자동)
  // 글 하나에 매칭을 적용 → 서버로 보낼 meta(스킨 필드)와 append(본문 아래에 붙일 항목)
  function apply(post, maps) {
    const meta = {}, append = [], images = [];
    let own = false, parts = [];
    // 기본 항목 매칭이 있으면 제목·본문·날짜·조회수는 매칭대로(비운 항목은 빈 값), 없으면 원본 그대로 써요.
    const core = maps.some(m => m.base) ? { title: '', body: '', created: '', updated: '', hit: 0 } : null;
    const put = (to, v, label) => {
      if (!v || to === 'ignore') { return; }
      if (to === 'append') { append.push({ label, value: v }); return; }
      if (to === 'body') { parts.push({ v, own }); return; }
      if (to === 'images' || to === 'thumb') {        // 여러 장이면 첫 장만 썸네일, 나머지는 본문으로
        const urls = v.split(/\s*\n\s*/).filter(Boolean);
        if (to === 'thumb' && !meta.thumb) { meta.thumb = urls.shift(); }
        images.push(...urls);
        return;
      }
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
      const raw = val(post, m.key), v = m.text && m.tagged && m.to !== 'body' ? htmlToText(raw) : raw.trim(), label = m.label || m.key;
      own = !!m.base && m.key === 'body';
      if (m.to === 'body') { if (v) { parts.push({ v: raw, own }); } continue; }      // 잘린 자리의 공백도 본문이라 다듬지 않아요
      if (m.to !== 'split') { put(m.to, v, label); continue; }
      const sep = m.sep || '@', s = splitAt(v, sep, m.base && m.key === 'title');
      put(m.left, s.left, `${label} (${sep} 앞)`);
      put(m.right, s.right, `${label} (${sep} 뒤)`);
    }
    if (core && parts.length) {
      parts = dropCopy(parts);
      const sep = maps.bodySep === 'auto' ? autoSep(parts.filter(x => !x.own).map(x => x.v), maps.chunk) : maps.bodySep || 'line';
      const joined = joinBody(parts, sep, post.html);
      core.body = joined.body; core.html = joined.html;
      if (maps.bodyText && core.html) { core.body = htmlToText(core.body); core.html = false; }
    }
    // 제목 자리가 비는 글(예: 제목→캠페인 명으로 매칭했는데 실제 제목 칸 wr_4가 빈 글)은 캠페인이 아니라 일반 시나리오예요: 캠페인 명을 제목으로 돌려요.
    if (core && !core.title && meta.campaign) { core.title = meta.campaign; delete meta.campaign; }
    return { meta, append, core, images, parts: parts.length };
  }

  return { FIELDS, CORE, NAMES, BODY_SEPS, BODY_PART, IMAGE_KEY, looksHtml, htmlToText, textToHtml, sources, suggest, apply, splitAt, val };
})();
if (typeof module !== 'undefined') { module.exports = G5Map; }
