/**
 * OutingBoard — 出巡任務板生成與武將自薦（PROG-2-12594，純邏輯，不 import 'cc'）
 *
 * 規則（Antigravity v2＋混合版定案 1220）：
 * - 每季 4～6 個出巡任務（種子決定）；第一版只含豪勇遠征 H 與商路奇遇 M。
 * - 60% 依麾下武將個性加權選流派；40% 保底（補目前最少的流派），永遠有輕鬆局。
 * - 每個任務帶 1～2 位自薦武將；小米推薦陣容只是建議，派誰由玩家決定。
 * - 種子 = 季種子 + 存檔種子；不新增存檔欄位。
 */
import { OutingFamily, hashSeed, seededRandom } from './OutingCardPool';
import { OutingDistance, OutingPersonality } from './OutingStageFlow';

export const BOARD_MIN = 4;
export const BOARD_MAX = 6;
export const WEIGHTED_SHARE = 0.6;

export interface BoardGeneral { name: string; personality: OutingPersonality; str: number; lea: number; int: number; cha: number }
export interface BoardTask {
    id: string;
    family: OutingFamily;
    distance: OutingDistance;
    easy: boolean;
    volunteers: string[];
}

const FAMILIES: OutingFamily[] = ['H', 'M'];
const DISTANCES: OutingDistance[] = ['near', 'mid', 'far'];

/** 個性偏好的流派 */
export function familyOfPersonality(p: OutingPersonality): OutingFamily {
    return p === 'bold' ? 'H' : 'M';
}

/** 武將對某流派的適性分：能力＋個性偏好 */
export function fitScore(g: BoardGeneral, family: OutingFamily): number {
    const power = family === 'H' ? Math.max(g.str, g.lea) : Math.max(g.cha, g.int);
    return power + (familyOfPersonality(g.personality) === family ? 20 : 0);
}

/** 自薦：適性最高的 1～2 位（沒有武將回空陣列；同分依名字排序，結果固定） */
export function volunteersFor(roster: BoardGeneral[], family: OutingFamily): string[] {
    const ranked = roster.slice().sort((a, b) => fitScore(b, family) - fitScore(a, family) || (a.name < b.name ? -1 : 1));
    const top = ranked.slice(0, 2).filter((g, i) => i === 0 || fitScore(g, family) >= fitScore(ranked[0], family) - 25);
    return top.map(g => g.name);
}

/** 小米推薦陣容：同自薦邏輯，取前 n 位（只是建議） */
export function recommendLineup(roster: BoardGeneral[], family: OutingFamily, n: number): string[] {
    return roster.slice().sort((a, b) => fitScore(b, family) - fitScore(a, family) || (a.name < b.name ? -1 : 1))
        .slice(0, Math.max(1, n)).map(g => g.name);
}

/** 生成本季任務板 */
export function generateBoard(roster: BoardGeneral[], seasonSeed: string, saveSeed: string): BoardTask[] {
    const rnd = seededRandom(hashSeed(`${seasonSeed}#${saveSeed}#board`));
    const count = BOARD_MIN + Math.floor(rnd() * (BOARD_MAX - BOARD_MIN + 1));
    const weight: Record<OutingFamily, number> = { H: 1, M: 1 };
    for (const g of roster) weight[familyOfPersonality(g.personality)] += 1;
    const tasks: BoardTask[] = [];
    const counts: Record<OutingFamily, number> = { H: 0, M: 0 };
    for (let i = 0; i < count; i++) {
        let family: OutingFamily;
        if (rnd() < WEIGHTED_SHARE) {
            family = rnd() * (weight.H + weight.M) < weight.H ? 'H' : 'M';
        } else {
            family = counts.H <= counts.M ? 'H' : 'M';
        }
        counts[family]++;
        const distance = DISTANCES[Math.min(2, Math.floor(rnd() * 3))];
        tasks.push({ id: `${seasonSeed}-${i + 1}`, family, distance, easy: false, volunteers: volunteersFor(roster, family) });
    }
    // 永遠有輕鬆局：最近的一個任務標為輕鬆（近距）
    let idx = tasks.findIndex(t => t.distance === 'near');
    if (idx < 0) idx = 0;
    tasks[idx].distance = 'near';
    tasks[idx].easy = true;
    return tasks;
}
