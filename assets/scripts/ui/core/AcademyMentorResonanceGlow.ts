/**
 * 學府師承共鳴光暈判定（PROG-2-10517，包6 T3）
 *
 * 純邏輯，不依賴 cc。讀取引擎 lastTrainMentorEffect（PROG-2-10496）回傳的 resonance，
 * 決定對應訓練鈕是否顯示橙光暈與提示條。UI 節點接線待 PROG-2-10508 合併後再做。
 */
import type { AcademyMentorTrainEffect, AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';

export const MENTOR_RESONANCE_GLOW_COLOR = '#FF8C1A';
export const MENTOR_RESONANCE_HINT_KEY = 'ui.academy.friendship_ready';

export interface MentorResonanceGlowView {
    visible: boolean;
    color: string | null;
    hintKey: string | null;
    bonusPct: number;
}

const HIDDEN: MentorResonanceGlowView = { visible: false, color: null, hintKey: null, bonusPct: 100 };

/**
 * @param effect 當回合 lastTrainMentorEffect，未現身時為 null
 * @param stat 要判定的訓練格；省略則不比對位置
 */
export function resolveMentorResonanceGlow(
    effect: AcademyMentorTrainEffect | null | undefined,
    stat?: AcademyStatKey,
): MentorResonanceGlowView {
    if (!effect || !effect.resonance) return { ...HIDDEN };
    if (stat !== undefined && effect.position !== stat) return { ...HIDDEN };
    return {
        visible: true,
        color: MENTOR_RESONANCE_GLOW_COLOR,
        hintKey: MENTOR_RESONANCE_HINT_KEY,
        bonusPct: effect.bonusPct,
    };
}
