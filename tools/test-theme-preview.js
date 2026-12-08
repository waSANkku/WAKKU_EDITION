'use strict';
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const site = fs.readFileSync('assets/site.js', 'utf8');
const prefix = site.slice(site.indexOf('  const src ='), site.indexOf('  // 배경 색감'));
function previewPage(url, draft) {
  let click, destination;
  const location = new URL(url); location.assign = value => { destination = value; };
  const window = {};
  const context = vm.createContext({ URL, window, parent: { WakkuStudioPreview: source => source === window ? { draft, builtin:null } : null }, location,
    document: { currentScript:{src:'https://site.test/sub/assets/site.js'}, addEventListener: (_name, fn) => { click = fn; } } });
  vm.runInContext(prefix, context);
  return { window, click(href, target = '') {
    const e = { target:{closest:()=>({href, target})}, preventDefault(){this.prevented=true;}, stopImmediatePropagation(){} };
    click(e); return {destination, prevented:e.prevented};
  } };
}
const draft = { bg:{color:'#123456'}, colors:{}, fx:[], page:{bannerStyle:'glass',scrollStyle:'stripe'}, layers:[] };
let page = previewPage('https://site.test/sub/board/?board=one', draft);
assert.equal(page.window.WakkuStudioDraft, draft);
assert.equal(page.window.WakkuThemeLock, true);
assert.equal(page.click('https://site.test/sub/').destination, 'https://site.test/sub/themes/custom/index.html?edit=1&studio=1');
page = previewPage('https://site.test/sub/themes/custom/index.html?edit=1&studio=1', draft);
assert.equal(page.click('https://site.test/sub/guestbook/?guestbook=test', '_top').destination, 'https://site.test/sub/guestbook/?guestbook=test&studio=1');
assert.equal(page.click('https://other.test/image').prevented, true);
assert.equal(page.click('https://site.test/sub/admin/').prevented, true);
// Render CSS with the real theme runtime, including a stale saved theme arriving later.
let styles;
const element = () => ({style:{}, append(){}, remove(){}});
const document = {currentScript:{src:'https://site.test/sub/assets/theme.js'}, documentElement:{classList:{toggle(){}},style:{setProperty(){}}}, head:{appendChild(e){styles=e;return e;}}, body:{prepend(){}}, createElement:element, querySelector:()=>null};
const window = { WakkuRoot:new URL('https://site.test/sub/') };
const context = vm.createContext({document,window,parent:{WakkuStudioPreview:()=>({draft})},URL,location:new URL('https://site.test/sub/board/'),addEventListener(){},cancelAnimationFrame(){},matchMedia:()=>({matches:false})});
vm.runInContext(fs.readFileSync('assets/theme.js','utf8'),context);
window.WakkuTheme.apply({bg:{color:'#ff0000'},colors:{},fx:[],page:{}});
assert.match(styles.textContent, /backdrop-filter:blur\(18px\)/);
assert.match(styles.textContent, /repeating-linear-gradient/);
draft.page = {bannerStyle:'card', bannerColumns:3, bannerImageHeight:80, bannerBg:'#aabbcc', scrollStyle:'round', scrollWidth:12};
window.WakkuTheme.apply(null);
assert.match(styles.textContent, /--bp-img-maxh:80px/);
assert.match(styles.textContent, /background:#aabbcc/);
assert.match(styles.textContent, /width:12px/);
console.log('PASS: draft navigation, subfolder home, target containment, stale theme isolation, banner/scroll CSS');
