'use strict';

const BUNDLED_FONTS = [
  {value:'LabelSans',label:'思源黑体',family:'LabelSans',faces:[{url:'/static/fonts/source-han-sans-regular.otf',weight:'400'},{url:'/static/fonts/source-han-sans-bold.otf',weight:'700'}]},
  {value:'LabelSerif, LabelSans',label:'思源宋体（中等）',family:'LabelSerif',faces:[{url:'/static/fonts/source-han-serif-medium.otf',weight:'400'}]},
  {value:'LabelKai, LabelSans',label:'霞鹜文楷',family:'LabelKai',faces:[{url:'/static/fonts/lxgw-wenkai-regular.ttf',weight:'400'}]},
  {value:'LabelRounded, LabelSans',label:'资源圆体（中等）',family:'LabelRounded',faces:[{url:'/static/fonts/resource-han-rounded-medium.ttf',weight:'400'}]},
  {value:'LabelMono, LabelSans',label:'JetBrains Mono（等宽，中文搭配思源黑体）',family:'LabelMono',faces:[{url:'/static/fonts/jetbrains-mono-regular.ttf',weight:'400'}]}
];
let bundledFontsReady = false, bundledFontPromise = null;

function ensureBundledFonts() {
  if (bundledFontsReady) return Promise.resolve();
  if (bundledFontPromise) return bundledFontPromise;
  let timer;
  const faces = BUNDLED_FONTS.flatMap(font => font.faces.map(source => ({font, source, face:new FontFace(font.family, `url("${source.url}")`, {weight:source.weight,style:'normal'})})));
  const loads = Promise.all(faces.map(async ({font,source,face}) => {
    try { return await face.load(); }
    catch { throw Error(tr('{0}{1}加载失败，请确认工具的字体文件完整后重试。','Could not load {0}{1}. Check the bundled font files and retry.',t(font.label),source.weight==='700'?tr('（粗体）',' (bold)'):'')); }
  }));
  bundledFontPromise = Promise.race([loads,new Promise((_,reject) => {timer=setTimeout(()=>reject(Error(t('内置字体加载超时，请检查本地服务后重试。'))),45000);})])
    .then(loaded => {
      loaded.forEach(face => document.fonts.add(face));
      fabric.util.clearFabricFontCache();
      bundledFontsReady = true;
    })
    .catch(error => {bundledFontPromise = null;throw error;})
    .finally(() => clearTimeout(timer));
  return bundledFontPromise;
}

function assertFontsReady() {
  if (!bundledFontsReady) throw Error(t('内置字体尚未就绪，请等待字体加载完成后再编辑或打印。'));
}

function systemFontNames(objects) {
  const bundled = new Set(BUNDLED_FONTS.map(font=>font.family.toLowerCase())), result = new Set();
  function inspect(value) {
    const family = typeof value==='string'&&value.trim()?value:'Times New Roman';
    for (const part of family.split(',')) {
      const name = part.trim().replace(/^['"]|['"]$/g,'');
      if (name && !bundled.has(name.toLowerCase())) result.add(name);
    }
  }
  function visit(items) {
    for (const object of items) {
      if (['i-text','text','textbox'].includes(object.type)) {
        inspect(object.fontFamily);
        for (const row of Object.values(object.styles||{})) {
          for (const style of Object.values(row||{})) if (style?.fontFamily!==undefined) inspect(style.fontFamily);
        }
      }
      if (object.type==='group') visit(typeof object.getObjects==='function'?object.getObjects():object.objects||[]);
    }
  }
  visit(objects);return [...result];
}

function fontCompatibilityMessage(objects) {
  const names=systemFontNames(objects);
  return names.length?tr('此标签含系统字体（{0}），跨电脑请改用内置字体；原字体设置已保留。','This label uses system fonts ({0}). To use it on another computer, select bundled fonts. Your current settings are preserved.',names.join(tr('、',', '))):'';
}

function showSelectedFont(value) {
  const select=$('prop-font');
  select.querySelector('optgroup[data-document-font]')?.remove();
  if (![...select.options].some(option=>option.value===value)) {
    const group=document.createElement('optgroup'),option=document.createElement('option');
    group.label=t('当前文档字体（需本机安装）');group.dataset.documentFont='true';
    option.value=value;option.textContent=value;group.append(option);select.append(group);
  }
  select.value=value;
}
