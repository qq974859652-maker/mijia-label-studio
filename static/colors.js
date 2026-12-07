'use strict';

// English variant names from the linked manufacturers. Chinese entries here are search translations.
const OTHER_FILAMENT_PALETTES = {
  // https://spectrumfilaments.com/wp-content/uploads/2024/11/spectrum-portfolio-2025-en.pdf
  // https://spectrumfilaments.com/wp-content/themes/spectrumfilaments/pdf/spectrum-portfolio-2023-eng.pdf
  spectrum: {
    极地白:'Polar White',北极白:'Arctic White',象牙米色:'Ivory Beige',巴哈马黄:'Bahama Yellow',
    雄狮橙:'Lion Orange',胡萝卜橙:'Carrot Orange',血红:'Bloody Red',龙红:'Dragon Red',
    粉红豹:'Pink Panther',海军蓝:'Navy Blue',太平洋蓝:'Pacific Blue',蓝色泻湖:'Blue Lagoon',
    森林绿:'Forest Green',青柠绿:'Lime Green',银星:'Silver Star',花岗岩灰:'Granite Grey',
    荧光绿:'Fluorescent Green',荧光黄:'Fluorescent Yellow',荧光橙:'Fluorescent Orange',
    军用卡其:'Military Khaki',锈铜色:'Rust Copper',珍珠青铜:'Pearl Bronze',
    太阳耀斑:'Solar Flare',琥珀叶:'Amber Leaf',金色浆果:'Golden Berry',暗夜之火:'Night Fire',
    冰与火:'Fire & Ice',覆盆子绯红:'Raspberry Blush',品红之梦:'Magenta Dream',皇家紫水晶:'Royal Amethyst',
    大地混色:'Earth Blend',海洋混色:'Ocean Melange',霜光:'Frost Gloss',
    珍珠白:'Pearl White',辉煌金:'Glorious Gold',肉桂青铜:'Cinnamon Bronze',香辛铜:'Spicy Copper',
    玫瑰金:'Rose Gold',红宝石红:'Ruby Red',太妃糖粉:'Taffy Pink',糖果蓝:'Candy Blue',
    纯银色:'Sterling Silver',蓝宝石蓝:'Sapphire Blue',热带绿:'Tropical Green',苹果绿:'Apple Green',
    铝银色:'Aluminum Silver',柠檬奶油:'Lemon Cream',杏橙:'Apricot Orange',浅鲑鱼色:'Pale Salmon',
    火烈鸟红:'Flamingo Red',水蓝色:'Water Blue',鸡尾酒绿:'Cocktail Green',工业灰:'Industrial Grey'
  },
  // https://eu.flashforge.com/en-eu/collections/filament/products/pla
  flashforge: {烧钛色:'Burnt Titanium',玫瑰石英:'Rose Quartz',玛萨拉酒红:'Marsala',彩虹糖:'Rainbow Candy',人鱼之泪:'Mermaid Tears',夏日遐想:'Summer Reverie'},
  // https://store.anycubic.com/products/silk-pla-filament
  anycubic: {亮金色:'Shiny Gold',圣诞绿:'Christmas Green',圣诞红:'Christmas Red',彩虹色:'Rainbow',铜色:'Copper'},
  // https://wanhao-europe.com/en/collections/filament-pla-silk-wanhao/products/filament-pla-premium-silk-peacock-blue-1kg-1-75mm
  wanhao: {孔雀蓝:'Peacock Blue'}
};
const FILAMENT_BRAND_PALETTES = {...BRAND_FILAMENT_PALETTES,...SPECIAL_FILAMENT_PALETTES,...OTHER_FILAMENT_PALETTES};
const BASIC_FILAMENT_COLORS = {白色:'White',黑色:'Black',灰色:'Gray',红色:'Red',蓝色:'Blue',绿色:'Green',黄色:'Yellow',橙色:'Orange',紫色:'Purple',粉色:'Pink',棕色:'Brown',褐色:'Brown',银色:'Silver',金色:'Gold',透明:'Transparent',自然色:'Natural',玉石白:'Jade White',米白色:'Off White',深灰色:'Dark Gray',浅灰色:'Light Gray',深蓝色:'Dark Blue',浅蓝色:'Light Blue',天蓝色:'Sky Blue',奶油白:'Cream White',砖红色:'Brick Red',深红色:'Dark Red',荧光绿:'Fluorescent Green',丝绸金:'Silk Gold',孔雀蓝:'Peacock Blue'};
Object.assign(BASIC_FILAMENT_COLORS,{
  青色:'Cyan',青绿:'Teal',青蓝:'Cyan Blue',宝蓝:'Royal Blue',奶白:'Milky White',米色:'Beige',
  本色:'Natural',原色:'Natural',半透明:'Translucent',无色:'Colorless',透明无色:'Clear',
  玫红:'Rose Red',玫瑰红:'Rose Red',酒红:'Wine Red',珊瑚红:'Coral Red',驼色:'Camel',
  浅绿:'Light Green',浅黄:'Light Yellow',浅紫:'Light Purple',琥珀色:'Amber',橘色:'Orange',
  桃色:'Peach',古铜色:'Antique Bronze',珍珠黑:'Pearl Black',大理石白:'Marble White',
  木纹色:'Wood Grain',岩石色:'Stone',星空黑:'Starry Black',瓷白色:'Porcelain White',橡木色:'Oak',
  湖蓝:'Lake Blue',桃红:'Hot Pink',星云:'Nebula',玫瑰木:'Rosewood'
});
const FILAMENT_COLORS = {};
// A shared name with competing translations needs a brand or a conventional translation.
{
  const shared=new Map(), names=new Set();
  for (const palette of [BAMBU_FILAMENT_COLORS,...Object.values(FILAMENT_BRAND_PALETTES)]) {
    for (const [name,english] of Object.entries(palette)) {
      const key=name.replace(/色$/,'');
      names.add(name);
      if(!shared.has(key)) shared.set(key,english);
      else if(shared.get(key)!==english) shared.set(key,null);
    }
  }
  for(const name of names){
    const english=shared.get(name.replace(/色$/,''));
    if(english) FILAMENT_COLORS[name]=english;
  }
}
Object.assign(FILAMENT_COLORS,BASIC_FILAMENT_COLORS);

