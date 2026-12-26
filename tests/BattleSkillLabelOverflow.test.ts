/**
 * BattleSkillLabelOverflow.test.ts — 戰法名／奧義名（battle.skill_*）顯示端防爆框檢查
 *
 * 背景：battle-i18n-length-1212 清單裡 en／ja 招式名與類別標籤會比 zh-TW 長數倍。
 * 這些字串只會出現在三個顯示點，本測試鎖住它們都是 Overflow.SHRINK，文字不會爆出外框：
 * - 戰法鈕（ActionCommandComposite 的 TacticsLabel，經 BattleButtonStyle 套樣式）
 * - 招式名橫幅（SkillNameBanner）
 * - 奧義 cut-in 的大字奧義名（UltCutinOverlay 暫代演出的 skillNode）
 *
 * 只做原始碼層級檢查（headless，不需引擎）；不改譯文、不改字級規則。
 */
import { assert, TestSuite } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

function readSource(rel: string): string {
    return fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
}

const SHRINK_ASSIGN = /label\.overflow\s*=\s*Label\.Overflow\.SHRINK/;

export function createBattleSkillLabelOverflowSuite(): TestSuite {
    const suite = new TestSuite('BattleSkillLabelOverflow (戰法名／奧義名防爆框)');

    suite.test('戰法鈕：BattleButtonStyle 套用到按鈕文字（含 TacticsLabel adopt）的 Label 為 SHRINK', () => {
        const src = readSource('assets/scripts/ui/components/BattleButtonStyle.ts');
        assert.isTrue(SHRINK_ASSIGN.test(src), 'BattleButtonStyle 應把按鈕 Label 設為 Overflow.SHRINK');
        // 戰法鈕確實以 TacticsLabel 經此樣式套用
        const cmd = readSource('assets/scripts/ui/components/ActionCommandComposite.ts');
        assert.isTrue(cmd.includes("getLabel('TacticsLabel')"), 'ActionCommandComposite 應取得 TacticsLabel');
        assert.isTrue(cmd.includes('label: this._tacticsLabel'), '戰法鈕應把 TacticsLabel 交給 BattleButtonStyle 套樣式');
    });

    suite.test('招式名橫幅：SkillNameBanner 文字 Label 為 SHRINK', () => {
        const src = readSource('assets/scripts/battle/views/SkillNameBanner.ts');
        const idx = src.indexOf('const label = textNode.addComponent(Label)');
        assert.isTrue(idx >= 0, 'SkillNameBanner 應建立文字 Label');
        const block = src.slice(idx, idx + 400);
        assert.isTrue(SHRINK_ASSIGN.test(block), 'SkillNameBanner 文字 Label 應設 Overflow.SHRINK');
    });

    suite.test('奧義 cut-in：暫代演出的奧義名大字 Label 為 SHRINK（文字先經 fitCutinTitle 分行，再交給 Label）', () => {
        const src = readSource('assets/scripts/ui/core/UltCutinOverlay.ts');
        assert.isTrue(/const title = fitCutinTitle\(config\.skillName \|\| battleSkillSourceLabel\(SkillSourceType\.Ultimate\),/.test(src), '大字內容應是奧義名，沒有就用來源名');
        const m = /label\.string = title\.text;([\s\S]{0,400})/.exec(src);
        assert.isTrue(m !== null, 'UltCutinOverlay 應有奧義名大字的 Label 設定');
        assert.isTrue(SHRINK_ASSIGN.test(m![1]), '奧義名大字 Label 應設 Overflow.SHRINK，避免長譯名爆出 cut-in 框');
    });

    return suite;
}
