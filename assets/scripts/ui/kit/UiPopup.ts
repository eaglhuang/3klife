// @spec-source → docs/ui-ux/ui-kit-interface.md (doc_other_4292) v0.2
/**
 * UiPopup — 共用彈窗外框與二次確認框。
 * 外框管底板、標題、關閉、返回、按鈕列、安全區、轉向重排；內容由畫面自己掛在 content。
 * 按關閉只發事件，要不要關由畫面決定（呼叫 destroy）。
 */
import { BlockInputEvents, Color, Director, director, EventTouch, Graphics, Label, Node } from 'cc';
import { MaterialPlate } from '../components/MaterialPlate';
import { estimateTextWidth } from '../core/PremiumKitLogic';
import { currentScreenCssScale } from '../core/ReadableText';
import { mountUiButton, type UiButtonHandle } from './UiButton';
import { UI_KIT, UiOverlayGate, uiPopupLayout, type UiBox, type UiOverlayKind, type UiSize } from './UiKitLogic';
import { uiHostInsets, uiHostSize, uiInk, uiLabel, uiLifetime, uiMaterial, uiNode, uiPlace, uiString, uiWrite } from './UiKitNodes';
import type { UiConfirmResult, UiConfirmView, UiHandle, UiPopupEvent, UiPopupView } from './UiKitTypes';

/** 全遊戲共用一份排隊 */
export const uiOverlayGate = new UiOverlayGate();

export interface UiPopupHandle extends UiHandle<UiPopupView> {
    readonly node: Node;
    /** 內容掛這裡，中心為原點；大小已扣角花與內距 */
    readonly content: Node;
    contentSize(): UiSize;
}

interface PopupExtra {
    kind: UiOverlayKind;
    dangerId?: string;
    /** 內容想要的高度（css px） */
    contentCss?: () => number;
    onDestroyed?: () => void;
}
const openPopups = new Map<string, UiPopupHandle>();
/** 同鍵已開著時的「底層檢查」（與 openPopups 同鍵；同鍵再開時用，只在底層蓋住時才提） */
const openChecks = new Map<string, () => void>();

/**
 * 大廳底層節點（節點名，皆為大廳宿主的直接子節點）：排到顯示中彈窗之上時，彈窗才提到它之上。
 * 只列底層畫面與大廳常駐元件；子畫面、確認框、獎勵提示、設定、出戰編組、街道頁等刻意開在彈窗之上的一律不列。
 * 盤點與查法見 out/ui-popup-ontop-notes-v2.md。
 */
export const HALL_BASE_LAYER_NODES: readonly string[] = [
    'LobbyHallHost', 'LobbyMainHost', 'CityHubHost', 'Year1GoalsHost', 'Background',
    'BtnMindMailbox', 'StreetEntryButton', 'HonorWallEntry', 'TreasuryStatusWidget',
];

/**
 * 教學框、系統層與提示條：彈窗被提起時，這些節點永遠留在彈窗之上（節點名）。
 * RotationCover 同 kit/UiRotationCover.ts 的 ROTATION_COVER_NAME（不在此 import，避免拉進 LifeUiKit）；
 * SaveReloadFailOverlay 是 ui/dev/SaveReloadFailOverlay.ts 的根節點名；SeasonPopupSkipButton 是季報上的跳過鈕，須在季報之上。
 */
const POPUP_UNDER_NODES: readonly string[] = [
    'OnboardingTutorialHost', 'RotationCover', 'SaveReloadFailOverlay', 'ToastContainer', 'SeasonPopupSkipButton',
];

/** 排在最上面、啟用中的大廳底層節點索引（沒有回 -1） */
function topmostHallBaseIndex(list: readonly Node[]): number {
    let top = -1;
    for (let i = 0; i < list.length; i++) {
        if (list[i].active && HALL_BASE_LAYER_NODES.includes(list[i].name)) top = i;
    }
    return top;
}

/** 底層節點是否排在這個顯示中彈窗之上（只看底層清單，子畫面與確認框不算） */
function hallCovers(parent: Node, root: Node): boolean {
    return topmostHallBaseIndex(parent.children) > parent.children.indexOf(root);
}

/**
 * 底層蓋住彈窗時才呼叫：把位於最上面底層節點之下的顯示中彈窗，各自提到底層節點之上（保持彼此順序）；
 * 底層之上的子畫面與確認框不動，仍在最上。提示條與教學框等再移到最上，留在彈窗之上。
 */
