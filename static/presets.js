'use strict';

const PRESET_STORAGE_KEY = 'label-studio-presets';
let presetOperation = false;

function readLayerPresets() {
  const saved = JSON.parse(localStorage.getItem(PRESET_STORAGE_KEY) || '[]');
  if (!Array.isArray(saved)) throw Error(tr('图层预设库格式异常，请先导出备份','The layer preset library is damaged. Export a backup first.'));
  return saved;
}

function writeLayerPresets(entries) {
  try { localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(entries)); }
  catch { throw Error(tr('预设未保存：浏览器存储空间不足，请先导出预设备份后清理','Preset not saved. Browser storage is full. Export your presets before freeing space.')); }
  renderPresets();
}

function presetName(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 60) throw Error(tr('预设名称需要 1～60 个字符','Enter a preset name between 1 and 60 characters.'));
  return value.trim();
}

function selectedPresetDocument(name) {
  const active = new Set(canvas.getActiveObjects()), live = canvas.getObjects(), document = documentData();
  if (!active.size) throw Error(tr('请先选择要保存的图层','Select the layers to save first.'));
  if (document.canvas.objects.length !== live.length) throw Error(tr('画布含不可导出的对象，无法保存该选区','This selection contains objects that cannot be exported.'));
  // Canvas serialization realizes ActiveSelection transforms and restores them afterwards.
  document.canvas.objects = document.canvas.objects.filter((_, index) => active.has(live[index]));
  if (!document.canvas.objects.length) throw Error(tr('请先选择要保存的图层','Select the layers to save first.'));
  document.name = presetName(name);
  return validateDocument(document);
}

async function validatePresetEntry(entry) {
  if (!entry || typeof entry !== 'object') throw Error(tr('预设条目无效','Invalid preset entry'));
  const name = presetName(entry.name);
  const document = validateDocument(entry.document);
  if (!document.canvas.objects.length) throw Error(tr('预设“{0}”没有图层','The preset “{0}” contains no layers.',name));
  if (entry.autoInsert !== undefined && typeof entry.autoInsert !== 'boolean') throw Error(tr('预设自动插入设置无效','Invalid automatic insertion setting for this preset.'));
  async function images(objects) {
    for (const object of objects) {
      if (object.type === 'image') {
        const image = await imageLoaded(object.src);
        if (image.width * image.height > 16000000) throw Error(tr('预设图片像素过大，请先缩小','A preset image is too large. Resize it first.'));
      }
      if (object.objects) await images(object.objects);
    }
  }
  await images(document.canvas.objects);
  return {name, document, autoInsert: entry.autoInsert === true};
}

async function presetThumbnail(labelDocument) {
  await ensureBundledFonts();
  const temporary = new fabric.StaticCanvas(document.createElement('canvas'), {
    width: Math.round(labelDocument.length * MM), height: HEIGHT, backgroundColor: '#ffffff', enableRetinaScaling: false
  });
  try {
    await new Promise(resolve => temporary.loadFromJSON(labelDocument.canvas, resolve));
    syncFilamentBarcodes(temporary.getObjects());
    temporary.backgroundColor = '#ffffff';
    temporary.setViewportTransform([1, 0, 0, 1, 0, 0]);
    temporary.setDimensions({width: Math.round(labelDocument.length * MM), height: HEIGHT});
    temporary.renderAll();
    return temporary.toDataURL({format: 'png', multiplier: 1, enableRetinaScaling: false});
  } finally { temporary.dispose(); }
}

function refreshPresetActions() {
  if ($('preset-save-selected')) $('preset-save-selected').disabled = presetOperation || !canvas.getActiveObjects().length;
  document.querySelectorAll('#preset-list button, #preset-list input, #preset-import').forEach(element => { element.disabled = presetOperation; });
}

async function saveSelectedPreset() {
  if (presetOperation) return;
  const requested = prompt(tr('为选中的图层命名（最多 60 字）','Name these layers (up to 60 characters)'), tr('我的图层预设','My layer preset'));
  if (requested === null) return;
  presetOperation = true; refreshPresetActions();
  try {
    const name = presetName(requested), entries = readLayerPresets(), old = entries.find(item => item.name === name);
    if (old && !confirm(tr('预设“{0}”已存在，更新它吗？','A preset named “{0}” already exists. Replace it?',name))) return;
    const document = selectedPresetDocument(name);
    await validatePresetEntry({name, document});
    const entry = {id: old?.id || crypto.randomUUID(), name, document, thumbnail: await presetThumbnail(document), autoInsert: old?.autoInsert === true};
    writeLayerPresets(old ? entries.map(item => item.id === old.id ? entry : item) : [entry, ...entries]);
    toast(tr('已保存选中图层，原位置与图层顺序保持不变','Selected layers saved with their positions and stacking order.'));
  } catch (error) { toast(error.message); }
  finally { presetOperation = false; refreshPresetActions(); }
}

