// @spec-source → 戰場部署系統.md (doc_spec_0040)／極速決戰規格 doc_spec_1170；PROG-2-11158（總 PM 2026-12-08 裁決）
/**
 * AutoPauseMoments — 自動代打遇關鍵時刻要不要停下來問玩家（純邏輯，不依賴 cc）。
 *
 * 只決定「何時交還選擇權」，不改任何戰鬥數值、委任放招或叫陣接戰判斷。
 * 同一狀況持續中只問一次（解除後再發生才重新問），每類每場有上限，避免一直打斷。
 *
 * Unity 對照：像 AutoPilot 上的 Breakpoint 偵測器，MonoBehaviour 拿結果決定要不要開 Modal。
 */

/** 回合開始前會檢查的狀況；敵方叫陣另由單挑流程觸發 */
export type AutoPauseKind = 'ultimate' | 'danger';

/** 敵軍走到這一排（含）以內算逼近我方本陣；0 是我方出兵口 */
export const AUTO_PAUSE_DANGER_DEPTH = 1;
/** 我方城寨剩下這個比例（含）以下算危急 */
export const AUTO_PAUSE_DANGER_FORTRESS_RATIO = 0.3;
/** 每類狀況每場最多問幾次 */
export const AUTO_PAUSE_MAX_PER_KIND = 3;

export interface AutoPauseSnapshot {
    ultimateReady: boolean;
    danger: boolean;
}

export interface AutoPauseDangerInput {
    /** 存活敵軍所在排數 */
    enemyDepths: Iterable<number>;
    fortressHp: number;
    fortressMaxHp: number;
}

export function isAutoPauseDanger(input: AutoPauseDangerInput): boolean {
    if (input.fortressMaxHp > 0 && input.fortressHp > 0 && input.fortressHp / input.fortressMaxHp <= AUTO_PAUSE_DANGER_FORTRESS_RATIO) return true;
    for (const depth of input.enemyDepths) {
        if (depth <= AUTO_PAUSE_DANGER_DEPTH) return true;
    }
    return false;
}

export class AutoPauseGate {
    private readonly _asked: Record<AutoPauseKind, boolean> = { ultimate: false, danger: false };
    private readonly _count: Record<AutoPauseKind, number> = { ultimate: 0, danger: 0 };

    public reset(): void {
        for (const kind of ['ultimate', 'danger'] as const) {
            this._asked[kind] = false;
            this._count[kind] = 0;
        }
    }

    /** 只記錄「狀況解除」，之後再發生才會再問 */
    public rearm(s: AutoPauseSnapshot): void {
        if (!s.ultimateReady) this._asked.ultimate = false;
        if (!s.danger) this._asked.danger = false;
    }

    /** 現在該為哪個狀況暫停；沒有回 null。同時成立只問一次（奧義優先），兩者都算問過 */
    public next(s: AutoPauseSnapshot): AutoPauseKind | null {
        this.rearm(s);
        const active: Record<AutoPauseKind, boolean> = { ultimate: s.ultimateReady, danger: s.danger };
        let hit: AutoPauseKind | null = null;
        for (const kind of ['ultimate', 'danger'] as const) {
            if (!active[kind] || this._asked[kind]) continue;
            this._asked[kind] = true;
            if (hit === null && this._count[kind] < AUTO_PAUSE_MAX_PER_KIND) {
                this._count[kind] += 1;
                hit = kind;
            }
        }
        return hit;
    }
}

export interface AutoPausePromptLayout {
    cardWidth: number;
    cardHeight: number;
    buttonWidth: number;
    buttonHeight: number;
    gap: number;
    titleSize: number;
    textSize: number;
}

/** 提示窗版面（設計座標）；realPerDesign＝實際像素／設計像素，按鈕實高保證 ≥48 CSS px */
export function autoPausePromptLayout(realPerDesign: number): AutoPausePromptLayout {
    const s = realPerDesign > 0 ? realPerDesign : 1;
    const atLeast = (design: number, css: number): number => Math.max(design, Math.ceil(css / s));
    const buttonHeight = atLeast(84, 48);
    const buttonWidth = atLeast(300, 170);
    const gap = atLeast(36, 12);
    const titleSize = atLeast(38, 17);
    const textSize = atLeast(26, 13);
    return {
        buttonWidth, buttonHeight, gap, titleSize, textSize,
        cardWidth: buttonWidth * 2 + gap * 3,
        cardHeight: gap * 4 + titleSize + 8 + textSize + 8 + buttonHeight,
    };
}
