/**
 * BattleTweenLeakCleanup — 戰場離場時 tween 必須確實停止（tween-leak-1212 盤點）
 *
 * 1. BattleLogComposite：舊寫法 tween(op).stop() 建立新物件再停，停不到正在跑的淡入淡出；改用 Tween.stopAllByTarget，且 onDestroy 也停。
 * 2. BattleSettingsComposite：show／hide 淡入淡出與 onDestroy 都要停 UIOpacity 上的 tween。
 * 3. BattleHUDComposite：離場時要停防禦條 scale 回彈 tween。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

/** 取出某個方法的本體（從簽名到下一個同層縮排的 `}` 為止，粗略擷取即可） */
function methodBody(src: string, signature: RegExp): string {
    const m = signature.exec(src);
    assert.isTrue(!!m, `找不到方法簽名：${signature}`);
    const start = m!.index;
    const open = src.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < src.length; i++) {
        if (src[i] === '{') depth++;
        else if (src[i] === '}') {
            depth--;
            if (depth === 0) return src.slice(start, i + 1);
        }
    }
    return src.slice(start);
}

export function createBattleTweenLeakCleanupSuite(): TestSuite {
    const suite = new TestSuite('BattleTweenLeakCleanup（戰場離場 tween 收尾）');

    suite.test('BattleLogComposite 不再用 tween(op).stop()，改 Tween.stopAllByTarget(op)', () => {
        const src = read('assets/scripts/ui/components/BattleLogComposite.ts');
        assert.isFalse(/tween\(op\)\.stop\(\)/.test(src), '不可再用 tween(op).stop()（停不到既有 tween）');
        assert.isTrue(/Tween\.stopAllByTarget\(op\)/.test(src), '_applyCollapsedState 應以 stopAllByTarget(op) 停舊淡入淡出');
    });

    suite.test('BattleLogComposite.onDestroy 會停日誌面板的 UIOpacity tween', () => {
        const src = read('assets/scripts/ui/components/BattleLogComposite.ts');
        const body = methodBody(src, /protected onDestroy\(\): void/);
        assert.isTrue(body.includes('Tween.stopAllByTarget'), 'onDestroy 應停止 tween');
        assert.isTrue(body.includes('UIOpacity'), 'onDestroy 應取得 UIOpacity 再停');
    });

    suite.test('BattleSettingsComposite.show／hide 先停舊 opacity tween，避免淡入淡出互搶', () => {
        const src = read('assets/scripts/ui/components/BattleSettingsComposite.ts');
        assert.isTrue(methodBody(src, /public async show\(\): Promise<void>/).includes('Tween.stopAllByTarget(opacity)'), 'show 應先 stopAllByTarget(opacity)');
        assert.isTrue(methodBody(src, /public hide\(\): void/).includes('Tween.stopAllByTarget(opacity)'), 'hide 應先 stopAllByTarget(opacity)');
    });

    suite.test('BattleSettingsComposite.onDestroy 會停 UIOpacity tween', () => {
        const src = read('assets/scripts/ui/components/BattleSettingsComposite.ts');
        const body = methodBody(src, /protected onDestroy\(\): void/);
        assert.isTrue(body.includes('Tween.stopAllByTarget(opacity)'), 'onDestroy 應停 opacity tween');
    });

    suite.test('BattleHUDComposite._hideForSceneLeave 會停防禦條 scale 回彈 tween', () => {
        const src = read('assets/scripts/ui/components/BattleHUDComposite.ts');
        const body = methodBody(src, /private _hideForSceneLeave\(\): void/);
        assert.isTrue(body.includes('Tween.stopAllByTarget(this._defenseBarNode)'), '離場應停 _defenseBarNode 上的 tween');
    });

    return suite;
}
