"""Check language switching in the local editor using a clean Edge profile and no printer."""
import argparse
import re

from playwright.sync_api import expect, sync_playwright

from browser_test_helpers import wait_workspace_saved


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:8765/')
    args = parser.parse_args()
    chinese = re.compile(r'[\u3400-\u9fff]')
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000}, locale='zh-CN')
        errors, device_calls = [], []
        page.on('pageerror', lambda err: errors.append(str(err)))

        def api(route):
            endpoint = route.request.url.rsplit('/', 1)[-1]
            if endpoint == 'status':
                return route.fulfill(json={'connected': False, 'job': {'state': 'idle'}})
            if endpoint == 'preview':
                return route.continue_()
            device_calls.append(endpoint)
            route.abort()

        page.route('**/api/**', api)
        page.goto(args.url)

        def ready():
            page.wait_for_function('typeof editorInitialized !== "undefined" && editorInitialized && projectReady',
                                   timeout=65000)

        def switch(language):
            picker = page.locator('select[data-ui-language]:visible')
            expect(picker).to_have_count(1)
            picker.select_option(language)
            expect(page.locator('html')).to_have_attribute('lang', language)

        def check_picker_position():
            rect = page.locator('select[data-ui-language]:visible').bounding_box()
            width = page.viewport_size['width']
            assert rect and rect['x'] >= 0 and rect['x'] + rect['width'] <= width + 1, (width, rect)

        def print_preview():
            page.locator('#print-open').click()
            page.wait_for_function("previewReady && document.querySelector('#preview-image').naturalWidth > 0")
            image = page.locator('#preview-image').get_attribute('src')
            assert image.startswith('data:image/png;base64,')
            return image

        ready()
        assert '新建项目' in page.locator('#new-project').inner_text()
        switch('en')
        expect(page.locator('#new-project')).to_have_text('+ New project')
        expect(page.locator('#project-search')).to_have_attribute('placeholder', 'Search by project name')
        page.reload()
        ready()
        expect(page.locator('html')).to_have_attribute('lang', 'en')
        for width in (375, 1280):
            page.set_viewport_size({'width': width, 'height': 1000})
            check_picker_position()
        page.locator('#new-project').click()
        expect(page.locator('#create-project-confirm')).to_have_text('Create project')
        page.locator('#new-project-name').fill('项目名称')
        page.locator('#create-project-confirm').click()
        page.wait_for_function('currentProject && !boardBusy && !loading')
        for width in (375, 1440):
            page.set_viewport_size({'width': width, 'height': 1000})
            check_picker_position()

        # Use strings that also exist in the translation table to catch accidental data translation.
        page.locator('[data-add="text"]').click()
        page.locator('#prop-text').fill('打印当前画板')
        page.locator('#prop-text').dispatch_event('change')
        page.locator('#doc-title').fill('画板名称')
        page.locator('#doc-title').dispatch_event('change')
        wait_workspace_saved(page)
        page.locator('#template-category').select_option('3D打印耗材')
        cards = page.locator('#templates .template-card[data-template-id]')
        expect(cards).to_have_count(7)
        assert not chinese.search(cards.first.locator('button').first.inner_text())
        expect(page.locator('[data-align="left"]')).to_have_attribute('aria-label', 'Align left')
        before = print_preview()
        expect(page.locator('#connection-label')).to_have_text('Connect printer')
        expect(page.locator('#preview-note')).to_contain_text('Print raster:')
        expect(page.locator('#print-dialog h2')).to_have_text('Artboard print preview')
        expect(page.locator('#print-model option:checked')).to_contain_text('Mijia')
        expect(page.locator('#export-png')).to_have_text('Export artboard as PNG')
        page.locator('[data-close="print-dialog"]').click()
        switch('zh-CN')
        expect(page.locator('#template-category')).to_have_value('3D打印耗材')
        expect(page.locator('#print-open')).to_contain_text('打印当前画板')
        assert before == print_preview(), 'Switching the interface language changed the actual label pixels'
        page.locator('[data-close="print-dialog"]').click()
        switch('en')
        expect(page.locator('#project-title')).to_have_value('项目名称')
        expect(page.locator('#doc-title')).to_have_value('画板名称')
        assert page.evaluate("canvas.getObjects().some(o => o.text === '打印当前画板')")
        wait_workspace_saved(page)
        page.locator('#project-home-open').click()
        card = page.locator('#project-list [data-project-action="open"]').first
        expect(card).to_contain_text('项目名称')
        switch('zh-CN')
        page.reload()
        ready()
        expect(page.locator('#new-project')).to_contain_text('新建项目')
        assert not errors and not device_calls, (errors, device_calls)
        browser.close()
    print('PASS: both language selectors, persistence, English controls and templates, unchanged project names and print pixels')


if __name__ == '__main__':
    main()
