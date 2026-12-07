'use strict';

const BUILTIN_TEMPLATES = [
  {id:'storage',name:'收纳标签',category:'收纳整理',caption:'编号框 / 换季衣物',length:50,dynamic:false,description:'编号与名称分区，适合收纳箱。'},
  {id:'cable',name:'线缆标识',category:'线缆网络',caption:'USB-C / 工作电脑',length:40,dynamic:false,description:'接口色块与设备名称，方便辨认线缆。'},
  {id:'date',name:'日期标签',category:'日期记录',caption:'固定日期 / 手动编辑',length:55,dynamic:false,description:'载入当天日期作为普通文字，后续打印保持不变。'},
  {id:'drawer',name:'极简抽屉',category:'收纳整理',caption:'细线 / 简洁分类',length:30,dynamic:false,description:'留白与底部细线，适合抽屉正面。'},
  {id:'archive',name:'文档归档',category:'收纳整理',caption:'索引页签 / 两行信息',length:55,dynamic:false,description:'年份编号、文档主题与归档范围。'},
  {id:'parts',name:'零件料盒',category:'收纳整理',caption:'规格大字 / 料号与位置',length:50,dynamic:false,description:'规格与库位分列，适合小零件收纳。'},
  {id:'moving',name:'搬家箱单',category:'收纳整理',caption:'箱号 / 房间 / 内容',length:65,dynamic:false,description:'箱号、目的房间与内容摘要独立可编辑。'},
  {id:'jar',name:'厨房罐贴',category:'收纳整理',caption:'圆角框 / 品名居中',length:35,dynamic:false,description:'双层文字与细框，适合常用调料罐。'},
  {id:'dual-cable',name:'双端线缆',category:'线缆网络',caption:'两端同名 / 中间折叠',length:60,dynamic:false,description:'左右重复接口名称，中间虚线表示折叠位置。'},
  {id:'ethernet',name:'网线端口',category:'线缆网络',caption:'端口编号 / 连接位置',length:45,dynamic:false,description:'大号端口编号与来源、去向分区。'},
  {id:'charger',name:'充电器标识',category:'线缆网络',caption:'接口 / 功率 / 用途',length:50,dynamic:false,description:'示例参数可编辑，请按实际充电器铭牌填写。'},
  {id:'opened',name:'开封日期',category:'日期记录',caption:'动态日期 / 开封记录',length:55,dynamic:true,description:'打印时生成开封日期，仅记录时间，不推算保质期。'},
  {id:'inspection',name:'巡检时间',category:'日期记录',caption:'设备编号 / 精确到秒',length:65,dynamic:true,description:'每份打印自动更新日期与时分秒。'},
  {id:'made',name:'制作记录',category:'日期记录',caption:'样品名称 / 制作时间',length:65,dynamic:true,description:'适合样品或手工作品，打印时填写制作时间。'},
  {id:'return',name:'归还提醒',category:'日期记录',caption:'动态日期 / 示例加 7 天',length:55,dynamic:true,description:'默认打印日期加 7 天，可在时间组件属性修改偏移。'},
  {id:'asset',name:'设备资产',category:'设备管理',caption:'资产编号 / 名称与位置',length:60,dynamic:false,description:'设备资产号突出显示，名称与位置位于下行。'},
  {id:'maintenance',name:'维护记录',category:'设备管理',caption:'维护项目 / 动态日期',length:65,dynamic:true,description:'记录本次维护项目和打印日期，不代表安全认证。'},
  {id:'item-qr',name:'物品二维码',category:'设备管理',caption:'示例 ITEM-001 / 扫码识别',length:55,dynamic:false,description:'码内容为 ITEM-001。修改旁边文字不会改变码内容；请用二维码工具新建并替换示例码。'},
  {id:'name',name:'姓名贴',category:'日常标识',caption:'姓氏徽记 / 个人物品',length:35,dynamic:false,description:'姓氏与全名组合，适合文具、杯具与工具。'},
  {id:'version',name:'文件版本',category:'日常标识',caption:'文档标题 / 版本号',length:50,dynamic:false,description:'版本角标与状态分区，适合文件夹封面。'},
  {id:'direction',name:'方向提示',category:'日常标识',caption:'线条箭头 / 取用方向',length:40,dynamic:false,description:'普通收纳方向提示，可旋转箭头与修改文字。'},
  {id:'filament-spool',name:'料卷标准',category:'3D打印耗材',caption:'PETG 灰色 / 料卷标准',length:120,dynamic:false,description:'类型、颜色优先，品牌其次。示例信息，请按实际修改；购入价为当前包装总价，重量为净重；JD=京东。六项可独立编辑；右侧自动生成当前六项信息的资料二维码，普通手机可扫码；Handy 商品识别需绑定原包装 EAN。'},
  {id:'filament-bold',name:'料卷大字',category:'3D打印耗材',caption:'PLA 白色 / 大字料卷',length:120,dynamic:false,description:'大字类型与颜色框，适合远看辨认。示例信息，请按实际修改；购入价为当前包装总价，重量为净重；TB=淘宝。六项可独立编辑；右侧自动生成当前六项信息的资料二维码，普通手机可扫码；Handy 商品识别需绑定原包装 EAN。'},
  {id:'filament-bag',name:'密封袋',category:'3D打印耗材',caption:'TPU 95A 黑色 / 密封袋',length:120,dynamic:false,description:'上排材料身份、下排购入信息。示例信息，请按实际修改；购入价为当前包装总价，重量为净重；TM=天猫。六项可独立编辑；右侧自动生成当前六项信息的资料二维码，普通手机可扫码；Handy 商品识别需绑定原包装 EAN。'},
  {id:'filament-box',name:'料盒索引',category:'3D打印耗材',caption:'ASA 自然色 / 料盒索引',length:120,dynamic:false,description:'左侧类型索引，右侧颜色与品牌。示例信息，请按实际修改；购入价为当前包装总价，重量为净重；PDD=拼多多。六项可独立编辑；右侧自动生成当前六项信息的资料二维码，普通手机可扫码；Handy 商品识别需绑定原包装 EAN。'},
  {id:'filament-mini',name:'分装小卷',category:'3D打印耗材',caption:'PLA SILK 金色 / 分装小卷',length:120,dynamic:false,description:'材料身份框与分装信息侧栏。示例信息，请按实际修改；购入价为当前这包的总价，重量为本包净重，不是剩余量；XY=闲鱼。六项可独立编辑；右侧自动生成当前六项信息的资料二维码，普通手机可扫码；Handy 商品识别需绑定原包装 EAN。'},
  {id:'filament-swatch',name:'色卡样品',category:'3D打印耗材',caption:'ABS 红色 / 色卡样品',length:120,dynamic:false,description:'颜色与类型双行突出显示。示例信息，请按实际修改；购入价为当前样品包装总价，重量为净重；JD=京东。六项可独立编辑；右侧自动生成当前六项信息的资料二维码，普通手机可扫码；Handy 商品识别需绑定原包装 EAN。'},
  {id:'filament-bambu-reference',name:'拓竹原包装参考',category:'3D打印耗材',caption:'PLA Basic 玉石白 / 原包装条码',length:120,dynamic:false,description:'按用户提供的拓竹 PLA Basic 玉石白原包装样本整理，包含 1 kg 带盘、料号 10100、直径及喷嘴/烘干参数；照片没有购买平台和价格，相关字段保留待填占位。条码复刻原码 6975337031024；更换材料后自动改用资料二维码；只有完整商品身份精确匹配已核对记录时才复用 EAN。'}
];

