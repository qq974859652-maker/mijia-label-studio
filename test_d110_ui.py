"""Run against the local editor. Device transports are simulated; PNG processing is real."""
import argparse

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

from browser_test_helpers import enter_workspace
from test_layout import png


SIMULATED_DRIVER = """
const d110Fixture={online:false, sent:[], mode:'ok'};
window.D110={
  connected:()=>d110Fixture.online,
  async connect(){d110Fixture.gesture=navigator.userActivation.isActive;d110Fixture.online=true;return {name:'NIIMBOT D110',modelId:2304};},
  async disconnect(){d110Fixture.online=false;window.dispatchEvent(new Event('d110-disconnected'));},
  async print(image){
    d110Fixture.sent.push(image);
    if(d110Fixture.mode==='disconnect'){await this.disconnect();throw Error('模拟断线');}
    if(d110Fixture.mode==='hold')await new Promise(resolve=>d110Fixture.finish=resolve);
  }
};
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:8877/')
    args = parser.parse_args()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page()
        page_errors, device_calls, delayed = [], [], []
        delay_next_preview = False
        page.on('pageerror', lambda error: page_errors.append(str(error)))
        page.route('**/static/d110.js', lambda r: r.fulfill(content_type='application/javascript', body=SIMULATED_DRIVER))

        def api(route):
            nonlocal delay_next_preview
            path = route.request.url.rsplit('/', 1)[-1]
            if path == 'preview':
                if delay_next_preview:
                    delayed.append(route)
                    delay_next_preview = False
                else:
                    route.continue_()
            elif path == 'status':
                route.fulfill(json={'connected': False, 'job': {'state': 'idle'}})
            else:
                device_calls.append(path)
                route.abort()

        page.route('**/api/**', api)
        page.goto(args.url)
        enter_workspace(page)
        page.evaluate("""()=>{
            canvas.add(new fabric.Rect({left:16,top:18,width:11,height:7,strokeWidth:0,fill:'black'}));
            canvas.add(new fabric.Rect({left:79,top:62,width:9,height:3,strokeWidth:0,fill:'black'}));
            commit();
        }""")
        click = page.click
        close_print = '[data-close="print-dialog"]'
        click('#print-open')
        page.select_option('#print-model', 'd110')
        page.wait_for_function("previewReady && $('preview-image').naturalWidth===400")
        snap = png(page.get_attribute('#preview-image', 'src'))
        assert snap.size == (400, 96)
        assert page.locator('#print-submit').is_disabled()
        marks = ImageChops.invert(snap)
        assert marks.crop(marks.getbbox()).size == (72, 47) and marks.histogram()[255] == 11*7 + 9*3

        click('#print-connect')
        assert page.locator('#printer-model').input_value() == 'd110'
        click('#scan-devices')
        page.wait_for_function("!$('bluetooth-dialog').open && !$('print-submit').disabled")
        assert page.evaluate('d110Fixture.gesture'), 'Bluetooth chooser lost its user activation'
        page.locator('#print-copies').fill('2')
        click('#print-submit')
        page.wait_for_function("!printing && d110Fixture.sent.length===2")
        for sent in page.evaluate('d110Fixture.sent'):
            out = png(sent)
            assert out.size == (96, 400) and set(out.tobytes()) == {0, 255}
            assert ImageChops.difference(out.transpose(Image.Transpose.ROTATE_90), snap).getbbox() is None
        assert '2/2' in page.inner_text('#print-status')

        page.evaluate("d110Fixture.mode='hold'; d110Fixture.sent=[]")
        page.locator('#print-copies').fill('3')
        click('#print-submit')
        page.wait_for_function("typeof d110Fixture.finish==='function'")
        guard = 'label-studio-uncertain-print-d110'
        assert page.evaluate('key=>JSON.parse(localStorage.getItem(key))?.disconnected===false',guard)
        click('#print-cancel')
        page.evaluate('d110Fixture.finish()')
        page.wait_for_function('!printing')
        assert page.evaluate('d110Fixture.sent.length') == 1
        assert '1/3' in page.inner_text('#print-status')
        assert page.evaluate('key=>localStorage.getItem(key)',guard) is None

        click(close_print)
        for bad_position in ({'left':410,'top':62}, {'left':79,'top':95}):
            page.evaluate("pos=>{canvas.getObjects()[1].set(pos).setCoords();commit();}", bad_position)
            click('#print-open')
            page.wait_for_function("!!$('print-error').textContent")
            assert page.locator('#print-submit').is_disabled(), 'Oversized design would be clipped onto D110 stock'
            assert page.locator('#export-png').is_disabled(), 'Stale short-label PNG was left exportable'
            assert page.evaluate('d110Fixture.sent.length') == 1
            click(close_print)

        page.evaluate("canvas.getObjects()[1].set('top',62).setCoords();commit();d110Fixture.mode='disconnect';d110Fixture.sent=[]")
        click('#print-open')
        page.wait_for_function("!$('print-submit').disabled")
        page.locator('#print-copies').fill('3')
        click('#print-submit')
        page.wait_for_function("!printing && d110Fixture.sent.length>0")
        assert page.evaluate('d110Fixture.sent.length') == 1
        assert page.locator('#print-submit').is_disabled()
        assert page.evaluate('key=>!!localStorage.getItem(key)',guard), 'Link loss cleared the unconfirmed D110'

        # Switch targets while the old printer's threshold preview is still in flight.
        delay_next_preview = True
        with page.expect_request('**/api/preview'):
            page.locator('#print-threshold').fill('170')
            assert page.locator('#export-png').is_disabled(), 'Old preview remained exportable during debounce'
        page.select_option('#print-model','mijia')
        page.wait_for_function("previewReady && $('preview-image').naturalWidth>0 && $('preview-image').naturalWidth<400")
        current = page.get_attribute('#preview-image','src')
        assert len(delayed) == 1
        with page.expect_response('**/api/preview'):
            delayed.pop().continue_()
        page.evaluate('()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
        assert page.get_attribute('#preview-image','src') == current, 'Late D110 preview overwrote the Mijia image'
        assert page.evaluate('printUncertainty===null'), 'D110 guard blocked the separate Mijia target'
        assert not device_calls, device_calls
        assert not page_errors, page_errors
        browser.close()
    print('PASS: D110 offline preview, fixed stock, raster identity, individual copies, cancel, link loss and model switching')


if __name__ == '__main__':
    main()
