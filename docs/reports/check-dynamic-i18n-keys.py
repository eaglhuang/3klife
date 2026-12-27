#!/usr/bin/env python3
"""草稿（未接守門）：檢查程式裡動態組出的翻譯鍵。用法：python3 -I check-dynamic-i18n-keys.py [倉庫根目錄] [--enum enum.json]

enum.json 選填：{"ui.origin.region.${}.intro": ["sili","yu"], ...}，給了值就逐值展開檢查四語。
沒給值的樣板一律列在「未逐值展開」清單，不會默默略過。回傳碼：展開後有缺鍵＝1，否則 0。
"""
import glob, json, os, re, sys

LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja']
args = sys.argv[1:]
enum = {}
if '--enum' in args:
    i = args.index('--enum')
    enum = json.load(open(args[i + 1], encoding='utf8'))
    del args[i:i + 2]
root = args[0] if args else '.'


def flat(obj, prefix=''):
    for key, value in obj.items():
        if isinstance(value, dict):
            yield from flat(value, prefix + key + '.')
        else:
            yield prefix + key


keys = {loc: set() for loc in LOCALES}
for loc in LOCALES:
    for path in glob.glob(f'{root}/assets/resources/i18n/**/*{loc}.json', recursive=True):
        data = json.load(open(path, encoding='utf8'))
        keys[loc].update(flat(data.get('strings', data)))
if not all(keys.values()):
    sys.exit('找不到四語翻譯檔，請指定倉庫根目錄')
all_keys = set().union(*keys.values())
namespaces = {k.split('.')[0] for k in all_keys}

TEMPLATE = re.compile(r'`([a-z][A-Za-z0-9_]*\.(?:[A-Za-z0-9_.\-]|\$\{[^}`]*\})*\$\{[^}`]*\}(?:[A-Za-z0-9_.\-]|\$\{[^}`]*\})*)`')
templates = {}
for path in sorted(glob.glob(f'{root}/assets/scripts/**/*.ts', recursive=True)):
    for number, line in enumerate(open(path, encoding='utf8'), 1):
        if line.lstrip().startswith(('//', '*', '/*')):
            continue
        for match in TEMPLATE.finditer(line):
            shape = re.sub(r'\$\{[^}]*\}', '${}', match.group(1))
            if shape.split('.')[0] in namespaces:
                templates.setdefault(shape, []).append(f'{os.path.relpath(path, root)}:{number}')

missing, partial, unmatched, expanded = [], [], [], 0
for shape, places in sorted(templates.items()):
    if shape in enum:
        expanded += 1
        if shape.count('${}') != 1:
            sys.exit(f'--enum 只支援單一變數的樣板：{shape}')
        for value in enum[shape]:
            key = shape.replace('${}', str(value))
            lack = [loc for loc in LOCALES if key not in keys[loc]]
            if lack:
                missing.append(f'{key}  缺 {",".join(lack)}  {places[0]}')
        continue
    pattern = re.compile('^' + re.escape(shape).replace(re.escape('${}'), r'[A-Za-z0-9_.\-]+') + '$')
    hits = [k for k in all_keys if pattern.match(k)]
    if not hits:
        unmatched.append(f'{shape}  {places[0]}')
        continue
    gaps = sorted(k for k in hits if any(k not in keys[loc] for loc in LOCALES))
    missing += [f'{k}  只在部分語系  {places[0]}' for k in gaps]
    partial.append(f'{shape}  對到 {len(hits)} 鍵  {places[0]}')


def section(title, rows):
    print(f'\n## {title}（{len(rows)}）')
    for row in rows:
        print(row)


print(f'樣板 {len(templates)}；逐值展開 {expanded}')
section('缺鍵', missing)
section('一個鍵都對不到（可能全缺，也可能不是翻譯鍵；請人工看）', unmatched)
section('未逐值展開：有對到鍵，但不保證所有值都有', partial)
unused = sorted(set(enum) - set(templates))
if unused:
    section('enum 裡有、程式裡找不到的樣板', unused)
sys.exit(1 if missing else 0)
