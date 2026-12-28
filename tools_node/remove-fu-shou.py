#!/usr/bin/env python3
"""把傅肜（fu-shou）從資料檔移除（併入傅彤）。倉庫根目錄執行，可重跑。
不動四個主翻譯檔（assets/resources/i18n），不刪任何圖檔。"""
import glob
import json
import os
import re

OLD = 'fu-shou'
ROOT = 'assets/resources/data'


def is_old(v):
    if not isinstance(v, str):
        return False
    return v == OLD or v.startswith('VIRT_FU_SHOU')


def prune(v):
    """拿掉鍵是傅肜的項目，和指向傅肜的清單列。"""
    if isinstance(v, dict):
        return {k: prune(x) for k, x in v.items() if k not in (OLD, 'fu_shou', 'smoke-' + OLD) and not k.startswith(OLD + '__')}
    if isinstance(v, list):
        out = []
        for x in v:
            if is_old(x):
                continue
            if isinstance(x, dict) and any(is_old(x.get(k)) for k in ('id', 'uid', 'generalId', 'child_uid', 'parent_uid')):
                continue
            out.append(prune(x))
        return out
    return v


STYLES = ((2, (',', ': ')), (None, (',', ':')), (4, (',', ': ')), (None, (', ', ': ')), (1, (',', ': ')))


def strings(v, out):
    if isinstance(v, str):
        out.add(v.strip())
    elif isinstance(v, dict):
        for x in v.values():
            strings(x, out)
    elif isinstance(v, list):
        for x in v:
            strings(x, out)


def prune_line_tables():
    """移除前先收集只屬於傅肜的句子，再從逐句清單拿掉（別人也用的句子保留）。"""
    tables = ('minor-line-marks.json', 'first-year-skip-lines.json')
    mine, others = set(), set()
    for path in glob.glob(ROOT + '/**/*.json', recursive=True) + glob.glob('assets/resources/i18n/*.json'):
        if os.path.basename(path) in tables:
            continue
        with open(path, encoding='utf-8') as f:
            data = json.load(f)
        if os.path.basename(path) == OLD + '.json':
            strings(data, mine)
            continue

        def split(v):
            if isinstance(v, dict):
                for k, x in v.items():
                    if k == OLD or k.startswith(OLD + '__'):
                        strings(x, mine)
                    else:
                        split(x)
            elif isinstance(v, list):
                for x in v:
                    split(x)
            elif isinstance(v, str):
                others.add(v.strip())
        split(data)
    gone = mine - others
    for name in tables:
        path = ROOT + '/' + name
        with open(path, encoding='utf-8', newline='') as f:
            text = f.read()
        out = text
        for line in gone:
            quoted = re.escape(json.dumps(line, ensure_ascii=False))
            out = re.sub(r'\n[ \t]*%s,(?=\r?\n)' % quoted, '', out)
            out = re.sub(r',\r?\n[ \t]*%s(?=\r?\n)' % quoted, '', out)
            out = re.sub(r'%s, ?' % quoted, '', out)
            out = re.sub(r', ?%s' % quoted, '', out)
        json.loads(out)
        if out != text:
            with open(path, 'w', encoding='utf-8', newline='') as f:
                f.write(out)


def main():
    for path in glob.glob(ROOT + '/**/' + OLD + '.json', recursive=True):
        os.remove(path)
        if os.path.exists(path + '.meta'):
            os.remove(path + '.meta')
    # 兩張逐句清單：傅肜的原句從資料移除後，清單裡也要拿掉
    prune_line_tables()
    files = glob.glob(ROOT + '/**/*.json', recursive=True)
    files.append('assets/resources/ui-spec/content/general-detail-overview-states-v1.json')
    for path in files:
        with open(path, encoding='utf-8', newline='') as f:
            text = f.read()
        if OLD not in text and '傅肜' not in text and '"fu_shou": {' not in text:
            continue
        data = json.loads(text)
        if isinstance(data, dict) and data.get('generalId') == OLD:
            os.remove(path)
            if os.path.exists(path + '.meta'):
                os.remove(path + '.meta')
            continue
        crlf = '\r\n' if '\r\n' in text else '\n'
        body = text.replace('\r\n', '\n')
        for indent, sep in STYLES:
            if json.dumps(data, ensure_ascii=False, indent=indent, separators=sep) == body.rstrip('\n'):
                out = json.dumps(prune(data), ensure_ascii=False, indent=indent, separators=sep)
                out += '\n' * (len(body) - len(body.rstrip('\n')))
                break
        else:  # 一行一筆的手排檔：只拿掉那一行
            out = re.sub(r'(?m)^[ \t]*"%s": .*\n' % OLD, '', body)
            out = re.sub(r'(?ms)^    "smoke-%s": \{\n.*?^    \},?\n' % OLD, '', out)
        if out != body:
            with open(path, 'w', encoding='utf-8', newline='') as f:
                f.write(out.replace('\n', crlf))


if __name__ == '__main__':
    main()
