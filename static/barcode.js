'use strict';

// EAN-13 preserves the manufacturer's product identifier; it does not encode label text.
// GS1 quiet zones: 11 modules left, 7 right. Three printer dots per module.
const EAN_L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const EAN_G = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
const EAN_PARITY = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];

function validateEAN13(value) {
  if (typeof value !== 'string' || !/^\d{13}$/.test(value)) throw Error('请输入原包装完整的 13 位 EAN 条码，保留开头的 0。');
  const sum = [...value.slice(0,12)].reduce((total,digit,index)=>total+Number(digit)*(index%2?3:1),0);
  if ((sum+Number(value[12]))%10) throw Error('EAN-13 校验位不正确，请核对原包装；不会自动修改商品号码。');
  return value;
}

function ean13Modules(value) {
  validateEAN13(value);
  const parity=EAN_PARITY[Number(value[0])];
  let bars='101';
  for(let i=1;i<=6;i++) bars+=(parity[i-1]==='L'?EAN_L:EAN_G)[Number(value[i])];
  bars+='01010';
  for(let i=7;i<=12;i++) bars+=EAN_L[Number(value[i])].replace(/[01]/g,bit=>bit==='0'?'1':'0');
  return bars+'101';
}

function barcodeCanvas() {
  const element=document.createElement('canvas');element.width=339;element.height=88;
  const context=element.getContext('2d');context.fillStyle='#ffffff';context.fillRect(0,0,339,88);
  return element;
}

function renderEAN13Canvas(value) {
  const bits=ean13Modules(value),element=barcodeCanvas(),context=element.getContext('2d');
  context.fillStyle='#000000';
  // ponytail: the 12 mm printhead limits bar height; physical Handy scan still needs a test print.
  for(let i=0;i<bits.length;i++) if(bits[i]==='1') {
    const guard=i<3||(i>=45&&i<50)||i>=92;
    context.fillRect(33+i*3,0,3,guard?70:62);
  }
  context.font='16px LabelMono, LabelSans';context.textAlign='center';context.textBaseline='alphabetic';
  context.fillText(value[0],17,83);
  for(let i=0;i<6;i++) {
    context.fillText(value[i+1],42+21*i+10.5,83);
    context.fillText(value[i+7],183+21*i+10.5,83);
  }
  return element;
}

function renderBarcodePlaceholder() {
  const element=barcodeCanvas(),context=element.getContext('2d');
  context.strokeStyle='#777777';context.setLineDash([5,4]);context.strokeRect(.5,.5,338,87);
  context.fillStyle='#555555';context.textAlign='center';context.font='18px LabelSans';
  context.fillText('原包装 EAN-13 条码',169,36);
  context.font='15px LabelSans';context.fillText('点击填写商品条码',169,62);
  return element;
}

// Version 4-L holds 78 UTF-8 bytes in Byte mode. Its 33 modules plus two
// four-module quiet zones fit at two printer dots per module within 88 dots.
const FILAMENT_INFO_MAX_BYTES = 78;
function renderFilamentInfoCanvas(payload) {
  if(typeof payload!=='string'||!payload.trim())throw Error('资料二维码没有可编码的耗材信息');
  const bytes=new TextEncoder().encode(payload);
  if(bytes.length>FILAMENT_INFO_MAX_BYTES)throw Error(`资料二维码内容过长（${bytes.length}/${FILAMENT_INFO_MAX_BYTES} 字节），请缩短耗材字段文字后重试；信息不会被截断。`);
  const qr=qrcode(0,'L'),previousEncoder=qrcode.stringToBytes;
  // addData captures the bytes synchronously; keep other QR callers' encoder unchanged.
  try{qrcode.stringToBytes=()=>Array.from(bytes);qr.addData(payload,'Byte');}
  finally{qrcode.stringToBytes=previousEncoder;}
  qr.make();
  const count=qr.getModuleCount(),cell=Math.floor(88/(count+8));
  if(cell<2)throw Error('资料二维码内容过长，无法保留完整留白和清晰码点，请缩短耗材字段文字。');
  const element=barcodeCanvas(),context=element.getContext('2d'),size=(count+8)*cell,origin=Math.floor((88-size)/2)+4*cell;
  context.fillStyle='#000000';
  for(let row=0;row<count;row++)for(let col=0;col<count;col++)if(qr.isDark(row,col))context.fillRect(origin+col*cell,origin+row*cell,cell,cell);
  context.textAlign='left';context.textBaseline='middle';
  context.font='bold 18px LabelSans';context.fillText('资料二维码',104,32);
  context.font='16px LabelSans';context.fillText('手机扫码查看',104,59);
  return element;
}

function createFilamentBarcode(ean, options={}) {
  assertFontsReady();
  const {identity={},...position}=options;
  const object=new fabric.Image(ean?renderEAN13Canvas(ean):renderBarcodePlaceholder(),{
    left:0,top:4,labelName:'耗材商品条码',...position,filamentBarcode:{ean,identity:JSON.parse(JSON.stringify(identity))},
    lockScalingX:true,lockScalingY:true,lockScalingFlip:true,lockRotation:true
  });
  object.setControlsVisibility({mt:false,mb:false,ml:false,mr:false,tl:false,tr:false,bl:false,br:false,mtr:false});
  return object;
}
