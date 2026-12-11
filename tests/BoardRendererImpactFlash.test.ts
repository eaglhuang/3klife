/**
 * BoardRendererImpactFlash.test.ts
 *
 * 鎖住棋盤落地閃光（playCellImpact）的材質釋放（PROG-2-11250）：
 *  1. 閃光材質被釋放：destroy 一次，且 view.material 清為 null。
 *  2. 重複釋放安全：第二次不再 destroy。
 *  3. 已失效材質不再 destroy，但仍清空引用。
 *  4. 無材質（已清空）不拋例外。
 *  5. 接線：finishImpactFx 與 clearActiveImpactFx 都呼叫釋放函式。
 */
import { TestSuite, assert } from './TestRunner';
import { releaseImpactFxMaterial, ReleasableMaterial } from '../assets/scripts/battle/views/BoardImpactFxMaterial';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

function fakeMaterial(valid = true): { material: ReleasableMaterial; destroyCalls: () => number } {
    let calls = 0;
    const material: ReleasableMaterial = {
        isValid: valid,
        destroy(): boolean {
            calls++;
            return true;
        },
    };
    return { material, destroyCalls: () => calls };
}

/** 取出以 `methodName(` 開頭的方法本體（到下一個同層方法前），用於接線檢查。 */
function methodBody(source: string, methodName: string): string {
    const start = source.indexOf(`private ${methodName}(`);
    if (start < 0) return '';
    const next = source.indexOf('\n    private ', start + 1);
    const nextPublic = source.indexOf('\n    public ', start + 1);
    const ends = [next, nextPublic].filter((i) => i > start);
    return source.slice(start, ends.length ? Math.min(...ends) : source.length);
}

export function createBoardRendererImpactFlashSuite(): TestSuite {
    const suite = new TestSuite('BoardRenderer 閃光材質釋放 (PROG-2-11250)');

    suite.test('釋放閃光材質：destroy 一次並清空引用', () => {
        const { material, destroyCalls } = fakeMaterial(true);
        const view = { material: material as ReleasableMaterial | null };
        releaseImpactFxMaterial(view);
        assert.equals(1, destroyCalls());
        assert.equals(null, view.material);
    });

    suite.test('重複釋放安全：第二次不再 destroy', () => {
        const { material, destroyCalls } = fakeMaterial(true);
        const view = { material: material as ReleasableMaterial | null };
        releaseImpactFxMaterial(view);
        releaseImpactFxMaterial(view);
        assert.equals(1, destroyCalls());
    });

    suite.test('已失效的材質不 destroy，但仍清空引用', () => {
        const { material, destroyCalls } = fakeMaterial(false);
        const view = { material: material as ReleasableMaterial | null };
        releaseImpactFxMaterial(view);
        assert.equals(0, destroyCalls());
        assert.equals(null, view.material);
    });

    suite.test('無材質（已清空）不拋例外', () => {
        const view = { material: null as ReleasableMaterial | null };
        assert.doesNotThrow(() => releaseImpactFxMaterial(view));
        assert.equals(null, view.material);
    });

    suite.test('接線：finishImpactFx 與 clearActiveImpactFx 都會釋放閃光材質', () => {
        const source = fs.readFileSync(path.join(ROOT, 'assets/scripts/battle/views/BoardRenderer.ts'), 'utf8');
        const finishBody = methodBody(source, 'finishImpactFx');
        const clearBody = methodBody(source, 'clearActiveImpactFx');
        assert.isTrue(finishBody.includes('releaseImpactFxMaterial(view)'), 'finishImpactFx 未釋放材質');
        assert.isTrue(clearBody.includes('releaseImpactFxMaterial(view)'), 'clearActiveImpactFx 未釋放材質');
    });

    return suite;
}
