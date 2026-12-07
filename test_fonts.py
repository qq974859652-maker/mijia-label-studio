"""Embedded-font acceptance: python -B test_fonts.py --url http://127.0.0.1:8877/

Uses fresh browser contexts, real local font/preview responses, and no Bluetooth.
"""
import argparse
import base64
import io
import json
from pathlib import Path
from urllib.parse import urlparse
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright
from browser_test_helpers import enter_workspace

ROOT = Path(__file__).resolve().parent
TOP = '打印耗材 PETG 灰色 · ¥69 / 1 kg'
BOTTOM = '温度 220°C → 240°C  0123456789'
VALUES = ['LabelSans', 'LabelSerif, LabelSans', 'LabelKai, LabelSans', 'LabelRounded, LabelSans', 'LabelMono, LabelSans']
FILES = {'source-han-sans-regular.otf', 'source-han-sans-bold.otf', 'source-han-serif-medium.otf',
         'lxgw-wenkai-regular.ttf', 'resource-han-rounded-medium.ttf', 'jetbrains-mono-regular.ttf'}
LEGACY = ['Microsoft YaHei', 'SimHei', 'SimSun', 'Arial', 'Consolas']
FONT_INSTRUMENT = '''window.__fontSources=[];const OriginalFontFace=window.FontFace;
window.FontFace=new Proxy(OriginalFontFace,{construct(target,args){
  window.__fontSources.push({family:args[0],source:String(args[1]),descriptors:args[2]});
  return Reflect.construct(target,args);
}});'''
MEASURE = '''()=>{const rows=[];function visit(objects){for(const o of objects){
  if(o.type==='group')visit(o.getObjects());else if(isText(o))rows.push({text:o.text,font:o.fontFamily,width:o.width,weight:o.fontWeight});
}}visit(canvas.getObjects());return rows;}'''


def decode(data):
    return Image.open(io.BytesIO(base64.b64decode(data.split(',', 1)[1]))).convert('RGB')


