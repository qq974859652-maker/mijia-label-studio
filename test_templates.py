"""Validate built-in templates without hardware. Run the app first.

python -B test_templates.py [--write-previews]
Only the image-processing API is real; all device APIs are intercepted.
"""
import argparse
import base64
import io
import json
import re
import sys
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright
from browser_test_helpers import enter_workspace

ROOT = Path(__file__).resolve().parent
AT = '2026-12-31T15:59:59.000Z'
LATER = '2026-12-31T16:00:01.000Z'


def decode(url):
    return Image.open(io.BytesIO(base64.b64decode(url.split(',', 1)[1]))).convert('RGB')


def contact_sheets(rows, folder):
    font = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 22)
    for start in range(0, len(rows), 8):
        group = rows[start:start+8]
        cell_width = max(row['image'].width * 2 for row in group) + 48
        cell_height = 282
        sheet = Image.new('RGB', (cell_width * 2, ((len(group)+1)//2) * cell_height), '#f0f1f3')
        draw = ImageDraw.Draw(sheet)
        for index, row in enumerate(group):
            x, y = (index % 2) * cell_width, (index // 2) * cell_height
            caption = f"{row['id']} | {row['name']} | {row['length']} x 15 mm（打印区 12 mm）"
            draw.text((x+18, y+12), caption, font=font, fill='#222222')
            image = row['image'].resize((row['image'].width * 2, 192), Image.Resampling.NEAREST)
            sheet.paste(image, (x+18, y+62))
        sheet.save(folder / f'templates-contact-{start//8+1}.png')


def filament_sheet(rows, folder):
    """Show actual binary print pixels with the unprinted 1.5 mm paper edges."""
    rows = [row for row in rows if row['id'].startswith('filament-')]
    assert len(rows) == 7
    font = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 22)
    small = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 17)
    cell_width = max(row['auto_width'] * 2 for row in rows) + 48
    cell_height = 324
    sheet = Image.new('RGB', (cell_width * 2, cell_height * ((len(rows)+1)//2)), '#f0f1f3')
    draw = ImageDraw.Draw(sheet)
    for index, row in enumerate(rows):
        x, y = (index % 2) * cell_width, (index // 2) * cell_height
        draw.text((x+18, y+10), f"{row['name']} · {row['auto_length']} × 15 mm", font=font, fill='#222222')
        draw.text((x+18, y+41), f"{row['id']} · 上下各 1.5 mm 纸边", font=small, fill='#59615b')
        paper = Image.new('RGB', (row['auto_width'], 120), 'white')
        paper.paste(row['image'], (0, 12))
        paper = paper.resize((paper.width * 2, 240), Image.Resampling.NEAREST)
        sheet.paste(paper, (x+18, y+72))
        draw.rectangle((x+17, y+71, x+18+paper.width, y+72+paper.height), outline='#c6cdc6')
    sheet.save(folder / 'filament-templates.png')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--url', default='http://127.0.0.1:8765/')
    parser.add_argument('--write-previews', action='store_true', help='Write actual monochrome card previews into static/template-previews')
    parser.add_argument('--preview-ids', nargs='+', help='Limit static preview writes to these template IDs')
    parser.add_argument('--decoder-dir', default=str(Path(tempfile.gettempdir()) / 'label-barcode-verification'))
    args = parser.parse_args()
    sys.path.insert(0, args.decoder_dir)
    import zxingcpp
    artifacts = ROOT / 'artifacts'
    artifacts.mkdir(exist_ok=True)
    preview_folder = ROOT / 'static' / 'template-previews'
    if args.write_previews:
        preview_folder.mkdir(exist_ok=True)
    rows, collisions = [], []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        context = browser.new_context(viewport={'width': 1440, 'height': 1000})
        page = context.new_page()
        errors, unexpected = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('dialog', lambda dialog: dialog.accept())

        def api(route):
            path = route.request.url.split('/api/')[-1]
            if path == 'preview':
                route.continue_()
            elif path == 'status':
                route.fulfill(json={'connected': False, 'job': {'state': 'idle'}})
            else:
                unexpected.append(path)
                route.abort()

        page.route('**/api/**', api)
        page.goto(args.url)
        enter_workspace(page)
        page.wait_for_function('typeof BUILTIN_TEMPLATES !== "undefined" && !loading')
        meta = page.evaluate('BUILTIN_TEMPLATES')
        assert len(meta) == 28 and len({t['id'] for t in meta}) == 28
        assert not args.preview_ids or set(args.preview_ids) <= {t['id'] for t in meta}, 'Unknown preview template IDs'
        filament = [t for t in meta if t['id'].startswith('filament-')]
        assert len(filament) == 7 and all(t['category'] == '3D打印耗材' for t in filament)
        # A user-saved template must survive all built-in selection and filtering.
        page.evaluate('''at=>{const doc=createTemplateDocument('storage',new Date(at));doc.name='我的保留模板';
          localStorage.setItem('label-studio-templates',JSON.stringify([{id:'user-sentinel',name:doc.name,length:doc.length,document:doc}]));renderTemplates();}''', AT)
        saved = page.evaluate("localStorage.getItem('label-studio-templates')")
        for template in meta:
            result = page.evaluate('''async ({id,at,later})=>{
              const before=JSON.stringify(documentData()),doc=createTemplateDocument(id,new Date(at));
              validateDocument(doc);const noMutation=before===JSON.stringify(documentData());
              const frozen=JSON.stringify(doc),frame=await renderLabel(doc,new Date(at));
              const dynamic=hasTimeModules(doc.canvas.objects);
              const laterImage=dynamic?(await renderLabel(doc,new Date(later))).image:null;
              const raw=await rotatePNG(frame.image,true);
              const mono=await api('/preview',{image:raw,copies:1,threshold:160,dither:false,offset_x:0,offset_y:0});
              const preview=await rotatePNG(mono.image,false);
              await loadDocument(doc);const restored=documentData();
              const leaves=[];function visit(objects){for(const o of objects){if(o.type==='group'){visit(o.getObjects());continue;}
                if(isText(o)||o.type==='line'){const b=o.getBoundingRect(true,true);leaves.push({type:o.type,text:o.text||'LINE',...b});}}}
              visit(canvas.getObjects());
              const pairs=[];for(let i=0;i<leaves.length;i++)for(let j=i+1;j<leaves.length;j++){
                const a=leaves[i],b=leaves[j];if(a.type==='line'&&b.type==='line')continue;
                const w=Math.min(a.left+a.width,b.left+b.width)-Math.max(a.left,b.left);
                const h=Math.min(a.top+a.height,b.top+b.height)-Math.max(a.top,b.top);
                if(w>1&&h>1)pairs.push({a,b,overlap:[w,h]});}
              return {doc,noMutation,unchanged:frozen===JSON.stringify(doc),overflow:frame.overflow,
                image:frame.image,preview,dynamic,changed:frame.image!==laterImage,
                restoredDynamic:hasTimeModules(restored.canvas.objects),pairs,filamentIssues:frame.filamentIssues||[]};
            }''', {'id': template['id'], 'at': AT, 'later': LATER})
            tid = template['id']
            assert result['noMutation'] and result['unchanged'], f'{tid}: generator/render mutated the canvas/template: noMutation={result["noMutation"]}, unchanged={result["unchanged"]}'
            assert not result['overflow'], f'{tid}: content exceeds label bounds'
            assert result['dynamic'] == bool(template.get('dynamic')), f'{tid}: incorrect dynamic metadata'
            if result['dynamic']:
                assert result['changed'] and result['restoredDynamic'], f'{tid}: dynamic time stopped updating after save/load'
            if tid.startswith('filament-'):
                text_objects = [o for o in result['doc']['canvas']['objects'] if o['type'] in ('i-text', 'text', 'textbox')]
                required = {'耗材类型', '耗材颜色', '耗材品牌', '净重', '购入价', '购买平台'}
                field_objects = [o for o in text_objects if o.get('labelName') in required]
                fields = {o['labelName']: o for o in field_objects}
                assert len(field_objects) == 6 and set(fields) == required, f'{tid}: six independent editable fields required'
                assert not result['dynamic'] and not result['restoredDynamic'], f'{tid}: unexpected dynamic time'
                assert all(o.get('text', '').strip() and o.get('editable', True) for o in text_objects), f'{tid}: empty or noneditable field'
                barcodes = [o for o in result['doc']['canvas']['objects'] if o.get('filamentBarcode')]
                assert len(barcodes) == 1, f'{tid}: one independently editable barcode slot required'
                assert len({o.get('filamentId') for o in field_objects + barcodes}) == 1 and barcodes[0].get('filamentId'), f'{tid}: fields and code are not associated'
                if tid == 'filament-bambu-reference':
                    assert fields['购买平台']['text'] == '待填' and '待填' in fields['购入价']['text'], 'Official sample must not invent price/platform'
                    assert barcodes[0]['filamentBarcode']['ean'] == '6975337031024' and not result['filamentIssues'], 'Official reference barcode is not usable'
                else:
                    assert re.fullmatch(r'[A-Z]{2,4}', fields['购买平台']['text']), f'{tid}: platform must be a plain 2-4 letter code'
                    assert barcodes[0]['filamentBarcode']['ean'] == '' and not result['filamentIssues'], f'{tid}: unconfirmed labels must use printable information QR instead of a product EAN'
                secondary_size = max(o['fontSize'] for name, o in fields.items() if name not in {'耗材类型', '耗材颜色'})
                assert fields['耗材类型']['fontSize'] >= 22 and fields['耗材颜色']['fontSize'] >= 18, f'{tid}: type/color text too small'
                assert all(fields[name]['fontSize'] >= secondary_size + 2 for name in ('耗材类型', '耗材颜色')), f'{tid}: type/color must stand out from secondary fields'
            image = decode(result['preview'])
            assert image.size == (round(template['length'] * 8), 96), f'{tid}: wrong print dimensions'
            histogram = image.convert('L').histogram()
            colors = {value for value, count in enumerate(histogram) if count}
            assert colors == {0, 255}, f'{tid}: empty or nonbinary print output'
            assert histogram[0] > 30, f'{tid}: blank label'
            if tid.startswith('filament-'):
                codes = [code.text for code in zxingcpp.read_barcodes(image) if code.valid]
                expected = '6975337031024' if tid == 'filament-bambu-reference' else '\n'.join(
                    fields[name]['text'].strip() for name in ('耗材类型','耗材颜色','耗材品牌','净重','购入价','购买平台'))
                assert codes == [expected], f'{tid}: final binary label does not independently decode to all six visible fields: {codes}'
            image.save(artifacts / f'template-{tid}.png')
            if args.write_previews and (not args.preview_ids or tid in args.preview_ids):
                image.save(preview_folder / f'{tid}.png')
            rows.append({**template, 'image': image})
            if result['pairs']:
                collisions.append({'id': tid, 'pairs': result['pairs']})
        # Exercise the real card entry point and verify the newly generated previews.
        page.evaluate('renderTemplates()')
        for template in meta:
            card = page.locator(f'#templates .template-card[data-template-id="{template["id"]}"]')
            card.scroll_into_view_if_needed()
            size = card.locator('img').evaluate('async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight];}')
            assert size == [round(template['length'] * 8), 96]
            card.locator('button').first.click()
            page.wait_for_function('!loading&&!boardBusy')
            loaded = page.evaluate('documentData()')
            assert loaded['name'] == template['name'] and loaded['lengthMode'] == 'auto'
            assert loaded['padding'] == 2 and loaded['length'] == page.evaluate('autoLabelLength(canvas.getObjects(), 2)')
            assert 10 <= loaded['length'] <= 150 and float(loaded['length'] * 8).is_integer()
            if template['id'].startswith('filament-'):
                row = next(row for row in rows if row['id'] == template['id'])
                row.update(auto_length=loaded['length'], auto_width=round(loaded['length'] * 8))
                actual = page.evaluate('async ()=>{const frame=await renderLabel();const image=await imageLoaded(frame.image);return {width:image.width,height:image.height,overflow:frame.overflow};}')
                assert actual == {'width': row['auto_width'], 'height': 96, 'overflow': False}, f'{template["id"]}: auto-sized output is clipped or incorrectly sized'
        assert page.evaluate("localStorage.getItem('label-studio-templates')") == saved, 'Built-ins overwrote user templates'
        page.locator('#template-search').fill('')
        page.locator('#template-category').select_option('all')
        assert page.locator('#templates .template-card').count() == 29
        for category in sorted({t['category'] for t in meta}):
            page.locator('#template-category').select_option(category)
            expected = [t['id'] for t in meta if t['category'] == category]
            actual = page.locator('#templates .template-card').evaluate_all('(cards)=>cards.map(c=>c.dataset.templateId)')
            assert sorted(actual) == sorted(expected), f'Category mismatch: {category}'
        page.locator('#template-category').select_option('我的模板')
        assert page.locator('#templates .template-card').count() == 1
        page.locator('#template-category').select_option('all')
        query = next(t['name'][:2] for t in meta if t.get('dynamic'))
        page.locator('#template-search').fill(query)
        expected = [t['id'] for t in meta if query.lower() in ' '.join(str(t.get(k,'')) for k in ['name','category','caption','description']).lower()]
        actual = page.locator('#templates .template-card').evaluate_all('(cards)=>cards.map(c=>c.dataset.templateId)')
        assert sorted(actual) == sorted(expected), 'Search results mismatch real cards'
        assert not errors, '\n'.join(errors)
        assert not unexpected, f'Unexpected device endpoints: {unexpected}'
        browser.close()
    contact_sheets(rows, artifacts)
    filament_sheet(rows, artifacts)
    (artifacts / 'template-collision-review.json').write_text(json.dumps(collisions, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f'PASS: {len(rows)} templates validated, rendered, loaded and filtered; user templates preserved; no hardware accessed')
    print(f'Visual review: {len(collisions)} templates have overlapping text/line bounding boxes; see template-collision-review.json and templates-contact-*.png')


if __name__ == '__main__':
    main()
