/** 出巡可派的人：照出戰共用規則，但出巡不扣精力，精力不足不擋。 */
import type { DeployCheck } from '../systems/BattleRoster';

export function outingCandidates<T extends { id: string }>(roster: readonly T[], check: (id: string) => DeployCheck): T[] {
    return roster.filter((g) => {
        const result = check(g.id);
        return result.eligible || (result.reasons.length > 0 && result.reasons.every((r) => r === 'low-vitality'));
    });
}
