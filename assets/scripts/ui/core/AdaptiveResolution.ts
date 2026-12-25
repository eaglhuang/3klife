// @spec-source → 見 docs/cross-reference-index.md
import { ResolutionPolicy, view } from 'cc';

/**
 * 依視窗比例切換縮放策略（PROG-2-1626）。
 * 專案預設 FIXED_HEIGHT：視窗比設計比例（16:9）窄時左右會被裁掉，
 * 左上返回鍵與列表第一欄（武將姓名）就落在畫面外。
 * 窄視窗改用 FIXED_WIDTH 保住整個寬度；寬視窗維持 FIXED_HEIGHT。
 */
export function pickResolutionPolicy(frameWidth: number, frameHeight: number, designWidth: number, designHeight: number): number {
    if (frameWidth <= 0 || frameHeight <= 0 || designWidth <= 0 || designHeight <= 0) return ResolutionPolicy.FIXED_HEIGHT;
    return frameWidth / frameHeight < designWidth / designHeight
        ? ResolutionPolicy.FIXED_WIDTH
        : ResolutionPolicy.FIXED_HEIGHT;
}

/**
 * 戰場直屏攝影機方案：戰場開著時強制 FIXED_HEIGHT（高度同橫屏、寬度超出由攝影機平移）。
 * 只在戰場開啟期間生效；離開戰場還原，橫屏與其他畫面不受影響。
 */
export function resolveResolutionPolicy(
    frameWidth: number,
    frameHeight: number,
    designWidth: number,
    designHeight: number,
    battleFixedHeight: boolean,
    designHeld = false,
): number {
    // A held design must keep its exact canvas size, otherwise widgets stretch over each other.
    if (designHeld) return ResolutionPolicy.SHOW_ALL;
    if (battleFixedHeight) return ResolutionPolicy.FIXED_HEIGHT;
    return pickResolutionPolicy(frameWidth, frameHeight, designWidth, designHeight);
}

let installed = false;
let currentPolicy: number | null = null;
let battleFixedHeight = false;
let applyNow: (() => void) | null = null;
let designHeld = false;

/** A rotation is being held back (see OrientationManager); set before the design size is re-applied. */
export function setDesignHeld(on: boolean): void {
    designHeld = on;
}

/**
 * 別處（OrientationManager 換設計解析度）直接改了策略時回報，讓快取跟實際一致。
 * 沒回報的話：直式 547 寬（固定高）縮到 375 寬該改固定寬，快取卻以為早就是固定寬而跳過，左右就被裁掉。
 */
export function noteAppliedResolutionPolicy(policy: number): void {
    currentPolicy = policy;
}

/** 戰場開始／離開時呼叫；已安裝時立即重套策略 */
export function setBattleFixedHeightPolicy(on: boolean): void {
    battleFixedHeight = on;
    applyNow?.();
}

/** 安裝一次即可；之後視窗縮放時自動重選策略（只在策略真的改變時才重設，避免 resize 迴圈） */
export function installAdaptiveResolution(): void {
    if (installed || !view?.getFrameSize) return;
    installed = true;
    const apply = (): void => {
        const frame = view.getFrameSize();
        const design = view.getDesignResolutionSize();
        const next = resolveResolutionPolicy(frame.width, frame.height, design.width, design.height, battleFixedHeight, designHeld);
        if (next === currentPolicy) return;
        currentPolicy = next;
        view.setResolutionPolicy(next);
    };
    applyNow = apply;
    apply();
    view.on('canvas-resize', apply);
}
