/**
 * 活教官（俘虜歸順後只當教官）的規則：只能當文學掾，不出征、不派遣。
 * 只有純函式；`duty` 存檔欄位等使用者核准，這裡不讀寫存檔、也沒有接到任何畫面。
 */
import type { GeneralConfig } from '../models/GeneralUnit';
import { isAdultAge } from './AdultGate';
import { isGeneralDead } from './GeneralAging';
import { isCaptive } from './GeneralCaptivity';

export const LIVE_TUTOR_OFFICE_ID = 'wenxueyuan';

export type LiveTutorSubject = GeneralConfig & { readonly duty?: 'tutor'; readonly captivity?: unknown };

export const isLiveTutor = (general: { readonly duty?: string }): boolean => general.duty === 'tutor';

/** 能不能轉為活教官：成年（年齡不明＝不行）、活著、不在牢裡。age 由呼叫端給實際年齡 */
export function canBecomeLiveTutor(general: LiveTutorSubject, age: number | null | undefined): boolean {
    return isAdultAge(age) && !isGeneralDead(general) && !isCaptive(general as Parameters<typeof isCaptive>[0]);
}

export const liveTutorCanSortie = (general: { readonly duty?: string }): boolean => !isLiveTutor(general);

export const liveTutorCanDispatch = (general: { readonly duty?: string }): boolean => !isLiveTutor(general);

/** 官職限制：活教官只能當文學掾；其他人不受本規則影響 */
export const liveTutorCanHoldOffice = (general: { readonly duty?: string }, officeId: string): boolean =>
    !isLiveTutor(general) || officeId === LIVE_TUTOR_OFFICE_ID;
