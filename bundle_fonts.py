"""Verify the bundled fonts, or restore the pinned files from a local directory."""
import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile


DESTINATION = Path(__file__).resolve().parent / 'static' / 'fonts'


def restore(source, fonts):
    wanted = {name.casefold(): font for font in fonts for name in (font['file'], font['original_file'])}
    found = {}

    def accept(name, size, read):
        font = wanted.get(name.casefold())
        if font and font['file'] not in found and size == font['bytes']:
            data = read()
            if hashlib.sha256(data).hexdigest() == font['sha256']:
                found[font['file']] = data

    archives = []
    for path in source.rglob('*'):
        if path.suffix.casefold() == '.zip':
            archives.append(path)
        elif path.name.casefold() in wanted and path.is_file():
            accept(path.name, path.stat().st_size, path.read_bytes)
    for path in archives:
        if len(found) == len(fonts):
            break
        with ZipFile(path) as archive:
            for item in archive.infolist():
                accept(item.filename.rsplit('/', 1)[-1], item.file_size, lambda: archive.read(item))

    missing = [font['original_file'] for font in fonts if font['file'] not in found]
    if missing:
        raise SystemExit('Missing matching font files: ' + ', '.join(missing))
    for filename, data in found.items():
        (DESTINATION / filename).write_bytes(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, help='Directory containing original fonts or their ZIP archives')
    args = parser.parse_args()
    fonts = json.loads((DESTINATION / 'manifest.json').read_text(encoding='utf-8'))
    if args.source:
        if not args.source.is_dir():
            parser.error('--source must be a directory')
        restore(args.source, fonts)
    for font in fonts:
        data = (DESTINATION / font['file']).read_bytes()
        if len(data) != font['bytes'] or hashlib.sha256(data).hexdigest() != font['sha256']:
            raise SystemExit('Font verification failed: ' + font['file'])
    print(f'PASS: verified {len(fonts)} bundled fonts.')


if __name__ == '__main__':
    main()