const TEMPLATE_CATALOG_EN = {
  storage:['Storage bin','Box number / seasonal clothing','A separate number and name for each storage bin.'],
  cable:['Cable tag','USB-C / work computer','Identify a cable by its connector and device.'],
  date:['Date label','Fixed date / editable','Starts with today’s date as editable text and stays fixed when printed.'],
  drawer:['Drawer label','Fine rule / simple category','A minimal label for the front of a drawer.'],
  archive:['Document archive','File index / two lines','Record a file number, subject and contents.'],
  parts:['Parts bin','Size / part number / location','Keep the part size beside its number and storage location.'],
  moving:['Moving box','Box number / room / contents','Edit the box number, destination and packing list separately.'],
  jar:['Kitchen jar','Rounded frame / centered name','Label a jar with two lines of text inside a fine border.'],
  'dual-cable':['Fold-over cable tag','Repeated names / fold line','The connector name appears on both ends. Fold at the dotted line.'],
  ethernet:['Ethernet port','Port ID / endpoints','Identify a network port and show where the cable goes.'],
  charger:['Charger label','Connector / wattage / use','Replace the sample values with the ratings on your charger.'],
  opened:['Opened on','Print date / opening record','Stamp the opening date when printing. No expiry date is calculated.'],
  inspection:['Inspection log','Equipment ID / timestamp','Stamp each copy with its print date and time, down to seconds.'],
  made:['Made on','Sample name / timestamp','Stamp the print time on a sample or handmade item.'],
  return:['Return reminder','Due date / 7-day offset','Defaults to seven days after printing. Adjust the offset in time properties.'],
  asset:['Asset tag','Asset ID / name / location','Place a prominent asset number above the name and location.'],
  maintenance:['Maintenance log','Service / print date','Record the maintenance performed and the date of printing.'],
  'item-qr':['Item QR code','ITEM-001 / scan to identify','The example encodes ITEM-001. To change the code, replace it with a new QR code.'],
  name:['Name tag','Initial / personal belongings','Mark stationery, mugs or tools with a name and initial.'],
  version:['Document version','Title / version number','Identify a folder by document title, version and status.'],
  direction:['Direction arrow','Arrow / access direction','Rotate the arrow and edit the text to mark a storage or access direction.'],
  'filament-spool':['Spool label','Gray PETG / standard spool','Show filament type, color, brand, net weight, purchase price and marketplace.'],
  'filament-bold':['Large-print spool','White PLA / large type','Large material and color fields make spools easier to identify from a distance.'],
  'filament-bag':['Filament bag','Black TPU 95A / sealed bag','Show material details above the purchase information on a sealed bag.'],
  'filament-box':['Filament bin index','Natural ASA / bin index','Keep a prominent material index alongside the color and brand.'],
  'filament-mini':['Rewound spool','Gold silk PLA / small spool','Record the net weight and total price for this portion of filament.'],
  'filament-swatch':['Filament swatch','Red ABS / color sample','Identify a sample by color and material, with the sample weight and price.'],
  'filament-bambu-reference':['Bambu Lab package reference','Jade White PLA Basic / package EAN','Based on the Jade White PLA Basic 1 kg spool, part 10100 and EAN 6975337031024. Includes diameter, nozzle and drying settings from its package.']
};
const FILAMENT_LAYER_EN = {'耗材类型':'Material type','耗材品牌':'Brand','耗材颜色':'Color','净重':'Net weight','购入价':'Purchase price','购买平台':'Marketplace','包装形态':'Packaging','材料料号':'Part number','耗材直径':'Diameter','喷嘴温度':'Nozzle temperature','烘干建议':'Drying instructions'};
function templateLayerName(object) {
  const name=object.labelName;
  if(uiLanguage()!=='en'||!name)return name;
  if(object.filamentField&&Object.hasOwn(FILAMENT_LAYER_EN,name))return FILAMENT_LAYER_EN[name];
  if(object.filamentBarcode&&name==='耗材商品条码')return 'Filament code';
  if(object.timeModule&&name==='动态时间')return 'Print time';
  if(object.type==='i-text'&&name==='固定时间')return 'Fixed time';
  if(object.isQR&&name==='二维码')return 'QR code';
  if(object.isQR&&name==='示例二维码 ITEM-001')return 'Sample QR code ITEM-001';
  if(object.type==='rect'&&name==='收纳编号边框')return 'Box number frame';
  return name;
}

