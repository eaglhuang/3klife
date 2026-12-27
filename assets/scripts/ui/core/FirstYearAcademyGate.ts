// @spec-source → 總PM 12/27 裁定：第二年春天才入學，第一年學府入口寫「明年春天開放」
import { getYear1GoalTable } from '../../core/systems/Year1Goals';

/** 第一年新流程存檔的第一年：學府還不收人（一般存檔不受影響） */
export function isAcademyClosedThisYear(session: { currentYear: number; isReworkSave?: () => boolean }): boolean {
    return session.isReworkSave?.() === true && session.currentYear === getYear1GoalTable().year;
}
