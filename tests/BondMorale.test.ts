/**
 * BondMorale.test.ts — 感情加成甲案（總PM 2026-12-23 核准）
 * 好感 ≥40 → 士氣 +1、≥80 → +2；整份出戰名單只取最高一對；缺資料 0；與義兄弟 +20 取大不疊加；正面表列（只有 field 開，未標類型＝關）；名單＝主將＋副將＋軍師；伺服器可依名單重算。
 */
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { bestBondPairOf, bondMoraleForValue, isBondMoraleBattle, bondRosterOf, buildBondMoraleInput, verifyBondMoraleInput, computeBondMorale, BOND_MORALE_ALLOWED_KINDS } from '../assets/scripts/core/systems/BondMoraleBonus';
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

let pairs: Record<string, number> = {};

/** 開戰前依名單（主將＋副將＋軍師）算一次加成；kind 預設 field */
function fixBond(ctrl: BattleController, roster: string[], kind: string | null | undefined = 'field') {
    return ctrl.configureBondMorale(kind, roster);
}

function openBattle(entries: Record<string, number>, dynamic: KinPairLike[] = []): BattleController {
    services().initialize();
    const ctrl = new BattleController();
    ctrl.initBattle(hero('liu-bei', Faction.Player), hero('e', Faction.Enemy));
    ctrl.dynamicRelations = dynamic;
    ctrl.bondPairValue = pairTable(entries);
    pairs = entries;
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
            fixBond(ctrl, ['liu-bei', 'guan-yu']);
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
        fixBond(sworn, ['liu-bei', 'merc-a', 'zhao-yun']);
        const u = sworn.tryDeployTroop(TroopType.Infantry, 0, undefined, { tally: { cardUid: 'merc-a', templateId: 'x' } }).unit!;
        assert.equals(20, u.morale);
        assert.equals(20, u.moraleFloor);
        const plain = openBattle({ 'liu-bei|zhang-fei': 90 });
        plain.sortieLineupIds = ['liu-bei', 'zhang-fei'];
        fixBond(plain, ['liu-bei', 'zhang-fei']);
        const p = plain.tryDeployTroop(TroopType.Infantry, 0, undefined, { tally: { cardUid: 'zhang-fei', templateId: 'x' } }).unit!;
        assert.equals(2, p.morale);
    });

    suite.test('正面表列：只有 field 開；未標、未知、排行／競技、siege／defense／duel 一律關', () => {
        assert.equals('field', BOND_MORALE_ALLOWED_KINDS.join(','));
        assert.isTrue(isBondMoraleBattle('field'));
        for (const k of ['ranked', 'ranking', 'arena', 'competitive', 'pvp', 'siege', 'defense', 'duel', 'unknown-kind', '', undefined, null]) {
            assert.isFalse(isBondMoraleBattle(k as string | undefined), String(k));
        }
        const ctrl = openBattle({ 'guan-yu|liu-bei': 90 });
        ctrl.sortieLineupIds = ['liu-bei', 'guan-yu'];
        fixBond(ctrl, ['liu-bei', 'guan-yu'], null);
        assert.equals(0, ctrl.tryDeployTroop(TroopType.Infantry, 0).unit!.morale, '未標類型＝關');
        const ranked = openBattle({ 'guan-yu|liu-bei': 90 });
        fixBond(ranked, ['liu-bei', 'guan-yu'], 'ranked');
        assert.equals(0, ranked.tryDeployTroop(TroopType.Infantry, 0).unit!.morale);
        // 沒呼叫 configureBondMorale（舊入口）＝關
        const legacy = openBattle({ 'guan-yu|liu-bei': 90 });
        legacy.sortieLineupIds = ['liu-bei', 'guan-yu'];
        assert.equals(0, legacy.tryDeployTroop(TroopType.Infantry, 0).unit!.morale);
    });

    suite.test('名單＝主將＋副將＋軍師：手牌虎符來源武將的配對不算；名單去空去重', () => {
        assert.equals('a,b,c', bondRosterOf('a', 'b', 'c').join(','));
        assert.equals('a', bondRosterOf('a', null, undefined).join(','));
        assert.equals('a,c', bondRosterOf('a', 'a', 'c').join(','));
        // 手牌來源武將 hand1／hand2 好感 90，但不在名單內 → 0
        const ctrl = openBattle({ 'hand1|hand2': 90, 'guan-yu|liu-bei': 40 });
        ctrl.sortieLineupIds = ['liu-bei', 'hand1', 'hand2'];
        const rec = fixBond(ctrl, bondRosterOf('liu-bei', 'guan-yu', null));
        assert.equals(1, rec.bonus, '只算主將＋副將那對 40');
        assert.equals('liu-bei,guan-yu', rec.roster.join(','));
        const only = openBattle({ 'hand1|hand2': 90 });
        only.sortieLineupIds = ['liu-bei', 'hand1', 'hand2'];
        assert.equals(0, fixBond(only, bondRosterOf('liu-bei', 'guan-yu', 'zhuge')).bonus, '虎符來源配對不計入');
        assert.equals(0, only.tryDeployTroop(TroopType.Infantry, 0).unit!.morale);
    });

    suite.test('開戰前算一次整場固定：之後好感變動、名單注入改變都不影響', () => {
        const ctrl = openBattle({ 'guan-yu|liu-bei': 80 });
        fixBond(ctrl, ['liu-bei', 'guan-yu']);
        ctrl.bondPairValue = () => 0;
        ctrl.sortieLineupIds = ['x', 'y'];
        assert.equals(2, ctrl.bondMoraleBonus());
        assert.equals(2, ctrl.tryDeployTroop(TroopType.Infantry, 0).unit!.morale);
        assert.equals(2, ctrl.getBondMoraleInput().bonus);
    });

    suite.test('伺服器重算：只靠 kind 與名單，同加成；客戶端謊報的 bonus 被糾正；名單超過三人只看前三', () => {
        const table = pairTable({ 'a|b': 85, 'b|c': 40, 'x|y': 100 });
        const rec = buildBondMoraleInput('field', ['a', 'b', 'c'], table);
        assert.equals(2, rec.bonus);
        const ok = verifyBondMoraleInput(rec, table);
        assert.equals(2, ok.bonus);
        assert.isTrue(ok.claimedMatches);
        const forged = verifyBondMoraleInput({ ...rec, bonus: 2, roster: ['b', 'c', 'q'] }, table);
        assert.equals(1, forged.bonus);
        assert.isFalse(forged.claimedMatches);
        assert.equals(0, verifyBondMoraleInput({ kind: 'ranked', roster: ['a', 'b'], bonus: 2 }, table).bonus);
        assert.equals(0, verifyBondMoraleInput({ kind: null, roster: ['a', 'b'], bonus: 2 }, table).bonus);
        assert.equals(0, verifyBondMoraleInput({ roster: ['x', 'y'], bonus: 2 } as never, table).bonus, '無 kind＝關');
        assert.equals(computeBondMorale('field', rec.roster, table), rec.bonus);
        assert.equals(0, verifyBondMoraleInput({ kind: 'field', roster: ['q', 'r', 's', 'x', 'y'], bonus: 2 }, table).bonus, '第四位以後不採信')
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
