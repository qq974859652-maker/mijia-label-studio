'use strict';
const $ = id => document.getElementById(id);
const MM = 8, HEIGHT = 96, CUSTOM = ['labelName','isQR','lockMovementX','lockMovementY','lockScalingX','lockScalingY','lockRotation','qrText','qrCell','selectable','evented','timeModule','filamentId','filamentField','filamentMaxWidth','filamentBarcode','filamentTechnicalType','filamentColorLayout'];
let editorInitialized = false, initializing = false;
let lengthMM = 50, autoLength = true, lengthPadding = 2, zoom = 2, loading = false, history = [], historyIndex = -1, clipboard = null;
let connected = false, printing = false, previewReady = false, previewVersion = 0, previewHorizontal = '', printImage = '', toastTimer, previewTimer, printerJob = {}, printDocument = null, cancelRequested = false, batchSummary = '';
const canvas = new fabric.Canvas('label-canvas', {width:400,height:96,backgroundColor:'#ffffff',preserveObjectStacking:true,selectionColor:'#e8662a18',selectionBorderColor:'#e8662a',selectionLineWidth:1,selectionKey:'shiftKey'});
qrcode.stringToBytes = text => Array.from(new TextEncoder().encode(text));
fabric.Object.prototype.set({transparentCorners:false,cornerColor:'#ffffff',cornerStrokeColor:'#e8662a',borderColor:'#e8662a',cornerSize:8,padding:2});
const typeNames = {'i-text':'文字',text:'文字',textbox:'文字',rect:'矩形',circle:'圆形',line:'线条',image:'图片',group:'组合',activeSelection:'多选'};
let renderedLayerObjects=[];
function toast(message){$('toast').textContent=message;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),3200);}
function number(value,min,max){const n=Number(value);if(!Number.isFinite(n)||n<min||n>max)throw Error(tr("数值应在 {0} 到 {1} 之间","Enter a value between {0} and {1}.",min,max));return n;}
function documentData(){syncFilamentBarcodes(canvas.getObjects());return JSON.parse(JSON.stringify({format:'mijia-label-studio',version:1,name:$('doc-title').value.trim()||tr('未命名画板','Untitled artboard'),length:lengthMM,lengthMode:autoLength?'auto':'fixed',padding:lengthPadding,canvas:canvas.toJSON(CUSTOM)}));}
function saveDraft(){queueProjectSave();}
function refreshAutoLength(){const previous=lengthMM;if(autoLength)lengthMM=autoLabelLength(canvas.getObjects(),lengthPadding);$('auto-length').checked=autoLength;$('label-length').disabled=autoLength;$('label-length').value=lengthMM;$('length-padding').disabled=!autoLength;$('length-padding').value=lengthPadding;if(lengthMM!==previous)setZoom(zoom);return lengthMM;}
function commit(){if(loading)return;assertFontsReady();syncFilamentBarcodes(canvas.getObjects(),{notify:true});refreshAutoLength();const data=JSON.stringify(documentData());if(history[historyIndex]===data){update();return;}history=history.slice(0,historyIndex+1);history.push(data);if(history.length>60)history.shift();historyIndex=history.length-1;saveDraft();update();}
function validateDocument(data){
  if(!data||data.format!=='mijia-label-studio'||data.version!==1||!data.canvas||!Array.isArray(data.canvas.objects))throw Error(tr("这不是标签工坊的模板文件","This is not a Label Studio template."));
  number(data.length,10,150);if(typeof data.name!=='string'||data.name.length>60)throw Error(tr("模板名称无效","Invalid template name."));
  if(data.lengthMode!==undefined&&!['auto','fixed'].includes(data.lengthMode))throw Error(tr("标签长度模式无效","Invalid label length mode."));
  if(data.padding!==undefined&&(typeof data.padding!=='number'||!Number.isFinite(data.padding)||data.padding<0||data.padding>10))throw Error(tr("右侧留白应在 0 到 10 mm 之间","Right padding must be between 0 and 10 mm."));
  let count=0;
  function check(o,depth=0){if(++count>300||depth>8||!['i-text','text','textbox','rect','circle','line','image','group'].includes(o.type))throw Error(tr("模板包含不支持的对象或对象过多","This template has too many objects or contains an unsupported object."));
    for(const key of ['left','top','width','height','scaleX','scaleY','angle','strokeWidth','fontSize','radius'])if(o[key]!==undefined&&(typeof o[key]!=='number'||!Number.isFinite(o[key])||Math.abs(o[key])>20000))throw Error(tr("对象尺寸无效","Invalid object dimensions."));
    if(o.scaleX!==undefined&&o.scaleX<=0||o.scaleY!==undefined&&o.scaleY<=0)throw Error(tr("对象缩放无效","Invalid object scale."));
    if(o.timeModule!==undefined){if(!['i-text','text','textbox'].includes(o.type))throw Error(tr("时间组件必须为文字","A time field must be a text object."));validateTimeModule(o.timeModule);}
    validateFilamentObject(o);
    if(o.fontFamily!==undefined&&(typeof o.fontFamily!=='string'||!o.fontFamily.trim()||o.fontFamily.length>200))throw Error(tr("字体名称无效","Invalid font name."));
    if(o.text!==undefined&&(typeof o.text!=='string'||o.text.length>2000))throw Error(tr("文字内容过长","The text is too long."));
    if(o.type==='image'&&(typeof o.src!=='string'||!/^data:image\/(png|jpeg|gif|webp);base64,[a-zA-Z0-9+/=]+$/.test(o.src)||o.src.length>12000000))throw Error(tr("模板图片必须是嵌入的 PNG/JPEG/WebP/GIF","Template images must be embedded PNG, JPEG, WebP or GIF files."));
    if(o.filters?.length||o.clipPath||o.shadow||(o.fill!=null&&typeof o.fill==='object')||(o.stroke!=null&&typeof o.stroke==='object'))throw Error(tr("模板包含不支持的效果","This template contains unsupported effects."));
    if(o.type==='group'){if(!Array.isArray(o.objects))throw Error(tr("组合无效","Invalid group."));o.objects.forEach(c=>check(c,depth+1));}}
  if(data.canvas.backgroundImage||data.canvas.overlayImage||data.canvas.clipPath||(data.canvas.background!=null&&typeof data.canvas.background!=='string')||(data.canvas.overlay!=null&&typeof data.canvas.overlay!=='string'))throw Error(tr("不支持外部背景资源","External backgrounds are unsupported."));
  data.canvas.objects.forEach(o=>check(o));return data;
}
async function validateLabelImages(data){
  validateDocument(data);const images=[];function findImages(objects){for(const o of objects){if(o.type==='image')images.push(o.src);if(o.objects)findImages(o.objects);}}findImages(data.canvas.objects);
  for(const src of images){const img=await imageLoaded(src);if(img.width*img.height>16000000)throw Error(tr("模板图片像素过大，请先缩小","Reduce the image resolution before importing this template."));}
}
async function loadDocument(data,{record=true}={}){
  if(loading&&editorInitialized)throw Error(tr("画板正在载入，请稍候","The artboard is loading. Please wait."));loading=true;
  try{await ensureBundledFonts();await validateLabelImages(data);
    canvas.discardActiveObject();lengthMM=Number(data.length);autoLength=data.lengthMode==='auto';lengthPadding=data.padding??2;$('doc-title').value=data.name;
    await new Promise(resolve=>canvas.loadFromJSON(JSON.parse(JSON.stringify(data.canvas)),resolve));canvas.backgroundColor='#ffffff';restoreObjectState(canvas.getObjects());syncFilamentBarcodes(canvas.getObjects());refreshAutoLength();setZoom(zoom);
  }finally{loading=false;update();}
  if(record)commit();
}
function finishTextEditing(){const object=canvas.getActiveObject();if(object?.isEditing)object.exitEditing();}
async function travel(delta){if(loading||boardBusy)return;finishTextEditing();const next=historyIndex+delta;if(next<0||next>=history.length)return;historyIndex=next;await loadDocument(JSON.parse(history[next]),{record:false});saveDraft();update();}
function setZoom(value){zoom=Math.round(Math.max(.5,Math.min(6,value))*100)/100;canvas.setDimensions({width:Math.round(lengthMM*MM*zoom),height:Math.round(HEIGHT*zoom)});canvas.setZoom(zoom);const margin=12*zoom;$('paper').style.paddingTop=$('paper').style.paddingBottom=`${margin}px`;$('paper').style.setProperty('--paper-margin',`${margin}px`);$('paper-area').style.width=`${Math.round(lengthMM*MM*zoom)}px`;$('zoom-label').textContent=`${Math.round(zoom*100)}%`;$('paper-dimensions').textContent=`${lengthMM} × 15 mm`;$('grid-overlay').style.backgroundSize=`${MM*zoom}px ${MM*zoom}px`;drawRulers();refreshArtboardChrome();canvas.requestRenderAll();requestAnimationFrame(()=>canvas.calcOffset());}
function fit(){const longest=Math.max(lengthMM,...(currentProject?.boards||[]).map(board=>board.id===activeBoardId?lengthMM:board.document.length));setZoom(Math.min(3,Math.max(.5,($('workspace').clientWidth-160)/(longest*MM))));}
function drawRulers(){['ruler-top','ruler-left'].forEach(id=>$(id).replaceChildren());$('ruler-left').style.height=`${120*zoom}px`;for(let i=0;i<=lengthMM;i+=5){const s=document.createElement('span');s.textContent=i;s.style.left=`${i*MM*zoom}px`;$('ruler-top').append(s);}for(let i=0;i<=15;i+=3){const s=document.createElement('span');s.textContent=i;s.style.top=`${i*MM*zoom}px`;$('ruler-left').append(s);}}
function isText(o){return o&&['i-text','text','textbox'].includes(o.type);}
function selected(){return canvas.getActiveObjects();}
function bounds(o){return o.getBoundingRect(true,true);}
function update(){
  const objects=selected(),o=canvas.getActiveObject();$('undo').disabled=historyIndex<=0;$('redo').disabled=historyIndex>=history.length-1;
  $('selection-status').textContent=objects.length?tr('已选择 {0} 个对象','Selected: {0}',objects.length):tr('{0} 个对象 · 8 点 / mm','Objects: {0} · 8 dots/mm',canvas.getObjects().length);
  $('align-hint').textContent=objects.length>1?tr('相对选中对象','Relative to selection'):t('相对画布');$('object-type').textContent=o?(o.isQR?t('二维码'):t(typeNames[o.type])||tr('对象','Object')):t('未选择');
  $('empty-properties').hidden=!!o;$('object-properties').hidden=!o;$('text-properties').hidden=!isText(o);$('shape-properties').hidden=!o||!['rect','circle','line'].includes(o.type);
  for(const id of ['duplicate','delete','layer-up','layer-down'])$(id).disabled=!o;
  document.querySelectorAll('[data-align]').forEach(b=>b.disabled=!o);document.querySelectorAll('[data-distribute]').forEach(b=>b.disabled=objects.length<3);
  $('group').disabled=objects.length<2;$('ungroup').disabled=o?.type!=='group';
  if(o){const b=bounds(o);for(const [id,val] of [['prop-x',b.left/MM],['prop-y',b.top/MM+1.5],['prop-w',o.getScaledWidth()/MM],['prop-h',o.getScaledHeight()/MM],['prop-angle',o.angle||0]])$(id).value=Number(val.toFixed(2));
    if(isText(o)){$('prop-text').value=filamentEditorText(o);showSelectedFont(o.fontFamily);$('prop-fontsize').value=Number((o.fontSize/MM).toFixed(2));$('prop-textalign').value=o.textAlign||'left';$('text-bold').classList.toggle('active',o.fontWeight==='bold'||o.fontWeight>=600);$('text-italic').classList.toggle('active',o.fontStyle==='italic');$('text-underline').classList.toggle('active',!!o.underline);}
    if(['rect','circle','line'].includes(o.type)){$('prop-fill').value=o.fill||'transparent';$('prop-stroke').value=Number(((o.strokeWidth||0)/MM).toFixed(2));}}
  const content=contentBounds(canvas.getObjects()),outside=content&&(content.left<-.1||content.top<-.1||content.right>lengthMM*MM+.1||content.bottom>HEIGHT+.1);
  $('boundary-warning').textContent=outside?tr('部分内容超出打印区域，将被裁切','Content outside the printable area will be clipped.'):'';renderLayers();refreshTimeProperties();refreshPresetActions();refreshFilamentProperties();refreshArtboardChrome();$('font-compatibility-note').textContent=fontCompatibilityMessage(canvas.getObjects());
}
window.addEventListener('ui-language-change',()=>{if(editorInitialized)update();});
function renderLayers(){
 const list=$('layers'),objects=canvas.getObjects().slice().reverse(),sel=selected();
 // Keep buttons mounted while a property input blurs, so its pending click is not lost.
 if(objects.length!==renderedLayerObjects.length||objects.some((o,i)=>o!==renderedLayerObjects[i])){
  list.replaceChildren();
  for(const o of objects){
   const row=document.createElement('div'),select=document.createElement('button'),lock=document.createElement('button');
   select.onclick=()=>{canvas.setActiveObject(o);canvas.requestRenderAll();update();openFilamentMaterial(o);};
   lock.onclick=()=>{const v=!o.lockMovementX;o.set({lockMovementX:v,lockMovementY:v,lockScalingX:v,lockScalingY:v,lockRotation:v,selectable:!v,evented:!v});commit();};
   row.append(select,lock);list.append(row);
  }
  renderedLayerObjects=objects;
 }
 objects.forEach((o,i)=>{const row=list.children[i],[select,lock]=row.children;
  row.className='layer'+(sel.includes(o)?' selected':'')+(o.lockMovementX?' locked':'');
  select.textContent=`${objects.length-i}  ${templateLayerName(o)||o.text?.slice(0,18)||t(o.isQR?'二维码':typeNames[o.type])}`;select.title=select.textContent;
  lock.textContent=o.lockMovementX?tr('解锁','Unlock'):tr('锁定','Lock');lock.title=o.lockMovementX?tr('解锁图层','Unlock layer'):tr('锁定图层','Lock layer');
 });
 $('layer-count').textContent=tr('{0} 个对象','Objects: {0}',objects.length);
}
function addObject(o){canvas.add(o);canvas.setActiveObject(o);o.setCoords();canvas.requestRenderAll();commit();return o;}
function newText(text=tr('输入文字','Enter text')){assertFontsReady();return new fabric.IText(text,{left:16,top:24,fontFamily:'LabelSans',fontSize:24,fill:'#111111',fontWeight:'normal'});}
function setQRControls(o){o.set({lockUniScaling:true,lockScalingFlip:true});o.setControlsVisibility({mt:false,mb:false,ml:false,mr:false});}
function snapQRScale(o,value){const cell=o.qrCell||1;return Math.max(1,Math.round(value*cell))/cell;}
function createQR(text){const qr=qrcode(0,'M');qr.addData(text,'Byte');qr.make();const count=qr.getModuleCount()+8,cell=Math.floor(80/count);if(cell<1)throw Error(tr("二维码信息太长，12 mm 可打印区域无法清晰容纳，请缩短内容","Shorten the QR content to fit the 12 mm printable area."));const el=document.createElement('canvas');el.width=el.height=count*cell;const ctx=el.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,el.width,el.height);ctx.fillStyle='black';for(let y=0;y<qr.getModuleCount();y++)for(let x=0;x<qr.getModuleCount();x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*cell,(y+4)*cell,cell,cell);const o=new fabric.Image(el,{left:8,top:Math.floor((96-el.height)/2),isQR:true,qrText:text,qrCell:cell,labelName:'二维码'});setQRControls(o);return o;}
function selectObjects(objects){objects=objects.filter(o=>!o.lockMovementX);canvas.discardActiveObject();if(objects.length===1)canvas.setActiveObject(objects[0]);else if(objects.length>1)canvas.setActiveObject(new fabric.ActiveSelection(objects,{canvas}));canvas.requestRenderAll();update();}
function manipulate(fn){const objects=selected();if(!objects.length)return;canvas.discardActiveObject();fn(objects.filter(o=>!o.lockMovementX));objects.forEach(o=>o.setCoords());selectObjects(objects);commit();}
function align(mode){manipulate(objects=>{
  if(!objects.length)return;
  const boxes=objects.map(bounds),left=objects.length===1?0:Math.min(...boxes.map(b=>b.left)),top=objects.length===1?0:Math.min(...boxes.map(b=>b.top)),bottom=objects.length===1?HEIGHT:Math.max(...boxes.map(b=>b.top+b.height));
  let right=objects.length===1?lengthMM*MM:Math.max(...boxes.map(b=>b.left+b.width));
  if(objects.length===1&&autoLength&&['right','hcenter'].includes(mode)){
    const other=contentBounds(canvas.getObjects().filter(o=>o!==objects[0])),padding=lengthPadding*MM;
    const target=Math.min(150*MM,Math.max(10*MM,(other?.right||0)+padding,boxes[0].width+padding*(mode==='hcenter'?2:1)));
    right=mode==='right'?target-padding:target;
  }
  objects.forEach((o,i)=>{const b=boxes[i];if(mode==='left')o.left+=left-b.left;if(mode==='right')o.left+=right-b.left-b.width;if(mode==='hcenter')o.left+=(left+right-b.width)/2-b.left;if(mode==='top')o.top+=top-b.top;if(mode==='bottom')o.top+=bottom-b.top-b.height;if(mode==='vcenter')o.top+=(top+bottom-b.height)/2-b.top;});
});}
function distribute(axis){manipulate(objects=>{if(objects.length<3)return;const prop=axis==='x'?'left':'top',size=axis==='x'?'width':'height';objects.sort((a,b)=>bounds(a)[prop]-bounds(b)[prop]);const boxes=objects.map(bounds),start=boxes[0][prop],end=boxes.at(-1)[prop]+boxes.at(-1)[size],gap=(end-start-boxes.reduce((sum,b)=>sum+b[size],0))/(objects.length-1);let cursor=start;objects.forEach((o,i)=>{o[prop]+=cursor-boxes[i][prop];cursor+=boxes[i][size]+gap;});});}
function removeSelection(){const objects=selected().filter(o=>!o.lockMovementX);canvas.discardActiveObject();objects.forEach(o=>canvas.remove(o));canvas.requestRenderAll();commit();}
function copy(){assertFontsReady();const o=canvas.getActiveObject();if(!o)return;o.clone(clone=>{clipboard=clone;toast(tr("已复制对象","Object copied."));},CUSTOM);}
function paste(){assertFontsReady();if(!clipboard||!currentProject||boardBusy)return;const token=currentBoardToken();clipboard.clone(clone=>{if(!isCurrentBoardToken(token))return;remapFilamentIds([clone]);canvas.discardActiveObject();clone.set({left:clone.left+8,top:clone.top+4,evented:true});if(clone.type==='activeSelection'){clone.canvas=canvas;clone.forEachObject(o=>canvas.add(o));clone.setCoords();}else canvas.add(clone);canvas.setActiveObject(clone);clipboard.left+=8;clipboard.top+=4;canvas.requestRenderAll();commit();},CUSTOM);}
async function duplicate(){assertFontsReady();const o=canvas.getActiveObject(),token=currentBoardToken();if(!o)return;await new Promise(resolve=>o.clone(clone=>{clipboard=clone;resolve();},CUSTOM));if(isCurrentBoardToken(token))paste();}
function setProperty(id){const o=canvas.getActiveObject();if(!o||o.lockMovementX)return;try{
  if(o.filamentBarcode&&['prop-w','prop-h','prop-angle'].includes(id))throw Error(tr("商品条码使用固定打印点阵，请保持原尺寸与水平放置","Keep the barcode horizontal and at its original size to preserve its dot pattern."));
  if(id==='prop-x'||id==='prop-y'){const key=id==='prop-x'?'left':'top',position=number($(id).value,-500,500)-(id==='prop-y'?1.5:0);o.set(key,o[key]+position*MM-bounds(o)[key]);}
  if(id==='prop-w'||id==='prop-h'){const size=id==='prop-w'?o.getScaledWidth():o.getScaledHeight(),factor=number($(id).value,.1,150)*MM/size;if(o.isQR){const scale=snapQRScale(o,o.scaleX*factor);o.set({scaleX:scale,scaleY:scale});}else{o.set(id==='prop-w'?'scaleX':'scaleY',o[id==='prop-w'?'scaleX':'scaleY']*factor);}}
  if(id==='prop-angle')o.rotate(number($(id).value,-360,360));
  if(id==='prop-text'&&isText(o)&&!o.timeModule){if(isFilamentColor(o))setFilamentColorText(o,$(id).value);else{const old={text:o.text,fontSize:o.fontSize};o.set('text',$(id).value.slice(0,2000));fitFilamentType(o);if(isFilamentType(o)&&o.filamentMaxWidth&&o.width>o.filamentMaxWidth+.01){o.set(old);throw Error(tr("材料名称超出预留宽度，请缩短名称","The material name is too wide. Use a shorter name."));}}}
  if(id==='prop-font'&&isText(o)){assertFontsReady();o.set('fontFamily',$(id).value);}
  if(id==='prop-fontsize'&&isText(o))o.set('fontSize',number($(id).value,.8,12)*MM);
  if(id==='prop-textalign'&&isText(o))o.set('textAlign',$(id).value);
  if(id==='prop-fill')o.set('fill',$(id).value);
  if(id==='prop-stroke')o.set({stroke:'#111111',strokeWidth:number($(id).value,0,3)*MM});
  o.setCoords();canvas.requestRenderAll();commit();
 }catch(e){toast(e.message);update();}}
