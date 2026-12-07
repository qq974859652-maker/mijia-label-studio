'use strict';

const PROJECT_DB_NAME='label-studio-projects', PROJECT_STORE='projects', PROJECT_MIGRATION_KEY='label-studio-project-migration-v1';
let projectDatabasePromise=null, projectReady=false, currentProject=null, projectDirty=false, projectSaving=false;
let projectSaveError='', projectSaveTimer=null, projectSavePromise=null, pendingProjectSave=null, projectEditRevision=0, projectSavedEditRevision=0;
let projectRecords=[], projectEventsInitialized=false;
const knownProjectRevisions=new Map();

function openProjectDatabase() {
  if(projectDatabasePromise)return projectDatabasePromise;
  projectDatabasePromise=new Promise((resolve,reject)=>{
    const request=indexedDB.open(PROJECT_DB_NAME,1);
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(PROJECT_STORE))request.result.createObjectStore(PROJECT_STORE,{keyPath:'id'});};
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();resolve(db);};
    request.onerror=()=>reject(Error(tr('无法打开项目存储：','Cannot open project storage: ')+(request.error?.message||tr('浏览器存储不可用','Browser storage is unavailable'))));
    request.onblocked=()=>reject(Error(tr('项目存储被其他旧页面占用，请关闭旧页面后重试','Close other tabs that have an older version of Label Studio open, then try again.')));
  }).catch(error=>{projectDatabasePromise=null;throw error;});
  return projectDatabasePromise;
}
async function readProjectRecord(id) {
  const db=await openProjectDatabase();
  return new Promise((resolve,reject)=>{const request=db.transaction(PROJECT_STORE).objectStore(PROJECT_STORE).get(id);request.onsuccess=()=>resolve(request.result||null);request.onerror=()=>reject(request.error);});
}
async function listProjectRecords() {
  const db=await openProjectDatabase();
  return new Promise((resolve,reject)=>{const request=db.transaction(PROJECT_STORE).objectStore(PROJECT_STORE).getAll();request.onsuccess=()=>resolve(request.result.sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))));request.onerror=()=>reject(request.error);});
}
async function writeProjectRecord(record,{expectedRevision=null}={}) {
  const db=await openProjectDatabase();
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction(PROJECT_STORE,'readwrite'),store=transaction.objectStore(PROJECT_STORE);let failure=null;
    const read=store.get(record.id);
    read.onsuccess=()=>{
      const existing=read.result;
      if((existing?.revision??null)!==expectedRevision){failure=Error(tr('此项目已在其他页面更新。请先导出当前项目备份，再回到主页重新打开。','This project changed in another tab. Export a backup, then reopen it from Projects.'));transaction.abort();return;}
      store.put(record);
    };
    transaction.oncomplete=()=>resolve(record);
    transaction.onabort=transaction.onerror=()=>reject(failure||transaction.error||Error(tr('项目保存失败，原有已保存内容保持不变','Could not save the project. Your last saved version is still available.')));
  });
}
async function deleteProjectRecord(id,{expectedRevision=null}={}) {
  const db=await openProjectDatabase();
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction(PROJECT_STORE,'readwrite'),store=transaction.objectStore(PROJECT_STORE);let failure=null;
    const read=store.get(id);read.onsuccess=()=>{if((read.result?.revision??null)!==expectedRevision){failure=Error(tr('项目已被其他页面更新，请刷新项目列表后再删除','This project changed in another tab. Refresh the list before deleting it.'));transaction.abort();}else store.delete(id);};
    transaction.oncomplete=()=>resolve();transaction.onabort=transaction.onerror=()=>reject(failure||transaction.error||Error(tr('删除失败','Could not delete')));
  });
}
function projectName(value) {if(typeof value!=='string'||!value.trim()||value.trim().length>60)throw Error(tr('名称需要 1～60 个字符','Enter a name between 1 and 60 characters.'));return value.trim();}
function plainProject(project) {
  return {format:'mijia-label-project',version:1,id:project.id,name:project.name,createdAt:project.createdAt,updatedAt:project.updatedAt,revision:project.revision||0,activeBoardId:project.activeBoardId,boards:project.boards.map(board=>({id:board.id,name:board.name,document:board.document,thumbnail:board.thumbnail||''}))};
}
function validateProject(project) {
  if(!project||project.format!=='mijia-label-project'||project.version!==1||!Array.isArray(project.boards)||project.boards.length<1||project.boards.length>50)throw Error(tr('项目文件无效，项目需要 1～50 张画板','Invalid project file. A project must contain 1–50 artboards.'));
  projectName(project.name);const ids=new Set();
  for(const board of project.boards){if(!board||typeof board.id!=='string'||!board.id||ids.has(board.id))throw Error(tr('画板标识无效或重复','Invalid or duplicate artboard ID'));ids.add(board.id);projectName(board.name);validateDocument(board.document);}
  if(!ids.has(project.activeBoardId))throw Error(tr('项目当前画板无效','The active artboard is invalid.'));
  return project;
}
async function validateProjectImages(project) {for(const board of project.boards)await validateLabelImages(board.document);}
function projectSaveMessage() {
  $('save-state').textContent=projectSaveError?tr('保存失败','Save failed'):projectSaving?tr('正在保存…','Saving…'):projectDirty?tr('等待保存…','Waiting to save…'):tr('项目已保存','Project saved');
  $('project-save-error').textContent=projectSaveError?tr('未保存：{0}。请重试或导出项目备份。','Unsaved changes: {0}. Retry or export a backup.',projectSaveError):'';
  $('project-save-retry').hidden=!projectSaveError;
}
function captureActiveBoard() {
  if(!currentProject||loading||!activeBoardId)return false;
  const board=currentProject.boards.find(item=>item.id===activeBoardId);if(!board)return false;
  const document=JSON.parse(JSON.stringify(documentData())),changed=JSON.stringify(document)!==JSON.stringify(board.document);
  board.document=document;board.name=document.name;
  rememberActiveBoardHistory();refreshArtboardChrome();return changed;
}
function queueProjectSave(force=false) {
  if(!editorInitialized||!currentProject||loading)return;
  const changed=captureActiveBoard();if(!changed&&!force)return;
  currentProject.updatedAt=new Date().toISOString();projectEditRevision++;
  pendingProjectSave={project:structuredClone(plainProject(currentProject)),boardId:activeBoardId,editRevision:projectEditRevision};
  projectDirty=true;projectSaveError='';projectSaveMessage();clearTimeout(projectSaveTimer);
  projectSaveTimer=setTimeout(()=>{drainProjectSaves().catch(()=>{});},450);
}
async function drainProjectSaves() {
  if(projectSavePromise)return projectSavePromise;
  projectSavePromise=(async()=>{
    while(pendingProjectSave){
      const job=pendingProjectSave;pendingProjectSave=null;projectSaving=true;projectSaveMessage();
      try{
        const record=job.project,board=record.boards.find(item=>item.id===job.boardId);
        if(board)board.thumbnail=await horizontalPNG(board.document);
        const expected=knownProjectRevisions.get(record.id)??null;record.revision=(expected??0)+1;
        await writeProjectRecord(record,{expectedRevision:expected});knownProjectRevisions.set(record.id,record.revision);
        if(currentProject?.id===record.id){
          currentProject.revision=record.revision;projectSavedEditRevision=job.editRevision;
          if(board){const live=currentProject.boards.find(item=>item.id===board.id);if(live&&JSON.stringify(live.document)===JSON.stringify(board.document)){live.thumbnail=board.thumbnail;updateArtboardThumbnail(live);}}
          projectDirty=projectEditRevision>projectSavedEditRevision;projectSaveError='';
        }
      }catch(error){if(!pendingProjectSave)pendingProjectSave=job;projectDirty=true;projectSaveError=error.message||tr('浏览器存储空间不足','Browser storage is full');throw error;}
      finally{projectSaving=false;projectSaveMessage();}
    }
  })();
  try{await projectSavePromise;}finally{projectSavePromise=null;}
}
async function flushProjectSave() {
  queueProjectSave();clearTimeout(projectSaveTimer);projectSaveTimer=null;
  await drainProjectSaves();
  if(projectDirty||projectSaveError)throw Error(projectSaveError||tr('项目尚未保存','Project has unsaved changes'));
}
function newProjectRecord(name,boards) {
  const now=new Date().toISOString();return {format:'mijia-label-project',version:1,id:crypto.randomUUID(),name:projectName(name),createdAt:now,updatedAt:now,revision:1,activeBoardId:boards[0].id,boards};
}
async function persistNewProject(project) {
  validateProject(project);await validateProjectImages(project);
  for(const board of project.boards)board.thumbnail=await horizontalPNG(board.document);
  await writeProjectRecord(plainProject(project));knownProjectRevisions.set(project.id,project.revision);return project;
}
async function createProject(name=tr('未命名项目','Untitled project')) {
  return runBoardOperation(async()=>{
    if(currentProject)await flushProjectSave();
    const board=await createBlankArtboard(tr('画板 1','Artboard 1')),project=newProjectRecord(name,[board]);
    await persistNewProject(project);await enterProject(project);return project;
  });
}
async function openProject(id) {
  return runBoardOperation(async()=>{
    if(currentProject)await flushProjectSave();
    const project=await readProjectRecord(id);if(!project)throw Error(tr('项目不存在，请刷新列表','Project not found. Refresh the list.'));
    validateProject(project);await validateProjectImages(project);
    if(knownProjectRevisions.get(id)!==(project.revision||0))for(const board of project.boards)boardHistory.delete(board.id);
    knownProjectRevisions.set(id,project.revision||0);
    await enterProject(project);return project;
  });
}
async function enterProject(project) {
  const previous={project:currentProject,dirty:projectDirty,error:projectSaveError,edit:projectEditRevision,saved:projectSavedEditRevision,pending:pendingProjectSave};
  currentProject=structuredClone(project);projectDirty=false;projectSaveError='';projectEditRevision=projectSavedEditRevision=0;pendingProjectSave=null;
  $('project-title').value=currentProject.name;$('project-home').hidden=true;$('editor-shell').hidden=false;
  try{await displayArtboard(currentProject.activeBoardId);fit();projectSaveMessage();}
  catch(error){currentProject=previous.project;projectDirty=previous.dirty;projectSaveError=previous.error;projectEditRevision=previous.edit;projectSavedEditRevision=previous.saved;pendingProjectSave=previous.pending;
    $('project-home').hidden=!!currentProject;$('editor-shell').hidden=!currentProject;$('project-title').value=currentProject?.name||'';
    if(currentProject)renderArtboards();projectSaveMessage();update();throw error;
  }
}
async function returnProjectHome() {
  return runBoardOperation(async()=>{
    if(currentProject)await flushProjectSave();
    resetBoardDialogs();currentProject=null;activeBoardId=null;history=[];historyIndex=-1;
    $('editor-shell').hidden=true;$('project-home').hidden=false;await refreshProjectHome();
  });
}
function projectDate(value){const date=new Date(value);return Number.isFinite(+date)?date.toLocaleString(uiLanguage(),{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):tr('时间未知','Unknown time');}
async function refreshProjectHome() {
  projectRecords=await listProjectRecords();renderProjectHome();
}
function renderProjectHome() {
  const query=$('project-search').value.trim().toLowerCase(),list=$('project-list');list.replaceChildren();
  $('project-empty').hidden=projectRecords.length>0;$('continue-project').hidden=!projectRecords.length;
  $('project-count').textContent=tr('{0} 个项目',projectRecords.length===1?'{0} project':'{0} projects',projectRecords.length);
  for(const project of projectRecords.filter(item=>String(item.name).toLowerCase().includes(query))) {
    const card=document.createElement('article');card.className='project-card';card.dataset.projectId=project.id;
    const open=document.createElement('button');open.className='project-card-open';open.dataset.projectAction='open';
    const preview=document.createElement('div');preview.className='project-card-preview';
    for(const board of (project.boards||[]).slice(0,3)){const strip=document.createElement('div');strip.className='project-preview-strip';if(/^data:image\/png;base64,/.test(board.thumbnail||'')){const img=document.createElement('img');img.src=board.thumbnail;img.alt='';strip.append(img);}else strip.textContent=board.name||tr('空白画板','Blank artboard');preview.append(strip);}
    const title=document.createElement('strong');title.textContent=project.name;
    const detail=document.createElement('small');detail.textContent=tr('{0} · {1} 编辑','{0} · Edited {1}',artboardCount(project.boards?.length||0),projectDate(project.updatedAt));
    open.append(preview,title,detail);open.onclick=()=>projectAction(()=>openProject(project.id));card.append(open);
    const actions=document.createElement('div');actions.className='project-card-actions';
    for(const [action,label] of [['rename',tr('重命名','Rename')],['copy',tr('复制','Duplicate')],['export',tr('导出','Export')],['delete',tr('删除','Delete')]]){const button=document.createElement('button');button.textContent=label;button.dataset.projectAction=action;button.onclick=()=>projectAction(()=>projectCardAction(action,project.id));actions.append(button);}
    card.append(actions);list.append(card);
  }
}
async function projectCardAction(action,id) {
  const original=await readProjectRecord(id);if(!original)throw Error(tr('项目不存在','Project not found'));
  if(action==='export'){downloadProject(original);return;}
  if(action==='delete'){if(!confirm(tr('删除项目“{0}”及其 {1} 张画板？此操作不能撤销，请先导出重要内容。','Delete “{0}” and all its artboards ({1})? This cannot be undone. Export a backup first.',original.name,original.boards.length)))return;await deleteProjectRecord(id,{expectedRevision:original.revision??0});}
  else if(action==='rename') {const name=prompt(tr('项目名称','Project name'),original.name);if(name===null)return;const next={...original,name:projectName(name),updatedAt:new Date().toISOString(),revision:(original.revision||0)+1};await writeProjectRecord(next,{expectedRevision:original.revision??0});}
  else if(action==='copy'){const name=prompt(tr('复制项目的名称','Name for the project copy'),(original.name+tr(' 副本',' (copy)')).slice(0,60));if(name===null)return;const copy=cloneImportedProject(original,projectName(name));await persistNewProject(copy);}
  await refreshProjectHome();
}
function cloneImportedProject(project,name=project.name) {
  const boards=project.boards.map(board=>({id:crypto.randomUUID(),name:board.name,document:structuredClone(board.document),thumbnail:''}));
  const copy=newProjectRecord(name,boards),index=project.boards.findIndex(board=>board.id===project.activeBoardId);copy.activeBoardId=boards[Math.max(0,index)].id;return copy;
}
function downloadProject(project=currentProject) {
  if(!project)return;
  if(project===currentProject)captureActiveBoard();
  const content=plainProject(project),url=URL.createObjectURL(new Blob([JSON.stringify(content,null,2)],{type:'application/json'}));
  download(url,project.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_')+'.label-project.json');setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function importProjectFile(file) {
  if(!file)return;if(file.size>100*1024*1024)throw Error(tr('项目文件最多 100 MB，请减少大图后重新导出','The project exceeds 100 MB. Reduce large images and export it again.'));
  const token=currentBoardToken();
  const data=JSON.parse(await file.text());
  if(data.format==='mijia-label-studio') {
    validateDocument(data);await validateLabelImages(data);
    if(token!==currentBoardToken())throw Error(tr('工作区已切换，本次文件未导入','The workspace changed. The file was not imported.'));
    if(currentProject)return addArtboard(data);
    return runBoardOperation(async()=>{const project=newProjectRecord(data.name,[makeArtboard(data)]);await persistNewProject(project);await enterProject(project);});
  }
  validateProject(data);await validateProjectImages(data);
  if(token!==currentBoardToken())throw Error(tr('工作区已切换，本次项目未导入','The workspace changed. The project was not imported.'));
  return runBoardOperation(async()=>{if(currentProject)await flushProjectSave();const project=cloneImportedProject(data);await persistNewProject(project);await enterProject(project);});
}
async function migrateLegacyDraft() {
  let legacy;try{legacy=localStorage.getItem('label-studio-draft');if(!legacy||localStorage.getItem(PROJECT_MIGRATION_KEY))return;}catch{return;}
  const existing=await readProjectRecord('legacy-draft-v1');
  if(existing){try{localStorage.setItem(PROJECT_MIGRATION_KEY,'done');}catch{}return;}
  try {
    const document=validateDocument(JSON.parse(legacy));await validateLabelImages(document);
    const project=newProjectRecord((document.name+tr('（迁移）',' (migrated)')).slice(0,60),[makeArtboard(document)]);project.id='legacy-draft-v1';
    await persistNewProject(project);try{localStorage.setItem(PROJECT_MIGRATION_KEY,'done');}catch{}
    $('project-notice').textContent=tr('原来的单张草稿已保留为一个项目，可在下方继续编辑。','Your previous draft is now a project. Open it below to continue editing.');
  }catch(error){$('project-error').textContent=tr('旧草稿未迁移，原内容仍保留：','The previous draft could not be migrated. Its contents are still saved: ')+error.message;}
}
async function projectAction(action) {try{$('project-error').textContent='';await action();}catch(error){$('project-error').textContent=error.message;toast(error.message);}}
async function initProjects() {
  await openProjectDatabase();await migrateLegacyDraft();await refreshProjectHome();
  if(!projectEventsInitialized){
    projectEventsInitialized=true;
    window.addEventListener('ui-language-change',()=>{
      renderProjectHome();
      if(currentProject&&!boardBusy&&!loading)renderArtboards();
      projectSaveMessage();renderTemplates();renderPresets();
    });
    $('new-project').onclick=()=>{$('new-project-name').value=tr('未命名项目','Untitled project');$('project-create-error').textContent='';$('project-create-dialog').showModal();$('new-project-name').select();};
    $('create-project-confirm').onclick=async()=>{const button=$('create-project-confirm');button.disabled=true;try{await createProject($('new-project-name').value);$('project-create-dialog').close();}catch(error){$('project-create-error').textContent=error.message;}finally{button.disabled=false;}};
    $('continue-project').onclick=()=>projectAction(()=>openProject(projectRecords[0].id));
    $('project-refresh').onclick=()=>projectAction(refreshProjectHome);$('project-search').oninput=renderProjectHome;
    $('project-home-open').onclick=()=>projectAction(returnProjectHome);
    $('add-board-inline').onclick=()=>$('new-doc').click();
    $('project-title').onchange=()=>{try{currentProject.name=projectName($('project-title').value);queueProjectSave(true);}catch(error){$('project-title').value=currentProject.name;toast(error.message);}};
    $('project-import').onclick=()=>$('project-file').click();$('project-file').onchange=event=>{const file=event.target.files[0];event.target.value='';projectAction(()=>importProjectFile(file));};
    $('export-project').onclick=()=>downloadProject();$('project-save-retry').onclick=()=>projectAction(flushProjectSave);
    canvas.on('text:changed',()=>queueProjectSave());
  }
  projectReady=true;$('project-home').hidden=false;$('editor-shell').hidden=true;
}
