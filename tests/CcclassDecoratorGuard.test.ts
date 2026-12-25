/**
 * @ccclass 裝飾器守門：裝飾器後面（略過空行、註解、其他裝飾器）一定要緊接 class。
 * 合併時若在中間插進 function／const，tsc 不報錯，但 Cocos 打包的 Babel 會失敗
 *（"A decorated export must export a class declaration"），整包建不出來。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

function walk(dir: string, out: string[]): void {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p, out);
        else if (e.name.endsWith('.ts') && !e.name.endsWith('.d.ts')) out.push(p);
    }
}

/** 找出 @ccclass 後面不是 class 的位置（檔案:行號） */
export function findMisplacedCcclass(source: string): number[] {
    const lines = source.split(/\r?\n/);
    const bad: number[] = [];
    for (let i = 0; i < lines.length; i++) {
        if (!/^@ccclass\b/.test(lines[i])) continue;
        let j = i + 1;
        let inBlock = false;
        for (; j < lines.length; j++) {
            const s = lines[j].trim();
            if (inBlock) { if (s.includes('*/')) inBlock = false; continue; }
            if (s === '' || s.startsWith('//') || s.startsWith('@')) continue;
            if (s.startsWith('/*')) { if (!s.includes('*/')) inBlock = true; continue; }
            break;
        }
        if (!/^(export\s+)?(default\s+)?(abstract\s+)?class\b/.test((lines[j] ?? '').trim())) bad.push(i + 1);
    }
    return bad;
}

export function createCcclassDecoratorGuardSuite(): TestSuite {
    const suite = new TestSuite('CcclassDecoratorGuard（@ccclass 一定緊接 class）');

    suite.test('判斷函式：中間插 function 會被抓到，註解與其他裝飾器不算', () => {
        assert.equals(1, findMisplacedCcclass("@ccclass('A')\nexport function f() {}\nexport class A {}").length);
        assert.equals(0, findMisplacedCcclass("@ccclass('A')\n/** 說明 */\n@menu('x')\nexport class A {}").length);
        assert.equals(0, findMisplacedCcclass("@ccclass('A')\r\n// c\r\nexport abstract class A {}").length);
    });

    suite.test('assets/scripts 底下沒有任何 @ccclass 後面不是 class', () => {
        const files: string[] = [];
        walk(path.join(__dirname, '..', 'assets', 'scripts'), files);
        const problems: string[] = [];
        for (const f of files) {
            for (const line of findMisplacedCcclass(fs.readFileSync(f, 'utf8'))) problems.push(`${path.relative(path.join(__dirname, '..'), f)}:${line}`);
        }
        assert.equals('', problems.join(', '));
    });

    return suite;
}
