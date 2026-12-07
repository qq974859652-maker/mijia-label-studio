'use strict';

const PRESET_STORAGE_KEY = 'label-studio-presets';
let presetOperation = false;

function readLayerPresets() {
  const saved = JSON.parse(localStorage.getItem(PRESET_STORAGE_KEY) || '[]');
  if (!Array.isArray(saved)) throw Error('图层预设库格式异常，请先导出备份');
  return saved;
}

function writeLayerPresets(entries) {
  try { localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(entries)); }
  catch { throw Error('预设未保存：浏览器存储空间不足，请先导出预设备份后清理'); }
  renderPresets();
}

function presetName(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 60) throw Error('预设名称需要 1～60 个字符');
  return value.trim();
}

function selectedPresetDocument(name) {
  const active = new Set(canvas.getActiveObjects()), live = canvas.getObjects(), document = documentData();
  if (!active.size) throw Error('请先选择要保存的图层');
  if (document.canvas.objects.length !== live.length) throw Error('画布含不可导出的对象，无法保存该选区');
  // Canvas serialization realizes ActiveSelection transforms and restores them afterwards.
  document.canvas.objects = document.canvas.objects.filter((_, index) => active.has(live[index]));
  if (!document.canvas.objects.length) throw Error('请先选择要保存的图层');
  document.name = presetName(name);
  return validateDocument(document);
}

