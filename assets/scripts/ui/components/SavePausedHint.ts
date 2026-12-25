// @spec-source → 存檔讀取失敗保護（總PM 1226）
/**
 * SavePausedHint — 存檔暫停中的常駐一行提示：貼在安全區上緣置中，只有描邊文字，不接收點擊。
 * 場景換掉節點就沒了，所以每幀檢查一次；沒暫停時不建任何節點。
 * 另一個分頁有較新進度時不用提示字，改蓋一層擋住整個畫面、只能重新整理的彈窗。
 */
import { Color, director, Director, Label, LabelOutline, Node, sys, UITransform, view } from 'cc';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';
import { showConfirmModal } from './ConfirmModal';
import { confirmModalNodeName } from './ConfirmModalLogic';

const NODE_NAME = 'SavePausedHint';
const HEIGHT = 26;

export interface HintArea {
    width: number;
    height: number;
    /** 安全區上緣內縮 */
    top: number;
}

export function syncSavePausedHint(canvas: Node | null, blocked: boolean, text: () => string, area: HintArea): void {
    if (!canvas) return;
    let node = canvas.getChildByName(NODE_NAME);
    if (!blocked) {
        if (node) node.active = false;
        return;
    }
    if (!node) {
        node = new Node(NODE_NAME);
        node.layer = canvas.layer;
        canvas.addChild(node);
        node.addComponent(UITransform);
        const label = node.addComponent(Label);
        label.fontSize = 18;
        label.lineHeight = 22;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        label.color = new Color(255, 232, 170, 255);
        const outline = node.addComponent(LabelOutline);
        outline.color = new Color(40, 20, 10, 255);
        outline.width = 3;
    }
    node.active = true;
    node.getComponent(UITransform)!.setContentSize(Math.min(area.width * 0.8, 420), HEIGHT);
    node.setPosition(0, area.height / 2 - area.top - HEIGHT / 2, 0);
    const label = node.getComponent(Label)!;
    const value = text();
    if (label.string !== value) label.string = value;
    // 之後掛上來的面板不可蓋住它
    if (canvas.children[canvas.children.length - 1] !== node) node.setSiblingIndex(canvas.children.length - 1);
}

const STALE_KEY = 'save.stale-tab';

export interface StaleTabBlock {
    stale: () => boolean;
    copy: () => { body: string; button: string };
    reload: () => void;
}

/** 蓋住整個畫面並永遠排在最上層；彈窗本身擋點擊／觸控，畫面尺寸變了就重建 */
export function syncSaveStaleBlocker(canvas: Node | null, stale: boolean, copy: StaleTabBlock['copy'], reload: () => void): void {
    if (!canvas || !stale) return;
    const found = canvas.getChildByName(confirmModalNodeName(STALE_KEY));
    if (found && found.isValid !== false) {
        const own = found.getComponent(UITransform)!;
        const screen = canvas.getComponent(UITransform)!;
        if (own.width === screen.width && own.height === screen.height) {
            if (canvas.children[canvas.children.length - 1] !== found) found.setSiblingIndex(canvas.children.length - 1);
            return;
        }
        found.removeFromParent();
        found.destroy();
    }
    const { body, button } = copy();
    showConfirmModal(canvas, { key: STALE_KEY, touch: true, title: '', body, buttons: [{ label: button, primary: true, onClick: reload }] });
}

/** 網頁版鍵盤熱鍵：在 window 擷取階段攔下，傳不到遊戲畫布。不 preventDefault，瀏覽器自己的重新整理鍵照常 */
export function swallowKeysWhile(target: { addEventListener?: (type: string, listener: (e: Event) => void, capture: boolean) => void } | null | undefined, blocked: () => boolean): void {
    for (const type of ['keydown', 'keypress', 'keyup']) {
        target?.addEventListener?.(type, (event) => { if (blocked()) event.stopImmediatePropagation(); }, true);
    }
}

let installed = false;

/** 安裝一次，之後跨場景有效 */
export function installSavePausedHint(blocked: () => boolean, text: () => string, staleTab?: StaleTabBlock): void {
    if (installed) return;
    installed = true;
    if (staleTab) swallowKeysWhile((globalThis as { window?: Window }).window, staleTab.stale);
    director.on(Director.EVENT_BEFORE_DRAW, () => {
        const canvas = director.getScene()?.getChildByName('Canvas') ?? null;
        const stale = staleTab?.stale() ?? false;
        if (stale) syncSaveStaleBlocker(canvas, true, staleTab!.copy, staleTab!.reload);
        const isBlocked = !stale && blocked();
        if (!canvas || (!isBlocked && !canvas.getChildByName(NODE_NAME))) return;
        const size = view.getVisibleSize();
        const { top } = computeSafeInsets(size, sys.getSafeAreaRect?.() ?? null);
        syncSavePausedHint(canvas, isBlocked, text, { width: size.width, height: size.height, top });
    });
}
