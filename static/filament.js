'use strict';

const FILAMENT_MATERIALS = [
  ['PLA','通用聚乳酸'],['PLA Basic','基础款 PLA'],['PLA Matte','哑光 PLA'],['PLA Silk','丝绸 PLA'],['PLA+','增强款 PLA'],
  ['PETG','通用 PETG'],['PETG HF','高速 PETG'],['PETG-CF','碳纤维 PETG'],['ABS','ABS'],['ASA','ASA'],
  ['TPU 95A','柔性材料 / 肖氏 95A'],['TPU 90A','柔性材料 / 肖氏 90A'],['TPU 85A','柔性材料 / 肖氏 85A'],
  ['PA','尼龙'],['PA-CF','碳纤维尼龙'],['PA6-CF','碳纤维 PA6'],['PA12-CF','碳纤维 PA12'],['PC','聚碳酸酯'],['PVA','PVA'],['HIPS','HIPS']
];
const FILAMENT_IDENTITY_FIELDS = ['type','brand','color','weight','packaging','code'];
const FILAMENT_FIELD_LABELS = {type:'耗材类型',brand:'耗材品牌',color:'耗材颜色',weight:'净重',price:'购入价',platform:'购买平台',packaging:'包装',code:'料号',diameter:'直径',nozzle:'喷嘴温度',drying:'烘干条件'};
const FILAMENT_TECHNICAL_PLACEHOLDERS = {diameter:'直径 待填写',nozzle:'喷嘴 待填写',drying:'烘干 待填写'};
const FILAMENT_INFO_FIELDS = ['type','color','brand','weight','price','platform'];
const FILAMENT_EAN_STORAGE_KEY = 'label-studio-confirmed-eans';
const FILAMENT_VERIFIED_EANS = [{ean:'6975337031024',identity:{type:'PLA Basic',brand:'拓竹',color:'玉石白 / Jade White',weight:'净重 1 kg',packaging:'带盘',code:'10100'}}];
const filamentInfoRasterCache = new Map();
let filamentMaterialTarget = null, filamentBarcodeTarget = null, filamentPointerStart = null;

