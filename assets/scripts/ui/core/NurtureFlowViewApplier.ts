// @spec-source → UI 規格補遺_2026-04-11_培育戰場轉蛋pending.md (doc_ui_0031) NurtureSession
/**
 * NurtureFlowViewApplier — 把 NurtureFlowController / BondingSetupController 吐出的 view 套到 UCUF 組出來的節點上
 *
 * 只做「照單顯示」：文字、顯示 / 隱藏、按鈕可按與否（變暗）。沒有任何規則判斷。
 *
 * Unity 對照：像 View.Bind(viewModel)，把 ViewModel 的欄位一次寫進 Text / GameObject.SetActive /
 * Button.interactable。
 */
import { UIOpacity, UITransform, Widget, type Node } from 'cc';
import { plateText, qHeadPath, roundHead } from '../life/cocos/LifeLayerUi';
import type { UITemplateBinder } from './UITemplateBinder';
import type { FlowView } from './NurtureFlowController';
import { placeTutorialTarget } from './OnboardingTargetHighlight';

const DISABLED_OPACITY = 110;
const ENABLED_OPACITY = 255;

/** 任何流程控制器吐出的 view 只要有這三組 key → 值，就能用同一個 applier 套到節點上 */
export type FlowViewState = Pick<FlowView, 'texts' | 'actives' | 'enabled'>;

export function applyFlowView(binder: UITemplateBinder, view: FlowViewState & { fills?: Record<string, number>; highlight?: string | null; heads?: Record<string, { id: string; name: string } | null> }): void {
    binder.setTexts(view.texts);
    binder.setActives(view.actives);
    for (const [id, who] of Object.entries(view.heads ?? {})) paintViewHead(binder.getNode(id), who);
    for (const [id, ratio] of Object.entries(view.fills ?? {})) {
        const node = binder.getNode(id);
        const transform = node?.getComponent(UITransform);
        const track = node?.parent?.getComponent(UITransform);
        if (!node || !transform || !track) continue;
        transform.setContentSize(track.width * Math.max(0, Math.min(1, ratio)), transform.height);
        node.getComponent(Widget)?.updateAlignment();
    }
    for (const [id, enabled] of Object.entries(view.enabled)) {
        const button = binder.getButton(id);
        if (!button) continue;
        button.interactable = enabled;
        const opacity = button.node.getComponent(UIOpacity) ?? button.node.addComponent(UIOpacity);
        opacity.opacity = enabled ? ENABLED_OPACITY : DISABLED_OPACITY;
    }
    // 新手引導高亮：欄位有給才處理（null＝收起框）；框在 tutorialHighlight 節點，按鈕已套完顯示狀態才量位置
    if (view.highlight !== undefined) placeTutorialTarget(binder, view.highlight ? binder.getNode(view.highlight) ?? null : null);
}

/** 名字旁的圓頭像；沒有圖就在圓底上寫名字第一個字。同一人不重畫 */
function paintViewHead(host: Node | null | undefined, who: { id: string; name: string } | null): void {
    if (!host) return;
    host.active = !!who;
    if (!who) return;
    const name = `Head_${who.id}`;
    if (host.getChildByName(name)) return;
    for (const child of [...host.children]) child.destroy();
    const d = host.getComponent(UITransform)?.width ?? 0;
    const path = qHeadPath(who.id, null);
    const head = roundHead(host, name, d, path, false);
    if (!path) plateText(head, who.name.slice(0, 1), Math.round(d * 0.45), 'lifeInk', 0, 0, d, d);
}

export const applyNurtureFlowView = applyFlowView;
