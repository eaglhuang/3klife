// @spec-source → 總PM 12/27 裁定「每季一件正事、有指引、走得完」
import type { Year1GoalDef, Year1GoalTable } from '../../core/systems/Year1Goals';

/**
 * 這一季的正事：本季還沒做的目標優先；本季沒有了就補之前欠的；都沒有回 null（照原本順序預告下一件）。
 * 年末榜已判定但沒進前三的衝刺不算欠。
 * followingYear 的收尾步驟（入學）只在隔年算；隔年也只看這些，第一年沒做完的不再追。
 */
export function firstYearSeasonFocus(
    table: Year1GoalTable,
    state: { completed: readonly string[]; sprintRank: number | null },
    season: number,
    nextYear = false,
): Year1GoalDef | null {
    const open = table.goals.filter((g) => !!g.followingYear === nextYear && !state.completed.includes(g.id) && !(g.trigger.type === 'year-end-rank' && state.sprintRank !== null));
    return open.find((g) => g.season === season) ?? open.find((g) => g.season < season) ?? null;
}
