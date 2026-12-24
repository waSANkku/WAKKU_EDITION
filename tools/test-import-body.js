// 가져오기의 본문 합치기 검사: node tools/test-import-body.js
const assert = require('assert'), M = require('../admin/import-map.js');
const board = (posts, extras) => ({ extras, posts: posts.map(p => ({ title: 't', body: '', html: false, secret: false, created: '2024-01-01 00:00:00', extra: {}, ...p })) });
const run = (b, skin = 'trpg') => { const m = M.suggest(b, skin); return { m, out: b.posts.map(p => M.apply(p, m)) }; };

// 기계적으로 자른 조각: 번호순, 사이에 아무것도 넣지 않고, 64KB에서 잘린 중복본은 빼요.
const log = '<style>.a{color:red}</style>' + '<p class="a">가나다</p>'.repeat(400), cut = [0, 1, 2].map(i => log.slice(i * 3000, i < 2 ? (i + 1) * 3000 : undefined));
let r = run(board([{ body: log.slice(0, 500), extra: { wr_10_txt: cut[2], wr_2_txt: cut[1], wr_1_txt: cut[0] } }], ['wr_10_txt', 'wr_2_txt', 'wr_1_txt']));
assert.strictEqual(r.m.bodySep, 'none');
assert.strictEqual(r.out[0].core.body, log);
assert.strictEqual(r.out[0].core.html, true);
// 옵션에 HTML 표시가 없어도 태그가 있으면 HTML, 태그가 없으면 일반 글
assert.strictEqual(run(board([{ body: '<p>본문</p>' }], [])).out[0].core.html, true);
assert.strictEqual(run(board([{ body: 'a < b <본문>' }], [])).out[0].core.html, false);
// 일반 글 + HTML 조각: 일반 글은 이스케이프해서 합쳐요.
assert.strictEqual(run(board([{ body: 'a < b', extra: { wr_1_txt: '<b>c</b>' } }], ['wr_1_txt'])).out[0].core.body, 'a &lt; b<br>\n<b>c</b>');
// 비밀번호: TRPG의 비밀글에서만, 켬/끔 표시가 아닐 때만 추천해요.
const pw = v => run(board([{ body: 'x', secret: true, extra: { wr_secret: v } }], ['wr_secret'])).out[0].meta.password;
assert.strictEqual(pw('test-pw'), 'test-pw');
assert.strictEqual(pw('1'), undefined);
console.log('OK');
