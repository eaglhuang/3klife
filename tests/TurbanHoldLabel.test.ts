// @spec-source → 第一年黃巾關畫面寫明「撐過 10 回合也算守住」
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { firstYearStageProtection } from '../assets/scripts/core/systems/FirstYearFlow';

// 用 require：靜態匯入會把整個 HUD 拉進測試的型別檢查
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { BattleHUDComposite } = require('../assets/scripts/ui/components/BattleHUDComposite');

const read = (p: string): string => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

export function createTurbanHoldLabelSuite(): TestSuite {
    const suite = new TestSuite('TurbanHoldLabel（黃巾關守住提示）');

    suite.test('只有新流程的黃巾關拿得到回合數 10；舊存檔與其他關沒有', () => {
        const stages = JSON.parse(read('assets/resources/data/encounters.json')).encounters ?? [];
        type Stage = { id: string; firstYearStory?: boolean; protection?: { turnLimit: number } };
        const all: Stage[] = Array.isArray(stages) ? stages : Object.values(stages);
        const turban = all.find((s) => s.id === 'yellow-turban-outskirts')!;
        assert.equals(10, firstYearStageProtection(turban, true)?.turnLimit);
        assert.isTrue(!firstYearStageProtection(turban, false));
        // 只有兩個第一年劇情關帶回合數：秋季黃巾與冬夜襲
        assert.equals('first-year-winter-raid,yellow-turban-outskirts', all.filter((s) => !!firstYearStageProtection(s, true)?.turnLimit).map((s) => s.id).sort().join());
    });

    suite.test('冬夜襲寫「守到第 N 回合」，數字跟著 turnLimit；黃巾關照舊', () => {
        const stages = JSON.parse(read('assets/resources/data/encounters.json')).encounters;
        const raid = stages.find((s: { id: string }) => s.id === 'first-year-winter-raid');
        assert.equals(40, raid.sortieFoodFloor);
        assert.equals(5, firstYearStageProtection<{ turnLimit: number }>(raid, true)?.turnLimit);
        const hud = Object.create(BattleHUDComposite.prototype);
        hud.setHoldTurns(raid.protection.turnLimit, true);
        assert.equals('守到第 5 回合', hud._holdText());
        hud.setHoldTurns(7, true);
        assert.equals('守到第 7 回合', hud._holdText());
        hud.setHoldTurns(10);
        assert.equals('撐過 10 回合也算守住', hud._holdText());
        assert.contains(read('assets/scripts/battle/views/BattleScene.ts'), 'encounter?.id === FIRST_YEAR_WINTER_RAID_ID);');
    });

    suite.test('戰場設定 HUD、手機回合牌第二行帶這句', () => {
        assert.contains(read('assets/scripts/battle/views/BattleScene.ts'), 'this.hud?.setHoldTurns?.(firstYearStageProtection(encounter');
        assert.contains(read('assets/scripts/ui/components/BattlePhoneHud.ts'), ': s.hold || s.env;');
    });

    return suite;
}
