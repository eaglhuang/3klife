/** 賭一把接線：每季至多一則、二選一結算、大成功記次數、旁白只讀 narration、舊存檔不開 */
import { assert, TestSuite } from './TestRunner';
import { academyRunCountersOf } from '../assets/scripts/core/systems/nurture/AcademyAchievementSettle';
import { gambleNarrationKeys } from '../assets/scripts/core/systems/nurture/AcademyGambleOption';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

function fresh(seed: string, gamble: boolean): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL, gamble,
    }, YINGCHUAN_GIMMICK);
}

/** 一路玩到結業；遇到賭一把依 pick 選 safe 或 gamble */
function play(start: AcademyStateSnapshot, pick: 'safe' | 'gamble'): AcademyStateSnapshot[] {
    const out: AcademyStateSnapshot[] = [];
    let s = start;
    for (let i = 0; i < 400 && !s.graduated; i++) {
        if (s.pendingInterrupt === 'GAMBLE_EVENT') {
            s = resolveAcademyAction(s, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: pick }, YINGCHUAN_GIMMICK);
        } else if (s.pendingInterrupt) {
            s = resolveAcademyAction(s, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: s.interruptOptions[0] }, YINGCHUAN_GIMMICK);
        } else if (YINGCHUAN_GIMMICK.blockingInteraction?.(s) && YINGCHUAN_GIMMICK.autoInteraction) {
            s = resolveAcademyAction(s, { actionType: 'GIMMICK_INTERACT', selectedOptionId: YINGCHUAN_GIMMICK.autoInteraction(s) }, YINGCHUAN_GIMMICK);
        } else {
            s = resolveAcademyAction({ ...s, energy: 90 }, { actionType: 'TRAIN', targetStat: 'int' }, YINGCHUAN_GIMMICK);
        }
        out.push(s);
    }
    return out;
}

export function createAcademyGambleWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyGambleWire (賭一把接線)');

    suite.test('不開：不會掛賭一把打斷點，也沒有計數欄位', () => {
        const steps = play(fresh('g0', false), 'gamble');
        assert.isTrue(steps.every((s) => s.pendingInterrupt !== 'GAMBLE_EVENT' && s.gambleBigWinCount === undefined));
    });

    suite.test('開啟：每季最多一則、事件不重複、全程最多 4 季各一則', () => {
        const last = play(fresh('g1', true), 'safe').pop()!;
        const done = last.gambleDoneIds ?? [];
        assert.isTrue(done.length >= 3 && done.length <= 4, `抽到 ${done.length} 則`);
        assert.equals(done.length, new Set(done).size);
        assert.equals(0, last.gambleBigWinCount);
    });

    suite.test('全選賭一把：大成功次數＝結果為 bigSuccess 的次數，成就計數讀得到，旁白鍵來自 narration', () => {
        let wins = 0;
        for (let i = 0; i < 10; i++) {
            const steps = play(fresh(`gw-${i}`, true), 'gamble');
            const last = steps[steps.length - 1];
            const seen = new Set<string>();
            let bigs = 0;
            for (const s of steps) {
                const r = s.gambleLastResult;
                if (r && !seen.has(r.eventId)) {
                    seen.add(r.eventId);
                    if (r.outcome === 'bigSuccess') bigs++;
                    assert.isTrue(r.narrationKey === undefined || gambleNarrationKeys(r.outcome as 'bigSuccess' | 'failure').indexOf(r.narrationKey) >= 0);
                }
            }
            assert.equals(bigs, last.gambleBigWinCount);
            assert.equals(bigs, academyRunCountersOf(last).gambleBigWinCount ?? 0);
            wins += bigs;
        }
        assert.isTrue(wins > 0, '10 局內至少一次大成功');
    });

    suite.test('同種子重播結果相同', () => {
        const a = play(fresh('same', true), 'gamble').pop()!;
        const b = play(fresh('same', true), 'gamble').pop()!;
        assert.equals(a.gambleBigWinCount, b.gambleBigWinCount);
        assert.equals(JSON.stringify(a.stats), JSON.stringify(b.stats));
    });

    return suite;
}
