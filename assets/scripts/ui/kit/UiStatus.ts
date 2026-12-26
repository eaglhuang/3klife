// @spec-source → docs/ui-ux/ui-kit-interface.md (doc_other_4292) v0.2
/** UiStatus — 提示條、空狀態、載入中（含失敗重試）、領獎排隊。 */
import { BlockInputEvents, Color, Graphics, Node, Tween, tween } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { MaterialPlate } from '../components/MaterialPlate';
import { mountUiButton, type UiButtonHandle } from './UiButton';
import { UI_KIT } from './UiKitLogic';
import { uiHostSize, uiInk, uiLabel, uiLifetime, uiMaterial, uiNode, uiPlace, uiPx, uiShowIcon, uiString, uiWrite } from './UiKitNodes';
import type { UiButtonEvent, UiEmptyView, UiHandle, UiLoadingView, UiRewardPort, UiToastView } from './UiKitTypes';
import { uiOverlayGate } from './UiPopup';

const TONE_COLOR = { success: '#BFE8C2', warning: '#FFD98A' } as const;

/** 大廳與戰場各有一支提示條在聽同一個事件，排隊由它們自己管 */
export function showUiToast(view: UiToastView): void {
    const tone = view.tone === 'success' || view.tone === 'warning' ? TONE_COLOR[view.tone] : null;
    services().event.emit('SHOW_TOAST', {
        message: uiString(view.text),
        duration: view.seconds,
        key: view.key,
        level: view.level,
        surviveOverlay: view.keepIfCovered,
        ...(tone ? { color: new Color().fromHEX(tone) } : {}),
    });
}

export function hideUiToast(key: string): void {
    services().event.emit('HIDE_TOAST', { key });
}

/** 撐滿父節點、置中排列 */
export function mountUiEmpty(parent: Node, first: UiEmptyView, onEvent: (event: UiButtonEvent) => void): UiHandle<UiEmptyView> {
    const root = uiNode(parent, 'UiEmpty');
    const icon = uiNode(root, 'Icon');
    const text = uiLabel(root, 'Text');
    const howTo = uiLabel(root, 'HowTo');
    let go: UiButtonHandle | null = null;
    let view = first;
    const draw = (): void => {
        const { width, height } = uiHostSize(parent);
        if (width <= 0) return;
        const px = uiPx;
        const w = Math.min(width - px(32), px(300));
        const material = uiMaterial(root);
        uiPlace(root, { x: 0, y: 0, w: width, h: height });
        uiPlace(icon, { x: 0, y: px(84), w: px(56), h: px(56) });
        uiWrite(text, uiString(view.text), { x: 0, y: px(36), w, h: px(28) }, UI_KIT.bodyFont);
        uiWrite(howTo, uiString(view.howTo), { x: 0, y: px(-6), w, h: px(48) }, UI_KIT.buttonFont, true);
        uiInk(text, material);
        uiInk(howTo, material, false);
        go?.place(0, px(-60), Math.min(w, px(180)));
    };
    const rebuild = (): void => {
        go?.destroy();
        go = view.go ? mountUiButton(root, view.go, onEvent) : null;
        void uiShowIcon(icon, view.icon);
        draw();
    };
    const destroy = uiLifetime(parent, root, draw, () => go?.destroy());
    rebuild();
    return { update: (next) => { view = next; rebuild(); }, destroy };
}

/** screen＝蓋住整個父節點並擋點擊；inline＝放在父節點中間 */
export function mountUiLoading(parent: Node, first: UiLoadingView, onEvent: (event: UiButtonEvent) => void): UiHandle<UiLoadingView> {
    const root = uiNode(parent, 'UiLoading');
    const plate = uiNode(root, 'Plate');
    const ring = uiNode(root, 'Ring').addComponent(Graphics);
    const label = uiLabel(root, 'Text');
    let retry: UiButtonHandle | null = null;
    let view = first;
    let shown = false;
    const wait = { t: 0 };
    if (first.scope === 'screen') root.addComponent(BlockInputEvents);

    const draw = (): void => {
        const { width, height } = uiHostSize(parent);
        if (width <= 0) return;
        const px = uiPx;
        const { state } = view;
        const failed = state.kind === 'failed';
        const material = uiMaterial(root);
        const w = Math.min(width - px(32), px(280));
        uiPlace(root, { x: 0, y: 0, w: width, h: height });
        for (const child of root.children) child.active = shown;
        ring.node.active = shown && !failed;
        uiPlace(plate, { x: 0, y: 0, w, h: px(failed ? 156 : 124) });
        MaterialPlate.attach(plate, { kind: 'panel', material });
        uiWrite(label, uiString(state.kind === 'failed' ? state.reason : state.text), { x: 0, y: px(failed ? 28 : -28), w: w - px(48), h: px(44) }, UI_KIT.bodyFont, true);
        uiInk(label, material);
        uiPlace(ring.node, { x: 0, y: px(18), w: px(36), h: px(36) });
        drawRing(ring, px(16), state.kind === 'loading' ? state.progress : undefined);
        retry?.place(0, px(-32), px(140));
    };
    const apply = (): void => {
        const { state } = view;
        retry?.destroy();
        retry = state.kind === 'failed' ? mountUiButton(root, state.retry, onEvent) : null;
        // 失敗不等延遲，玩家要立刻知道
        if (state.kind === 'failed') { Tween.stopAllByTarget(wait); shown = true; }
        Tween.stopAllByTarget(ring.node);
        ring.node.angle = 0;
        if (state.kind === 'loading' && state.progress === undefined) tween(ring.node).by(1, { angle: -360 }).repeatForever().start();
        draw();
    };
    const destroy = uiLifetime(parent, root, draw, () => {
        Tween.stopAllByTarget(wait);
        Tween.stopAllByTarget(ring.node);
        retry?.destroy();
    });
    apply();
    if (!shown) tween(wait).delay((first.delayMs ?? 1000) / 1000).call(() => { shown = true; draw(); }).start();
    return { update: (next) => { view = next; apply(); }, destroy };
}

/** 包住既有 RewardScreen：等彈窗與確認框都關了才開，收完才放行下一個 */
export function uiRewardPort<Notice>(screen: { show(notice: Notice): Promise<void> }): UiRewardPort<Notice> {
    let pending = 0;
    return {
        get busy() { return pending > 0; },
        show: async (notice) => {
            pending++;
            let leave: () => void = () => undefined;
            try {
                await new Promise<void>((resolve) => { leave = uiOverlayGate.request('reward', resolve); });
                await screen.show(notice);
            } finally {
                pending--;
                leave();
            }
        },
    };
}

function drawRing(g: Graphics, radius: number, progress?: number): void {
    g.clear();
    g.lineWidth = radius * 0.22;
    g.strokeColor = new Color(201, 162, 75, 70);
    g.circle(0, 0, radius);
    g.stroke();
    const part = progress === undefined ? 0.28 : Math.max(0, Math.min(1, progress));
    if (part <= 0) return;
    g.strokeColor = new Color(201, 162, 75, 255);
    g.arc(0, 0, radius, Math.PI / 2, Math.PI / 2 - part * Math.PI * 2, false);
    g.stroke();
}
