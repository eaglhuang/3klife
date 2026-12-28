/**
 * LifeFirstVisitHint — 生活圈首次進入的 4 步輕量提示（純邏輯，不依賴 cc）。
 *
 * 狀態：{ seen, step }。step 是目前要顯示的步驟索引（0～steps.length-1）。
 *  - 每按一次「下一步」step+1；走完最後一步或按「略過」→ seen=true，之後永不再出現。
 *  - 中途離開再進來會從未看完的那一步接著顯示（不會每次都從頭）。
 * 存放：呼叫端注入 HintStorage（本機偏好，預設用 localStorage；測試用記憶體假物件）。
 * 不負責：畫面（cocos/LifeFirstVisitHintView）、掛載時機（LifeProtoScene 的 init 之後）。
 */
import hintData from '../../../resources/data/life-first-visit-hint.json';

export interface FirstVisitHintStep {
    id: string;
    /** i18n key（字串見 JSON 的 i18n 區塊，併入四語系表後由 t(key) 取得） */
    key: string;
}

export interface FirstVisitHintLayout {
    anchorX: number;
    bottomRatio: number;
    widthRatio: number;
    heightRatio: number;
}

export interface FirstVisitHintConfig {
    schema: string;
    storageKey: string;
    steps: FirstVisitHintStep[];
    skipKey: string;
    layout: FirstVisitHintLayout;
}

export const DEFAULT_FIRST_VISIT_HINT_CONFIG: FirstVisitHintConfig = hintData as unknown as FirstVisitHintConfig;

export interface FirstVisitHintState {
    seen: boolean;
    step: number;
}

export const FRESH_FIRST_VISIT_HINT: Readonly<FirstVisitHintState> = Object.freeze({ seen: false, step: 0 });

/** 本機偏好的最小介面（localStorage 相容） */
export interface HintStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

/** 讀存檔值：壞掉或缺欄位一律當作全新（step 夾在合法範圍內；step 到頭視為已看過） */
export function normalizeFirstVisitHintState(raw: unknown, config: FirstVisitHintConfig = DEFAULT_FIRST_VISIT_HINT_CONFIG): FirstVisitHintState {
    if (raw === null || typeof raw !== 'object') return { ...FRESH_FIRST_VISIT_HINT };
    const r = raw as Record<string, unknown>;
    const n = config.steps.length;
    const rawStep = typeof r.step === 'number' && Number.isInteger(r.step) ? r.step : 0;
    const step = Math.min(Math.max(rawStep, 0), n);
    return { seen: r.seen === true || step >= n, step };
}

/** 目前要顯示的步驟；已看過回 null */
export function currentFirstVisitHintStep(state: FirstVisitHintState, config: FirstVisitHintConfig = DEFAULT_FIRST_VISIT_HINT_CONFIG): FirstVisitHintStep | null {
    if (state.seen || state.step < 0 || state.step >= config.steps.length) return null;
    return config.steps[state.step];
}

/** 按「下一步」：step+1，走到最後一步之後就標記已看過 */
export function advanceFirstVisitHint(state: FirstVisitHintState, config: FirstVisitHintConfig = DEFAULT_FIRST_VISIT_HINT_CONFIG): FirstVisitHintState {
    if (state.seen) return { ...state };
    const step = state.step + 1;
    return { seen: step >= config.steps.length, step: Math.min(step, config.steps.length) };
}

/** 按「略過」：直接標記已看過，之後不再出現 */
export function skipFirstVisitHint(state: FirstVisitHintState): FirstVisitHintState {
    return { seen: true, step: state.step };
}

export function loadFirstVisitHint(storage: HintStorage | null, config: FirstVisitHintConfig = DEFAULT_FIRST_VISIT_HINT_CONFIG): FirstVisitHintState {
    if (!storage) return { ...FRESH_FIRST_VISIT_HINT };
    try {
        return normalizeFirstVisitHintState(JSON.parse(storage.getItem(config.storageKey) ?? 'null'), config);
    } catch {
        return { ...FRESH_FIRST_VISIT_HINT };
    }
}

export function saveFirstVisitHint(storage: HintStorage | null, state: FirstVisitHintState, config: FirstVisitHintConfig = DEFAULT_FIRST_VISIT_HINT_CONFIG): void {
    if (!storage) return;
    try { storage.setItem(config.storageKey, JSON.stringify({ seen: state.seen, step: state.step })); } catch { /* 只是本機偏好：存不了下次再提示 */ }
}

/** 錨點相對比例 → 氣泡左下角座標與寬高（父節點內容尺寸 parentW×parentH，錨點 0,0） */
export function firstVisitHintRect(parentW: number, parentH: number, config: FirstVisitHintConfig = DEFAULT_FIRST_VISIT_HINT_CONFIG): { x: number; y: number; w: number; h: number } {
    const l = config.layout;
    const w = parentW * l.widthRatio;
    const h = parentH * l.heightRatio;
    return { x: parentW * l.anchorX - w / 2, y: parentH * l.bottomRatio, w, h };
}

/**
 * 略過鈕的點擊區：貼在氣泡右側，高度取氣泡高的 80%（812x375 時約 48px，達到約 44px 的觸控下限）。
 * 寬度 20%、距右邊 8px 不變。全部由氣泡比例算出，不寫死像素。
 */
export function firstVisitSkipRect(bubble: { x: number; y: number; w: number; h: number }): { x: number; y: number; w: number; h: number } {
    const w = bubble.w * 0.2;
    const h = bubble.h * 0.8;
    return { x: bubble.x + bubble.w - w - 8, y: bubble.y + (bubble.h - h) / 2, w, h };
}
