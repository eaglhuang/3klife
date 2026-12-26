// @spec-source → 直屏橫屏切換與區域版面規格書（做法 C）；學府視窗開著時轉向的就地重建（實玩回報 v57）
/**
 * AcademyRotateRedraw — 學府視窗開著時轉手機：大廳換場景重載會延後，宿主就地重建後版面回到 JSON 預設，
 * 這裡記住每個宿主最後一次畫面狀態並重新套上。
 *
 * Unity 對照：Panel 重新 Instantiate 之後，再 Bind 一次上一份 ViewModel。
 */
import { applyFlowView } from './NurtureFlowViewApplier';
import type { AcademyFlowViewState } from './AcademyFlowView';
import { applyInterruptCardFit } from './AcademyInterruptFit';
import type { Node } from 'cc';
import type { UITemplateBinder } from './UITemplateBinder';
import type { ScreenTier } from './ScreenOrientationTier';

/** 只取重畫需要的兩個欄位；不直接引用 UIScreenPreviewHost，免得把它拉進測試型別檢查 */
export interface AcademyRedrawHost { node: Node; binder: UITemplateBinder | null }

const lastViews = new WeakMap<object, AcademyFlowViewState>();

export function isAcademyHostName(name: string): boolean {
    return /^Academy\w*Host$/.test(name);
}

export function anyAcademyHostOpen(children: ReadonlyArray<{ name: string; active: boolean }>): boolean {
    return children.some((c) => c.active && isAcademyHostName(c.name));
}

/**
 * 掛宿主時要不要套整頁縮放（fitLandscapeHost 之後跟著畫布尺寸重算）。只看沒有直版版面的 scalable 宿主。
 * 學府宿主橫拿掛載也要套：開著彈框轉直拿時大廳不重載，沒套過的話停在 1920 寬、左右被切。
 */
export function hostNeedsScaleFit(hostName: string, portraitAtMount: boolean, tier: ScreenTier, hasPortraitVariant: boolean): boolean {
    // 名門求親自己依寬度排版，整頁縮放會讓字小於下限
    if (tier !== 'scalable' || hasPortraitVariant || hostName === 'MarriageProposalHost') return false;
    return portraitAtMount || isAcademyHostName(hostName);
}

export function rememberAcademyView(host: object, view: AcademyFlowViewState): void {
    lastViews.set(host, view);
}

/** 只重畫開著的宿主；沒開的下次打開時流程本來就會重新套用 */
export function redrawAcademyHost<H extends AcademyRedrawHost>(
    host: H,
    flow: { redrawAfterRebuild(host: H): void } | null | undefined,
): void {
    if (!host.node.active) return;
    const view = lastViews.get(host);
    if (!view) return;
    if (host.binder) applyFlowView(host.binder, view);
    if (host.node.name === 'AcademyInterruptHost') applyInterruptCardFit(host.node, view);
    flow?.redrawAfterRebuild(host);
}
