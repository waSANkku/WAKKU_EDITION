// 본문을 나눠 저장하고 이미지를 서브 표에 둔 에디션 검사: node tools/test-import-edition.js
const assert = require('assert'), G = require('../admin/g5parse.js'), M = require('../admin/import-map.js');
const board = posts => ({ extras: Object.keys(posts[0].extra), posts: posts.map(p => ({ title: 't', body: '', html: false, secret: false, created: '2024-01-01 00:00:00', extra: {}, ...p })) });
const run = (b, skin = 'trpg', set) => { const m = M.suggest(b, skin); if (set) { set(m); } return { m, out: b.posts.map(p => M.apply(p, m)) }; };
const byBytes = (s, n) => { const out = []; let cur = '', k = 0; for (const c of s) { const l = Buffer.byteLength(c); if (k + l > n) { out.push(cur); cur = ''; k = 0; } cur += c; k += l; } return out.concat(cur); };
const parts = list => Object.fromEntries(list.map((v, i) => [`wr_${i + 1}_txt`, v]));
const log = '<style>.a{color:red}</style>' + Array.from({ length: 3000 }, (_, i) => `<p class="a" style="color:#333"><b>이름${i}</b> 대사 &amp; ${'가나 x'.repeat(i % 7)}</p>`).join('');
const joined = (s, n = 65535) => run(board([{ extra: parts(byBytes(s, n)) }])).out[0].core;

// 바이트 단위로 잘린 로그, 본문에 통째로 든 이미지, \" 가 붙었거나 태그가 &lt; 로 바뀐 로그 모두 원본과 같아야 해요.
const big = '<div>가<img src="data:image/png;base64,' + 'iVBORw0KGgo'.repeat(30000) + '">끝</div>';
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
for (const [src, want] of [[log, log], [big, big], [log.replace(/"/g, '\\"'), log], [esc(log), log]]) { for (const n of [65535, 20011]) { assert.ok(joined(src, n).body === want); assert.strictEqual(joined(src, n).html, true); } }
// 일부러 나눈 조각은 줄바꿈으로 이어요.
assert.strictEqual(joined('').body, '');
assert.strictEqual(run(board([{ extra: { wr_1_txt: '첫째', wr_2_txt: '둘째' } }])).out[0].core.body, '첫째\n둘째');
// 긴 로그와 짧은 글이 섞인 게시판: 글마다 따로 판단해요. 두 칸짜리 긴 로그도 같은 칸 크기로 알아봐요.
const mix = [log, log.slice(0, 30000)].map(s => ({ extra: parts(byBytes(s, 20011)) })).concat([{ extra: { wr_1_txt: '첫째', wr_2_txt: '둘째' } }]);
assert.deepStrictEqual(run(board(mix)).out.map((o, i) => o.core.body === [log, log.slice(0, 30000), '첫째\n둘째'][i].trim()), [true, true, true]);
// DB에서 꼬리가 잘려 나간 조각이 다음 조각을 삼키지 않아요.
assert.strictEqual(run(board([{ extra: { wr_1_txt: '<p>가</p><div cla', wr_2_txt: '<p>나</p>' } }])).out[0].core.body, '<p>가</p>\n<p>나</p>');
assert.ok(run(board([{ extra: { wr_1_txt: '<style>.a{color:', wr_2_txt: '<p>나</p>' } }])).out[0].core.body.includes('</style>\n<p>나</p>'));

// 개요: 기본은 태그를 빼고 줄바꿈은 지켜요. 끄면 원본 그대로.
const syn = '<p>첫 줄</p>\n<p style="x">둘째 &amp; <b>굵게</b><br>셋째</p>';
const b = board([{ body: '<p>본문</p>', extra: { wr_5: syn + ' '.repeat(60) } }]);
assert.strictEqual(run(b).out[0].meta.synopsis, '첫 줄\n둘째 & 굵게\n셋째');
assert.ok(run(b, 'trpg', m => { m.find(x => x.key === 'wr_5').text = false; }).out[0].meta.synopsis.startsWith('<p>첫 줄'));
assert.deepStrictEqual((({ body, html }) => [body, html])(run(b, 'trpg', m => { m.bodyText = true; }).out[0].core), ['본문', false]);
assert.strictEqual(M.htmlToText('<style>p{a:b}</style>a < b <본문><br />\n끝'), 'a < b <본문>\n끝');

// 이미지 서브 표
const sql = "CREATE TABLE `g5_board` (`bo_table` varchar(20), `bo_subject` varchar(20), `bo_skin` varchar(20));\nINSERT INTO `g5_board` VALUES ('log','로그','trpg');\n"
  + "CREATE TABLE `g5_write_log` (`wr_id` int, `wr_is_comment` int, `wr_parent` int, `wr_subject` text, `wr_content` text);\nINSERT INTO `g5_write_log` VALUES (1,0,1,'a','b'),(2,1,1,'','댓글'),(3,0,3,'c','d');\n"
  + "CREATE TABLE `g5_board_image` (`id` int, `bo_table` varchar(20), `wr_id` int, `image_type` varchar(9), `image_url` text, `wr_type` varchar(9), `img_use` int, `file_order` int);\n"
  + "INSERT INTO `g5_board_image` VALUES (1,'log',1,'body','/data/file/log/b.png','UPLOAD',1,2),(2,'log',1,'body','https://i.imgur.com/a.png','URL',1,1),(3,'log',1,'thumb','t.png','UPLOAD',1,0),(4,'log',2,'body','x.png','UPLOAD',1,0),(5,'log',3,'body','off.png','UPLOAD',0,0),(6,'etc',1,'body','y.png','UPLOAD',1,0);\n";
const a = G.analyze(G.parse(sql)), w = a.boards[0], r = run(w);
assert.deepStrictEqual([w.images, w.imagesLost, a.unknown.length], [4, 1, 0]);
assert.strictEqual(r.out[0].meta.thumb, 't.png');
assert.deepStrictEqual(r.out[0].images, ['https://i.imgur.com/a.png', '/data/file/log/b.png']);
assert.deepStrictEqual(r.out[1].images, []);
assert.deepStrictEqual(run(w, 'board').out[0].images.length, 3);
// 반쪽 글자가 섞인 UTF-8은 EUC-KR로 읽지 않아요.
const half = Buffer.concat([Buffer.from('가나다라마바사'), Buffer.from([0xeb, 0x8b]), Buffer.from("','가나다")]);
assert.strictEqual(G.decode(half).encoding, 'UTF-8');
assert.strictEqual(G.decode(Buffer.from([0xb0, 0xa1, 0xb3, 0xaa])).text, '가나');
console.log('OK');
