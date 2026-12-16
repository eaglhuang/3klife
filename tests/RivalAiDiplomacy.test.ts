/**
 * RivalAiDiplomacy.test.ts — 他國 AI 外交決策與邦交事件變動（E-5，PROG-2-1476）
 */
import {
    aiDiplomacyIntents, applyRelationEvent, giftRelationGain,
    type DiplomacyOther, type DiplomacySelf, type StrongestNation,
} from '../assets/scripts/core/systems/RivalAiDiplomacy';
import { TestSuite, assert } from './TestRunner';

const OTHER: DiplomacyOther = { id: 'wu', troops: 2000, food: 5000 };
const NOBODY_STRONG: StrongestNation = { id: 'me', troops: 3000, isSelf: true };

function kinds(intents: ReadonlyArray<{ kind: string }>): string {
    return intents.map(i => i.kind).join(',');
}

export function createRivalAiDiplomacySuite(): TestSuite {
    const suite = new TestSuite('RivalAiDiplomacy (他國 AI 外交決策 E-5 PROG-2-1476)');

    suite.test('邦交事件變動並夾在 -100~100', () => {
        assert.equals(40, applyRelationEvent(10, 'ALLIANCE'));
        assert.equals(-100, applyRelationEvent(-40, 'BETRAY_ALLIANCE'));
        assert.equals(100, applyRelationEvent(98, 'TRADE'));
        assert.equals(-35, applyRelationEvent(-5, 'INVADE'));
    });

    suite.test('送禮依價值 +10~+30', () => {
        assert.equals(10, giftRelationGain(500));
        assert.equals(20, giftRelationGain(2000));
        assert.equals(30, giftRelationGain(9000));
    });

    suite.test('DIPLOMAT 邦交 > 30 未結盟時擲骰結盟', () => {
        const self: DiplomacySelf = { profile: 'DIPLOMAT', troops: 3000, gold: 1000 };
        assert.equals('PROPOSE_ALLIANCE', kinds(aiDiplomacyIntents(self, OTHER, { value: 31, allied: false }, NOBODY_STRONG, () => 0.29)));
        assert.equals('', kinds(aiDiplomacyIntents(self, OTHER, { value: 31, allied: false }, NOBODY_STRONG, () => 0.3)));
        assert.equals('', kinds(aiDiplomacyIntents(self, OTHER, { value: 30, allied: false }, NOBODY_STRONG, () => 0)));
    });

    suite.test('金多且對方缺糧時提議以金換糧', () => {
        const self: DiplomacySelf = { profile: 'GUARDIAN', troops: 3000, gold: 3001 };
        const hungry = { ...OTHER, food: 2999 };
        assert.equals('PROPOSE_TRADE', kinds(aiDiplomacyIntents(self, hungry, { value: 1, allied: false }, NOBODY_STRONG, () => 0)));
        assert.equals('', kinds(aiDiplomacyIntents(self, hungry, { value: 0, allied: false }, NOBODY_STRONG, () => 0)));
    });

    suite.test('WARLORD 背叛兵力不到一半的盟友', () => {
        const self: DiplomacySelf = { profile: 'WARLORD', troops: 5000, gold: 0 };
        const weak = { ...OTHER, troops: 2499 };
        assert.equals('BETRAY_ALLIANCE', kinds(aiDiplomacyIntents(self, weak, { value: 80, allied: true }, NOBODY_STRONG, () => 0.39)));
        assert.equals('', kinds(aiDiplomacyIntents(self, { ...OTHER, troops: 2500 }, { value: 80, allied: true }, NOBODY_STRONG, () => 0)));
    });

    suite.test('同為 DIPLOMAT，榮譽與魅力高的諸侯結盟機率較高（軸值 50 為舊行為）', () => {
        const high: DiplomacySelf = { profile: 'DIPLOMAT', troops: 3000, gold: 0, axes: { honor: 95, charm: 90 } };
        const low: DiplomacySelf = { profile: 'DIPLOMAT', troops: 3000, gold: 0, axes: { honor: 10, charm: 20 } };
        const mid: DiplomacySelf = { profile: 'DIPLOMAT', troops: 3000, gold: 0, axes: { honor: 50, charm: 50 } };
        const rel = { value: 31, allied: false };
        // 高：0.3 × 1.68 ≈ 0.50；低：0.3 × 0.44 ≈ 0.13；中：0.30
        assert.equals('PROPOSE_ALLIANCE', kinds(aiDiplomacyIntents(high, OTHER, rel, NOBODY_STRONG, () => 0.35)));
        assert.equals('', kinds(aiDiplomacyIntents(low, OTHER, rel, NOBODY_STRONG, () => 0.35)));
        assert.equals('', kinds(aiDiplomacyIntents(mid, OTHER, rel, NOBODY_STRONG, () => 0.35)));
        assert.equals('PROPOSE_ALLIANCE', kinds(aiDiplomacyIntents(mid, OTHER, rel, NOBODY_STRONG, () => 0.29)));
    });

    suite.test('WARLORD 貪婪高、榮譽低者背叛機率較高', () => {
        const greedy: DiplomacySelf = { profile: 'WARLORD', troops: 5000, gold: 0, axes: { greed: 95, honor: 5 } };
        const honorable: DiplomacySelf = { profile: 'WARLORD', troops: 5000, gold: 0, axes: { greed: 10, honor: 95 } };
        const weak = { ...OTHER, troops: 2000 };
        const rel = { value: 80, allied: true };
        // 貪婪：0.4 × 1.54 ≈ 0.62；榮譽：0.4 × 0.49 ≈ 0.20
        assert.equals('BETRAY_ALLIANCE', kinds(aiDiplomacyIntents(greedy, weak, rel, NOBODY_STRONG, () => 0.45)));
        assert.equals('', kinds(aiDiplomacyIntents(honorable, weak, rel, NOBODY_STRONG, () => 0.45)));
    });

    suite.test('強國兵力超過自己兩倍時向他國提議反霸權同盟', () => {
        const self: DiplomacySelf = { profile: 'GUARDIAN', troops: 2000, gold: 0 };
        const hegemon: StrongestNation = { id: 'wei', troops: 4001, isSelf: false };
        assert.equals('PROPOSE_ANTI_HEGEMONY', kinds(aiDiplomacyIntents(self, OTHER, { value: -19, allied: false }, hegemon, () => 0)));
        assert.equals('', kinds(aiDiplomacyIntents(self, OTHER, { value: -20, allied: false }, hegemon, () => 0)));
        assert.equals('', kinds(aiDiplomacyIntents(self, { ...OTHER, id: 'wei' }, { value: 0, allied: false }, hegemon, () => 0)));
    });

    suite.test('反霸權邊界：強國恰為兩倍不提議；強國是自己或已結盟時不提議', () => {
        const self: DiplomacySelf = { profile: 'GUARDIAN', troops: 2000, gold: 0 };
        const exactlyDouble: StrongestNation = { id: 'wei', troops: 4000, isSelf: false };
        const selfStrongest: StrongestNation = { id: 'me', troops: 9000, isSelf: true };
        assert.equals('', kinds(aiDiplomacyIntents(self, OTHER, { value: 0, allied: false }, exactlyDouble, () => 0)));
        assert.equals('', kinds(aiDiplomacyIntents(self, OTHER, { value: 0, allied: false }, selfStrongest, () => 0)));
        assert.equals('', kinds(aiDiplomacyIntents(self, OTHER, { value: 0, allied: true }, { id: 'wei', troops: 9000, isSelf: false }, () => 0)));
    });

    suite.test('結盟邊界：邦交需大於 30（恰 30 不結盟）；只有 DIPLOMAT 會提議結盟', () => {
        const diplomat: DiplomacySelf = { profile: 'DIPLOMAT', troops: 2000, gold: 0 };
        const guardian: DiplomacySelf = { profile: 'GUARDIAN', troops: 2000, gold: 0 };
        assert.equals('', kinds(aiDiplomacyIntents(diplomat, OTHER, { value: 30, allied: false }, NOBODY_STRONG, () => 0)));
        assert.equals('PROPOSE_ALLIANCE', kinds(aiDiplomacyIntents(diplomat, OTHER, { value: 31, allied: false }, NOBODY_STRONG, () => 0)));
        assert.equals('', kinds(aiDiplomacyIntents(guardian, OTHER, { value: 80, allied: false }, NOBODY_STRONG, () => 0)));
    });

    suite.test('結盟機率隨個性：榮譽與魅力皆 0 時機率約 0.06，皆 100 時約 0.54；缺軸與軸值 50 同舊行為', () => {
        const diplomat = (honor: number, charm: number): DiplomacySelf => ({
            profile: 'DIPLOMAT', troops: 2000, gold: 0, axes: { honor, charm },
        });
        const rel = { value: 60, allied: false };
        assert.equals('', kinds(aiDiplomacyIntents(diplomat(0, 0), OTHER, rel, NOBODY_STRONG, () => 0.1)));
        assert.equals('PROPOSE_ALLIANCE', kinds(aiDiplomacyIntents(diplomat(100, 100), OTHER, rel, NOBODY_STRONG, () => 0.5)));
        assert.equals('', kinds(aiDiplomacyIntents(diplomat(100, 100), OTHER, rel, NOBODY_STRONG, () => 0.55)));
        const noAxes: DiplomacySelf = { profile: 'DIPLOMAT', troops: 2000, gold: 0 };
        const emptyAxes: DiplomacySelf = { ...noAxes, axes: {} };
        assert.equals('PROPOSE_ALLIANCE', kinds(aiDiplomacyIntents(noAxes, OTHER, rel, NOBODY_STRONG, () => 0.29)));
        assert.equals('', kinds(aiDiplomacyIntents(noAxes, OTHER, rel, NOBODY_STRONG, () => 0.31)));
        assert.equals('PROPOSE_ALLIANCE', kinds(aiDiplomacyIntents(emptyAxes, OTHER, rel, NOBODY_STRONG, () => 0.29)));
    });

    suite.test('交易邊界：邦交需大於 0；金需大於 3000；對方糧需小於 3000', () => {
        const self = (gold: number): DiplomacySelf => ({ profile: 'GUARDIAN', troops: 2000, gold });
        const ok = { value: 1, allied: false };
        assert.equals('', kinds(aiDiplomacyIntents(self(5000), OTHER, { value: 0, allied: false }, NOBODY_STRONG, () => 0)));
        assert.equals('', kinds(aiDiplomacyIntents(self(3000), { ...OTHER, food: 2999 }, ok, NOBODY_STRONG, () => 0)));
        assert.equals('PROPOSE_TRADE', kinds(aiDiplomacyIntents(self(3001), { ...OTHER, food: 2999 }, ok, NOBODY_STRONG, () => 0)));
        assert.equals('', kinds(aiDiplomacyIntents(self(5000), { ...OTHER, food: 3000 }, ok, NOBODY_STRONG, () => 0)));
        assert.equals('PROPOSE_TRADE', kinds(aiDiplomacyIntents(self(5000), { ...OTHER, food: 2999 }, ok, NOBODY_STRONG, () => 0)));
    });

    suite.test('背叛邊界：盟友兵力恰為己方一半不背叛，低於才背叛；非 WARLORD 或非盟友不背叛', () => {
        const warlord = (greed: number, honor: number): DiplomacySelf => ({
            profile: 'WARLORD', troops: 2000, gold: 0, axes: { greed, honor },
        });
        const allied = { value: 50, allied: true };
        assert.equals('', kinds(aiDiplomacyIntents(warlord(50, 50), { ...OTHER, troops: 1000 }, allied, NOBODY_STRONG, () => 0)));
        assert.equals('BETRAY_ALLIANCE', kinds(aiDiplomacyIntents(warlord(50, 50), { ...OTHER, troops: 999 }, allied, NOBODY_STRONG, () => 0)));
        const diplomat: DiplomacySelf = { profile: 'DIPLOMAT', troops: 2000, gold: 0 };
        assert.equals('', kinds(aiDiplomacyIntents(diplomat, { ...OTHER, troops: 1 }, allied, NOBODY_STRONG, () => 0)));
        assert.equals('', kinds(aiDiplomacyIntents(warlord(50, 50), { ...OTHER, troops: 1 }, { value: 50, allied: false }, NOBODY_STRONG, () => 0)));
    });

    suite.test('背叛機率極端：貪婪 100、榮譽 0 約 0.64；貪婪 0、榮譽 100 約 0.16', () => {
        const weak = { ...OTHER, troops: 100 };
        const allied = { value: 50, allied: true };
        const greedy: DiplomacySelf = { profile: 'WARLORD', troops: 2000, gold: 0, axes: { greed: 100, honor: 0 } };
        const honorable: DiplomacySelf = { profile: 'WARLORD', troops: 2000, gold: 0, axes: { greed: 0, honor: 100 } };
        assert.equals('BETRAY_ALLIANCE', kinds(aiDiplomacyIntents(greedy, weak, allied, NOBODY_STRONG, () => 0.6)));
        assert.equals('', kinds(aiDiplomacyIntents(greedy, weak, allied, NOBODY_STRONG, () => 0.65)));
        assert.equals('BETRAY_ALLIANCE', kinds(aiDiplomacyIntents(honorable, weak, allied, NOBODY_STRONG, () => 0.15)));
        assert.equals('', kinds(aiDiplomacyIntents(honorable, weak, allied, NOBODY_STRONG, () => 0.2)));
    });

    return suite;
}
