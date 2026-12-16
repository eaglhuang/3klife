// @spec-source → docs/遊戲規格文件/系統規格書/直屏橫屏切換與區域版面規格書.md (§7 網頁示範畫面)
import { _decorator, Color, Component, Graphics, HorizontalTextAlignment, Label, Node, UITransform, VerticalTextAlignment, Widget } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { getOrientationManager } from '../core/OrientationManager';
import type { OrientationMode } from '../core/OrientationCore';
import { loadRegionFile } from '../core/OrientationRegionLoader';
import { resolveRegions, type RegionFile, type RegionRect } from '../core/OrientationRegions';

const { ccclass } = _decorator;

const SCREEN_ID = 'orientation-demo';
const REGION_COLORS: Record<string, Color> = {
    header: new Color(58, 84, 120, 255),
    content: new Color(44, 62, 48, 255),
    footer: new Color(96, 62, 44, 255),
};
const MODES: ReadonlyArray<{ mode: OrientationMode; key: string; zh: string }> = [
    { mode: 'auto', key: 'orientation.demo.auto', zh: '自動' },
    { mode: 'landscape', key: 'orientation.demo.landscape', zh: '橫屏' },
    { mode: 'portrait', key: 'orientation.demo.portrait', zh: '直屏' },
];

/**
 * 直橫屏切換示範畫面（?demo=orientation）。三個區域（header／content／footer）由區域資料檔決定位置，
 * 旋轉時只改節點尺寸與位置並重畫色塊，不重建節點（節點數固定，無記憶體成長）。
 */
@ccclass('OrientationDemoPanel')
export class OrientationDemoPanel extends Component {
    private _file: RegionFile | null = null;
    private _unsub: (() => void) | null = null;
    private readonly _regionNodes = new Map<string, Node>();
    private _info!: Label;
    private _buttons = new Map<OrientationMode, Node>();
    private _built = false;

    start(): void {
        void this._boot();
    }

    onDestroy(): void {
        this._unsub?.();
        this._unsub = null;
    }

    private async _boot(): Promise<void> {
        try {
            await services().i18n.ensureLoaded();
        } catch { /* 語系載入失敗：tr() 會回 zhTW 原文 */ }
        this._file = await loadRegionFile(SCREEN_ID);
        if (!this.node?.isValid) return;
        this._build();
        const mgr = getOrientationManager();
        // ?orient=portrait|landscape 可直接指定初始方向（驗收用）
        const initial = new URLSearchParams((globalThis as { location?: { search?: string } }).location?.search ?? '').get('orient');
        if (initial === 'portrait' || initial === 'landscape') mgr.setMode(initial);
        this._unsub = mgr.on('changed', () => this._layout());
        this._layout();
    }

    private _t(key: string, zh: string, ...args: string[]): string {
        return services().i18n.tr(key, zh, ...args);
    }

    private _makeNode(name: string, parent: Node): Node {
        const n = new Node(name);
        n.layer = this.node.layer;
        parent.addChild(n);
        n.addComponent(UITransform);
        return n;
    }

    private _makeLabel(parent: Node, name: string, fontSize: number): Label {
        const n = this._makeNode(name, parent);
        const label = n.addComponent(Label);
        label.fontSize = fontSize;
        label.lineHeight = Math.round(fontSize * 1.3);
        label.color = new Color(255, 255, 255, 255);
        label.horizontalAlign = HorizontalTextAlignment.CENTER;
        label.verticalAlign = VerticalTextAlignment.CENTER;
        return label;
    }

    private _build(): void {
        if (this._built || !this._file) return;
        this._built = true;
        const root = this.node;
        root.getComponent(UITransform) ?? root.addComponent(UITransform);
        const widget = root.getComponent(Widget) ?? root.addComponent(Widget);
        widget.isAlignHorizontalCenter = true;
        widget.isAlignVerticalCenter = true;
        widget.horizontalCenter = 0;
        widget.verticalCenter = 0;

        for (const id of Object.keys(this._file.orientations.landscape?.regions ?? this._file.orientations.portrait?.regions ?? {})) {
            const n = this._makeNode(`Region_${id}`, root);
            n.addComponent(Graphics);
            this._regionNodes.set(id, n);
        }
        const header = this._regionNodes.get('header');
        if (header) {
            const title = this._makeLabel(header, 'Title', 48);
            title.string = this._t('orientation.demo.title', '直橫屏切換示範');
            this._info = this._makeLabel(header, 'Info', 30);
            this._info.node.setPosition(0, -56, 0);
        }
        const content = this._regionNodes.get('content');
        if (content) {
            const body = this._makeLabel(content, 'Body', 40);
            body.string = this._t('orientation.demo.content', '中央內容區（只改尺寸位置，不重建節點）');
            body.overflow = Label.Overflow.RESIZE_HEIGHT;
            body.enableWrapText = true;
            body.node.getComponent(UITransform)!.setContentSize(800, 60);
        }
        const footer = this._regionNodes.get('footer');
        if (footer) {
            MODES.forEach(({ mode, key, zh }) => {
                const b = this._makeNode(`Btn_${mode}`, footer);
                b.addComponent(Graphics);
                const label = this._makeLabel(b, 'Text', 40);
                label.string = this._t(key, zh);
                b.on(Node.EventType.TOUCH_END, () => getOrientationManager().setMode(mode));
                this._buttons.set(mode, b);
            });
        }
    }

    private _fill(node: Node, w: number, h: number, color: Color): void {
        node.getComponent(UITransform)!.setContentSize(w, h);
        const g = node.getComponent(Graphics)!;
        g.clear();
        g.fillColor = color;
        g.rect(-w / 2, -h / 2, w, h);
        g.fill();
    }

    private _layout(): void {
        if (!this._file || !this._built) return;
        const mgr = getOrientationManager();
        const resolved = resolveRegions(this._file, mgr.orientation, mgr.info.safeInsets);
        if (!resolved) return;
        this.node.getComponent(UITransform)!.setContentSize(resolved.designWidth, resolved.designHeight);
        this.node.getComponent(Widget)?.updateAlignment();
        for (const [id, node] of this._regionNodes) {
            const r: RegionRect | undefined = resolved.rects[id];
            if (!r) continue;
            node.active = r.visible;
            node.setPosition(r.x, r.y, 0);
            this._fill(node, r.width, r.height, REGION_COLORS[id] ?? new Color(80, 80, 80, 255));
        }
        // 狀態列文字
        const oriName = mgr.orientation === 'portrait'
            ? this._t('orientation.demo.portrait', '直屏') : this._t('orientation.demo.landscape', '橫屏');
        this._info.string = this._t('orientation.demo.info', '目前：{0}　設計 {1}×{2}', oriName,
            String(resolved.designWidth), String(resolved.designHeight));
        // 底部三顆按鈕：平均分配 footer 寬度，目前模式高亮
        const footerRect = resolved.rects.footer;
        if (footerRect) {
            const gap = 24;
            const bw = Math.min(360, (footerRect.width - gap * (MODES.length + 1)) / MODES.length);
            const bh = Math.min(120, footerRect.height - 40);
            MODES.forEach(({ mode }, i) => {
                const b = this._buttons.get(mode)!;
                b.setPosition((i - (MODES.length - 1) / 2) * (bw + gap), 0, 0);
                const active = mgr.mode === mode;
                this._fill(b, bw, bh, active ? new Color(200, 150, 40, 255) : new Color(70, 70, 70, 255));
                b.getChildByName('Text')!.getComponent(UITransform)!.setContentSize(bw, bh);
            });
        }
    }
}
