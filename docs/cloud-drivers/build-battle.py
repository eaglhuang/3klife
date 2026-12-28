#!/usr/bin/env python3
# 由 tests/scene-smoke/walk.ts 的假引擎部分＋battle-matrix-body.ts.txt 產生 tests/scene-smoke/battle.ts。倉庫根目錄執行（先跑 build-walk.py）。
src = open('tests/scene-smoke/walk.ts', encoding='utf-8').read()
head = src[:src.index('    // 亂點專用')]
engine = src[src.index('    N.removeFromParent'):src.index("    let seed = Number(process.env.SEED ?? 1)")]
body = open('docs/cloud-drivers/battle-matrix-body.ts.txt', encoding='utf-8').read()
open('tests/scene-smoke/battle.ts', 'w', encoding='utf-8').write(head + engine + body)
