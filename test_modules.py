"""Run the local app, then python -B test_modules.py. Device APIs are mocked."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_test_helpers import enter_workspace, wait_workspace_saved

T0 = 1798732799000  # 2026-12-31 23:59:59 in Asia/Shanghai
T1 = T0 + 2000


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--url', default='http://127.0.0.1:8765/')
    args = parser.parse_args()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        context = browser.new_context(viewport={'width': 1440, 'height': 1000})
        page = context.new_page()
        errors, sent, unexpected = [], [], []
        mode = {'kind': 'success', 'job': {'state': 'idle'}, 'mutate': True}
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('dialog', lambda dialog: dialog.accept())
        page.add_init_script(f'''window.__clock={T0}; const NativeDate=Date;
          window.Date=class extends NativeDate {{constructor(...args){{super(...(args.length?args:[window.__clock]));}} static now(){{return window.__clock;}}}};''')

        def api(route):
            path = route.request.url.split('/api/')[-1]
            if path == 'preview':
                route.continue_()  # Image processing only; no Bluetooth access.
            elif path == 'status':
                route.fulfill(json={'connected': mode.get('connected', True), 'name': 'TEST ONLY', 'job': mode['job']})
            elif path == 'devices':
                route.fulfill(json={'devices': [{'name': 'TEST ONLY', 'address': '00:00:00:00:00:01', 'compatible': True}]})
            elif path == 'disconnect':
                mode['connected'] = False
                route.fulfill(json={'connected': False, 'job': mode['job']})
            elif path == 'connect':
                mode.update(connected=True, job={'state': 'idle'})
                route.fulfill(json={'connected': True, 'name': 'TEST ONLY', 'job': mode['job']})
            elif path == 'print':
                sent.append(route.request.post_data_json)
                if mode['kind'] == 'network':
                    mode['job'] = {'state': 'success', 'message': 'OLD result from an earlier request'}
                    route.abort('failed')
                    return
                if mode['mutate'] and len(sent) == 1:
                    # Simulate edits while the first hardware response is outstanding.
                    page.evaluate('''()=>{canvas.getObjects()[0].set('text','EDITED DURING BATCH');
                      document.getElementById('print-threshold').value='240';
                      document.getElementById('print-offset-x').value='1';commit();}''')
                    mode['edited'] = page.evaluate('documentData()')
                if mode['kind'] == 'failure' and len(sent) == 2:
                    mode['job'] = {'state': 'unknown', 'message': 'SIMULATED missing completion'}
                    route.fulfill(status=504, json={'error': mode['job']['message']})
                    return
                if mode['kind'] == 'cancel' and len(sent) == 1:
                    page.locator('#print-cancel').click()
                mode['job'] = {'state': 'success', 'message': 'SIMULATED completion'}
                page.evaluate('window.__clock += 2000')
                route.fulfill(json={'connected': True, 'name': 'TEST ONLY', 'job': mode['job']})
            else:
                unexpected.append(path)
                route.abort()

        page.route('**/api/**', api)
        page.goto(args.url)
        enter_workspace(page, sample=True)
        page.wait_for_function('typeof addTimeModule === "function" && typeof insertPreset === "function" && !loading')
        config = {'format': 'YYYY-MM-DD HH:mm:ss ddd', 'prefix': '[', 'suffix': ']', 'timezone': 'Asia/Shanghai', 'offsetDays': 0}
        assert page.evaluate('c=>formatTimeModule(c,new Date(window.__clock))', config) == '[2026-12-31 23:59:59 周四]'
        assert page.evaluate('c=>formatTimeModule({...c,offsetDays:1},new Date(window.__clock))', config) == '[2027-01-01 23:59:59 周五]'
        page.locator('[data-time="datetime"]').click()
        assert page.evaluate('!!canvas.getActiveObject().timeModule && !canvas.getActiveObject().editable')
        page.locator('#time-prefix').fill('打印：')
        page.locator('#time-prefix').press('Tab')
        assert page.evaluate('canvas.getActiveObject().timeModule.prefix') == '打印：'
        assert page.locator('#prop-text').is_disabled()
        dynamic_doc = page.evaluate('documentData()')
        png0 = page.evaluate('at=>horizontalPNG(documentData(),new Date(at))', T0)
        png1 = page.evaluate('at=>horizontalPNG(documentData(),new Date(at))', T1)
        assert png0 != png1, 'Dynamic raster did not change across midnight'
        assert page.evaluate('documentData()') == dynamic_doc, 'Rendering changed the saved template'
        page.evaluate('data=>loadDocument(data)', dynamic_doc)
        assert page.evaluate('hasTimeModules(documentData().canvas.objects)'), 'JSON roundtrip lost time metadata'

        fixture = page.evaluate('''()=>{
          loading=true;canvas.discardActiveObject();canvas.clear();canvas.backgroundColor='#fff';
          const background=new fabric.Rect({left:0,top:0,width:400,height:96,fill:'#fff',strokeWidth:0,labelName:'UNSELECTED'});
          const fixed=new fabric.IText('固定标题',{left:12,top:12,fontSize:15,fontFamily:'Microsoft YaHei',labelName:'FIXED'});
          const time=new fabric.IText('保存时文本',{left:5,top:5,fontSize:14,fontFamily:'Arial',labelName:'CLOCK',timeModule:{format:'HH:mm:ss',prefix:'T=',suffix:'',timezone:'Asia/Shanghai',offsetDays:0},editable:false});
          const border=new fabric.Rect({left:0,top:0,width:110,height:29,fill:'transparent',stroke:'#111',strokeWidth:1});
          const group=new fabric.Group([border,time],{left:150,top:25,angle:9,scaleX:1.1,scaleY:1.1,labelName:'ROTATED'});
          canvas.add(background,fixed,group);loading=false;selectObjects([fixed,group]);commit();
          return {document:selectedPresetDocument('公共页眉'),matrices:[fixed.calcTransformMatrix(),group.calcTransformMatrix()]};
        }''')
        assert len(fixture['document']['canvas']['objects']) == 2
        assert all(o.get('labelName') != 'UNSELECTED' for o in fixture['document']['canvas']['objects'])
        entry = {'id':'test-preset','name':'公共页眉','document':fixture['document'],'autoInsert':False}
        matrices = page.evaluate('async e=>(await insertPreset(e,{lock:false})).map(o=>o.calcTransformMatrix())', entry)
        assert all(abs(a-b)<.04 for aa,bb in zip(fixture['matrices'],matrices) for a,b in zip(aa,bb)), 'Preset changed world coordinates'
        assert page.evaluate('canvas.getObjects().length') == 5, 'Preset insertion cleared existing layers'
        page.evaluate('e=>writeLayerPresets([e])', entry)
        page.evaluate("canvas.getObjects().at(-2).set('text','only inserted copy changed')")
        assert page.evaluate('readLayerPresets()[0].document') == entry['document'], 'Saved preset was mutated by its inserted copy'
        page.evaluate('data=>loadDocument(data)', fixture['document'])
        locked = page.evaluate('async e=>(await insertPreset(e)).map(o=>({locked:o.lockMovementX,selectable:o.selectable}))', entry)
        assert all(o['locked'] and not o['selectable'] for o in locked)
        page.evaluate('selectObjects(canvas.getObjects())')
        assert page.evaluate('selected().length') == 2, 'Locked preset entered multi-selection'

        with page.expect_download() as download:
            page.locator('#preset-export').click()
        backup = Path(download.value.path()).read_text(encoding='utf-8')
        parsed = json.loads(backup)
        assert parsed['presets'][0]['document'] == entry['document']
        page.locator('#preset-file').set_input_files({'name':'presets.json','mimeType':'application/json','buffer':backup.encode('utf-8')})
        page.wait_for_function('!presetOperation && readLayerPresets().length===2')
        assert len(set(page.evaluate('readLayerPresets().map(x=>x.name)'))) == 2
        before_bad = page.evaluate('localStorage.getItem(PRESET_STORAGE_KEY)')
        parsed['presets'].append({'name':'invalid','document':{}})
        page.locator('#preset-file').set_input_files({'name':'invalid.json','mimeType':'application/json','buffer':json.dumps(parsed).encode('utf-8')})
        page.wait_for_function('!presetOperation')
        assert page.evaluate('localStorage.getItem(PRESET_STORAGE_KEY)') == before_bad, 'Invalid library import changed existing presets'
        page.evaluate('e=>writeLayerPresets([{...e,autoInsert:true}])', entry)
        page.locator('#new-doc').click()
        page.wait_for_function('!loading && canvas.getObjects().length===2')
        assert page.evaluate('canvas.getObjects().every(o=>o.lockMovementX)')
        assert page.evaluate('hasTimeModules(documentData().canvas.objects)')
        auto_doc = page.evaluate('documentData()')
        wait_workspace_saved(page)
        page.reload()
        enter_workspace(page)
        page.wait_for_function('!loading && canvas.getObjects().length===2')
        assert page.evaluate('documentData()') == auto_doc, 'Reload duplicated or changed a default preset'

        # Same-browser tabs share a device lock throughout the entire batch.
        other = context.new_page()
        other.route('**/api/**', lambda route: route.fulfill(json={'connected': False, 'job': {'state': 'idle'}}))
        other.goto(args.url)
        other.evaluate('''()=>{window.__held=navigator.locks.request('label-studio-device',async()=>{
          window.__holding=true;await new Promise(resolve=>window.__release=resolve);
        });}''')
        other.wait_for_function('window.__holding===true')
        rejected = page.evaluate('''async()=>{let called=false;try{await withDeviceLock(()=>{called=true;});
          return {rejected:false,called};}catch(e){return {rejected:true,called,message:e.message};}}''')
        assert rejected['rejected'] and not rejected['called'], 'Second tab bypassed the batch lock'
        other.evaluate('window.__release()')
        other.evaluate('()=>window.__held')
        assert page.evaluate("()=>withDeviceLock(()=>Promise.resolve('released'))") == 'released'
        other.close()

        page.evaluate('at=>window.__clock=at', T0)
        expected = [page.evaluate('at=>horizontalPNG(documentData(),new Date(at)).then(src=>rotatePNG(src,true))', at) for at in (T0,T1)]
        assert expected[0] != expected[1], 'Nested time module did not update inside the rotated group'
        saved = page.evaluate('documentData()')
        page.locator('#print-open').click()
        page.wait_for_function('previewReady && !printing')
        page.locator('#print-copies').fill('2')
        page.locator('#print-submit').click()
        page.wait_for_function('!printing', timeout=30000)
        assert len(sent)==2 and all(p['copies']==1 for p in sent)
        assert [p['image'] for p in sent]==expected, 'Copies reused preview time or changed frozen design'
        assert all(payload['threshold']==160 and payload['offset_x']==0 for payload in sent), 'Batch settings changed between copies'
        assert page.evaluate('documentData()')==mode['edited'], 'Batch rendering overwrote concurrent canvas edits'
        page.evaluate('data=>loadDocument(data)', saved)
        page.evaluate("document.getElementById('print-threshold').value='160';document.getElementById('print-offset-x').value='0'")
        sent.clear();mode.update(kind='failure',job={'state':'idle'},mutate=False)
        page.evaluate('updateConnection({connected:true,name:"TEST ONLY",job:{state:"idle"}})')
        page.locator('#print-copies').fill('3')
        page.locator('#print-submit').click()
        page.wait_for_function('!printing',timeout=30000)
        assert len(sent)==2, 'Batch continued after unknown completion'
        assert page.locator('#print-submit').is_disabled(), 'Unknown result allows immediate retry'

        # Recovery is explicit disconnect + reconnect, not an unrelated status poll.
        page.locator('[data-close="print-dialog"]').click()
        page.locator('#connect-open').click()
        page.locator('#disconnect').click()
        page.wait_for_function('!connected')
        page.locator('#scan-devices').click()
        page.locator('.device-row button').click()
        page.wait_for_function('connected && !document.getElementById("bluetooth-dialog").open')
        page.locator('#print-open').click()
        page.wait_for_function('previewReady && !printing')
        sent.clear();mode.update(kind='cancel',job={'state':'idle'})
        page.evaluate('updateConnection({connected:true,name:"TEST ONLY",job:{state:"idle"}})')
        page.locator('#print-copies').fill('3')
        page.locator('#print-submit').click()
        page.wait_for_function('!printing',timeout=30000)
        assert len(sent)==1, 'Cancel sent more copies or aborted the current result'

        sent.clear();mode.update(kind='network',job={'state':'idle'})
        page.evaluate('updateConnection({connected:true,name:"TEST ONLY",job:{state:"idle"}})')
        page.locator('#print-copies').fill('2')
        page.locator('#print-submit').click()
        page.wait_for_function('!printing',timeout=30000)
        assert len(sent)==1
        page.evaluate('refreshStatus()')
        assert page.locator('#print-submit').is_disabled(), 'Stale server success cleared an uncertain network result'
        wait_workspace_saved(page)
        page.reload()
        enter_workspace(page)
        page.wait_for_function('!loading && canvas.getObjects().length===2')
        page.locator('#print-open').click()
        page.wait_for_function('previewReady && !printing')
        assert page.locator('#print-submit').is_disabled(), 'Reload cleared the persistent uncertain-result guard'
        assert not unexpected, f'Unexpected device endpoint: {unexpected}'
        assert not errors, '\n'.join(errors)
        browser.close()
    print('PASS: dynamic time, template roundtrip, rotated subset presets, additive/deep-copy/locked insertion, atomic import, new-label defaults, cross-tab lock, frozen batch design/settings, per-copy refresh, stop-on-error, cancel, persistent unknown-result guard and reconnect recovery; no hardware accessed')


if __name__=='__main__':
    main()
