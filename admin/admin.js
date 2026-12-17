'use strict';
const $ = id => document.getElementById(id);
let csrf='', model=null, contentPage=1, pagesData=[], homeBanners=[];
const notice=(text,bad=false)=>{ clearTimeout(notice.timer);$('status').textContent=text; $('status').className=bad?'status error':'status';if(text && !bad)notice.timer=setTimeout(()=>{$('status').textContent='';},4500); };
const RANGE_KEYS=['hue','sat','bri','op','star','starn','planet','comet'];
const COLOR_KEYS=['pt','pt2','ink','bgc','pa','pbg','pnk','pl1','pl2','pl3'];
// 닷홈 무료 호스팅처럼 요청 크기를 작게 막는 곳 대응: 큰 JSON은 gzip+base64로 바꿔 upload_chunk로 나눠 올리고,
// 실제 요청에는 {__upload, __gz}만 실어요. 서버 json_body()가 알아서 합쳐 풀어요. (관리자 요청만, 작은 요청은 그대로)
const BIG_JSON = 192 * 1024;
const b64Of = b => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
async function packBigJson(text, sendChunk) {
  let bytes = new TextEncoder().encode(text), gz = false;
  if (typeof CompressionStream === 'function') {
    bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); gz = true;
  }
  const b64 = b64Of(bytes);
  const up = Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16).padStart(2, '0')).join('');
  for (let i = 0, n = Math.ceil(b64.length / BIG_JSON); i < n; i++) await sendChunk({ up, i, data: b64.slice(i * BIG_JSON, (i + 1) * BIG_JSON) }, i, n);
  return JSON.stringify({ __upload: up, __gz: gz });
}
async function api(route,data,query='') {
  let body=data===undefined?undefined:JSON.stringify(data);
  if(body!==undefined&&route!=='upload_chunk'&&body.length>BIG_JSON) body=await packBigJson(body,c=>api('upload_chunk',c));
  const res=await fetch('../api/index.php?r='+route+query,{method:data===undefined?'GET':'POST',credentials:'same-origin',headers:data===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':csrf},body});
  let out; try {out=await res.json();} catch {throw new Error('서버 응답을 확인할 수 없어요. 새로고침해 주세요.');}
  if(!out.success) throw new Error(out.error); return out;
}
function node(tag,text,cls) {const n=document.createElement(tag); if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function action(text,fn) {const b=node('button',text);b.type='button';if(text==='삭제')b.className='danger';b.onclick=()=>run(fn);return b;}
function link(text,href) {const a=node('a',text,'action');a.href=href;return a;}
async function run(fn) {try{await fn();}catch(e){notice(e.message || '연결에 실패했어요. 다시 시도해 주세요.',true);}}
function values(form) {const v=Object.fromEntries(new FormData(form));form.querySelectorAll('[type=checkbox]').forEach(c=>v[c.name]=c.checked);return v;}
function fill(id,data) {const f=$(id);f.reset();if(id==='board-form')syncBoardSkins(data.skin,data.type);for(const [k,v]of Object.entries(data)){const e=f.elements.namedItem(k);if(e){if(e.type==='checkbox')e.checked=!!Number(v);else e.value=v;}}if(id==='board-form'){syncBoardSkins();syncBoardPolicies();}f.hidden=false;f.querySelector('input:not([type=hidden])')?.focus();}
function syncBoardSkins(selected, type) {
  const f=$('board-form').elements;
  const current=selected || f.skin.value || 'default';
  const skins=model?.skins || {};
  const options=Object.entries(skins).filter(([,skin])=>!skin.type || skin.type===(type || f.type.value))
    .map(([id,skin])=>new Option(skin.label,id));
  if(!Object.hasOwn(skins,current) && current!=='default') options.push(new Option(current+' (폴더 없음)',current));
  f.skin.replaceChildren(...(options.length ? options : [new Option('기본','default')]));
  f.skin.value=options.some(option=>option.value===current) ? current : 'default';
}
function syncBoardPolicies() {
  const f=$('board-form').elements, type=f.type.value, skin=f.skin.value || 'default';
  const wp=f.write_policy, optM=wp.querySelector('option[value=member]'), optP=wp.querySelector('option[value=public]');
  const allowPublic=type==='guestbook';
  const allowMember=type==='guestbook' || (type==='board' && (skin==='default' || skin==='compact'));
  if(optP) optP.disabled=!allowPublic;
  if(optM) optM.disabled=!allowMember;
  if(wp.value==='public' && !allowPublic) wp.value='admin';
  if(wp.value==='member' && !allowMember) wp.value='admin';
  const authorField=$('board-author-style-field');
  if(authorField) authorField.hidden=type==='calendar';
  if(f.author_style && !f.author_style.value) f.author_style.value='blog';
}
// INTRO body is owner-authored HTML: CodeMirror + sandboxed live preview styled like the public INTRO page.
const INTRO_HEAD='<meta charset="utf-8"><base target="_blank"><link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"><style>html{background:#f5f7fc;color:#10162e;font:16px/1.85 "Pretendard Variable",Pretendard,sans-serif;overflow-wrap:anywhere}body{margin:18px 22px}a{color:#1d4ed8}img{max-width:100%;height:auto}</style>';
const introHtml=b=>/<[a-z!\/]/i.test(b)?b:b.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/\n/g,'<br>\n');   // legacy plain-text intro
// Same editor as board posts (RICH = Quill toolbar, HTML = CodeMirror + live preview), minus the PDF kind.
const intro={kind:'rich',rich:null,code:null,richHtml:'',html:'',timer:0,started:false};
function introPreview(){$('intro-preview').srcdoc=INTRO_HEAD+intro.html;}
function introView(m){$('intro-split').className='ed-split mode-'+m;$('intro-seg').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.mode===m));intro.code?.refresh();}
// 파비콘·커서·관리자 아바타·링크 썸네일: 자르기·회전·자동 축소 후 미리보기만 띄우고, 변경사항 저장 시 업로드·기존 파일 정리를 함께 처리해요.
const SITE_UPLOAD_KEYS=['favicon','cursor','admin_avatar','og_image'];
const SITE_UPLOAD_OPTS={
  admin_avatar:{title:'관리자 프로필 이미지 편집',aspect:1,maxDim:256,maxBytes:400*1024,format:'auto',allowOriginalGif:true},
  og_image:{title:'링크 썸네일 (OG) 편집',aspect:1200/630,outWidth:1200,outHeight:630,maxBytes:600*1024,format:'image/jpeg'},
  favicon:{title:'파비콘 편집',aspect:1,maxDim:128,maxBytes:200*1024,format:'image/png'},
  cursor:{title:'마우스 커서 편집',aspect:1,maxDim:64,maxBytes:100*1024,format:'image/png',allowOriginalGif:true}
};
const pendingSiteFiles={},pendingSiteRaw={},pendingSiteUrls={};
function revokePendingSite(k){
  if(pendingSiteUrls[k]){URL.revokeObjectURL(pendingSiteUrls[k]);delete pendingSiteUrls[k];}
  delete pendingSiteFiles[k];delete pendingSiteRaw[k];
}
function upState(k, displayName){
  const pending=pendingSiteFiles[k];
  const v=$('site-form').elements[k].value;
  const shown=pending?`${pending.name} (${window.NHImageCrop?NHImageCrop.formatBytes(pending.size):''})`:(v?(displayName||v.split('/').pop()):'');
  const name=document.querySelector(`[data-up-name=${k}]`);
  name.textContent=shown;
  name.title=shown;
  name.parentElement.hidden=!shown;
  document.querySelector(`[data-up-state=${k}]`).hidden=!!shown;
  const im=document.querySelector(`[data-up-prev=${k}]`),x=document.querySelector(`[data-up-clear=${k}]`),ed=document.querySelector(`[data-up-edit=${k}]`);
  im.hidden=x.hidden=!shown;
  if(ed)ed.hidden=!pending;
  if(pending)im.src=pendingSiteUrls[k];
  else if(v)im.src='../'+v;
  else im.removeAttribute('src');
}
async function pickSiteImage(k, f){
  try{
    const edited=window.NHImageCrop?await NHImageCrop.open(f,SITE_UPLOAD_OPTS[k]):f;
    if(!edited)return;
    if(pendingSiteUrls[k])URL.revokeObjectURL(pendingSiteUrls[k]);
    if(!pendingSiteRaw[k])pendingSiteRaw[k]=f;
    pendingSiteFiles[k]=edited;
    pendingSiteUrls[k]=URL.createObjectURL(edited);
    upState(k);notice('편집했어요. 변경사항 저장을 눌러 적용하세요.');
  }catch(e){notice(e.message||'이미지를 처리하지 못했어요.',true);}
}
document.querySelectorAll('[data-up]').forEach(inp=>inp.onchange=async()=>{
  const k=inp.dataset.up,f=inp.files[0];inp.value='';if(!f)return;
  delete pendingSiteRaw[k];
  await pickSiteImage(k,f);
});
document.querySelectorAll('[data-up-edit]').forEach(b=>b.onclick=async()=>{
  const k=b.dataset.upEdit,src=pendingSiteRaw[k]||pendingSiteFiles[k];
  if(src)await pickSiteImage(k,src);
});
document.querySelectorAll('[data-up-clear]').forEach(b=>b.onclick=()=>{
  const k=b.dataset.upClear;
  revokePendingSite(k);
  $('site-form').elements[k].value='';
  upState(k);
});
async function introImage(){   // RICH toolbar "image": choose -> shrink -> upload -> url
  const [f]=await NHFilePicker.choose('image/*',false);if(!f)return null;
  notice('이미지를 올리는 중…');
  try{
    const ready=window.NHImageCrop?await NHImageCrop.shrink(f,{maxDim:1920,maxBytes:1.8*1024*1024,format:'auto'}):f;
    const fd=new FormData();fd.append('file',ready,ready.name);
    const res=await fetch('../api/index.php?r=upload',{method:'POST',credentials:'same-origin',headers:{'X-CSRF-Token':csrf},body:fd}),out=await res.json();
    if(!out.success)throw new Error(out.error);notice('이미지를 넣었어요.');return out.data.url;
  }catch(e){notice(e.message||'업로드에 실패했어요.',true);return null;}
}
async function introKind(k){
  if(intro.switching)return;
  intro.switching=true;
  try{
  if(intro.kind==='rich'&&intro.rich&&intro.dirty){intro.html=intro.rich.isEmpty()?'':intro.rich.getHTML();intro.richHtml=intro.html;intro.dirty=false;}
  intro.kind=k;
  $('intro-rich-panel').hidden=k!=='rich';$('intro-html-panel').hidden=k!=='html';
  $('intro-kinds').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.kind===k));
  if(k==='rich'&&!intro.rich){
    try{
      intro.rich=await NHRich.create($('intro-rich'),{html:intro.richHtml,pickImage:introImage});
      intro.rich.quill.on('text-change',(_d,_o,s)=>{if(s==='user')intro.dirty=true;});
      $('intro-rich').querySelector('.ed-loading')?.remove();
      $('intro-rich').append(NHResize.attach(intro.rich.quill.container,{min:260,key:'nhEdRich'}));
    }catch{$('intro-rich').textContent='에디터를 불러오지 못했어요. 네트워크를 확인하거나 HTML 탭을 쓰세요.';}
  }
  if(k==='html'&&!intro.code){
    $('intro-code').replaceChildren(node('div','코드 에디터를 불러오는 중…','ed-loading'));
    try{
      intro.code=await NHCode.create($('intro-code'),{value:intro.html,onChange:v=>{intro.html=v;clearTimeout(intro.timer);intro.timer=setTimeout(introPreview,350);}});
      $('intro-code').querySelector('.ed-loading')?.remove();introPreview();introView('split');
    }catch{$('intro-code').textContent='코드 에디터를 불러오지 못했어요. 네트워크를 확인해 주세요.';}
  }
  if(k==='rich'&&intro.rich&&intro.richHtml!==intro.html){intro.rich.quill.clipboard.dangerouslyPasteHTML(intro.html);intro.rich.quill.history.clear();intro.richHtml=intro.html;intro.dirty=false;}
  if(k==='html'){if(intro.code&&intro.code.getValue()!==intro.html)intro.code.setValue(intro.html);intro.code?.refresh();clearTimeout(intro.timer);introPreview();}
  }finally{intro.switching=false;}
}
function introStart(saved){
  intro.started=true;
  const kind=saved.kind||(saved.body?'html':'rich');   // intros saved before the editor change are HTML
  intro.richHtml=intro.html=introHtml(saved.body||'');intro.dirty=false;
  $('intro-kinds').replaceChildren(...[['rich','RICH'],['html','HTML']].map(([k,label])=>{const b=node('button',label,'ed-kind');b.type='button';b.dataset.kind=k;b.onclick=()=>run(()=>introKind(k));return b;}));
  $('intro-seg').replaceChildren(...[['code','CODE'],['split','SPLIT'],['prev','PREVIEW']].map(([m,label])=>{const b=node('button',label);b.type='button';b.dataset.mode=m;b.onclick=()=>introView(m);return b;}));
  introView('split');run(()=>introKind(kind));
}
function introSync(){   // copy the active editor into the hidden fields before the form is read
  if(intro.switching)throw new Error('에디터가 준비된 뒤 저장해 주세요.');
  const f=$('intro-form').elements;f.kind.value=intro.kind;
  f.body.value=intro.kind==='rich'?(intro.rich?(intro.rich.isEmpty()?'':intro.rich.getHTML()):intro.richHtml):intro.html;
}
const queryKey=type=>type==='board'?'board':type==='calendar'?'calendar':type==='album'?'album':'book';
const TYPE_NAMES={board:'게시판',calendar:'캘린더',album:'앨범',guestbook:'방명록'};
const READ_NAMES={public:'전체 공개',member:'회원 공개',admin:'관리자 전용'};
const WRITE_NAMES={admin:'관리자 작성',member:'회원 작성',public:'누구나 작성'};
const AUTHOR_STYLE_NAMES={blog:'신버전 아바타형',classic:'구버전 간결형'};
const url=b=>`../${b.type}/?${queryKey(b.type)}=${encodeURIComponent(b.slug)}`;
function record(title,description,buttons) {const row=node('div',undefined,'record'),body=node('div');body.append(node('strong',title),node('p',description));const a=node('div',undefined,'actions');a.append(...buttons);row.append(body,a);return row;}
function renderExcerpt(){
  const f=$('excerpt-form'),chosen=new Set(model.site.excerpt_boards||[]),box=$('excerpt-boards');
  f.elements.on.checked=!!model.site.excerpt_on;box.disabled=!f.elements.on.checked;
  const rows=model.boards.filter(b=>b.type==='board').map(b=>{const l=node('label',undefined,'check switch'),c=node('input');c.type='checkbox';c.setAttribute('role','switch');c.value=b.slug;c.checked=chosen.has(b.slug);l.append(c,' '+b.title);return l;});
  box.replaceChildren(node('legend','사용할 게시판'),...(rows.length?rows:[node('p','게시판이 없어요.','hint')]));
}
$('excerpt-form').elements.on.onchange=e=>{$('excerpt-boards').disabled=!e.target.checked;};
$('excerpt-form').onsubmit=e=>{e.preventDefault();run(async()=>{const f=e.target;await api('excerpt_save',{on:f.elements.on.checked,boards:[...$('excerpt-boards').querySelectorAll('input:checked')].map(c=>c.value)});await refresh();notice('저장했어요.');});};
// 새 버전 팝업: 관리자 화면에 들어오면 한 번 띄워요. “나중에”를 누르면 그 버전은 다시 띄우지 않아요(바닥글 링크는 남아요).
function showUpdate(u){
  const d=$('update-dialog'),seen=(()=>{try{return localStorage.getItem('wakku-update-seen');}catch{return '';}})();
  if(!d||d.open||showUpdate.done||seen===u.version)return;
  showUpdate.done=true;
  $('update-current').textContent=model.version?'v'+model.version:'현재 버전';$('update-next').textContent='v'+u.version;
  $('update-notes').replaceChildren(...u.notes.map(n=>node('li',n)));$('update-notes').hidden=!u.notes.length;
  $('update-go').href=u.url;
  const remember=()=>{try{localStorage.setItem('wakku-update-seen',u.version);}catch{/* 저장 불가 */}};
  $('update-later').onclick=()=>{remember();d.close();};$('update-go').onclick=()=>d.close();
  d.addEventListener('cancel',remember,{once:true});
  d.showModal();
}
async function refresh() {
  model=(await api('manage')).data;
  $('app-version').textContent=model.version?'v'+model.version:'';
  $('app-update').hidden=!model.update;
  if(model.update){const a=$('app-update');a.href=model.update.url;a.title=model.update.notes.join('\n');a.textContent=`새 버전 v${model.update.version} 있어요 →`;showUpdate(model.update);}
  const home=(await api('home')).data;
  homeBanners=home.banners||[];
  if(!bannerNotice.started) startBannerNotice(home.banner_notice||{});
  for(const k of ['name','image_url','site_url']) $('own-banner-form').elements[k].value=home.own_banner?.[k]||'';
  $('own-banner-remove').hidden=!home.own_banner?.image_url;
  $('abanner-count').textContent=`배너 목록 (${home.banners.length})`;
  $('abanner-list').replaceChildren(...(home.banners.length?home.banners.map(b=>{const r=record(b.name,b.site_url,[link('열기',b.site_url),action('수정',()=>editBanner(b)),action('삭제',async()=>{if(confirm(`“${b.name}” 배너를 삭제할까요?`)){await api('banner_delete',{id:b.id});if($('abanner-form').elements.id.value===String(b.id))resetBannerForm();await refresh();notice('배너를 삭제했어요.');}})]);r.querySelectorAll('a.action').forEach(a=>{a.target='_blank';a.rel='noopener noreferrer';});if(b.is_neighbor)r.firstChild.querySelector('strong').append(node('span','이웃','badge'));if(b.has_new)r.firstChild.querySelector('strong').append(node('span','N','badge new'));const img=node('img');img.src=b.image_url;img.alt=b.name;img.loading='lazy';img.className='banner-thumb';r.prepend(img);return r;}):[node('p','등록된 배너가 없어요.','hint')]));
  pagesData=(await api('pages')).data.pages;renderPages();
  $('site-label').textContent=model.site.title;
  if(model.space_oddity===false)$('site-form').elements.home.querySelector('option[value=c]')?.remove();
  for(const k of SITE_UPLOAD_KEYS){revokePendingSite(k);if($('site-form').elements[k])$('site-form').elements[k].value='';}
  for(const [k,v]of Object.entries(model.site)) if($('site-form').elements[k]) $('site-form').elements[k].value=v;
  renderExcerpt();
  for(const k of SITE_UPLOAD_KEYS) upState(k);
  window.navPreviewLoad?.();
  $('board-list').replaceChildren(...model.boards.map(b=>record(b.title,`${TYPE_NAMES[b.type]||b.type} / ${b.slug} / ${+b.enabled?'공개':'비활성'} / ${READ_NAMES[b.read_policy||'public']||'전체 공개'} / ${WRITE_NAMES[b.write_policy||'admin']||'관리자 작성'} / ${model.skins?.[b.skin]?.label || b.skin}${b.type==='calendar'?'':` / ${AUTHOR_STYLE_NAMES[b.author_style||'blog']||'신버전 아바타형'}`}`,[link('열기',url(b)),...(b.type==='board'&&b.skin==='trpg'?[action('룰 관리',()=>boardRules(b))]:[]),...(model.skins?.[b.skin]?.manage_on_board?[link('게시판에서 관리',url(b))]:[action('글 관리',()=>{$('content-board').value=b.id;contentPage=1;location.hash='content';})]),action('수정',()=>{fill('board-form',b);$('board-form-title').textContent='공간 설정';$('board-form').elements.type.disabled=true;}),action('삭제',async()=>{if(confirm(`“${b.title}”을 삭제할까요? 글이 있는 공간은 삭제되지 않습니다.`)){await api('board_delete',{id:b.id});await refresh();notice('공간을 삭제했어요.');}})])));
  const targets=$('menu-form').elements.target; targets.replaceChildren(new Option('메인 화면','home'),new Option('묶음 (드롭다운)','group'),...pagesData.map(p=>new Option('페이지: '+p.title,'page:'+p.slug)),...model.boards.map(b=>new Option(b.title,'board:'+b.id)));
  const parents=$('menu-form').elements.parent_id; parents.replaceChildren(new Option('최상위 (상단 메뉴에 바로 표시)','0'),...model.menus.filter(m=>m.target==='group').map(m=>new Option('「'+m.label+'」 묶음 안','' +m.id)));
  const syncParent=()=>{const g=targets.value==='group';parents.disabled=g;if(g)parents.value='0';};
  targets.onchange=syncParent;
  // 묶음 아래에 하위 메뉴를 들여써서 보여줘요.
  const menuRows=[];for(const top of model.menus.filter(m=>!+m.parent_id)){menuRows.push([top,false]);if(top.target==='group')model.menus.filter(m=>+m.parent_id===+top.id).forEach(c=>menuRows.push([c,true]));}
  $('menu-list').replaceChildren(...menuRows.map(([m,child])=>record((child?'└ ':'')+m.label,`${m.target==='home'?'메인 화면':m.target==='group'?'묶음 (드롭다운)':model.boards.find(b=>'board:'+b.id===m.target)?.title || pagesData.find(p=>'page:'+p.slug===m.target)?.title || '삭제된 공간'} / 순서 ${m.position} / ${+m.visible?'표시':'숨김'}`,[action('수정',()=>{fill('menu-form',m);syncParent();}),action('삭제',async()=>{if(confirm('이 메뉴를 삭제할까요?')){await api('menu_delete',{id:m.id});await refresh();notice('메뉴를 삭제했어요.');}})])));
  const old=$('content-board').value;
  $('content-board').replaceChildren(...model.boards.map(b=>new Option(b.title,b.id)));
  if(model.boards.some(b=>String(b.id)===old)) $('content-board').value=old;
  if(typeof importClearList==='function')importClearList();   // 데이터 가져오기 · 공간 비우기 목록
  await renderKeys();
  await loadNeighbors(false).catch(()=>{});
  await window.loadMembers?.(true).catch(()=>{});
  await window.loadNotifications?.(true).catch(()=>{});
}
async function boardRules(b) {
  const host=$('board-rules');host.hidden=false;
  host.replaceChildren(node('p','룰 목록을 불러오는 중…','hint'));
  const box=await catManager(`&board=${encodeURIComponent(b.slug)}`,TRPG_CATS,()=>boardRules(b));
  box.prepend(node('h2',b.title+' · 룰 관리'));
  box.append(action('닫기',()=>{host.hidden=true;}));host.replaceChildren(box);
}
async function content() {
  const b=model.boards.find(b=>String(b.id)===$('content-board').value);
  $('content-list').replaceChildren();$('content-actions').replaceChildren();$('content-pages').replaceChildren();
  $('content-head').hidden=true;$('content-select-all').checked=false;$('content-select-all').indeterminate=false;$('content-select-all').disabled=true;
  if(!b)return;
  const skin=model.skins?.[b.skin];
  if(skin?.manage_on_board) {
    $('content-actions').append(link('게시판에서 관리',url(b)),link(skin.write_label,url(b)+'#/write'));
    return;
  }
  if(b.type==='calendar') {
    $('content-actions').append(link('캘린더 열기 · 일정 관리',url(b)));
    $('content-list').append(node('p','캘린더에서 월과 날짜를 선택해 일정을 등록·수정·삭제하세요. 반복 일정은 전체 시리즈에 적용됩니다.'));
    return;
  }
  const q=`&${queryKey(b.type)}=${encodeURIComponent(b.slug)}`;
  if(b.type==='album') {
    $('content-actions').append(link('앨범 열기 · 사진 올리기·수정·삭제',url(b)));
    $('content-list').append(await albumCategories(q));
    return;
  }
  $('content-head').hidden=false;
  $('content-actions').append(link('공개 화면 열기',url(b)));
  if(b.type==='board') $('content-actions').append(link('새 글 작성',url(b)+'#/write'));
  else $('content-actions').append(link('메시지 작성',url(b)));
  if(b.type==='board'&&b.skin==='review')$('content-list').append(await catManager(q,REVIEW_CATS));
  const out=await api(b.type==='board'?'posts':'guestbook',undefined,q+'&page='+contentPage);
  const selected=new Set(),checks=[];
  const selectAll=$('content-select-all');selectAll.disabled=!out.data.length;
  const remove=async all=>{
    const count=all?out.meta.total:selected.size;if(!count)return;
    if(!confirm(`“${b.title}”의 ${all?'모든 페이지의 글 전체':'선택한 글'} ${count}개를 영구 삭제할까요?\n댓글과 후기도 함께 삭제되며 되돌릴 수 없어요.`))return;
    const controls=[...$('content-actions').querySelectorAll('button'),selectAll,...checks];controls.forEach(c=>c.disabled=true);
    try{await api('content_delete',{board_id:b.id,...(all?{all:true}:{ids:[...selected]})});await content();notice(`${count}개 글을 삭제했어요.`);}
    finally{controls.forEach(c=>c.disabled=false);}
  };
  const selectedDelete=action('선택 삭제',()=>remove(false)),allDelete=action(`전체 삭제 (${out.meta.total}개)`,()=>remove(true));
  selectedDelete.className=allDelete.className='danger';selectedDelete.disabled=true;allDelete.disabled=!out.meta.total;
  const selectionCount=node('span','0개 선택','hint');selectionCount.style.margin='0';
  const sync=()=>{selectionCount.textContent=`${selected.size}개 선택`;selectedDelete.disabled=!selected.size;selectAll.checked=checks.length>0&&selected.size===checks.length;selectAll.indeterminate=selected.size>0&&selected.size<checks.length;};
  selectAll.onchange=()=>{checks.forEach(c=>{c.checked=selectAll.checked;if(c.checked)selected.add(Number(c.value));else selected.delete(Number(c.value));});sync();};
  $('content-actions').append(selectedDelete,allDelete,selectionCount);
  for(const item of out.data) {
    const buttons=[];
    if(b.type==='board') buttons.push(link('보기',url(b)+'#/post/'+item.id),link('수정',url(b)+'#/edit/'+item.id));
    else buttons.push(action('수정',async()=>{
      const row=$('content-list').querySelector('[data-edit="'+item.id+'"]'); if(row)return;
      const form=node('form');form.dataset.edit=item.id;
      const isFuse=b.skin==='fuse';
      const nick=node('input');nick.value=item.nick;nick.required=true;nick.maxLength=20;nick.setAttribute('aria-label','닉네임');
      const msg=node('textarea');msg.value=item.msg;msg.required=!isFuse;msg.maxLength=300;msg.setAttribute('aria-label','메시지');
      let extra=null;
      if(isFuse){
        extra=node('textarea');extra.rows=4;extra.maxLength=5000;extra.value=item.extra||'';
        extra.placeholder='접은 글 (선택)';extra.setAttribute('aria-label','접은 글');
      }
      const save=node('button','변경 저장');save.type='submit';
      form.append(...[nick,msg,extra,save,action('취소',()=>form.remove())].filter(Boolean));
      form.onsubmit=e=>{e.preventDefault();run(async()=>{await api('guestbook_edit',{id:item.id,nick:nick.value,msg:msg.value,...(extra?{extra:extra.value}:{})},q);await content();notice('메시지를 수정했어요.');});};
      $('content-list').prepend(form);nick.focus();
    }));
    buttons.push(action('삭제',async()=>{if(confirm('이 글을 영구 삭제할까요?')){await api(b.type==='board'?'delete':'guestbook_delete',{id:item.id},q);await content();notice('삭제했어요.');}}));
    if(item.can_ban_ip){buttons.push(action('IP 차단',()=>window.banBySource?.(b.type==='board'?'post':'guestbook',item.id,b.type==='board'?item.title:item.nick)));}
    const metaParts=[item.created_at,`#${item.id}`,item.author_ip?`IP ${item.author_ip}`:''];
    const row=record(b.type==='board'?(item.campaign?`${item.campaign} : ${item.title}`:item.title):item.nick,metaParts.filter(Boolean).join(' · '),buttons);
    if(b.type==='guestbook'){
      if(item.msg)row.firstChild.append(node('p',item.msg,'body'));
      if(item.extra)row.firstChild.append(node('p','접은 글: '+item.extra,'body'));
    }
    const check=node('input');check.type='checkbox';check.value=item.id;check.setAttribute('aria-label',`${b.type==='board'?item.title:item.nick} 선택`);checks.push(check);
    check.onchange=()=>{if(check.checked)selected.add(Number(item.id));else selected.delete(Number(item.id));sync();};
    const body=row.firstChild;body.classList.add('content-item');body.prepend(check);row.classList.add('content-record');
    $('content-list').append(row);
  }
  const pages=Math.max(1,Math.ceil(out.meta.total/out.meta.limit));
  if(contentPage>pages){contentPage=pages;return content();}
  if(contentPage>1)$('content-pages').append(action('이전',async()=>{contentPage--;await content();}));
  $('content-pages').append(node('span',`${contentPage} / ${pages}`));
  if(contentPage<pages)$('content-pages').append(action('다음',async()=>{contentPage++;await content();}));
}
async function enter() {$('login-panel').hidden=true;$('workspace').hidden=false;$('logout').hidden=false;document.querySelector('.skip-link').hidden=false;await refresh();await navigate();}
function closeNavigation(restoreFocus=false) {
  document.body.classList.remove('sidebar-open');
  $('nav-toggle').setAttribute('aria-expanded','false');
  $('nav-toggle').setAttribute('aria-label','관리 메뉴 열기');
  $('nav-backdrop').hidden=true;
  syncNavigation();
  if(restoreFocus)$('nav-toggle').focus();
}
function syncNavigation() {
  const mobile=window.matchMedia('(max-width:760px)').matches;
  const open=document.body.classList.contains('sidebar-open');
  $('sidebar').inert=mobile && !open;
  document.querySelector('.main-shell').inert=mobile && open;
}
window.matchMedia('(max-width:760px)').addEventListener('change',()=>closeNavigation());
syncNavigation();
async function navigate() {
  const fromDrawer=document.body.classList.contains('sidebar-open');
  const key=location.hash.slice(1) || 'site';
  const selected=Array.from(document.querySelectorAll('[data-tab]')).find(link=>link.dataset.tab===key) || document.querySelector('[data-tab="site"]');
  document.querySelectorAll('.panel').forEach(panel=>panel.hidden=panel.id!==selected.dataset.tab);
  document.querySelectorAll('[data-tab]').forEach(link=>{
    if(link===selected)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  });
  const tabLabel=selected.querySelector('span')?.textContent.trim() || selected.textContent.trim();
  $('current-section').textContent=tabLabel;
  document.title=tabLabel+' · 사이트 관리';
  closeNavigation();
  window.scrollTo(0,0);
  notice('');
  if(selected.dataset.tab==='notifications' && model)await window.loadNotifications?.(false);
  if(selected.dataset.tab==='security' && model)await window.loadSecurity?.();
  if(selected.dataset.tab==='content' && model)await content();
  if(selected.dataset.tab==='emoticons')await window.loadEmoticons?.();
  if(selected.dataset.tab==='members' && model)await window.loadMembers?.(false);
  if(selected.dataset.tab==='neighbors' && model)await loadNeighbors(true);
  if(selected.dataset.tab==='pages')intro.code?.refresh();
  if(selected.dataset.tab==='home')bannerNotice.code?.refresh();
  if(fromDrawer)$('main-content').focus();
}
document.querySelector('.skip-link').onclick=e=>{e.preventDefault();$('main-content').focus();};
document.querySelectorAll('[data-tab],.brand').forEach(link=>link.addEventListener('click',()=>{if(location.hash===link.hash){closeNavigation();$('main-content').focus();}}));
window.addEventListener('hashchange',()=>{if(model)run(navigate);});
$('nav-toggle').onclick=()=>{
  const open=!document.body.classList.contains('sidebar-open');
  document.body.classList.toggle('sidebar-open',open);
  $('nav-toggle').setAttribute('aria-expanded',String(open));
  $('nav-toggle').setAttribute('aria-label',open?'관리 메뉴 닫기':'관리 메뉴 열기');
  $('nav-backdrop').hidden=!open;
  syncNavigation();
  if(open)document.querySelector('.side-nav a[aria-current="page"]')?.focus();
};
$('nav-backdrop').onclick=()=>closeNavigation(true);
$('nav-close').onclick=()=>closeNavigation(true);
document.addEventListener('keydown',e=>{
  if(!document.body.classList.contains('sidebar-open'))return;
  if(e.key==='Escape')closeNavigation(true);
  if(e.key==='Tab'){
    const links=Array.from($('sidebar').querySelectorAll('a,button'));
    const first=links[0],last=links[links.length-1];
    if(e.shiftKey && document.activeElement===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first.focus();}
  }
});
document.querySelectorAll('[data-cancel]').forEach(b=>b.onclick=()=>$(b.dataset.cancel).hidden=true);
$('new-board').onclick=()=>{fill('board-form',{id:'',label:'',type:'board',skin:'default',author_style:'blog',read_policy:'public',write_policy:'admin',enabled:1,show_recent:1});$('board-form-title').textContent='새 공간 만들기';$('board-form').elements.type.disabled=false;};
$('new-menu').onclick=()=>{fill('menu-form',{id:'',target:'home',parent_id:0,position:0,visible:1});$('menu-form').elements.parent_id.disabled=false;};
$('board-form').elements.type.onchange=e=>{$('board-form').elements.write_policy.value=e.target.value==='guestbook'?'public':'admin';syncBoardSkins();syncBoardPolicies();};
$('board-form').elements.skin.onchange=syncBoardPolicies;
syncBoardSkins();
syncBoardPolicies();
$('content-board').onchange=()=>run(async()=>{contentPage=1;await content();});
for(const [id,route]of [['site-form','settings_save'],['board-form','board_save'],['menu-form','menu_save']]) $(id).onsubmit=e=>{
  e.preventDefault();run(async()=>{const f=e.target,b=f.querySelector('button.primary');b.disabled=true;try{
    if(id==='site-form'){
      if(Object.keys(pendingSiteFiles).length)notice('이미지를 올리는 중…');
      for(const k of SITE_UPLOAD_KEYS){
        if(!pendingSiteFiles[k])continue;
        const fd=new FormData();fd.append('file',pendingSiteFiles[k],pendingSiteFiles[k].name);
        const res=await fetch('../api/index.php?r=upload',{method:'POST',credentials:'same-origin',headers:{'X-CSRF-Token':csrf},body:fd}),out=await res.json();
        if(!out.success)throw new Error(out.error||'이미지를 올리지 못했어요.');
        f.elements[k].value='uploads/'+out.data.name;
        revokePendingSite(k);
      }
    }
    const v=values(f);if(id==='board-form')v.type=f.elements.type.value;await api(route,v);if(id!=='site-form')f.hidden=true;await refresh();notice('저장했어요.');
  }finally{b.disabled=false;}});
};
$('login-form').onsubmit=e=>{e.preventDefault();run(async()=>{const b=e.target.querySelector('button');b.disabled=true;try{csrf=(await api('login',values(e.target))).data.csrf;e.target.reset();location.assign('../');}finally{b.disabled=false;}});};
$('reset-all').onclick=()=>run(async()=>{if(!confirm('모든 데이터를 지우고 설치 직후 상태로 되돌릴까요?\n글·설정·업로드가 전부 삭제됩니다.')||!confirm('정말 초기화할까요? 이 작업은 되돌릴 수 없어요.'))return;await api('reset_all',{confirm:'RESET'});alert('초기화했어요.');location.reload();});
$('logout').onclick=()=>run(async()=>{await api('logout',{});location.reload();});
run(async()=>{const me=(await api('me')).data;csrf=me.csrf;if(me.admin)await enter();else $('login-panel').hidden=false;});

