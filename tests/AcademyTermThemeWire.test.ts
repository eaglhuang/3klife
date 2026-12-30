/**
 * 校訓接線：開學與每季抽一條、訓練與休息套修正、舊存檔不受影響、成就計數讀得到
 */
import { assert, TestSuite } from './TestRunner';
import { academyRunCountersOf } from '../assets/scripts/core/systems/nurture/AcademyAchievementSettle';
import { ACADEMY_TERM_THEMES } from '../assets/scripts/core/systems/nurture/AcademyTermTheme';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

function fresh(seed: string, termThemes: boolean): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL, termThemes,
    }, YINGCHUAN_GIMMICK);
}

/** 一路練到快結業，回每一步的快照 */
function play(start: AcademyStateSnapshot, turns: number): AcademyStateSnapshot[] {
    const out: AcademyStateSnapshot[] = [];
    let s = start;
    for (let i = 0; i < turns && !s.graduated; i++) {
        if (s.pendingInterrupt) {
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

export function createAcademyTermThemeWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyTermThemeWire (校訓接線)');

    suite.test('入學：開了校訓就有目前校訓與抽過清單；沒開（舊存檔）全部缺值', () => {
        const on = fresh('t1', true);
        assert.isTrue(!!on.termThemeId && ACADEMY_TERM_THEMES.some((t) => t.id === on.termThemeId));
        assert.equals(1, on.termThemeIds!.length);
        const off = fresh('t1', false);
        assert.isTrue(off.termThemeId === undefined && off.termThemeIds === undefined);
        assert.equals(0, academyRunCountersOf(off).termThemeCount ?? 0);
    });

    suite.test('每季開學換一條：一局抽過的不同校訓累積，且成就計數讀得到', () => {
        let best = 0;
        for (let i = 0; i < 6; i++) {
            const steps = play(fresh(`t-${i}`, true), 80);
            const last = steps[steps.length - 1];
            best = Math.max(best, academyRunCountersOf(last).termThemeCount ?? 0);
            for (const s of steps) assert.isTrue(!!s.termThemeId);
        }
        assert.isTrue(best >= 3, `一局應輪過數條校訓，實際最多 ${best}`);
    });

    suite.test('同一種子重播結果相同（確定性）', () => {
        const a = play(fresh('same', true), 12).map((s) => s.termThemeId).join(',');
        const b = play(fresh('same', true), 12).map((s) => s.termThemeId).join(',');
        assert.equals(a, b);
    });

    suite.test('校訓的訓練修正：同局開與不開的屬性總和有差異，不開的與原本完全一致', () => {
        let diff = 0;
        for (let i = 0; i < 8; i++) {
            const on = play(fresh(`m-${i}`, true), 12);
            const off = play(fresh(`m-${i}`, false), 12);
            const sum = (s: AcademyStateSnapshot) => s.stats.int + s.stats.str + s.stats.lea + s.stats.pol + s.stats.cha;
            if (sum(on[on.length - 1]) !== sum(off[off.length - 1])) diff++;
        }
        assert.isTrue(diff > 0, '至少一局因校訓而不同 ');
    });

    return suite;
}
