/**
 * FirstYearAcademy — 第一年改造：六少年第二年春天才開放入學（純邏輯，不依賴 cc、不加存檔欄位）
 *
 * 交情＝主公與該武將的友好度（FriendshipService，本來就存檔）；交情最深的主動來找、入學名單排最前。
 */
import { isAbducted } from '../../core/systems/OpeningStory';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { awaitsAcademy } from '../../core/systems/BattleRoster';
import { firstYearFlowConfig } from '../../core/systems/FirstYearFlow';
import { academyEnrollRules } from '../../core/systems/nurture/AcademyEnrollRules';

/** 開放入學的那一年春天（第一年不開放） */
const OPEN_YEAR = 2;
const SPRING = 1;

export interface FirstYearVisitSessionPort {
    isReworkSave(): boolean;
    readonly gameTime: { currentYear: number; currentSeason: number };
    readonly isAcademyActive: boolean;
    readonly roster: readonly GeneralConfig[];
}

/** 開放那年春天可以主動來找的少年：還沒念學府的六少年（照名單順序）；其他時候回空陣列 */
export function firstYearYouthCandidates(session: FirstYearVisitSessionPort): GeneralConfig[] {
    const { currentYear, currentSeason } = session.gameTime;
    if (!session.isReworkSave() || currentYear !== OPEN_YEAR || currentSeason !== SPRING || session.isAcademyActive) return [];
    const minAge = academyEnrollRules().minEnrollAge;
    const roster = session.roster;
    return firstYearFlowConfig().youthIds.flatMap((id) => {
        const g = roster.find((m) => m.id === id) as (GeneralConfig & { captivity?: unknown }) | undefined;
        return g && !isAbducted(id) && awaitsAcademy(g) && (g.age ?? 0) >= minAge && (g.status ?? '').toLowerCase() !== 'dead' && !g.captivity ? [g] : [];
    });
}

/** 主動來找的那一位：候選裡交情最深者（同分照名單順序）；沒有回 null */
export function firstYearYouthVisitor(session: FirstYearVisitSessionPort, friendshipOf: (id: string) => number): GeneralConfig | null {
    return firstYearYouthCandidates(session).sort((a, b) => friendshipOf(b.id) - friendshipOf(a.id))[0] ?? null;
}