// 게시판 스킨의 분류 목록(TRPG 룰 종류 · 리뷰 분류): 일괄 추가 · 이름 변경 · 삭제(사용 중이면 서버가 막아요). 글쓰기 화면의 select 목록이 돼요.
const TRPG_CATS={title:'룰 종류',noun:'룰',list:'trpg_rules',save:'trpg_rule_save',del:'trpg_rule_delete',
  hint:'글쓰기 화면의 룰 선택 목록이에요. 줄바꿈이나 쉼표로 구분해 여러 개를 한 번에 추가할 수 있어요.',placeholder:'CoC 7판\n인세인\n소드월드 2.5'};
const REVIEW_CATS={title:'분류',noun:'분류',list:'review_cats',save:'review_cat_save',del:'review_cat_delete',
  hint:'리뷰 글쓰기 화면의 분류 선택 목록이에요. 줄바꿈이나 쉼표로 구분해 여러 개를 한 번에 추가할 수 있고, 글쓰기 화면에서 바로 추가할 수도 있어요.',placeholder:'소설\n만화\n영화\n게임'};
async function catManager(q,c,reload=content) {
  const box=node('section',undefined,'rules-box');
  box.append(node('h2',c.title),node('p',c.hint,'hint'));
  const list=node('div',undefined,'rules-list');
  for(const r of (await api(c.list,undefined,q)).data) {
    const row=node('div',undefined,'rule-row'),act=node('div',undefined,'actions');
    act.append(
      action('이름 변경',async()=>{const n=prompt(`새 ${c.noun} 이름`,r.name);if(n===null||!n.trim()||n.trim()===r.name)return;await api(c.save,{id:r.id,name:n.trim()},q);await reload();notice(`${c.noun} 이름을 바꿨어요. 글에도 반영됩니다.`);}),
      action('삭제',async()=>{if(confirm(`“${r.name}” ${c.noun}을(를) 삭제할까요?`)){await api(c.del,{id:r.id},q);await reload();notice(`${c.noun}을(를) 삭제했어요.`);}}));
    row.append(node('strong',r.name),node('span',`${r.uses}개 글`,'rule-uses'),act);list.append(row);
  }
  if(!list.children.length)list.append(node('p',`등록된 ${c.noun}이(가) 없어요. 아래에서 추가해 주세요.`,'hint'));
  const ta=node('textarea');ta.rows=3;ta.setAttribute('aria-label',`추가할 ${c.noun}`);ta.placeholder=c.placeholder;
  const add=node('button','일괄 추가');add.type='button';add.className='primary';
  add.onclick=()=>run(async()=>{
    const names=ta.value.split(/[\n,]+/).map(s=>s.trim()).filter(Boolean);
    if(!names.length){notice(`추가할 ${c.noun}을(를) 입력해 주세요.`,true);return;}
    const o=await api(c.save,{names},q);await reload();notice(`${o.data.added}개 추가했어요.`);});
  const form=node('div',undefined,'rules-add');form.append(ta,add);
  box.append(list,form);return box;
}