function isFilamentType(object) {
  return !!object&&['i-text','text','textbox'].includes(object.type)&&(object.filamentField==='type'||object.labelName==='耗材类型');
}
function isFilamentColor(object){return !!object&&['i-text','text','textbox'].includes(object.type)&&(object.filamentField==='color'||object.labelName==='耗材颜色');}
function paletteForColorObject(object) {
  if(!object.filamentId)return null;
  const fields=filamentFieldsFor(object);
  return filamentColorPalette(fields.find(o=>o.filamentField==='brand')?.text,fields.find(o=>o.filamentField==='type')?.text);
}
function knownBilingualColor(value,palette) {
  const text=String(value||'').trim().replace(/\s+/g,' ');
  for(const match of text.matchAll(/[/／]/g)){
    const chinese=text.slice(0,match.index).trim(),english=text.slice(match.index+1).trim();
    if(filamentColorEnglish(chinese,palette)?.toLowerCase()===english.toLowerCase())return {chinese,english};
  }
  return null;
}
function filamentColorIdentity(value,palette){return knownBilingualColor(value,palette)?.chinese||String(value||'').trim();}
function filamentColorText(object){
  if(!isFilamentColor(object)||!object.text.includes('\n')||!(/[/／]/.test(object.text)))return object.text;
  // A saved brand or series may have changed after the label wrapped this known translation.
  const flat=object.text.replace(/[^\S\n]*\n\s*/g,' ');
  if(knownBilingualColor(flat,null))return flat;
  const palettes=[...Object.values(FILAMENT_BRAND_PALETTES),...Object.values(BAMBU_FILAMENT_SERIES_COLORS)];
  return palettes.some(palette=>knownBilingualColor(flat,palette))?flat:object.text;
}
function filamentEditorText(object){return object._filamentColorDraft??filamentColorText(object);}
function captureFilamentColorLayout(object) {
  if(object.filamentColorLayout)return {...object.filamentColorLayout};
  let width=object.width,height=object.height;
  if(!(object.angle||0)){
    const box=object.getBoundingRect(true,true),sx=object.scaleX||1,sy=object.scaleY||1;
    const siblings=object.group?.type==='group'?object.group.getObjects():canvas.getObjects();
    let right=object.group?box.left+box.width:lengthMM*MM-6,bottom=object.group?box.top+box.height:HEIGHT-5;
    for(const other of siblings){if(other===object||other.visible===false)continue;const b=other.getBoundingRect(true,true);
      if(other.type==='rect'&&b.left<box.left&&b.top<box.top&&b.left+b.width>=box.left+box.width&&b.top+b.height>=box.top+box.height){right=Math.min(right,b.left+b.width-6);bottom=Math.min(bottom,b.top+b.height-5);}
      if(b.left>=box.left+box.width-.01&&b.top<box.top+box.height&&b.top+b.height>box.top)right=Math.min(right,b.left-8);
    }
    for(const other of siblings){if(other===object||other.visible===false)continue;const b=other.getBoundingRect(true,true);if(b.top>=box.top+box.height-.01&&b.left<right&&b.left+b.width>box.left)bottom=Math.min(bottom,b.top-4);}
    width=Math.max(object.width,(right-box.left)/sx);height=Math.max(object.height,(bottom-box.top)/sy);
  }
  return {width:Math.min(1200,width),height:Math.min(96,height),fontSize:object.fontSize};
}
function setFilamentColorText(object,value,layout=captureFilamentColorLayout(object)) {
  if(!isFilamentColor(object)||filamentLocked(object))return;
  const old={text:object.text,fontSize:object.fontSize,lineHeight:object.lineHeight},trimmed=value.trim();
  const palette=paletteForColorObject(object),english=filamentColorEnglish(trimmed,palette),text=english?`${trimmed} / ${english}`:value;
  const candidates=[text],pair=knownBilingualColor(text,palette);
  if(pair){
    // Keep the Chinese name intact. Try breaking before English words on narrow tape.
    for(const split of text.matchAll(/\s+(?=\S)/g)){
      if(split.index>=pair.chinese.length && !/[/／]/.test(text[split.index+split[0].length]))
        candidates.push(text.slice(0,split.index)+'\n'+text.slice(split.index+split[0].length));
    }
  }
  let best=null;
  for(const candidate of candidates){
    object.set({text:candidate,fontSize:Math.max(12,layout.fontSize),lineHeight:1.05});
    while((object.width>layout.width+.01||object.height>layout.height+.01)&&object.fontSize>12)object.set('fontSize',Math.max(12,object.fontSize-.5));
    if(object.width<=layout.width+.01&&object.height<=layout.height+.01&&(!best||object.fontSize>best.fontSize))best={text:candidate,fontSize:object.fontSize,lineHeight:1.05};
  }
  object.set(old);
  if(!best){object._filamentColorDraft=value;object._filamentColorError=(english?'已查到 '+text+'。':'')+'未应用到画板：颜色文字超出此栏空间。可用颜色栏较宽的「拓竹原包装参考」模板，或手填较短的双语名称。';throw Error(deviceMessage(object._filamentColorError));}
  object.set(best);object.filamentColorLayout={...layout};delete object._filamentColorDraft;delete object._filamentColorError;object.setCoords();
  for(let parent=object.group;parent;parent=parent.group)parent.dirty=true;
}
function finishFilamentColorEditing(object) {
  const previous=object?._filamentColorEditBefore;if(!isFilamentColor(object)||!previous||object.text===previous.text)return;
  const value=object.text;object.set({text:previous.text,fontSize:previous.fontSize,lineHeight:previous.lineHeight});
  try{setFilamentColorText(object,value,previous.layout);}catch(error){toast(error.message);}
  delete object._filamentColorEditBefore;
}

