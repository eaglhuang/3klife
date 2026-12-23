/**
 * BondMoraleServerVerify.test.ts — 感情加成伺服器重算接線（RankReplay.replayRankBattle）
 * 伺服器用自己的好感資料重算 bonus（0～2），以重算值為準；不一致只警示（bond_morale_mismatch），不失敗、不判輸；沒有 bondMorale＝0。
 */
import { TestSuite, assert } from './TestRunner';
import { type BattleInputLog } from '../assets/scripts/shared/battle/BattleInputLog';
import { replayRankBattle, BOND_MORALE_MISMATCH_WARNING, BOND_MORALE_UNVERIFIED_WARNING, type RankRoster } from '../assets/scripts/core/systems/RankReplay';
import { bondPairLookupFromSnapshot, buildBondMoraleInput, computeBondMorale } from '../assets/scripts/core/systems/BondMoraleBonus';

function roster(): RankRoster {
    return {
        player: { general: { name: '關羽', str: 95, int: 75, lea: 95, currentHp: 900, maxHp: 1000 }, troops: [{ currentHp: 300, attack: 40, type: 'cavalry' }], fortressHp: 500 },
        enemy: { general: { name: '華雄', str: 90, int: 40, lea: 80, currentHp: 1000, maxHp: 1000 }, troops: [{ currentHp: 320, attack: 38, type: 'infantry' }], fortressHp: 500 },
    };
}

function baseLog(bondMorale?: BattleInputLog['bondMorale']): BattleInputLog {
    return { v: 1, battleId: 'b1', seed: 'ab'.repeat(32), configVer: 'c1', ruleVer: 21, steps: [], ...(bondMorale ? { bondMorale } : {}) };
}

function pairTable(entries: Record<string, number>): (a: string, b: string) => number {
    return (a, b) => entries[[a, b].sort().join('|')] ?? 0;
}

