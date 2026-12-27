// 虎符稀有度倍率（開關預設關）
import { TestSuite, assert } from './TestRunner';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { TALLY_RARITY_BONUS, ratingTallyMods, tallyRarityMultiplier, tallyRarityStats } from '../assets/scripts/core/systems/TallyRarityBonus';
import { QUALITY_STAR_CAP, starStatMultiplier } from '../assets/scripts/core/systems/TigerTallyStar';
import { TALLY_INFUSION_MAX_LEVEL, tallyInfusionStatMultiplier } from '../assets/scripts/core/systems/TallyInfusionBonus';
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
        assert.equals(1.27, tallyRarityMultiplier(undefined, false));
        assert.equals(1.5, tallyRarityMultiplier('SR', true));
        assert.equals(1.75, tallyRarityMultiplier('SSR', false));
        assert.equals(1.15, tallyRarityMultiplier('SSR', true));
        assert.equals(1300, tallyTroopCostOf('SSR'));
        assert.equals(1300, tallyTroopCostOf('UR'));
        assert.equals(1200, tallyTroopCostOf('R'));
    }));

    suite.test('打開：血量乘倍率，特長依兵種', () => on(() => {
        const cav = unit(TroopType.Cavalry);
        applyTallyRarityBonus(cav, 'R');
        assert.equals(127, cav.maxHp);
        assert.equals(127, cav.currentHp);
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
        on(() => assert.equals(tallyRarityStats('SR', false, 1.4).stat * 1.4, ratingTallyMods('SR', 4, 1.15, 1.32)));
    });

    suite.test('打開：每升一星、每灌一層都變強，SR 同級不輸 R', () => on(() => {
        const total = (q: string, p: boolean, star: number, inf: number): number => {
            const base = starStatMultiplier(star) * tallyInfusionStatMultiplier(inf);
            return tallyRarityStats(q, p, base).stat * base;
        };
        for (const [q, passive] of [['R', false], ['SR', false], ['SSR', false], ['SSR', true], ['UR', false]] as const) {
            const cap = QUALITY_STAR_CAP[q];
            for (let star = 1; star <= cap; star += 1) for (let inf = 0; inf <= TALLY_INFUSION_MAX_LEVEL; inf += 1) {
                if (star < cap) assert.isTrue(total(q, passive, star + 1, inf) > total(q, passive, star, inf));
                if (inf < TALLY_INFUSION_MAX_LEVEL) assert.isTrue(total(q, passive, star, inf + 1) > total(q, passive, star, inf));
            }
        }
        for (let star = 1; star <= 3; star += 1) for (let inf = 0; inf <= TALLY_INFUSION_MAX_LEVEL; inf += 1) {
            assert.isTrue(total('SR', false, star, inf) > total('R', false, star, inf));
        }
        assert.isTrue(Math.abs(total('R', false, 1, 0) - 1.75) < 1e-9);
        for (const [q, passive, full] of [['R', false, 1.27 * 1.24 * 1.3], ['SR', false, 1.5 * 1.4 * 1.3], ['SSR', false, 1.75 * 1.56 * 1.3], ['SSR', true, 1.15 * 1.56 * 1.3]] as const) {
            assert.isTrue(Math.abs(total(q, passive, QUALITY_STAR_CAP[q], TALLY_INFUSION_MAX_LEVEL) - full) < 1e-9);
        }
        assert.equals(1.27, tallyRarityStats('R', false, 1.08).hp);
        assert.equals(1.5, tallyRarityStats('SR', false, 1.08).hp);
    }));

    return suite;
}