function createTemplateDocument(id, at = new Date()) {
  assertFontsReady();
  const template = BUILTIN_TEMPLATES.find(item => item.id === id);
  if (!template) throw Error(tr('没有找到这个内置模板','Built-in template not found.'));
  if (!(at instanceof Date) || !Number.isFinite(at.getTime())) throw Error(tr('模板日期无效','Invalid template date.'));
  const boardName = tr(template.name,TEMPLATE_CATALOG_EN[id][0]);
  const width = template.length * 8, objects = [];
  const isFilamentTemplate = template.category === '3D打印耗材';
  const filamentId = isFilamentTemplate ? crypto.randomUUID() : '';
  const filamentFields = {'耗材类型':'type','耗材品牌':'brand','耗材颜色':'color','净重':'weight','购入价':'price','购买平台':'platform'};
  function text(value, x, y, size, options = {}) {
    const {maxWidth = width - x - 8, ...style} = options;
    const object = new fabric.IText(value, {left:x,top:y,fontFamily:'LabelSans',fontSize:size,fill:'#111111',...style});
    while (object.width > maxWidth && object.fontSize > 12) object.set('fontSize', object.fontSize - 1);
    if (object.width > maxWidth + .1) throw Error(tr('模板“{0}”文字过长','Text is too long for the “{0}” template.',boardName));
    const field = isFilamentTemplate && (style.filamentField || filamentFields[style.labelName]);
    if (field) {
      object.set({filamentId,filamentField:field});
      if (field === 'type') object.set('filamentMaxWidth', maxWidth);
      if (field === 'color') object.set('filamentColorLayout',{width:maxWidth,height:({ 'filament-spool':34,'filament-bold':40,'filament-bag':31,'filament-box':34,'filament-mini':36,'filament-swatch':31,'filament-bambu-reference':30 })[id],fontSize:size});
    }
    objects.push(object); return object;
  }
  function rect(x,y,w,h,options={}) {
    const object = new fabric.Rect({left:x,top:y,width:w,height:h,fill:'transparent',stroke:'#111111',strokeWidth:1,...options});
    objects.push(object); return object;
  }
  function line(x1,y1,x2,y2,options={}) {
    const object = new fabric.Line([x1,y1,x2,y2],{stroke:'#111111',strokeWidth:1,...options});
    objects.push(object); return object;
  }
  function time(format,x,y,size,options={}) {
    const {offsetDays=0,prefix='',suffix='',...style}=options;
    const config={format,prefix,suffix,timezone:'Asia/Shanghai',offsetDays};
    return text(formatTimeModule(config,at),x,y,size,{fontFamily:'LabelSans',timeModule:config,editable:false,labelName:'动态时间',...style});
  }
  switch (id) {
    case 'storage':
      rect(12,12,72,72,{strokeWidth:2,rx:4,ry:4,labelName:'收纳编号边框'});
      text('01',25,24,34,{fontFamily:'LabelSans',fontWeight:'bold'});
      text('换季衣物',101,16,29,{fontWeight:'bold'});
      text('STORAGE / 收纳箱',103,57,13);
      break;
    case 'cable':
      rect(8,15,92,66,{fill:'#111111',strokeWidth:0,rx:3,ry:3});
      text('USB-C',16,35,22,{fontFamily:'LabelSans',fontWeight:'bold',fill:'#ffffff',maxWidth:78});
      text('工作电脑',115,31,30,{fontWeight:'bold'});
      break;
    case 'date': {
      const date = formatTimeModule({format:'YYYY.MM.DD',prefix:'',suffix:'',timezone:'Asia/Shanghai',offsetDays:0},at);
      text('开封日期',16,29,24);
      line(125,18,125,78,{strokeWidth:2});
      text(date,145,25,34,{fontFamily:'LabelSans',fontWeight:'bold'});
      break;
    }
    case 'drawer':
      text('文具杂物',22,16,29,{fontWeight:'bold',maxWidth:196});
      text('STATIONERY',24,53,13,{fontFamily:'LabelSans',charSpacing:100});
      line(24,78,214,78,{strokeWidth:2});
      break;
    case 'archive':
      rect(10,10,74,74,{rx:3,ry:3});
      text('A-01',20,21,22,{fontFamily:'LabelSans',fontWeight:'bold',maxWidth:56});
      text('2026',28,54,15,{fontFamily:'LabelSans',maxWidth:50});
      text('项目资料',102,12,28,{fontWeight:'bold'});
      line(103,51,424,51);
      text('合同 · 图纸 · 交付文件',103,61,16);
      break;
    case 'parts':
      text('M3 × 10',14,11,32,{fontFamily:'LabelSans',fontWeight:'bold',maxWidth:210});
      text('内六角螺丝',16,57,18,{maxWidth:210});
      line(239,14,239,82);
      text('库位 B-02',257,17,17,{maxWidth:128});
      text('料号 001',257,54,16,{maxWidth:128});
      break;
    case 'moving':
      rect(10,11,66,72,{strokeWidth:2});
      text('03',22,24,35,{fontFamily:'LabelSans',fontWeight:'bold',maxWidth:50});
      text('书房',94,12,29,{fontWeight:'bold',maxWidth:110});
      text('BOX / 搬家箱单',316,21,14,{maxWidth:187});
      line(95,51,503,51);
      text('书籍 · 笔记本 · 桌面用品',96,61,18);
      break;
    case 'jar':
      rect(9,9,260,76,{rx:15,ry:15});
      text('咖啡豆',91,16,28,{fontWeight:'bold',maxWidth:99});
      line(34,56,244,56);
      text('COFFEE BEANS',83,65,13,{fontFamily:'LabelSans',charSpacing:20,maxWidth:160});
      break;
    case 'dual-cable':
      text('USB-C',38,16,27,{fontFamily:'LabelSans',fontWeight:'bold',maxWidth:168});
      text('工作电脑',52,54,19,{maxWidth:150});
      line(239,9,239,86,{strokeDashArray:[4,4]});
      text('USB-C',279,16,27,{fontFamily:'LabelSans',fontWeight:'bold',maxWidth:168});
      text('工作电脑',293,54,19,{maxWidth:150});
      break;
    case 'ethernet':
      text('LAN 01',14,23,31,{fontFamily:'LabelSans',fontWeight:'bold',maxWidth:150});
      line(171,13,171,83,{strokeWidth:2});
      text('路由器 → 书房',188,16,18,{maxWidth:156});
      line(189,49,342,49);
      text('面板端口 A-01',188,59,16,{maxWidth:156});
      break;
    case 'charger':
      rect(9,12,4,70,{fill:'#111111',strokeWidth:0});
      text('USB-C 充电器',25,10,25,{fontWeight:'bold'});
      line(26,43,383,43);
      text('65W',25,51,29,{fontFamily:'LabelSans',fontWeight:'bold',maxWidth:85});
      text('笔记本 / 手机',128,57,19,{maxWidth:255});
      break;
    case 'opened':
      text('开封记录',16,10,15,{fontWeight:'bold'});
      line(16,34,423,34);
      text('密封罐',16,47,25,{maxWidth:100});
      line(126,43,126,82);
      time('YYYY-MM-DD',146,44,29,{fontWeight:'bold',maxWidth:277});
      break;
    case 'inspection':
      rect(10,12,73,70,{rx:3,ry:3});
      text('巡检',23,30,23,{fontWeight:'bold',maxWidth:54});
      text('设备 A-01',103,12,23,{fontWeight:'bold',maxWidth:266});
      text('记录时间',418,18,14,{maxWidth:88});
      time('YYYY-MM-DD HH:mm:ss',103,51,25,{maxWidth:402});
      break;
    case 'made':
      text('样品 A',16,11,27,{fontWeight:'bold',maxWidth:235});
      text('制作记录 / SAMPLE',307,18,14,{maxWidth:196});
      line(16,44,503,44,{strokeWidth:2});
      text('制作于',17,58,17,{maxWidth:63});
      time('YYYY-MM-DD HH:mm:ss',99,53,24,{maxWidth:404});
      break;
    case 'return':
      rect(10,12,86,70,{strokeDashArray:[4,3],rx:2,ry:2});
      text('借用',29,20,22,{fontWeight:'bold',maxWidth:54});
      text('RETURN',27,56,13,{fontFamily:'LabelSans',maxWidth:64});
      text('归还提醒',116,12,24,{fontWeight:'bold',maxWidth:302});
      time('YYYY-MM-DD',116,49,29,{offsetDays:7,fontWeight:'bold',maxWidth:302});
      break;
    case 'asset':
      text('ASSET',15,13,14,{fontFamily:'LabelSans',charSpacing:100,maxWidth:85});
      text('IT-001',111,8,34,{fontFamily:'LabelSans',fontWeight:'bold',maxWidth:240});
      rect(386,14,76,30,{rx:3,ry:3});
      text('设备资产',396,21,14,{maxWidth:59});
      line(16,51,462,51);
      text('名称：工作电脑',16,63,17,{maxWidth:240});
      text('位置：书房',306,63,17,{maxWidth:156});
      break;
    case 'maintenance':
      rect(10,12,83,70,{rx:3,ry:3});
      text('维护',28,21,22,{fontWeight:'bold',maxWidth:54});
      text('RECORD',22,56,13,{fontFamily:'LabelSans',maxWidth:64});
      text('滤网清洁',112,12,25,{fontWeight:'bold',maxWidth:215});
      text('设备 A-01',355,19,16,{maxWidth:149});
      line(113,46,503,46);
      text('记录日期',113,62,16,{maxWidth:94});
      time('YYYY-MM-DD',232,56,26,{maxWidth:271});
      break;
    case 'item-qr': {
      const qr = createQR('ITEM-001'); qr.set({left:14,top:Math.floor((96-qr.height)/2),labelName:'示例二维码 ITEM-001'}); objects.push(qr);
      line(92,14,92,82);
      text('物品编号',112,10,15);
      text('ITEM-001',110,32,31,{fontFamily:'LabelSans',fontWeight:'bold'});
      text('示例内容 · 可替换',112,72,13);
      break;
    }
    case 'name':
      rect(9,12,260,70,{rx:32,ry:32});
      text('林',28,26,31,{fontWeight:'bold',maxWidth:40});
      line(77,25,77,69);
      text('林小满',97,21,26,{fontWeight:'bold',maxWidth:153});
      text('个人物品',99,55,14,{maxWidth:151});
      break;
    case 'version':
      rect(9,9,380,76,{rx:3,ry:3});
      text('项目文档',23,15,23,{fontWeight:'bold',maxWidth:250});
      rect(305,16,71,29,{rx:3,ry:3});
      text('v1.0',320,20,18,{fontFamily:'LabelSans',fontWeight:'bold',maxWidth:47});
      line(23,51,376,51);
      text('REV / 版本记录',24,64,13,{maxWidth:230});
      text('草稿',332,59,18,{maxWidth:44});
      break;
    case 'direction':
      line(17,47,117,47,{strokeWidth:4});
      line(86,22,117,47,{strokeWidth:4});
      line(86,72,117,47,{strokeWidth:4});
      text('取用方向',145,17,26,{fontWeight:'bold',maxWidth:159});
      text('向右拿取',147,57,17,{maxWidth:157});
      break;
    case 'filament-spool':
      text('PETG',16,11,32,{fontFamily:'LabelSans',fontWeight:'bold',maxWidth:103,labelName:'耗材类型'});
      text('灰色',141,14,28,{fontWeight:'bold',maxWidth:110,labelName:'耗材颜色'});
      text('拓竹',288,19,22,{maxWidth:148,labelName:'耗材品牌'});
      rect(486,13,56,30,{rx:3,ry:3});
      text('JD',503,20,14,{fontFamily:'LabelSans',maxWidth:30,labelName:'购买平台'});
      line(17,51,542,51);
      text('净重 1 kg',17,64,18,{maxWidth:145,labelName:'净重'});
      text('包总价 ¥69',207,64,18,{maxWidth:240,labelName:'购入价'});
      break;
    case 'filament-bold':
      rect(10,10,231,74,{rx:4,ry:4});
      text('PLA',22,17,36,{fontFamily:'LabelSans',fontWeight:'bold',maxWidth:82,labelName:'耗材类型'});
      text('白色',115,23,28,{fontWeight:'bold',maxWidth:118,labelName:'耗材颜色'});
      line(24,67,226,67,{strokeWidth:2});
      text('SUNLU',247,16,24,{fontFamily:'LabelSans',maxWidth:202,labelName:'耗材品牌'});
      text('TB',551,18,14,{fontFamily:'LabelSans',maxWidth:35,labelName:'购买平台'});
      text('净重 1 kg',247,58,18,{maxWidth:134,labelName:'净重'});
      text('包总价 ¥49',409,58,18,{maxWidth:174,labelName:'购入价'});
      break;
    case 'filament-bag':
      text('TPU 95A',17,11,30,{fontFamily:'LabelSans',fontWeight:'bold',maxWidth:176,labelName:'耗材类型'});
      text('黑色',217,15,27,{fontWeight:'bold',maxWidth:126,labelName:'耗材颜色'});
      text('eSUN',393,19,21,{fontFamily:'LabelSans',maxWidth:147,labelName:'耗材品牌'});
      line(17,49,542,49,{strokeDashArray:[5,4]});
      text('净重 500 g',18,61,17,{maxWidth:157,labelName:'净重'});
      text('包总价 ¥89',211,61,17,{maxWidth:220,labelName:'购入价'});
      text('TM',502,62,15,{fontFamily:'LabelSans',maxWidth:37,labelName:'购买平台'});
      line(18,85,542,85);
      break;
    case 'filament-box':
      text('ASA',23,20,32,{fontFamily:'LabelSans',fontWeight:'bold',maxWidth:83,labelName:'耗材类型'});
      text('料盒',36,64,14,{maxWidth:66});
      line(123,11,123,84,{strokeWidth:2});
      text('自然色',148,14,27,{fontWeight:'bold',maxWidth:121,labelName:'耗材颜色'});
      text('Polymaker',294,19,21,{fontFamily:'LabelSans',maxWidth:204,labelName:'耗材品牌'});
      text('PDD',546,19,14,{fontFamily:'LabelSans',maxWidth:40,labelName:'购买平台'});
      line(149,51,584,51);
      text('净重 1 kg',149,64,17,{maxWidth:144,labelName:'净重'});
      text('包总价 ¥129',331,64,17,{maxWidth:252,labelName:'购入价'});
      break;
    case 'filament-mini':
      rect(10,10,294,74,{rx:4,ry:4});
      text('PLA SILK',20,15,29,{fontFamily:'LabelSans',fontWeight:'bold',maxWidth:145,labelName:'耗材类型'});
      text('金色',179,17,27,{fontWeight:'bold',maxWidth:117,labelName:'耗材颜色'});
      text('SUNLU',21,56,21,{fontFamily:'LabelSans',maxWidth:250,labelName:'耗材品牌'});
      text('净重 250 g',310,11,17,{maxWidth:193,labelName:'净重'});
      text('包总价 ¥29',310,42,17,{maxWidth:193,labelName:'购入价'});
      text('XY',465,71,14,{fontFamily:'LabelSans',maxWidth:39,labelName:'购买平台'});
      break;
    case 'filament-swatch':
      rect(10,10,170,75,{rx:3,ry:3});
      text('红色',29,14,28,{fontWeight:'bold',maxWidth:136,labelName:'耗材颜色'});
      text('ABS',28,48,31,{fontFamily:'LabelSans',fontWeight:'bold',maxWidth:137,labelName:'耗材类型'});
      text('Creality',208,16,22,{fontFamily:'LabelSans',maxWidth:256,labelName:'耗材品牌'});
      text('JD',554,19,14,{fontFamily:'LabelSans',maxWidth:30,labelName:'购买平台'});
      line(209,50,584,50);
      text('净重 50 g',209,64,17,{maxWidth:158,labelName:'净重'});
      text('包总价 ¥5',399,64,17,{maxWidth:184,labelName:'购入价'});
      break;
    case 'filament-bambu-reference':
      text('PLA Basic',16,8,28,{fontWeight:'bold',maxWidth:222,labelName:'耗材类型'});
      text('拓竹',260,16,20,{maxWidth:78,labelName:'耗材品牌'});
      text('玉石白 / Jade White',16,42,22,{fontWeight:'bold',maxWidth:320,labelName:'耗材颜色'});
      text('净重 1 kg',16,75,14,{maxWidth:110,labelName:'净重'});
      text('带盘',138,75,14,{maxWidth:42,labelName:'包装形态',filamentField:'packaging'});
      text('料号',200,75,14,{maxWidth:32});
      text('10100',239,75,14,{maxWidth:85,labelName:'材料料号',filamentField:'code'});
      line(346,12,346,84);
      text('直径 1.75±0.03 mm',365,8,16,{maxWidth:230,labelName:'耗材直径',filamentField:'diameter'});
      text('喷嘴 190–230°C',365,30,16,{maxWidth:230,labelName:'喷嘴温度',filamentField:'nozzle'});
      text('烘干 55°C / 8 h',365,52,16,{maxWidth:230,labelName:'烘干建议',filamentField:'drying'});
      text('平台',365,76,14,{maxWidth:32});
      text('待填',405,76,14,{maxWidth:32,labelName:'购买平台'});
      text('购价 待填',470,76,14,{maxWidth:125,labelName:'购入价'});
      break;
  }
  if (isFilamentTemplate) {
    const fields = Object.fromEntries(objects.filter(object => object.filamentField).map(object => [object.filamentField,object.text]));
    const identity = Object.fromEntries(['type','brand','color','weight','packaging','code'].map(field => [field,fields[field] || '']));
    line(601,12,601,84);
    objects.push(createFilamentBarcode(id === 'filament-bambu-reference' ? '6975337031024' : '', {left:609,top:4,filamentId,identity}));
    objects.forEach(object => object.set('filamentId', filamentId));
    syncFilamentBarcodes(objects,{allowAutoMatch:false});
  }
  objects.forEach(object => {
    object.setCoords();
    const bounds = object.getBoundingRect(true,true);
    if (bounds.left < 0 || bounds.top < 0 || bounds.left+bounds.width > width+.01 || bounds.top+bounds.height > 96.01) throw Error(tr('模板“{0}”有对象超出打印区域','An object in the “{0}” template exceeds the print area.',boardName));
  });
  return {format:'mijia-label-studio',version:1,name:boardName,length:template.length,canvas:{version:'5.3.0',background:'#ffffff',objects:objects.map(object=>object.toObject(CUSTOM))}};
}
