"""Check paper geometry and automatic length without accessing Bluetooth."""
import argparse
import base64
import io
from pathlib import Path

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright
from browser_test_helpers import enter_workspace, wait_workspace_saved


def png(src):
    return Image.open(io.BytesIO(base64.b64decode(src.split(',')[1]))).convert('L')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:8765/')
    args = parser.parse_args()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('dialog', lambda dialog: dialog.accept())
        for path in ('devices', 'connect', 'disconnect', 'print'):
            page.route(f'**/api/{path}', lambda route: route.abort())
        page.route('**/api/status', lambda route: route.fulfill(json={'connected':False,'job':{'state':'idle'}}))
        page.goto(args.url)
        enter_workspace(page, sample=True)
        page.wait_for_function('typeof canvas !== "undefined" && !loading && canvas.getObjects().length===4')
        assert page.locator('#auto-length').is_checked()
        assert page.locator('#label-length').is_disabled()
        fixed = png(page.evaluate("horizontalPNG(createTemplateDocument('storage'))"))
        automatic = png(page.evaluate('horizontalPNG()'))
        assert automatic.width < fixed.width and automatic.height == fixed.height == 96
        # Trimming paper must never move, stretch or re-layout the original content.
        assert ImageChops.difference(fixed.crop((0, 0, automatic.width, 96)), automatic).getbbox() is None
        assert fixed.crop((automatic.width, 0, fixed.width, 96)).getextrema() == (255, 255)
        initial_length = page.evaluate('lengthMM')
        page.locator('#length-padding').fill('5')
        page.locator('#length-padding').dispatch_event('change')
        assert page.evaluate('lengthMM') == initial_length + 3
        wait_workspace_saved(page)
        page.reload()
        enter_workspace(page)
        page.wait_for_function('typeof canvas !== "undefined" && !loading && canvas.getObjects().length===4')
        assert page.evaluate('lengthPadding') == 5 and page.locator('#auto-length').is_checked()

        page.locator('#new-doc').click()
        page.wait_for_function('!loading && canvas.getObjects().length===0')
        assert page.evaluate('lengthMM') == 10
        page.evaluate("addObject(new fabric.Rect({left:16,top:8,width:80,height:80,fill:'#000',strokeWidth:0}))")
        assert page.evaluate('lengthMM') == 14
        assert float(page.locator('#prop-y').input_value()) == 2.5  # Includes the 1.5 mm paper edge.
        page.locator('#prop-y').fill('3.5')
        page.locator('#prop-y').dispatch_event('change')
        assert page.evaluate('canvas.getObjects()[0].top') == 16
        page.evaluate("canvas.getObjects()[0].set({left:176});canvas.getObjects()[0].setCoords();commit()")
        assert page.evaluate('lengthMM') == 34
        page.locator('#undo').click()
        page.wait_for_function('!loading && lengthMM===14')
        page.evaluate("addObject(new fabric.Rect({left:320,top:8,width:40,height:40,fill:'#000',strokeWidth:0}))")
        assert page.evaluate('lengthMM') == 47
        page.evaluate('selectObjects(canvas.getObjects());commit()')
        assert page.evaluate('lengthMM') == 47, 'Selection changed world-space length'
        selected_image = png(page.evaluate('horizontalPNG()'))
        page.locator('#group').click()
        assert page.evaluate('lengthMM') == 47
        assert ImageChops.difference(selected_image, png(page.evaluate('horizontalPNG()'))).getbbox() is None
        page.evaluate("canvas.discardActiveObject();canvas.add(new fabric.Rect({left:800,top:0,width:80,height:80,visible:false}));commit()")
        assert page.evaluate('lengthMM') == 47, 'Invisible layers extended the paper'

        page.locator('#auto-length').uncheck()
        page.locator('#label-length').fill('50')
        page.locator('#label-length').dispatch_event('change')
        assert png(page.evaluate('horizontalPNG()')).size == (400, 96)
        page.evaluate("loadDocument(createTemplateDocument('storage'))")
        assert not page.locator('#auto-length').is_checked(), 'Old files must retain their fixed length'
        assert page.evaluate('lengthMM') == 50
        page.locator('#auto-length').check()
        page.evaluate('setZoom(2)')
        dimensions = page.evaluate('''()=>{const p=$('paper').getBoundingClientRect(),c=canvas.lowerCanvasEl.getBoundingClientRect();
          return {paper:p.height,print:c.height,gap:c.top-p.top};}''')
        assert dimensions == {'paper': 240, 'print': 192, 'gap': 24}

        # A frozen auto document must resize after refreshing its dynamic text at print time.
        result = page.evaluate('''async()=>{const doc=documentData();doc.length=10;
          const o=doc.canvas.objects.find(o=>o.type==='i-text');
          o.timeModule={format:'YYYY-MM-DD HH:mm:ss',prefix:'记录 ',suffix:'',timezone:'Asia/Shanghai',offsetDays:0};
          const frame=await renderLabel(doc,new Date('2026-11-24T00:00:00Z'));return frame;}''')
        assert result['width'] > 80 and png(result['image']).width == result['width']
        assert not result['overflow']
        page.locator('#print-open').click()
        page.wait_for_function('previewReady===true')
        assert '15 mm' in page.locator('#preview-size').inner_text()
        dimensions = page.evaluate('''()=>{const p=$('preview-paper').getBoundingClientRect(),i=$('preview-image').getBoundingClientRect();
          return {ratio:i.height/p.height,gap:(i.top-p.top)/p.height};}''')
        assert abs(dimensions['ratio'] - .8) < .001 and abs(dimensions['gap'] - .1) < .001
        assert page.locator('#print-submit').is_disabled()
        page.screenshot(path=str(Path(__file__).parent / 'artifacts' / 'paper-auto-preview.png'), full_page=True)
        page.locator('[data-close="print-dialog"]').click()
        page.screenshot(path=str(Path(__file__).parent / 'artifacts' / 'paper-auto-editor.png'), full_page=True)
        page.locator('#new-doc').click()
        page.wait_for_function('!loading && canvas.getObjects().length===0')
        buffer = io.BytesIO()
        Image.new('RGB', (128, 64), 'black').save(buffer, format='PNG')
        page.locator('#image-file').set_input_files({'name': 'auto-image.png', 'mimeType': 'image/png', 'buffer': buffer.getvalue()})
        page.wait_for_function('canvas.getObjects().length===1')
        assert page.evaluate('canvas.getObjects()[0].scaleX') == 1, 'An empty short canvas must expand to the image'
        assert page.evaluate('lengthMM') == 20
        assert not errors, errors
        browser.close()
    print('PASS: 15 mm paper / 96-dot printable area, auto length without rescaling, padding, selection/group, history, legacy files, dynamic text and preview; no hardware accessed')


if __name__ == '__main__':
    main()
