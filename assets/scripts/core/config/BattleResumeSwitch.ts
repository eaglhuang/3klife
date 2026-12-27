/** 戰鬥中途暫存與接續的總開關。預設關：不寫、不讀、不鎖；預覽模式可用網址參數 ?battleResume=1 開，公開版忽略。 */
import { previewSearch } from '../systems/PreviewUrl';

export const BATTLE_RESUME_DEFAULT_ON = false;

let override: boolean | null = null;

/** 測試用；null＝照網址參數與預設 */
export function setBattleResumeOverride(value: boolean | null): void {
    override = value;
}

export function battleResumeEnabled(): boolean {
    if (override !== null) return override;
    try {
        if (new URLSearchParams(previewSearch()).get('battleResume') === '1') return true;
    } catch { /* 沒有網址的平台照預設 */ }
    return BATTLE_RESUME_DEFAULT_ON;
}
