"""Browser acceptance check. Run the app first, then python -B test_ui.py.

Uses an installed Playwright + Edge; never scans Bluetooth or sends a print job.
"""
import argparse
import base64
import io
import json
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright
from browser_test_helpers import enter_workspace, wait_workspace_saved

ROOT = Path(__file__).resolve().parent


def check_arrangement_tools(page):
    bar = page.locator('.arrange-tools')
    buttons = bar.get_by_role('button')
    order = ['left', 'hcenter', 'right', 'top', 'vcenter', 'bottom', 'x', 'y']
    assert buttons.evaluate_all('(els)=>els.map(e=>e.dataset.align||e.dataset.distribute)') == order
    assert buttons.evaluate_all("(els)=>els.every(e=>e.getAttribute('aria-label') && e.querySelector('svg') && !e.innerText.trim())")
    baseline = page.evaluate('documentData()')
    page.evaluate('selectObjects([])')
    assert all(b.is_disabled() for b in buttons.all())

    def tooltip(button):
        tip = button.evaluate("""button=>{
            const tip=getComputedStyle(button,'::after');
            return (tip.visibility==='visible' && tip.display!=='none' && Number(tip.opacity)>0) ? tip.content : '';
        }""")
        assert button.get_attribute('aria-label') in tip, tip
        return tip

    buttons.nth(6).hover(force=True)
    assert '至少选中 3 个对象' in tooltip(buttons.nth(6))
    page.mouse.move(0, 0)
    assert buttons.nth(6).evaluate("button=>getComputedStyle(button,'::after').content") == 'none'
    for i, action in enumerate(order):
        page.evaluate('''async doc=>{
            await loadDocument(doc);
            const items=canvas.getObjects().slice(0,3);
            items.forEach((o,i)=>{o.set({left:[10,58,180][i],top:[4,47,76][i],scaleX:.2,scaleY:.2});o.setCoords();});
            selectObjects(items);
        }''', baseline)
        button = buttons.nth(i)
        assert button.is_enabled()
        if i == 1:
            buttons.first.focus()
            page.keyboard.press('Tab')
            assert button.evaluate('b=>b===document.activeElement')
        else:
            button.hover()
        tooltip(button)
        button.click()
        boxes = page.evaluate('()=>{canvas.discardActiveObject();return canvas.getObjects().slice(0,3).map(bounds);}')
        pos, size = ('left', 'width') if action in ('left', 'hcenter', 'right', 'x') else ('top', 'height')
        if action in ('x','y'):
            boxes.sort(key=lambda b:b[pos])
            values = [b[pos] - a[pos] - a[size] for a,b in zip(boxes,boxes[1:])]
        else:
            factor = 0.5 if action in ('hcenter','vcenter') else int(action in ('right','bottom'))
            values = [b[pos] + factor*b[size] for b in boxes]
        assert max(values)-min(values) < .1, (action,values)
    page.evaluate('doc=>loadDocument(doc)', baseline)


