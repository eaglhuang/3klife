/**
 * AvatarTalkHead — 台詞泡泡左側的說話武將小 Q 頭（純邏輯，不碰 Cocos）。
 *
 * - 來源優先序：Q 頭（sprites/generals/qhead）→ 既有頭像（avatars）→ 都沒有就不顯示（不補假圖）。
 * - 框色依性別：女粉紅、男淺藍（見 feedback_gender_frame_color）；性別不明當男。
 * - 尺寸跟著字級走（字級 × 2.2），不寫死像素，方便之後換直式／手機橫式。
 */

export const AVATAR_TALK_HEAD_GAP_RATIO = 0.33;
export const AVATAR_TALK_HEAD_SIZE_RATIO = 2.2;
export const QHEAD_DIR = 'sprites/generals/qhead';

const FRAME_FEMALE = { r: 255, g: 125, b: 175 };
const FRAME_MALE = { r: 120, g: 190, b: 255 };

/** 字級 → 頭像邊長（像素） */
export function avatarTalkHeadSize(fontSize: number): number {
    return Math.round(fontSize * AVATAR_TALK_HEAD_SIZE_RATIO);
}

/** 頭像與文字之間的間距 */
export function avatarTalkHeadGap(fontSize: number): number {
    return Math.round(fontSize * AVATAR_TALK_HEAD_GAP_RATIO);
}

/** 頭像占用的左側寬度（含間距）；沒有頭像時為 0 */
export function avatarTalkLeadingPx(fontSize: number, hasHead: boolean): number {
    return hasHead ? avatarTalkHeadSize(fontSize) + avatarTalkHeadGap(fontSize) : 0;
}

/** Q 頭候選路徑（武將 id 的連字號轉底線，檔名規則同 cao_cao_qhead.png） */
export function qheadCandidates(generalId: string): string[] {
    const stem = `${generalId.replace(/-/g, '_')}_qhead`;
    return [`${QHEAD_DIR}/${stem}`, `${QHEAD_DIR}/${stem}/texture`];
}

/** 性別 → 框色；女粉紅、其餘（男、未知）淺藍 */
export function avatarTalkFrameColor(gender?: string | null): { r: number; g: number; b: number } {
    const g = (gender ?? '').trim().toLowerCase();
    return g === '女' || g === 'f' || g === 'female' ? FRAME_FEMALE : FRAME_MALE;
}
