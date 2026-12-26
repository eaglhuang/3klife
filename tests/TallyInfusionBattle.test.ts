import { TestSuite, assert } from './TestRunner';
import { tallyBattleInfoOf } from '../assets/scripts/core/systems/TigerTallyStar';
import { tallyInfusionLevelOf } from '../assets/scripts/core/systems/DuplicatePullRouting';
import { tallyInfusionStatMultiplier } from '../assets/scripts/core/systems/TallyInfusionBonus';

const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');

export function createTallyInfusionBattleSuite(): TestSuite {
    const suite = new TestSuite('TallyInfusionBattle');

    suite.test('灌注帳本的層級帶得進戰場虎符資訊', () => {
        const card = { uid: 'tally-death-g-1', templateId: 'zhao-yun', sourceGeneralUid: 'g', stars: 1, battleExp: 0 } as any;
        const records = [{ kind: 'INFUSION_RECORD', templateId: 'zhao-yun', cardHash: 'a#1', timestamp: 1, linkedTallyLevel: 2 }] as any[];
        const info = tallyBattleInfoOf(card, tallyInfusionLevelOf(records, card.templateId));
        assert.equals(2, info.infusionLevel);
        assert.equals(1.12, Math.round(tallyInfusionStatMultiplier(info.infusionLevel) * 100) / 100);
    });

    suite.test('戰場場景建虎符資訊時一定帶灌注層級', () => {
        const scene = fs.readFileSync(path.join(__dirname, '../assets/scripts/battle/views/BattleScene.ts'), 'utf8');
        assert.isTrue(scene.includes('tallyBattleInfoOf(card, services().session.tallyInfusionLevelOf(card.templateId))'));
        assert.isFalse(/tallyBattleInfoOf\(card\)/.test(scene), '不可只傳卡片');
    });

    return suite;
}
