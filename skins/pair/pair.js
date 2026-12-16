'use strict';
(() => {
window.NHPair={route:async(a,b)=>{
 await loadPairRecords();
 if(a!=='pair'){showPairList();return;}
 const pairId=PAIR_SAMPLES.some(p=>p.id===b)?b:(PAIR_SAMPLES[0]?.id||'');if(!pairId){showPairList();return;}
 const selected=readPair(pairId);if(selected.listOnly){showPairList();return;}
 adminBox.replaceChildren();
 view.innerHTML='<div class="pair-skin"><div class="pair-detail-nav"><a href="#/">← 페어 목록</a><div class="detail-top-actions"><button type="button" id="spoiler-toggle" class="outline pair-spoiler-btn" aria-pressed="false" hidden>스포일러 보기</button><div class="pair-tools"><label for="au" class="sr-only">AU 선택</label><select id="au"><option value="original">오리지널</option><option value="modern">현대 AU</option><option value="fantasy">판타지 AU</option></select><button id="edit" class="outline">프로필 편집</button></div><span id="pair-day"></span></div></div><div class="pair-layout"><aside class="character-side" id="side0" aria-label="첫 번째 캐릭터 프로필"></aside><div class="pair-center"><section class="pair-hero"><div class="hero-top"><span id="world"></span><span></span></div><div class="duo"><article class="character" id="char0"></article><div class="between">×</div><article class="character" id="char1"></article></div><div class="hero-bottom"><span id="relation"></span></div></section><nav class="pair-tabs" aria-label="페어 기록"></nav><section id="content" aria-live="polite"></section></div><aside class="character-side" id="side1" aria-label="두 번째 캐릭터 프로필"></aside></div><dialog id="editor"><form id="editform"><h2>프로필 편집</h2><p>선택한 AU의 프로필을 편집합니다. 저장한 내용과 이미지는 모든 방문자에게 동일하게 표시됩니다.</p><div id="fields"></div><div class="dialog-actions"><button type="button" id="cancel" class="outline">취소</button><button class="primary">저장</button></div></form></dialog><dialog id="detail"><div id="detailbody"></div><button class="outline" id="closeDetail">닫기</button></dialog></div>';
 adaptLayout(view.querySelector('.pair-skin'),selected.chars.length);
 initPair(pairId);
}};

let PAIR_SAMPLES=[],PAIR_DOCS={},PAIR_ADMIN=false;
// 상세 마크업은 2명 기준이에요. 3명 이상이면 캐릭터 칸을 늘리고, 프로필 카드는 본문 위에 한 줄로 옮겨요(번호 순서 그대로).
function adaptLayout(root,n){
 const duo=root.querySelector('.duo'),layout=root.querySelector('.pair-layout');
 duo.innerHTML=Array.from({length:n},(_,i)=>`<article class="character" id="char${i}"></article>`).join(n>2?'':'<div class="between">×</div>');
 if(n<3)return;
 const row=document.createElement('div');row.className='pair-sides-row';row.style.setProperty('--n',String(n));
 row.append(root.querySelector('#side0'),root.querySelector('#side1'));
 for(let i=2;i<n;i++){const a=document.createElement('aside');a.className='character-side';a.id='side'+i;a.setAttribute('aria-label',(i+1)+'번째 캐릭터 프로필');row.append(a);}
 duo.classList.add('multi');layout.classList.add('multi-chars');layout.before(row);
}
async function pairRequest(action,body,query=''){
 const response=await fetch('../skins/pair/endpoint.php?action='+action+'&board='+encodeURIComponent(BOARD)+query,{method:body?'POST':'GET',credentials:'same-origin',headers:body?{'Content-Type':'application/json','X-CSRF-Token':S.csrf}:{},body:body?JSON.stringify(body):undefined});
 // 호스팅의 403·404·413·500 오류 페이지는 JSON이 아닌 HTML이라, 원인을 알 수 있게 HTTP 상태로 안내해요.
 const text=await response.text();let result=null;try{result=JSON.parse(text);}catch{}
 if(!result||typeof result!=='object'){const hint={403:'웹 방화벽(보안 모듈)이 요청을 막았을 수 있어요. 이미지는 IMGUR나 주소 입력으로 첨부해 보세요.',200:'페어 API 대신 웹페이지가 응답했어요. 서버에 skins/pair/endpoint.php 파일이 있는지 확인해 주세요.',404:'서버에 skins/pair/endpoint.php 파일이 올라갔는지 확인해 주세요.',413:'보낸 데이터가 서버 업로드 한도보다 커요. 이미지를 줄이거나 IMGUR로 첨부해 주세요.',500:'서버 PHP 오류예요. 호스팅 오류 로그를 확인해 주세요.'}[response.status]||'잠시 후 다시 시도해 주세요.';throw Error('페어 서버 응답 오류 (HTTP '+response.status+'). '+hint);}
 if(!response.ok||!result.success)throw Error(result.error||'서버에 저장하지 못했어요.');return result.data;
}
async function loadPairRecords(){
 const data=await pairRequest('list');PAIR_ADMIN=data.admin;S.csrf=data.csrf;PAIR_DOCS={};
 PAIR_SAMPLES=data.records.map(record=>{PAIR_DOCS[record.id]=record.document;const w=record.document.original;return {id:record.id,pairEnglish:w.pairEnglish,pairName:w.pairName,pairCatch:w.pairCatch,names:w.chars.map(c=>c.spoilers?.name?'■■■■■■':c.name),codes:w.chars.map(c=>c.code),catch:w.chars.map(c=>c.catch),quotes:w.chars.map(c=>c.quote),relation:w.relation,date:w.dayDate,tags:w.tags||'',listOnly:w.listOnly};});
}
async function saveServerPair(id,document){const saved=await pairRequest('save',{id:id==='new'?0:Number(id),document});PAIR_DOCS[saved.id]=saved.document;await loadPairRecords();return saved;}
const newPairItem={id:'new',pairName:'새 페어',pairEnglish:'',pairCatch:'',names:['',''],codes:['',''],catch:['',''],quotes:['',''],relation:'',date:'',tags:'',listOnly:false};
function readPair(id){
 const item=id==='new'?newPairItem:PAIR_SAMPLES.find(p=>p.id===id);const w=PAIR_DOCS[id]?.original;
 const chars=(w?.chars||item.names.map((name,i)=>({name,code:item.codes[i],catch:item.catch?.[i]||'',quote:item.quotes?.[i]||'',alias:name,sd:''}))).slice(0,5);
 return {...item,pointColor:pairPointColor(w?.pointColor||item.pointColor||(['#bcd7cc','#dfc3bd','#d9cea8'][(Number(id)||1)-1])),pairEnglish:w?.pairEnglish||item.pairEnglish,pairName:w?.pairName||item.pairName,pairCatch:w?.pairCatch??item.pairCatch,names:chars.map(c=>c.spoilers?.name?'■■■■■■':c.name),chars,codes:chars.map((c,i)=>c.code||item.codes[i]||''),relation:w?.relation||item.relation,cover:w?.cover||'',coverPosition:w?.coverPosition||{x:50,y:50},date:w?.dayDate??item.date,listOnly:Boolean(w?.listOnly??item.listOnly)};
}
async function posterImage(file,limit){
 if(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)||file.size>5*1024*1024)throw Error('5MB 이하의 이미지 파일을 선택해 주세요.');
 const image=await createImageBitmap(file),canvas=document.createElement('canvas'),scale=Math.min(1,limit/Math.max(image.width,image.height));canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);image.close();return canvas.toDataURL('image/webp',.86);
}
function imageUploadSource(label,onPick){
 const group=h('div',{class:'pair-source-tabs',role:'group','aria-label':label+' 첨부 방식'});group.value='imgur';
 for(const [key,text] of [['imgur','IMGUR'],['local','직접 첨부'],['link','주소 입력']])group.append(h('button',{type:'button','data-source':key,'aria-pressed':String(key==='imgur'),onclick:()=>{group.value=key;for(const button of group.children)button.setAttribute('aria-pressed',String(button.dataset.source===key));onPick(key);}},text));
 return group;
}
async function pairImageFile(file,limit,host){
 if(host!=='imgur')return posterImage(file,limit);
 if(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)||file.size>5*1024*1024)throw Error('5MB 이하의 JPG, PNG, GIF, WebP 파일을 선택해 주세요.');
 const form=new FormData();form.append('file',file);
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),60000);let response;
 try{response=await fetch(API+'?r=thumb_upload&host=imgur&board='+encodeURIComponent(BOARD),{method:'POST',credentials:'same-origin',headers:{'X-CSRF-Token':S.csrf},body:form,signal:controller.signal});}catch(error){throw Error(error.name==='AbortError'?'IMGUR 응답이 60초 안에 오지 않았어요. 잠시 후 다시 시도해 주세요.':'업로드 서버에 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.');}finally{clearTimeout(timeout);}
 let result;try{result=await response.json();}catch{throw Error('업로드 서버 응답 오류 (HTTP '+response.status+'). 파일 크기 제한과 서버 상태를 확인해 주세요.');}
 if(!response.ok||!result.success)throw Error(result.error||'IMGUR 업로드에 실패했어요.');
 if(!/^https:\/\/i\.imgur\.com\/[a-z0-9]+\.(?:png|jpe?g|gif|webp)$/i.test(result.data?.url||''))throw Error('IMGUR 이미지 주소를 확인할 수 없어요.');
 return result.data.url;
}
function normalizedImgurUrl(value){
 const raw=String(value||'').trim();if(!raw)return '';
 let u;try{u=new URL(raw);}catch{throw Error('Imgur 이미지 주소를 확인해 주세요.');}
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.port)throw Error('Imgur 이미지 주소를 확인해 주세요.');
 if(['imgur.com','www.imgur.com'].includes(u.hostname)&&/^\/[a-zA-Z0-9]+\/?$/.test(u.pathname))return 'https://i.imgur.com/'+u.pathname.split('/')[1]+'.png';
 if(u.hostname==='i.imgur.com'&&/^\/[a-zA-Z0-9]+\.(png|jpe?g|gif|webp)$/i.test(u.pathname))return 'https://i.imgur.com'+u.pathname;
 throw Error('앨범 주소 대신 i.imgur.com으로 시작하는 이미지 주소를 붙여넣어 주세요.');
}
const inkOn=hex=>{const v=[1,3,5].map(i=>parseInt(hex.substr(i,2),16));return (v[0]*299+v[1]*587+v[2]*114)/1000>150?'#111':'#fff';};
const charColor=(c,w)=>pairPointColor(c.themeColor,pairPointColor(w.pointColor));
function pairPointColor(value,fallback='#bcd7cc'){return /^#[0-9a-f]{6}$/i.test(value||'')?value.toLowerCase():fallback;}
function pairColorField(value){
 const initial=pairPointColor(value),picker=h('input',{type:'color',value:initial,'aria-label':'포인트 컬러 선택'}),code=h('input',{type:'text',name:'pointColor',value:initial,pattern:'#[0-9a-fA-F]{6}',maxlength:7,required:true,'aria-label':'포인트 컬러 코드',placeholder:'#bcd7cc',spellcheck:'false'}),sample=h('span',{class:'pair-color-sample'},'POINT');
 function preview(next){sample.style.setProperty('--color',next);}
 picker.onchange=picker.oninput=()=>{code.value=picker.value;code.setCustomValidity('');preview(picker.value);};
 code.oninput=()=>{const valid=/^#[0-9a-f]{6}$/i.test(code.value);code.setCustomValidity(valid?'':'#과 여섯 자리 색상 코드를 입력해 주세요. 예: #e5aa7a');if(valid){picker.value=code.value;preview(code.value);}};
 preview(initial);return h('div',{class:'field pair-color-field'},h('span',null,'포인트 컬러'),h('div',{class:'pair-color-controls'},picker,code,sample),h('small',null,'색상표를 누르거나 HEX 코드를 입력하세요. 저장하면 배지·장식·상세 강조색에 적용됩니다.'));
}
function imagePosition(value,fallback={x:50,y:50}){return {x:Math.max(0,Math.min(100,Number.isFinite(value?.x)?value.x:fallback.x)),y:Math.max(0,Math.min(100,Number.isFinite(value?.y)?value.y:fallback.y)),s:Math.max(1,Math.min(3,Number.isFinite(value?.s)?value.s:1))};}  // s = 확대 배율(1~3)
function posterCropRatio(id){const card=[...view.querySelectorAll('.pair-poster')].find(el=>el.dataset.pairId===String(id)),r=card?.getBoundingClientRect();return r?.height?r.width/r.height:(innerWidth<700?1.65:3.2);}
function cropEditor(preview,config){
 let point=imagePosition(config.position),drag=null;preview.classList.add('pair-crop-preview');if(config.bleed)preview.classList.add('pair-crop-poster');preview.style.aspectRatio=String(config.ratio||3.2);
 const x=h('input',{type:'range',min:0,max:100,step:1,value:point.x,'aria-label':'이미지 가로 위치'}),y=h('input',{type:'range',min:0,max:100,step:1,value:point.y,'aria-label':'이미지 세로 위치'}),z=h('input',{type:'range',min:1,max:3,step:0.05,value:point.s,'aria-label':'이미지 확대 축소'}),readout=h('output');
 function update(notify=true){const img=preview.querySelector('img');if(img){img.style.objectPosition=point.x+'% '+point.y+'%';img.style.transformOrigin=point.x+'% '+point.y+'%';img.style.scale=String(point.s);img.draggable=false;}x.value=point.x;y.value=point.y;z.value=point.s;readout.textContent=Math.round(point.x)+'% / '+Math.round(point.y)+'% / '+Math.round(point.s*100)+'%';if(notify)config.onChange({...point});}
 x.oninput=()=>{point.x=Number(x.value);update();};y.oninput=()=>{point.y=Number(y.value);update();};z.oninput=()=>{point.s=Number(z.value);update();};
 preview.onpointerdown=e=>{const img=preview.querySelector('img');if(!img?.naturalWidth||e.button!==0)return;const r=preview.getBoundingClientRect(),factor=config.bleed?1.03:1,scale=Math.max(r.width*factor/img.naturalWidth,r.height*factor/img.naturalHeight);drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:{...point},ox:img.naturalWidth*scale-r.width*factor,oy:img.naturalHeight*scale-r.height*factor};preview.setPointerCapture(e.pointerId);e.preventDefault();};
 preview.onpointermove=e=>{if(!drag||drag.id!==e.pointerId)return;if(drag.ox>1)point.x=Math.max(0,Math.min(100,drag.start.x-(e.clientX-drag.x)/drag.ox*100));if(drag.oy>1)point.y=Math.max(0,Math.min(100,drag.start.y-(e.clientY-drag.y)/drag.oy*100));update();};
 const finish=()=>drag=null;preview.onpointerup=finish;preview.onpointercancel=finish;
 const controls=h('div',{class:'pair-crop-controls'},h('p',{class:'subtle'},'표시 영역 미리보기 · 이미지를 드래그하거나 위치를 조절하세요. 프레임 밖은 잘립니다. 화면 너비와 포스터 높이에 따라 보이는 범위는 달라질 수 있어요.'),h('div',{class:'pair-crop-sliders'},h('label',{class:'field'},'가로 위치',x),h('label',{class:'field'},'세로 위치',y),...(config.bleed?[h('label',{class:'field pair-crop-zoom'},'확대 / 축소',z)]:[])),readout,h('button',{type:'button',class:'outline',onclick:()=>{point={x:50,y:50,s:1};update();}},'가운데로'));
 update(false);return {controls,refresh:()=>update(false)};
}
function pairImagePicker({label,value='',limit=640,onChange,onBusy=()=>{},crop=null}){
 const box=h('section',{class:'pair-image-picker'}),preview=h('div',{class:'pair-image-preview'}),source=imageUploadSource(label,key=>{file.hidden=key==='link';urlField.hidden=key!=='link';applyButton.hidden=key!=='link';hint.textContent=key==='imgur'?'IMGUR 파일 첨부에는 관리자 설정의 Client-ID를 사용합니다.':key==='local'?'홈페이지 서버에 이미지를 저장합니다.':'기존 Imgur 이미지 주소는 키 없이 사용할 수 있어요.';}),file=h('input',{type:'file',accept:'image/png,image/jpeg,image/webp,image/gif','aria-label':label+' 파일'}),url=h('input',{type:'url',placeholder:'https://i.imgur.com/…png','aria-label':label+' Imgur 주소',value:/^https?:/.test(value)?value:''}),status=h('p',{class:'subtle',role:'status'});let current=value,selectedPreview='';const cropping=crop?cropEditor(preview,crop):null;
 const retry=h('button',{type:'button',class:'outline',hidden:true,onclick:()=>file.onchange()},'다시 업로드');
 const urlField=h('label',{class:'field'},'Imgur 이미지 주소',url),applyButton=h('button',{type:'button',class:'outline',onclick:()=>apply()},'주소 미리보기'),hint=h('small',null,'IMGUR 파일 첨부에는 관리자 설정의 Client-ID를 사용합니다.');urlField.hidden=true;applyButton.hidden=true;
 function render(src){preview.replaceChildren();if(!src)return;const img=h('img',{src,alt:label+' 미리보기',referrerpolicy:'no-referrer'});img.onerror=()=>{status.textContent='이미지를 불러오지 못했어요. 주소와 공개 여부를 확인해 주세요.';};preview.append(img);cropping?.refresh();}
 function apply(showError=true){try{const next=normalizedImgurUrl(url.value);if(!next){if(showError)status.textContent='Imgur 이미지 주소를 붙여넣어 주세요.';return;}current=next;if(showError)url.value=next;render(next);onChange(next);status.textContent='주소를 적용했어요. 미리보기를 확인하고 저장해 주세요.';}catch(error){if(showError)status.textContent=error.message;}}
 file.onchange=async()=>{const chosen=file.files[0];if(!chosen)return;retry.hidden=true;status.dataset.state='uploading';status.textContent='이미지 확인 중…';onBusy(1);box.querySelectorAll('button,input').forEach(el=>el.disabled=true);const previous=current;
  try{if(!['image/png','image/jpeg','image/webp','image/gif'].includes(chosen.type)||chosen.size>5*1024*1024)throw Error('5MB 이하의 이미지 파일을 선택해 주세요.');selectedPreview=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('선택한 파일을 읽지 못했어요.'));reader.readAsDataURL(chosen);});render(selectedPreview);status.textContent=source.value==='imgur'?'IMGUR 업로드 중… 서버 응답까지 수십 초 걸릴 수 있어요.':'선택한 이미지 미리보기 · 처리하는 중…';const next=await pairImageFile(chosen,limit,source.value);if(!box.isConnected)return;current=next;onChange(next);url.value=/^https?:/.test(next)?next:'';render(next);status.dataset.state='success';status.textContent='업로드 완료 · 저장하면 페어에 반영됩니다.';}catch(error){if(box.isConnected){render(selectedPreview||previous);retry.hidden=false;status.dataset.state='error';status.textContent='업로드 실패 · '+error.message+' 선택한 이미지 미리보기만 표시하며 아직 저장되지 않았어요.';}}finally{box.querySelectorAll('button,input').forEach(el=>el.disabled=false);onBusy(-1);}};
 url.oninput=()=>apply(false);url.onchange=()=>apply();url.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();apply();}};
 const clear=h('button',{type:'button',class:'outline pair-clear','aria-label':'이미지 비우기',title:'이미지 비우기',onclick:()=>{current='';selectedPreview='';retry.hidden=true;status.dataset.state='';url.value='';file.value='';render('');onChange('');status.textContent='이미지를 비웠어요. 저장하면 반영됩니다.';}},'✕');
 box.append(h('h4',null,label),source,h('div',{class:'pair-file-row'},file,clear),urlField,status,h('div',{class:'pair-image-actions'},applyButton,retry),...(cropping&&crop.side?[h('div',{class:'pair-crop-row'},preview,cropping.controls)]:[preview,...(cropping?[cropping.controls]:[])]),hint);render(value);return box;
}