// 앨범 카테고리 = Google Drive 폴더. 폴더 ID/주소를 넣거나, 비우면 내 Drive 최상위에 같은 이름의 폴더를 새로 만들어요.
async function albumCategories(q) {
  const box=node('section',undefined,'rules-box');
  box.append(node('h2','카테고리 · 드라이브 폴더'),node('p','사진은 고른 카테고리의 드라이브 폴더에 저장돼요. 폴더 칸을 비우면 같은 이름의 새 폴더를 만들어요. 이미 있는 폴더를 쓰려면 폴더를 연 주소(…/folders/…)나 ID를 붙여 넣으세요. 사진이 있는 카테고리는 삭제하거나 폴더를 바꿀 수 없어요.','hint'));
  const list=node('div',undefined,'rules-list');
  for(const c of (await api('album_cats',undefined,q)).data) {
    const row=node('div',undefined,'rule-row'),act=node('div',undefined,'actions');
    const folder=node('a','Drive 폴더 열기','action');folder.href='https://drive.google.com/drive/folders/'+encodeURIComponent(c.folder_id);folder.target='_blank';folder.rel='noopener noreferrer';
    act.append(folder,
      action('이름 변경',async()=>{const n=prompt('새 카테고리 이름',c.name);if(n===null||!n.trim()||n.trim()===c.name)return;await api('album_cat_save',{id:c.id,name:n.trim()},q);await content();notice('이름을 바꿨어요. Drive 폴더 이름은 그대로예요.');}),
      action('삭제',async()=>{if(confirm(`“${c.name}” 카테고리를 삭제할까요? Drive 폴더는 지워지지 않아요.`)){await api('album_cat_delete',{id:c.id},q);await content();notice('카테고리를 삭제했어요.');}}));
    row.append(node('strong',c.name),node('span',`${c.count}장`,'rule-uses'),act);list.append(row);
  }
  if(!list.children.length)list.append(node('p','등록된 카테고리가 없어요. 아래에서 추가해 주세요.','hint'));
  const name=node('input'),folder=node('input'),add=node('button','카테고리 추가');
  name.maxLength=40;name.placeholder='카테고리 이름 (예: A 캐릭터)';name.setAttribute('aria-label','카테고리 이름');
  folder.placeholder='드라이브 폴더 ID 또는 주소 (비우면 새 폴더 생성)';folder.autocomplete='off';folder.spellcheck=false;folder.setAttribute('aria-label','드라이브 폴더');
  add.type='button';add.className='primary';
  add.onclick=()=>run(async()=>{
    if(!name.value.trim()){notice('카테고리 이름을 입력해 주세요.',true);return;}
    add.disabled=true;
    try{await api('album_cat_save',{name:name.value.trim(),folder:folder.value.trim()},q);await content();notice('카테고리를 추가했어요.');}
    finally{add.disabled=false;}
  });
  const form=node('div',undefined,'rules-add');form.append(name,folder,add);
  box.append(list,form);return box;
}

