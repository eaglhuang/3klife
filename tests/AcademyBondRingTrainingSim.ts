/**
 * 羈絆圈訓練效果的整局模擬（PROG-2-12620）：固定種子、36 回合自動訓練，供測試與 PM 對照開前開後差異。
 * 直接執行：ts-node ... tests/AcademyBondRingTrainingSim.ts [局數，最多 500]（單一程序）。
 */
import { ACADEMY_BOND_RING_TRAINING } from '../assets/scripts/core/systems/nurture/AcademyBondRingTraining';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_STAT_KEYS, AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK, YINGCHUAN_MENTOR_CATALOG, assignYingchuanMentors } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

const G = YINGCHUAN_GIMMICK;
const MAX_STEPS = 400;

/** 一局：帶 3 位教官、初始羈絆 bond，輪流練五維、精力低就休息；回傳結業快照 */
export function runBondRingGame(seed: string, bond: number): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan-ring', childId: 'child-ring', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
    }, G);
    const ids = ['guo-jia', 'xun-yu', 'zhao-yun'];
    const defs = ids.map((id) => ({ ...(YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === id) ?? YINGCHUAN_MENTOR_CATALOG[0]), initialBond: bond }));
    let s = assignYingchuanMentors(base, defs);
    for (let steps = 0; steps < MAX_STEPS && !s.graduated; steps++) {
        if (s.pendingInterrupt) {
            const option = s.interruptOptions[0];
            s = resolveAcademyAction(s, option === undefined ? { actionType: 'RESOLVE_INTERRUPT' } : { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: option }, G);
            continue;
        }
        if (G.blockingInteraction?.(s) && G.autoInteraction) {
            s = resolveAcademyAction(s, { actionType: 'GIMMICK_INTERACT', selectedOptionId: G.autoInteraction(s) }, G);
            continue;
        }
        const action = s.energy < 30
            ? { actionType: 'REST' as const }
            : { actionType: 'TRAIN' as const, targetStat: ACADEMY_STAT_KEYS[s.currentTurn % ACADEMY_STAT_KEYS.length] };
        s = resolveAcademyAction(s, action, G);
    }
    return s;
}

export function statTotal(s: AcademyStateSnapshot): number {
    return ACADEMY_STAT_KEYS.reduce((sum, k) => sum + s.stats[k], 0);
}


if (typeof require !== 'undefined' && require.main === module) {
    const games = Math.min(500, Number(process.argv[2]) || 500);
    for (const bond of [0, 45, 65, 85]) {
        let off = 0, on = 0;
        for (let i = 0; i < games; i++) {
            const seed = `ringsim-${i}`;
            ACADEMY_BOND_RING_TRAINING.enabled = false;
            off += statTotal(runBondRingGame(seed, bond));
            ACADEMY_BOND_RING_TRAINING.enabled = true;
            on += statTotal(runBondRingGame(seed, bond));
        }
        // eslint-disable-next-line no-console
        console.log(`初始羈絆 ${bond}：局數 ${games}，關閉 五維總和平均 ${(off / games).toFixed(2)}，開啟 ${(on / games).toFixed(2)}，差 ${((on - off) / games).toFixed(2)}`);
    }
}
