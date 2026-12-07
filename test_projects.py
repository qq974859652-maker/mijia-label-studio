"""Project homepage and multi-artboard acceptance, using fresh browser storage only."""
import argparse
import base64
import io
import json
from pathlib import Path
from urllib.parse import urlparse
from PIL import Image
from playwright.sync_api import sync_playwright
from browser_test_helpers import wait_workspace_saved

ROOT = Path(__file__).resolve().parent
LEGACY = {'format':'mijia-label-studio','version':1,'name':'旧草稿验收','length':45,
          'canvas':{'background':'#ffffff','objects':[{'type':'i-text','left':16,'top':20,'text':'旧草稿原文 ABC',
              'fontFamily':'LabelSans','fontSize':24,'fill':'#111111','strokeWidth':0}]}}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--url', default='http://127.0.0.1:8877/')
    args = parser.parse_args()
    parsed = urlparse(args.url)
    origin = f'{parsed.scheme}://{parsed.netloc}'
    raw_legacy = json.dumps(LEGACY, ensure_ascii=False, indent=3)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        context = browser.new_context(viewport={'width':1800,'height':1200}, storage_state={'cookies':[], 'origins':[
            {'origin':origin,'localStorage':[{'name':'label-studio-draft','value':raw_legacy}]}]})
        page = context.new_page()
        errors, forbidden, sent = [], [], []
        dialogs = {'prompt':None,'cancel':False}
        page.on('pageerror', lambda error: errors.append(str(error)))

        def dialog(dialog):
            if dialog.type == 'prompt':
                dialog.accept(dialogs['prompt'] if dialogs['prompt'] is not None else dialog.default_value)
                dialogs['prompt'] = None
            elif dialogs['cancel'] and dialog.type == 'confirm':
                dialogs['cancel'] = False
                dialog.dismiss()
            else:
                dialog.accept()

        def api(route):
            path = route.request.url.split('/api/')[-1]
            if path == 'preview':
                route.continue_()
            elif path == 'status':
                route.fulfill(json={'connected':True,'name':'TEST ONLY','job':{'state':'idle'}})
            elif path == 'print':
                sent.append(route.request.post_data_json)
                route.fulfill(json={'job':{'state':'success','message':'MOCK completion'}})
            else:
                forbidden.append(path)
                route.abort()

        page.on('dialog', dialog)
        page.route('**/api/**', api)

        def ready():
            page.wait_for_function('typeof editorInitialized!=="undefined"&&editorInitialized&&projectReady', timeout=65000)

        def boards():
            return page.evaluate('currentProject.boards.map(b=>({id:b.id,name:b.name,document:b.document}))')

        def active_id():
            return page.evaluate('currentProject.activeBoardId')

        def activate(board_id):
            page.locator(f'#artboards > [data-board-id="{board_id}"] [data-board-action="activate"]').click()
            page.wait_for_function('id=>!boardBusy&&!loading&&currentProject.activeBoardId===id', arg=board_id)

        def home():
            wait_workspace_saved(page)
            page.locator('#project-home-open').click()
            page.wait_for_function('!currentProject&&!boardBusy')
            assert page.locator('#project-home').is_visible()

        def open_project(project_id):
            page.locator(f'#project-list [data-project-id="{project_id}"] [data-project-action="open"]').click()
            page.wait_for_function('id=>currentProject?.id===id&&!boardBusy&&!loading', arg=project_id)

        def create(name):
            page.locator('#new-project').click()
            page.locator('#new-project-name').fill(name)
            page.locator('#create-project-confirm').click()
            page.wait_for_function('name=>currentProject?.name===name&&!boardBusy&&!loading', arg=name)
            return page.evaluate('currentProject.id')

        def set_text(text, add=False):
            if add:
                page.locator('[data-add="text"]').click()
            else:
                page.evaluate('()=>{canvas.setActiveObject(canvas.getObjects().filter(isText).at(-1));update();}')
            page.locator('#prop-text').fill(text)
            page.locator('#prop-text').dispatch_event('change')

        def set_board(name, text, length):
            page.locator('#doc-title').fill(name)
            page.locator('#doc-title').dispatch_event('change')
            set_text(text, add=True)
            page.locator('#auto-length').uncheck()
            page.locator('#label-length').fill(str(length))
            page.locator('#label-length').dispatch_event('change')

        def assert_strip_layout(expected_lengths, expected_zoom):
            state = page.locator('#artboards > [data-board-id]').evaluate_all('''cards=>({zoom,
              cards:cards.map(card=>{
                const rect=element=>{const b=element.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height};};
                return {id:card.dataset.boardId,card:rect(card),
                  paper:rect(card.querySelector('#paper,.artboard-preview-paper')),
                  print:rect(card.querySelector('canvas.lower-canvas,.artboard-preview-paper img'))};
              })})''')
            assert state['zoom'] == expected_zoom, state
            rows = state['cards']
            assert {row['id'] for row in rows} == set(expected_lengths), state
            for index, row in enumerate(rows):
                expected_width = round(expected_lengths[row['id']] * 8 * expected_zoom)
                assert abs(row['paper']['width'] - expected_width) <= 1, row
                assert abs(row['paper']['height'] - 120 * expected_zoom) <= 1, row
                assert abs(row['print']['height'] - 96 * expected_zoom) <= 1, row
                assert abs(row['print']['width'] - expected_width) <= 1, row
                assert abs(row['paper']['x'] - rows[0]['paper']['x']) <= 1, state
                assert abs(row['card']['x'] - rows[0]['card']['x']) <= 1, state
                if index:
                    previous = rows[index - 1]['card']
                    assert row['card']['y'] >= previous['y'] + previous['height'], state

        def read_database(project_id):
            return page.evaluate('''id=>new Promise((resolve,reject)=>{
              const opening=indexedDB.open('label-studio-projects',1);
              opening.onerror=()=>reject(opening.error);opening.onsuccess=()=>{
                const db=opening.result,tx=db.transaction('projects','readonly'),request=tx.objectStore('projects').get(id);
                request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);tx.oncomplete=()=>db.close();
              };
            })''', project_id)

        page.goto(args.url)
        ready()
        assert page.locator('#project-home').is_visible() and page.locator('#editor-shell').is_hidden()
        assert page.evaluate('currentProject===null')
        migrated = read_database('legacy-draft-v1')
        assert migrated['name'] == LEGACY['name'] + '（迁移）' and len(migrated['boards']) == 1
        assert migrated['boards'][0]['document']['canvas']['objects'][0]['text'] == '旧草稿原文 ABC'
        assert page.evaluate("localStorage.getItem('label-studio-draft')") == raw_legacy
        page.reload()
        ready()
        assert page.locator('#project-home').is_visible()
        assert len(page.evaluate('listProjectRecords()')) == 1, 'Legacy migration duplicated a project'
        assert page.evaluate("localStorage.getItem('label-studio-draft')") == raw_legacy
        open_project('legacy-draft-v1')
        assert page.evaluate('lengthMM') == 45 and page.evaluate('canvas.getObjects()[0].text') == '旧草稿原文 ABC'
        home()

        project_id = create('多画板验收')
        assert len(boards()) == 1
        set_board('A 标签','BOARD-A',50)
        a = active_id()
        a_doc = page.evaluate('documentData()')
        # A template card adds another board and preserves the first board exactly.
        page.locator('#templates .template-card[data-template-id="storage"] > button').first.click()
        page.wait_for_function('!boardBusy&&!loading&&currentProject.boards.length===2')
        b = active_id()
        assert b != a and next(board['document'] for board in boards() if board['id'] == a) == a_doc
        set_board('B 标签','BOARD-B',70)
        page.locator('#new-doc').click()
        page.wait_for_function('!boardBusy&&!loading&&currentProject.boards.length===3')
        c = active_id()
        set_board('C 标签','BOARD-C',30)
        visible = page.locator('#artboards > [data-board-id]').evaluate_all('cards=>cards.map(card=>({visible:!!(card.offsetWidth&&card.offsetHeight),drawing:!!card.querySelector("canvas,img")}))')
        assert len(visible) == 3 and all(v['visible'] and v['drawing'] for v in visible), visible
        # Every board retains its full strip proportions at one workspace zoom.
        strip_lengths = {a:50,b:70,c:30}
        page.evaluate('setZoom(1.25)')
        assert_strip_layout(strip_lengths, 1.25)
        for board_id, expected_length in strip_lengths.items():
            activate(board_id)
            assert page.evaluate('lengthMM') == expected_length
            assert_strip_layout(strip_lengths, 1.25)
        page.locator('#zoom-in').click()
        assert_strip_layout(strip_lengths, 1.5)
        wait_workspace_saved(page)
        old_identity = page.evaluate('({project:currentProject.id,board:activeBoardId,selected:currentProject.activeBoardId,doc:documentData()})')
        old_record, old_migration = read_database(project_id), read_database('legacy-draft-v1')
        page.evaluate("()=>{window.__realLabelLoader=loadDocument;loadDocument=async()=>{throw Error('SIMULATED load rejection');};}")
        page.locator(f'#artboards > [data-board-id="{b}"] [data-board-action="activate"]').click()
        page.wait_for_function("!boardBusy&&document.getElementById('toast').textContent.includes('SIMULATED load rejection')")
        assert page.evaluate('({project:currentProject.id,board:activeBoardId,selected:currentProject.activeBoardId,doc:documentData()})') == old_identity, 'Failed board load changed canvas/active identity'
        rejected = page.evaluate("async()=>{try{await openProject('legacy-draft-v1');return false;}catch{return true;}}")
        assert rejected and page.evaluate('({project:currentProject.id,board:activeBoardId,selected:currentProject.activeBoardId,doc:documentData()})') == old_identity, 'Failed project load changed canvas/active identity'
        assert read_database(project_id) == old_record and read_database('legacy-draft-v1') == old_migration, 'Load failure wrote canvas into another record'
        page.evaluate('()=>{loadDocument=window.__realLabelLoader;}')
        page.evaluate("updateConnection({connected:false,job:{state:'idle'}})")
        page.screenshot(path=str(ROOT / 'artifacts' / 'projects-three-artboards.png'), full_page=True)
        activate(a);assert page.evaluate('lengthMM') == 50
        set_text('BOARD-A-EDIT')
        activate(b);assert page.evaluate('lengthMM') == 70
        set_text('BOARD-B-EDIT')
        page.locator('#undo').click()
        page.wait_for_function("!loading&&canvas.getObjects().some(o=>o.text==='BOARD-B')")
        activate(a)
        assert page.evaluate("canvas.getObjects().some(o=>o.text==='BOARD-A-EDIT')")
        page.locator('#undo').click()
        page.wait_for_function("!loading&&canvas.getObjects().some(o=>o.text==='BOARD-A')")
        # Clicking another board or Undo must first commit an active canvas text edit.
        set_text('START')
        page.evaluate('()=>{canvas.getActiveObject().enterEditing();}')
        page.keyboard.press('Control+A');page.keyboard.insert_text('CHANGED')
        assert page.evaluate('canvas.getActiveObject().isEditing')
        activate(b);activate(a)
        assert page.evaluate("canvas.getObjects().some(o=>o.text==='CHANGED')")
        page.locator('#undo').click()
        page.wait_for_function("!loading&&canvas.getObjects().some(o=>o.text==='START')")
        page.locator('#redo').click()
        page.wait_for_function("!loading&&canvas.getObjects().some(o=>o.text==='CHANGED')")
        page.evaluate('()=>{canvas.setActiveObject(canvas.getObjects().find(o=>o.text===\'CHANGED\'));canvas.getActiveObject().enterEditing();}')
        page.keyboard.press('Control+A');page.keyboard.insert_text('IMMEDIATE-UNDO')
        page.locator('#undo').click()
        page.wait_for_function("!loading&&canvas.getObjects().some(o=>o.text==='CHANGED')")
        page.locator('#redo').click()
        page.wait_for_function("!loading&&canvas.getObjects().some(o=>o.text==='IMMEDIATE-UNDO')")
        activate(c)
        assert page.evaluate('lengthMM') == 30 and page.evaluate("canvas.getObjects().some(o=>o.text==='BOARD-C')")
        dialogs['prompt'] = 'C 菜单改名'
        page.locator(f'#artboards > [data-board-id="{c}"] [data-board-action="rename"]').click()
        assert page.evaluate('documentData().name') == 'C 菜单改名'
        wait_workspace_saved(page)
        before_reload = boards()
        page.reload();ready()
        assert page.locator('#project-home').is_visible(), 'Reload bypassed the default project homepage'
        open_project(project_id)
        assert boards() == before_reload

        # Board copy/delete uses the real controls; deleting the final board is refused.
        page.locator(f'#artboards > [data-board-id="{c}"] [data-board-action="duplicate"]').click()
        page.wait_for_function('!boardBusy&&currentProject.boards.length===4')
        copied_board = active_id()
        assert copied_board not in {a,b,c} and page.evaluate("canvas.getObjects().some(o=>o.text==='BOARD-C')")
        page.locator(f'#artboards > [data-board-id="{copied_board}"] [data-board-action="delete"]').click()
        page.wait_for_function('!boardBusy&&currentProject.boards.length===3')
        assert {board['id'] for board in boards()} == {a,b,c}

        # Single-label import appends, while a project export includes every board.
        prior = boards()
        page.locator('#json-file').set_input_files({'name':'legacy-label.json','mimeType':'application/json','buffer':raw_legacy.encode()})
        page.wait_for_function('!boardBusy&&currentProject.boards.length===4')
        assert boards()[:3] == prior
        with page.expect_download() as download:
            page.locator('#export-project').click()
        exported = json.loads(Path(download.value.path()).read_text('utf-8'))
        assert exported['format'] == 'mijia-label-project' and len(exported['boards']) == 4
        assert [board['document'] for board in exported['boards']] == [board['document'] for board in boards()]
        before_cancel = page.evaluate('JSON.stringify(currentProject)')
        with page.expect_file_chooser() as chooser:
            page.locator('#import-json').click()
        chooser.value.set_files([])
        assert page.evaluate('JSON.stringify(currentProject)') == before_cancel
        bad = json.loads(json.dumps(exported));bad['boards'][-1]['document'] = {'bad':True}
        page.locator('#json-file').set_input_files({'name':'damaged-project.json','mimeType':'application/json','buffer':json.dumps(bad).encode()})
        page.wait_for_function("(document.getElementById('project-error').textContent+document.getElementById('toast').textContent).includes('模板文件')")
        assert page.evaluate('JSON.stringify(currentProject)') == before_cancel, 'Invalid import partially changed the project'
        home()
        records_before_import = page.evaluate('listProjectRecords()')
        page.locator('#project-file').set_input_files({'name':'roundtrip-project.json','mimeType':'application/json','buffer':json.dumps(exported).encode()})
        page.wait_for_function('id=>currentProject&&currentProject.id!==id&&!boardBusy', arg=project_id)
        assert len(page.evaluate('listProjectRecords()')) == len(records_before_import)+1
        assert [board['document'] for board in boards()] == [board['document'] for board in exported['boards']]
        home()

        # Rename/copy/reopen projects and confirm copying never aliases the original.
        dialogs['prompt'] = '重命名后的项目'
        page.locator(f'#project-list [data-project-id="{project_id}"] [data-project-action="rename"]').click()
        page.wait_for_function('id=>readProjectRecord(id).then(p=>p.name==="重命名后的项目")', arg=project_id)
        original = read_database(project_id)
        prior_ids = {record['id'] for record in page.evaluate('listProjectRecords()')}
        page.locator(f'#project-list [data-project-id="{project_id}"] [data-project-action="copy"]').click()
        page.wait_for_function('n=>listProjectRecords().then(rows=>rows.length===n+1)', arg=len(prior_ids))
        copies = [record for record in page.evaluate('listProjectRecords()') if record['id'] not in prior_ids]
        assert len(copies) == 1
        copy_id = copies[0]['id']
        if page.evaluate('!!currentProject'):
            home()
        open_project(copy_id)
        set_text('仅修改项目副本')
        wait_workspace_saved(page)
        assert read_database(project_id) == original, 'Project copy modified its source record'
        home()
        page.evaluate("updateConnection({connected:false,job:{state:'idle'}})")
        page.screenshot(path=str(ROOT / 'artifacts' / 'projects-home.png'), full_page=True)
        open_project(project_id)
        activate(b)
        expected = page.evaluate('async()=>rotatePNG(await horizontalPNG(),true)')
        page.locator('#print-open').click()
        page.wait_for_function('previewReady&&!printing')
        page.locator('#print-copies').fill('1')
        page.locator('#print-submit').click()
        page.wait_for_function('!printing')
        assert len(sent) == 1 and sent[0]['image'] == expected, 'Printing included an inactive board'
        image = Image.open(io.BytesIO(base64.b64decode(sent[0]['image'].split(',',1)[1])))
        assert image.size == (96,560), image.size
        page.locator('[data-close="print-dialog"]').click()
        home()

        last_project = create('最后一张画板')
        last_board = active_id()
        last_delete = page.locator(f'#artboards > [data-board-id="{last_board}"] [data-board-action="delete"]')
        if not last_delete.is_disabled():
            last_delete.click()
        assert len(boards()) == 1 and active_id() == last_board
        set_text('数据库原文', add=True)
        wait_workspace_saved(page)
        persisted = read_database(last_project)
        page.evaluate("()=>{window.__realProjectWriter=writeProjectRecord;writeProjectRecord=async()=>{throw new DOMException('模拟容量不足','QuotaExceededError');};}")
        set_text('等待重试的修改')
        page.wait_for_function("document.getElementById('project-save-error').textContent.length>0")
        assert read_database(last_project) == persisted, 'Failed save damaged the previous database record'
        page.evaluate('()=>{writeProjectRecord=window.__realProjectWriter;}')
        page.locator('#project-save-retry').click()
        wait_workspace_saved(page)
        recovered = read_database(last_project)
        assert any(o.get('text') == '等待重试的修改' for o in recovered['boards'][0]['document']['canvas']['objects'])
        assert page.evaluate("localStorage.getItem('label-studio-draft')") == raw_legacy, 'Legacy source bytes were overwritten'
        assert not errors and not forbidden, {'errors':errors,'forbidden':forbidden}
        browser.close()
    print('PASS: default homepage, one-time migration, project CRUD/copy/reopen, three full-width strips in one column at shared zoom, isolated undo/lengths, template append, board copy/delete guard, atomic import/export, failed-save recovery, and active-board-only mocked printing')


if __name__ == '__main__':
    main()