// API 키: 값은 한 번 보내면 끝(write-only). 서버는 등록 여부만 돌려줘요.
async function renderKeys() {
  const out=(await api('keys')).data,list=$('key-list');
  list.replaceChildren();
  if(!out.secure)list.append(node('p','서버에 openssl(AES-GCM)이 없어 키를 안전하게 저장할 수 없어요. 호스팅 설정을 확인해 주세요.','hint'));
  for(const k of out.keys) {
    const row=node('div',undefined,'key-row'),info=node('div'),input=node('input'),save=node('button','저장'),del=node('button','삭제');
    info.append(node('strong',k.label),node('small',k.hint),node('span',k.configured?(k.source==='config'?'등록됨 (서버 설정 파일)':'등록됨'):'미등록',k.configured?'key-on':'key-off'));
    input.type='password';input.autocomplete='off';input.spellcheck=false;input.placeholder=k.configured?'새 값으로 덮어쓰기':'키를 붙여 넣으세요';input.setAttribute('aria-label',k.label);
    save.type=del.type='button';save.className='primary';del.className='danger';del.hidden=k.source!=='db';
    save.onclick=()=>run(async()=>{if(!input.value.trim()){notice('키를 입력해 주세요.',true);return;}await api('key_save',{name:k.name,value:input.value.trim()});input.value='';await renderKeys();notice('키를 저장했어요. 이 화면에는 다시 표시되지 않아요.');});
    del.onclick=()=>run(async()=>{if(confirm(`${k.label}을(를) 삭제할까요?`)){await api('key_delete',{name:k.name});await renderKeys();notice('키를 삭제했어요.');}});
    const act=node('div',undefined,'actions');act.append(save,del);row.append(info,input,act);list.append(row);
  }
  const test=node('button','Google Drive 연결 확인'),res=node('span',undefined,'key-off');
  test.type='button';test.className='primary';
  test.onclick=()=>run(async()=>{test.disabled=true;res.textContent='확인하는 중…';try{const d=(await api('gdrive_test')).data;res.className='key-on';res.textContent='연결됨 · '+(d.email||d.name);}catch(e){res.className='key-off';res.textContent=e.message;}finally{test.disabled=false;}});
  const trow=node('div',undefined,'key-row'),tinfo=node('div');tinfo.append(node('strong','연결 테스트'),node('small','세 값을 모두 등록한 뒤, 어느 Google 계정에 연결됐는지 확인해요.'),res);
  const tact=node('div',undefined,'actions');tact.append(test);trow.append(tinfo,node('span'),tact);list.append(trow);
  const f=$('holiday-form');f.elements.provider.value=out.holiday.provider;f.elements.country.value=out.holiday.country;
  $('spam-form').elements.keywords.value=(out.spam||[]).join('\n');
}
$('spam-form').onsubmit=e=>{e.preventDefault();run(async()=>{await api('spam_save',{keywords:e.target.elements.keywords.value});await renderKeys();notice('스팸 방지 키워드를 저장했어요.');});};
$('holiday-form').onsubmit=e=>{e.preventDefault();run(async()=>{const f=e.target;await api('holiday_save',{provider:f.elements.provider.value,country:f.elements.country.value});await renderKeys();notice('공휴일 설정을 저장했어요.');});};
$('password-form').onsubmit=e=>{e.preventDefault();const f=e.target,cur=f.elements.current.value,pw=f.elements.next.value;if(pw!==f.elements.confirm.value){notice('새 비밀번호 확인이 달라요.',true);return;}run(async()=>{await api('password_change',{current:cur,new:pw});f.reset();notice('비밀번호를 바꿨어요. 저장된 API 키는 그대로 유지돼요. 자동 로그인은 다시 설정해 주세요.');});};

