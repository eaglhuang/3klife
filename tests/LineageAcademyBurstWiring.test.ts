/**
 * LineageAcademyBurstWiring — 學府入口接傳承爆發（PROG-2-burstfill）：
 * 有傳承的孩子在第 10 回合觸發爆發；沒有傳承資料不填、不觸發；存檔重入不重發。
 */
import { assert, TestSuite } from './TestRunner';
import {
    attachAcademyLineageBurst,
    buildAcademyLineageBurst,
    type AcademyBurstSourceLike,
} from '../assets/scripts/core/systems/LineageAcademyBridge';
import {
    createAcademySnapshot,
    resolveAcademyAction,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const REST = { actionType: 'REST' as const };

function makeSnapshot(childId: string, extra: Partial<AcademyStateSnapshot> = {}): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: 'world-burstfill',
        clanUuid: 'clan-burstfill',
        childId,
        academyId: AcademyId.YINGCHUAN,
        admissionTurn: 48,
        initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
    });
    const { injury: _i, yearTrainByStat: _t, yearRingByStat: _r, ...legacy } = base;
    return { ...legacy, ...extra } as AcademyStateSnapshot;
}

const teacher: AcademyBurstSourceLike = { sourceId: 'T1', stats: { str: 70, int: 40 } };
const grand: AcademyBurstSourceLike = { sourceId: 'G1', stats: { lea: 60, pol: 20 } };

export function createLineageAcademyBurstWiringSuite(): TestSuite {
    const suite = new TestSuite('LineageAcademyBurstWiring');

    suite.test('burstfill：有傳承師與祖代時組出爆發輸入（角色、屬性、方針、種子與孩子鍵）', () => {
        const burst = buildAcademyLineageBurst({
            teachers: [teacher], grands: [grand], worldSeed: 'seed-a', childId: 'kid', admissionTurn: 48,
        });
        assert.isTrue(burst !== undefined, '有傳承資料就要產出');
        assert.equals('steady', burst!.policy, '預設方針 steady');
        assert.equals('kid#48', burst!.childKey, '孩子鍵');
        assert.isTrue(Number.isInteger(burst!.saveSeed) && burst!.saveSeed >= 0, '種子為非負整數');
        assert.equals(2, burst!.contributors.length, '一位傳承師加一位祖代');
        assert.equals('teacher', burst!.contributors[0].role, '傳承師角色');
        assert.equals('str', burst!.contributors[0].attr, '傳承師取最高屬性');
        assert.equals('grand', burst!.contributors[1].role, '祖代角色');
        assert.equals('lea', burst!.contributors[1].attr, '祖代取最高屬性');
    });

    suite.test('burstfill：同一組輸入每次組出的種子相同（存檔可重現）', () => {
        const a = buildAcademyLineageBurst({ teachers: [teacher], grands: [], worldSeed: 'seed-a', childId: 'kid', admissionTurn: 48 });
        const b = buildAcademyLineageBurst({ teachers: [teacher], grands: [], worldSeed: 'seed-a', childId: 'kid', admissionTurn: 48 });
        const c = buildAcademyLineageBurst({ teachers: [teacher], grands: [], worldSeed: 'seed-b', childId: 'kid', admissionTurn: 48 });
        assert.equals(a!.saveSeed, b!.saveSeed, '同輸入同種子');
        assert.isTrue(a!.saveSeed !== c!.saveSeed, '不同世界種子換種子');
    });

    suite.test('burstfill：傳承師最多取 2 位、祖代最多取 4 位', () => {
        const many = (prefix: string): AcademyBurstSourceLike[] =>
            Array.from({ length: 6 }, (_, i) => ({ sourceId: `${prefix}${i}`, stats: { str: i + 1 } }));
        const burst = buildAcademyLineageBurst({ teachers: many('T'), grands: many('G'), worldSeed: 's', childId: 'kid', admissionTurn: 1 });
        assert.equals(2, burst!.contributors.filter((c) => c.role === 'teacher').length, '傳承師上限 2');
        assert.equals(4, burst!.contributors.filter((c) => c.role === 'grand').length, '祖代上限 4');
    });

    suite.test('burstfill：沒有傳承資料就不填（回傳 undefined，快照不長 lineageBurst 欄位）', () => {
        const burst = buildAcademyLineageBurst({ teachers: [], grands: [], worldSeed: 's', childId: 'kid', admissionTurn: 48 });
        assert.isTrue(burst === undefined, '無傳承不產出');
        const snap = attachAcademyLineageBurst(makeSnapshot('no-lineage'), burst);
        assert.isTrue(!('lineageBurst' in snap), '不長欄位');
    });

    suite.test('burstfill：有傳承的孩子在第 10 回合觸發爆發（12/11 使用者裁定：第 10、28 回合）', () => {
        const burst = buildAcademyLineageBurst({ teachers: [teacher], grands: [grand], worldSeed: 's', childId: 'kid', admissionTurn: 48 });
        const snap = attachAcademyLineageBurst(makeSnapshot('with-lineage', { currentTurn: 10 }), burst);
        const after = resolveAcademyAction(snap, REST);
        assert.isTrue(after.burstState !== undefined, '有 burstState');
        assert.equals(JSON.stringify([10]), JSON.stringify(after.burstState!.done), '第 10 回合已爆發');
        assert.isTrue(after.chronicles.some((c) => c.kind === 'LINEAGE_BURST'), '編年有傳承爆發');
    });

    suite.test('burstfill：沒有傳承的孩子在第 10 回合不觸發爆發', () => {
        const snap = attachAcademyLineageBurst(makeSnapshot('no-lineage-10', { currentTurn: 10 }), undefined);
        const after = resolveAcademyAction(snap, REST);
        assert.isTrue(after.burstState === undefined, '沒有傳承不爆發');
        assert.isTrue(!after.chronicles.some((c) => c.kind === 'LINEAGE_BURST'), '編年無傳承爆發');
    });

    suite.test('burstfill：存檔重入後同一爆發回合不重發', () => {
        const burst = buildAcademyLineageBurst({ teachers: [teacher], grands: [grand], worldSeed: 's', childId: 'kid', admissionTurn: 48 });
        const once = resolveAcademyAction(attachAcademyLineageBurst(makeSnapshot('reload', { currentTurn: 10 }), burst), REST);
        const reloaded = JSON.parse(JSON.stringify(once)) as AcademyStateSnapshot;
        const again = resolveAcademyAction({ ...reloaded, currentTurn: 10, pendingInterrupt: null, interruptOptions: [] }, REST);
        assert.equals(once.burstState!.triggered, again.burstState!.triggered, '觸發數不變');
        assert.equals(1, again.burstState!.history.length, '只有一筆歷史');
        const gainStats = (s: AcademyStateSnapshot) => JSON.stringify(s.stats);
        assert.equals(gainStats(once), gainStats(again), '屬性不再增加');
    });

    return suite;
}
