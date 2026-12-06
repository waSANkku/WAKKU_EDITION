'use strict';
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const source = fs.readFileSync('admin/theme.js', 'utf8');
const handler = source.slice(source.indexOf('let layerClipboard ='), source.indexOf("addEventListener('keydown', layerClipboardKey);"));
const context = vm.createContext({ assert });
vm.runInContext(`
const clone = x => JSON.parse(JSON.stringify(x)); let next = 0;
const uid = () => 'new' + ++next;
const notice = () => {}, push = () => {}, selectLayer = id => { S.sel = id; };
const S = {draft:{layers:[{id:'group',type:'group',name:'Group',d:{x:1,y:2}}, {id:'child',parent:'group',d:{x:3,y:4}}]}, sel:'group'};
${handler}
const event = key => ({key,ctrlKey:true,target:{closest:()=>false},preventDefault(){this.prevented=true;}});
layerClipboardKey(event('c')); layerClipboardKey(event('v'));
assert.equal(S.draft.layers.length,4);
assert.equal(S.draft.layers[3].parent,S.draft.layers[2].id);
assert.equal(S.draft.layers[2].d.x,3);
assert.equal(S.draft.layers[3].d.x,3);
S.draft.layers[2].d.x=99; layerClipboardKey(event('v'));
assert.equal(S.draft.layers[4].d.x,3);
const input = event('v'); input.target.closest=()=>true; layerClipboardKey(input);
assert.equal(S.draft.layers.length,6);
`, context);
console.log('PASS: group copy, independent IDs, repeated paste, text input protection');
