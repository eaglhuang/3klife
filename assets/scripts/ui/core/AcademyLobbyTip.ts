/**
 * AcademyLobbyTip — 大廳的學府提醒：依修業快照決定要不要提「休息」「升學堂」（純函式，不依賴 cc）。
 *
 * 門檻沿用既有資料：精力低落比例取新手引導的 lowEnergyRatio，學堂價格取知識商店。沒有狀況就回空陣列。
 */
import { ACADEMY_ONBOARDING_CONFIG } from '../../core/systems/nurture/AcademyOnboardingGuide';
import { readSnapshotKnowledgeLedger } from '../../core/systems/nurture/AcademyKnowledgeLedger';
import { buildKnowledgeLedgerView } from '../../core/systems/nurture/AcademyKnowledgeLedgerView';
import { ACADEMY_ENERGY_MAX, type AcademyStateSnapshot } from '../../core/systems/nurture/AcademyTypes';

export interface AcademyLobbyTipLine {
    readonly key: string;
    /** 語系檔沒有這個鍵時的繁中後備字 */
    readonly zhTW: string;
    readonly args: readonly string[];
}

export function academyLobbyTips(snapshot: Readonly<AcademyStateSnapshot>): AcademyLobbyTipLine[] {
    const tips: AcademyLobbyTipLine[] = [];
    if (snapshot.graduated) return tips;
    if (snapshot.energy / (snapshot.energyMax ?? ACADEMY_ENERGY_MAX) <= ACADEMY_ONBOARDING_CONFIG.lowEnergyRatio) {
        tips.push({ key: 'ui.academy.lobby_tip.rest', zhTW: '精力偏低，回去記得先休息。', args: [] });
    }
    const next = buildKnowledgeLedgerView(readSnapshotKnowledgeLedger(snapshot), { facilityLevel: snapshot.facilityLevel ?? 0 }).nextFacility;
    if (next?.affordable) {
        tips.push({ key: 'ui.academy.lobby_tip.hall', zhTW: '建議到知識商店把學堂升到 {0} 級。', args: [String(next.level)] });
    }
    return tips;
}
