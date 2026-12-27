// @spec-source → 第一年黃巾關畫面寫明「撐過 10 回合也算守住」
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { firstYearStageProtection } from '../assets/scripts/core/systems/FirstYearFlow';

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
        assert.equals(1, all.filter((s) => !!firstYearStageProtection(s, true)?.turnLimit).length);
    });

    suite.test('戰場設定 HUD、手機回合牌第二行帶這句', () => {
        assert.contains(read('assets/scripts/battle/views/BattleScene.ts'), 'this.hud?.setHoldTurns?.(firstYearStageProtection(encounter');
        assert.contains(read('assets/scripts/ui/components/BattlePhoneHud.ts'), ': s.hold || s.env;');
    });

    return suite;
}