async function validatePresetEntry(entry) {
  if (!entry || typeof entry !== 'object') throw Error('预设条目无效');
  const name = presetName(entry.name);
  const document = validateDocument(entry.document);
  if (!document.canvas.objects.length) throw Error(`预设“${name}”没有图层`);
  if (entry.autoInsert !== undefined && typeof entry.autoInsert !== 'boolean') throw Error('预设自动插入设置无效');
  async function images(objects) {
    for (const object of objects) {
      if (object.type === 'image') {
        const image = await imageLoaded(object.src);
        if (image.width * image.height > 16000000) throw Error('预设图片像素过大，请先缩小');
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
  const requested = prompt('为选中的图层命名（最多 60 字）', '我的图层预设');
  if (requested === null) return;
  presetOperation = true; refreshPresetActions();
  try {
    const name = presetName(requested), entries = readLayerPresets(), old = entries.find(item => item.name === name);
    if (old && !confirm(`预设“${name}”已存在，更新它吗？`)) return;
    const document = selectedPresetDocument(name);
    await validatePresetEntry({name, document});
    const entry = {id: old?.id || crypto.randomUUID(), name, document, thumbnail: await presetThumbnail(document), autoInsert: old?.autoInsert === true};
    writeLayerPresets(old ? entries.map(item => item.id === old.id ? entry : item) : [entry, ...entries]);
    toast('已保存选中图层，原位置与图层顺序保持不变');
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
  if (objects.length !== raw.length || objects.some(object => !object)) throw Error('预设中存在无法恢复的图层');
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
  if(!isCurrentBoardToken(token))throw Error('画板已切换，本次预设未插入');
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
  if(!isCurrentBoardToken(token))throw Error('画板已切换，默认预设未插入');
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
  if (count(canvas.getObjects()) + count(additions) > 300) throw Error('标签最多容纳 300 个对象，请减少图层后再插入');
}

function renderPresets() {
  const list = $('preset-list'); if (!list) return;
  list.replaceChildren();
  try {
    const entries = readLayerPresets(), query = ($('preset-search')?.value || '').trim().toLowerCase();
    const matches = entries.filter(entry => typeof entry.name === 'string' && entry.name.toLowerCase().includes(query));
    if (!matches.length) {
      const empty = document.createElement('p'); empty.className = 'muted';
      empty.textContent = query ? '没有匹配的图层预设' : '选中常用图层后保存为预设，之后可直接插入标签。';
      list.append(empty);
    }
    for (const entry of matches) {
      const card = document.createElement('div'); card.className = 'template-card preset-card';
      const insert = document.createElement('button'); insert.className = 'preset-insert'; insert.title = '按原位置插入，不清空画布';
      const preview = document.createElement('div'); preview.className = 'template-preview';
      if (typeof entry.thumbnail === 'string' && /^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(entry.thumbnail)) {
        const image = document.createElement('img'); image.src = entry.thumbnail; image.alt = ''; preview.append(image);
      } else preview.textContent = '图层预设';
      const title = document.createElement('strong'); title.textContent = entry.name;
      const detail = document.createElement('small'); detail.textContent = `${entry.document?.canvas?.objects?.length || 0} 个图层 · 原位置插入`;
      insert.append(preview, title, detail);
      insert.onclick = async () => {
        if (presetOperation) return;
        presetOperation = true; insert.disabled = true; refreshPresetActions();
        try { await insertPreset(entry, {lock: $('preset-insert-locked')?.checked !== false}); toast(`已插入“${entry.name}”`); }
        catch (error) { toast(error.message); }
        finally { presetOperation = false; insert.disabled = false; refreshPresetActions(); }
      };
      const actions = document.createElement('div'); actions.className = 'preset-actions';
      const automatic = document.createElement('label'); automatic.className = 'check-control';
      const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = entry.autoInsert === true;
      const text = document.createElement('span'); text.textContent = '新建时自动插入'; automatic.append(checkbox, text);
      checkbox.onchange = () => { try { writeLayerPresets(readLayerPresets().map(item => item.id === entry.id ? {...item, autoInsert: checkbox.checked} : item)); } catch (error) { checkbox.checked = entry.autoInsert === true; toast(error.message); } };
      const rename = document.createElement('button'); rename.textContent = '重命名'; rename.setAttribute('aria-label', `重命名预设 ${entry.name}`);
      rename.onclick = () => {
        const value = prompt('预设名称（最多 60 字）', entry.name); if (value === null) return;
        try {
          const name = presetName(value), saved = readLayerPresets();
          if (saved.some(item => item.id !== entry.id && item.name === name)) throw Error('该名称已存在，请使用其他名称');
          writeLayerPresets(saved.map(item => item.id === entry.id ? {...item, name, document: {...item.document, name}} : item));
        } catch (error) { toast(error.message); }
      };
      const remove = document.createElement('button'); remove.textContent = '删除'; remove.className = 'danger-text'; remove.setAttribute('aria-label', `删除预设 ${entry.name}`);
      remove.onclick = () => { if (confirm(`删除图层预设“${entry.name}”？画布上的内容不受影响。`)) { try { writeLayerPresets(readLayerPresets().filter(item => item.id !== entry.id)); } catch (error) { toast(error.message); } } };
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
    download(url, '标签工坊-图层预设.json'); setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) { toast(error.message); }
}

async function importLayerPresets(file) {
  if (!file || presetOperation) return;
  presetOperation = true; refreshPresetActions();
  try {
    if (file.size > 16 * 1024 * 1024) throw Error('预设文件过大（最多 16 MB）');
    const data = JSON.parse(await file.text());
    if (!data || data.format !== 'mijia-layer-presets' || data.version !== 1 || !Array.isArray(data.presets) || data.presets.length > 100) throw Error('这不是有效的图层预设库（最多 100 个预设）');
    const additions = [];
    for (const raw of data.presets) {
      const valid = await validatePresetEntry(raw);
      // Generate trusted thumbnails; imported images are never used as arbitrary resource URLs.
      additions.push({...valid, id: crypto.randomUUID(), thumbnail: await presetThumbnail(valid.document)});
    }
    if (!additions.length) throw Error('文件中没有预设');
    const saved = readLayerPresets(), names = new Set(saved.map(entry => entry.name));
    for (const entry of additions) {
      const original = entry.name; let index = 2;
      while (names.has(entry.name)) { const suffix = `（导入 ${index++}）`; entry.name = original.slice(0, 60 - suffix.length) + suffix; }
      names.add(entry.name); entry.document = {...entry.document, name: entry.name};
    }
    // One localStorage write is atomic: validation or quota failure leaves the original library intact.
    writeLayerPresets([...additions, ...saved]);
    toast(`已导入 ${additions.length} 个预设，同名预设已另存`);
  } catch (error) { toast('导入失败：' + error.message); }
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
