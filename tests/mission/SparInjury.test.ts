/**
 * SparInjury.test.ts — 切磋輕傷寫回（任務服務 injureGeneral＋切磋寫回決定，PROG-2-10231 qduel）
 */
import { TestSuite, assert } from '../TestRunner';
import { OfflineMissionService } from '../../assets/scripts/core/mission/service/OfflineMissionService';
import { FakeMissionHost, mkGeneral, realBundle } from './missionTestKit';
import { resetSparSettlements, settleSpar, type SparGeneral, type SparSettleInput } from '../../assets/scripts/core/life/duel/DuelSpar';
import { sparWriteBack } from '../../assets/scripts/core/life/duel/DuelSparFlow';

const stats = (v: number) => ({ str: v, int: v, lea: v, pol: v, cha: v });

function quotaCounter() {
    const q = {
        used: 0,
        consume(): 'free' {
            q.used += 1;
            return 'free';
        },
    };
    return q;
}

function host(season: number): FakeMissionHost {
    const h = new FakeMissionHost();
    h.seasonNow = season;
    h.roster = [mkGeneral({ id: 'g1', name: '甲', stats: stats(60) })];
    return h;
}

function settleInput(over: Partial<SparSettleInput> = {}): SparSettleInput {
    const strong: SparGeneral = { id: 'mine', force: 97, intellect: 75 };
    const weak: SparGeneral = { id: 'g1', force: 40, intellect: 40 };
    return { own: strong, opp: weak, mode: 'serious', seed: 99, quarter: 1, atArena: false, affinity: 100, ...over };
}

export function createSparInjurySuite(): TestSuite {
    const suite = new TestSuite('SparInjury 切磋輕傷寫回 (PROG-2-10231)');

    suite.test('寫回→存檔→重載仍受傷；到期後恢復', async () => {
        const h = host(1);
        const svc = new OfflineMissionService(realBundle(), h, null, 7);
        const r = await svc.injureGeneral({ requestId: 'd1', generalId: 'g1', seasons: 1 });
        assert.isTrue(r.ok, '寫回應成功');
        const saved = JSON.parse(JSON.stringify(svc.getSnapshot()));
        const h2 = host(1);
        const svc2 = new OfflineMissionService(realBundle(), h2, saved, 7);
        assert.equals(2, svc2.getSnapshot().generalStates?.g1?.injuredUntil ?? -1, '重載後仍受傷（到期季 2）');
        h2.seasonNow = 2;
        await svc2.advanceSeason({ requestId: 'adv2' });
        assert.isTrue(!svc2.getSnapshot().generalStates?.g1, '到期後狀態清除');
    });

    suite.test('同人多次受傷取較晚的到期季；同 requestId 冪等', async () => {
        const svc = new OfflineMissionService(realBundle(), host(1), null, 7);
        await svc.injureGeneral({ requestId: 'a', generalId: 'g1', seasons: 1 });
        await svc.injureGeneral({ requestId: 'b', generalId: 'g1', seasons: 3 });
        assert.equals(4, svc.getSnapshot().generalStates?.g1?.injuredUntil ?? -1, '取較晚的到期季');
        const again = await svc.injureGeneral({ requestId: 'b', generalId: 'g1', seasons: 9 });
        assert.isTrue(again.ok && again.value.injuredUntil === 4, '同 requestId 回傳第一次的結果');
        assert.equals(4, svc.getSnapshot().generalStates?.g1?.injuredUntil ?? -1, '重送不改狀態');
    });

    suite.test('未成年不寫傷（寫回決定為空）', () => {
        resetSparSettlements();
        for (let s = 1; s <= 120; s++) {
            resetSparSettlements();
            const o = settleSpar(settleInput({ seed: s, opp: { id: 'g1', force: 40, intellect: 40, stage: 'unveiling' } }), quotaCounter());
            assert.isTrue(sparWriteBack(o, true).injure === null, `seed ${s} 未成年不寫傷`);
        }
    });

    suite.test('預設關：認真切磋輸了也不寫傷，好感照寫', () => {
        let lost = 0;
        for (let s = 1; s <= 80; s++) {
            resetSparSettlements();
            const o = settleSpar(settleInput({ seed: s }), quotaCounter());
            if (o.injury) lost++;
            const wb = sparWriteBack(o);
            assert.isTrue(wb.injure === null, `seed ${s} 不寫傷`);
            if (o.started && o.result) assert.isTrue(wb.friendship, `seed ${s} 好感照寫`);
        }
        assert.isTrue(lost > 0, '這批裡要真的有會受傷的場次');
    });

    suite.test('成年輸方可寫輕傷（休養 1 季）或重傷（2 季）', () => {
        let injured = 0;
        for (let s = 1; s <= 80; s++) {
            resetSparSettlements();
            const wb = sparWriteBack(settleSpar(settleInput({ seed: s }), quotaCounter()), true);
            if (wb.injure) {
                injured++;
                assert.isTrue(wb.injure.seasons === 1 || wb.injure.seasons === 2, '季數只會是 1 或 2');
                assert.equals('g1', wb.injure.generalId);
            }
        }
        assert.isTrue(injured > 0, '應有寫回的場次');
    });

    suite.test('同一場不重複寫回：第二次結算被擋，寫回決定為空', () => {
        resetSparSettlements();
        const q = quotaCounter();
        const first = settleSpar(settleInput({ seed: 5 }), q);
        const second = settleSpar(settleInput({ seed: 5 }), q);
        assert.equals('alreadySettled', second.reason ?? '');
        assert.isTrue(sparWriteBack(second).injure === null, '重複不寫');
        assert.isTrue(sparWriteBack(first).friendship, '第一次才寫好感');
        assert.isFalse(sparWriteBack(second).friendship, '重複不寫好感');
    });

    return suite;
}