export function createBondMoraleServerVerifySuite(): TestSuite {
    const suite = new TestSuite('BondMoraleServerVerify (感情加成伺服器重算)');
    const serverPairs = pairTable({ 'a|b': 85 });

    suite.test('不一致：用重算值、發 bond_morale_mismatch、不失敗、戰果不變', () => {
        const honest = replayRankBattle(baseLog(), roster(), serverPairs);
        const forged = replayRankBattle(baseLog({ kind: 'field', roster: ['a', 'b'], bonus: 2 }), roster(), pairTable({ 'a|b': 45 }));
        assert.equals(1, forged.bondMoraleBonus);
        assert.isTrue(forged.warnings.includes(BOND_MORALE_MISMATCH_WARNING));
        assert.equals(honest.result, forged.result);
        assert.equals(honest.score, forged.score);
        const lie = replayRankBattle(baseLog({ kind: 'field', roster: ['a', 'b'], bonus: 2 }), roster(), () => 0);
        assert.equals(0, lie.bondMoraleBonus);
        assert.equals(1, lie.warnings.length);
    });

    suite.test('一致：沒有警示', () => {
        const rec = buildBondMoraleInput('field', ['a', 'b'], serverPairs);
        const r = replayRankBattle(baseLog(rec), roster(), serverPairs);
        assert.equals(2, r.bondMoraleBonus);
        assert.equals(0, r.warnings.length);
    });

    suite.test('沒有 bondMorale：視為 0、無警示（舊存檔／舊客戶端不變）', () => {
        const r = replayRankBattle(baseLog(), roster(), serverPairs);
        assert.equals(0, r.bondMoraleBonus);
        assert.equals(0, r.warnings.length);
        const r2 = replayRankBattle(baseLog(), roster());
        assert.equals(r.outcomeHash, r2.outcomeHash);
    });

    suite.test('只靠名單重算：客戶端與伺服器同輸入同值，且永遠在 0～2', () => {
        const table = pairTable({ 'a|b': 100, 'b|c': 60, 'x|y': 39 });
        const rosters: string[][] = [[], ['a'], ['a', 'b'], ['b', 'c'], ['x', 'y'], ['a', 'b', 'c'], ['a', 'b', 'c', 'x', 'y']];
        for (const kind of ['field', 'ranked', null]) {
            for (const ids of rosters) {
                const client = buildBondMoraleInput(kind, ids.slice(0, 3), table).bonus;
                const server = replayRankBattle(baseLog({ kind, roster: ids.slice(0, 3), bonus: client }), roster(), table);
                assert.equals(client, server.bondMoraleBonus);
                assert.equals(computeBondMorale(kind, ids.slice(0, 3), table), server.bondMoraleBonus);
                assert.equals(0, server.warnings.length);
                assert.isTrue(server.bondMoraleBonus >= 0 && server.bondMoraleBonus <= 2);
            }
        }
        const huge = replayRankBattle(baseLog({ kind: 'field', roster: ['a', 'b'], bonus: 99 }), roster(), () => 9999);
        assert.isTrue(huge.bondMoraleBonus <= 2);
    });

    suite.test('三態分開：一致無警示、不符 mismatch、伺服器沒資料 unverified（都用重算值）', () => {
        const claim = { kind: 'field', roster: ['a', 'b'], bonus: 2 };
        const match = replayRankBattle(baseLog(claim), roster(), serverPairs, true);
        assert.equals(2, match.bondMoraleBonus);
        assert.equals(0, match.warnings.length);
        const mismatch = replayRankBattle(baseLog(claim), roster(), pairTable({ 'a|b': 45 }), true);
        assert.equals(1, mismatch.bondMoraleBonus);
        assert.equals(BOND_MORALE_MISMATCH_WARNING, mismatch.warnings[0]);
        const unverified = replayRankBattle(baseLog(claim), roster(), () => 0, false);
        assert.equals(0, unverified.bondMoraleBonus);
        assert.equals(1, unverified.warnings.length);
        assert.equals(BOND_MORALE_UNVERIFIED_WARNING, unverified.warnings[0]);
    });

    suite.test('unverified 不算 mismatch、不判輸、戰果與誠實紀錄相同、加成夾在 0～2', () => {
        const honest = replayRankBattle(baseLog(), roster());
        const unv = replayRankBattle(baseLog({ kind: 'field', roster: ['a', 'b'], bonus: 99 }), roster(), () => 9999, false);
        assert.isFalse(unv.warnings.includes(BOND_MORALE_MISMATCH_WARNING));
        assert.equals(honest.result, unv.result);
        assert.equals(honest.score, unv.score);
        assert.isTrue(unv.bondMoraleBonus >= 0 && unv.bondMoraleBonus <= 2);
        const noClaim = replayRankBattle(baseLog(), roster(), () => 0, false);
        assert.equals(0, noClaim.warnings.length);
    });

    suite.test('伺服器查詢：由存檔 friendshipPairs 取值；沒存檔或無法解析＝無資料', () => {
        assert.isFalse(bondPairLookupFromSnapshot(undefined).available);
        assert.isFalse(bondPairLookupFromSnapshot('not json').available);
        const lk = bondPairLookupFromSnapshot(JSON.stringify({ friendshipPairs: { 'a|b': 85 } }));
        assert.isTrue(lk.available);
        assert.equals(85, lk.pairValue('b', 'a'));
        assert.equals(0, lk.pairValue('a', 'c'));
        const rec = buildBondMoraleInput('field', ['a', 'b'], lk.pairValue);
        const r = replayRankBattle(baseLog(rec), roster(), lk.pairValue, lk.available);
        assert.equals(2, r.bondMoraleBonus);
        assert.equals(0, r.warnings.length);
    });

    suite.test('配對值夾到 -100～100（伺服器端）', () => {
        const hi = bondPairLookupFromSnapshot(JSON.stringify({ friendshipPairs: { 'a|b': 150 } }));
        assert.equals(100, hi.pairValue('a', 'b'));
        const lo = bondPairLookupFromSnapshot(JSON.stringify({ friendshipPairs: { 'a|b': -150 } }));
        assert.equals(-100, lo.pairValue('a', 'b'));
        const r = replayRankBattle(baseLog({ kind: 'field', roster: ['a', 'b'], bonus: 2 }), roster(), hi.pairValue, hi.available);
        assert.equals(2, r.bondMoraleBonus);
        assert.equals(0, r.warnings.length);
    });

    suite.test('非數字（字串、NaN、null、物件）視為缺：該對取 0，其他對照常', () => {
        const lk = bondPairLookupFromSnapshot(JSON.stringify({ friendshipPairs: { 'a|b': 'abc', 'a|c': null, 'b|c': { x: 1 }, 'c|d': 90 } }));
        assert.isTrue(lk.available);
        assert.equals(0, lk.pairValue('a', 'b'));
        assert.equals(0, lk.pairValue('a', 'c'));
        assert.equals(0, lk.pairValue('b', 'c'));
        assert.equals(90, lk.pairValue('c', 'd'));
        assert.equals(0, bondPairLookupFromSnapshot(JSON.stringify({ friendshipPairs: { 'a|b': 'abc' } })).pairValue('a', 'b'));
    });

    suite.test('friendshipPairs 存在但這一對缺：verified 0，無 unverified 警示', () => {
        const lk = bondPairLookupFromSnapshot(JSON.stringify({ friendshipPairs: { 'a|b': 85 } }));
        assert.isTrue(lk.available);
        const r = replayRankBattle(baseLog({ kind: 'field', roster: ['a', 'c'], bonus: 0 }), roster(), lk.pairValue, lk.available);
        assert.equals(0, r.bondMoraleBonus);
        assert.equals(0, r.warnings.length);
        assert.isFalse(r.warnings.includes(BOND_MORALE_UNVERIFIED_WARNING));
        const empty = bondPairLookupFromSnapshot(JSON.stringify({ friendshipPairs: {} }));
        assert.isTrue(empty.available);
        const r2 = replayRankBattle(baseLog({ kind: 'field', roster: ['a', 'c'], bonus: 0 }), roster(), empty.pairValue, empty.available);
        assert.equals(0, r2.warnings.length);
    });

    suite.test('快照有效但沒有 friendshipPairs 鍵：verified 0，無 unverified 警示（客戶端好感表為空時會省略此鍵）', () => {
        for (const body of ['{}', JSON.stringify({ other: 1 })]) {
            const lk = bondPairLookupFromSnapshot(body);
            assert.isTrue(lk.available);
            assert.equals(0, lk.pairValue('a', 'b'));
            const r = replayRankBattle(baseLog({ kind: 'field', roster: ['a', 'b'], bonus: 0 }), roster(), lk.pairValue, lk.available);
            assert.equals(0, r.bondMoraleBonus);
            assert.equals(0, r.warnings.length);
            assert.isFalse(r.warnings.includes(BOND_MORALE_UNVERIFIED_WARNING));
        }
    });

    suite.test('沒有快照（undefined／null／空字串）：unverified 警示', () => {
        for (const body of [undefined, null, '']) {
            const lk = bondPairLookupFromSnapshot(body);
            assert.isFalse(lk.available);
            const r = replayRankBattle(baseLog({ kind: 'field', roster: ['a', 'b'], bonus: 2 }), roster(), lk.pairValue, lk.available);
            assert.equals(0, r.bondMoraleBonus);
            assert.equals(1, r.warnings.length);
            assert.equals(BOND_MORALE_UNVERIFIED_WARNING, r.warnings[0]);
        }
    });

    suite.test('快照無法解析：unverified 警示', () => {
        for (const body of ['not json', '{"friendshipPairs":']) {
            const lk = bondPairLookupFromSnapshot(body);
            assert.isFalse(lk.available);
            const r = replayRankBattle(baseLog({ kind: 'field', roster: ['a', 'b'], bonus: 2 }), roster(), lk.pairValue, lk.available);
            assert.equals(1, r.warnings.length);
            assert.equals(BOND_MORALE_UNVERIFIED_WARNING, r.warnings[0]);
        }
    });

    suite.test('friendshipPairs 鍵存在但不是一般物件（null、陣列、字串、數字）：unverified 警示', () => {
        for (const v of [null, [], [['a|b', 85]], 'a|b', 85, true]) {
            const lk = bondPairLookupFromSnapshot(JSON.stringify({ friendshipPairs: v }));
            assert.isFalse(lk.available);
            const r = replayRankBattle(baseLog({ kind: 'field', roster: ['a', 'b'], bonus: 2 }), roster(), lk.pairValue, lk.available);
            assert.equals(0, r.bondMoraleBonus);
            assert.equals(1, r.warnings.length);
            assert.equals(BOND_MORALE_UNVERIFIED_WARNING, r.warnings[0]);
        }
    });

    return suite;
}
