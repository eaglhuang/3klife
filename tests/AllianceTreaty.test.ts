/**
 * AllianceTreaty.test.ts — 結盟流程與毀約純邏輯單元測試（規格 doc_spec_1596 §5.12）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    allianceAcceptChance,
    allianceTreatyTuning,
    betrayAlliance,
    checkProposeAlliance,
    proposeAlliance,
    type AllianceTreatyTuning,
    type TreatyContext,
    type TreatyNation,
    type TreatyWorld,
} from '../assets/scripts/core/systems/diplomacy/AllianceTreaty';

const ALWAYS_ACCEPT = (): number => 0;
const ALWAYS_REFUSE = (): number => 0.999999;

function nation(id: string, over: Partial<TreatyNation> = {}): TreatyNation {
    return { id, relation: 50, allied: false, atWar: false, honor: 50, ambition: 50, caution: 50, power: 100, ...over };
}

function worldOf(...nations: TreatyNation[]): TreatyWorld {
    return { nations };
}

function ctx(over: Partial<TreatyContext> = {}): TreatyContext {
    return { season: 10, playerPower: 200, ...over };
}

function alliedWorld(count: number, extra: TreatyNation[] = []): TreatyWorld {
    const allies = Array.from({ length: count }, (_, i) => nation(`ally${i}`, { allied: true, relation: 80 }));
    return worldOf(...allies, ...extra);
}

export function createAllianceTreatySuite(): TestSuite {
    const suite = new TestSuite('AllianceTreaty');

    suite.test('JSON 數值：門檻 40、上限 3、拒絕封 2 季、重結封 8 季、毀約 −80／名聲 −30', () => {
        const t = allianceTreatyTuning();
        assert.equals(40, t.allianceMinRelation);
        assert.equals(3, t.maxAllies);
        assert.equals(2, t.refuseBlockSeasons);
        assert.equals(8, t.rejoinBlockSeasons);
        assert.equals(-80, t.betrayRelationDelta);
        assert.equals(-30, t.betrayRenown);
        assert.equals(0.05, t.pAcceptMin);
        assert.equals(0.9, t.pAcceptMax);
    });

    suite.test('pAccept 公式：邦交 60、其餘個性 50、無共同敵人、無盟約 → 0.42', () => {
        const p = allianceAcceptChance({
            relation: 60, honor: 50, ambition: 50, caution: 50,
            commonEnemy: false, playerStronger: true, nationAllyCount: 0,
        });
        assert.inRange(p, 0.4199, 0.4201);
    });

    suite.test('pAccept 夾在 0.05～0.90', () => {
        const low = allianceAcceptChance({
            relation: -100, honor: 0, ambition: 100, caution: 100,
            commonEnemy: false, playerStronger: false, nationAllyCount: 3,
        });
        const high = allianceAcceptChance({
            relation: 100, honor: 100, ambition: 100, caution: 0,
            commonEnemy: true, playerStronger: true, nationAllyCount: 0,
        });
        assert.equals(0.05, low);
        assert.equals(0.9, high);
    });

    suite.test('pAccept：共同敵人 +0.15、對方盟約滿 3 個 −0.20、野心依國力方向翻號', () => {
        const base = { relation: 40, honor: 50, ambition: 50, caution: 50, playerStronger: true, nationAllyCount: 0 };
        const plain = allianceAcceptChance({ ...base, commonEnemy: false });
        const enemy = allianceAcceptChance({ ...base, commonEnemy: true });
        const full = allianceAcceptChance({ ...base, commonEnemy: false, nationAllyCount: 3 });
        assert.inRange(enemy - plain, 0.1499, 0.1501);
        assert.inRange(full - plain, -0.2001, -0.1999);
        const ambStronger = allianceAcceptChance({ ...base, commonEnemy: false, ambition: 80 });
        const ambWeaker = allianceAcceptChance({ ...base, commonEnemy: false, ambition: 80, playerStronger: false });
        assert.inRange(ambStronger - plain, 0.0299, 0.0301);
        assert.inRange(ambWeaker - plain, -0.0301, -0.0299);
    });

    suite.test('邦交低於 40 不能提出結盟（RELATION_TOO_LOW）', () => {
        const w = worldOf(nation('wei', { relation: 39 }));
        const r = checkProposeAlliance(w, 'wei', ctx());
        assert.isFalse(r.ok);
        if (!r.ok) assert.equals('RELATION_TOO_LOW', r.reason);
    });

    suite.test('答應：allied=true、邦交 +30、不設到期欄位（永久）', () => {
        const w = worldOf(nation('wu', { relation: 60 }));
        const r = proposeAlliance(w, 'wu', ctx(), ALWAYS_ACCEPT);
        assert.isTrue(r.ok);
        assert.isTrue(r.accepted === true);
        const n = r.world.nations[0];
        assert.isTrue(n.allied);
        assert.equals(90, n.relation);
        assert.isFalse('allianceUntil' in n);
        assert.isFalse('allianceExpires' in n);
    });

    suite.test('被拒：邦交不扣，2 季內不能再提，第 2 季後可再提', () => {
        const w = worldOf(nation('shu', { relation: 60 }));
        const refused = proposeAlliance(w, 'shu', ctx({ season: 10 }), ALWAYS_REFUSE);
        assert.isTrue(refused.accepted === false);
        assert.equals(60, refused.world.nations[0].relation);
        assert.equals(12, refused.world.nations[0].proposalBlockedUntil as number);
        const at11 = checkProposeAlliance(refused.world, 'shu', ctx({ season: 11 }));
        assert.isFalse(at11.ok);
        if (!at11.ok) assert.equals('PROPOSAL_BLOCKED', at11.reason);
        const at12 = checkProposeAlliance(refused.world, 'shu', ctx({ season: 12 }));
        assert.isTrue(at12.ok);
    });

    suite.test('玩家最多 3 個盟友：滿 3 個時第 4 個不能提', () => {
        const extra = nation('target', { relation: 70 });
        const w = alliedWorld(3, [extra]);
        const r = checkProposeAlliance(w, 'target', ctx());
        assert.isFalse(r.ok);
        if (!r.ok) assert.equals('ALLIANCE_FULL', r.reason);
        const two = alliedWorld(2, [extra]);
        assert.isTrue(checkProposeAlliance(two, 'target', ctx()).ok);
    });

    suite.test('已結盟、交戰中、未知勢力都不能再提', () => {
        const w = worldOf(
            nation('a', { allied: true, relation: 80 }),
            nation('b', { atWar: true, relation: 80 }),
        );
        const allied = checkProposeAlliance(w, 'a', ctx());
        const war = checkProposeAlliance(w, 'b', ctx());
        const unknown = checkProposeAlliance(w, 'zz', ctx());
        if (!allied.ok) assert.equals('ALREADY_ALLIED', allied.reason);
        if (!war.ok) assert.equals('AT_WAR', war.reason);
        if (!unknown.ok) assert.equals('UNKNOWN_NATION', unknown.reason);
    });

    suite.test('毀約：解盟、邦交 −80、名聲 −30 經回呼傳出、8 季內不可重結', () => {
        const w = worldOf(nation('lu', { allied: true, relation: 90 }));
        const renown: Array<{ delta: number; reason: string }> = [];
        const r = betrayAlliance(w, 'lu', ctx({ season: 20 }), {
            onRenownChange: (delta, reason) => renown.push({ delta, reason }),
        });
        assert.isTrue(r.ok);
        const n = r.world.nations[0];
        assert.isFalse(n.allied);
        assert.equals(10, n.relation);
        assert.equals(28, n.rejoinBlockedUntil as number);
        assert.equals(1, renown.length);
        assert.equals(-30, renown[0].delta);
        assert.equals('BETRAY_ALLIANCE', renown[0].reason);
        assert.equals(-30, r.renownDelta);

        const relaxed = worldOf({ ...n, relation: 60 });
        const at27 = checkProposeAlliance(relaxed, 'lu', ctx({ season: 27 }));
        if (!at27.ok) assert.equals('REJOIN_BLOCKED', at27.reason);
        assert.isTrue(checkProposeAlliance(relaxed, 'lu', ctx({ season: 28 })).ok);
    });

    suite.test('毀約其他勢力扣分：honor 50 → −3、honor 95 → −5、honor 30 → −2', () => {
        const w = worldOf(
            nation('victim', { allied: true, relation: 80 }),
            nation('mid', { honor: 50, relation: 50 }),
            nation('noble', { honor: 95, relation: 50 }),
            nation('petty', { honor: 30, relation: 50 }),
        );
        const r = betrayAlliance(w, 'victim', ctx());
        assert.equals(-3, r.worldDeltas['mid']);
        assert.equals(-5, r.worldDeltas['noble']);
        assert.equals(-2, r.worldDeltas['petty']);
        const mid = r.world.nations.find((n) => n.id === 'mid');
        assert.equals(47, mid?.relation as number);
    });

    suite.test('與被背叛者友好的勢力扣分 ×1.5（base 3 → −5）', () => {
        const w = worldOf(
            nation('victim', { allied: true, relation: 80 }),
            nation('friend', { honor: 50, relation: 50 }),
        );
        const r = betrayAlliance(w, 'victim', ctx({
            relationBetween: (a, b) => (a === 'friend' && b === 'victim' ? 60 : undefined),
        }));
        assert.equals(-5, r.worldDeltas['friend']);
    });

    suite.test('與被背叛者敵對（邦交 ≤ −40）的勢力只扣 −1', () => {
        const w = worldOf(
            nation('victim', { allied: true, relation: 80 }),
            nation('foe', { honor: 95, relation: 50 }),
        );
        const r = betrayAlliance(w, 'victim', ctx({
            relationBetween: (a, b) => (a === 'foe' && b === 'victim' ? -40 : undefined),
        }));
        assert.equals(-1, r.worldDeltas['foe']);
    });

    suite.test('勢力間邦交不明時只套基本扣分；已滅亡勢力不扣', () => {
        const w = worldOf(
            nation('victim', { allied: true, relation: 80 }),
            nation('unknown', { honor: 50, relation: 50 }),
            nation('dead', { honor: 50, relation: 50, fallen: true }),
        );
        const r = betrayAlliance(w, 'victim', ctx());
        assert.equals(-3, r.worldDeltas['unknown']);
        assert.isFalse('dead' in r.worldDeltas);
    });

    suite.test('基本扣分夾在 [1, 8]（自訂數值測上限）', () => {
        const base = allianceTreatyTuning();
        const big: AllianceTreatyTuning = { ...base, worldRelationBase: 20 };
        const w = worldOf(
            nation('victim', { allied: true, relation: 80 }),
            nation('other', { honor: 50, relation: 50 }),
        );
        const r = betrayAlliance(w, 'victim', ctx(), {}, big);
        assert.equals(-8, r.worldDeltas['other']);
    });

    suite.test('未結盟者不能毀約；無回呼時毀約仍可運作', () => {
        const w = worldOf(nation('x', { relation: 50 }));
        const bad = betrayAlliance(w, 'x', ctx());
        assert.isFalse(bad.ok);
        const w2 = worldOf(nation('y', { allied: true, relation: 80 }));
        assert.isTrue(betrayAlliance(w2, 'y', ctx()).ok);
    });

    suite.test('AI 盟約滿 3 個時，對玩家的答應機率少 0.20（經 proposeAlliance 接線）', () => {
        const base = nation('kong', { relation: 60, allyCount: 0 });
        const full = nation('kong', { relation: 60, allyCount: 3 });
        const a = proposeAlliance(worldOf(base), 'kong', ctx(), ALWAYS_REFUSE);
        const b = proposeAlliance(worldOf(full), 'kong', ctx(), ALWAYS_REFUSE);
        assert.inRange((a.pAccept as number) - (b.pAccept as number), 0.1999, 0.2001);
    });

    return suite;
}