def font_sheet(samples, folder):
    title = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 24)
    sheet = Image.new('RGB', (1648, 5 * 296), '#f0f1f3')
    draw = ImageDraw.Draw(sheet)
    for i, sample in enumerate(samples):
        y = i * 296
        draw.text((24, y + 10), sample['label'] + '  · 30 点字号 · 上行常规 / 下行加粗', fill='#222222', font=title)
        image = decode(sample['preview'])
        assert image.size == (800, 96)
        paper = Image.new('RGB', (800, 120), 'white')
        paper.paste(image, (0, 12))
        sheet.paste(paper.resize((1600, 240), Image.Resampling.NEAREST), (24, y+48))
    sheet.save(folder / 'bundled-fonts-preview.png')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--url', default='http://127.0.0.1:8877/')
    args = parser.parse_args()
    origin = f'{urlparse(args.url).scheme}://{urlparse(args.url).netloc}'
    artifacts = ROOT / 'artifacts'
    artifacts.mkdir(exist_ok=True)
    samples, source_report = [], []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)

        def open_page(draft=None, failing=False):
            state = {'fail': failing, 'responses': [], 'remote': [], 'device': [], 'errors': []}
            storage = {'cookies': [], 'origins': []}
            if draft is not None:
                storage['origins'] = [{'origin': origin, 'localStorage': [{'name': 'label-studio-draft', 'value': draft}]}]
            context = browser.new_context(viewport={'width': 1440, 'height': 1000}, storage_state=storage)
            context.add_init_script(FONT_INSTRUMENT)
            page = context.new_page()
            page.on('pageerror', lambda error: state['errors'].append(str(error)))
            page.on('dialog', lambda dialog: dialog.accept())
            page.on('response', lambda response: state['responses'].append((urlparse(response.url).path, response.status)) if '/static/fonts/' in response.url else None)

            def route(route):
                url = urlparse(route.request.url)
                if f'{url.scheme}://{url.netloc}' != origin:
                    state['remote'].append(route.request.url)
                    route.abort()
                elif url.path == '/api/status':
                    route.fulfill(json={'connected': False, 'job': {'state': 'idle'}})
                elif url.path == '/api/preview':
                    route.continue_()
                elif url.path.startswith('/api/'):
                    state['device'].append(url.path)
                    route.abort()
                elif state['fail'] and url.path.endswith('/lxgw-wenkai-regular.ttf'):
                    route.fulfill(status=404, body='simulated missing font')
                else:
                    route.continue_()

            page.route('**/*', route)
            page.goto(args.url)
            return context, page, state

        def ready(page, state):
            page.wait_for_function('typeof editorInitialized !== "undefined" && editorInitialized', timeout=65000)
            assert page.locator('#font-gate').is_hidden()
            loaded = page.evaluate('Array.from(document.fonts).map(f=>({family:f.family,weight:f.weight,status:f.status}))')
            assert len(loaded) == 6 and all(f['status'] == 'loaded' for f in loaded), loaded
            assert {(f['family'], f['weight']) for f in loaded} == {('LabelSans','400'), ('LabelSans','700'), ('LabelSerif','400'), ('LabelKai','400'), ('LabelRounded','400'), ('LabelMono','400')}
            sources = page.evaluate('window.__fontSources')
            assert all('local(' not in f['source'].lower() and f['source'].startswith('url("/static/fonts/') for f in sources), sources
            received = {Path(path).name for path, status in state['responses'] if status == 200}
            assert received == FILES, received
            enter_workspace(page)

        def clean(state):
            assert not state['remote'] and not state['device'] and not state['errors'], state

        context, page, state = open_page()
        ready(page, state)
        fonts = page.evaluate('BUNDLED_FONTS')
        assert [font['value'] for font in fonts] == VALUES
        cdp = context.new_cdp_session(page)
        cdp.send('DOM.enable')
        cdp.send('CSS.enable')
        for font in fonts:
            page.evaluate('''async ()=>{
              await loadDocument({format:'mijia-label-studio',version:1,name:'内置字体验收',length:100,lengthMode:'fixed',padding:2,canvas:{background:'#fff',objects:[]}});
              const a=newText('初始文字'),b=newText('初始文字');
              a.set({left:16,top:8,fontSize:30});b.set({left:16,top:51,fontSize:30,fontWeight:'bold'});
              addObject(a);addObject(b);
            }''')
            for index, text in enumerate([TOP, BOTTOM]):
                page.evaluate('i=>{canvas.setActiveObject(canvas.getObjects()[i]);update();}', index)
                page.locator('#prop-font').select_option(font['value'])
                page.locator('#prop-text').fill(text)
                page.locator('#prop-text').dispatch_event('change')
            before = page.evaluate(MEASURE)
            assert all(item['font'] == font['value'] for item in before)
            with page.expect_download() as download:
                page.locator('#export-json').click()
            exported = Path(download.value.path()).read_text('utf-8')
            document = json.loads(exported)
            page.evaluate("()=>{canvas.getObjects()[0].set('text','等待导入恢复');commit();}")
            page.locator('#json-file').set_input_files({'name': 'font-roundtrip.json', 'mimeType': 'application/json', 'buffer': exported.encode()})
            page.wait_for_function('text=>!loading&&canvas.getObjects()[0]?.text===text', arg=TOP)
            assert page.evaluate(MEASURE) == before, f'{font["value"]}: JSON import changed text widths'
            result = page.evaluate('''async ()=>{
              const doc=documentData(),frame=await renderLabel(doc);selectObjects(canvas.getObjects());
              const saved=selectedPresetDocument('字体预设'),entry={id:'font-test',name:saved.name,document:saved,autoInsert:false};
              entry.thumbnail=await presetThumbnail(saved);writeLayerPresets([entry]);
              canvas.discardActiveObject();canvas.clear();canvas.backgroundColor='#ffffff';
              canvas.add(new fabric.Rect({left:740,top:8,width:8,height:8,fill:'#111'}));
              const inserted=await insertPreset(readLayerPresets()[0],{lock:false});
              const widths=inserted.map(o=>({text:o.text,font:o.fontFamily,width:o.width,weight:o.fontWeight}));
              const count=canvas.getObjects().length;await loadDocument(doc);
              selectObjects(canvas.getObjects());const group=canvas.getActiveObject().toGroup();group.set({angle:1,scaleX:.97,scaleY:.97});group.setCoords();
              const grouped=documentData(),groupImage=(await renderLabel(grouped)).image;
              await loadDocument(doc);
              const raw=await rotatePNG(frame.image,true),mono=await api('/preview',{image:raw,copies:1,threshold:160,dither:false,offset_x:0,offset_y:0});
              return {doc,image:frame.image,overflow:frame.overflow,widths,count,grouped,groupImage,preview:await rotatePNG(mono.image,false)};
            }''')
            assert result['widths'] == before and result['count'] == 3, f'{font["value"]}: preset changed widths or cleared existing layers'
            assert not result['overflow']
            assert set(decode(result['preview']).convert('L').getextrema()) == {0, 255}
            samples.append({**result, 'label': font['label'], 'measure': before})
            # DOM probe confirms actual glyph providers, unlike fonts.check alone.
            for weight in ['400', '700']:
                page.evaluate('''({family,text,weight})=>{let probe=$('font-source-probe');if(!probe){probe=document.createElement('div');probe.id='font-source-probe';document.body.append(probe);}probe.style.cssText=`position:fixed;left:0;top:0;font: ${weight} 24px ${family};`;probe.textContent=text;}''', {'family':font['value'],'text':TOP+' '+BOTTOM,'weight':weight})
                node = cdp.send('DOM.querySelector', {'nodeId': cdp.send('DOM.getDocument')['root']['nodeId'], 'selector': '#font-source-probe'})['nodeId']
                actual = cdp.send('CSS.getPlatformFontsForNode', {'nodeId':node})['fonts']
                assert actual and all(item['isCustomFont'] and item['glyphCount'] > 0 for item in actual), (font['value'], weight, actual)
                source_report.append({'family':font['value'],'weight':weight,'providers':actual})
            page.evaluate("$('font-source-probe').remove()")
        # Old templates retain their exact family names and visible compatibility warning.
        legacy_doc = samples[0]['doc']
        for family in LEGACY:
            doc = json.loads(json.dumps(legacy_doc))
            for obj in doc['canvas']['objects']:
                obj['fontFamily'] = family
            page.evaluate('async doc=>{await loadDocument(doc);canvas.setActiveObject(canvas.getObjects()[0]);update();}', doc)
            assert page.locator('#prop-font').input_value() == family
            assert family in page.locator('#font-compatibility-note').inner_text()
            assert all(item['font'] == family for item in page.evaluate(MEASURE))
            assert all(o['fontFamily'] == family for o in page.evaluate('documentData().canvas.objects'))
        clean(state)
        context.close()

        context, page, state = open_page()
        ready(page, state)
        for sample in samples:
            page.evaluate('async doc=>await loadDocument(doc)', sample['doc'])
            assert page.evaluate(MEASURE) == sample['measure'], f'{sample["label"]}: cold context changed text widths'
            assert page.evaluate('async ()=>await horizontalPNG()') == sample['image'], f'{sample["label"]}: cold context changed PNG'
            assert page.evaluate('async doc=>(await renderLabel(doc)).image', sample['grouped']) == sample['groupImage'], f'{sample["label"]}: rotated group changed after cold reload'
        clean(state)
        context.close()

        sentinel = json.dumps(samples[2]['doc'], ensure_ascii=False, indent=2)
        context, page, state = open_page(sentinel, failing=True)
        page.wait_for_function("$('font-load-error').textContent.length>0&&!initializing", timeout=65000)
        assert page.locator('#font-retry').is_visible()
        assert page.evaluate("!editorInitialized && document.querySelector('.app-header').inert && document.querySelector('.app-layout').inert && canvas.getObjects().length===0")
        blocked = page.evaluate("()=>{try{newText('禁止提前测量');return false;}catch{return true;}}")
        assert blocked and page.evaluate("localStorage.getItem('label-studio-draft')") == sentinel
        page.evaluate("window.dispatchEvent(new Event('beforeunload'))")
        assert page.evaluate("localStorage.getItem('label-studio-draft')") == sentinel
        page.reload()
        page.wait_for_function("$('font-load-error').textContent.length>0&&!initializing", timeout=65000)
        assert page.evaluate("localStorage.getItem('label-studio-draft')") == sentinel
        rejected = page.evaluate('''async doc=>{try{await renderLabel(doc);return false;}catch{return true;}}''', samples[2]['doc'])
        assert rejected and page.evaluate("localStorage.getItem('label-studio-draft')") == sentinel
        state['fail'] = False
        page.locator('#font-retry').click()
        ready(page, state)
        assert page.evaluate(MEASURE) == samples[2]['measure']
        assert page.evaluate('async ()=>await horizontalPNG()') == samples[2]['image']
        clean(state)
        context.close()
        browser.close()
    font_sheet(samples, artifacts)
    (artifacts / 'font-source-review.json').write_text(json.dumps(source_report, ensure_ascii=False, indent=2), encoding='utf-8')
    print('PASS: six local font assets; five editable styles; JSON/presets/cold-context pixel stability; legacy preservation; missing-font draft protection and retry; no hardware accessed')


if __name__ == '__main__':
    main()
