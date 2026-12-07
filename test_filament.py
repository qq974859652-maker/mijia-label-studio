r"""No-hardware filament UI checks; run with the local development server.

python -B test_filament.py --url http://127.0.0.1:8877/
Independent decoder: pip install --target %TEMP%\label-barcode-verification zxing-cpp
The decoder is test-only and is not an application dependency.
"""
import argparse
import base64
import io
import json
import sys
import tempfile
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
from browser_test_helpers import enter_workspace, wait_workspace_saved

ROOT = Path(__file__).resolve().parent
EAN = '6975337031024'
INFO_FIELDS = ('type','color','brand','weight','price','platform')
TECHNICAL_PENDING = {'diameter':'直径 待填写','nozzle':'喷嘴 待填写','drying':'烘干 待填写'}
STATE = '''()=>filamentLeaves(canvas.getObjects()).filter(o=>o.filamentId).map(o=>({id:o.filamentId,field:o.filamentField,text:o.text,left:o.left,top:o.top,barcode:o.filamentBarcode,
technicalType:o.filamentTechnicalType,colorLayout:o.filamentColorLayout,style:{fontFamily:o.fontFamily,fontSize:o.fontSize,fontWeight:o.fontWeight,fill:o.fill,scaleX:o.scaleX,scaleY:o.scaleY,angle:o.angle}}))'''
RENDER = '''async ()=>{const doc=documentData(),frame=await renderLabel(doc),raw=await rotatePNG(frame.image,true);
const mono=await api('/preview',{image:raw,copies:1,threshold:160,dither:false,offset_x:0,offset_y:0});
return {preview:await rotatePNG(mono.image,false),issues:frame.filamentIssues,overflow:frame.overflow};}'''


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--url', default='http://127.0.0.1:8877/')
    parser.add_argument('--decoder-dir', default=str(Path(tempfile.gettempdir()) / 'label-barcode-verification'))
    args = parser.parse_args()
    sys.path.insert(0, args.decoder_dir)
    import zxingcpp

    def decode(data):
        image = Image.open(io.BytesIO(base64.b64decode(data.split(',', 1)[1])))
        return [result.text for result in zxingcpp.read_barcodes(image) if result.valid]

    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        context = browser.new_context(viewport={'width': 1600, 'height': 1100}, accept_downloads=True)
        page = context.new_page()
        errors, forbidden = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('dialog', lambda dialog: dialog.accept())

        def api(route):
            path = route.request.url.split('/api/')[-1]
            if path == 'preview':
                route.continue_()
            elif path == 'status':
                route.fulfill(json={'connected': True, 'name': 'TEST ONLY', 'job': {'state': 'idle'}})
            else:
                forbidden.append(path)
                route.abort()

        page.route('**/api/**', api)
        page.goto(args.url)
        enter_workspace(page)
        page.wait_for_function('typeof editorInitialized!=="undefined"&&editorInitialized', timeout=65000)

        def official():
            page.evaluate("async()=>{await applyPreset('filament-bambu-reference');fit();}")
            assert not page.locator('#filament-material-dialog').evaluate('(el)=>el.open'), 'Loading unexpectedly opened the material selector'

        def select(field, last=False):
            page.evaluate('''({field,last})=>{const items=filamentLeaves(canvas.getObjects()).filter(o=>field==='barcode'?o.filamentBarcode:o.filamentField===field);
              canvas.setActiveObject(last?items.at(-1):items[0]);update();}''', {'field':field,'last':last})

        def technical(items, identity=None):
            return {item['field']:item['text'] for item in items
                    if item.get('field') in TECHNICAL_PENDING and (identity is None or item['id'] == identity)}

        def information(items):
            fields = {item.get('field'):(item.get('text') or '').strip() for item in items}
            fields['color'] = fields['color'].replace('\n',' ')
            return '\n'.join(fields[field] for field in INFO_FIELDS)

        def color_text():
            return next(item['text'] for item in page.evaluate(STATE) if item.get('field') == 'color').replace('\n',' ')

        def assert_color_layout():
            result = page.evaluate('''()=>{const o=filamentLeaves(canvas.getObjects()).find(o=>o.filamentField==='color'),a=o.getBoundingRect(true,true);
              const collisions=canvas.getObjects().filter(x=>x!==o&&(isText(x)||x.type==='line')).filter(x=>{
                const b=x.getBoundingRect(true,true);return Math.min(a.left+a.width,b.left+b.width)-Math.max(a.left,b.left)>1&&Math.min(a.top+a.height,b.top+b.height)-Math.max(a.top,b.top)>1;
              }).map(x=>x.labelName||x.text||'LINE');
              return {width:o.width,height:o.height,font:o.fontSize,budget:o.filamentColorLayout,collisions};}''')
            assert result['font'] >= 12 and not result['collisions'], result
            assert result['width'] <= result['budget']['width'] + 1 and result['height'] <= result['budget']['height'] + 1, result

        def edit_text(value):
            page.locator('#prop-text').fill(value)
            page.locator('#prop-text').dispatch_event('change')

        def activate(board_id):
            page.locator(f'#artboards > [data-board-id="{board_id}"] [data-board-action="activate"]').click()
            page.wait_for_function('id=>!boardBusy&&!loading&&activeBoardId===id', arg=board_id)

        official()
        baseline = page.evaluate('documentData()')
        state = page.evaluate(STATE)
        original_technical = technical(state)
        fields = {item.get('field'): item.get('text') for item in state}
        assert fields['type'] == 'PLA Basic' and fields['brand'] == '拓竹'
        assert '玉石白' in fields['color'] and fields['code'] == '10100' and fields['packaging'] == '带盘'
        assert '1 kg' in fields['weight'] and '1.75' in fields['diameter'] and '190' in fields['nozzle'] and '55' in fields['drying']
        assert [item['barcode']['ean'] for item in state if item.get('barcode')] == [EAN]
        frame = page.evaluate(RENDER)
        assert not frame['issues'] and not frame['overflow'] and decode(frame['preview']) == [EAN]
        (ROOT / 'artifacts').mkdir(exist_ok=True)
        (ROOT / 'artifacts' / 'bambu-reference-label.png').write_bytes(base64.b64decode(frame['preview'].split(',', 1)[1]))
        page.screenshot(path=str(ROOT / 'artifacts' / 'filament-reference-editor.png'))

        # The actual canvas pointer entry, search and cancellation must preserve data.
        point = page.evaluate("()=>{const o=canvas.getObjects().find(o=>o.filamentField==='type'),p=fabric.util.transformPoint(o.getCenterPoint(),canvas.viewportTransform),r=canvas.upperCanvasEl.getBoundingClientRect();return {x:r.left+p.x,y:r.top+p.y};}")
        page.mouse.click(point['x'], point['y'])
        assert page.locator('#filament-material-dialog').evaluate('(el)=>el.open')
        page.locator('#filament-material-search').fill('PA')
        names = page.locator('#filament-material-results button strong').all_text_contents()
        assert set(names) == {'PA','PA-CF','PA6-CF','PA12-CF'}, names
        page.screenshot(path=str(ROOT / 'artifacts' / 'filament-material-picker.png'))
        page.locator('#filament-material-dialog [data-close]').last.click()
        assert page.evaluate('documentData()') == baseline, 'Cancel changed the document'
        select('type')
        page.locator('#filament-material-open').click()
        page.locator('#filament-material-search').fill('PA6-CF')
        page.locator('#filament-material-results button').click()
        changed = page.evaluate(STATE)
        new_type = next(item for item in changed if item.get('field') == 'type')
        old_type = next(item for item in state if item.get('field') == 'type')
        assert new_type['text'] == 'PA6-CF' and (new_type['left'],new_type['top']) == (old_type['left'],old_type['top'])
        assert technical(changed) == TECHNICAL_PENDING
        for old in (item for item in state if item.get('field') in TECHNICAL_PENDING):
            new = next(item for item in changed if item.get('field') == old['field'])
            assert (new['id'],new['left'],new['top'],new['style']) == (old['id'],old['left'],old['top'],old['style']), 'Changing material moved or restyled a technical field'
        changed_code = next(item['barcode'] for item in changed if item.get('barcode'))
        assert changed_code['ean'] == '' and changed_code['previousEan'] == EAN
        fallback = page.evaluate(RENDER)
        assert not fallback['issues'] and decode(fallback['preview']) == [information(changed)], 'Changed product must use a complete information QR, never the old EAN'
        page.evaluate('async()=>await openPrint()')
        assert page.locator('#print-submit').is_enabled() and not page.evaluate('previewFilamentIssues'), 'Information QR should remain printable after EAN identity changes'
        page.locator('[data-close="print-dialog"]').click()
        page.locator('#undo').click()
        page.wait_for_function("!loading&&filamentLeaves(canvas.getObjects()).some(o=>o.filamentField==='type'&&o.text==='PLA Basic')")
        assert not page.locator('#filament-material-dialog').evaluate('(el)=>el.open')
        assert next(item['barcode']['ean'] for item in page.evaluate(STATE) if item.get('barcode')) == EAN
        assert technical(page.evaluate(STATE)) == original_technical
        page.locator('#redo').click()
        page.wait_for_function("!loading&&filamentLeaves(canvas.getObjects()).some(o=>o.filamentField==='type'&&o.text==='PA6-CF')")
        assert technical(page.evaluate(STATE)) == TECHNICAL_PENDING
        assert next(item['barcode']['ean'] for item in page.evaluate(STATE) if item.get('barcode')) == ''
        page.locator('#undo').click()
        page.wait_for_function("!loading&&filamentLeaves(canvas.getObjects()).some(o=>o.filamentField==='type'&&o.text==='PLA Basic')")

        # Saving while typing must not destroy valid source values before editing ends.
        select('type')
        page.evaluate('()=>{canvas.getActiveObject().enterEditing();}')
        page.keyboard.press('Control+A');page.keyboard.insert_text('PA6-CF')
        assert page.evaluate('canvas.getActiveObject().isEditing&&canvas.getActiveObject().text===\'PA6-CF\'')
        page.evaluate('documentData()')
        assert technical(page.evaluate(STATE)) == original_technical
        assert next(item['barcode']['ean'] for item in page.evaluate(STATE) if item.get('barcode')) == EAN
        page.keyboard.press('Control+A');page.keyboard.insert_text('PLA Basic')
        page.evaluate('()=>{canvas.getActiveObject().exitEditing();update();}')
        assert technical(page.evaluate(STATE)) == original_technical
        assert next(item['barcode']['ean'] for item in page.evaluate(STATE) if item.get('barcode')) == EAN
        edit_text(' PLA Basic ')
        assert technical(page.evaluate(STATE)) == original_technical, 'Whitespace-only type changes invalidated source values'
        edit_text('PLA Basic')

        # Direct sidebar editing follows the same rules; placeholders remain real editable layers.
        edit_text('PETG')
        assert technical(page.evaluate(STATE)) == TECHNICAL_PENDING
        assert next(item['barcode']['ean'] for item in page.evaluate(STATE) if item.get('barcode')) == ''
        page.locator('#paper').scroll_into_view_if_needed()
        page.wait_for_function('!document.getElementById("toast").classList.contains("visible")')
        page.screenshot(path=str(ROOT / 'artifacts' / 'filament-technical-placeholders.png'))
        custom_technical = {'diameter':'直径 自填值','nozzle':'喷嘴 自填值','drying':'烘干 自填值'}
        for field, label in [('diameter','耗材直径'),('nozzle','喷嘴温度'),('drying','烘干建议')]:
            page.locator('#layers .layer > button:first-child').filter(has_text=label).click()
            assert page.locator('#prop-text').input_value() == TECHNICAL_PENDING[field], {
                'field':field,'input':page.locator('#prop-text').input_value(),
                'selected':page.evaluate('({field:canvas.getActiveObject()?.filamentField,text:canvas.getActiveObject()?.text})')}
            edit_text(custom_technical[field])
        select('price');edit_text('购价 测试值')
        assert technical(page.evaluate(STATE)) == custom_technical, 'An ordinary commit replaced user-entered technical values'
        changed_board = page.evaluate('activeBoardId')
        wait_workspace_saved(page)
        page.reload();enter_workspace(page)
        assert page.evaluate('activeBoardId') == changed_board
        assert technical(page.evaluate(STATE)) == custom_technical
        official()
        original_board = page.evaluate('activeBoardId')
        assert technical(page.evaluate(STATE)) == original_technical
        activate(changed_board)
        assert technical(page.evaluate(STATE)) == custom_technical
        assert next(item['barcode']['ean'] for item in page.evaluate(STATE) if item.get('barcode')) == ''
        activate(original_board)
        assert technical(page.evaluate(STATE)) == original_technical
        assert next(item['barcode']['ean'] for item in page.evaluate(STATE) if item.get('barcode')) == EAN

        # Old empty fields recover in place; a nonempty value from the same material is preserved.
        old_empty = json.loads(json.dumps(baseline))
        for obj in old_empty['canvas']['objects']:
            field = obj.get('filamentField')
            if field == 'type':
                obj['text'] = 'PETG'
            if field in TECHNICAL_PENDING:
                obj['filamentTechnicalType'] = ' PETG '
                obj['text'] = {'diameter':'','nozzle':'   ','drying':'烘干 旧稿自填值'}[field]
        page.evaluate('async doc=>await loadDocument(doc)', old_empty)
        restored = dict(TECHNICAL_PENDING, drying='烘干 旧稿自填值')
        assert technical(page.evaluate(STATE)) == restored
        select('diameter')
        page.evaluate('()=>{canvas.getActiveObject().enterEditing();}')
        page.keyboard.press('Control+A');page.keyboard.press('Backspace')
        page.evaluate('documentData()')
        assert page.evaluate('canvas.getActiveObject().text') == '', 'Placeholder interrupted an in-progress edit'
        page.keyboard.insert_text('直径 继续编辑')
        page.evaluate('()=>{canvas.getActiveObject().exitEditing();update();}')
        assert technical(page.evaluate(STATE))['diameter'] == '直径 继续编辑'

        # A technical-only preset has no material layer and must retain its original values.
        official()
        page.evaluate('''()=>{selectObjects(canvas.getObjects().filter(o=>['diameter','nozzle','drying'].includes(o.filamentField)));
          const doc=selectedPresetDocument('技术字段');writeLayerPresets([{id:'technical-only',name:doc.name,document:doc,autoInsert:false}]);}''')
        page.locator('#new-doc').click()
        page.wait_for_function('!boardBusy&&!loading&&canvas.getObjects().length===0')
        page.evaluate('async()=>await insertPreset(readLayerPresets()[0],{lock:false})')
        assert technical(page.evaluate(STATE)) == original_technical
        assert not page.evaluate("canvas.getObjects().some(o=>o.filamentField==='type')")
        page.evaluate('commit()')
        assert technical(page.evaluate(STATE)) == original_technical
        official()

        # Checksum and explicit identity confirmation are separate UI requirements.
        select('barcode')
        before = page.evaluate('documentData()')
        page.locator('#filament-barcode-open').click()
        assert page.locator('#filament-packaging').input_value() == '带盘' and page.locator('#filament-code').input_value() == '10100'
        assert page.locator('#filament-code').evaluate('(el)=>el.readOnly')
        page.locator('#filament-ean').fill('6975337031025')
        page.locator('#filament-ean-confirm').check()
        page.locator('#filament-barcode-save').click()
        assert '校验' in page.locator('#filament-barcode-error').inner_text()
        assert page.evaluate('documentData()') == before
        page.locator('#filament-ean').fill(EAN)
        page.locator('#filament-ean-confirm').uncheck()
        page.locator('#filament-barcode-save').click()
        assert '核对' in page.locator('#filament-barcode-error').inner_text()
        page.locator('#filament-ean-confirm').check()
        page.locator('#filament-barcode-save').click()
        assert not page.locator('#filament-barcode-dialog').evaluate('(el)=>el.open')
        with page.expect_download() as download:
            page.locator('#export-json').click()
        exported = json.loads(Path(download.value.path()).read_text('utf-8'))
        assert next(o['filamentBarcode']['ean'] for o in exported['canvas']['objects'] if o.get('filamentBarcode')) == EAN
        wait_workspace_saved(page)
        page.reload()
        enter_workspace(page)
        page.wait_for_function('editorInitialized', timeout=65000)
        assert decode(page.evaluate(RENDER)['preview']) == [EAN]
        assert not page.locator('#filament-material-dialog').evaluate('(el)=>el.open')

        # Fixed paper lengths must not allow sending a barcode cut by the right edge.
        clipped = json.loads(json.dumps(baseline))
        clipped.update(length=80, lengthMode='fixed')
        page.evaluate('async doc=>await loadDocument(doc)', clipped)
        page.evaluate('async()=>await openPrint()')
        assert page.locator('#print-submit').is_disabled() and page.evaluate('previewFilamentIssues.length>0'), 'Clipped barcode was allowed to print'
        assert EAN not in decode(page.evaluate('previewHorizontal'))
        page.locator('[data-close="print-dialog"]').click()
        page.evaluate('()=>{selectObjects(canvas.getObjects());canvas.getActiveObject().toGroup();commit();}')
        grouped_clip = page.evaluate(RENDER)
        assert grouped_clip['issues'] and grouped_clip['overflow'], 'Grouped barcode clipping was missed'
        official()

        # Price/platform are user bookkeeping and must not silently change the product code.
        select('price')
        page.locator('#prop-text').fill('购价 ¥99')
        page.locator('#prop-text').dispatch_event('change')
        assert next(item['barcode']['ean'] for item in page.evaluate(STATE) if item.get('barcode')) == EAN

        # Copy and presets must allocate new identities rather than cross-link labels.
        for method in ['duplicate', 'preset']:
            official()
            original_count = page.evaluate('canvas.getObjects().length')
            if method == 'duplicate':
                page.evaluate('async()=>{selectObjects(canvas.getObjects());await duplicate();}')
                page.wait_for_function('n=>canvas.getObjects().length===n*2', arg=original_count)
            else:
                page.evaluate('''async()=>{selectObjects(canvas.getObjects());const doc=selectedPresetDocument('耗材预设');
                  writeLayerPresets([{id:'filament-test',name:doc.name,document:doc,autoInsert:false}]);
                  canvas.discardActiveObject();await insertPreset(readLayerPresets()[0],{lock:false});}''')
            codes = [item for item in page.evaluate(STATE) if item.get('barcode')]
            assert len(codes) == 2 and codes[0]['id'] != codes[1]['id'], f'{method}: shared label identity'
            original_identity, copied_identity = codes[0]['id'], codes[1]['id']
            select('type', last=True)
            page.locator('#filament-material-open').click()
            page.locator('#filament-material-custom').fill('PETG')
            page.locator('#filament-material-use-custom').click()
            codes = [item['barcode'] for item in page.evaluate(STATE) if item.get('barcode')]
            assert codes[0]['ean'] == EAN and codes[1]['ean'] == '', f'{method}: changing copy affected original'
            assert technical(page.evaluate(STATE), original_identity) == original_technical, f'{method}: changing copy replaced original technical values'
            assert technical(page.evaluate(STATE), copied_identity) == TECHNICAL_PENDING

        # Old labelName-only type fields gain the picker without new IDs/barcodes.
        legacy = json.loads(json.dumps(baseline))
        legacy.update(length=125, lengthMode='fixed')
        legacy['canvas']['objects'] = [o for o in legacy['canvas']['objects'] if not o.get('filamentBarcode')]
        for obj in legacy['canvas']['objects']:
            for key in list(obj):
                if key.startswith('filament'):
                    del obj[key]
        page.evaluate('async doc=>await loadDocument(doc)', legacy)
        other = page.evaluate("documentData().canvas.objects.filter(o=>o.labelName!=='耗材类型')")
        page.locator('#layers .layer > button:first-child').filter(has_text='耗材类型').click()
        assert page.locator('#filament-material-dialog').evaluate('(el)=>el.open')
        page.locator('#filament-material-search').fill('PETG HF')
        page.locator('#filament-material-results button').click()
        assert page.evaluate("canvas.getObjects().find(o=>o.labelName==='耗材类型').text") == 'PETG HF'
        assert page.evaluate("documentData().canvas.objects.filter(o=>o.labelName!=='耗材类型')") == other
        assert page.evaluate("lengthMM===125&&!autoLength&&!canvas.getObjects().some(o=>o.filamentId||o.filamentField||o.filamentBarcode)")
        page.locator('#layers .layer > button:first-child').filter(has_text='耗材品牌').click()
        assert page.locator('#filament-properties').is_hidden(), 'Ordinary legacy text unexpectedly became a filament component'

        # Individual and parent-group locks must prevent material/code changes.
        official()
        page.evaluate("()=>{const o=canvas.getObjects().find(o=>o.filamentField==='type');o.set({lockMovementX:true,lockMovementY:true});canvas.setActiveObject(o);update();}")
        assert page.locator('#filament-material-open').is_disabled()
        page.evaluate('openFilamentMaterial()')
        assert not page.locator('#filament-material-dialog').evaluate('(el)=>el.open')
        select('barcode')
        page.evaluate('()=>{canvas.getActiveObject().set({lockMovementX:true,lockMovementY:true});update();}')
        assert page.locator('#filament-barcode-open').is_disabled()
        page.evaluate('openFilamentBarcode()')
        assert not page.locator('#filament-barcode-dialog').evaluate('(el)=>el.open')
        official()
        page.evaluate("()=>{selectObjects(canvas.getObjects());const group=canvas.getActiveObject().toGroup();group.set({lockMovementX:true,lockMovementY:true});openFilamentMaterial(filamentLeaves([group]).find(o=>o.filamentField==='type'));}")
        assert not page.locator('#filament-material-dialog').evaluate('(el)=>el.open')

        # Empty legacy slots and all six ordinary filament templates become offline information QR.
        ordinary = ['filament-spool','filament-bold','filament-bag','filament-box','filament-mini','filament-swatch']
        for template in ordinary:
            page.evaluate('async id=>await applyPreset(id)', template)
            current = page.evaluate(STATE)
            assert next(item['barcode']['ean'] for item in current if item.get('barcode')) == ''
            frame = page.evaluate(RENDER)
            assert not frame['issues'] and not frame['overflow'], (template, frame['issues'])
            assert decode(frame['preview']) == [information(current)], f'{template}: independent decoder did not recover every visible field'

        # Look up the name from the label's own material/brand; the QR stores the bilingual text.
        assert page.evaluate('''()=>{
            const matches=(palette,brand,material)=>Object.entries(palette).every(([name,english])=>
                !!english && filamentColorEnglish(name,filamentColorPalette(brand,material))===english);
            return Object.entries(FILAMENT_BRAND_PALETTES).every(([brand,p])=>matches(p,brand,'')) &&
                Object.entries(BAMBU_FILAMENT_SERIES_COLORS).every(([material,p])=>matches(p,'拓竹',material));
        }'''), 'A catalog entry cannot be looked up under its own brand or material'
        official()
        select('price');edit_text('¥69')
        select('platform');edit_text('JD')
        for brand, material, name, expected in [
            ('易生','PLA','奶油白','Milky White'),('SUNLU','PLA','奶油白','Cream White'),
            ('拓竹','PLA Matte','天蓝色','Sky Blue'),('Bambu Lab','ABS','天蓝色','Azure'),
            ('Polymaker','PLA Matte','碳墨黑','Charcoal Black'),('自有品牌','PLA','孔雀蓝','Peacock Blue'),
            ('自有品牌','PLA','荧光绿','Fluorescent Green'),('自有品牌','PLA','丝绸金','Silk Gold'),
            ('自有品牌','PLA','红蓝渐变','Red-Blue Gradient')
        ]:
            select('brand');edit_text(brand)
            select('type');edit_text(material)
            select('color');edit_text(name)
            assert color_text() == f'{name} / {expected}', (brand,material,color_text())
            assert_color_layout()
            preview = page.evaluate(RENDER)
            assert not preview['issues'] and decode(preview['preview']) == [information(page.evaluate(STATE))], (brand,name,preview['issues'])
        search = page.locator('#filament-color-search')
        search.focus()
        chosen = '孔雀蓝 / Peacock Blue'
        assert page.locator('#filament-color-names option').evaluate_all('(opts,s)=>opts.some(o=>o.value===s)',chosen)
        search.fill(chosen);search.press('Tab')
        assert color_text() == chosen
        # Only deliberate user edits add translations; existing documents and Undo keep their original text.
        page.evaluate("async()=>await applyPreset('filament-spool')")
        untranslated = page.evaluate('documentData()')
        assert color_text() == '灰色'
        page.evaluate(RENDER)
        assert color_text() == '灰色'
        select('color');edit_text('白色')
        assert color_text() == '白色 / White' and page.locator('#prop-text').input_value() == '白色 / White'
        assert_color_layout()
        translated = page.evaluate('documentData()')
        page.locator('#undo').click();page.wait_for_function('!loading')
        assert color_text() == '灰色', 'Undo silently translated the original Chinese field'
        page.locator('#redo').click();page.wait_for_function('!loading')
        assert color_text() == '白色 / White'
        old_color_doc = json.loads(json.dumps(untranslated))
        for obj in old_color_doc['canvas']['objects']:
            obj.pop('filamentColorLayout',None)
        page.evaluate('async doc=>await loadDocument(doc)', old_color_doc)
        assert color_text() == '灰色', 'Loading an existing document added an unsolicited translation'
        select('color')
        page.evaluate('()=>{canvas.getActiveObject().enterEditing();}')
        page.keyboard.press('Control+A');page.keyboard.insert_text('白色')
        page.evaluate('documentData()')
        assert page.evaluate('canvas.getActiveObject().isEditing&&canvas.getActiveObject().text===\'白色\''), 'Color completion interrupted typing'
        page.evaluate('()=>{canvas.getActiveObject().exitEditing();update();}')
        assert color_text() == '白色 / White'
        assert_color_layout()
        for shorthand, expected in [('白','白 / White'),('深灰','深灰 / Dark Gray')]:
            select('color');edit_text(shorthand)
            assert color_text() == expected and page.locator('#prop-text').input_value() == expected
            assert_color_layout()
        for manual in ('白色 / Ivory','Ocean Mist','星云幻彩'):
            select('color');edit_text(manual)
            assert color_text() == manual and page.locator('#prop-text').input_value() == manual, 'Manual or unknown color was guessed/rewritten'
        oversized_color = '星云幻彩' * 30
        select('color');edit_text(oversized_color)
        assert color_text() == '星云幻彩' and page.locator('#prop-text').input_value() == oversized_color
        assert '未应用' in page.locator('#filament-color-error').inner_text(), 'An oversized color silently changed or discarded the valid label/input'
        page.evaluate('async doc=>await loadDocument(doc)', translated)
        select('color')
        page.evaluate('()=>{canvas.getActiveObject().enterEditing();}')
        page.keyboard.press('Control+A');page.keyboard.insert_text('白色 / Ivory')
        page.evaluate('()=>{canvas.getActiveObject().exitEditing();update();}')
        assert color_text() == '白色 / Ivory'
        wait_workspace_saved(page)
        page.reload();enter_workspace(page)
        assert color_text() == '白色 / Ivory', 'Saving/reopening rewrote custom English'

        # Every existing color slot, including the narrowest one, must accommodate long known translations.
        for template in ordinary + ['filament-bambu-reference']:
            page.evaluate('async id=>await applyPreset(id)', template)
            select('color')
            origin = page.evaluate('({left:canvas.getActiveObject().left,top:canvas.getActiveObject().top})')
            edit_text('玉石白')
            assert color_text() == '玉石白 / Jade White', template
            assert page.evaluate('({left:canvas.getActiveObject().left,top:canvas.getActiveObject().top})') == origin
            assert_color_layout()
            frame = page.evaluate(RENDER)
            assert not frame['issues'] and not frame['overflow'], (template,frame['issues'])
            expected = EAN if template == 'filament-bambu-reference' else information(page.evaluate(STATE))
            assert decode(frame['preview']) == [expected], f'{template}: QR/EAN disagrees with completed color semantics'
            if template == 'filament-mini':
                (ROOT / 'artifacts' / 'filament-color-bilingual-label.png').write_bytes(base64.b64decode(frame['preview'].split(',',1)[1]))
            if template in ('filament-bold','filament-mini'):
                for name in ('孔雀蓝','荧光绿','红蓝渐变'):
                    select('color');edit_text(name)
                    assert color_text().startswith(name+' / '), (template,name,color_text())
                    assert_color_layout()
        # Pure completion preserves a confirmed EAN; an incorrect English meaning or a true color change invalidates it.
        assert next(item['barcode']['ean'] for item in page.evaluate(STATE) if item.get('barcode')) == EAN
        select('color');edit_text('玉石白 / Ivory')
        assert color_text() == '玉石白 / Ivory'
        assert next(item['barcode']['ean'] for item in page.evaluate(STATE) if item.get('barcode')) == ''
        assert decode(page.evaluate(RENDER)['preview']) == [information(page.evaluate(STATE))]
        page.evaluate('async doc=>await loadDocument(doc)', baseline)
        select('color');edit_text('白色')
        assert next(item['barcode']['ean'] for item in page.evaluate(STATE) if item.get('barcode')) == ''
        assert decode(page.evaluate(RENDER)['preview']) == [information(page.evaluate(STATE))]
        page.evaluate("async()=>await applyPreset('filament-spool')")
        qr_baseline = page.evaluate('documentData()')
        for field, value in [('price','包价 ¥88'),('color','天蓝'),('platform','XY')]:
            before_payload = information(page.evaluate(STATE))
            select(field);edit_text(value)
            frame = page.evaluate(RENDER)
            expected = information(page.evaluate(STATE))
            assert expected != before_payload and not frame['issues'] and decode(frame['preview']) == [expected], f'{field}: information QR was not updated'
        original_payload = information(page.evaluate(STATE))
        original_board = page.evaluate('activeBoardId')
        wait_workspace_saved(page)
        page.reload();enter_workspace(page)
        assert page.evaluate('activeBoardId') == original_board
        assert decode(page.evaluate(RENDER)['preview']) == [original_payload], 'Reload changed the information QR'
        with page.expect_download() as download:
            page.locator('#export-json').click()
        saved_qr = json.loads(Path(download.value.path()).read_text('utf-8'))
        page.evaluate('async doc=>await loadDocument(doc)', saved_qr)
        assert decode(page.evaluate(RENDER)['preview']) == [original_payload]
        page.locator(f'#artboards > [data-board-id="{original_board}"] [data-board-action="duplicate"]').click()
        page.wait_for_function('id=>!boardBusy&&!loading&&activeBoardId!==id', arg=original_board)
        select('price');edit_text('包价 ¥99')
        assert decode(page.evaluate(RENDER)['preview']) == [information(page.evaluate(STATE))]
        activate(original_board)
        assert decode(page.evaluate(RENDER)['preview']) == [original_payload], 'Editing copied board changed source information QR'

        # Old files contain the obsolete empty raster but no QR-specific metadata.
        old_slot = json.loads(json.dumps(qr_baseline))
        placeholder = page.evaluate('renderBarcodePlaceholder().toDataURL()')
        for obj in old_slot['canvas']['objects']:
            if obj.get('filamentBarcode'):
                obj['src'] = placeholder
                obj['filamentBarcode'] = {'ean':'','identity':obj['filamentBarcode']['identity']}
        page.evaluate('async doc=>await loadDocument(doc)', old_slot)
        frame = page.evaluate(RENDER)
        assert not frame['issues'] and decode(frame['preview']) == [information(page.evaluate(STATE))], 'Old empty slot did not migrate to real information QR'
        (ROOT / 'artifacts' / 'filament-information-label.png').write_bytes(base64.b64decode(frame['preview'].split(',',1)[1]))

        # Verified-product lookup requires all six live identity fields, not an old snapshot.
        unbound_reference = json.loads(json.dumps(baseline))
        for obj in unbound_reference['canvas']['objects']:
            if obj.get('filamentBarcode'):
                obj['filamentBarcode']['ean'] = ''
                obj['filamentBarcode'].pop('autoMatchKey',None)
        page.evaluate('async doc=>await loadDocument(doc)', unbound_reference)
        assert decode(page.evaluate(RENDER)['preview']) == [EAN], 'Exact complete known identity did not recover its confirmed EAN'
        for missing_field in ('packaging','code'):
            incomplete = json.loads(json.dumps(unbound_reference))
            incomplete['canvas']['objects'] = [obj for obj in incomplete['canvas']['objects'] if obj.get('filamentField') != missing_field]
            page.evaluate('async doc=>await loadDocument(doc)', incomplete)
            frame = page.evaluate(RENDER)
            assert not frame['issues'] and decode(frame['preview']) == [information(page.evaluate(STATE))], f'Missing live {missing_field} incorrectly reused an EAN from old identity metadata'

        # A manually confirmed binding is portable even after clearing the local lookup library.
        page.evaluate('async doc=>await loadDocument(doc)', baseline)
        select('barcode')
        page.locator('#filament-barcode-open').click()
        manual_ean = '4006381333931'
        page.locator('#filament-ean').fill(manual_ean)
        page.locator('#filament-ean-confirm').check()
        page.locator('#filament-barcode-save').click()
        assert not page.locator('#filament-barcode-dialog').evaluate('(el)=>el.open')
        assert decode(page.evaluate(RENDER)['preview']) == [manual_ean]
        library = page.evaluate('localStorage.getItem(FILAMENT_EAN_STORAGE_KEY)')
        assert library and any(item['ean'] == manual_ean for item in json.loads(library))
        with page.expect_download() as download:
            page.locator('#export-json').click()
        manual_doc = json.loads(Path(download.value.path()).read_text('utf-8'))
        page.evaluate('localStorage.removeItem(FILAMENT_EAN_STORAGE_KEY)')
        page.evaluate('async doc=>await loadDocument(doc)', manual_doc)
        assert decode(page.evaluate(RENDER)['preview']) == [manual_ean], 'Imported manual binding depended on the local lookup library'
        page.evaluate('value=>localStorage.setItem(FILAMENT_EAN_STORAGE_KEY,value)', library)
        page.evaluate('async doc=>await loadDocument(doc)', unbound_reference)
        frame = page.evaluate(RENDER)
        assert not frame['issues'] and decode(frame['preview']) == [information(page.evaluate(STATE))], 'Ambiguous confirmed EANs silently selected one product code'

        # The just-created lookup entry must not override Undo's deliberately unbound state.
        new_sku = json.loads(json.dumps(unbound_reference))
        for obj in new_sku['canvas']['objects']:
            if obj.get('filamentField') == 'color':
                obj['text'] = '测试蓝'
            if obj.get('filamentField') == 'code':
                obj['text'] = 'T7'
            if obj.get('filamentBarcode'):
                obj['filamentBarcode'].pop('autoMatchKey',None)
        page.evaluate('async doc=>await loadDocument(doc)', new_sku)
        new_payload = information(page.evaluate(STATE))
        assert decode(page.evaluate(RENDER)['preview']) == [new_payload]
        select('barcode')
        page.locator('#filament-barcode-open').click()
        page.locator('#filament-ean').fill(manual_ean)
        page.locator('#filament-ean-confirm').check()
        page.locator('#filament-barcode-save').click()
        assert decode(page.evaluate(RENDER)['preview']) == [manual_ean]
        page.locator('#undo').click()
        page.wait_for_function('!loading')
        assert next(item['barcode']['ean'] for item in page.evaluate(STATE) if item.get('barcode')) == '', 'New local lookup entry overrode Undo and rebound the EAN'
        assert decode(page.evaluate(RENDER)['preview']) == [new_payload]
        page.locator('#redo').click()
        page.wait_for_function('!loading')
        assert decode(page.evaluate(RENDER)['preview']) == [manual_ean], 'Redo did not restore the manually confirmed EAN'

        # Capacity failures are explicit and block printing, even when the visible text fits.
        too_long = json.loads(json.dumps(qr_baseline))
        for obj in too_long['canvas']['objects']:
            if obj.get('filamentField') == 'price':
                obj.update(text='X' * 300,fontSize=1,left=8,top=80)
        page.evaluate('async doc=>await loadDocument(doc)', too_long)
        frame = page.evaluate(RENDER)
        assert not frame['overflow'] and frame['issues'], 'Oversized QR payload was silently truncated or accepted'
        assert not decode(frame['preview']), 'Over-capacity payload left a stale scannable code'
        page.evaluate('async()=>await openPrint()')
        assert page.locator('#print-submit').is_disabled() and page.locator('#preview-filament-warning').inner_text().strip()
        page.locator('[data-close="print-dialog"]').click()
        long_identity = json.loads(json.dumps(new_sku))
        for obj in long_identity['canvas']['objects']:
            if obj.get('filamentField') == 'brand':
                obj.update(text='B' * 201,fontSize=1)
        page.evaluate('async doc=>await loadDocument(doc)', long_identity)
        assert page.evaluate('()=>{validateDocument(documentData());return true;}'), 'Long visible identity produced an invalid saved document'
        select('barcode')
        page.locator('#filament-barcode-open').click()
        page.locator('#filament-ean').fill(manual_ean)
        page.locator('#filament-ean-confirm').check()
        page.locator('#filament-barcode-save').click()
        assert page.locator('#filament-barcode-dialog').evaluate('(el)=>el.open') and page.locator('#filament-barcode-error').inner_text().strip(), 'Oversized identity was persisted as an invalid manual binding'
        assert page.evaluate('()=>{validateDocument(documentData());return true;}')
        page.locator('#filament-barcode-dialog [data-close]').last.click()
        assert not errors and not forbidden, {'errors':errors,'deviceEndpoints':forbidden}
        browser.close()
    print('PASS: user-triggered bilingual color, manual/unknown color preservation, seven color layouts, color QR/EAN semantics, information QR updates, independent decoding, capacity guard, save/history/copy isolation, technical fields, EAN confirmation, and locks; no hardware accessed')


if __name__ == '__main__':
    main()
