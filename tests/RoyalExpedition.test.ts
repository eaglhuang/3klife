/**
 * RoyalExpedition.test.ts — 君主親征判定（規格 §5.3）單元測試
 */
import { assert, TestSuite } from './TestRunner';
import {
    ROYAL_EXPEDITION_CONFIG,
    evaluateRoyalExpedition,
    royalChance,
    royalCooldownAfterDispatch,
    tickRoyalCooldown,
    type RoyalExpeditionInput,
} from '../assets/scripts/core/systems/RoyalExpedition';

const ELIGIBLE: RoyalExpeditionInput = {
    relation: 95,
    allianceSeasons: 8,
    honor: 85,
    caution: 60,
    troops: 3000,
    busy: false,
    cooldownLeft: 0,
    aidAccepted: true,
};

const fixed = (v: number) => () => v;

export function createRoyalExpeditionSuite(): TestSuite {
    const suite = new TestSuite('RoyalExpedition (§5.3)');

    suite.test('設定值與規格暫定值一致', () => {
        assert.equals(90, ROYAL_EXPEDITION_CONFIG.minRelation);
        assert.equals(8, ROYAL_EXPEDITION_CONFIG.minAllianceSeasons);
        assert.equals(80, ROYAL_EXPEDITION_CONFIG.minHonor);
        assert.equals(60, ROYAL_EXPEDITION_CONFIG.maxCaution);
        assert.equals(3000, ROYAL_EXPEDITION_CONFIG.minTroops);
        assert.equals(0.35, ROYAL_EXPEDITION_CONFIG.pRoyal.max);
        assert.equals(8, ROYAL_EXPEDITION_CONFIG.cooldownSeasons);
        assert.equals(8, royalCooldownAfterDispatch());
    });

    suite.test('機率公式：剛好達門檻為 base 0.10，且上限 0.35', () => {
        assert.equals(0.1, royalChance(90, 80));
        // 90 + (100-90)/100 + (100-80)/100*0.3 → 0.10 + 0.10 + 0.06 = 0.26
        assert.inRange(royalChance(100, 100), 0.259, 0.261);
        // 極值會被夾在 0.35
        assert.equals(0.35, royalChance(300, 300));
    });

    suite.test('全部條件滿足且答應通過，擲骰小於機率即親征', () => {
        const r = evaluateRoyalExpedition(ELIGIBLE, fixed(0));
        assert.equals('rolled', r.status);
        if (r.status !== 'rolled') return;
        assert.isTrue(r.go);
        assert.isTrue(r.pRoyal <= 0.35);
        const miss = evaluateRoyalExpedition(ELIGIBLE, fixed(0.999));
        assert.equals('rolled', miss.status);
        if (miss.status === 'rolled') assert.isFalse(miss.go);
    });

    suite.test('每個條件不符都回報對應原因（不擲骰）', () => {
        let called = 0;
        const rng = () => { called++; return 0; };
        const cases: Array<[Partial<RoyalExpeditionInput>, string]> = [
            [{ relation: 89 }, 'relation'],
            [{ allianceSeasons: 7 }, 'alliance'],
            [{ honor: 79 }, 'honor'],
            [{ caution: 61 }, 'caution'],
            [{ troops: 2999 }, 'troops'],
            [{ busy: true }, 'busy'],
            [{ cooldownLeft: 1 }, 'cooldown'],
            [{ aidAccepted: false }, 'notAccepted'],
        ];
        for (const [patch, reason] of cases) {
            const r = evaluateRoyalExpedition({ ...ELIGIBLE, ...patch }, rng);
            assert.equals('blocked', r.status);
            if (r.status === 'blocked') assert.equals(reason, r.reason);
        }
        assert.equals(0, called);
    });

    suite.test('邊界值：邦交 90、結盟 8 季、honor 80、caution 60、兵力 3000 都算通過', () => {
        const edge: RoyalExpeditionInput = { ...ELIGIBLE, relation: 90, honor: 80, caution: 60 };
        assert.equals('rolled', evaluateRoyalExpedition(edge, fixed(0)).status);
    });

    suite.test('冷卻：派出後 8 季，每季推進一次，不低於 0', () => {
        let left = royalCooldownAfterDispatch();
        for (let i = 0; i < 7; i++) left = tickRoyalCooldown(left);
        assert.equals(1, left);
        const blocked = evaluateRoyalExpedition({ ...ELIGIBLE, cooldownLeft: left }, fixed(0));
        assert.equals('blocked', blocked.status);
        left = tickRoyalCooldown(left);
        assert.equals(0, left);
        assert.equals(0, tickRoyalCooldown(0));
    });

    return suite;
}