function restorePresetObject(object) {
  if(['i-text','text','textbox'].includes(object.type)&&!object.styles)object.styles={};
  if (object.isQR) setQRControls(object);
  if (object.timeModule) object.set('editable', false);
  if (object.lockMovementX || object.lockMovementY) object.set({selectable: false, evented: false});
  if (object.type === 'group') object.getObjects().forEach(restorePresetObject);
  object.setCoords();
}

async function preparePresetObjects(entry, lock) {
  await ensureBundledFonts();
  const valid = await validatePresetEntry(entry);
  const raw = JSON.parse(JSON.stringify(valid.document.canvas.objects));
  const objects = await new Promise(resolve => fabric.util.enlivenObjects(raw, resolve));
  if (objects.length !== raw.length || objects.some(object => !object)) throw Error(tr('预设中存在无法恢复的图层','Some layers in the preset could not be restored.'));
  remapFilamentIds(objects);
  syncFilamentBarcodes(objects);
  for (const object of objects) {
    restorePresetObject(object);
    if (lock) object.set({lockMovementX: true, lockMovementY: true, lockScalingX: true, lockScalingY: true, lockRotation: true, selectable: false, evented: false});
  }
  return objects;
}

async function insertPreset(entry, {record = true, lock = true} = {}) {
  const token=currentBoardToken();
  const objects = await preparePresetObjects(entry, lock);
  if(!isCurrentBoardToken(token))throw Error(tr('画板已切换，本次预设未插入','The artboard changed before the preset could be inserted.'));
  validatePresetObjectCount(objects);
  canvas.add(...objects);
  canvas.requestRenderAll();
  if (record) commit(); else update();
  return objects;
}

async function insertAutoPresets({record = false} = {}) {
  const token=currentBoardToken();
  const selected = readLayerPresets().filter(entry => entry.autoInsert);
  const prepared = [];
  for (const entry of selected) prepared.push(...await preparePresetObjects(entry, true));
  if(!isCurrentBoardToken(token))throw Error(tr('画板已切换，默认预设未插入','The artboard changed before the default preset could be inserted.'));
  // Prepare the whole batch first: a corrupt entry cannot leave half a preset set on the label.
  if (prepared.length) {
    validatePresetObjectCount(prepared);
    canvas.add(...prepared);
    canvas.requestRenderAll();
    if (record) commit(); else update();
  }
  return prepared;
}

function validatePresetObjectCount(additions) {
  function count(objects) { return objects.reduce((total, object) => total + 1 + (object.type === 'group' ? count(object.getObjects()) : 0), 0); }
  if (count(canvas.getObjects()) + count(additions) > 300) throw Error(tr('标签最多容纳 300 个对象，请减少图层后再插入','A label can contain up to 300 objects. Remove some layers before inserting this preset.'));
}