function filamentLeaves(objects) {
  return objects.flatMap(object => object.type==='group'||object.type==='activeSelection' ? filamentLeaves(object.getObjects ? object.getObjects() : object.objects||[]) : [object]);
}
function filamentLocked(object) {
  for(let current=object;current;current=current.group)if(current.lockMovementX||current.lockMovementY)return true;
  return false;
}
function validateFilamentObject(object) {
  if(object.filamentId!==undefined && (typeof object.filamentId!=='string'||!object.filamentId||object.filamentId.length>100))throw Error(t('耗材组件标识无效'));
  if(object.filamentField!==undefined && (!Object.hasOwn(FILAMENT_FIELD_LABELS,object.filamentField)||!['i-text','text','textbox'].includes(object.type)||!object.filamentId))throw Error(t('耗材字段无效'));
  if(object.filamentMaxWidth!==undefined && (typeof object.filamentMaxWidth!=='number'||!Number.isFinite(object.filamentMaxWidth)||object.filamentMaxWidth<1||object.filamentMaxWidth>1200))throw Error(t('耗材字段预留宽度无效'));
  if(object.filamentColorLayout!==undefined){const layout=object.filamentColorLayout;if(!layout||typeof layout!=='object'||Array.isArray(layout)||Object.entries({width:1200,height:96,fontSize:200}).some(([key,max])=>typeof layout[key]!=='number'||!Number.isFinite(layout[key])||layout[key]<=0||layout[key]>max))throw Error(t('颜色栏布局尺寸无效'));}
  if(object.filamentTechnicalType!==undefined && (typeof object.filamentTechnicalType!=='string'||object.filamentTechnicalType.length>200))throw Error(t('耗材技术参数来源无效'));
  if(object.filamentBarcode!==undefined) {
    const data=object.filamentBarcode;
    if(object.type!=='image'||!object.filamentId||!data||typeof data!=='object'||Array.isArray(data)||typeof data.ean!=='string'||(data.ean&&!/^\d{13}$/.test(data.ean)))throw Error(t('耗材条码格式无效'));
    if(data.previousEan!==undefined && (typeof data.previousEan!=='string'||!/^\d{13}$/.test(data.previousEan)))throw Error(t('待确认条码无效'));
    if(data.autoMatchKey!==undefined&&(typeof data.autoMatchKey!=='string'||data.autoMatchKey.length>2000))throw Error(t('条码自动匹配记录无效'));
    if(!data.identity||typeof data.identity!=='object'||Array.isArray(data.identity))throw Error(t('条码商品身份无效'));
    if(Object.keys(data.identity).length>16||Object.values(data.identity).some(value=>typeof value!=='string'||value.length>200))throw Error(t('条码商品身份字段过长'));
    for(const key of FILAMENT_IDENTITY_FIELDS)if(data.identity[key]!==undefined&&typeof data.identity[key]!=='string')throw Error(t('条码商品身份无效'));
  }
}
function filamentFieldsFor(object,objects=canvas.getObjects()) {
  return filamentLeaves(objects).filter(item=>item.filamentId===object.filamentId&&item.filamentField);
}
function filamentIdentity(object,objects=canvas.getObjects()) {
  const fields=filamentFieldsFor(object,objects),identity={},missing=[];
  for(const key of FILAMENT_IDENTITY_FIELDS) {
    const matching=fields.filter(item=>item.filamentField===key);
    if(matching.length>1 || (['type','brand','color','weight'].includes(key)&&matching.length!==1)) {missing.push(FILAMENT_FIELD_LABELS[key]);continue;}
    identity[key]=(matching.length?matching[0].text:object.filamentBarcode?.identity?.[key]||'').trim();
    if(['type','brand','color','weight'].includes(key)&&!identity[key])missing.push(FILAMENT_FIELD_LABELS[key]);
  }
  return {identity,missing};
}
function fitFilamentType(object) {
  if(!isFilamentType(object)||!object.filamentMaxWidth)return;
  // Fit within the template's own local field, so moving or grouping it does not change its allotted width.
  const available=object.filamentMaxWidth;
  while(object.width>available+.01&&object.fontSize>12)object.set('fontSize',Math.max(12,object.fontSize-.5));
  object.setCoords();
}
function filamentIdentityKey(identity) {
  if(!identity||FILAMENT_IDENTITY_FIELDS.some(key=>typeof identity[key]!=='string'||!identity[key].trim()||identity[key].length>200))return null;
  const palette=filamentColorPalette(identity.brand,identity.type);
  const value=JSON.stringify(FILAMENT_IDENTITY_FIELDS.map(key=>key==='color'?filamentColorIdentity(identity[key],palette):identity[key].trim()));return value.length<=2000?value:null;
}
function equalFilamentMatchKeys(a,b){
  if(a===b)return true;
  try{
    const keys=[a,b].map(raw=>{
      const values=JSON.parse(raw);
      if(!Array.isArray(values)||values.length!==FILAMENT_IDENTITY_FIELDS.length)return null;
      return filamentIdentityKey(Object.fromEntries(FILAMENT_IDENTITY_FIELDS.map((name,i)=>[name,values[i]])));
    });
    return !!keys[0]&&keys[0]===keys[1];
  }catch{return false;}
}
function confirmedFilamentEANs() {
  let saved=[];try{saved=JSON.parse(localStorage.getItem(FILAMENT_EAN_STORAGE_KEY)||'[]');}catch{}
  return [...FILAMENT_VERIFIED_EANS,...(Array.isArray(saved)?saved:[])].filter(entry=>{
    try{return !!filamentIdentityKey(entry?.identity)&&!!validateEAN13(entry.ean);}catch{return false;}
  });
}
function rememberFilamentEAN(ean,identity) {
  if(!filamentIdentityKey(identity))return false;
  const entries=confirmedFilamentEANs().filter(entry=>!FILAMENT_VERIFIED_EANS.some(known=>known.ean===entry.ean&&filamentIdentityKey(known.identity)===filamentIdentityKey(entry.identity)));
  const key=filamentIdentityKey(identity);
  const next=entries.filter(entry=>entry.ean!==ean||filamentIdentityKey(entry.identity)!==key);
  next.push({ean,identity:structuredClone(identity)});
  localStorage.setItem(FILAMENT_EAN_STORAGE_KEY,JSON.stringify(next.slice(-100)));return true;
}
function liveFilamentMatchIdentity(object,objects) {
  const fields=filamentFieldsFor(object,objects),identity={};
  // A stored old snapshot is not evidence for a new product: all six live identity fields must be present.
  for(const key of FILAMENT_IDENTITY_FIELDS){const matches=fields.filter(item=>item.filamentField===key);if(matches.length!==1||!matches[0].text.trim()||matches[0].isEditing)return null;identity[key]=matches[0].text.trim();}
  return identity;
}
function matchConfirmedFilamentEAN(object,objects) {
  const identity=liveFilamentMatchIdentity(object,objects);if(!identity)return null;
  const key=filamentIdentityKey(identity),eans=[...new Set(confirmedFilamentEANs().filter(entry=>filamentIdentityKey(entry.identity)===key).map(entry=>entry.ean))];
  return eans.length===1?{ean:eans[0],identity}:null;
}
function filamentInfoPayload(object,objects) {
  const fields=filamentFieldsFor(object,objects),values=[];
  for(const key of FILAMENT_INFO_FIELDS){const matches=fields.filter(item=>item.filamentField===key);if(matches.length!==1||!matches[0].text.trim())throw Error('资料二维码缺少或重复字段：'+FILAMENT_FIELD_LABELS[key]);values.push(key==='color'?filamentColorText(matches[0]):matches[0].text);}
  return values.join('\n');
}
function filamentInfoRaster(payload) {
  if(!filamentInfoRasterCache.has(payload)){
    let entry;try{entry={canvas:renderFilamentInfoCanvas(payload)};}catch(error){entry={error:error.message};}
    if(filamentInfoRasterCache.size>=24)filamentInfoRasterCache.delete(filamentInfoRasterCache.keys().next().value);
    filamentInfoRasterCache.set(payload,entry);
  }
  const entry=filamentInfoRasterCache.get(payload);if(entry.error)throw Error(entry.error);return entry.canvas;
}
function filamentEANMatches(object,objects) {
  const current=filamentIdentity(object,objects),data=object.filamentBarcode;
  if(current.missing.length||!data.ean)return false;
  try{validateEAN13(data.ean);}catch{return false;}
  const palette=filamentColorPalette(current.identity.brand,current.identity.type);
  return FILAMENT_IDENTITY_FIELDS.every(key=>key==='color'?filamentColorIdentity(current.identity[key],palette)===filamentColorIdentity(data.identity[key],palette):current.identity[key]===String(data.identity[key]||'').trim());
}
function filamentBarcodeState(object,objects) {
  const current=filamentIdentity(object,objects),data=object.filamentBarcode;
  if(filamentEANMatches(object,objects))return {valid:true,mode:'ean',ean:data.ean,message:'原包装 EAN · 可用于 Handy 商品识别，结果请扫码核对',...current};
  try{const payload=filamentInfoPayload(object,objects);filamentInfoRaster(payload);return {valid:true,mode:'info',payload,message:'资料二维码 · 普通手机扫码可读六项信息；Handy 商品识别需原包装 EAN',...current};}
  catch(error){return {valid:false,mode:'error',message:error.message,...current};}
}
function filamentOutputSummary(objects) {
  const states=filamentLeaves(objects).filter(object=>object.filamentBarcode).map(object=>filamentBarcodeState(object,objects));
  return {ean:states.filter(state=>state.mode==='ean').length,info:states.filter(state=>state.mode==='info').length,errors:states.filter(state=>!state.valid).map(state=>state.message)};
}
function filamentErrorRaster() {
  const element=document.createElement('canvas');element.width=339;element.height=88;const context=element.getContext('2d');
  context.fillStyle='white';context.fillRect(0,0,339,88);context.strokeStyle='#888';context.strokeRect(.5,.5,338,87);context.fillStyle='#555';context.font='18px LabelSans';context.textAlign='center';context.fillText('资料二维码无法生成',169,35);context.font='15px LabelSans';context.fillText('请检查字段与内容长度',169,62);return element;
}
function syncFilamentBarcodes(objects,{invalidate=true,notify=false,allowAutoMatch}={}) {
  const leaves=filamentLeaves(objects),issues=[];let resetTechnical=0;
  if(allowAutoMatch===undefined)allowAutoMatch=objects.some(object=>object.canvas===canvas);
  for(const object of leaves.filter(item=>Object.hasOwn(FILAMENT_TECHNICAL_PLACEHOLDERS,item.filamentField))) {
    const types=leaves.filter(item=>item.filamentId===object.filamentId&&item.filamentField==='type');
    const type=types.length===1&&!types[0].isEditing?types[0].text.trim():'';
    const changed=!!type&&object.filamentTechnicalType!==undefined&&object.filamentTechnicalType.trim()!==type;
    if(changed||(!object.text.trim()&&!object.isEditing)){
      object.set('text',FILAMENT_TECHNICAL_PLACEHOLDERS[object.filamentField]);object.setCoords();
      for(let parent=object.group;parent;parent=parent.group)parent.dirty=true;
      if(changed)resetTechnical++;
    }
    // A standalone copied field has no material owner; keep its value and provenance.
    if(type)object.filamentTechnicalType=type;
  }
  for(const object of leaves) {
    if(isFilamentType(object))fitFilamentType(object);
    if(!object.filamentBarcode)continue;
    let data=object.filamentBarcode;
    const editingIdentity=filamentFieldsFor(object,objects).some(item=>FILAMENT_IDENTITY_FIELDS.includes(item.filamentField)&&item.isEditing);
    if(!filamentEANMatches(object,objects)&&data.ean&&invalidate&&!editingIdentity){data.previousEan=data.ean;data.ean='';}
    if(allowAutoMatch&&!editingIdentity){
      const currentKey=filamentIdentityKey(liveFilamentMatchIdentity(object,objects))||'';
      // Persist unsuccessful attempts too: Undo to the earlier info code must not be overwritten by a later saved mapping.
      if(!equalFilamentMatchKeys(data.autoMatchKey,currentKey)){
        data.autoMatchKey=currentKey;
        if(!data.ean&&currentKey){const match=matchConfirmedFilamentEAN(object,objects);if(match)object.filamentBarcode=data={...match,autoMatchKey:currentKey};}
      }
    }
    const state=filamentBarcodeState(object,objects);
    const key=state.mode==='ean'?'ean:'+data.ean:state.mode==='info'?'info:'+state.payload:'error';
    if(object._filamentRasterKey!==key) {
      object.setElement(state.mode==='ean'?renderEAN13Canvas(data.ean):state.mode==='info'?filamentInfoRaster(state.payload):filamentErrorRaster());
      object._filamentRasterKey=key;object.dirty=true;
      for(let parent=object.group;parent;parent=parent.group)parent.dirty=true;
    }
    object.set({lockScalingX:true,lockScalingY:true,lockRotation:true});
    object.setControlsVisibility({tl:false,tr:false,bl:false,br:false,mt:false,mb:false,ml:false,mr:false,mtr:false});
    object.setCoords();
    if(!state.valid)issues.push(state.message);
    // A group can scale children despite the image's own locks. Do not silently print distorted modules.
    const transform=object.calcTransformMatrix(),sx=Math.hypot(transform[0],transform[1]),sy=Math.hypot(transform[2],transform[3]);
    if(Math.abs(sx-1)>.001||Math.abs(sy-1)>.001||Math.abs(transform[1])>.001||Math.abs(transform[2])>.001||transform[0]<0||transform[3]<0)issues.push('条码尺寸或角度已改变，请恢复原尺寸和水平放置后打印');
  }
  if(notify&&resetTechnical)toast(t('材料已变，直径、喷嘴和烘干字段已保留为“待填写”，请按新耗材包装填写。'));
  return [...new Set(issues)];
}
function remapFilamentIds(objects) {
  const ids=new Map();
  for(const object of filamentLeaves(objects))if(object.filamentId){if(!ids.has(object.filamentId))ids.set(object.filamentId,crypto.randomUUID());object.filamentId=ids.get(object.filamentId);if(object.filamentBarcode)object.filamentBarcode=JSON.parse(JSON.stringify(object.filamentBarcode));}
}
function findFilamentBarcode(object) {
  if(!object?.filamentId)return null;
  return filamentLeaves(canvas.getObjects()).find(item=>item.filamentId===object.filamentId&&item.filamentBarcode)||null;
}
function refreshFilamentProperties() {
  const object=canvas.getActiveObject(),type=isFilamentType(object),barcode=findFilamentBarcode(object);
  $('filament-color-lookup').hidden=!isFilamentColor(object);
  $('filament-color-search').disabled=!isFilamentColor(object)||filamentLocked(object);
  $('filament-color-error').textContent=isFilamentColor(object)?deviceMessage(object._filamentColorError)||'':'';
  $('filament-properties').hidden=!type&&!barcode;
  $('filament-material-open').hidden=!type;$('filament-material-open').disabled=!type||filamentLocked(object);
  $('filament-barcode-open').hidden=!barcode;$('filament-barcode-open').disabled=!barcode||filamentLocked(barcode);
  $('filament-remove-code').hidden=!barcode;$('filament-remove-code').disabled=!barcode||filamentLocked(barcode);
  $('filament-selected-note').textContent=barcode?deviceMessage(filamentBarcodeState(barcode,canvas.getObjects()).message):'';
  const summary=filamentOutputSummary(canvas.getObjects());
  $('filament-barcode-open').textContent=barcode&&filamentBarcodeState(barcode,canvas.getObjects()).mode==='ean'?t('核对原包装 EAN'):t('绑定原包装 EAN（可选）');
  const pending=filamentLeaves(canvas.getObjects()).filter(item=>Object.hasOwn(FILAMENT_TECHNICAL_PLACEHOLDERS,item.filamentField)&&item.text===FILAMENT_TECHNICAL_PLACEHOLDERS[item.filamentField]);
  $('filament-status').textContent=[summary.info?tr('{0} 个资料二维码自动跟随六项信息，使用普通手机扫码；Handy 商品识别需原包装 EAN。','Info QR codes: {0}. Scan with a phone to read the six fields. Handy product lookup requires the package EAN.',summary.info):'',summary.errors.length?tr('{0} 个资料码无法生成，请缩短内容或补齐字段后打印。','Invalid info codes: {0}. Shorten or complete the filament fields before printing.',summary.errors.length):'',pending.length?tr('{0} 项技术参数待填写，可选中对应文字后编辑。','Specifications to fill in: {0}. Select a field to edit.',pending.length):''].filter(Boolean).join(' ');
}
function openFilamentMaterial(object=canvas.getActiveObject()) {
  if(!isFilamentType(object)||filamentLocked(object)||loading||printing)return;
  filamentMaterialTarget=object;if(object.isEditing)object.exitEditing();
  $('filament-material-search').value='';$('filament-material-custom').value=object.text;$('filament-material-error').textContent='';
  renderFilamentMaterials();$('filament-material-dialog').showModal();$('filament-material-search').focus();
}
function renderFilamentMaterials() {
  const query=$('filament-material-search').value.trim().toLowerCase(),list=$('filament-material-results');list.replaceChildren();
  for(const [name,description] of FILAMENT_MATERIALS.filter(([name,description])=>[name,description,t(description)].join(' ').toLowerCase().includes(query))) {
    const button=document.createElement('button'),strong=document.createElement('strong'),small=document.createElement('small');
    strong.textContent=name;small.textContent=t(description);button.append(strong,small);button.onclick=()=>chooseFilamentMaterial(name);list.append(button);
  }
  if(!list.childElementCount){const note=document.createElement('p');note.className='muted';note.textContent=t('没有匹配项，可在下方输入自定义材料。');list.append(note);}
}
function chooseFilamentMaterial(value) {
  const object=filamentMaterialTarget;
  if(!object||filamentLocked(object)||!filamentLeaves(canvas.getObjects()).includes(object))return;
  const text=value.trim();if(!text||text.length>60){$('filament-material-error').textContent=t('材料名称需要 1～60 个字符');return;}
  const previous={text:object.text,fontSize:object.fontSize},oldBudget=object.filamentMaxWidth;
  if(!object.filamentMaxWidth)object.filamentMaxWidth=Math.max(1,object.width);
  object.set('text',text);fitFilamentType(object);
  if(object.filamentMaxWidth&&object.width>object.filamentMaxWidth+.01){object.set(previous);if(oldBudget===undefined)delete object.filamentMaxWidth;$('filament-material-error').textContent=t('名称超出此模板预留宽度，请缩短名称');return;}
  $('filament-material-dialog').close();canvas.requestRenderAll();commit();
}
function openFilamentBarcode(object=findFilamentBarcode(canvas.getActiveObject())) {
  if(!object||filamentLocked(object)||printing)return;
  filamentBarcodeTarget=object;const state=filamentBarcodeState(object,canvas.getObjects());
  $('filament-ean').value=object.filamentBarcode.ean||object.filamentBarcode.previousEan||'';
  const fields=filamentFieldsFor(object);
  for(const key of ['packaging','code']){$('filament-'+key).value=state.identity[key]||'';$('filament-'+key).readOnly=fields.some(item=>item.filamentField===key);}
  describeFilamentBarcode(state);
  $('filament-ean-confirm').checked=false;$('filament-barcode-error').textContent=state.missing.length?deviceMessage(state.message):'';
  $('filament-barcode-dialog').showModal();$('filament-ean').focus();
}
function describeFilamentBarcode(state) {
  $('filament-identity-summary').textContent=['type','brand','color','weight'].map(key=>tr('{0}：{1}','{0}: {1}',t(FILAMENT_FIELD_LABELS[key]),state.identity[key]||t('缺失'))).join('　');
  $('filament-info-preview').textContent=state.mode==='info'?tr('当前已自动生成资料二维码：\n{0}','Info QR code contents:\n{0}',state.payload):deviceMessage(state.message);
}
function bindFilamentBarcode() {
  const object=filamentBarcodeTarget;if(!object||filamentLocked(object)||!filamentLeaves(canvas.getObjects()).includes(object))return;
  try {
    const ean=validateEAN13($('filament-ean').value.trim());
    if(!$('filament-ean-confirm').checked)throw Error(t('请先核对本标签与原包装商品一致'));
    const current=filamentIdentity(object);if(current.missing.length)throw Error(tr('请恢复商品字段：{0}','Restore the product fields: {0}',current.missing.map(t).join(tr('、',', '))));
    for(const key of ['packaging','code'])current.identity[key]=$('filament-'+key).value.trim();
    if(Object.values(current.identity).some(value=>value.length>200))throw Error(t('商品身份的单个字段最多 200 个字符，请缩短后再绑定原包装 EAN'));
    object.filamentBarcode={ean,identity:current.identity};$('filament-barcode-dialog').close();commit();canvas.requestRenderAll();
    try{rememberFilamentEAN(ean,current.identity);}catch{toast(t('此标签的 EAN 已绑定；本地对应记录未能保存，其他标签仍可使用资料二维码。'));}
  }catch(error){$('filament-barcode-error').textContent=deviceMessage(error.message);}
}
function removeFilamentBarcode() {
  const object=findFilamentBarcode(canvas.getActiveObject());if(!object||filamentLocked(object))return;
  if(!confirm(t('移除条码组件后，这张标签只打印文字与图形，不再带商品条码。继续？')))return;
  if(object.group&&object.group.type==='group'){toast(t('请先解组，再移除条码组件。'));return;}
  canvas.discardActiveObject();canvas.remove(object);canvas.requestRenderAll();commit();
}
function initFilamentModules() {
  window.addEventListener('ui-language-change',()=>{
    if($('filament-material-dialog').open)renderFilamentMaterials();
    if($('filament-barcode-dialog').open&&filamentBarcodeTarget)describeFilamentBarcode(filamentBarcodeState(filamentBarcodeTarget,canvas.getObjects()));
  });
  const search=$('filament-color-search'),names=$('filament-color-names');
  search.onfocus=()=>{
    const active=canvas.getActiveObject();
    if(!isFilamentColor(active))return;
    const palette=paletteForColorObject(active);
    const keys=new Set([...Object.keys(FILAMENT_COLORS),...Object.keys(palette||{})]);
    names.replaceChildren(...Array.from(keys).sort((a,b)=>a.localeCompare(b,'zh-CN')).map(chinese=>new Option(chinese+' / '+filamentColorEnglish(chinese,palette))));
  };
  search.onchange=()=>{
    if(!isFilamentColor(canvas.getActiveObject()))return;
    const choice=Array.from(names.options).find(option=>option.value===search.value);
    if(choice){$('prop-text').value=choice.value;setProperty('prop-text');search.value='';}
  };
  search.onblur=()=>{search.value='';};
  if(!$('preview-filament-warning')){const note=document.createElement('p');note.id='preview-filament-warning';note.className='module-note filament-preview-warning';note.setAttribute('role','status');$('preview-font-warning').after(note);}
  $('filament-material-open').onclick=()=>openFilamentMaterial();$('filament-material-search').oninput=renderFilamentMaterials;
  $('filament-material-use-custom').onclick=()=>chooseFilamentMaterial($('filament-material-custom').value);
  $('filament-barcode-open').onclick=()=>openFilamentBarcode();$('filament-barcode-save').onclick=bindFilamentBarcode;
  $('filament-remove-code').onclick=removeFilamentBarcode;
  canvas.on('mouse:down',event=>{filamentPointerStart=event.e?{x:event.e.clientX,y:event.e.clientY}:null;});
  canvas.on('mouse:up',event=>{
    const start=filamentPointerStart;filamentPointerStart=null;
    if(!start||!event.e||Math.hypot(event.e.clientX-start.x,event.e.clientY-start.y)>4||event.e.shiftKey||canvas.getActiveObjects().length!==1)return;
    if(isFilamentType(event.target))openFilamentMaterial(event.target);
    else if(event.target?.filamentBarcode)openFilamentBarcode(event.target);
  });
  canvas.on('text:editing:entered',event=>{if(isFilamentType(event.target))event.target._filamentEditBackup={text:event.target.text,fontSize:event.target.fontSize};if(isFilamentColor(event.target))event.target._filamentColorEditBefore={text:event.target.text,fontSize:event.target.fontSize,lineHeight:event.target.lineHeight,layout:captureFilamentColorLayout(event.target)};});
  canvas.on('text:changed',event=>{
    const object=event.target;
    if(isFilamentType(object)){fitFilamentType(object);if(object.filamentMaxWidth&&object.width>object.filamentMaxWidth+.01&&object._filamentEditBackup){object.set(object._filamentEditBackup);toast(t('材料名称超出预留宽度，已恢复；请用“选择耗材类型”填写较短名称。'));}}
    syncFilamentBarcodes(canvas.getObjects(),{notify:true});canvas.requestRenderAll();refreshFilamentProperties();
  });
}
