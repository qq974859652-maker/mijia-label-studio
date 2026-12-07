'use strict';

let activeBoardId=null,boardBusy=false,boardEpoch=0;
const boardHistory=new Map();
function currentBoardToken(){return `${currentProject?.id||''}/${activeBoardId||''}/${boardEpoch}`;}
function isCurrentBoardToken(token){return token===currentBoardToken()&&!!currentProject;}
async function runBoardOperation(action) {
  if(boardBusy)throw Error(tr('正在切换画板，请稍候','Switching artboards. Please wait.'));
  if(loading)throw Error(tr('画板正在载入，请稍候','Loading the artboard. Please wait.'));
  if(printing)throw Error(tr('打印任务进行中，请等待完成后再切换项目或画板','Wait for the print job to finish before switching projects or artboards.'));
  finishTextEditing();
  boardBusy=true;boardEpoch++;$('editor-shell').inert=true;
  try{return await action();}finally{boardBusy=false;$('editor-shell').inert=false;}
}
function blankLabelDocument(name=tr('空白画板','Blank artboard')){return {format:'mijia-label-studio',version:1,name,length:10,lengthMode:'auto',padding:2,canvas:{version:'5.3.0',background:'#ffffff',objects:[]}};}
function makeArtboard(document){const doc=structuredClone(document);return {id:crypto.randomUUID(),name:doc.name,document:doc,thumbnail:''};}
async function createBlankArtboard(name) {
  const document=blankLabelDocument(name),objects=[];
  // Defaults are inserted once when creating a blank board, never when loading or switching it.
  for(const entry of readLayerPresets().filter(item=>item.autoInsert))objects.push(...await preparePresetObjects(entry,true));
  if(objects.length){document.canvas.objects=objects.map(object=>object.toObject(CUSTOM));document.length=autoLabelLength(objects,2);}
  return makeArtboard(document);
}
function rememberActiveBoardHistory(){if(activeBoardId)boardHistory.set(activeBoardId,{history:history.slice(),historyIndex});}
function resetBoardDialogs() {
  ++previewVersion;clearTimeout(previewTimer);previewReady=false;printDocument=null;previewFilamentIssues=[];
  for(const id of ['print-dialog','filament-material-dialog','filament-barcode-dialog','qr-dialog'])if($(id).open)$(id).close();
  filamentMaterialTarget=null;filamentBarcodeTarget=null;
}
async function displayArtboard(id) {
  const board=currentProject.boards.find(item=>item.id===id);if(!board)throw Error(tr('画板不存在','Artboard not found'));
  const previous={id:activeBoardId,projectActiveId:currentProject.activeBoardId,history:history.slice(),historyIndex,zoom,length:lengthMM,auto:autoLength,padding:lengthPadding,title:$('doc-title').value,objects:canvas.getObjects().slice()};
  try {
  resetBoardDialogs();activeBoardId=id;currentProject.activeBoardId=id;
  const saved=boardHistory.get(id);history=saved?.history.slice()||[];historyIndex=saved?.historyIndex??-1;
  await loadDocument(structuredClone(board.document),{record:false});
  if(!saved){history=[JSON.stringify(documentData())];historyIndex=0;}
  renderArtboards();setZoom(zoom);
  canvas.calcOffset();update();rememberActiveBoardHistory();
  requestAnimationFrame(()=>{canvas.calcOffset();document.querySelector(`[data-board-id="${CSS.escape(id)}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});});
  }catch(error){
    // Keep the already decoded old objects. Recovery must not call the failing loader again.
    loading=true;canvas.discardActiveObject();canvas.clear();canvas.backgroundColor='#ffffff';canvas.add(...previous.objects);
    activeBoardId=previous.id;currentProject.activeBoardId=previous.projectActiveId;history=previous.history;historyIndex=previous.historyIndex;
    lengthMM=previous.length;autoLength=previous.auto;lengthPadding=previous.padding;$('doc-title').value=previous.title;loading=false;
    setZoom(previous.zoom);refreshAutoLength();canvas.requestRenderAll();update();throw error;
  }
}
async function activateArtboard(id) {
  if(id===activeBoardId)return;
  return runBoardOperation(async()=>{await flushProjectSave();rememberActiveBoardHistory();await displayArtboard(id);queueProjectSave(true);await flushProjectSave();});
}
async function addArtboard(document=null) {
  return runBoardOperation(async()=>{
    if(!currentProject)throw Error(tr('请先新建或打开项目','Create or open a project first.'));if(currentProject.boards.length>=50)throw Error(tr('每个项目最多 50 张画板','Each project can have up to 50 artboards.'));
    await flushProjectSave();rememberActiveBoardHistory();
    const board=document?makeArtboard(validateDocument(document)):await createBlankArtboard(tr('画板 {0}','Artboard {0}',currentProject.boards.length+1));
    await validateLabelImages(board.document);board.thumbnail=await horizontalPNG(board.document);
    currentProject.boards.push(board);
    try{await displayArtboard(board.id);fit();}catch(error){currentProject.boards=currentProject.boards.filter(item=>item.id!==board.id);renderArtboards();update();throw error;}
    queueProjectSave(true);await flushProjectSave();return board;
  });
}
async function duplicateArtboard(id) {
  const original=currentProject?.boards.find(item=>item.id===id);if(!original)return;
  if(id===activeBoardId)captureActiveBoard();
  const copy=structuredClone(original.document);copy.name=(original.name+tr(' 副本',' (copy)')).slice(0,60);return addArtboard(copy);
}
async function deleteArtboard(id) {
  if(currentProject.boards.length===1){toast(tr('项目至少保留一张画板。如需移除全部内容，可回主页删除项目。','Keep at least one artboard. To remove everything, delete the project from Projects.'));return;}
  const board=currentProject.boards.find(item=>item.id===id);if(!board||!confirm(tr('删除画板“{0}”？其他画板会保留。','Delete the artboard “{0}”? The other artboards will be kept.',board.name)))return;
  return runBoardOperation(async()=>{
    await flushProjectSave();const previous=currentProject.boards.slice();currentProject.boards=currentProject.boards.filter(item=>item.id!==id);
    try{if(id===activeBoardId)await displayArtboard(currentProject.boards[0].id);else renderArtboards();}
    catch(error){currentProject.boards=previous;renderArtboards();update();throw error;}
    boardHistory.delete(id);
    queueProjectSave(true);await flushProjectSave();
  });
}
async function renameArtboard(id) {
  const board=currentProject.boards.find(item=>item.id===id),value=prompt(tr('画板名称','Artboard name'),board.name);if(value===null)return;
  const name=projectName(value);
  if(id===activeBoardId){$('doc-title').value=name;commit();}else{board.name=name;board.document.name=name;renderArtboards();queueProjectSave(true);}
}
function renderArtboards() {
  if(!currentProject)return;
  const paper=$('paper-area'),list=$('artboards'),fragment=document.createDocumentFragment();
  for(const board of currentProject.boards) {
    const active=board.id===activeBoardId,card=document.createElement('article');card.className='artboard-card'+(active?' active':'');card.dataset.boardId=board.id;
    const header=document.createElement('div');header.className='artboard-heading';
    const name=document.createElement('button');name.className='artboard-name';name.dataset.boardAction='activate';name.textContent=board.name;name.onclick=()=>projectAction(()=>activateArtboard(board.id));header.append(name);
    const badge=document.createElement('span');badge.className='artboard-badge';badge.textContent=active?tr('编辑中','Editing'):tr('画板','Artboard');header.append(badge);
    const menu=document.createElement('div');menu.className='artboard-actions';
    for(const [action,label] of [['rename',tr('重命名','Rename')],['duplicate',tr('复制','Duplicate')],['delete',tr('删除','Delete')]]){const button=document.createElement('button');button.textContent=label;button.dataset.boardAction=action;button.onclick=()=>projectAction(()=>action==='rename'?renameArtboard(board.id):action==='duplicate'?duplicateArtboard(board.id):deleteArtboard(board.id));menu.append(button);}
    const stage=document.createElement('div');stage.className='artboard-stage';
    if(active)stage.append(paper);
    else{stage.classList.add('artboard-inactive');const preview=document.createElement('div');preview.className='artboard-preview-paper';const img=document.createElement('img');img.alt=tr('{0}的预览','Preview of {0}',board.name);if(board.thumbnail)img.src=board.thumbnail;preview.append(img);stage.append(preview);stage.onclick=()=>projectAction(()=>activateArtboard(board.id));}
    const footer=document.createElement('div');footer.className='artboard-footer';footer.textContent=`${board.document.length} × 15 mm${active?tr(' · 打印与 PNG 仅此画板',' · Print and export this artboard only'):tr(' · 点击进入编辑',' · Click to edit')}`;
    card.append(header,menu,stage,footer);fragment.append(card);
  }
  list.replaceChildren(fragment);refreshArtboardChrome();requestAnimationFrame(()=>canvas.calcOffset());
}
function artboardCount(count) { return tr('{0} 张画板',count===1?'{0} artboard':'{0} artboards',count); }
function refreshArtboardChrome() {
  if(!currentProject)return;
  $('artboard-count').textContent=artboardCount(currentProject.boards.length);
  let longest=lengthMM;
  for(const board of currentProject.boards){
    longest=Math.max(longest,board.id===activeBoardId?lengthMM:board.document.length);
    const preview=document.querySelector(`[data-board-id="${CSS.escape(board.id)}"] .artboard-preview-paper`);
    if(preview){preview.style.width=`${Math.round(board.document.length*MM*zoom)}px`;preview.style.height=`${Math.round(HEIGHT*zoom)+24*zoom}px`;}
  }
  $('artboards').style.minWidth=`${Math.max(310,Math.round(longest*MM*zoom)+94)}px`;
  const card=document.querySelector('.artboard-card.active');if(!card)return;
  card.querySelector('.artboard-name').textContent=$('doc-title').value;
  card.querySelector('.artboard-footer').textContent=tr('{0} × 15 mm · 打印与 PNG 仅此画板','{0} × 15 mm · Print and export this artboard only',lengthMM);
}
function updateArtboardThumbnail(board){const card=document.querySelector(`[data-board-id="${CSS.escape(board.id)}"]`);if(card&&!card.classList.contains('active')){const img=card.querySelector('img');if(img)img.src=board.thumbnail;}}
