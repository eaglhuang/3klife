/**
 * DomesticGovernorView.test.ts — 內政選人：彩圈分級、排序、推薦人（PROG-2-12384）
 *
 * Unity 對照：像對 ViewModel 工具類寫 EditMode 測試，不開場景。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { domesticOutputFor } from '../assets/scripts/core/systems/DomesticTasks';
import {
    buildDomesticPickRows, DEFAULT_DOMESTIC_UX, domesticLineLevel, domesticPickRow, domesticRingTier, parseDomesticUx, recommendDomesticGovernor,
} from '../assets/scripts/core/systems/DomesticGovernorView';

const stats = (value: number) => ({ str: value, int: value, pol: value, cha: value });
const person = (id: string, value: number, extra: object = {}) => ({ id, name: id, stats: stats(value), ...extra });

export function createDomesticGovernorViewSuite(): TestSuite {
    const suite = new TestSuite('DomesticGovernorView（內政選人彩圈 PROG-2-12384）');

    suite.test('JSON 與程式備援同值；壞欄位各自退回備援', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/domestic-ux.json'), 'utf8'));
        assert.equals(JSON.stringify(DEFAULT_DOMESTIC_UX), JSON.stringify(parseDomesticUx(raw)));
        const broken = parseDomesticUx({ ringThresholds: [90, 10, 1, 0], skillMinLevel: 3, advice: { foodWant: 'x', troopsWant: 800 } });
        assert.equals(55, broken.ringThresholds[0]);
        assert.equals(3, broken.skillMinLevel);
        assert.equals(300, broken.advice.foodWant);
        assert.equals(800, broken.advice.troopsWant);
        assert.equals(JSON.stringify(DEFAULT_DOMESTIC_UX), JSON.stringify(parseDomesticUx(null)));
    });

    suite.test('門檻邊界：54／55／69／70／79／80／89／90', () => {
        const tiers = [54, 55, 69, 70, 79, 80, 89, 90].map((v) => domesticRingTier('farming', stats(v)));
        assert.equals('1,2,2,3,3,4,4,5', tiers.join(','));
        assert.equals(3, domesticRingTier('diplomacy', { str: 0, int: 60, pol: 0, cha: 80 }), '外交看智力、魅力平均');
    });

    suite.test('數字等於有主事減沒主事；縣令與事件只改數字不改圈', () => {
        const row = domesticPickRow('commerce', person('a', 80), { goldBonus: 0.3, multiplier: 0.8 });
        assert.equals(domesticOutputFor('commerce', stats(80), 0.3, 0.8).amount, row.output);
        assert.equals(row.output - domesticOutputFor('commerce', null, 0.3, 0.8).amount, row.gain);
        assert.equals(4, row.tier);
        const bad = domesticPickRow('farming', person('b', 5));
        assert.equals(-10, bad.gain, '比沒主事還少就是負數');
        assert.equals(1, bad.tier);
    });

    suite.test('幼兒先打折再分級；完全不能做的工作標成不能派', () => {
        assert.equals(1, domesticPickRow('farming', person('kid', 90, { efficiency: 0.5 })).tier);
        assert.equals('child-only', domesticPickRow('arms', person('kid', 90, { efficiency: 0 })).blocked);
    });

    suite.test('依產出排序，不能派的排最後', () => {
        const rows = buildDomesticPickRows('farming', [person('low', 40), person('school', 99, { blocked: 'academy' }), person('high', 95), person('b', 70), person('a', 70)]);
        assert.equals('high,a,b,low,school', rows.map((r) => r.id).join(','));
    });

    suite.test('台詞程度：藍圈要會相關技能才算擅長', () => {
        assert.equals('strong', domesticLineLevel(domesticPickRow('farming', person('a', 80))));
        assert.equals('mid', domesticLineLevel(domesticPickRow('farming', person('a', 75))));
        assert.equals('mid', domesticLineLevel(domesticPickRow('farming', person('a', 75, { skills: { farming: 1 } }))), '1 級不算會');
        assert.equals('strong', domesticLineLevel(domesticPickRow('farming', person('a', 75, { skills: { foraging: 2 } }))));
        assert.equals('mid', domesticLineLevel(domesticPickRow('farming', person('a', 55))));
        assert.equals('weak', domesticLineLevel(domesticPickRow('farming', person('a', 54))));
    });

    suite.test('推薦人：能派、圈更高、產出最高；沒有就不報名字', () => {
        const rows = buildDomesticPickRows('arms', [person('weak', 30), person('mid', 60), person('best', 85), person('captive', 99, { blocked: 'captive' })]);
        assert.equals('best', recommendDomesticGovernor(rows, 'weak')?.id);
        assert.equals(null, recommendDomesticGovernor(rows, 'best'), '被俘的最強者不能推薦');
        const allWeak = buildDomesticPickRows('arms', [person('x', 30), person('y', 50)]);
        assert.equals(null, recommendDomesticGovernor(allWeak, 'x'), '同樣是灰圈就不推薦');
        assert.equals(null, recommendDomesticGovernor(rows, 'nobody'));
    });

    return suite;
}
