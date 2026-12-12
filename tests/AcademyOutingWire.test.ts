/**
 * 出遊結算接線：勁敵互動寫進存檔、連鎖段掛成打斷點、舊存檔相容、成就計數讀得到
 */
import { assert, TestSuite } from './TestRunner';
import { academyRunCountersOf } from '../assets/scripts/core/systems/nurture/AcademyAchievementSettle';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

function fresh(seed: string, chains: boolean): AcademyStateSnapshot {
    const s = createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL, eventChains: chains,
    }, YINGCHUAN_GIMMICK);
    return { ...s, energy: 40 };
}

/** 每個種子在春、夏各出遊一次（四個去處輪流），收集結果 */
function outings(chains: boolean): AcademyStateSnapshot[] {
    const out: AcademyStateSnapshot[] = [];
    for (let i = 0; i < 60; i++) {
        for (const turn of [2, 8]) {
            for (const place of ['market', 'teahouse', 'hill', 'garden']) {
                const s = { ...fresh(`w-${i}`, chains), currentTurn: turn };
                try { out.push(resolveAcademyAction(s, { actionType: 'OUTING', selectedOptionId: place }, YINGCHUAN_GIMMICK)); } catch { /* 該季已用完等 */ }
            }
        }
    }
    return out;
}

export function createAcademyOutingWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingWire (出遊結算接線)');

    suite.test('舊存檔沒有 rivalRecords：成就計數為 0，不丟錯', () => {
        const old = fresh('old', false);
        assert.isTrue(old.rivalRecords === undefined);
        assert.equals(0, academyRunCountersOf(old).rivalMeetCount ?? 0);
    });

    suite.test('抽到勁敵事件：rivalRecords 記下相遇次數與好感／敵意，成就計數讀得到', () => {
        const hit = outings(true).find((s) => s.rivalRecords && Object.keys(s.rivalRecords).length > 0);
        assert.isTrue(!!hit, '60 個種子內應至少抽到一次勁敵事件');
        const rec = Object.values(hit!.rivalRecords!)[0];
        assert.equals(1, rec.meetCount);
        assert.isTrue(rec.bond + rec.hostility > 0);
        assert.equals(1, academyRunCountersOf(hit!).rivalMeetCount);
    });

    suite.test('抽到連鎖事件：段落記入已觸發，並掛成季事件打斷點（彈窗）', () => {
        const hit = outings(true).find((s) => (s.eventChainTriggered ?? []).length > 0 && s.pendingInterrupt === 'SEASON_EVENT');
        assert.isTrue(!!hit, '應至少抽到一次連鎖事件');
        assert.isTrue(hit!.seasonEventPending === hit!.eventChainTriggered![0].segmentId);
        assert.isTrue(hit!.interruptOptions.length > 0);
    });

    suite.test('沒開連鎖的局（舊存檔）：出遊只結算勁敵，不動連鎖清單', () => {
        for (const s of outings(false)) {
            assert.isTrue(s.eventChainTriggered === undefined);
            assert.isTrue(s.outingChainPending === undefined);
        }
    });

    return suite;
}
