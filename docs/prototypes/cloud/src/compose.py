#!/usr/bin/env python3
"""由樣板合成 e10／e11（樣板裡的 /*E9CSS*/ 換成 e9 的樣式）。改樣板後執行本檔，再跑 ../build.py 打包。"""
import pathlib, re
src = pathlib.Path(__file__).resolve().parent
d = src.parent
css = re.search(r'<style>\n(.*?)</style>', (d / 'e9-oneday.html').read_text('utf-8'), re.S).group(1)
for tpl, out in (('e10.tpl.html', 'e10-twodays.html'), ('e11.tpl.html', 'e11-week.html')):
    text = (src / tpl).read_text('utf-8').replace('/*E9CSS*/\n', css)
    (d / out).write_text(text, 'utf-8')
    print(out)