function raiseAboveHall(parent: Node): void {
    const list = parent.children;
    const top = topmostHallBaseIndex(list);
    if (top < 0) return;
    const base = list[top];
    const below = list.filter((c, i) => i < top && c.active && c.name.startsWith('UiPopup:')).reverse();
    for (const popup of below) popup.setSiblingIndex(base.getSiblingIndex());
    for (const child of [...parent.children]) {
        if (POPUP_UNDER_NODES.includes(child.name)) child.setSiblingIndex(parent.children.length - 1);
    }
}

/** 彈窗剛開（排隊放行）：提到最上層，再把上述底下節點移到彈窗之上（保留它們彼此的順序） */
function openOnTop(parent: Node, root: Node): void {
    if (!parent.isValid || !root.isValid || !root.active) return;
    root.setSiblingIndex(parent.children.length - 1);
    for (const child of [...parent.children]) {
        if (child !== root && POPUP_UNDER_NODES.includes(child.name)) child.setSiblingIndex(parent.children.length - 1);
    }
}

/** 同鍵已開著時回傳原本那個（底層蓋住時才提回），不會再開一層 */
export function mountUiPopup(parent: Node, view: UiPopupView, onEvent: (event: UiPopupEvent) => void): UiPopupHandle {
    const open = openPopups.get(view.key);
    if (open) {
        openChecks.get(view.key)?.();
        return open;
    }
    return mountPopup(parent, view, onEvent, { kind: 'popup' });
}

function mountPopup(parent: Node, first: UiPopupView, onEvent: (event: UiPopupEvent) => void, extra: PopupExtra): UiPopupHandle {
    const root = uiNode(parent, `UiPopup:${first.key}`);
    // 輪到自己之前先藏著
    root.active = false;
    root.addComponent(BlockInputEvents);
    const mask = root.addComponent(Graphics);
    const panel = uiNode(root, 'Panel');
    const title = uiLabel(root, 'Title');
    const content = uiNode(root, 'Content');
    let view = first;
    let alive = true;
    let size: UiSize = { width: 0, height: 0 };
    let buttons: UiButtonHandle[] = [];
    let leaveGate: (() => void) | null = null;

    const emit = (event: UiPopupEvent): void => { if (alive && root.active) onEvent(event); };
    const corner = symbolButton(root, 'Close', '×', () => emit({ type: 'close', by: 'corner' }));
    const help = symbolButton(root, 'Help', '?', () => { if (view.help) emit({ type: 'help', text: view.help }); });
    const back = mountUiButton(root, { id: 'popup.back', role: 'tertiary', text: { key: 'ui.kit.back', zhTW: '返回' } }, () => emit({ type: 'close', by: 'back' }));
    // 面板與內容接住點擊不往上傳，傳到 root 的就一定是點遮罩
    panel.on(Node.EventType.TOUCH_END, stopTouch);
    content.on(Node.EventType.TOUCH_END, stopTouch);
    root.on(Node.EventType.TOUCH_END, (touch?: EventTouch) => {
        stopTouch(touch);
        if (view.close.mask) emit({ type: 'close', by: 'mask' });
    });

    const rebuildButtons = (): void => {
        for (const button of buttons) button.destroy();
        buttons = (view.buttons ?? []).slice(0, 3).map((b) => mountUiButton(root, b, emit, b.id === extra.dangerId));
    };
    const layout = (): void => {
        const host = uiHostSize(parent);
        if (host.width <= 0 || host.height <= 0) return;
        const l = uiPopupLayout(host, uiHostInsets(parent), currentScreenCssScale(), { ...view, buttons: view.buttons?.slice(0, 3) }, extra.contentCss?.());
        const material = uiMaterial(root);
        uiPlace(root, { x: 0, y: 0, w: host.width, h: host.height });
        mask.clear();
        mask.fillColor = new Color(0, 0, 0, 160);
        mask.rect(-host.width / 2, -host.height / 2, host.width, host.height);
        mask.fill();
        uiPlace(panel, l.panel);
        MaterialPlate.attach(panel, { kind: 'panel', material });
        uiWrite(title, uiString(view.title), l.title, view.titleCss ?? UI_KIT.bodyFont + 2);
        uiInk(title, material);
        uiPlace(content, l.content);
        buttons.forEach((b, i) => b.place(l.buttons[i].x, l.buttons[i].y, l.buttons[i].w, l.buttons[i].h));
        corner(l.corner);
        help(l.help);
        back.node.active = !!l.back;
        if (l.back) back.place(l.back.x, l.back.y, l.back.w, l.back.h);
        const changed = size.width !== l.content.w || size.height !== l.content.h;
        size = { width: l.content.w, height: l.content.h };
        if (changed) emit({ type: 'relayout', ...size });
    };
    // 底層（大廳主畫面、常駐元件等）排到彈窗之上時才提彈窗；子畫面、確認框等不搶
    const checkHall = (): void => { if (alive && parent.isValid && root.isValid && root.active && hallCovers(parent, root)) raiseAboveHall(parent); };
    const onChildAdded = (): void => checkHall();
    // 底層提前（setSiblingIndex、顯示切換）不發事件（例：_raiseYear1Host、_bringNodeToFront）：每幀只看底層清單
    const onFrame = (): void => checkHall();
    parent.on(Node.EventType.CHILD_ADDED, onChildAdded, root);
    director?.on?.(Director.EVENT_BEFORE_UPDATE, onFrame, root);
    const destroy = uiLifetime(parent, root, layout, () => {
        alive = false;
        if (parent.isValid) parent.off(Node.EventType.CHILD_ADDED, onChildAdded, root);
        director?.off?.(Director.EVENT_BEFORE_UPDATE, onFrame, root);
        openPopups.delete(first.key);
        openChecks.delete(first.key);
        for (const button of [...buttons, back]) button.destroy();
        extra.onDestroyed?.();
        leaveGate?.();
    });
    const handle: UiPopupHandle = {
        node: root, content, destroy,
        update: (next) => { view = next; rebuildButtons(); layout(); },
        contentSize: () => size,
    };
    openPopups.set(first.key, handle);
    openChecks.set(first.key, checkHall);
    rebuildButtons();
    layout();
    leaveGate = uiOverlayGate.request(extra.kind, () => {
        root.active = true;
        openOnTop(parent, root);
        // 排隊期間可能轉過向
        layout();
    });
    return handle;
}