const COLOR_BRAND_ALIASES = {拓竹:'bambulab',bambu:'bambulab',易生:'esun',易生耗材:'esun',三绿:'sunlu',爱乐酷:'elegoo',聚复:'polymaker',聚复科技:'polymaker',prusa:'prusament',闪铸:'flashforge',纵维立方:'anycubic',万豪:'wanhao',创想三维:'creality',起迪:'qidi',科色:'kexcelled'};
function filamentColorPalette(brand='',type='') {
  const name=brand.toLowerCase().replace(/[\s_-]+/g,'');
  const key=Object.hasOwn(COLOR_BRAND_ALIASES,name)?COLOR_BRAND_ALIASES[name]:name;
  if(key==='bambulab'){
    const series=Object.keys(BAMBU_FILAMENT_SERIES_COLORS).find(s=>s.toLowerCase()===type.trim().toLowerCase());
    return series?BAMBU_FILAMENT_SERIES_COLORS[series]:BAMBU_FILAMENT_COLORS;
  }
  return Object.hasOwn(FILAMENT_BRAND_PALETTES,key)?FILAMENT_BRAND_PALETTES[key]:null;
}
function colorEntry(palette,name){
  if(!palette)return null;
  if(Object.hasOwn(palette,name))return palette[name];
  const variant=name.endsWith('色')?name.slice(0,-1):name+'色';
  return Object.hasOwn(palette,variant)?palette[variant]:null;
}
const FILAMENT_FINISHES = {丝绸:'Silk',哑光:'Matte',亚光:'Matte',磨砂:'Frosted',荧光:'Fluorescent',霓虹:'Neon',夜光:'Glow-in-the-Dark',珠光:'Pearlescent',金属:'Metallic',半透明:'Translucent',透明:'Transparent'};
function filamentColorEnglish(name,palette=null){
  const exact=colorEntry(palette,name)||colorEntry(BASIC_FILAMENT_COLORS,name)||colorEntry(FILAMENT_COLORS,name);
  if(exact)return exact;
  // A finish plus a known color is a descriptive label, independent of product availability.
  for(const [prefix,finish] of Object.entries(FILAMENT_FINISHES)){
    if(name.startsWith(prefix)){
      const rest=name.slice(prefix.length);
      const base=rest&&(colorEntry(BASIC_FILAMENT_COLORS,rest)||colorEntry(FILAMENT_COLORS,rest));
      if(base)return finish+' '+base;
    }
  }
  const mix=/^([红橙黄金绿青蓝紫粉黑白灰银棕]{2,3})(双色|三色|渐变)$/.exec(name);
  if(mix && (mix[2]==='渐变'||mix[1].length===(mix[2]==='双色'?2:3))){
    const shades=Array.from(mix[1],ch=>colorEntry(BASIC_FILAMENT_COLORS,ch)).join('-');
    return shades+(mix[2]==='渐变'?' Gradient':'');
  }
  return null;
}