const bannerNotice={started:false,code:null,body:'',kind:'rich',rich:null,richHtml:'',loading:false};
function bannerNoticePreview(){ $('banner-notice-preview').srcdoc=INTRO_HEAD+bannerNotice.body; }
async function bannerNoticeKind(kind){
  if(bannerNotice.switching)return;
  bannerNotice.switching=true;
  try{
  if(bannerNotice.kind==='rich'&&bannerNotice.rich&&bannerNotice.dirty){bannerNotice.body=bannerNotice.rich.isEmpty()?'':bannerNotice.rich.getHTML();bannerNotice.richHtml=bannerNotice.body;bannerNotice.dirty=false;}
  bannerNotice.kind=kind;
  $('banner-notice-rich-panel').hidden=kind!=='rich';$('banner-notice-html-panel').hidden=kind!=='html';
  $('banner-notice-kinds').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.kind===kind));
  if(kind==='rich'&&!bannerNotice.rich&&!bannerNotice.loading){
    bannerNotice.loading=true;
    try{
      bannerNotice.rich=await NHRich.create($('banner-notice-rich'),{html:bannerNotice.richHtml,pickImage:introImage});
      bannerNotice.rich.quill.on('text-change',(_d,_o,s)=>{if(s==='user')bannerNotice.dirty=true;});
      $('banner-notice-rich').append(NHResize.attach(bannerNotice.rich.quill.container,{min:260,key:'nhBannerNoticeRich'}));
    }catch(e){notice('에디터를 불러오지 못했어요. HTML 탭을 사용하거나 RICH를 다시 선택해 주세요.',true);}
    finally{bannerNotice.loading=false;}
  }
  if(kind==='rich'&&bannerNotice.rich&&bannerNotice.richHtml!==bannerNotice.body){bannerNotice.rich.quill.clipboard.dangerouslyPasteHTML(bannerNotice.body);bannerNotice.rich.quill.history.clear();bannerNotice.richHtml=bannerNotice.body;bannerNotice.dirty=false;}
  if(kind==='html'){if(bannerNotice.code&&bannerNotice.code.getValue()!==bannerNotice.body)bannerNotice.code.setValue(bannerNotice.body);const fallback=$('banner-notice-fallback');if(fallback)fallback.value=bannerNotice.body;bannerNotice.code?.refresh();bannerNoticePreview();}
  }finally{bannerNotice.switching=false;}
}
async function startBannerNotice(saved){
  const kind=saved.kind||(saved.body?'html':'rich'),body=saved.body||'';
  bannerNotice.started=true;bannerNotice.body=bannerNotice.richHtml=body;bannerNotice.dirty=false;
  $('banner-notice-kinds').replaceChildren(...[['rich','RICH'],['html','HTML']].map(([k,label])=>{const b=node('button',label,'ed-kind');b.type='button';b.dataset.kind=k;b.onclick=()=>run(()=>bannerNoticeKind(k));return b;}));
  run(()=>bannerNoticeKind(kind));
  const fallback=$('banner-notice-fallback');fallback.value=bannerNotice.body;
  fallback.oninput=()=>{bannerNotice.body=fallback.value;bannerNoticePreview();};bannerNoticePreview();
  try{
    bannerNotice.code=await NHCode.create($('banner-notice-code'),{value:bannerNotice.body,onChange:v=>{bannerNotice.body=v;bannerNoticePreview();}});
    fallback.remove();
  }catch{if(!fallback.isConnected)$('banner-notice-code').append(fallback);}
}
$('banner-notice-form').onsubmit=e=>{e.preventDefault();run(async()=>{
  const b=e.target.querySelector('button');b.disabled=true;
  try{if(bannerNotice.switching)throw new Error('에디터가 준비된 뒤 저장해 주세요.');if(bannerNotice.kind==='rich'&&!bannerNotice.rich)throw new Error('에디터가 준비된 뒤 저장해 주세요.');const body=bannerNotice.kind==='rich'?(bannerNotice.rich.isEmpty()?'':bannerNotice.rich.getHTML()):bannerNotice.body;await api('banner_notice_save',{kind:bannerNotice.kind,body});notice('배너 공지를 저장했어요.');}finally{b.disabled=false;}
});};
$('own-banner-form').onsubmit=e=>{e.preventDefault();run(async()=>{await api('own_banner_save',values(e.target));await refresh();notice('내 배너를 저장했어요.');});};
$('own-banner-remove').onclick=()=>run(async()=>{if(!confirm('내 배너를 삭제할까요?'))return;await api('own_banner_save',{remove:true});await refresh();notice('내 배너를 삭제했어요.');});
function resetBannerForm(){
  const f=$('abanner-form'); f.reset(); f.elements.id.value='';
  $('abanner-submit').textContent='배너 추가';
  $('abanner-cancel').hidden=true;
}
function editBanner(b){
  const f=$('abanner-form');
  f.elements.id.value=String(b.id);
  f.elements.image_url.value=b.image_url||'';
  f.elements.site_url.value=b.site_url||'';
  f.elements.name.value=b.name||'';
  $('abanner-submit').textContent='수정 저장';
  $('abanner-cancel').hidden=false;
  f.elements.image_url.scrollIntoView({block:'nearest'});
  f.elements.name.focus();
}
$('abanner-cancel').onclick=resetBannerForm;
$('abanner-form').onsubmit=e=>{e.preventDefault();run(async()=>{const f=e.target,v=values(f),editing=!!Number(v.id||0);await api('banner_save',{...v,id:Number(v.id||0)});resetBannerForm();await refresh();notice(editing?'배너를 수정했어요.':'배너를 추가했어요.');});};




