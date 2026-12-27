// 虎符稀有度倍率（開關預設關）
import { TestSuite, assert } from './TestRunner';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { TALLY_RARITY_BONUS, ratingTallyMods, tallyRarityMultiplier } from '../assets/scripts/core/systems/TallyRarityBonus';
import { tallyTroopCostOf } from '../assets/scripts/core/systems/SortieDeploy';
import { applyTallyRarityBonus, tallyChargeMultiplierOf } from '../assets/scripts/battle/shared/TallyPassive';

const unit = (type: TroopType) => new TroopUnit('t', type, Faction.Player, { hp: 100, attack: 10, defense: 10, moveRange: 1, attackRange: type === TroopType.Archer ? 3 : 1 }, 't');
function on(run: () => void): void {
    TALLY_RARITY_BONUS.enabled = true;
    try { run(); } finally { TALLY_RARITY_BONUS.enabled = false; }
}

export function createTallyRarityBonusSuite(): TestSuite {
    const suite = new TestSuite('TallyRarityBonus');

    suite.test('預設關：倍率 1、出場費照舊、部隊不變', () => {
        assert.isFalse(TALLY_RARITY_BONUS.enabled);
        assert.equals(1, tallyRarityMultiplier('UR', false));
        assert.equals(1400, tallyTroopCostOf('SSR'));
        assert.equals(1500, tallyTroopCostOf('UR'));
        const u = unit(TroopType.Cavalry);
        applyTallyRarityBonus(u, 'SSR');
        assert.equals(100, u.maxHp);
        assert.equals(1, u.tallyStarMultiplier);
    });

    suite.test('打開：各品質倍率、有被動的 SSR 另計、SSR／UR 同 SR 價', () => on(() => {
        assert.equals(1.75, tallyRarityMultiplier(undefined, false));
        assert.equals(1.72, tallyRarityMultiplier('SR', true));
        assert.equals(2.4, tallyRarityMultiplier('SSR', false));
        assert.equals(1.38, tallyRarityMultiplier('SSR', true));
        assert.equals(1300, tallyTroopCostOf('SSR'));
        assert.equals(1300, tallyTroopCostOf('UR'));
        assert.equals(1200, tallyTroopCostOf('R'));
    }));

    suite.test('打開：血量乘倍率，特長依兵種', () => on(() => {
        const cav = unit(TroopType.Cavalry);
        applyTallyRarityBonus(cav, 'R');
        assert.equals(175, cav.maxHp);
        assert.equals(175, cav.currentHp);
        cav.chargeCells = 4;
        assert.equals(2, tallyChargeMultiplierOf(cav));
        const bow = unit(TroopType.Archer);
        applyTallyRarityBonus(bow, 'R');
        assert.equals(4, bow.attackRange);
        const foot = unit(TroopType.Infantry);
        applyTallyRarityBonus(foot, 'R');
        assert.equals(0.5, foot.tallySpecialty?.physicalDamageTaken);
    }));

    suite.test('戰力評分：關著照舊，打開改用戰場同一組倍率', () => {
        assert.equals(1.15 * 1.32, ratingTallyMods('SR', 4, 1.15, 1.32));
        on(() => assert.equals(1.72 * 1.4, ratingTallyMods('SR', 4, 1.15, 1.32)));
    });

    return suite;
}
