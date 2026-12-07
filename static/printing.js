'use strict';
const PRINT_GUARD_KEY='label-studio-uncertain-print';
let printerModel='mijia';
try{if(sessionStorage.getItem('label-studio-printer')==='d110')printerModel='d110';}catch{}
const printerOffsets={mijia:['0','0'],d110:['0','0']};
function printGuardKey(){return printerModel==='mijia'?PRINT_GUARD_KEY:PRINT_GUARD_KEY+'-d110';}
let printUncertainty=null;
let previewFilamentIssues=[];
let previewDescription=null;
function readPrintGuard(){
  try{printUncertainty=JSON.parse(localStorage.getItem(printGuardKey())||'null');}catch{printUncertainty=null;}
}
readPrintGuard();
function storePrintGuard(value){
  printUncertainty=value;
  try{if(value)localStorage.setItem(printGuardKey(),JSON.stringify(value));else localStorage.removeItem(printGuardKey());}
  catch{toast(t('无法保存打印状态，请核对实物并断开重连后再继续'));}
}
function markPrintDisconnected(){if(printUncertainty)storePrintGuard({...printUncertainty,disconnected:true});}
function clearPrintGuardAfterConnect(){if(printUncertainty?.disconnected)storePrintGuard(null);}
window.addEventListener('storage',event=>{if(event.key===printGuardKey()){readPrintGuard();refreshStatus();}});
async function renderLabel(doc=documentData(), at=new Date(), mediaLength=null) {
  await ensureBundledFonts();
  const element=document.createElement('canvas');
  const output=new fabric.StaticCanvas(element,{width:Math.round(doc.length*MM),height:HEIGHT,backgroundColor:'#ffffff',enableRetinaScaling:false});
  try {
    await new Promise(resolve=>output.loadFromJSON(JSON.parse(JSON.stringify(doc.canvas)),resolve));
    applyTimeObjects(output.getObjects(),at);
    const filamentIssues=syncFilamentBarcodes(output.getObjects(), {allowAutoMatch:false});
    const designLength=doc.lengthMode==='auto'?autoLabelLength(output.getObjects(),doc.padding??2):doc.length;
    if(mediaLength!==null && designLength>mediaLength)throw Error(tr('当前画板长 {0} mm，超过 D110 的 {1} mm 标签。请缩短画板或调整内容后再打印。','This artboard is {0} mm long. Shorten it to fit the {1} mm D110 label.',designLength,mediaLength));
    const length=mediaLength??designLength,width=Math.round(length*MM);
    const codeModes=new Set();
    for(const object of filamentLeaves(output.getObjects()).filter(item=>item.filamentBarcode)) {
      codeModes.add(filamentBarcodeState(object,output.getObjects()).mode);
      const area=contentBounds([object]);
      if(area&&(area.left<-.01||area.top<-.01||area.right>width+.01||area.bottom>HEIGHT+.01))filamentIssues.push('耗材码超出打印区域，请移动耗材码或增加标签长度以保留完整图案和留白');
    }
    output.backgroundColor='#ffffff';output.setViewportTransform([1,0,0,1,0,0]);output.setDimensions({width,height:HEIGHT});output.renderAll();
    const box=contentBounds(output.getObjects()),overflow=!!box&&(box.left<-.1||box.top<-.1||box.right>width+.1||box.bottom>HEIGHT+.1);
    if(mediaLength!==null && overflow)throw Error(t('有内容超出 D110 的 50 × 12 mm 可打印区，请调整位置后再打印。'));
    return {image:output.toDataURL({format:'png',multiplier:1,enableRetinaScaling:false}),overflow,length,width,filamentIssues,codeModes:[...codeModes]};
  } finally {output.dispose();}
}
async function horizontalPNG(doc=documentData(), at=new Date()){return (await renderLabel(doc,at)).image;}
async function withDeviceLock(action) {
  if(!navigator.locks)throw Error(t('请使用新版 Edge 或 Chrome 打开本机工具，以避免多页面重复打印'));
  return navigator.locks.request('label-studio-device',{mode:'exclusive',ifAvailable:true},lock=>{
    if(!lock)throw Error(t('另一个页面正在操作打印机，请等待其完成'));
    return action();
  });
}
function printSettings(){
  const copies=number($('print-copies').value,1,20);if(!Number.isInteger(copies))throw Error(t('打印份数必须是整数'));
  return {copies,threshold:Math.round(number($('print-threshold').value,0,255)),dither:$('print-dither').checked,offset_x:Math.round(number($('print-offset-x').value,-2,2)*MM),offset_y:Math.round(number($('print-offset-y').value,-2,2)*MM)};
}
async function renderPrintFrame(doc,at,settings){
  const model=printerModel,rendered=await renderLabel(doc,at,model==='d110'?50:null),image=await rotatePNG(rendered.image,true);
  const payload={...settings,copies:1,image},data=await api('/preview',payload);
  return {model,payload,mono:data.image,preview:await rotatePNG(data.image,false),overflow:rendered.overflow,length:rendered.length,width:rendered.width,filamentIssues:rendered.filamentIssues,codeModes:rendered.codeModes,at};
}
function showPrintFrame(frame,doc){
  previewFilamentIssues=frame.filamentIssues||[];
  printImage=frame.payload.image;previewHorizontal=frame.preview;$('preview-image').src=frame.preview;
  $('preview-paper').style.width=frame.width+'px';$('preview-paper').style.aspectRatio=`${frame.width} / 120`;
  const {model,length,width,overflow,codeModes}=frame;
  previewDescription={model,length,width,overflow,codeModes};
  describePrintFrame(previewDescription,doc);
}
function describePrintFrame(frame,doc){
  const notes=[];
  if(frame.codeModes.includes('info'))notes.push(t('用手机相机扫资料二维码，可读取这张标签的六项耗材信息。'));
  if(frame.codeModes.includes('ean'))notes.push(t('商品条码使用已核对的原包装 EAN。Handy 识别结果需实机确认。'));
  $('preview-filament-warning').textContent=previewFilamentIssues.length?tr('暂不能发送打印：{0}','Cannot print: {0}',previewFilamentIssues.map(deviceMessage).join(tr('；','; '))):notes.join(' ');
  $('preview-font-warning').textContent=fontCompatibilityMessage(doc.canvas.objects);
  $('preview-size').textContent=tr('{0} × 15 mm 纸张 · 中间 12 mm 可打印','{0} × 15 mm tape · 12 mm printable',frame.length)+(frame.model==='d110'?t(' · D110 定长间隙纸'):doc.lengthMode==='auto'?t(' · 长度自适应'):'');
  const dynamic=hasTimeModules(doc.canvas.objects);
  $('preview-note').textContent=tr('实际点阵 {0} × 96','Print raster: {0} × 96 dots',frame.width)+(frame.overflow?t(' · 注意：内容超出打印区域，将被裁切'):t(' · 上下纸边各约 1.5 mm，不参与打印'));
  $('preview-note').classList.toggle('warning',frame.overflow);
  $('time-preview-note').textContent=dynamic?t('此图为时间示例，每张提交打印前会重新生成。请确认电脑时钟准确；出纸可能略晚于所标时间。'):'';
}
function invalidatePreview(){
  ++previewVersion;clearTimeout(previewTimer);
  previewDescription=null;previewReady=false;previewHorizontal='';printImage='';
  $('preview-image').removeAttribute('src');
  $('print-submit').disabled=true;$('export-png').disabled=true;
}
async function updatePreview(){
  if(printing)return;
  invalidatePreview();
  const document=structuredClone(printDocument||documentData());
  const version=previewVersion;$('preview-note').textContent=t('正在生成打印点阵…');$('print-error').textContent='';
  try{const frame=await renderPrintFrame(document,new Date(),printSettings());if(version!==previewVersion)return;showPrintFrame(frame,document);previewReady=true;$('print-submit').disabled=!printAvailable();$('export-png').disabled=false;}
  catch(e){if(version!==previewVersion)return;$('preview-image').removeAttribute('src');previewHorizontal='';$('preview-size').textContent=printerModel==='d110'?t('D110 · 50 × 15 mm 间隙纸'):t('当前画板');$('preview-filament-warning').textContent='';$('print-error').textContent=deviceMessage(e.message);$('preview-note').textContent=t('请调整画板或选择其他输出机型。');}
}
async function openPrint(){try{
  if(!currentProject||boardBusy)return;
  if(printing){$('print-dialog').showModal();return;}
  if(!canvas.getObjects().length){toast(t('先添加一些内容再打印。'));return;}
  printDocument=documentData();batchSummary='';invalidatePreview();$('preview-size').textContent=t('15 mm 纸张 · 正在生成内容长度');$('print-dialog').showModal();await Promise.all([refreshStatus(),updatePreview()]);
}catch(e){toast(deviceMessage(e.message));}}
async function sendPrint(){
  if(!printAvailable())return;
  let settings;try{settings=printSettings();}catch(e){$('print-error').textContent=deviceMessage(e.message);return;}
  const doc=JSON.parse(JSON.stringify(printDocument||documentData()));let completed=0,submitted=false;
  printing=true;cancelRequested=false;batchSummary='';++previewVersion;clearTimeout(previewTimer);
  updateModelControls();
  $('print-submit').disabled=true;$('print-submit').textContent=t('正在打印…');$('print-error').textContent='';$('print-cancel').hidden=false;$('print-cancel').disabled=false;
  $('print-dialog').querySelectorAll('input').forEach(i=>i.disabled=true);$('preview-refresh').disabled=true;$('export-png').disabled=true;
  document.querySelector('[data-close="print-dialog"]').disabled=true;
  try{
    await withDeviceLock(async()=>{
      await refreshStatus();if(!connected||['unknown','printing'].includes(printerJob.state))throw Error(t('当前打印机不可用，请先检查连接和上次任务状态'));
      for(let i=0;i<settings.copies;i++){
        if(cancelRequested)break;
        $('print-status').textContent=tr('正在准备 {0}/{1}，已确认完成 {2} 张','Preparing {0}/{1}. Completed: {2}',i+1,settings.copies,completed);
        const frame=await renderPrintFrame(doc,new Date(),settings);
        if(frame.filamentIssues.length)throw Error(tr('请检查耗材码：{0}','Check the filament code: {0}',frame.filamentIssues.map(deviceMessage).join(tr('；','; '))));
        if(cancelRequested)break;
        if(frame.model==='d110'&&!D110.connected())throw Error(t('D110 已断开，本张尚未发送'));
        showPrintFrame(frame,doc);$('print-status').textContent=tr('正在打印 {0}/{1}，等待设备完成通知…','Printing {0}/{1}. Waiting for confirmation…',i+1,settings.copies);
        submitted=true;
        if(frame.model==='d110'){
          // Web Bluetooth loses its job state if the tab closes before the device confirms.
          storePrintGuard({message:`D110 第 ${i+1}/${settings.copies} 张已提交，尚未确认；请核对出纸后断开并重连。`,disconnected:false});
          await D110.print(frame.mono);
          storePrintGuard(null);
          printerJob={state:'success',message:'D110 已确认本张完成'};
        }else{
          const result=await api('/print',frame.payload);printerJob=result.job||{};
        }
        if(printerJob.state!=='success')throw Error(printerJob.message||t('本张未收到完成确认'));
        submitted=false;completed++;
      }
    });
    batchSummary=(cancelRequested?'已停止剩余任务；':'')+`设备确认完成 ${completed}/${settings.copies} 张`+(cancelRequested||printerModel==='d110'?'':'，请手动切纸');
    $('print-status').textContent=deviceMessage(batchSummary);toast(deviceMessage(batchSummary));
  }catch(e){
    batchSummary=`已确认完成 ${completed}/${settings.copies} 张；剩余任务已停止`;
    if(submitted){printerJob={state:'unknown',message:batchSummary+'，当前张结果未知；请检查实物，点击断开再重新连接后继续'};storePrintGuard({message:printerJob.message,disconnected:false});}
    $('print-error').textContent=deviceMessage(e.message);$('print-status').textContent=deviceMessage(submitted?printerJob.message:batchSummary);
  }finally{
    printing=false;$('print-submit').textContent=t('发送打印');$('print-dialog').querySelectorAll('input').forEach(i=>i.disabled=false);$('preview-refresh').disabled=false;$('export-png').disabled=!previewReady;$('print-cancel').hidden=true;$('print-submit').disabled=!printAvailable();
    updateModelControls();
    document.querySelector('[data-close="print-dialog"]').disabled=false;
  }
}