// 페이지 관리: 'intro'(자기소개)는 고정 페이지, 나머지는 자유롭게 추가·삭제. 편집기는 예전 자기소개 편집기를 그대로 써요.
const pageUrl=p=>'../themes/mono/intro.html'+(p.slug==='intro'?'':'?page='+encodeURIComponent(p.slug));
function renderPages(){
  $('page-list').replaceChildren(...pagesData.map(p=>record(p.title,`${p.slug} / ${p.kind==='rich'?'RICH':'HTML'}${p.builtin?' / 자기소개':''}`,[link('열기',pageUrl(p)),action('수정',()=>pageEdit(p)),...(p.builtin?[]:[action('삭제',async()=>{if(confirm(`“${p.title}” 페이지를 삭제할까요? 연결된 메뉴도 함께 삭제돼요.`)){await api('page_delete',{slug:p.slug});await refresh();notice('페이지를 삭제했어요.');}})])])));
}
async function pageEdit(p){
  const f=$('intro-form'),e=f.elements,kind=p.kind||(p.body?'html':'rich');
  f.hidden=false;e.slug.value=p.slug;e.slug.readOnly=!!p.slug;e.title.value=p.title;
  $('page-form-title').textContent=p.slug?'페이지 편집':'새 페이지';
  if(!intro.started){introStart({kind,body:p.body});}
  else{
    if(intro.switching)throw new Error('편집기가 준비된 뒤 페이지를 선택해 주세요.');
    intro.richHtml=intro.html=introHtml(p.body||'');intro.dirty=false;
    if(intro.rich){intro.rich.quill.clipboard.dangerouslyPasteHTML(intro.richHtml);intro.rich.quill.history.clear();}
    if(intro.code)intro.code.setValue(intro.html);
    await introKind(kind);
  }
  f.scrollIntoView({block:'start'});(p.slug?e.title:e.slug).focus();
}
$('new-page').onclick=()=>run(()=>pageEdit({slug:'',title:'',kind:'rich',body:''}));
$('intro-form').onsubmit=e=>{e.preventDefault();run(async()=>{
  const f=e.target,b=f.querySelector('button.primary');b.disabled=true;
  try{introSync();const v=values(f);await api(v.slug==='intro'?'intro_save':'page_save',v);f.hidden=true;await refresh();notice('저장했어요.');}finally{b.disabled=false;}
});};

