/**
 * BondMorale.test.ts — 感情加成甲案（總PM 2026-12-23 核准）
 * 好感 ≥40 → 士氣 +1、≥80 → +2；整份出戰名單只取最高一對；缺資料 0；與義兄弟 +20 取大不疊加；排行／競技關閉。
 */
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { bestBondPairOf, bondMoraleForValue, isBondMoraleBattle } from '../assets/scripts/core/systems/BondMoraleBonus';
import type { KinPairLike } from '../assets/scripts/core/systems/KinBattleEffects';
import type { TallyBattleInfo } from '../assets/scripts/core/systems/TigerTallyStar';
import { TestSuite, assert } from './TestRunner';

function hero(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 100000, maxSp: 100, initialSp: 0, str: 60, int: 60, lea: 60, luk: 0,
        skillId: 'cao-cao-tactics', battlePrimarySkillId: 'cao-cao-tactics', tacticSlots: [], ultimateSlots: [],
    });
}

function pairTable(entries: Record<string, number>): (a: string, b: string) => number {
    return (a, b) => entries[[a, b].sort().join('|')] ?? 0;
}

function openBattle(entries: Record<string, number>, dynamic: KinPairLike[] = []): BattleController {
    services().initialize();
    const ctrl = new BattleController();
    ctrl.initBattle(hero('liu-bei', Faction.Player), hero('e', Faction.Enemy));
    ctrl.dynamicRelations = dynamic;
    ctrl.bondPairValue = pairTable(entries);
    ctrl.tallyInfoOf = (tallyId) => ({ sourceTemplateId: tallyId, star: 1, templateId: tallyId } as unknown as TallyBattleInfo);
    return ctrl;
}

export function createBondMoraleSuite(): TestSuite {
    const suite = new TestSuite('BondMorale (感情加成甲案 1223)');

    suite.test('門檻：39→0、40→1、79→1、80→2、100→2；缺值／非數字→0', () => {
        assert.equals(0, bondMoraleForValue(39));
        assert.equals(1, bondMoraleForValue(40));
        assert.equals(1, bondMoraleForValue(79));
        assert.equals(2, bondMoraleForValue(80));
        assert.equals(2, bondMoraleForValue(100));
        assert.equals(0, bondMoraleForValue(-50));
        assert.equals(0, bondMoraleForValue(undefined));
        assert.equals(0, bondMoraleForValue(Number.NaN));
    });

    suite.test('只取最高一對、不相加：三人兩對 80 與 40 → +2，不是 +3', () => {
        const r = bestBondPairOf(['a', 'b', 'c'], pairTable({ 'a|b': 80, 'b|c': 40, 'a|c': 40 }));
        assert.equals(2, r.bonus);
        assert.equals('a,b', (r.pair ?? []).join(','));
        assert.equals(1, bestBondPairOf(['a', 'b', 'c'], pairTable({ 'a|b': 40, 'b|c': 40, 'a|c': 79 })).bonus);
    });

    suite.test('缺資料＝0：沒有好感紀錄、單人名單、重複 id', () => {
        assert.equals(0, bestBondPairOf(['a', 'b'], () => 0).bonus);
        assert.equals(0, bestBondPairOf(['a'], () => 99).bonus);
        assert.equals(0, bestBondPairOf(['a', 'a'], () => 99).bonus);
        assert.isTrue(bestBondPairOf(['a', 'b'], () => 0).pair === null);
    });

    suite.test('戰場：好感 40 → 部署部隊士氣 +1（無虎符也算），80 → +2，39 → 0', () => {
        const mk = (v: number) => {
            const ctrl = openBattle({ 'guan-yu|liu-bei': v });
            ctrl.sortieLineupIds = ['liu-bei', 'guan-yu'];
            return ctrl.tryDeployTroop(TroopType.Infantry, 0).unit!;
        };
        assert.equals(0, mk(39).morale);
        assert.equals(1, mk(40).morale);
        assert.equals(1, mk(79).morale);
        assert.equals(2, mk(80).morale);
        assert.equals(0, mk(80).moraleTurns, '常駐下限，不開始計時');
    });

    suite.test('與義兄弟 +20 取大不疊加：義兄弟在場 → 20（不是 22）；沒義兄弟 → 2', () => {
        const oath: KinPairLike[] = [{ uidA: 'merc-a', uidB: 'zhao-yun', type: 'DYNAMIC_SWORN' }];
        const sworn = openBattle({ 'merc-a|zhao-yun': 90 }, oath);
        sworn.sortieLineupIds = ['liu-bei', 'merc-a', 'zhao-yun'];
        const u = sworn.tryDeployTroop(TroopType.Infantry, 0, undefined, { tally: { cardUid: 'merc-a', templateId: 'x' } }).unit!;
        assert.equals(20, u.morale);
        assert.equals(20, u.moraleFloor);
        const plain = openBattle({ 'liu-bei|zhang-fei': 90 });
        plain.sortieLineupIds = ['liu-bei', 'zhang-fei'];
        const p = plain.tryDeployTroop(TroopType.Infantry, 0, undefined, { tally: { cardUid: 'zhang-fei', templateId: 'x' } }).unit!;
        assert.equals(2, p.morale);
    });

    suite.test('排行／競技戰關閉；一般戰類型與缺省開啟；bondMoraleEnabled=false 不加成', () => {
        for (const k of ['ranked', 'ranking', 'arena', 'competitive']) assert.isFalse(isBondMoraleBattle(k), k);
        for (const k of ['field', 'siege', 'defense', 'duel', undefined, null]) assert.isTrue(isBondMoraleBattle(k as string | undefined), String(k));
        const ctrl = openBattle({ 'guan-yu|liu-bei': 90 });
        ctrl.sortieLineupIds = ['liu-bei', 'guan-yu'];
        ctrl.bondMoraleEnabled = false;
        assert.equals(0, ctrl.tryDeployTroop(TroopType.Infantry, 0).unit!.morale);
    });

    suite.test('預設（沒注入好感查詢）＝無加成：舊存檔行為不變', () => {
        services().initialize();
        const ctrl = new BattleController();
        ctrl.initBattle(hero('liu-bei', Faction.Player), hero('e', Faction.Enemy));
        ctrl.sortieLineupIds = ['liu-bei', 'guan-yu'];
        assert.equals(0, ctrl.tryDeployTroop(TroopType.Infantry, 0).unit!.morale);
    });

    return suite;
}
