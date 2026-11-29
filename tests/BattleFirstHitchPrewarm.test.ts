/**
 * BattleFirstHitchPrewarm.test.ts — 戰場首次卡頓預熱接線檢查（PROG-2-10363）
 *
 * 預熱函式依賴 cc 引擎無法在 CLI 實跑，這裡用原始碼靜態檢查「接線＋保底」三件事：
 * 有逾時保底、預熱後收回／銷毀不常駐、狀態圖示槽位按需建立。
 */
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const between = (src: string, from: string, to: string): string => {
    const a = src.indexOf(from);
    const b = src.indexOf(to, a + 1);
    return a < 0 || b < 0 ? '' : src.slice(a, b);
};

export function createBattleFirstHitchPrewarmSuite(): TestSuite {
    const suite = new TestSuite('BattleFirstHitchPrewarm (戰場首次卡頓預熱 PROG-2-10363)');

    suite.test('BattleScene 接上兵種模型預載與特效粒子預熱', () => {
        const src = read('assets/scripts/battle/views/BattleScene.ts');
        assert.contains(src, 'prewarmTroopFormations(');
        assert.contains(src, 'warmVfxParticles(');
    });

    suite.test('兵種模型預載有逾時保底、離場清快取', () => {
        const src = read('assets/scripts/battle/views/UnitRenderer.ts');
        const fn = between(src, 'public prewarmTroopFormations', 'public renderState');
        assert.contains(fn, 'awaitWithTimeout');
        assert.contains(src, 'this.troopPrefabLoads.clear()');
    });

    suite.test('特效粒子預熱有時間預算並收回池', () => {
        const src = read('assets/scripts/battle/views/BattleSceneLoader.ts');
        const fn = between(src, 'export async function warmVfxParticles', 'export async function prewarmBattleAudioClips');
        assert.contains(fn, 'budgetMs');
        assert.contains(fn, 'setScale(tiny)', '要縮到看不見但仍在畫面內，畫面外會被剔除而沒預熱到');
        assert.contains(fn, 'pool.release(');
    });

    suite.test('奧義疊層預熱不攔截輸入、結束即銷毀', () => {
        const src = read('assets/scripts/ui/core/UltCutinOverlay.ts');
        const fn = between(src, 'export function prewarmUltCutinOverlay', 'export function playUltCutin');
        assert.contains(fn, 'DEFAULT_PLACEHOLDER_STYLE, false)');
        assert.contains(fn, 'root.destroy()');
    });

    suite.test('狀態圖示槽位與溢位字按需建立', () => {
        const src = read('assets/scripts/battle/views/UnitStatusIconBar.ts');
        const body = between(src, 'public apply(', 'public localExtent');
        assert.isTrue(!/const slot = this\.ensureSlot\(i\);\s*if \(!entry\)/.test(body), '不可為空位建槽');
        assert.contains(body, 'if (list.overflow > 0) {\n      const label = this.ensureOverflowLabel();');
    });

    return suite;
}
