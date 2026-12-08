# Label Studio · Bluetooth label printer editor

[简体中文](README.md) · English

Label Studio is an open-source Windows editor for **Bluetooth label printers**. Lay out a label at its actual size, work on several artboards in one project, and check the monochrome preview before you print.

It supports 15 mm continuous tape on the Mijia MJBQDYJ1-WC and includes an adapter for 15 × 50 mm gap labels on the original NIIMBOT D110. Once installed, it works offline.

I use a Mijia printer and keep the project on a NAS so I can open it from different PCs. You can also keep the whole folder on one computer. For details of what has been tested on each model, see [Printers and label stock](#printers-and-label-stock).

**For 3D printing**, the seven filament templates cover spools, resealable bags, bins and color swatches. Pick a material, look up a brand's English color name, and enter the brand, net weight, purchase price and marketplace. When you split a spool, label the smaller portion with its own details. A phone camera can read them back from the generated QR code. To reproduce the original product barcode, enter or reuse a verified package EAN-13.

![Filament label showing the material, bilingual color name, brand, net weight, price, marketplace and information QR code](docs/images/en/filament-label.png)

Scan the QR code in the screenshot to read the six sample fields.

## Getting started

1. On Windows 10 or 11 (x64), install [64-bit Python 3.12](https://www.python.org/downloads/windows/). Download the source from GitHub and extract the **entire folder**.
2. Double-click **启动标签工坊.cmd** inside that folder. The first launch downloads the dependencies and opens <http://127.0.0.1:8765/>. You can edit and print offline on subsequent launches.
3. Choose **English** in the top-right corner of the project home or editor. The browser remembers the setting. You can switch languages while editing the same artboard. Your label text, project names and QR payloads keep their original content.

**Starting from a NAS.** Open the shared folder in File Explorer on each PC and double-click the same launcher. A UNC network path works without a mapped drive letter. Keep all project files together. Each PC runs the service at its own loopback address (`127.0.0.1`), so only browsers on that PC can reach it. Printing uses that PC’s Bluetooth adapter. Keep the printer near the PC doing the printing.

**Portable builds.** If the folder contains both `runtime-win64.zip` and `runtime-win64.sha256`, the launcher verifies and extracts the runtime. A separate Python installation is unnecessary for this build. Both launch modes cache the application in `%LOCALAPPDATA%\MijiaLabelStudio`, so read access to the share is sufficient. Later launches reuse the cached environment. Refresh the page for interface updates. If the backend or runtime changes, exit the old background service and launch again.

**Moving your work between computers.** Projects are stored in the current browser's IndexedDB. Projects, personal templates and layer presets belong to that browser, even when the program files are on a NAS. Export the project JSON and the preset library backup to the share, then import them on the other PC.

**Running from source.** With the dependencies from `requirements.txt` installed in a compatible Python environment, run `python -B server.py`. To build the portable runtime, run `python build_runtime.py` with 64-bit Python 3.12 on Windows. If the default package index is slow, the builder accepts `--index-url https://pypi.tuna.tsinghua.edu.cn/simple`. It packages the local interpreter, standard library, dependencies and their licenses, sets up isolated import paths, and verifies native dependencies and the offline protocol. Distribute the runtime ZIP and its matching SHA-256 file together.

## Projects and artboards

The project home shows a preview, name and artboard count for each project, ordered by the last edit. Choose **Resume latest project**, open another recent project, or choose **+ New project**. You can rename, duplicate, delete or export a project. On first use after upgrading, the editor migrates an older single-label draft into a project and keeps the original draft. If migration fails or the old draft is damaged, it reports the error and preserves the saved data.

![Label Printer Project Management home with recent projects, artboard previews, and the New project button](docs/images/en/projects.png)

Artboards are stacked vertically like strips of tape, aligned on the left and shown at the same zoom. Each keeps its own label length. **Fit** sizes the workspace around the longest artboard. Click an artboard to edit it, use **+ Blank artboard** to start another label, or choose a built-in or saved template to append a new artboard. You can name, duplicate or delete each artboard. Each has its own length settings, layers and undo history for the current session. The project and its artboards have separate names.

![Two label artboards of different lengths stacked in one project, with the active artboard open for editing](docs/images/en/artboards.png)

Edits save automatically. Switching artboards or returning to the project home waits for the save to finish. If saving fails, the editor keeps the current work open and reports the problem. The home records the last edit to each project. Undo history lasts for the editing session. Exporting a project includes all its artboards. You can import an older single-label JSON file as a new artboard or save just the active artboard as a template.

**Properties, alignment, layers, PNG export and printing apply to the active artboard.** A multi-copy job prints several copies of that artboard. The other previews help you compare and switch designs. Print preview always renders the active artboard at full resolution.

## Editing and saving

- The font menu includes five bundled families. **Source Han Sans** has regular and bold faces and is the default for new text, time fields and built-in templates. **JetBrains Mono** lines up numbers and prices, with Source Han Sans for Chinese characters. **Source Han Serif Medium**, **LXGW WenKai** and **Resource Han Rounded Medium** offer serif, handwritten and rounded styles.
- The six complete font files in `static/fonts` total about 49 MiB. Launching from a NAS copies them into the local cache, so the same glyphs are available offline on another computer.
- The editor loads fonts before measuring text, sizing the canvas, placing presets or rendering a print. If a file is missing or fails to load, editing and printing pause and the draft is preserved. Choose **Retry loading fonts** after restoring the file. Older drafts and imports keep their original system font names, such as Microsoft YaHei or Arial. The editor flags these fonts so you can choose a bundled font for use on another computer. Rare characters and symbols depend on the font's glyph coverage.
- The canvas and print preview show the full **15 mm tape width**. The center **12 mm (96 dots)** is printable, leaving roughly 1.5 mm above and below. The ruler and Y position start at the top edge of the tape. Older templates retain their internal print coordinates.
- New labels and built-in templates use **Auto length**. The label stretches or shrinks to the rightmost object plus the **Right margin**, within 10–150 mm. Text size, spacing, origin and left margin stay fixed. Turn off Auto length to enter a fixed length. Older fixed-length designs keep their length until you enable this option. Labels with time fields recalculate their length after the time updates for each copy.
- Add text, PNG/JPEG/WebP images, rectangles, circles, lines and QR codes. Double-click text to edit it.
- Drag across empty canvas to select several objects or hold Shift to add to a selection. Align them left, center or right horizontally, or top, middle or bottom vertically. You can also distribute them evenly, group or ungroup them, change their stacking order or lock a layer.
- Enter positions, dimensions and font sizes in millimeters in the properties panel. Width and height describe the object's own dimensions after rotation. The editor warns when content extends outside the printable area and clips it on output.
- Use Ctrl+Z to undo, Ctrl+Shift+Z or Ctrl+Y to redo, Ctrl+C/V to copy and paste, Ctrl+D to duplicate, Ctrl+A to select all and Delete to remove the selection. An arrow key moves the selection by one print dot. Shift+arrow moves it by 1 mm.
- Zoom with the zoom buttons or Ctrl+mouse wheel. Hold Space and drag to pan. Choose **Fit** to fit the workspace to the window.
- Projects save automatically in the current browser. **Export the project JSON** to back up all its artboards or resume work in another browser. Clearing the browser's data removes locally stored projects, templates and presets.
- Search the 28 editable built-in templates by name or purpose. Categories include **3D printing filament**, **Storage**, **Cables and networking**, **Dates and records**, **Equipment** and **Everyday labels**. **My templates** holds your saved designs. Each card previews its actual monochrome layout.
- The seven filament templates are **Spool label**, **Large-print spool**, **Filament bag**, **Filament bin index**, **Rewound spool**, **Filament swatch** and **Bambu Lab package reference**. The last one is based on a photographed package. The layouts emphasize material type and color first, then brand, net weight and purchase price, and finally the marketplace abbreviation. Each of these six fields is a separate text layer. Printed color names make the labels useful on monochrome tape. Replace the examples in the first six templates with your own spool details.
- Select the **Material type** layer on the canvas or in the layer list to choose a material, search for one or enter a custom name. The editor fits the selection to the allocated width. You can undo the change or reopen the picker from the properties panel. Unlock a locked layer before editing it.

  ![The material picker shows PETG, high-speed PETG HF and carbon-fiber PETG-CF when you search for PETG](docs/images/en/filament-materials.png)

- Color lookup works offline. Enter the brand and material, then select the **Color** layer. Search **Find filament color** in English or Chinese, or type Chinese in **Text content** and finish editing to add the English name. For example, 奶油白 maps to *Milky White* for eSUN and *Cream White* for SUNLU. A narrow label wraps the name when possible. If space runs out, the editor shows the translation so you can choose a template with a wider color field. The information QR code keeps the full color name.
- The dictionary includes manufacturers' bilingual names and Chinese search terms for English-only charts. Bambu Lab entries match the brand, material series and color code. Descriptive combinations such as 丝绸金 (silk gold), 哑光蓝 (matte blue) and 红蓝渐变 (red–blue gradient) also work. Enter `Chinese / English` yourself for new or unlisted trade names. Source references are included in `static/colors*.js`. [Bambu Lab color codes](https://github.com/bambulab/BambuStudio/blob/19843bf27197d55fb571e419aa58a29b60bab535/resources/profiles/BBL/filament/filaments_color_codes.json) · [eSUN PLA+](https://www.esunchina.net/pla-refilament-product/) · [SUNLU color chart](https://www.sunlu.com/zh-cn/products/225) · [Polymaker bilingual chart](https://polymaker.com.cn/wp-content/uploads/BROCHURE-2024-CN-V1-20240507-2.pdf#page=28)
- The December 7, 2026 dictionary covers published FDM filament catalogs from 21 brands, with 1,173 brand or series mappings. Including generic names and search aliases, it recognizes 882 Chinese spellings, or 850 when variants ending in 色 (“color”) are merged. Automatically composed descriptions are counted separately. Coverage includes published colors from JAYO, ELEGOO, Creality, ERYONE, OVERTURE, AMOLEN, Prusament, Fillamentum, Kexcelled, QIDI, Fiberlogy, colorFabb, FormFutura, Spectrum, Flashforge, Anycubic and Wanhao. [OVERTURE color chart](https://wiki.overture3d.com/en/Basics/HexCode) · [Kexcelled matte series](https://kexcelled3d.com/zh/products/the-k5-pla-matte) · [Spectrum filament catalog](https://spectrumfilaments.com/wp-content/uploads/2024/11/spectrum-portfolio-2025-en.pdf)
- Filament templates generate a code from the fields you fill in. When the editor has no matching package barcode, scan the **information QR code** on the right with a phone camera to read the type, color, brand, weight, price and marketplace offline. It updates as you edit. If the full data will not fit on the tape, the editor prompts you to shorten the text.
- For Bambu Handy's product scanner, click the code and verify the **EAN-13** against the original package. A verified number stays with the project. The editor can reuse it automatically when type, brand, color, net weight, packaging and part number exactly match one verified product. The information QR code contains plain text. Adding a product to Handy from a reprinted EAN still needs testing with the original package number.
- The **Bambu Lab package reference** uses the photographed EAN `6975337031024` (check digit `4`) for a 1 kg spool of PLA Basic in Jade White, filament code `10100`. The diameter of `1.75±0.03 mm`, nozzle range of `190–230°C` and drying conditions of `55°C / 8 h` come from that specific package. Enter your own purchase price and marketplace. Use the actual manufacturer's specifications for other filaments.
- An EAN identifies a packaged product. A price or marketplace change keeps the EAN. Changing the type, brand, color, net weight, packaging or part number disables the old EAN until you verify the package again. The EAN itself carries no purchase price, marketplace, portion weight or custom name. When you change materials, the diameter, nozzle and drying fields keep their positions and styles and prompt for new values. Enter the values from the new package. Older drafts recover placeholders for empty technical fields and keep nonempty values for the same material. Copying a technical field or saving it as a preset preserves its value. During text editing, verification waits until you finish so an incomplete edit does not discard the previous code or settings. For a sample or partial spool with a different weight, explicitly verify how the original package information applies to it.
- Enter net filament weight in g or kg, excluding the spool. The price is the total for the package or portion on this label. The default marketplace abbreviations are JD (JD.com), TB (Taobao), TM (Tmall), PDD (Pinduoduo) and XY (Xianyu). You can use your own uppercase abbreviations. For samples and rewound spools, enter the weight and price of the portion.
- Other templates include **Drawer label**, **Document archive**, **Parts bin**, **Moving box**, **Kitchen jar**, **Fold-over cable tag**, **Ethernet port**, **Charger label**, **Opened on**, **Inspection log**, **Made on**, **Return reminder**, **Asset tag**, **Maintenance log**, **Item QR code**, **Name tag**, **Document version** and **Direction arrow**.
- **Opened on**, **Inspection log**, **Made on**, **Return reminder** and **Maintenance log** refresh their time fields for each copy. Return reminder defaults to seven days after printing. You can change that offset. The original **Date label** template uses editable, fixed text.
- Replace sample names, IDs, power ratings and locations with your own values. The Item QR code encodes `ITEM-001`. The printed ID and the code are independent, so use the QR tool to replace the example code when you change it. The dashed line on a Fold-over cable tag marks the fold.

## Time fields and layer presets

Under **Time fields**, add the date and time, today's date, the current time, or **Date plus days**. Select the field to set its format, prefix, suffix, time zone and day offset. The default time zone is Beijing (UTC+8). Format tokens are `YYYY` (year), `MM` (month), `DD` (day), `HH` (hour), `mm` (minute), `ss` (second) and `ddd` (weekday). An offset of `+7` prints a date seven days after printing. Choose an offset appropriate for the item yourself.

The canvas and print preview show an example timestamp. **Before submitting each copy, the editor reads the computer clock once and uses that time for every time field on the label.** Grouping, rotating, duplicating or saving the field in a JSON file preserves its rule. Printing keeps the template editable. Check the computer clock for accuracy and allow for a short delay while the printer gets ready, receives the data and feeds the tape. Choose **Convert to plain text** to freeze the displayed value.

![Monochrome preview of a Made on label showing the sample name, timestamp, print resolution, threshold and feed offset](docs/images/en/print-preview.png)

Select the layers you want to reuse and choose **Save selected layers as a preset**. The preset stores their positions, sizes, stacking order, grouping and time rules. Each insertion adds an independent copy to the current canvas alongside its existing contents. Inserted layers are locked by default. Unlock them in the layer list to edit them. Enable **Insert on new artboards** to include a preset automatically on new blank labels. Restoring a draft or opening a complete template skips automatic insertion. Check the boundary warning when inserting a preset on a shorter label.

**Export presets** backs up the full preset library. Importing merges presets with the existing library and gives same-name copies separate names. An individual label JSON contains only the layers already present on that label. Back up the browser's preset library separately to reuse it on another computer.

A multi-copy job keeps its design and settings for the batch. Each copy gets a fresh timestamp, and the editor waits for the printer's success notification before submitting the next one. A failure stops the batch without retrying. **Cancel remaining copies** cancels unsent labels and waits for the current one to finish. Other tabs at the same address in the same browser cannot start a connection or print job during the batch. Use `http://127.0.0.1:8765/` consistently and use one browser at a time for each printer.

If the local service connection fails after a Mijia print job has been submitted, its result stays unknown through status checks and page refreshes. Check the physical output, then choose **Disconnect** in the connection dialog and reconnect before starting another batch.

## Printers and label stock

| Model | Label stock and support status | Windows connection |
| --- | --- | --- |
| Mijia MJBQDYJ1-WC (`xiaomi.printer.label`) | 15 mm continuous tape with a 96-dot printable height. The feed length follows the content. A user has printed successfully with this model. | Scan in Label Studio. The local service handles Bluetooth. |
| Original NIIMBOT D110 (device model ID 2304) | 15 × 50 mm die-cut gap labels, 203 dpi, 96-dot printhead. The upstream driver has printed on this model. Physical testing with Label Studio is pending. | Select the printer in the Bluetooth device chooser in Edge or Chrome on the PC. |
| Brother QL-820NWB | Included for reference. It uses DK rolls and prints at 300 dpi in standard mode, with 106 printable dots across 12 mm continuous tape. | Brother provides a Windows Classic Bluetooth SPP driver. Label Studio does not currently print to this model. |

The printer manuals and raster specifications give the supported media and printhead dimensions. [Xiaomi manual](https://home.mi.com/views/introduction.html?region=cn&pdid=13566&model=xiaomi.printer.label) · [Original D110 manual](https://www.niimbot.net/file/upload/instructions/2021-11/618a0e620a5d4.pdf#page=5) · [D110 printhead specifications](https://printers.niim.blue/hardware/niimbot-d110/) · [Brother Bluetooth on Windows](https://support.brother.com/g/b/sp/faqend.aspx?c=us&faqid=faqp00100335_000&lang=en&prod=lpql820nwbeus) · [Brother printable widths by roll size](https://download.brother.com/welcome/docp100278/cv_ql800_eng_raster_101.pdf#page=23)

### Original NIIMBOT D110

1. Load **15 × 50 mm gap labels**, turn on the printer and disconnect any phone currently using it. Open the local Label Studio in Edge or Chrome on the PC.
2. Click **Connect printer**, choose **NIIMBOT D110 (original)** under **Printer model**, then click **Select and connect D110**. Select your printer in the browser's device chooser. Label Studio reads the device model and enables printing only for ID 2304. Other hardware revisions, including D110_M, and the D11 are outside the current support range.
3. Click **Print artboard**, select the D110 under **Printer** and check the black-and-white preview. The landscape printable area is **400 × 96 dots**. The printer receives **96 dots** across the head and **400 dots** in the feed direction. A shorter artboard prints at its original size and leaves the remaining area blank. If the artboard exceeds 50 mm, shorten it before printing. You can edit existing Mijia templates and rearrange them to fit this stock.
4. Print one copy first to check orientation, margins and alignment with the gaps. Set the paper size to match the installed roll and check barcode readability on the printed label. For multiple copies, Label Studio submits one label at a time and refreshes its time fields before each copy.

### Mijia MJBQDYJ1-WC

1. Enable Bluetooth on the PC, turn on the printer and place it nearby. Leave the printer page in the Mi Home app on your phone to release its connection.
2. Click **Connect printer**, then **Scan for devices**. If other devices appear first, turn on the printer and choose **Extend scan (keep results)**. The next scan keeps the devices already found. If a device broadcasts its name later, its existing entry is updated. Label Studio suggests candidates from the advertisements and checks the printer's service characteristics when you connect.
3. Select the artboard, click **Print artboard** and inspect the final black-and-white raster. Adjust **Black-and-white threshold** to change the conversion. **Dither images** can help with photographs. For text and QR codes, start with dithering off.
4. Adjust **Cross-feed offset (mm)** or **Feed offset (mm)** by up to ±2 mm to calibrate the position. Pixels moved outside the printable area are clipped. Preview and printing use the same conversion.
5. Send **1–20 copies** per batch. Label Studio waits for the printer to confirm completion. If the outcome is unknown, check the paper before sending another job. Label Studio will not automatically reprint. Disconnect and reconnect after checking the output to enable a new job.
6. Slide the printer's cutter by hand after printing. If the printer powers down while idle, turn it on and reconnect.

The editor allows artboard lengths of **10–150 mm**. This is a conservative software limit. The firmware's maximum length has not been verified. The tape is 15 mm wide. The central printable area follows the public protocol at **96 dots, nominally 12 mm at 8 dots/mm**. Screen zoom does not affect the dimensions sent to the printer. The top and bottom paper margins are shown in the editor and omitted from the printable PNG. Narrow tape limits QR capacity, so keep the payload short and test-scan the printed code.

## Implementation and references

- The local Mijia bridge independently implements the protocol documented in the upstream `FINDINGS.md` and the client's status and battery commands. It uses AES-CBC, CRC, GATT packetization and monochrome bitmaps. [Mijia protocol notes and client](https://github.com/jasiek/xiaomi-mjbqdyj1-wc-reveng)
- The object alignment and label editing workflows draw on [Brother P-touch Editor](https://support.brother.com/g/b/faqend.aspx?c=us&faqid=faqp00001040_003&ftype3=100109&lang=en&pfs=1&prod=rj4230beus).
- The bundled `niimbot-web-bluetooth` **2.6.0** driver communicates with the D110 over Web Bluetooth. Its license is in `static/vendor/niimbot.LICENSE`. [Upstream driver and tested models](https://github.com/iscarelli/niimbot-web-bluetooth)
- Local templates, import and export, and the final print preview draw on [Niimblue](https://github.com/MultiMote/niimblue).
- The Mijia instructions are available in the [Xiaomi device manual](https://home.mi.com/views/introduction.html?region=cn&pdid=13566&model=xiaomi.printer.label).

The frontend uses Fabric.js 5.3.0 and qrcode-generator 1.4.4. The UI and editor code live in `static/`, the Mijia protocol in `protocol.py` and the local API in `server.py`. Both libraries' MIT licenses are in [static/vendor](static/vendor).

The bundled fonts use the SIL Open Font License 1.1. Run `python -B bundle_fonts.py` to verify all six font files. The manifest records their sources and SHA-256 hashes. Include the full license and copyright notices when redistributing the fonts. [Font manifest](static/fonts/manifest.json) · [Font licenses and notices](static/fonts/licenses)

The browser draws EAN-13 barcodes offline using Canvas. Each module occupies three print dots. The symbol has quiet zones of 11 modules on the left and 7 on the right, with fixed pixel dimensions to preserve bar widths. **A 12 mm printhead cannot reproduce the full bar height of a conventional retail EAN.** This narrow-label rendering still needs a physical scan test and carries no claim of retail dimensional compliance. [GS1 General Specifications](https://ref.gs1.org/standards/genspecs/)

Bambu Handy documents scanning to register filament. The redrawn package barcode has passed a general decoder test. Recognition by Handy itself still needs to be tested on a printed label. Label Studio does not write to your Bambu account. A filament information QR contains ordinary text for a phone camera. [Bambu Handy's official statement](https://bambulab.cn/zh-cn/policies/privacy)

## Tests and current limitations

Run these commands from the project directory. Browser tests use an isolated session and leave the projects in your normal browser alone.

| Command | What it checks |
| --- | --- |
| `python -B test_launch.py --help` | Lists the Windows launcher test options. The launcher test uses a temporary local cache to check startup, reuse of the running service, the project home and monochrome preview. It requires no printer. |
| `python -B test_protocol.py` | Checks known encrypted frames, CRC, notification parsing, black-pixel polarity and offsets, Bluetooth packet splitting and error states, all offline. |
| `python -B test_layout.py` | Checks 15 mm paper margins, auto length without rescaling the raster, multi-selection and groups, undo, older files, length changes for dynamic time fields and print preview. |
| `python -B test_fonts.py` | Verifies font loading and text widths in a fresh browser, reads back exported output, reuses presets, checks draft protection and recovery when a font is missing, and produces a font specimen. |
| `python -B test_ui.py` | With the local service running, uses Playwright and Edge to check editing, alignment, undo/redo, grouping, fixed-size export, Chinese QR encoding, draft and JSON recovery, preview, disabled printing while disconnected and error messages. Screenshots go to `artifacts/`. No device scan or print job is sent. |
| `python -B test_modules.py` | Uses a simulated clock and print responses to check time formats, groups, preset reuse, refreshed timestamps on individual copies, cancellation and stopping a batch on error. |
| `python -B test_templates.py` | Checks dimensions, content bounds, black-and-white output, dynamic dates, category search and retention of saved templates. Generates a contact sheet. Use `python -B test_templates.py --write-previews` to regenerate built-in thumbnails. |
| `python -B test_filament.py --url http://127.0.0.1:8877/` | Checks material selection, product barcode validation, invalidation of an old barcode, save and restore, preset copying and the final print image. The independent barcode decoder is a development dependency. The test uses no printer or Bambu account. |
| `python -B test_projects.py --url http://127.0.0.1:8877/` | Checks the project home, older draft migration, switching and editing artboards independently, reopening a saved project, project file round-trips, handling storage failures and printing only the active artboard. |

The end-to-end protocol test encodes the preview raster, splits and encrypts it, reassembles simulated GATT fragments and compares the result pixel by pixel, including gaps, rounded corners, dithering and offsets. After a user reported that the paper looked different from the preview, the default storage template was checked at several zoom levels and screen densities. Its binary preview and transmitted raster matched geometrically. Paper measurements are still needed to calibrate the physical feed ratio. No scale correction has been inferred from an angled photograph.

**A user has successfully printed with the Mijia model. Physical dimensions and feed accuracy still need measurement. Label Studio's D110 connection, gap alignment and physical output still need testing with an original D110.** The first version runs on a PC. Direct phone printing, cloud sync and spreadsheet-driven variable-data printing are outside its current scope.

## License

Label Studio is an independent community project released under the [GNU AGPL-3.0](LICENSE). The Bambu filament color table is adapted from BambuStudio's public configuration and records the [upstream revision and source](static/colors-bambu.js). The bundled third-party libraries and printer driver retain their MIT licenses, and the fonts retain their SIL OFL 1.1 licenses.

<!-- zh-source-sha256: 23a8ee690ea90e53060488200032658624111c59aedc230d3101b7cf4f5010b8 -->