const confirms = new Map<string, Promise<UiConfirmResult>>();

/** 只回一次；同鍵已開著時回同一個結果 */
export function uiConfirm(parent: Node, view: UiConfirmView): Promise<UiConfirmResult> {
    const pending = confirms.get(view.key);
    if (pending) return pending;
    const danger = view.tone === 'danger' && !!view.cancel;
    const result = new Promise<UiConfirmResult>((resolve) => {
        const yes = { id: 'confirm.yes', role: danger ? 'secondary' : 'primary', text: view.confirm } as const;
        const no = view.cancel ? { id: 'confirm.no', role: danger ? 'primary' : 'secondary', text: view.cancel } as const : null;
        let answer: UiConfirmResult = 'dismissed';
        let body: Label | null = null;
        const write = (width: number, height: number): void => {
            if (!body) return;
            const box: UiBox = { x: 0, y: 0, w: width, h: height };
            uiWrite(body, uiString(view.body), box, UI_KIT.bodyFont, true);
            uiInk(body, uiMaterial(body.node), false);
        };
        const popup = mountPopup(parent, {
            key: `confirm:${view.key}`, size: 'small', title: view.title, close: { corner: false, mask: false },
            // 預設鈕放右邊拇指側：一般是確認，危險時是取消
            buttons: no ? (danger ? [yes, no] : [no, yes]) : [yes],
        }, (event) => {
            if (event.type === 'relayout') write(event.width, event.height);
            if (event.type !== 'press') return;
            answer = event.id === yes.id ? 'confirm' : 'cancel';
            popup.destroy();
        }, {
            kind: 'confirm', dangerId: danger ? yes.id : undefined,
            contentCss: () => {
                const text = uiString(view.body);
                // 內容寬 272 css px；英文按字換行會多用一些，多留一行
                const lines = text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(estimateTextWidth(line, UI_KIT.bodyFont) / 272)), 1);
                return lines * UI_KIT.bodyFont * 1.3;
            },
            onDestroyed: () => {
                confirms.delete(view.key);
                resolve(answer);
            },
        });
        body = uiLabel(popup.content, 'Body');
        write(popup.contentSize().width, popup.contentSize().height);
    });
    confirms.set(view.key, result);
    return result;
}

function stopTouch(touch?: EventTouch): void {
    if (touch) touch.propagationStopped = true;
}

function symbolButton(parent: Node, name: string, symbol: string, onTap: () => void): (box: UiBox | null) => void {
    const node = uiNode(parent, name);
    const label = uiLabel(node, 'Symbol');
    node.on(Node.EventType.TOUCH_END, (touch?: EventTouch) => { stopTouch(touch); onTap(); });
    return (box) => {
        node.active = !!box;
        if (!box) return;
        uiPlace(node, box);
        uiWrite(label, symbol, { x: 0, y: 0, w: box.w * 0.7, h: box.h * 0.7 }, 20);
        MaterialPlate.attach(node, { kind: 'square', material: uiMaterial(node), width: box.w * 0.8, height: box.h * 0.8 });
    };
}
