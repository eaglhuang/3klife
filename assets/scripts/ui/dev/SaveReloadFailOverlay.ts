// @spec-source → PROG-2-12361 標題設定「重新開始／還原上一局」；換存檔後重載失敗的處理
/**
 * SaveReloadFailOverlay — 重載失敗時的全螢幕遮罩：擋住所有點擊與按鍵、沒有關閉鈕，玩家只能關掉遊戲重新打開。
 * 規格見 core/services/SaveReloadFailPrompt.ts（RELOAD_FAIL_PROMPT）。純程式建節點，掛在場景 Canvas 最上層。
 */
import { BlockInputEvents, Canvas, Color, director, js, Label, Node, UITransform, view, Widget } from 'cc';
import { RELOAD_FAIL_PROMPT, ReloadWatchdog } from '../../core/services/SaveReloadFailPrompt';
import { reloadApp } from '../../core/services/SaveRestartRunner';

function paintSolid(node: Node, color: Color): void {
    const SolidBackgroundClass = js.getClassByName('SolidBackground') as (new () => { color: Color }) | null;
    if (!SolidBackgroundClass) return;
    (node.addComponent(SolidBackgroundClass as never) as unknown as { color: Color }).color = color;
}

function fillParent(node: Node): void {
    const widget = node.addComponent(Widget);
    widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
    widget.top = widget.bottom = widget.left = widget.right = 0;
}

/** 顯示遮罩；回傳是否已掛上場景（沒有場景時無從顯示） */
export function showSaveReloadFailOverlay(text: string): boolean {
    if (!RELOAD_FAIL_PROMPT.fullScreen || !RELOAD_FAIL_PROMPT.blocksInput || RELOAD_FAIL_PROMPT.dismissible) return false;
    const scene = director.getScene();
    if (!scene) return false;
    const host = scene.getComponentInChildren(Canvas)?.node ?? scene;
    const size = view.getVisibleSize();

    const root = new Node('SaveReloadFailOverlay');
    root.layer = host.layer;
    root.parent = host;
    root.addComponent(UITransform).setContentSize(size.width, size.height);
    fillParent(root);
    // 全螢幕吃掉點擊與按鍵；這裡不加任何按鈕
    root.addComponent(BlockInputEvents);

    const dim = new Node('Dim');
    dim.layer = root.layer;
    dim.parent = root;
    dim.addComponent(UITransform).setContentSize(size.width, size.height);
    paintSolid(dim, new Color(0, 0, 0, 235));
    fillParent(dim);

    const label = new Node('Text');
    label.layer = root.layer;
    label.parent = root;
    label.addComponent(UITransform).setContentSize(size.width * 0.8, size.height * 0.5);
    const tx = label.addComponent(Label);
    tx.string = text;
    tx.fontSize = 32;
    tx.lineHeight = 44;
    tx.color = new Color(255, 255, 255, 255);
    tx.horizontalAlign = Label.HorizontalAlign.CENTER;
    tx.verticalAlign = Label.VerticalAlign.CENTER;
    tx.overflow = Label.Overflow.RESIZE_HEIGHT;
    tx.enableWrapText = true;

    // 疊在最上層
    root.setSiblingIndex(host.children.length - 1);
    return true;
}

/**
 * 重新載入遊戲並看門（PROG-2-12718）：先蓋「重新載入中」遮罩擋連點，重載失敗或 3 秒後頁面還在，就疊上「請重新開啟」遮罩。
 * 三個入口（還原／重開、讀檔失敗放棄、另一分頁較新）都走這裡。
 */
export function reloadWithWatchdog(busyText: string, failText: string, engineRestart: () => void, onFail?: () => void): void {
    new ReloadWatchdog({
        showBusy: () => { showSaveReloadFailOverlay(busyText); },
        showFail: () => { showSaveReloadFailOverlay(failText); onFail?.(); },
        setTimer: (fn, ms) => { setTimeout(fn, ms); },
    }).run(() => reloadApp((globalThis as { location?: { reload?: () => void } }).location, engineRestart));
}