function openListSettings(id){
 if(!PAIR_ADMIN)return;
 const p=readPair(id),root=view.querySelector('.pair-skin'),dialog=h('dialog',{class:'list-settings-dialog'}),form=h('form'),members=h('div',{class:'list-member-fields'});let count=p.chars.length,pending=0,cover=p.cover,coverPosition=imagePosition(p.coverPosition);
 const draft=Array.from({length:5},(_,i)=>({...p.chars[i],name:p.chars[i]?.name||'',code:p.chars[i]?.code||'',sd:p.chars[i]?.sd||''}));
 const field=(label,name,value)=>h('label',{class:'field'},label,name==='pairCatch'?h('textarea',{name,maxlength:2000,rows:3},value):h('input',{name,value,maxlength:60,required:name==='pairName'}));
 const title=field('페어명','pairName',p.pairName),english=field('페어 영문명','pairEnglish',p.pairEnglish),catchphrase=field('페어 캐치프레이즈','pairCatch',p.pairCatch),num=h('select',{name:'memberCount','aria-label':'캐릭터 수'},...[2,3,4,5].map(n=>h('option',{value:n,selected:n===count},n+'명'))),onlyLabel=spCheck('listOnly',p.listOnly,null,'목록에만 표시'),only=onlyLabel.querySelector('input'),status=h('p',{class:'subtle',role:'status'}),save=h('button',{type:'submit',class:'primary'},'저장');
 const busy=delta=>{pending+=delta;save.disabled=pending>0;};const coverPicker=pairImagePicker({label:'대표 이미지',value:cover,limit:1600,onChange:value=>cover=value,onBusy:busy,crop:{bleed:true,position:coverPosition,ratio:posterCropRatio(id),onChange:v=>coverPosition=v}});const colorInput=pairColorField(p.pointColor);
 form.append(h('h2',null,'목록 설정'),h('p',{class:'subtle'},'2~5명까지 등록할 수 있어요. 3명 이상이면 상세에서 프로필 카드가 위에 일렬로 놓여요. 목록에만 표시하려면 아래 옵션을 켜 주세요.'),title,english,catchphrase,colorInput,field('키워드 (쉼표로 구분)','tags',p.tags.replace(/ · /g,', ')),field('D-day 기준일','dayDate',p.date),h('label',{class:'field'},'캐릭터 수',num),onlyLabel,coverPicker,members,status,h('div',{class:'dialog-actions'},h('button',{type:'button',class:'outline',onclick:()=>{dialog.close();dialog.remove();}},'취소'),save));
 form.querySelector('[name=dayDate]').type='date';form.classList.add('pair-grid2');[catchphrase,colorInput,coverPicker,members,status,form.lastElementChild].forEach(el=>el.classList.add('pair-wide'));onlyLabel.classList.add('pair-count-check');
 function collect(){members.querySelectorAll('[data-member]').forEach(section=>{const i=Number(section.dataset.member);draft[i].name=section.querySelector('[name=memberName]').value;draft[i].code=section.querySelector('[name=memberCode]').value;draft[i].spoilers={...(draft[i].spoilers||{}),name:section.querySelector('[name=memberNameSp]').checked,code:section.querySelector('[name=memberCodeSp]').checked};});}
 function draw(){members.replaceChildren();for(let i=0;i<count;i++){
  const c=draft[i],section=h('section',{'data-member':i,class:'list-member'}),picker=pairImagePicker({label:'캐릭터 '+(i+1)+' SD',value:c.sd,onChange:value=>c.sd=value,onBusy:busy});section.append(h('h3',null,'캐릭터 '+(i+1)),h('div',{class:'pair-sp-field'},field('이름','memberName',c.name),spCheck('memberNameSp',c.spoilers?.name)),h('div',{class:'pair-sp-field'},field('영문명 / 코드네임','memberCode',c.code),spCheck('memberCodeSp',c.spoilers?.code)),picker);section.querySelector('[name=memberName]').required=true;
  members.append(section);
 }}
 num.onchange=()=>{collect();count=Number(num.value);draw();};draw();
 form.onsubmit=async e=>{e.preventDefault();if(pending)return;collect();const all=structuredClone(PAIR_DOCS[id]||{});
 const f=new FormData(form);all.original={...(all.original||{}),pairName:String(f.get('pairName')).trim(),pairEnglish:String(f.get('pairEnglish')||'').trim(),pairCatch:String(f.get('pairCatch')||'').trim(),pointColor:pairPointColor(String(f.get('pointColor')||'')),listOnly:only.checked,tags:String(f.get('tags')||'').split(/[,，·]/).map(v=>v.trim()).filter(Boolean).join(' · '),cover,coverPosition,dayDate:String(f.get('dayDate')||''),chars:draft.slice(0,count).map(c=>({...c,name:c.name.trim(),code:c.code.trim(),alias:c.alias||c.name.trim()}))};
 save.disabled=true;try{await saveServerPair(id,all);}catch(error){status.textContent=error.message;save.disabled=false;return;}
 dialog.close();dialog.remove();showPairList();};
 if(id!=='new')form.querySelector('.dialog-actions').prepend(h('button',{type:'button',class:'outline',onclick:async()=>{if(!confirm('이 페어를 삭제할까요?'))return;try{await pairRequest('delete',{id:Number(id)});await loadPairRecords();dialog.close();dialog.remove();showPairList();}catch(error){status.textContent=error.message;}}},'페어 삭제'));dialog.append(form);root.append(dialog);dialog.showModal();
}
function dayCount(date){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return '날짜 미설정';
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const get=k=>Number(parts.find(x=>x.type===k).value),[y,m,d]=date.split('-').map(Number);
 const diff=Math.round((Date.UTC(get('year'),get('month')-1,get('day'))-Date.UTC(y,m-1,d))/86400000);
 return diff===0?'D-DAY':diff>0?'D+'+diff:'D−'+Math.abs(diff);
}
function fitBubble(stage,bubble){
 const im=stage?.querySelector(':scope>img');if(!im||!bubble)return;
 const probe=new Image();probe.crossOrigin='anonymous';
 probe.onload=()=>{try{
  // 말풍선은 머리 위에: 그림에서 보이는 맨 윗줄(머리 꼭대기)과 그 가로 중심을 재서 --ht/--hx로 넘겨요. (CORS로 못 읽으면 기본값)
  const nw=probe.naturalWidth,nh=probe.naturalHeight,sc=Math.min(1,240/Math.max(nw,nh)),cw=Math.max(1,Math.round(nw*sc)),ch=Math.max(1,Math.round(nh*sc)),cv=document.createElement('canvas');
  cv.width=cw;cv.height=ch;const g=cv.getContext('2d');g.drawImage(probe,0,0,cw,ch);const px=g.getImageData(0,0,cw,ch).data;
  im.style.top='0px';   // 재측정 시 이전 보정값이 offsetTop에 섞이지 않게
  const bw=im.clientWidth,bh=im.clientHeight,k=Math.min(bw/nw,bh/nh),dw=nw*k,dh=nh*k,offX=(bw-dw)/2,offY=(bh-dh)/2;
  let top=-1;for(let y=0;y<ch&&top<0;y++)for(let x=0;x<cw;x++)if(px[(y*cw+x)*4+3]>24){top=y;break;}
  if(top<0)return;
  let lo=Infinity,hi=-Infinity;for(let y=top;y<Math.min(ch,top+Math.max(3,Math.round(ch*.12)));y++)for(let x=0;x<cw;x++)if(px[(y*cw+x)*4+3]>24){if(x<lo)lo=x;if(x>hi)hi=x;}
  // 발끝 맞춤: 그림 아래쪽 투명 여백만큼 내려서 두 SD의 발끝이 같은 선(칸 아래)에 닿게 해요.
  let bot=ch-1;while(bot>top&&!(()=>{for(let x=0;x<cw;x++)if(px[(bot*cw+x)*4+3]>24)return true;return false;})())bot--;
  const drop=Math.min(18,Math.max(0,(ch-1-bot)/ch*dh));im.style.position='relative';im.style.top=drop.toFixed(1)+'px';
  stage.style.setProperty('--ht',(im.offsetTop+offY+top/ch*dh+drop).toFixed(1)+'px');
  stage.style.setProperty('--hx',(im.offsetLeft+offX+((lo+hi+1)/2/cw)*dw).toFixed(1)+'px');
 }catch(e){/* 캔버스를 읽을 수 없으면 기본 위치 */}};
 probe.src=im.currentSrc||im.src;
}
// 목록 포스터: SD마다 다른 하단 투명 여백을 재서, 발끝이 하단 구분선(뱃지/D-day 위 줄)에 맞닿게 맞춰요. (CORS로 못 읽으면 CSS 기본 위치 유지)
const footGapCache=new Map();
function footGap(src){
 if(!footGapCache.has(src))footGapCache.set(src,new Promise(resolve=>{
  const probe=new Image();probe.crossOrigin='anonymous';
  probe.onload=()=>{try{
   const nw=probe.naturalWidth,nh=probe.naturalHeight,sc=Math.min(1,400/Math.max(nw,nh)),cw=Math.max(1,Math.round(nw*sc)),ch=Math.max(1,Math.round(nh*sc)),cv=document.createElement('canvas');
   cv.width=cw;cv.height=ch;const g=cv.getContext('2d');g.drawImage(probe,0,0,cw,ch);const px=g.getImageData(0,0,cw,ch).data;
   let last=-1;for(let y=ch-1;y>=0&&last<0;y--)for(let x=0;x<cw;x++)if(px[(y*cw+x)*4+3]>24){last=y;break;}
   resolve(last<0?null:(ch-1-last)/ch);
  }catch(e){resolve(null);}};
  probe.onerror=()=>resolve(null);probe.src=src;
 }));
 return footGapCache.get(src);
}
function alignFeet(row){
 const footer=row.querySelector('.poster-footer'),slots=[...row.querySelectorAll('.poster-sd')].filter(s=>s.querySelector('img'));if(!footer||!slots.length)return;
 let token=0;
 const run=async()=>{const my=++token;
  const gaps=await Promise.all(slots.map(s=>{const im=s.querySelector('img');return im.naturalWidth?footGap(im.currentSrc||im.src):null;}));
  if(my!==token)return;
  slots.forEach(s=>{s.style.translate='';});   // 보정 전 위치에서 측정
  const line=footer.getBoundingClientRect().top;
  slots.forEach((s,i)=>{const im=s.querySelector('img'),gap=gaps[i];if(gap==null||!im.naturalWidth)return;
   const bw=im.clientWidth,bh=im.clientHeight;if(!bw||!bh)return;
   const rh=im.naturalHeight*Math.min(bw/im.naturalWidth,bh/im.naturalHeight),foot=im.getBoundingClientRect().bottom-gap*rh;
   s.style.translate='0 '+(line+1-foot).toFixed(1)+'px';});
 };
 slots.forEach(s=>{const im=s.querySelector('img');if(!im.complete)im.addEventListener('load',run,{once:true});});
 if(typeof ResizeObserver==='function')new ResizeObserver(run).observe(row);else run();
}
function depthMotion(element){
 const allowed=matchMedia('(hover: hover) and (pointer: fine)'),reduced=matchMedia('(prefers-reduced-motion: reduce)');let frame=0,x=0,y=0;
 const reset=()=>{cancelAnimationFrame(frame);frame=0;element.style.setProperty('--depth-x','0px');element.style.setProperty('--depth-y','0px');};
 element.addEventListener('pointermove',event=>{if(!allowed.matches||reduced.matches||event.pointerType==='touch')return;const r=element.getBoundingClientRect();x=((event.clientX-r.left)/r.width-.5)*2;y=((event.clientY-r.top)/r.height-.5)*2;if(!frame)frame=requestAnimationFrame(()=>{element.style.setProperty('--depth-x',(x*7).toFixed(2)+'px');element.style.setProperty('--depth-y',(y*4).toFixed(2)+'px');frame=0;});});
 element.addEventListener('pointerleave',reset);element.addEventListener('pointercancel',reset);
 reduced.addEventListener('change',reset);cleanups.push(()=>{reset();reduced.removeEventListener('change',reset);});
}
let pairReordering=false,pairListColumns=1;
async function movePair(id,delta){
 if(pairReordering)return;const ids=PAIR_SAMPLES.map(p=>Number(p.id)),from=ids.indexOf(Number(id)),to=from+delta;if(from<0||to<0||to>=ids.length)return;
 pairReordering=true;view.querySelectorAll('.pair-order-button').forEach(button=>button.disabled=true);[ids[from],ids[to]]=[ids[to],ids[from]];
 try{await pairRequest('reorder',{ids});await loadPairRecords();showPairList();toast('페어 순서를 저장했어요.');}catch(error){toast(error.message,true);}finally{pairReordering=false;view.querySelectorAll('.pair-order-button').forEach(button=>button.disabled=button.dataset.edge==='true');}
}
// 페이지 CSS에 맞춘 체크박스(기본 체크박스 아님) — 목록 설정·스포일러 등에서 같이 써요.
const spCheck=(name,checked,onChange,label='스포일러')=>{const input=h('input',{type:'checkbox',...(name?{name}:{}),checked:!!checked});if(onChange)input.addEventListener('change',()=>onChange(input.checked));return h('label',{class:'pair-check'},input,h('span',{class:'pair-check-box','aria-hidden':'true'}),label);};
function showPairList(){
 adminBox.replaceChildren(...(PAIR_ADMIN?[h('button',{type:'button',class:'btn',onclick:()=>openListSettings('new')},'+ WRITE')]:[]));   // 다른 게시판과 같은 공통 관리 바 위치
 const root=h('div',{class:'pair-skin pair-list-page'}),head=h('div',{class:'pair-list-head'}),list=h('div',{class:'pair-list'}),search=h('input',{type:'search',placeholder:'캐릭터 이름으로 검색','aria-label':'페어 검색'}),total=h('span',{class:'subtle'});
 const layouts=h('div',{class:'pair-layout-switch',role:'group','aria-label':'페어 목록 표시 방식'});
 function applyColumns(){root.dataset.columns=String(pairListColumns);for(const button of layouts.children)button.setAttribute('aria-pressed',String(Number(button.dataset.columns)===pairListColumns));}
 const LAYOUT_ICON={1:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><rect x="3.5" y="5" width="17" height="14"/><path d="M3.5 14h17"/></svg>',2:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><rect x="3.5" y="5" width="7" height="14"/><rect x="13.5" y="5" width="7" height="14"/></svg>'};
 for(const count of [1,2]){const b=h('button',{type:'button',class:'pair-iconbtn','data-columns':count,'aria-label':count+'열 보기',title:count+'열 보기',onclick:()=>{pairListColumns=count;applyColumns();}});b.innerHTML=LAYOUT_ICON[count];layouts.append(b);}applyColumns();
 head.append(total,layouts);root.append(head,list,h('div',{class:'pair-list-foot'},search));view.replaceChildren(root);
 const samples=PAIR_SAMPLES.map(item=>readPair(item.id));
 function fill(){const q=search.value.trim().toLowerCase(),rows=samples.filter(p=>(p.pairName+' '+p.names.join(' ')+' '+p.pairCatch+' '+p.relation).toLowerCase().includes(q));total.textContent=`페어 ${rows.length}`;list.replaceChildren();for(const p of rows){
  const background=p.cover?h('img',{class:'poster-background',src:p.cover,alt:'',loading:'lazy'}):null;if(background){const pos=imagePosition(p.coverPosition);background.style.objectPosition=pos.x+'% '+pos.y+'%';background.style.transformOrigin=pos.x+'% '+pos.y+'%';background.style.scale=String(pos.s);}
  const art=h('div',{class:'poster-characters','aria-label':p.names.join(' & ')+' SD'});
  p.names.forEach((name,i)=>{const slot=h('div',{class:'poster-sd'});if(p.chars[i]?.sd)slot.append(h('img',{src:p.chars[i].sd,alt:name+' SD'}));art.append(slot);});
  const text=h('div',{class:'poster-copy'},h('span',{class:'poster-index'},[/^\d{4}-\d{2}-\d{2}$/.test(p.date||'')?p.date.slice(2).replace(/-/g,''):'',p.chars.map(c=>c.spoilers?.code&&c.code?'■■■■■■':(c.code||'').split(' /')[0]).filter(Boolean).join(' & ')].filter(Boolean).join(' / ')),h('h2',{class:'poster-pair-name'},p.pairName),h('div',{class:'poster-names'},p.names.join(' / ')),h('p',{class:'poster-catchphrase'},p.pairCatch),h('div',{class:'poster-footer'},h('div',{class:'poster-keywords'},p.tags.split('·').map(tag=>h('span',{class:'poster-keyword'},tag.trim()))),h('strong',null,dayCount(p.date))));
  const wordmark=h('span',{class:'poster-wordmark','aria-hidden':'true'},p.pairEnglish.toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase()));
  const row=h(p.listOnly?'article':'a',{class:'pair-poster'+(p.chars.length>2?' multi-poster':''),...(p.listOnly?{'aria-label':p.pairName+' · 목록 전용'}:{href:'#/pair/'+p.id})},background,h('div',{class:'poster-shade','aria-hidden':'true'}),wordmark,text,art,h('span',{class:'poster-side-code'},p.pairEnglish?h('span',{class:'poster-side-label'},p.pairEnglish):null),h('span',{class:'poster-arrow','aria-hidden':!p.listOnly},p.listOnly?'목록 전용':'↗'));row.style.setProperty('--members',p.chars.length);row.style.setProperty('--poster-accent',p.pointColor);row.dataset.members=String(p.chars.length);row.dataset.pairId=p.id;const entry=h('div',{class:'poster-entry'},row,PAIR_ADMIN?h('div',{class:'poster-controls'},...[-1,1].map(delta=>{const edge=PAIR_SAMPLES.findIndex(item=>item.id===p.id)+delta<0||PAIR_SAMPLES.findIndex(item=>item.id===p.id)+delta>=PAIR_SAMPLES.length;return h('button',{type:'button',class:'outline pair-order-button','aria-label':p.pairName+(delta<0?' 위로 이동':' 아래로 이동'),'data-edge':String(edge),disabled:edge,onclick:()=>movePair(p.id,delta)},delta<0?'↑':'↓');}),h('button',{type:'button',class:'poster-settings',onclick:()=>openListSettings(p.id)},'목록 설정')):null);list.append(entry);depthMotion(row);alignFeet(row);
 }if(!rows.length)list.append(h('p',{class:'empty'},q?'검색된 페어가 없어요.':'아직 등록된 페어가 없어요.'));}
 search.addEventListener('input',fill);fill();
 root.append(h('p',{class:'pair-list-note'},PAIR_ADMIN?'목록 설정에서 페어와 이미지를 서버에 저장할 수 있습니다.':''));
}

