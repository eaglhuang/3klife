// @spec-source → 諸侯決策層規格 §五
/**
 * TestBrain — 測試假腦：亂挑可選命令、亂填用量，偶爾塞不在清單上的命令，用來壓執行層。不給玩家用。
 */
import type { LordBrain } from './LordBrain';
import type { LordOrder, LordOrderKind, LordOrderSheet } from './LordOrders';
import { LORD_SHEET_VERSION, type LordSituation } from './LordSituation';
import { seededRandom } from './WorldState';

export function createTestBrain(seed: number, badShare = 0.2): LordBrain & { decideNow(s: LordSituation): LordOrderSheet } {
    const random = seededRandom(seed);
    const decideNow = (s: LordSituation): LordOrderSheet => {
        const orders: LordOrder[] = [];
        for (let i = 0; i < 3 && s.options.length > 0; i++) {
            const o = s.options[Math.floor(random() * s.options.length)];
            const bad = random() < badShare;
            const max = o.maxAmount;
            orders.push({
                optionId: bad && random() < 0.5 ? `${o.optionId}:nope` : o.optionId,
                kind: o.kind as LordOrderKind,
                officerId: o.officerIds[Math.floor(random() * o.officerIds.length)],
                targetLordId: o.targetLordId,
                targetCityId: o.targetCityId,
                warId: o.warId,
                amount: max === undefined ? undefined : bad ? max * 10 + 1 : Math.max(1, Math.floor(max * random())),
                reason: 'opening',
            });
        }
        return { version: LORD_SHEET_VERSION, season: s.season, lordId: s.lordId, policy: 'prepare', orders, source: { brain: 'test', version: String(seed) } };
    };
    return { kind: 'test', version: String(seed), decideNow, decide: async (s) => decideNow(s) };
}