function renderPresets() {
  const list = $('preset-list'); if (!list) return;
  list.replaceChildren();
  try {
    const entries = readLayerPresets(), query = ($('preset-search')?.value || '').trim().toLowerCase();
    const matches = entries.filter(entry => typeof entry.name === 'string' && entry.name.toLowerCase().includes(query));
    if (!matches.length) {
      const empty = document.createElement('p'); empty.className = 'muted';
      empty.textContent = query ? tr('没有匹配的图层预设','No matching layer presets') : tr('选中常用图层后保存为预设，之后可直接插入标签。','Save a selection of layers to reuse it on another label.');
      list.append(empty);
    }
    for (const entry of matches) {
      const card = document.createElement('div'); card.className = 'template-card preset-card';
      const insert = document.createElement('button'); insert.className = 'preset-insert'; insert.title = tr('按原位置插入，不清空画布','Insert at the original position and keep existing layers');
      const preview = document.createElement('div'); preview.className = 'template-preview';
      if (typeof entry.thumbnail === 'string' && /^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(entry.thumbnail)) {
        const image = document.createElement('img'); image.src = entry.thumbnail; image.alt = ''; preview.append(image);
      } else preview.textContent = tr('图层预设','Layer preset');
      const title = document.createElement('strong'); title.textContent = entry.name;
      const detail = document.createElement('small'); detail.textContent = tr('{0} 个图层 · 原位置插入','Layers: {0} · Insert at original position',entry.document?.canvas?.objects?.length || 0);
      insert.append(preview, title, detail);
      insert.onclick = async () => {
        if (presetOperation) return;
        presetOperation = true; insert.disabled = true; refreshPresetActions();
        try { await insertPreset(entry, {lock: $('preset-insert-locked')?.checked !== false}); toast(tr('已插入“{0}”','Inserted “{0}”',entry.name)); }
        catch (error) { toast(error.message); }
        finally { presetOperation = false; insert.disabled = false; refreshPresetActions(); }
      };
      const actions = document.createElement('div'); actions.className = 'preset-actions';
      const automatic = document.createElement('label'); automatic.className = 'check-control';
      const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = entry.autoInsert === true;
      const text = document.createElement('span'); text.textContent = tr('新建时自动插入','Insert on new artboards'); automatic.append(checkbox, text);
      checkbox.onchange = () => { try { writeLayerPresets(readLayerPresets().map(item => item.id === entry.id ? {...item, autoInsert: checkbox.checked} : item)); } catch (error) { checkbox.checked = entry.autoInsert === true; toast(error.message); } };
      const rename = document.createElement('button'); rename.textContent = tr('重命名','Rename'); rename.setAttribute('aria-label', tr('重命名预设 {0}','Rename preset {0}',entry.name));
      rename.onclick = () => {
        const value = prompt(tr('预设名称（最多 60 字）','Preset name (up to 60 characters)'), entry.name); if (value === null) return;
        try {
          const name = presetName(value), saved = readLayerPresets();
          if (saved.some(item => item.id !== entry.id && item.name === name)) throw Error(tr('该名称已存在，请使用其他名称','That name is already in use. Choose another.'));
          writeLayerPresets(saved.map(item => item.id === entry.id ? {...item, name, document: {...item.document, name}} : item));
        } catch (error) { toast(error.message); }
      };
      const remove = document.createElement('button'); remove.textContent = tr('删除','Delete'); remove.className = 'danger-text'; remove.setAttribute('aria-label', tr('删除预设 {0}','Delete preset {0}',entry.name));
      remove.onclick = () => { if (confirm(tr('删除图层预设“{0}”？画布上的内容不受影响。','Delete the layer preset “{0}”? Layers already on the canvas will be kept.',entry.name))) { try { writeLayerPresets(readLayerPresets().filter(item => item.id !== entry.id)); } catch (error) { toast(error.message); } } };
      actions.append(automatic, rename, remove); card.append(insert, actions); list.append(card);
    }
    if ($('preset-export')) $('preset-export').disabled = !entries.length;
  } catch (error) {
    const message = document.createElement('p'); message.className = 'error-message'; message.textContent = error.message; list.append(message);
  }
  refreshPresetActions();
}

function exportLayerPresets() {
  try {
    const data = {format: 'mijia-layer-presets', version: 1, presets: readLayerPresets()};
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'}));
    download(url, tr('标签工坊-图层预设.json','label-studio-layer-presets.json')); setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) { toast(error.message); }
}

async function importLayerPresets(file) {
  if (!file || presetOperation) return;
  presetOperation = true; refreshPresetActions();
  try {
    if (file.size > 16 * 1024 * 1024) throw Error(tr('预设文件过大（最多 16 MB）','Preset file exceeds 16 MB.'));
    const data = JSON.parse(await file.text());
    if (!data || data.format !== 'mijia-layer-presets' || data.version !== 1 || !Array.isArray(data.presets) || data.presets.length > 100) throw Error(tr('这不是有效的图层预设库（最多 100 个预设）','Invalid layer preset library. A library can contain up to 100 presets.'));
    const additions = [];
    for (const raw of data.presets) {
      const valid = await validatePresetEntry(raw);
      // Generate trusted thumbnails; imported images are never used as arbitrary resource URLs.
      additions.push({...valid, id: crypto.randomUUID(), thumbnail: await presetThumbnail(valid.document)});
    }
    if (!additions.length) throw Error(tr('文件中没有预设','No presets found in this file.'));
    const saved = readLayerPresets(), names = new Set(saved.map(entry => entry.name));
    for (const entry of additions) {
      const original = entry.name; let index = 2;
      while (names.has(entry.name)) { const suffix = tr('（导入 {0}）',' (import {0})',index++); entry.name = original.slice(0, 60 - suffix.length) + suffix; }
      names.add(entry.name); entry.document = {...entry.document, name: entry.name};
    }
    // One localStorage write is atomic: validation or quota failure leaves the original library intact.
    writeLayerPresets([...additions, ...saved]);
    toast(tr('已导入 {0} 个预设，同名预设已另存','Imported {0} preset(s). Duplicate names were saved separately.',additions.length));
  } catch (error) { toast(tr('导入失败：','Import failed: ') + error.message); }
  finally { presetOperation = false; refreshPresetActions(); }
}

function initPresets() {
  $('preset-save-selected').onclick = saveSelectedPreset;
  $('preset-search').oninput = renderPresets;
  $('preset-export').onclick = exportLayerPresets;
  $('preset-import').onclick = () => $('preset-file').click();
  $('preset-file').onchange = event => { const file = event.target.files[0]; event.target.value = ''; importLayerPresets(file); };
  for (const event of ['selection:created', 'selection:updated', 'selection:cleared']) canvas.on(event, refreshPresetActions);
  renderPresets();
}
