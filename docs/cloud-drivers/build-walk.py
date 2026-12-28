#!/usr/bin/env python3
# 只按畫面按鈕的走查（假引擎）。倉庫根目錄執行（需有 tests/scene-smoke/run.ts）：
#   python3 docs/cloud-drivers/build-walk.py
#   npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js \
#     --project tsconfig.test.json tests/scene-smoke/walk.ts docs/cloud-drivers/walk-academy.js
# 限制：不驗實際觸控命中範圍、不看畫面排版；擋板判定是近似。
import os, subprocess, sys
here = os.path.dirname(os.path.abspath(__file__))
subprocess.check_call([sys.executable, os.path.join(here, '..', 'patches', 'build-scene-monkey.py')])
src = open('tests/scene-smoke/monkey.ts', encoding='utf-8').read()
src = src.replace('Number(process.argv[2] ?? 1)', 'Number(process.env.SEED ?? 1)')
tail = r'''
    const flow: any = L._academyFlow;
    const labelOf = (n: any): string => { try { const l = n.getComponentInChildren?.(cc.Label) ?? n.getComponent?.(cc.Label); return String(l?.string ?? ''); } catch { return ''; } };
    const snap = (): any => { try { return flow?._snapshot?.(); } catch { return null; } };
    const excs: string[] = [];
    process.removeAllListeners('uncaughtException');
    process.on('uncaughtException', (x: any) => { excs.push(String(x?.name) + ': ' + String(x?.message).slice(0, 160)); });
    const tap = async (n: any, e: any) => {
        const at = () => ({ x: 0, y: 0 });
        const ev = { target: n, currentTarget: n, propagationStopped: false, getID: () => 0, getUILocation: at, getUIStartLocation: at, getStartLocation: at, getUIDelta: at, getLocation: at };
        try { if (e === 'touch-end') n.emit('touch-start', ev); n.emit(e, ev); }
        catch (x: any) { excs.push('tap ' + n.name + ' ' + x.name + ': ' + x.message); }
        await sleep(400);
    };
    const dump = (tag: string) => console.log(tag + ' pages=' + pages().join(',') + ' :: ' + clickables().map(([n]: any) => n.name + (labelOf(n) ? '「' + labelOf(n).slice(0, 8) + '」' : '')).join(' ').slice(0, 1500));
    await require(require('path').resolve(process.argv[2]))({ tap, dump, clickables, labelOf, flow, snap, sleep, L, pages, excs, services })
        .catch((x: any) => console.log('STEP threw ' + x.stack));
    for (const x of excs.slice(0, 8)) console.log('UNCAUGHT ' + x);
    for (const [k] of found) console.log('FOUND ' + k);
    process.exit(0);
})();
'''
open('tests/scene-smoke/walk.ts', 'w', encoding='utf-8').write(src[:src.index('    let seasons = 0, tries = 0;')] + tail)