// ------------------------------------------------------------------ 이웃 · 새글 (관리자 전용)
let neighborState=null, neighborTab='feed', neighborBgRefreshing=false;
try{const sr=localStorage.getItem('wakku-neighbor-range');if(sr!==null&&[...$('neighbor-range').options].some(o=>o.value===sr))$('neighbor-range').value=sr;}catch{}
function neighborRangeDays(){const v=Number($('neighbor-range')?.value);return Number.isFinite(v)&&v>=0?v:30;}
function neighborRangeCutoff(){const days=neighborRangeDays();if(!days)return '';const d=new Date(Date.now()-days*86400000),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;}
function setNeighborTab(tab){
  neighborTab=tab;
  $('neighbor-feed-pane').hidden=tab!=='feed';
  $('neighbor-manage-pane').hidden=tab!=='manage';
  document.querySelectorAll('[data-ntab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.ntab===tab)));
}
document.querySelectorAll('[data-ntab]').forEach(b=>b.onclick=()=>setNeighborTab(b.dataset.ntab));

function updateNeighborNavBadge(d){
  const seen=d.seen_at||'', cutoff=neighborRangeCutoff();
  const inRange=(d.posts||[]).filter(p=>!cutoff || p.published_at>=cutoff);
  const unread=seen?inRange.filter(p=>p.published_at>seen).length:inRange.length;
  const total=(d.pending_in_count||0)+unread;
  const badge=$('neighbor-nav-badge');
  badge.hidden=!total;
  badge.textContent=total>99?'99+':String(total);
  const pBadge=$('neighbor-pending-count');
  pBadge.hidden=!(d.pending_in_count>0);
  pBadge.textContent=String(d.pending_in_count||0);
}

function syncNeighborEditBanner(){
  const f=$('neighbor-edit-form'), sel=f.elements.banner_id.value, isNew=sel==='new';
  f.elements.banner_url.disabled=!isNew;
  f.elements.banner_url.required=isNew;
  const wrap=$('neighbor-banner-preview'), img=wrap.querySelector('img');
  let previewUrl='';
  if(isNew) previewUrl=f.elements.banner_url.value.trim();
  else if(sel){const b=homeBanners.find(x=>String(x.id)===sel); previewUrl=b?b.image_url:'';}
  wrap.hidden=!previewUrl;
  if(previewUrl) img.src=previewUrl; else img.removeAttribute('src');
}
function openNeighborEditForm(n){
  const f=$('neighbor-edit-form'), sel=f.elements.banner_id;
  sel.replaceChildren(
    new Option('연결 안 함',''),
    new Option('새 배너로 추가','new'),
    ...homeBanners.map(b=>new Option(`${b.name} (${b.site_url})`, String(b.id)))
  );
  f.elements.id.value=String(n.id);
  f.elements.name.value=n.name||'';
  f.elements.site_url.value=n.site_url||'';
  f.elements.feed_url.value=n.feed_url||'';
  f.elements.banner_url.value=n.banner_url||'';
  sel.value=n.banner_id&&homeBanners.some(b=>b.id===n.banner_id)?String(n.banner_id):'';
  $('neighbor-edit-form-title').textContent=`“${n.name}” 이웃 정보 수정`;
  syncNeighborEditBanner();
  f.hidden=false;
  f.scrollIntoView({block:'nearest'});
  f.elements.name.focus();
}

function renderNeighbors(){
  const d=neighborState; if(!d)return;
  updateNeighborNavBadge(d);
  const active=(d.neighbors||[]).filter(n=>n.status==='active');
  const pendingIn=(d.neighbors||[]).filter(n=>n.status==='pending_in');
  const pendingOut=(d.neighbors||[]).filter(n=>n.status==='pending_out');

  const filter=$('neighbor-filter'), prevFilter=filter.value;
  filter.replaceChildren(new Option(`전체 이웃 (${active.length})`,''), ...active.map(n=>new Option(n.name,String(n.id))));
  if(active.some(n=>String(n.id)===prevFilter)) filter.value=prevFilter;

  const seen=d.seen_at||'', cutoff=neighborRangeCutoff();
  const chosen=filter.value?Number(filter.value):0;
  const byNeighbor=(d.posts||[]).filter(p=>!chosen || p.neighbor_id===chosen);
  const posts=byNeighbor.filter(p=>!cutoff || p.published_at>=cutoff);
  $('neighbor-feed-meta').textContent=seen?`마지막 읽음: ${seen}`:'전체 글이 새 글로 표시됩니다. 「모두 읽음」을 누르면 기준이 저장돼요.';

  const emptyFeedMsg=!active.length
    ? '이웃 관리 탭에서 이웃을 추가하거나 신청해 보세요.'
    : (byNeighbor.length
      ? `선택한 기간(${$('neighbor-range').selectedOptions[0]?.textContent || '해당 기간'})에 올라온 새글이 없어요. 기간 범위를 넓혀 보세요.`
      : '아직 불러온 글이 없어요. 상단의 새로고침을 눌러 보세요.');
  $('neighbor-feed-list').replaceChildren(...(posts.length?posts.map(p=>{
    const isNew=!seen || p.published_at>seen;
    const row=node('div',undefined,'record neighbor-feed-item'), left=node('div'), title=node('div'), a=node('a',p.title);
    a.href=p.url; a.target='_blank'; a.rel='noopener noreferrer';
    if(isNew) title.append(node('span','NEW','neighbor-new-pill'));
    title.append(a);
    const meta=`${p.neighbor_name}${p.board_title?' · '+p.board_title:''} · ${p.published_at}`;
    left.append(title,node('p',meta));
    const act=node('div',undefined,'actions'), open=link('원글 보기',p.url);
    open.target='_blank'; open.rel='noopener noreferrer';
    act.append(open); row.append(left,act); return row;
  }):[node('p',emptyFeedMsg,'hint')]));

  $('neighbor-pending-in-box').hidden=!pendingIn.length;
  $('neighbor-pending-in-list').replaceChildren(...pendingIn.map(n=>{
    const r=record(n.name,`${n.site_url} · ${n.created_at}`,[
      action('수락',async()=>{const res=await api('neighbor_accept',{id:n.id,add_banner:true});await refresh();await loadNeighbors(false);notice(res.data.banner_reused?'이웃을 수락했어요. 이미 등록된 배너와 연결했습니다.':res.data.banner_created?'이웃을 수락하고 배너도 추가했어요.':'이웃을 수락했어요.');}),
      action('거절',async()=>{if(confirm(`“${n.name}”의 이웃 신청을 거절할까요?`)){await api('neighbor_reject',{id:n.id});await loadNeighbors(false);notice('신청을 거절했어요.');}})
    ]);
    if(n.banner_url){const img=node('img');img.src=n.banner_url;img.alt=n.name;img.loading='lazy';img.className='banner-thumb';r.prepend(img);}
    if(n.message) r.firstChild.append(node('p',n.message,'body'));
    return r;
  }));

  $('neighbor-pending-out-box').hidden=!pendingOut.length;
  $('neighbor-pending-out-list').replaceChildren(...pendingOut.map(n=>record(n.name,`수락 대기 중 · ${n.site_url} · ${n.created_at}`,[
    action('신청 취소',async()=>{if(confirm(`“${n.name}”에 보낸 신청을 취소할까요?`)){await api('neighbor_reject',{id:n.id});await loadNeighbors(false);notice('신청을 취소했어요.');}})
  ])));

  $('neighbor-active-count').textContent=`이웃 · 구독 목록 (${active.length})`;
  $('neighbor-active-list').replaceChildren(...(active.length?active.map(n=>{
    const kindLabel=n.kind==='wakku'?'WAKKU':'RSS';
    const fetched=n.last_fetched_at?new Date(n.last_fetched_at*1000).toLocaleString('ko-KR'):'미수집';
    const desc=`${n.site_url} · 최근 확인 ${fetched}`;
    const btns=[
      link('열기',n.site_url),
      action('새로고침',async()=>{await api('neighbor_refresh',{id:n.id});await loadNeighbors(false);await refresh();notice(`“${n.name}” 글을 새로고침했어요.`);}),
      action('수정',()=>openNeighborEditForm(n)),
      action('삭제',async()=>{if(confirm(`“${n.name}”을(를) 이웃 목록에서 삭제할까요? 파도타기 배너는 지워지지 않아요.`)){await api('neighbor_delete',{id:n.id});if($('neighbor-edit-form').elements.id.value===String(n.id))$('neighbor-edit-form').hidden=true;await refresh();await loadNeighbors(false);notice('이웃을 삭제했어요.');}})
    ];
    const r=record(n.name,desc,btns);
    const strong=r.firstChild.querySelector('strong');
    strong.append(node('span',kindLabel,'badge'));
    if(n.banner_id) strong.append(node('span','배너 연결됨','badge'));
    const thumbUrl=n.linked_banner_image||n.banner_url||'';
    if(thumbUrl){const img=node('img');img.src=thumbUrl;img.alt=n.name;img.loading='lazy';img.className='banner-thumb';r.prepend(img);}
    else r.prepend(node('div',n.banner_id?'배너 연결됨':'배너 미연결','banner-thumb-empty'));
    r.querySelectorAll('a.action').forEach(a=>{a.target='_blank';a.rel='noopener noreferrer';});
    if(n.last_error) r.firstChild.append(node('p','오류: '+n.last_error,'neighbor-err'));
    return r;
  }):[node('p','등록된 이웃이나 구독 블로그가 없어요.','hint')]));
}

async function loadNeighbors(allowBgRefresh){
  neighborState=(await api('neighbors')).data;
  renderNeighbors();
  if(allowBgRefresh && neighborState.stale_count>0 && !neighborBgRefreshing){
    neighborBgRefreshing=true;
    api('neighbor_refresh',{force:false}).then(async()=>{
      neighborState=(await api('neighbors')).data;
      renderNeighbors();
    }).catch(()=>{}).finally(()=>{neighborBgRefreshing=false;});
  }
}

$('neighbor-filter').onchange=renderNeighbors;
$('neighbor-range').onchange=()=>{try{localStorage.setItem('wakku-neighbor-range',$('neighbor-range').value);}catch{}renderNeighbors();};
$('neighbor-edit-form').elements.banner_id.onchange=syncNeighborEditBanner;
$('neighbor-edit-form').elements.banner_url.oninput=syncNeighborEditBanner;
$('neighbor-edit-form').onsubmit=e=>{e.preventDefault();run(async()=>{
  const f=e.target, b=f.querySelector('button[type=submit]'); b.disabled=true;
  try{
    const res=await api('neighbor_edit',{
      id:Number(f.elements.id.value),
      name:f.elements.name.value.trim(),
      site_url:f.elements.site_url.value.trim(),
      feed_url:f.elements.feed_url.value.trim(),
      banner_id:f.elements.banner_id.value,
      banner_url:f.elements.banner_url.value.trim(),
    });
    f.hidden=true;
    await refresh(); await loadNeighbors(false);
    notice(res.data.banner_created?'이웃 정보를 수정하고 새 배너를 추가했어요.':res.data.banner_reused?'이웃 정보를 수정하고 배너와 연결했어요.':'이웃 정보를 수정했어요.');
  }finally{b.disabled=false;}
});};
$('neighbor-refresh-btn').onclick=()=>run(async()=>{
  const b=$('neighbor-refresh-btn'); b.disabled=true;
  try{const res=await api('neighbor_refresh',{force:true});await refresh();await loadNeighbors(false);notice(`이웃 피드를 새로고침했어요. (갱신 ${res.data.refreshed}곳${res.data.errors?', 오류 '+res.data.errors+'곳':''})`);}
  finally{b.disabled=false;}
});
$('neighbor-seen-btn').onclick=()=>run(async()=>{
  await api('neighbor_seen',{});
  await loadNeighbors(false);
  notice('모두 읽음으로 표시했어요.');
});
$('neighbor-add-form').onsubmit=e=>{e.preventDefault();run(async()=>{
  const f=e.target, btn=f.querySelector('button[type=submit]'); btn.disabled=true;
  try{
    const res=await api('neighbor_add',values(f));
    f.reset(); f.elements.link_banner.checked=true;
    await refresh(); await loadNeighbors(false);
    const d=res.data;
    if(d.status==='pending_out') notice('WAKKU 이웃 신청을 보냈어요. 상대방이 수락하면 새글을 받아옵니다.');
    else if(d.fallback_oneway) notice('상대 사이트가 구버전 WAKKU여서 구독으로 바로 등록했어요.');
    else if(d.banner_reused) notice('이웃으로 등록했어요. 이미 있던 파도타기 배너와 연결했습니다.');
    else notice('이웃으로 등록하고 최신 글을 불러왔어요.');
  }finally{btn.disabled=false;}
});};
