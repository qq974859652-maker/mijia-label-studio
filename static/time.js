'use strict';
// A time module stores formatting rules; each printed copy gets one clock snapshot.
function validateTimeModule(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      typeof value.format !== 'string' || !value.format.trim() || value.format.length > 80 ||
      !['Asia/Shanghai','local'].includes(value.timezone) ||
      !Number.isInteger(value.offsetDays) || Math.abs(value.offsetDays) > 36500 ||
      typeof value.prefix !== 'string' || value.prefix.length > 40 ||
      typeof value.suffix !== 'string' || value.suffix.length > 40 ||
      (value.weekdayLocale !== undefined && !['zh-CN','en'].includes(value.weekdayLocale))) throw Error(tr('时间组件格式无效','Invalid time field format.'));
}
function formatTimeModule(config, at = new Date()) {
  validateTimeModule(config);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone:config.timezone==='local'?undefined:config.timezone,
    year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
  }).formatToParts(at);
  const p=Object.fromEntries(parts.map(part=>[part.type,part.value]));
  // Calendar-day offset, so date labels remain correct across month/year and DST boundaries.
  const civil=new Date(Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day)+config.offsetDays));
  const pad=n=>String(n).padStart(2,'0');
  const day=civil.getUTCDay();
  const weekday=config.weekdayLocale==='en'?['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][day]:'周'+'日一二三四五六'[day];
  const values={YYYY:String(civil.getUTCFullYear()),MM:pad(civil.getUTCMonth()+1),DD:pad(civil.getUTCDate()),HH:p.hour,mm:p.minute,ss:p.second,ddd:weekday};
  return config.prefix+config.format.replace(/YYYY|ddd|MM|DD|HH|mm|ss/g,token=>values[token])+config.suffix;
}
function hasTimeModules(objects) {return objects.some(o=>o.timeModule || (o.objects && hasTimeModules(o.objects)));}
function applyTimeObjects(objects, at) {
  for (const o of objects) {
    // Updating text must not reuse a group's old cached bounds or shift its saved origin.
    o.objectCaching=false;
    if (o.timeModule) {o.set({text:formatTimeModule(o.timeModule,at),editable:false});o.setCoords();}
    if (o.type==='group') applyTimeObjects(o.getObjects(),at);
  }
}
function restoreObjectState(objects) {
  for (const o of objects) {
    if(['i-text','text','textbox'].includes(o.type)&&!o.styles)o.styles={};
    if(o.isQR)setQRControls(o);
    if(o.timeModule)o.set({editable:false});
    if(o.lockMovementX)o.set({selectable:false,evented:false});
    if(o.type==='group')restoreObjectState(o.getObjects());
  }
}
function addTimeModule(kind='datetime') {
  assertFontsReady();
  const config={format:kind==='time'?'HH:mm:ss':kind==='datetime'?'YYYY-MM-DD HH:mm:ss':'YYYY-MM-DD',prefix:kind==='offset'?tr('到期：','Due: '):'',suffix:'',timezone:'Asia/Shanghai',offsetDays:kind==='offset'?7:0,weekdayLocale:uiLanguage()};
  const object=new fabric.IText(formatTimeModule(config),{left:16,top:32,fontFamily:'LabelSans',fontSize:18,fill:'#111111',timeModule:config,editable:false,labelName:'动态时间'});
  addObject(object);
}
function refreshTimeProperties() {
  const o=canvas.getActiveObject(),config=o?.timeModule;
  $('time-properties').hidden=!config;
  $('prop-text').disabled=!!config;
  if(!config)return;
  $('object-type').textContent=tr('动态时间','Dynamic time');
  for(const [id,key] of [['time-format','format'],['time-prefix','prefix'],['time-suffix','suffix'],['time-zone','timezone'],['time-offset','offsetDays']])$(id).value=config[key];
  $('time-example').textContent=tr('示例：{0}','Example: {0}',formatTimeModule(config));
  $('time-properties').querySelectorAll('input,select,button').forEach(input=>input.disabled=!!o.lockMovementX);
}
function initTimeModules() {
  document.querySelectorAll('[data-time]').forEach(button=>button.onclick=()=>addTimeModule(button.dataset.time));
  for(const id of ['time-format','time-prefix','time-suffix','time-zone','time-offset'])$(id).addEventListener('change',()=>{
    const o=canvas.getActiveObject();if(!o?.timeModule||o.lockMovementX)return;
    try {
      const config={...o.timeModule,format:$('time-format').value,prefix:$('time-prefix').value,suffix:$('time-suffix').value,timezone:$('time-zone').value,offsetDays:Number($('time-offset').value)};
      validateTimeModule(config);o.set({timeModule:config,text:formatTimeModule(config)});o.setCoords();canvas.requestRenderAll();commit();
    }catch(e){toast(e.message);refreshTimeProperties();}
  });
  $('time-freeze').onclick=()=>{
    const o=canvas.getActiveObject();if(!o?.timeModule||o.lockMovementX)return;
    o.set({text:formatTimeModule(o.timeModule),editable:true,labelName:'固定时间'});delete o.timeModule;
    o.setCoords();canvas.requestRenderAll();commit();toast(tr('已转为普通文字，后续打印不再更新时间','Converted to plain text. The printed time is now fixed.'));
  };
}