const presets=BUILTIN_TEMPLATES;
function savedTemplates(){try{const data=JSON.parse(localStorage.getItem('label-studio-templates')||'[]');return Array.isArray(data)?data:[];}catch{return [];}}
function renderTemplates(){
  const query=$('template-search').value.trim().toLowerCase(),category=$('template-category').value,list=$('templates'),saved=savedTemplates();list.replaceChildren();
  const all=[...presets.map(p=>({...p,preset:true,english:TEMPLATE_CATALOG_EN[p.id]})),...saved.map(t=>({...t,category:'我的模板',preset:false,english:null}))];
  const matches=all.filter(t=>(category==='all'||t.category===category)&&[t.name,t.category,t.caption,t.description,window.EN_UI[t.category],...(t.english||[])].filter(Boolean).join(' ').toLowerCase().includes(query));
  $('template-count').textContent=`${matches.length} / ${all.length}`;
  if(!matches.length){const empty=document.createElement('p');empty.className='muted';empty.textContent=tr('没有匹配的模板，试试其他分类或关键词。','No matching templates. Try another category or search term.');list.append(empty);}
  for(const t of matches){
    const english=t.preset&&uiLanguage()==='en'?t.english:null;
    const name=english?english[0]:t.name,caption=english?english[1]:t.caption;
    const card=document.createElement('div');card.className='template-card';card.dataset.templateId=t.id;
    const btn=document.createElement('button'),preview=document.createElement('div');preview.className='template-preview';
    const src=t.preset?`/static/template-previews/${encodeURIComponent(t.id)}.png`:t.thumbnail;
    if(src){const img=document.createElement('img');img.src=src;img.alt='';img.loading='lazy';img.onerror=()=>{preview.textContent=caption||name;};preview.append(img);}else preview.textContent=caption||name;
    const title=document.createElement('strong');title.textContent=name;
    const length=t.preset||t.document?.lengthMode==='auto'?tr('自动长','Auto length'):tr('{0} mm长','{0} mm long',t.length);
    const meta=document.createElement('small');
    meta.textContent=tr('{0} · 15 mm纸宽 · {1}','{0} · 15 mm tape · {1}',length,tr(t.category,window.EN_UI[t.category]))+(t.dynamic?tr(' · 动态时间',' · Print time'):'');
    btn.title=(english?english[2]:t.description)||name;btn.append(preview,title,meta);
    btn.onclick=async()=>{if(loading||boardBusy)return;try{if(t.preset)await applyPreset(t.id);else await addArtboard(t.document);}catch(e){toast(e.message);}};
    card.append(btn);
    if(!t.preset){const del=document.createElement('button');del.className='template-delete';del.textContent='×';del.setAttribute('aria-label',tr('删除模板 {0}','Delete template {0}',t.name));del.onclick=()=>{if(confirm(tr('删除模板“{0}”？','Delete template “{0}”?',t.name))){localStorage.setItem('label-studio-templates',JSON.stringify(saved.filter(x=>x.id!==t.id)));renderTemplates();}};card.append(del);}
    list.append(card);
  }
}
async function applyPreset(id){return addArtboard({...createTemplateDocument(id),lengthMode:'auto',padding:2});}
function download(data,name){const a=document.createElement('a');a.href=data;a.download=name;document.body.append(a);a.click();a.remove();}
function safeName(){return ($('doc-title').value||tr('标签','Label')).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_');}
function imageLoaded(src){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error(tr("图片无法解码","Could not decode this image.")));img.src=src;});}
async function rotatePNG(src,clockwise){const img=await imageLoaded(src),el=document.createElement('canvas');el.width=img.height;el.height=img.width;const ctx=el.getContext('2d');if(clockwise){ctx.translate(el.width,0);ctx.rotate(Math.PI/2);}else{ctx.translate(0,el.height);ctx.rotate(-Math.PI/2);}ctx.drawImage(img,0,0);return el.toDataURL('image/png');}
async function api(path,body){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),path==='/print'?240000:45000);try{const res=await fetch('/api'+path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:controller.signal});let data;try{data=await res.json();}catch{throw Error(t('本地服务没有返回有效响应，请检查启动窗口。'));}if(!res.ok||data.error)throw Error(deviceMessage(data.error)||tr('请求失败 ({0})','Request failed ({0})',res.status));return data;}catch(e){if(e.name==='AbortError')throw Error(path==='/print'?t('等待打印结果超时，结果未知；请先检查实际出纸，不要直接重复发送。'):t('请求超时，请检查蓝牙与本地服务。'));if(e instanceof TypeError)throw Error(t('无法连接本地服务，请重新运行启动脚本。'));throw e;}finally{clearTimeout(timer);}}
function printAvailable(){return connected&&!printing&&previewReady&&!previewFilamentIssues.length&&!printUncertainty&&!['unknown','printing'].includes(printerJob.state);}
let lastConnectionState=null;
function updateConnection(data){
  lastConnectionState=data;
  connected=!!data.connected;
  printerJob=printUncertainty?{state:'unknown',message:printUncertainty.message}:data.job||{};
  $('connect-open').classList.toggle('connected',connected);
  $('connection-label').textContent=connected?t('已连接')+(printerModel==='d110'?' D110':'')+(typeof data.battery==='number'?' · '+Math.round(data.battery)+'%':''):t('连接打印机');
  $('print-submit').disabled=!printAvailable();$('print-connect').hidden=connected;
  updateModelControls();
  if(!printing){
    const name=data.name||(printerModel==='d110'?t('精臣 D110'):t('米家标签打印机'));
    const success=printerJob.state==='success'?deviceMessage(printerJob.message):'';
    const status=deviceMessage(batchSummary)||success||(connected?tr('已连接 {0}','Connected to {0}',name):t('未连接打印机，可先导出预览。'));
    $('print-status').textContent=printerJob.state==='unknown'?(deviceMessage(printerJob.message)||t('打印结果未知，请核对出纸后断开并重新连接。')):status;
  }
}
let statusRequest=0;
async function refreshStatus(){
  const model=printerModel,request=++statusRequest;
  let state;
  try{state=model==='d110'?{connected:D110.connected(),name:t('精臣 D110'),job:{state:'idle'}}:await api('/status');}
  catch{state={connected:false};}
  if(request===statusRequest&&printerModel===model)updateConnection(state);
  return state;
}
let bluetoothScanSession=0,bluetoothScanBusy=false,bluetoothScanPasses=0,bluetoothScanLastCount=null;
let deviceLinkBusy=false;
const bluetoothScanResults=new Map();
function updateModelControls(){
  const busy=printing||bluetoothScanBusy||deviceLinkBusy;
  for(const key of ['printer-model','print-model']){$(key).value=printerModel;$(key).disabled=busy;}
  $('disconnect').disabled=busy||(!connected&&!printUncertainty);
  $('scan-devices').disabled=busy||(printerModel==='d110'&&connected);
}
function showModel(){
  const d110=printerModel==='d110';
  $('header-model').textContent=d110?t('精臣 NIIMBOT D110'):t('米家 MJBQDYJ1-WC');
  $('printer-connect-note').textContent=d110?t('使用电脑版 Edge 或 Chrome 选择原版 D110。装入 15 × 50 mm 间隙纸；本版待实机验证。'):t('打开打印机，放在电脑附近，并退出手机米家里的打印机页面。');
  $('device-list').hidden=d110;
  $('scan-devices').textContent=d110?t('选择并连接 D110'):t('扫描蓝牙设备');
  updateModelControls();
}
function choosePrinter(model){
  if(!['mijia','d110'].includes(model)||model===printerModel||printing||deviceLinkBusy||bluetoothScanBusy){updateModelControls();return;}
  printerOffsets[printerModel]=[$('print-offset-x').value,$('print-offset-y').value];
  printerModel=model;lastConnectionState=null;connected=false;batchSummary='';printerJob={};invalidatePreview();
  [$('print-offset-x').value,$('print-offset-y').value]=printerOffsets[model];
  try{sessionStorage.setItem('label-studio-printer',model);}catch{}
  readPrintGuard();resetBluetoothScan();showModel();
  $('print-submit').disabled=true;
  refreshStatus();
  if($('print-dialog').open)updatePreview();
}
async function linkDevice(action){
  if(deviceLinkBusy||bluetoothScanBusy||printing)return;
  deviceLinkBusy=true;updateModelControls();$('bluetooth-error').textContent='';
  try{
    await withDeviceLock(action);clearPrintGuardAfterConnect();
    await refreshStatus();
    if(!connected)throw Error(t('连接尚未建立，请重试。'));
    $('bluetooth-dialog').close();toast(t('打印机已连接'));
  }catch(e){$('bluetooth-error').textContent=deviceMessage(e.message);}
  finally{deviceLinkBusy=false;updateModelControls();}
}
async function unlinkDevice(){
  if(deviceLinkBusy||bluetoothScanBusy||printing)return;
  deviceLinkBusy=true;updateModelControls();
  try{
    await withDeviceLock(()=>printerModel==='d110'?D110.disconnect():api('/disconnect',{}));
    markPrintDisconnected();await refreshStatus();toast(t('蓝牙已断开'));
  }catch(e){$('bluetooth-error').textContent=deviceMessage(e.message);}
  finally{deviceLinkBusy=false;updateModelControls();}
}
function bluetoothDeviceName(device){const name=typeof device.name==='string'?device.name.trim():'';return ['', '未命名蓝牙设备','未知蓝牙设备'].includes(name)?'':name;}
function bluetoothPrinterHint(device){return !!device.compatible||/MJBQDYJ1[-_ ]?WC|xiaomi[._ ]printer[._ ]label|米家.*标签打印/i.test(bluetoothDeviceName(device));}
function resetBluetoothScan(){
  ++bluetoothScanSession;bluetoothScanResults.clear();bluetoothScanPasses=0;bluetoothScanLastCount=null;$('bluetooth-error').textContent='';
  showBluetoothScanPrompt();
}
function showBluetoothScanPrompt(){
  const note=document.createElement('p');note.className='muted';note.textContent=bluetoothScanBusy?t('上一轮扫描正在结束，请稍候。'):t('点击扫描，接收附近蓝牙设备的广播。');$('device-list').replaceChildren(note);
}
function renderBluetoothScan(failed=false){
  const list=$('device-list');list.replaceChildren();
  const devices=[...bluetoothScanResults.values()].sort((a,b)=>Number(bluetoothPrinterHint(b))-Number(bluetoothPrinterHint(a))||(b.rssi??-127)-(a.rssi??-127));
  const unnamed=devices.filter(device=>!bluetoothDeviceName(device)).length,candidates=devices.filter(bluetoothPrinterHint).length;
  const summary=document.createElement('p');summary.className='muted';summary.setAttribute('role','status');
  summary.textContent=failed?tr('本轮扫描失败；保留前 {0} 轮的 {1} 个结果。','Scan failed. Kept {1} devices from {0} previous scans.',bluetoothScanPasses,devices.length):
    tr('本轮 {0} 台 · 累计 {1} 台（{2} 台未报名称）','This scan: {0} · Total: {1} ({2} unnamed)',bluetoothScanLastCount,devices.length,unnamed);
  const note=document.createElement('p');note.className='muted';
  note.textContent=devices.length?(candidates?tr('{0} 台为候选，连接后验证型号。','Possible matches: {0}. Connect to verify the model.',candidates):t('尚未从广播识别到此型号，可延长扫描。'))+((bluetoothScanPasses>1||failed)?t('先前设备可能已离开。'):''):t('未收到广播，请检查电脑蓝牙，并在打印机开机且未被其他设备连接时重试。');
  list.append(summary,note);
  if(bluetoothScanPasses){const extend=document.createElement('button');extend.id='scan-extend';extend.textContent=t('延长扫描（保留结果）');extend.disabled=bluetoothScanBusy;extend.onclick=()=>scan(true);list.append(extend);}
  for(const device of devices){
    const row=document.createElement('div');row.className='device-row';
    const info=document.createElement('div'),name=document.createElement('strong'),addr=document.createElement('small'),connect=document.createElement('button');
    name.textContent=bluetoothDeviceName(device)||t('未命名蓝牙设备');
    addr.textContent=`${device.address}${device.rssi!=null?` · ${device.rssi} dBm`:''}${bluetoothPrinterHint(device)?t(' · 广播提示候选，待连接验证'):''}`;
    info.append(name,addr);connect.textContent=t('连接');connect.disabled=bluetoothScanBusy;
    connect.onclick=async()=>{connect.disabled=true;connect.textContent=t('连接中…');try{await linkDevice(()=>api('/connect',{address:device.address}));}finally{connect.disabled=false;connect.textContent=t('连接');}};
    row.append(info,connect);list.append(row);
  }
}
async function scan(extend=false){
  if(bluetoothScanBusy||deviceLinkBusy||printing||printerModel!=='mijia')return;
  if(extend!==true)resetBluetoothScan();
  const session=bluetoothScanSession,btn=$('scan-devices');bluetoothScanBusy=true;btn.disabled=true;btn.textContent=t('正在接收广播…');$('bluetooth-error').textContent='';
  updateModelControls();
  $('device-list').querySelectorAll('button').forEach(button=>button.disabled=true);
  try{
    const data=await withDeviceLock(()=>api('/devices'));
    if(session!==bluetoothScanSession)return;
    if(!Array.isArray(data.devices))throw Error(t('扫描接口未返回有效的设备列表，请重试'));
    const received=new Set();
    for(const device of data.devices){
      if(typeof device.address!=='string'||!device.address.trim())continue;
      const key=device.address.trim().toUpperCase(),previous=bluetoothScanResults.get(key);
      received.add(key);
      bluetoothScanResults.set(key,{...previous,...device,address:device.address.trim(),name:bluetoothDeviceName(device)||bluetoothDeviceName(previous||{}),compatible:!!(device.compatible||previous?.compatible),rssi:Number.isFinite(device.rssi)?device.rssi:previous?.rssi});
    }
    bluetoothScanPasses++;bluetoothScanLastCount=received.size;bluetoothScanBusy=false;renderBluetoothScan();
  }catch(e){
    if(session!==bluetoothScanSession)return;
    bluetoothScanBusy=false;$('bluetooth-error').textContent=deviceMessage(e.message);
    if(bluetoothScanPasses)renderBluetoothScan(true);
  }finally{bluetoothScanBusy=false;updateModelControls();btn.textContent=t('重新扫描（清空）');if(session!==bluetoothScanSession)resetBluetoothScan();}
}
$('bluetooth-dialog').addEventListener('close',resetBluetoothScan);
window.addEventListener('ui-language-change',()=>{
  showModel();
  if(!printing&&lastConnectionState)updateConnection(lastConnectionState);
  if(printerModel==='mijia'){
    if(bluetoothScanPasses)renderBluetoothScan(!!$('bluetooth-error').textContent);
    else showBluetoothScanPrompt();
    if(bluetoothScanBusy)$('scan-devices').textContent=t('正在接收广播…');
    else if(bluetoothScanPasses)$('scan-devices').textContent=t('重新扫描（清空）');
  }
  if($('print-dialog').open&&previewDescription&&printDocument)describePrintFrame(previewDescription,printDocument);
});
// Controls stay direct: Fabric owns selection, transforms and serialization.
document.querySelectorAll('[data-add]').forEach(btn=>btn.onclick=()=>{switch(btn.dataset.add){case'text':addObject(newText());break;case'rect':addObject(new fabric.Rect({left:16,top:16,width:64,height:48,fill:'transparent',stroke:'#111111',strokeWidth:2,rx:2,ry:2}));break;case'circle':addObject(new fabric.Circle({left:16,top:16,radius:24,fill:'transparent',stroke:'#111111',strokeWidth:2}));break;case'line':addObject(new fabric.Line([16,48,112,48],{stroke:'#111111',strokeWidth:2}));break;case'image':$('image-file').click();break;case'qr':$('qr-dialog').showModal();$('qr-content').focus();break;}});
document.querySelectorAll('[data-align]').forEach(b=>b.onclick=()=>align(b.dataset.align));document.querySelectorAll('[data-distribute]').forEach(b=>b.onclick=()=>distribute(b.dataset.distribute));document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());
document.querySelectorAll('#object-properties [id^="prop-"]').forEach(el=>el.addEventListener('change',()=>setProperty(el.id)));
for(const [id,key,on,off] of [['text-bold','fontWeight','bold','normal'],['text-italic','fontStyle','italic','normal'],['text-underline','underline',true,false]])$(id).onclick=()=>{const o=canvas.getActiveObject();if(!isText(o)||o.lockMovementX)return;o.set(key,o[key]===on?off:on);canvas.requestRenderAll();commit();};
$('undo').onclick=()=>travel(-1);$('redo').onclick=()=>travel(1);$('zoom-in').onclick=()=>setZoom(zoom+.25);$('zoom-out').onclick=()=>setZoom(zoom-.25);$('zoom-fit').onclick=fit;$('show-grid').onchange=()=>{$('grid-overlay').style.display=$('show-grid').checked?'block':'none';};
$('label-length').onchange=()=>{if(autoLength)return;try{lengthMM=number($('label-length').value,10,150);setZoom(zoom);commit();}catch(e){$('label-length').value=lengthMM;toast(e.message);}};
$('auto-length').onchange=()=>{autoLength=$('auto-length').checked;commit();};
$('length-padding').onchange=()=>{try{lengthPadding=number($('length-padding').value,0,10);commit();}catch(e){$('length-padding').value=lengthPadding;toast(e.message);}};$('doc-title').onchange=commit;
$('duplicate').onclick=duplicate;$('delete').onclick=removeSelection;$('group').onclick=()=>{const o=canvas.getActiveObject();if(o?.type==='activeSelection'){o.toGroup();canvas.requestRenderAll();commit();}};$('ungroup').onclick=()=>{const o=canvas.getActiveObject();if(o?.type==='group'&&!o.lockMovementX){o.toActiveSelection();canvas.requestRenderAll();commit();}};
$('layer-up').onclick=()=>manipulate(objects=>objects.forEach(o=>canvas.bringForward(o)));$('layer-down').onclick=()=>manipulate(objects=>objects.slice().reverse().forEach(o=>canvas.sendBackwards(o)));
$('qr-add').onclick=()=>{try{const text=$('qr-content').value.trim();if(!text)throw Error(tr("请输入二维码内容","Enter the QR code content."));addObject(createQR(text));$('qr-dialog').close();}catch(e){toast(e.message);}};
$('image-file').onchange=async e=>{const token=currentBoardToken(),file=e.target.files[0];e.target.value='';if(!file)return;try{if(file.size>8*1024*1024)throw Error(tr("图片请小于 8 MB","Choose an image smaller than 8 MB."));if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error(tr("请选择 PNG、JPEG 或 WebP 图片","Choose a PNG, JPEG or WebP image."));const src=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error(tr("读取图片失败","Could not read this image.")));r.readAsDataURL(file);});const img=await imageLoaded(src);if(!isCurrentBoardToken(token))return;if(img.width*img.height>40000000)throw Error(tr("图片像素过大，请先缩小","Reduce the image resolution first."));const el=document.createElement('canvas'),scale=Math.min(1,1600/img.width,1600/img.height);el.width=Math.max(1,Math.round(img.width*scale));el.height=Math.max(1,Math.round(img.height*scale));el.getContext('2d').drawImage(img,0,0,el.width,el.height);const object=new fabric.Image(el,{left:16,top:8,labelName:file.name});object.scale(Math.min(80/el.height,((autoLength?150:lengthMM)*MM-32)/el.width,1));addObject(object);}catch(err){toast(err.message);}};
$('save-template').onclick=async()=>{try{const data=documentData(),saved=savedTemplates(),existing=saved.find(t=>t.name===data.name);if(existing&&!confirm(tr("同名模板已存在，要更新它吗？","A template with this name already exists. Update it?")))return;const entry={id:existing?.id||crypto.randomUUID(),name:data.name,length:data.length,thumbnail:await horizontalPNG(data),document:data};const next=existing?saved.map(t=>t.id===existing.id?entry:t):[entry,...saved];localStorage.setItem('label-studio-templates',JSON.stringify(next));renderTemplates();toast(tr("模板已保存到当前浏览器","Template saved in this browser."));}catch(e){toast(tr('保存失败，请导出文件备份：{0}','Save failed. Export a backup: {0}',e.message));}};
$('template-search').oninput=renderTemplates;$('template-category').onchange=renderTemplates;$('new-doc').onclick=()=>projectAction(()=>addArtboard());
$('export-json').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(documentData(),null,2)],{type:'application/json'}));download(url,safeName()+'.json');setTimeout(()=>URL.revokeObjectURL(url),1000);};$('import-json').onclick=()=>$('json-file').click();$('json-file').onchange=e=>{const file=e.target.files[0];e.target.value='';projectAction(()=>importProjectFile(file));};
$('connect-open').onclick=()=>{$('bluetooth-dialog').showModal();refreshStatus();};
$('scan-devices').onclick=()=>printerModel==='d110'?linkDevice(()=>D110.connect()):scan();
$('disconnect').onclick=unlinkDevice;
for(const key of ['printer-model','print-model'])$(key).onchange=()=>choosePrinter($(key).value);
window.addEventListener('d110-disconnected',()=>{if(printerModel==='d110')refreshStatus();});
$('preview-refresh').onclick=updatePreview;$('print-cancel').onclick=()=>{cancelRequested=true;$('print-cancel').disabled=true;$('print-status').textContent=t('将停止未发送的标签；正在打印的这一张仍需等待结果。');};$('print-open').onclick=openPrint;$('print-connect').onclick=()=>{$('bluetooth-dialog').showModal();refreshStatus();};$('print-submit').onclick=sendPrint;$('export-png').onclick=()=>{if(previewReady)download(previewHorizontal,(printDocument?.name||t('当前画板')).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_')+'.png');};
for(const id of ['print-threshold','print-dither','print-offset-x','print-offset-y'])$(id).addEventListener('input',()=>{invalidatePreview();$('threshold-value').textContent=$('print-threshold').value;previewTimer=setTimeout(updatePreview,220);});
function selectionChanged(){const objects=selected();if(objects.length>1&&objects.some(o=>o.lockMovementX)){selectObjects(objects);return;}update();}canvas.on('selection:created',selectionChanged);canvas.on('selection:updated',selectionChanged);canvas.on('selection:cleared',update);canvas.on('object:modified',()=>commit());canvas.on('text:editing:exited',event=>{if(!loading)finishFilamentColorEditing(event.target);commit();});
canvas.on('object:moving',({target:o})=>{if($('snap-grid').checked){o.set({left:Math.round(o.left/4)*4,top:Math.round(o.top/4)*4});}o.setCoords();});
canvas.on('object:scaling',({target:o})=>{if(o.isQR){const s=snapQRScale(o,Math.max(o.scaleX,o.scaleY));o.set({scaleX:s,scaleY:s});}});
let spaceDown=false,pan=null;document.addEventListener('keydown',e=>{if(!editorInitialized||!currentProject||boardBusy||$('editor-shell').hidden)return;const editing=/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||canvas.getActiveObject()?.isEditing;if(editing||document.querySelector('dialog[open]'))return;if(e.code==='Space'){spaceDown=true;$('workspace').style.cursor='grab';e.preventDefault();return;}const ctrl=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();if(ctrl&&['z','y','c','v','a','d','s'].includes(key))e.preventDefault();if(ctrl&&key==='z')travel(e.shiftKey?1:-1);else if(ctrl&&key==='y')travel(1);else if(ctrl&&key==='c')copy();else if(ctrl&&key==='v')paste();else if(ctrl&&key==='d')duplicate();else if(ctrl&&key==='a')selectObjects(canvas.getObjects());else if(ctrl&&key==='s')projectAction(flushProjectSave);else if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();removeSelection();}else if(e.key==='Escape'){canvas.discardActiveObject();canvas.requestRenderAll();update();}else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();const step=e.shiftKey?MM:1;manipulate(objects=>objects.forEach(o=>{if(e.key==='ArrowLeft')o.left-=step;if(e.key==='ArrowRight')o.left+=step;if(e.key==='ArrowUp')o.top-=step;if(e.key==='ArrowDown')o.top+=step;}));}});
document.addEventListener('keyup',e=>{if(e.code==='Space'){spaceDown=false;pan=null;$('workspace').style.cursor='';}});window.addEventListener('blur',()=>{spaceDown=false;pan=null;});
$('workspace').addEventListener('pointerdown',e=>{if(!spaceDown)return;e.preventDefault();e.stopPropagation();pan={x:e.clientX,y:e.clientY,left:$('workspace').scrollLeft,top:$('workspace').scrollTop};$('workspace').setPointerCapture(e.pointerId);$('workspace').style.cursor='grabbing';},true);$('workspace').addEventListener('pointermove',e=>{if(pan){$('workspace').scrollLeft=pan.left-(e.clientX-pan.x);$('workspace').scrollTop=pan.top-(e.clientY-pan.y);}});$('workspace').addEventListener('pointerup',()=>{pan=null;$('workspace').style.cursor=spaceDown?'grab':'';});
$('workspace').addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();setZoom(zoom+(e.deltaY>0?-.1:.1));}},{passive:false});
async function init(){
  if(initializing||editorInitialized)return;
  initializing=true;loading=true;
  $('font-gate').hidden=false;$('font-load-error').textContent='';$('font-retry').hidden=true;
  $('font-load-status').textContent=tr("正在加载内置字体，首次打开可能需要几秒…","Loading bundled fonts. This may take a moment the first time…");
  try{
    await ensureBundledFonts();
    initTimeModules();initPresets();initFilamentModules();renderTemplates();showModel();
    await initProjects();
    loading=false;update();editorInitialized=true;
    document.querySelector('.app-header').inert=false;document.querySelector('.app-layout').inert=false;$('font-gate').hidden=true;
    refreshStatus();setInterval(()=>{if(!printing)refreshStatus();},6000);
  }catch(error){
    $('font-load-status').textContent=tr("准备未完成，请检查错误信息后重试。","Could not start. Check the error message and try again.");
    $('font-load-error').textContent=error.message;$('font-retry').hidden=false;
  }finally{initializing=false;}
}
$('font-retry').onclick=()=>init();
init();
window.addEventListener('beforeunload',event=>{saveDraft();if(printing||printUncertainty||projectDirty||projectSaving||projectSaveError){event.preventDefault();event.returnValue='';}});
$('print-dialog').addEventListener('cancel',event=>{if(printing)event.preventDefault();});