const safeText=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function initPair(pairId){
{const ht=view.querySelector('.hero-top'),hb=view.querySelector('.hero-bottom'),w=ht?.querySelector('#world');if(ht&&hb&&w){ht.classList.add('hero-title');w.after(hb);}}   // 한 줄 소개를 AU 이름 위에 겹쳐 올려요
const root=view.querySelector('.pair-skin'),$=s=>root.querySelector(s),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let worlds=structuredClone(PAIR_DOCS[pairId]),au='original',tab='album',logs=[],photos=[],revealed=new Set(),request=0;
const URL_THUMB=fid=>`https://drive.google.com/thumbnail?id=${encodeURIComponent(fid)}&sz=w480`,URL_TINY=fid=>`https://drive.google.com/thumbnail?id=${encodeURIComponent(fid)}&sz=w24`,URL_FULL=fid=>`https://lh3.googleusercontent.com/d/${encodeURIComponent(fid)}`,URL_PDF=fid=>`https://drive.google.com/file/d/${encodeURIComponent(fid)}/preview`;   // 앨범 게시판과 같은 Drive 주소
const LOCK_ICON='<span class="log-lock" role="img" aria-label="비밀번호 설정"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"><rect x="5" y="11" width="14" height="9"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></span>',maskText=t=>String(t||'').replace(/\S/gu,'■');   // TRPG 게시판과 같은 잠금 아이콘·가림 방식
// 스포일러: 체크한 항목은 흐리게 가리고, 상단 '스포일러 보기' 버튼을 눌렀을 때만 한꺼번에 보여줘요(새로고침하면 다시 가려져요).
let spoilersShown=false;
const spCls=flag=>flag&&!spoilersShown?' sp-hide':'';
// 가려진 동안에는 실제 글자 대신 고정 길이의 한 줄 자리표시자만 넣어요(글 길이·줄 수도 스포일러가 될 수 있고, 개발자 도구로도 원문이 안 보여요).
const SP_TEXT='■■■■■■';
const spText=(flag,t)=>flag&&!spoilersShown&&t?SP_TEXT:t;
const hasSpoilers=w=>(w.chars||[]).some(c=>Object.values(c.spoilers||{}).some(Boolean))||(w.timeline||[]).some(e=>e.spoiler)||Object.values(pairRoot().logTabs||{}).some(l=>(l.entries||[]).some(e=>e.spoiler));
function syncSpoilerBtn(){const b=$('#spoiler-toggle'),w=worlds[au];if(!b)return;b.hidden=!hasSpoilers(w);b.setAttribute('aria-pressed',String(spoilersShown));b.textContent=spoilersShown?'스포일러 가리기':'스포일러 보기';}
// 페이지 CSS에 맞춘 체크박스(기본 체크박스 아님). name이 있으면 FormData로, onChange가 있으면 콜백으로 값을 읽어요.
const withSp=(el,name,on)=>h('div',{class:'pair-sp-field'+(el.classList.contains('pair-wide')?' pair-wide':'')},el,spCheck(name,on));
const TAB_TYPES={closet:'AU 옷장',timeline:'타임라인'};   // 한 번만 추가하는 탭. 글 로그(log_*)는 이름을 정해 여러 개 추가해요
const isLog=k=>/^log_[a-z0-9]{1,12}$/.test(k);
// 예전 '관계' 필드(relation·relationshipA/B·notesA/B)에 내용이 있는 AU는 '관계란' 글 로그로 이어서 보여줘요(편집하면 글 로그로 저장).
const legacyLog=w=>{const c=(w.chars||[]).map(x=>({...x,name:spText(x.spoilers?.name,x.name)})),e=[];if(w.relation)e.push({title:'관계',text:w.relation});if(w.relationshipA||w.notesA)e.push({title:(c[0]?.name||'')+' → '+(c[1]?.name||'')+(w.relationshipA?' · '+w.relationshipA:''),text:w.notesA||''});if(w.relationshipB||w.notesB)e.push({title:(c[1]?.name||'')+' → '+(c[0]?.name||'')+(w.relationshipB?' · '+w.relationshipB:''),text:w.notesB||''});return e.length?{name:'관계란',entries:e}:null;};
const pairRoot=()=>worlds.original||worlds[au];   // 탭 구성·글 로그는 페어 전체에 귀속(AU마다 달라지지 않음)
const logOf=(w,id)=>{const o=pairRoot();return o.logTabs?.[id]??(id==='log_legacy'?legacyLog(o):null);};
const tabsOf=()=>{const o=pairRoot();return Array.isArray(o.extraTabs)?o.extraTabs.filter(k=>TAB_TYPES[k]||isLog(k)):[...(legacyLog(o)?['log_legacy']:[]),...((o.timeline||[]).length?['timeline']:[])];};
const tabName=(w,k)=>isLog(k)?(logOf(w,k)?.name||'글 로그'):TAB_TYPES[k];
const iconBtn=(txt,label,fn)=>h('button',{type:'button',class:'outline pair-clear','aria-label':label,title:label,onclick:fn},txt);
// 글 로그는 1열 카드 목록
const pairCards=(list,emptyMsg)=>{const rows=list.filter(x=>PAIR_ADMIN||x.body||x.head);return rows.length?`<div class="pair-cards one">${rows.map(x=>`<article class="card pcard">${x.head?`<h3 class="${spCls(x.spoiler).trim()}">${esc(spText(x.spoiler,x.head))}</h3>`:''}<p class="${spCls(x.spoiler).trim()}">${esc(spText(x.spoiler,x.body||''))||'<span class="subtle">내용을 입력해 주세요.</span>'}</p></article>`).join('')}</div>`:`<p class="empty">${emptyMsg}</p>`;};
function drawTabs(w){
 const nav=document.querySelector('.pair-tabs'),items=[['album','앨범'],['logs','TRPG 로그'],...tabsOf(w).map(k=>[k,tabName(w,k)])];
 nav.replaceChildren(...items.map(([k,label])=>{const b=h('button',{type:'button','data-tab':k,class:k===tab?'active':'','aria-current':k===tab?'page':'false'},label);if(k==='logs')b.append(' ',h('small',{id:'count'},String(logs.length).padStart(2,'0')));return b;}),...(PAIR_ADMIN?[h('button',{type:'button','data-add-tab':'1',class:'pair-tab-add','aria-label':'탭 추가',title:'탭 추가'},'+')]:[]));
}
const albumCat=()=>worlds.original?.albumCategory||worlds[au]?.albumCategory||0;   // 앨범 연동은 페어 전체 설정(기본 정보)
const defaultFields=[{id:'age',label:'나이'},{id:'gender',label:'성별'},{id:'height',label:'키'},{id:'job',label:'직업'}];
// 프로필 항목은 AU 단위(w.profileFields)로 한 번에 정하고, 캐릭터는 값(c.factValues)만 채워요. 없으면 기본 4개 + 예전 라벨.
const profileFields=w=>Array.isArray(w.profileFields)?w.profileFields:defaultFields.map(f=>({id:f.id,label:w.chars?.[0]?.factLabels?.[f.id]||f.label}));
const factValue=(c,id)=>Object.hasOwn(c.factValues||{},id)?c.factValues[id]:(c[id]||'');
function drawWorldOptions(){const select=$('#au');select.replaceChildren(...Object.entries(worlds).map(([key,w])=>h('option',{value:key,selected:key===au},w.title||(key==='original'?'오리지널':'AU'))));}
drawWorldOptions();

function sd(i,world=au){const c=worlds[world].chars[i];return c.sd?`<img class="sd uploaded-sd" src="${esc(c.sd)}" alt="${esc(spText(c.spoilers?.name,c.name))} SD">`:'<div class="sd sd-empty" aria-hidden="true"></div>';}
function portrait(c,i){
 return c.portrait ? `<img src="${esc(c.portrait)}" alt="${esc(spText(c.spoilers?.name,c.name))} 두상" class="portrait-image" style="object-position:${imagePosition(c.portraitPosition,{x:50,y:0}).x}% ${imagePosition(c.portraitPosition,{x:50,y:0}).y}%">` : `<div class="portrait-placeholder"><svg viewBox="0 0 120 140" aria-hidden="true"><circle cx="60" cy="48" r="24"/><path d="M17 134v-18c0-31 19-43 43-43s43 12 43 43v18"/></svg><span>두상 이미지 첨부</span></div>`;
}
function renderHero(){
 const w=worlds[au];root.style.setProperty('--poster-accent',pairPointColor(w.pointColor));root.style.setProperty('--pt',pairPointColor(w.pointColor));{const hex=pairPointColor(w.pointColor),v=[1,3,5].map(i=>parseInt(hex.substr(i,2),16));root.style.setProperty('--pt-ink',(v[0]*299+v[1]*587+v[2]*114)/1000>150?'#111':'#fff');}root.style.setProperty('--pnk',pairPointColor(w.pointColor));$('#pair-day').innerHTML=`<strong>${esc(dayCount(w.dayDate))}</strong>`;$('#world').textContent=w.en;$('#relation').textContent=w.relation;$('.hero-bottom').hidden=!w.relation;
 {const hero=root;let cv=hero.querySelector(':scope>.hero-cover');
  const topImg=w.banner||w.cover;if(!topImg){cv?.remove();}else{if(!cv){cv=h('div',{class:'hero-cover','aria-hidden':'true'},h('img',{alt:'',referrerpolicy:'no-referrer'}));hero.querySelector(':scope>.pair-detail-nav').after(cv);if(!root.dataset.depth){root.dataset.depth='1';depthMotion(root);}}
   const im=cv.firstChild,pos=imagePosition(w.banner?w.bannerPosition:w.coverPosition);im.src=topImg;im.style.objectPosition=pos.x+'% '+pos.y+'%';im.style.transformOrigin=pos.x+'% '+pos.y+'%';im.style.scale=String(pos.s);
   let cc=cv.querySelector('.cover-copy');if(!cc){cc=h('div',{class:'cover-copy'});cv.append(cc);}   // 목록 포스터와 같은 타이포 구성
   cc.replaceChildren(h('span',{class:'cover-index'},[/^\d{4}-\d{2}-\d{2}$/.test(w.dayDate||'')?w.dayDate.slice(2).replace(/-/g,''):'',w.chars.map(c=>c.spoilers?.code&&!spoilersShown?SP_TEXT:(c.code||'').split(' /')[0]).filter(Boolean).join(' & ')].filter(Boolean).join(' / ')),h('strong',{class:'cover-name'},w.pairName),h('span',{class:'cover-names'},w.chars.map(c=>spText(c.spoilers?.name,c.name)).join(' / ')),w.pairCatch?h('p',{class:'cover-catch'},w.pairCatch):null,h('strong',{class:'cover-day'},dayCount(w.dayDate)),w.pairEnglish?h('span',{class:'cover-word','aria-hidden':'true'},w.pairEnglish):null);}}
 w.chars.forEach((c,i)=>{
  if(!$('#char'+i))return;
  const col=charColor(c,w),ink=pairPointColor(c.bubbleInk,inkOn(col));
  $('#char'+i).innerHTML=`<div class="sd-stage" role="button" tabindex="0" aria-label="${esc(spText(c.spoilers?.name,c.name))} SD 누르면 말해요" style="--glow:${col}">${c.quote?`<div class="sd-bubble ${i?'right':'left'}${spCls(c.spoilers?.quote)}"${Number.isFinite(c.bubbleY)?'':' data-auto="1"'} style="--bubble-bg:${col};--bubble-ink:${ink};--by:${Number.isFinite(c.bubbleY)?Math.max(0,Math.min(100,c.bubbleY)):8}%">${esc(spText(c.spoilers?.quote,c.quote))}</div>`:''}${sd(i)}</div><div class="char-meta${spCls(c.spoilers?.code)}">${esc(spText(c.spoilers?.code,c.code))}</div><h2 class="${spCls(c.spoilers?.name).trim()}">${esc(spText(c.spoilers?.name,c.name))}</h2><div class="catch${spCls(c.spoilers?.catch)}">${esc(spText(c.spoilers?.catch,c.catch))}</div>`;
  fitBubble($('#char'+i+' .sd-stage'),$('#char'+i+' .sd-bubble'));
  {const stage=$('#char'+i+' .sd-stage'),im=stage.querySelector('.sd'),bub=stage.querySelector('.sd-bubble');   // SD를 누르면 뽀용! 하고 말풍선이 나왔다 사라져요
   const talk=()=>{if(im){im.classList.remove('sd-pop');void im.offsetWidth;im.classList.add('sd-pop');}
    if(bub){stage.classList.add('talking');clearTimeout(stage._t);stage._t=setTimeout(()=>stage.classList.remove('talking'),4200);}};
   stage.addEventListener('click',talk);stage.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();talk();}});
   im?.addEventListener('animationend',()=>im.classList.remove('sd-pop'));}
  if(!root.dataset.fit){root.dataset.fit='1';let t=0;const onResize=()=>{clearTimeout(t);t=setTimeout(()=>{if(root.isConnected)[0,1].forEach(k=>fitBubble($('#char'+k+' .sd-stage'),$('#char'+k+' .sd-bubble')));},150);};addEventListener('resize',onResize);cleanups.push(()=>removeEventListener('resize',onResize));}
  $('#side'+i).innerHTML=`<button class="portrait-upload" type="button" data-edit-character="${i}" aria-label="${esc(spText(c.spoilers?.name,c.name))} 두상 이미지">${portrait(c,i)}</button><div class="side-identity"><span class="side-code${spCls(c.spoilers?.code)}">${esc(spText(c.spoilers?.code,c.code))}</span><h2 class="${spCls(c.spoilers?.name).trim()}">${esc(spText(c.spoilers?.name,c.name))}</h2><p class="${spCls(c.spoilers?.catch).trim()}">${esc(spText(c.spoilers?.catch,c.catch))}</p></div><dl class="character-facts">${profileFields(w).map(f=>`<div><dt>${esc(f.label)}</dt><dd class="${spCls(c.spoilers?.['fv:'+f.id]).trim()}">${esc(spText(c.spoilers?.['fv:'+f.id],factValue(c,f.id))||'—')}</dd></div>`).join('')}</dl><button class="side-edit" type="button" data-edit-character="${i}">프로필 수정</button>`;$('#side'+i).style.setProperty('--pt',col);$('#side'+i).style.setProperty('--pt-ink',inkOn(col));
 });
 document.querySelectorAll('[data-edit-character]').forEach(b=>{if(!PAIR_ADMIN){if(b.classList.contains('side-edit'))b.hidden=true;else{b.disabled=true;b.style.cursor='default';}}else b.onclick=()=>openEditor(Number(b.dataset.editCharacter));});
 syncSpoilerBtn();
}
function title(a,b){return `<div class="section-title"><h2>${a}</h2><span>${b}</span></div>`}
function render(){const w=worlds[au],a=esc(spText(w.chars[0].spoilers?.name,w.chars[0].name)),b=esc(spText(w.chars[1].spoilers?.name,w.chars[1].name));if(!['album','logs',...tabsOf(w)].includes(tab))tab='album';drawTabs(w);let html='';if(tab==='album')html=title('앨범',''+esc(w.title))+(albumCat()?(photos.length?`<div class="album-grid">${photos.map(albumCard).join('')}</div>`:'<p class="empty">이 카테고리에는 아직 사진이 없어요.</p>'):'<p class="empty">연결된 앨범이 없어요.'+(PAIR_ADMIN?' 상단 ‘기본 정보’에서 구글 드라이브 카테고리를 선택해 주세요.':'')+'</p>');
if(isLog(tab)){const lg=logOf(w,tab)||{name:'글 로그',entries:[]};html=title(lg.name,''+esc(w.title))+pairCards((lg.entries||[]).map(x=>({head:x.title,body:x.text,spoiler:x.spoiler})),'아직 글이 없어요.');}
if(tab==='closet')html=title('AU 옷장','AU를 선택하면 메인 프로필도 함께 바뀌어요')+`<div class="closet">${Object.entries(worlds).map(([k,v],i)=>`<button data-world="${k}" class="${k===au?'selected':''}"><span class="subtle">설정 0${i+1}</span><div class="mini-duo">${v.chars.map((_,ci)=>sd(ci,k)).join('')}</div><h3>${esc(v.title||(k==='original'?'오리지널':'AU'))}</h3><span class="subtle">${v.chars.map(c=>esc(spText(c.spoilers?.name,c.name))).join(' & ')} ↗</span></button>`).join('')}</div><p class="subtle">AU를 추가한 뒤 이미지 편집에서 해당 AU의 SD를 첨부하세요.</p>`;
if(tab==='timeline')html=title('타임라인',''+esc(w.title))+`<div class="timeline">${(w.timeline||[]).map(e=>`<article class="event"><time>${esc(e.date)}</time><h3 class="${spCls(e.spoiler).trim()}">${esc(spText(e.spoiler,e.title))}</h3><p class="${spCls(e.spoiler).trim()}">${esc(spText(e.spoiler,e.text))}</p></article>`).join('')}</div>`;
if(tab==='logs')html=title('TRPG 로그',`별칭 연결 · ${esc(w.chars.map(c=>c.spoilers?.name&&!spoilersShown?SP_TEXT:c.alias).join(' / '))}`)+`<div class="logs">${[...logs].sort((a,b)=>(a.played||'9999').localeCompare(b.played||'9999')||a.id-b.id)
.map((l,i)=>`<button class="log" data-log="${l.id}"><b class="log-no">${i+1}</b><div class="log-thumb${l.spoiler_thumb?' sp-blur':''}">${l.thumb?`<img src="${esc(l.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:''}</div><div class="log-copy"><div class="log-top">${l.rule?`<span class="log-badge">${esc(l.rule)}</span>`:''}${l.has_password?LOCK_ICON:''}<strong class="${l.spoiler?'sp-text':''}">${esc(l.spoiler?maskText(l.title):l.title)}</strong></div><small class="${l.spoiler_syn?'sp-text':''}">${esc(l.spoiler_syn?maskText(l.summary):(l.summary||''))}</small></div><span class="log-date">${esc(l.played)}</span></button>`).join('')||'<p class="empty">연결된 로그가 없어요.</p>'}</div><p class="subtle">등록한 별칭으로 연결된 TRPG 로그입니다. 원본 게시판의 열람 권한이 적용됩니다.</p>`;$('#content').innerHTML=html;syncSpoilerBtn();
 if(tab==='album')$('#content').querySelectorAll('.album-card img').forEach(im=>im.addEventListener('error',()=>{const ph=im.parentElement;ph.replaceChildren(h('span',{class:'broken'},im.dataset.pdf?'PDF':'불러오지 못했어요'));}));
 if(PAIR_ADMIN){const toolbar=h('div',{class:'pair-section-actions'});if(tab==='timeline')toolbar.append(sectionButton('타임라인 편집','timeline'),sectionButton('탭 삭제','tab-remove:timeline'));if(isLog(tab))toolbar.append(sectionButton('글 로그 편집','log-edit:'+tab),sectionButton('탭 삭제','tab-remove:'+tab));if(tab==='closet')toolbar.append(sectionButton('AU 추가','au-add'),sectionButton('AU 설정','au-settings'),sectionButton('SD / 이미지 편집','media'),sectionButton('탭 삭제','tab-remove:closet'));if(tab==='logs')toolbar.append(sectionButton('연결 별칭 편집','aliases'));$('#content').querySelector('.section-title')?.append(toolbar);}

}
async function changeWorld(value){au=value;$('#au').value=au;renderHero();logs=[];photos=[];render();const token=++request;loadAlbum(token);try{const data=await pairRequest('logs',null,'&id='+encodeURIComponent(pairId)+'&au='+encodeURIComponent(au));if(token!==request||!document.contains(root))return;logs=data.logs;$('#count').textContent=String(logs.length).padStart(2,'0');render();}catch(error){if(token===request&&document.contains(root))$('#content').innerHTML='<p class="empty">'+esc(error.message)+'</p>';}}
$('#au').onchange=e=>changeWorld(e.target.value);$('#spoiler-toggle').onclick=()=>{spoilersShown=!spoilersShown;renderHero();render();};document.querySelector('.pair-tabs').onclick=e=>{if(e.target.closest('[data-add-tab]')){openSection('tab-add');return;}const b=e.target.closest('[data-tab]');if(b){tab=b.dataset.tab;render()}};
$('#content').onclick=e=>{const edit=e.target.closest('[data-section-edit]');if(edit){openSection(edit.dataset.sectionEdit);return;}const w=e.target.closest('[data-world]');if(w){changeWorld(w.dataset.world);return}const s=e.target.closest('[data-spoil]');if(s){s.nextElementSibling.hidden=!s.nextElementSibling.hidden;s.textContent=s.nextElementSibling.hidden?'스포일러 · 눌러서 펼치기':'스포일러 접기';return}const ph=e.target.closest('[data-photo]');if(ph){openPhoto(Number(ph.dataset.photo));return;}const b=e.target.closest('[data-log]');if(b){const l=logs.find(x=>x.id===Number(b.dataset.log));if(l)location.href=l.url;}};
const isBig = id => (Math.imul(id, 2654435761) >>> 0) % 100 < 18;   // 사진 번호로 정하는 고정된 무작위: 새로고침해도 같은 사진이 크고, 새 사진이 올라와도 기존 사진은 안 바뀌어요
async function loadAlbum(token){
 photos=[];const cat=albumCat();if(!cat){render();return;}
 try{const data=await pairRequest('album',null,'&category='+encodeURIComponent(cat));if(token!==request||!document.contains(root))return;photos=data.photos;}catch(error){photos=[];}
 render();
}
// 앨범 게시판과 같은 카드(뱃지·묶음 겹침·캡션)와 라이트박스(오른쪽 댓글 패널 포함). 뱃지 색은 --pt = 페어 대표색을 그대로 써요.
function albumCard(p){
 const pdf=p.kind==='pdf',set=p.n>1,f=p.files[0];
 const ar=pdf?'.75':(p.w>0&&p.h>0?Math.min(2,Math.max(.5,p.w/p.h)):'');
 const sp=p.spoiler&&!spoilersShown;
 return `<button type="button" class="album-card${sp?' spoiler':''}${set?' stack':''}${(p.big>=0?p.big===1:isBig(p.id))?' big':''}" data-photo="${p.id}" aria-label="${esc(p.title)}${set?` (${p.n}장)`:''}${pdf?' (PDF)':''}${p.spoiler?' (스포일러)':''}"><span class="ph"${ar?` style="--ar:${ar}"`:''}><img src="${sp?URL_TINY(f.fid):URL_THUMB(f.fid)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"${pdf?' data-pdf="1"':''}></span><span class="album-badges"><span></span><span class="r">${pdf?'<span class="album-badge">PDF</span>':''}${set?`<span class="album-badge">${p.n}장</span>`:''}</span></span>${sp?'<span class="tag">SPOILER</span>':`<span class="cap">${esc(p.title)}</span>`}</button>`;
}
function openPhoto(id){
 let idx=photos.findIndex(x=>x.id===id);if(idx<0)return;
 const URL_STRIP=fid=>`https://drive.google.com/thumbnail?id=${encodeURIComponent(fid)}&sz=w120`;
 const opener=document.activeElement;let fileIdx=0,revealed=spoilersShown,stopComments=null,follow=null;
 const lb=h('div',{class:'lb pair-lb',role:'dialog','aria-modal':'true','aria-label':'사진 보기'});
 lb.style.setProperty('--pt',getComputedStyle(root).getPropertyValue('--pt').trim()||'#33fff8');
 const img=h('img',{alt:''}),pdfFrame=h('iframe',{class:'lb-pdf',title:'PDF 보기',sandbox:'allow-scripts allow-same-origin allow-popups',referrerpolicy:'no-referrer',hidden:true});
 const reveal=h('button',{type:'button',class:'lb-reveal',hidden:true},'스포일러 보기'),prev=h('button',{type:'button',class:'lb-nav lb-prev','aria-label':'이전 사진'},'‹'),next=h('button',{type:'button',class:'lb-nav lb-next','aria-label':'다음 사진'},'›');
 const fig=h('figure',{class:'lb-fig'},img,pdfFrame,reveal,prev,next),strip=h('div',{class:'lb-strip',role:'group','aria-label':'이 글의 파일',hidden:true});
 const title=h('strong'),meta=h('span'),close=h('button',{type:'button',class:'lb-x','aria-label':'닫기'},'✕'),comments=h('section',{class:'lb-comments','aria-label':'댓글'});
 lb.append(h('div',{class:'lb-main'},fig,strip),h('aside',{class:'lb-side'},h('div',{class:'lb-info'},h('div',{class:'lb-head'},title,meta),h('div',{class:'lb-tools'},close)),comments));
 const cur=()=>{const p=photos[idx];return p.files[Math.min(fileIdx,p.files.length-1)];};
 function unmount(){if(stopComments){stopComments();stopComments=null;}if(follow){follow.disconnect();follow=null;}comments.replaceChildren();}
 function showFile(){
  const p=photos[idx],f=cur(),hide=p.spoiler&&!revealed,isPdf=(f.pdf||f.kind==='pdf')&&!hide;
  img.alt=p.title;fig.classList.toggle('spoiler',hide);reveal.hidden=!hide;pdfFrame.hidden=!isPdf;img.hidden=isPdf;
  if(isPdf){const src=URL_PDF(f.fid);if(pdfFrame.getAttribute('src')!==src)pdfFrame.src=src;}else{pdfFrame.removeAttribute('src');img.src=hide?URL_TINY(f.fid):URL_FULL(f.fid);}
  strip.hidden=p.files.length<2;strip.classList.toggle('spoiler',p.spoiler&&!revealed);
  strip.replaceChildren(...(p.files.length<2?[]:p.files.map((ff,i)=>{const b=h('button',{type:'button',class:i===fileIdx?'on':'','aria-label':`${i+1} / ${p.files.length}`,onclick:()=>{fileIdx=i;showFile();}});
   b.append(h('img',{alt:'',loading:'lazy',referrerpolicy:'no-referrer',src:p.spoiler&&!revealed?URL_TINY(ff.fid):URL_STRIP(ff.fid)}));if(ff.pdf||ff.kind==='pdf')b.append(h('span',{class:'pdf'},'PDF'));return b;})));
 }
 function show(){
  const p=photos[idx];revealed=false;fileIdx=0;lb.scrollTop=0;
  title.textContent=p.title;meta.textContent=`${p.category||''} · ${(p.created_at||'').slice(0,10)}${p.files.length>1?` · ${p.files.length}장`:''}`;
  showFile();prev.hidden=idx===0;next.hidden=idx===photos.length-1;unmount();
  if(window.NHComments){   // 댓글은 앨범 게시판 사진과 같은 글(album_photo)에 달려요
   stopComments=NHComments.mount(comments,{target:'album_photo',id:p.id,session:()=>({admin:PAIR_ADMIN,csrf:S.csrf})});
   follow=new MutationObserver(()=>{const list=comments.querySelector('.comment-list');if(list)list.scrollTop=list.scrollHeight;});follow.observe(comments,{childList:true,subtree:true});
  }
 }
 function closeLb(){document.removeEventListener('keydown',onKey,true);unmount();lb.remove();document.body.style.overflow='';opener?.focus?.();}
 function onKey(e){
  if(e.target.closest&&e.target.closest('input,select,textarea')){if(e.key==='Escape'){if(e.target.value)e.target.blur();else closeLb();}return;}
  if(e.key==='Escape')closeLb();else if(e.key==='ArrowLeft')prev.click();else if(e.key==='ArrowRight')next.click();
 }
 reveal.onclick=()=>{revealed=true;showFile();};close.onclick=closeLb;
 prev.onclick=()=>{if(idx>0){idx--;show();}};next.onclick=()=>{if(idx<photos.length-1){idx++;show();}};
 fig.addEventListener('click',e=>{if(e.target===fig)closeLb();});
 document.addEventListener('keydown',onKey,true);document.body.append(lb);document.body.style.overflow='hidden';show();close.focus();
}
function sectionButton(label,mode){return h('button',{type:'button',class:'outline','data-section-edit':mode,onclick:event=>{event.stopPropagation();openSection(mode);}},label);}
function textField(label,name,value='',options={}){const control=options.multiline?h('textarea',{name,rows:3,maxlength:options.max||2000},value):h('input',{name,value,maxlength:options.max||200,type:options.type||'text',required:!!options.required});return h('label',{class:'field'},label,control);}
function launchEditor(label,build,commit){
 if(!PAIR_ADMIN)return;const editingAU=au,dialog=h('dialog',{class:'pair-section-dialog'}),form=h('form'),body=h('div'),status=h('p',{role:'status',class:'subtle'}),save=h('button',{type:'submit',class:'primary'},'저장');let pending=0;
 const busy=delta=>{pending+=delta;save.disabled=pending>0;};form.append(h('h2',null,label),h('p',{class:'subtle'},'편집 중인 AU · '+(worlds[editingAU].title||'오리지널')),body,status,h('div',{class:'dialog-actions'},h('button',{type:'button',class:'outline',onclick:()=>{dialog.close();dialog.remove();}},'취소'),save));
 const collect=build(body,busy,editingAU);
 form.onsubmit=async event=>{event.preventDefault();if(pending)return;save.disabled=true;try{const next=structuredClone(worlds),changed=commit(next[editingAU],new FormData(form),collect,next,editingAU),target=typeof changed==='string'?changed:editingAU;const result=await saveServerPair(pairId,next);worlds=result.document;au=target;drawWorldOptions();dialog.close();dialog.remove();await changeWorld(au);}catch(error){status.textContent=error.message;save.disabled=false;}};
 dialog.append(form);root.append(dialog);dialog.showModal();
}
function openEditor(index){openSection('character',index);}
function openSection(mode,index){
 const current=worlds[au];
 if(mode==='character'){
  const c=current.chars[index];let portrait=c.portrait||'',portraitPosition=imagePosition(c.portraitPosition,{x:50,y:0});
  launchEditor(c.name+' 프로필 편집',(body,busy)=>{
   body.append(pairImagePicker({label:c.name+' 두상',value:portrait,onBusy:busy,onChange:v=>portrait=v,crop:{position:portraitPosition,ratio:4/5,side:true,onChange:v=>portraitPosition=v}}));
   body.classList.add('pair-grid2');
   for(const [key,label] of [['name','이름'],['code','코드네임'],['catch','캐치프레이즈']]){const el=textField(label,key,c[key]||'',{required:key==='name'});if(key==='catch')el.classList.add('pair-wide');body.append(key==='catch'?withSp(el,'sp-catch',c.spoilers?.catch):key==='code'?withSp(el,'sp-code',c.spoilers?.code):key==='name'?withSp(el,'sp-name',c.spoilers?.name):el);}
   const quoteEl=textField('말풍선 대사','quote',c.quote||'',{max:80});quoteEl.classList.add('pair-wide');body.append(withSp(quoteEl,'sp-quote',c.spoilers?.quote));
   const baseColor=pairPointColor(current.pointColor),optColor=(label,name,value,fallback)=>{const hid=h('input',{type:'hidden',name,value:value||''}),pick=h('input',{type:'color',value:value||fallback,'aria-label':label,oninput:()=>{hid.value=pick.value;}}),reset=h('button',{type:'button',class:'outline pair-clear','aria-label':label+' 기본값',title:'기본값으로',onclick:()=>{hid.value='';pick.value=fallback;}},'↺');return h('div',{class:'field pair-opt-color'},label,h('div',{class:'pair-opt-color-row'},pick,reset,hid));};
   body.append(optColor('캐릭터 테마색 (비우면 페어 색)','themeColor',c.themeColor,baseColor),optColor('말풍선 글자색 (비우면 자동)','bubbleInk',c.bubbleInk,inkOn(charColor(c,current))),h('label',{class:'field pair-wide'},'말풍선 높이 (위 ↔ 아래)',h('input',{type:'range',name:'bubbleY',min:0,max:100,step:1,value:Number.isFinite(c.bubbleY)?c.bubbleY:8})));
   body.append(h('h3',null,'프로필 항목'),h('p',{class:'subtle'},'항목 이름은 상단의 ‘AU 설정’에서 한 번에 바꿀 수 있어요. 여기서는 내용만 채워요.'));
   for(const f of profileFields(current))body.append(withSp(textField(f.label,'fv-'+f.id,factValue(c,f.id),{max:200}),'sp-fv-'+f.id,c.spoilers?.['fv:'+f.id]));
  },(w,f)=>{const ch=w.chars[index];for(const key of ['name','code','catch','quote','themeColor','bubbleInk'])ch[key]=String(f.get(key)||'').trim();ch.bubbleY=Number(f.get('bubbleY'));ch.portrait=portrait;ch.portraitPosition=portraitPosition;ch.factValues={};ch.spoilers={};if(f.get('sp-catch'))ch.spoilers.catch=true;if(f.get('sp-code'))ch.spoilers.code=true;if(f.get('sp-name'))ch.spoilers.name=true;if(f.get('sp-quote'))ch.spoilers.quote=true;for(const pf of profileFields(w)){ch.factValues[pf.id]=String(f.get('fv-'+pf.id)||'').trim();if(f.get('sp-fv-'+pf.id))ch.spoilers['fv:'+pf.id]=true;}});return;
 }
 if(mode==='basic'){
  const openBasic=cats=>launchEditor('페어 기본 정보',body=>{for(const [key,label] of [['pairName','페어명'],['pairEnglish','페어 영문명'],['pairCatch','페어 캐치프레이즈']])body.append(textField(label,key,current[key]||'',{required:key==='pairName',multiline:key==='pairCatch'}));body.append(pairColorField(current.pointColor),textField('기념일','dayDate',current.dayDate||'',{type:'date'}),h('label',{class:'field'},'앨범 카테고리 (구글 드라이브 연동)',h('select',{name:'albumCategory'},h('option',{value:'0'},'연결 안 함'),...cats.map(c=>h('option',{value:String(c.id),selected:c.id===albumCat()},c.board+' · '+c.name+' ('+c.count+')')))),...(cats.length?[]:[h('p',{class:'subtle'},'앨범 게시판에 카테고리를 먼저 만들면 여기서 고를 수 있어요.')]));},(w,f,unused,next)=>{for(const key of ['pairName','pairEnglish','pairCatch','pointColor','dayDate'])w[key]=String(f.get(key)||'').trim();const cat=Number(f.get('albumCategory'))||0;(next.original||w).albumCategory=cat;if(w!==next.original)delete w.albumCategory;});
  pairRequest('album_cats').then(d=>openBasic(d.categories||[])).catch(()=>openBasic([]));return;
 }
 if(mode==='media'){
  let cover=current.cover||'',coverPosition=imagePosition(current.coverPosition),sd=current.chars.map(c=>c.sd||'');launchEditor('SD / 이미지 편집',(body,busy)=>{body.classList.add('pair-grid2');body.append(pairImagePicker({label:'대표 이미지',value:cover,limit:1600,onBusy:busy,onChange:v=>cover=v,crop:{bleed:true,position:coverPosition,ratio:posterCropRatio(pairId),onChange:v=>coverPosition=v}}));current.chars.forEach((c,i)=>body.append(pairImagePicker({label:c.name+' SD',value:sd[i],onBusy:busy,onChange:v=>sd[i]=v})));},w=>{w.cover=cover;w.coverPosition=coverPosition;w.chars.forEach((c,i)=>c.sd=sd[i]);});return;
 }
 if(['relation','relationshipA','relationshipB'].includes(mode)){
  const fields=mode==='relation'?[['relation','관계 소개']]:mode==='relationshipA'?[['relationshipA',current.chars[0].name+' → '+current.chars[1].name],['notesA','관계 메모']]:[['relationshipB',current.chars[1].name+' → '+current.chars[0].name],['notesB','관계 메모']];
  launchEditor('관계 편집',body=>fields.forEach(([key,label])=>body.append(textField(label,key,current[key]||'',{multiline:true,max:key.startsWith('notes')?3000:200}))), (w,f)=>fields.forEach(([key])=>w[key]=String(f.get(key)||'').trim()));return;
 }
 if(mode==='tab-add'){
  const free=Object.keys(TAB_TYPES).filter(k=>!tabsOf(current).includes(k));
  launchEditor('탭 추가',body=>{
   const kind=h('select',{name:'kind'},h('option',{value:'log'},'글 로그'),...free.map(k=>h('option',{value:k},TAB_TYPES[k]))),nameField=h('label',{class:'field'},'탭 이름',h('input',{name:'tabname',maxlength:30,placeholder:'예: 관계, 백스토리, 설정집'}));
   kind.onchange=()=>{nameField.hidden=kind.value!=='log';};
   body.append(h('label',{class:'field'},'종류',kind),nameField,h('p',{class:'subtle'},'글 로그는 제목과 내용을 카드로 쌓는 탭이에요. 기본 탭(앨범 · AU 옷장 · TRPG 로그)은 항상 보여요.'));
  },(w,f,unused,next)=>{const o=next.original||w,kind=String(f.get('kind'));let id=kind;if(kind==='log'){id='log_'+Math.random().toString(36).slice(2,8);o.logTabs={...(o.logTabs||{}),[id]:{name:String(f.get('tabname')||'').trim()||'글 로그',entries:[]}};}o.extraTabs=[...tabsOf(w),id];if(w!==o){delete w.extraTabs;delete w.logTabs;}tab=id;});return;
 }
 if(mode.startsWith('tab-remove:')){
  const kind=mode.slice(11),name=tabName(current,kind);
  launchEditor('탭 삭제',body=>body.append(h('p',null,'‘'+name+'’ 탭을 삭제할까요?'+(isLog(kind)?' 이 탭에 쓴 글도 함께 삭제돼요.':' 탭만 숨기고 내용은 지워지지 않아요. 다시 추가하면 그대로 보여요.'))),(w,f,unused,next)=>{const o=next.original||w;o.extraTabs=tabsOf(w).filter(k=>k!==kind);if(isLog(kind)&&o.logTabs)delete o.logTabs[kind];if(w!==o){delete w.extraTabs;delete w.logTabs;}tab='album';});return;
 }
 if(mode.startsWith('log-edit:')){
  const id=mode.slice(9),lg=logOf(current,id)||{name:'글 로그',entries:[]};
  launchEditor('글 로그 편집',body=>{
   const rows=h('div',{class:'pair-entry-rows'}),add=(e={title:'',text:''})=>{
    const row=h('div',{class:'pair-entry-row'},h('div',{class:'pair-entry-fields'},h('input',{name:'etitle',value:e.title,maxlength:100,placeholder:'제목','aria-label':'제목'}),h('textarea',{name:'etext',maxlength:3000,rows:4,placeholder:'내용','aria-label':'내용'},e.text),h('input',{type:'hidden',name:'espoiler',value:e.spoiler?'1':'0'}),spCheck(null,e.spoiler,v=>{row.querySelector('[name=espoiler]').value=v?'1':'0';})),h('div',{class:'pair-entry-btns'},iconBtn('↑','위로',()=>row.previousElementSibling?.before(row)),iconBtn('↓','아래로',()=>row.nextElementSibling?.after(row)),iconBtn('✕','글 삭제',()=>row.remove())));rows.append(row);};
   body.append(textField('탭 이름','tabname',lg.name,{required:true,max:30}),h('h3',null,'글'));
   (lg.entries||[]).forEach(add);body.append(rows,h('button',{type:'button',class:'outline',onclick:()=>add()},'+ 글 추가'));
  },(w,f,unused,next)=>{const o=next.original||w,t=f.getAll('etitle'),x=f.getAll('etext'),sp=f.getAll('espoiler');o.logTabs={...(o.logTabs||{}),[id]:{name:String(f.get('tabname')||'').trim()||'글 로그',entries:t.map((v,i)=>({title:String(v).trim(),text:String(x[i]||'').trim(),spoiler:sp[i]==='1'})).filter(e=>e.title||e.text)}};o.extraTabs=tabsOf(w);if(w!==o){delete w.extraTabs;delete w.logTabs;}});return;
 }
 if(mode==='aliases'){
  launchEditor('TRPG 연결 별칭',body=>current.chars.forEach((c,i)=>body.append(textField(c.name+' 별칭 (쉼표로 구분)','alias-'+i,c.alias||'',{max:1000}))), (w,f)=>w.chars.forEach((c,i)=>c.alias=String(f.get('alias-'+i)||'').trim()));return;
 }
 if(mode==='timeline'){
  launchEditor('타임라인 편집',body=>{const rows=h('div');function add(e={}){const row=h('section',{class:'pair-event-edit'},textField('날짜','event-date',e.date||'',{max:30}),textField('사건 이름','event-title',e.title||''),textField('내용','event-text',e.text||'',{multiline:true,max:3000}),spCheck('event-spoiler',e.spoiler),h('button',{type:'button',class:'outline',onclick:()=>row.remove()},'사건 빼기'));rows.append(row);}current.timeline.forEach(add);body.append(rows,h('button',{type:'button',class:'outline',onclick:()=>add()},'사건 추가'));return ()=>[...rows.children].map(row=>({date:row.querySelector('[name=event-date]').value,title:row.querySelector('[name=event-title]').value,text:row.querySelector('[name=event-text]').value,spoiler:row.querySelector('[name=event-spoiler]').checked}));},(w,f,collect)=>{w.timeline=collect();});return;
 }
 if(mode==='au-add'){
  launchEditor('AU 추가',body=>{body.append(textField('AU 이름','au-title','',{required:true,max:80}),h('label',{class:'field'},'프로필 가져오기',h('select',{name:'au-source'},h('option',{value:''},'새 프로필로 시작'),...Object.entries(worlds).map(([key,w])=>h('option',{value:key,selected:key===au},w.title||'오리지널')))));},(w,f,unused,next)=>{const name=String(f.get('au-title')||'').trim(),source=String(f.get('au-source')||''),key='au_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7);const added=structuredClone(next[source]||next.original);added.title=name;added.en=name;added.timeline=[];if(!source){for(const k of ['relation','relationshipA','relationshipB','notesA','notesB','cover','banner'])added[k]='';added.chars.forEach(c=>{for(const k of ['sd','portrait','age','gender','height','job','catch','quote'])c[k]='';c.factValues={};});}next[key]=added;return key;});return;
 }
 if(mode==='au-settings'){
  let banner=current.banner||'',bannerPosition=imagePosition(current.bannerPosition);
  const openAU=cats=>launchEditor('AU 설정',(body,busy)=>{
   const rows=h('div',{class:'pair-field-rows'}),add=(f={id:'',label:''})=>{const ib=(txt,label,fn)=>h('button',{type:'button',class:'outline pair-clear','aria-label':label,title:label,onclick:fn},txt),row=h('div',{class:'pair-field-row'},h('input',{type:'hidden',name:'fid',value:f.id}),h('input',{name:'flabel',value:f.label,maxlength:40,placeholder:'항목 이름','aria-label':'항목 이름'}),ib('↑','위로',()=>row.previousElementSibling?.before(row)),ib('↓','아래로',()=>row.nextElementSibling?.after(row)),ib('✕','항목 삭제',()=>row.remove()));rows.append(row);};
   body.append(textField('AU 이름','title',current.title||'',{required:true,max:80}),textField('상단 한 줄 소개 (비우면 숨김)','relation',current.relation||'',{max:200}),pairImagePicker({label:'상단 이미지 (이 AU 전용 · 비우면 대표 이미지를 써요)',value:banner,limit:1600,onBusy:busy,onChange:v=>banner=v,crop:{position:bannerPosition,ratio:3.2,onChange:v=>bannerPosition=v}}),h('h3',null,'프로필 항목'),h('p',{class:'subtle'},'두 캐릭터 프로필에 공통으로 쓰는 항목이에요. 여기서 항목을 정하면 각 캐릭터 프로필에서는 내용만 채워요.'));
   profileFields(current).forEach(add);body.append(rows,h('button',{type:'button',class:'outline',onclick:()=>add()},'+ 항목 추가'));
   if(au!=='original'){const flag=h('input',{type:'hidden',name:'au-delete',value:''});body.append(flag,h('h3',null,'AU 삭제'),h('p',{class:'subtle'},'이 AU의 프로필·타임라인·이미지가 모두 삭제돼요. 되돌릴 수 없어요.'),h('button',{type:'button',class:'outline pair-danger',onclick:e=>{if(!confirm('‘'+(current.title||'이 AU')+'’를 삭제할까요? 되돌릴 수 없어요.'))return;flag.value='1';e.currentTarget.form.requestSubmit();}},'이 AU 삭제'));}
  },(w,f,unused,next,editingAU)=>{if(f.get('au-delete')==='1'){delete next[editingAU];return 'original';}w.title=String(f.get('title')||'').trim();w.en=w.title;w.relation=String(f.get('relation')||'').trim();w.banner=banner;w.bannerPosition=bannerPosition;const ids=f.getAll('fid'),labels=f.getAll('flabel');w.profileFields=ids.map((id,i)=>({id:id||'f_'+Math.random().toString(36).slice(2,8)+i,label:String(labels[i]||'').trim()})).filter(x=>x.label);});
  openAU([]);return;
 }
}
$('#editor').remove();$('#edit').hidden=!PAIR_ADMIN;$('#edit').textContent='기본 정보';$('#edit').onclick=()=>openSection('basic');
if(PAIR_ADMIN){$('.pair-tools').append(sectionButton('AU 추가','au-add'),sectionButton('AU 설정','au-settings'));$('.hero-top').append(sectionButton('SD / 이미지 편집','media'));}
$('#closeDetail').onclick=()=>$('#detail').close();
changeWorld('original');

}
})();