def check_bluetooth_scan(page):
    """Mock every scan/connect request; exercise real dialog controls without BLE."""
    responses, pending, connects, calls = [], [], [], []

    def scan_response(route):
        calls.append(route.request.url)
        if not responses:
            route.abort()
            raise AssertionError('Unexpected automatic scan')
        result = responses.pop(0)
        if result is None:
            pending.append(route)
        else:
            status, payload = result
            route.fulfill(status=status, json=payload)

    def connect_response(route):
        connects.append(route.request.url)
        route.abort()

    def perform(devices=None, extend=False, error=None):
        responses.append((503, {'error': error}) if error else (200, {'devices': devices}))
        before = len(calls)
        page.locator('#scan-extend' if extend else '#scan-devices').click()
        page.wait_for_function('!bluetoothScanBusy&&!document.getElementById("scan-devices").disabled')
        assert len(calls) == before + 1
        return page.locator('#device-list').inner_text()

    page.route('**/api/devices', scan_response)
    page.route('**/api/connect', connect_response)
    page.locator('#connect-open').click()
    text = perform([
        {'address':'AA:00','name':'未命名蓝牙设备','rssi':-80,'compatible':False},
        {'address':'BB:00','name':'Mi Temperature','rssi':-50,'compatible':False},
        {'address':'CC:00','name':'Printer','rssi':-60,'compatible':True},
    ])
    assert '本轮 3 台' in text and '累计 3 台（1 台未报名称）' in text
    assert page.locator('#device-list .device-row').count() == 3, 'Unnamed/unmatched results were filtered'
    assert '广播提示候选，待连接验证' in text and '匹配打印机' not in text
    text = perform([
        {'address':'aa:00','name':'MJBQDYJ1-WC','rssi':-42,'compatible':False},
        {'address':'DD:00','name':'','rssi':-70,'compatible':False},
    ], extend=True)
    assert '本轮 2 台' in text and '累计 4 台（1 台未报名称）' in text
    assert 'MJBQDYJ1-WC' in text and '-42 dBm' in text and '先前设备可能已离开' in text
    assert page.locator('#device-list .device-row').count() == 4, 'Repeated addresses duplicated'
    text = perform([{'address':'AA:00','name':'未命名蓝牙设备','rssi':-45,'compatible':False}], extend=True)
    assert 'MJBQDYJ1-WC' in text and '累计 4 台' in text, 'Later anonymous broadcast erased a known name'
    text = perform(extend=True, error='测试：蓝牙适配器不可用')
    assert '测试：蓝牙适配器不可用' in page.locator('#bluetooth-error').inner_text()
    assert '本轮扫描失败' in text and '保留前 3 轮的 4 个结果' in text
    assert page.locator('#device-list .device-row').count() == 4
    text = perform([])
    assert '本轮 0 台' in text and '累计 0 台' in text and '未收到广播' in text
    assert page.locator('#device-list .device-row').count() == 0, 'Fresh scan retained stale devices'
    text = perform([{'address':'EE:00','name':'普通设备','rssi':-60,'compatible':False}])
    assert '尚未从广播识别到此型号' in text and page.locator('#scan-extend').is_enabled()
    page.locator('[data-close="bluetooth-dialog"]').click()
    page.wait_for_function('bluetoothScanResults.size===0')
    page.locator('#connect-open').click()
    assert page.locator('#device-list .device-row').count() == 0
    # Closing/reopening during an in-flight scan must not resurrect the old session.
    responses.append(None)
    page.locator('#scan-devices').click()
    page.wait_for_function('bluetoothScanBusy')
    assert pending
    page.locator('[data-close="bluetooth-dialog"]').click()
    page.locator('#connect-open').click()
    pending.pop().fulfill(json={'devices':[{'address':'OLD:00','name':'OLD-SESSION','rssi':-30,'compatible':True}]})
    page.wait_for_function('!bluetoothScanBusy')
    assert 'OLD-SESSION' not in page.locator('#device-list').inner_text()
    assert page.locator('#device-list .device-row').count() == 0
    perform(error='测试：首次扫描失败')
    assert '测试：首次扫描失败' in page.locator('#bluetooth-error').inner_text()
    assert page.locator('#scan-devices').is_enabled()
    assert not connects and not responses and not pending, 'Scan automatically connected or left a request pending'
    page.locator('[data-close="bluetooth-dialog"]').click()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--url', default='http://127.0.0.1:8765/')
    parser.add_argument('--mock-api', action='store_true', help='UI-only check against a static server')
    parser.add_argument('--scan-only', action='store_true', help='Only mocked Bluetooth scan UI checks; never access Bluetooth')
    args = parser.parse_args()
    output = ROOT / 'artifacts'
    output.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        context = browser.new_context(viewport={'width': 1440, 'height': 1000}, device_scale_factor=1)
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('dialog', lambda dialog: dialog.accept())
        for path in ('devices', 'connect', 'disconnect', 'print'):
            page.route(f'**/api/{path}', lambda route: route.abort())
        page.route('**/api/status', lambda route: route.fulfill(json={'model':'MJBQDYJ1-WC','connected':False,'job':{'state':'idle'}}))
        if args.mock_api:
            page.route('**/api/status', lambda route: route.fulfill(json={'model': 'MJBQDYJ1-WC', 'connected': False, 'job': {'state': 'idle'}}))
            page.route('**/api/preview', lambda route: route.fulfill(json={'image': route.request.post_data_json['image'], 'width': 96, 'height': 400}))
        page.goto(args.url)
        enter_workspace(page, sample=True)
        page.wait_for_function('typeof canvas !== "undefined" && !loading && canvas.getObjects().length === 4')
        if args.scan_only:
            check_bluetooth_scan(page)
            assert not errors, '\n'.join(errors)
            browser.close()
            print('PASS: mocked scan counts, anonymous preservation, address merge, delayed names, failure retention, session reset, and no automatic connection')
            return
        check_arrangement_tools(page)
        # This suite exercises fixed-size editing; automatic sizing has its own acceptance check.
        page.locator('#auto-length').uncheck()
        page.locator('#label-length').fill('50')
        page.locator('#label-length').press('Tab')
        assert page.evaluate("documentData().lengthMode === 'fixed' && lengthMM === 50")
        page.screenshot(path=str(output / 'editor.png'), full_page=True)
        page.locator('[data-add="text"]').click()
        page.locator('#prop-text').fill('测试标签 ABC')
        page.locator('#prop-text').press('Tab')
        page.locator('#prop-x').fill('20')
        page.locator('#prop-x').press('Tab')
        assert page.evaluate('Math.abs(bounds(canvas.getActiveObject()).left - 160) < .1')
        page.locator('#duplicate').click()
        page.wait_for_function('canvas.getObjects().length === 6')
        page.locator('#undo').click()
        page.wait_for_function('!loading && canvas.getObjects().length === 5')
        page.locator('#redo').click()
        page.wait_for_function('!loading && canvas.getObjects().length === 6')
        page.evaluate('selectObjects(canvas.getObjects().slice(-2))')
        sizes = page.evaluate('selected().map(o => [o.getScaledWidth(),o.getScaledHeight()])')
        page.locator('[data-align="left"]').click()
        page.evaluate('canvas.discardActiveObject()')
        positions = page.evaluate('canvas.getObjects().slice(-2).map(o => bounds(o).left)')
        assert abs(positions[0] - positions[1]) < .1
        assert page.evaluate('canvas.getObjects().slice(-2).map(o => [o.getScaledWidth(),o.getScaledHeight()])') == sizes
        page.evaluate('selectObjects(canvas.getObjects().slice(-2))')
        page.locator('#group').click()
        assert page.evaluate('canvas.getActiveObject().type') == 'group'
        grouped = page.evaluate('documentData()')
        page.evaluate('(data) => loadDocument(data)', grouped)
        assert page.evaluate('canvas.getObjects().at(-1).type') == 'group'
        page.evaluate('selectObjects([canvas.getObjects().at(-1)])')
        page.locator('#ungroup').click()
        assert page.evaluate('selected().length') == 2
        page.evaluate('canvas.discardActiveObject()')
        locked_before = page.evaluate('({left:canvas.getObjects().at(-1).left,top:canvas.getObjects().at(-1).top})')
        page.locator('.layer').first.get_by_role('button', name='锁定', exact=True).click()
        page.locator('#selection-status').click()
        page.keyboard.press('Control+a')
        page.keyboard.press('ArrowRight')
        page.evaluate('canvas.discardActiveObject()')
        assert page.evaluate('({left:canvas.getObjects().at(-1).left,top:canvas.getObjects().at(-1).top})') == locked_before, 'Locked object moved through multi-selection'
        page.locator('.layer').first.get_by_role('button', name='解锁', exact=True).click()
        page.evaluate('selectObjects([canvas.getObjects().at(-1)])')
        page.locator('#prop-angle').fill('90')
        page.locator('#prop-angle').press('Tab')
        page.locator('#prop-w').fill('7')
        page.locator('#prop-w').press('Tab')
        assert page.evaluate('Math.abs(canvas.getActiveObject().getScaledWidth()-56) < .1'), 'Rotated object width did not update'
        page.evaluate('canvas.discardActiveObject()')
        before = page.evaluate('horizontalPNG()')
        page.evaluate('setZoom(.75)')
        assert page.evaluate('horizontalPNG()') == before, 'Zoom changed exported raster'
        page.evaluate('setZoom(4)')
        assert page.evaluate('horizontalPNG()') == before
        raw = base64.b64decode(before.split(',')[1])
        assert Image.open(io.BytesIO(raw)).size == (400, 96)
        vertical = page.evaluate('(src) => rotatePNG(src,true)', before)
        assert Image.open(io.BytesIO(base64.b64decode(vertical.split(',')[1]))).size == (96, 400)
        page.locator('[data-add="qr"]').click()
        page.locator('#qr-content').fill('中文 ABC')
        page.locator('#qr-add').click()
        assert page.evaluate('canvas.getActiveObject().isQR')
        assert page.evaluate("qrcode.stringToBytes('中文')") == list('中文'.encode('utf-8'))
        page.locator('#doc-title').fill('验收模板')
        page.locator('#doc-title').press('Tab')
        page.locator('#save-template').click()
        page.wait_for_function("JSON.parse(localStorage.getItem('label-studio-templates')||'[]').length === 1")
        saved = page.evaluate('documentData()')
        wait_workspace_saved(page)
        page.reload()
        enter_workspace(page)
        page.wait_for_function("!loading && document.getElementById('doc-title').value === '验收模板'")
        restored = page.evaluate('documentData()')
        assert restored == saved, 'Draft changed on reload'
        with page.expect_download() as download:
            page.locator('#export-json').click()
        exported = Path(download.value.path()).read_text(encoding='utf-8')
        assert json.loads(exported) == restored
        page.locator('#new-doc').click()
        page.wait_for_function('!boardBusy&&!loading&&canvas.getObjects().length===0')
        page.locator('#json-file').set_input_files({'name': 'roundtrip.json', 'mimeType': 'application/json', 'buffer': exported.encode('utf-8')})
        page.wait_for_function('!loading && canvas.getObjects().length > 0')
        assert page.evaluate('documentData()') == restored
        page.locator('#print-open').click()
        page.wait_for_function('previewReady === true')
        assert page.locator('#print-submit').is_disabled(), 'Offline printing enabled'
        assert page.locator('#preview-image').evaluate('(img) => [img.naturalWidth,img.naturalHeight]') == [400, 96]
        if not args.mock_api:
            preview = page.locator('#preview-image').get_attribute('src')
            im = Image.open(io.BytesIO(base64.b64decode(preview.split(',')[1]))).convert('L')
            assert set(im.tobytes()) <= {0, 255}, 'Preview is not the actual monochrome raster'
        page.screenshot(path=str(output / 'print-preview.png'), full_page=True)
        page.locator('[data-close="print-dialog"]').click()
        check_bluetooth_scan(page)
        page.set_viewport_size({'width': 1024, 'height': 768})
        page.screenshot(path=str(output / 'editor-1024.png'), full_page=True)
        page.set_viewport_size({'width': 390, 'height': 844})
        page.screenshot(path=str(output / 'editor-mobile.png'), full_page=True)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Viewport overflows'
        # Automatic length must not drift each time a single object is aligned again.
        page.locator('#new-doc').click()
        page.wait_for_function('!loading && autoLength && canvas.getObjects().length === 0')
        page.locator('[data-add="text"]').click()
        page.locator('#prop-x').fill('20')
        page.locator('#prop-x').press('Tab')
        for alignment in ['right', 'hcenter']:
            page.locator(f'[data-align="{alignment}"]').click()
            once = page.evaluate('({length:lengthMM,x:bounds(canvas.getActiveObject()).left})')
            page.locator(f'[data-align="{alignment}"]').click()
            twice = page.evaluate('({length:lengthMM,x:bounds(canvas.getActiveObject()).left})')
            assert once == twice, f'Automatic length drifts on repeated {alignment} alignment'
        assert not errors, '\n'.join(errors)
        browser.close()
    print('PASS: edit, undo/redo, align, group, fixed-size export, UTF-8 QR, draft and JSON roundtrip, preview, offline guard and Bluetooth error UI; no hardware accessed')


if __name__ == '__main__':
    main()
