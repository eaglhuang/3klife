// @spec-source → 見 docs/cross-reference-index.md
/**
 * UIPreviewNodeFactory
 *
 * 負責各 UILayoutNodeSpec 類型的元件建構與 Layout 設定：
 *   - setupLayout：掛載 Layout 元件並設定排列方向、間距、padding
 *   - buildPanel：套用背景 skin；無 skin 時使用 SolidBackground fallback
 *   - buildLabel：建立 Label（含 Background 子節點 + skin + i18n + 樣式）
 *   - buildButton：建立 Button（含背景 + 可選 Label 子節點）
 *   - buildScrollList：建立 ScrollView + Content + 可選 VerticalLayout
 *   - buildImage：建立 Sprite 圖片節點
 *
 * 不持有場景狀態，所有依賴由外部注入。
 * UIPreviewBuilder 作為 orchestrator，呼叫此 factory 建立各類元件。
 *
 * Unity 對照：相當於 UI 元件工廠（UIFactory / UIComponentBuilder helper class）
 */
import { relayoutIgnoringPlates } from './PlateSafeLayout';
import { Node, Label, Sprite, UITransform, Widget, Layout, ScrollView, ScrollBar, Color, Button, Toggle, Mask } from 'cc';
import { SolidBackground } from '../components/SolidBackground';
import { UISkinResolver } from './UISkinResolver';
import { UIPreviewStyleBuilder } from './UIPreviewStyleBuilder';
import type { UILayoutNodeSpec } from './UISpecTypes';
import { installMinTouchTarget } from './TouchTargetHitArea';
import { UIPreviewDiagnostics } from './UIPreviewDiagnostics';
import { UIPreviewLayoutBuilder } from './UIPreviewLayoutBuilder';
import { resolveLabelText, type LabelTextSpec } from './UILabelText';

export class UIPreviewNodeFactory {

    /** 由 UIPreviewBuilder 在每次 buildScreen 前同步更新 */
    i18nStrings: Record<string, string> = {};

    constructor(
        private readonly skinResolver: UISkinResolver,
        private readonly styleBuilder: UIPreviewStyleBuilder,
        private readonly layoutBuilder: UIPreviewLayoutBuilder,
    ) {}

    // ─── 元件類型建構 ─────────────────────────────────────────────────────────

    /**
     * 建構面板：優先套用 skin；若 skin 不存在則使用 SolidBackground fallback。
     * Unity 對照：Image 元件 + 純色半透明背景 fallback
     */
    async buildPanel(node: Node, spec: UILayoutNodeSpec): Promise<void> {
        if (spec.skinSlot && await this.styleBuilder.applyBackgroundSkin(node, spec.skinSlot)) {
            return;
        }
        // 讀取 skin slot 的 _fallback 顏色（資源尚未匯入時，顯示可識別的佔位色）
        const slot = spec.skinSlot ? this.skinResolver.getSlot(spec.skinSlot) : null;
        const fallbackHex: string   = (slot as any)?._fallback ?? '#1E2328';
        const fallbackAlpha: number = (slot as any)?._fallbackOpacity ?? 200;
        const bg = node.addComponent(SolidBackground);
        const c  = this.skinResolver.resolveColor(fallbackHex);
        bg.color = new Color(c.r, c.g, c.b, fallbackAlpha);
    }

    /**
     * 建構 Label 文字節點。
     *
     * 因 Label（UIRenderer）不能與 Sprite / SolidBackground 共存於同一節點，
     * 當有 skinSlot 時，額外建立 Background 子節點承載 UIRenderer，Label 放父節點。
     * （不能靠 slot.kind 判斷，因 SolidBackground.onLoad() 會主動建立 Sprite）
     *
     * Unity 對照：TextMeshPro + 分層 Image（background）的標準層次結構
     */
    async buildLabel(node: Node, spec: UILayoutNodeSpec): Promise<void> {
        if (spec.skinSlot) {
            const bgNode = new Node('Background');
            bgNode.layer = node.layer;
            node.addChild(bgNode);
            const nodeT = node.getComponent(UITransform);
            const bgT   = bgNode.addComponent(UITransform);
            if (nodeT) bgT.setContentSize(nodeT.width, nodeT.height);
            const bgW = bgNode.addComponent(Widget);
            bgW.isAlignTop = bgW.isAlignBottom = bgW.isAlignLeft = bgW.isAlignRight = true;
            bgW.top = bgW.bottom = bgW.left = bgW.right = 0;
            try {
                await this.styleBuilder.applyBackgroundSkin(bgNode, spec.skinSlot);
            } catch (e) {
                UIPreviewDiagnostics.labelSkinApplyError(spec.name, spec.skinSlot, e as Error);
            }
        }

        const label = node.addComponent(Label);
        // 預設 NONE 溢出會依字串把節點寬度撐開；spec 有寫死寬度時，套完樣式要還原（人物傳記被撐到 2384px、整段變一行，PROG-2-1625）
        const transform = node.getComponent(UITransform);
        const specWidth = typeof spec.width === 'number' ? spec.width : null;

        // 文字優先順序：textKey > text > bind > 空字串
        if (spec.textKey) {
            label.string = resolveLabelText(spec as LabelTextSpec, this.i18nStrings);
        } else if ((spec as any).text !== undefined) {
            label.string = (spec as any).text as string;
        } else if (spec.bind) {
            // DATA-1-0001: bind path 顯示為 {xxx.yyy} 佔位文字，方便 Preview 辨識資料來源
            // Unity 對照：Inspector 顯示 ViewModel 欄位名稱作為預覽提示
            label.string = `{${spec.bind}}`;
        } else {
            // [UI-2-0023] fallback to empty string to avoid showing node name as UI text.
            // Business logic (onBuildComplete) must explicitly bind this label.
            UIPreviewDiagnostics.labelFallbackWarning(spec.name);
            label.string = '';
        }

        if (spec.styleSlot) {
            const style = this.skinResolver.getLabelStyle(spec.styleSlot);
            if (style) {
                this.styleBuilder.applyLabelStyle(label, style);
                if (typeof spec.fontSize === 'number' && spec.fontSize > 0) {
                    label.fontSize = spec.fontSize;
                    label.lineHeight = Math.round(spec.fontSize * 1.25);
                }
                // applyLabelStyle 已保證 overflow ≥ SHRINK，不再硬蓋
                // 按鈕文字未指定對齊時置中（開場「繼續」卡在按鈕左上角）
                if (node.parent?.getComponent(Button)) {
                    if (!style.alignExplicit?.horizontal) label.horizontalAlign = Label.HorizontalAlign.CENTER;
                    if (!style.alignExplicit?.vertical) label.verticalAlign = Label.VerticalAlign.CENTER;
                }
            } else {
                // styleSlot 找不到時，仍保障 SHRINK
                label.overflow = Label.Overflow.SHRINK;
            }
        } else {
            // 無 styleSlot 的 label，一律 SHRINK 防溢出
            // Unity 對照：TextMeshPro AutoSize 預設行為
            label.overflow = Label.Overflow.SHRINK;
        }
        if (specWidth !== null && transform && transform.width !== specWidth && label.overflow !== Label.Overflow.NONE) {
            transform.width = specWidth;
        }
        // Styling runs while overflow is still NONE, so Cocos shrinks the box to one line of text;
        // a fixed-size mode must get the source height back too (e.g. 戰法等級 stacked one glyph per line).
        const specBoxHeight = typeof spec.height === 'number' ? spec.height : null;
        if (specBoxHeight !== null && transform && transform.height !== specBoxHeight
            && (label.overflow === Label.Overflow.SHRINK || label.overflow === Label.Overflow.CLAMP)) {
            transform.height = specBoxHeight;
        }
        // A box the source laid out as one line must stay one line: glyph widths differ slightly
        // between engines, so never wrap it (e.g. "LV.7" split in two and grown to double height).
        const specHeight = typeof spec.height === 'number' ? spec.height : null;
        if (specHeight !== null && label.lineHeight > 0 && specHeight < label.lineHeight * 1.5
            && label.overflow !== Label.Overflow.NONE) {
            // RESIZE_HEIGHT always wraps in Cocos; SHRINK keeps the measured box and scales instead.
            label.overflow = Label.Overflow.SHRINK;
            (label as unknown as { enableWrapText: boolean }).enableWrapText = false; // not in the test cc mock
            if (transform) transform.height = specHeight;
        }
    }

    /**
     * 建構按鈕。
     * Unity 對照：Button + Image（background）+ Text（label）的標準層次結構
     */
    async buildButton(node: Node, spec: UILayoutNodeSpec): Promise<void> {
        const button = node.getComponent(Button) || node.addComponent(Button);
        button.target = node;
        await this._buildButtonVisuals(node, spec, button);
        installMinTouchTarget(node, undefined, spec.touchMin);
    }

    /**
     * 建構勾選切換（Toggle）。Cocos Toggle 繼承 Button，外觀與文字沿用 buildButton 流程；
     * 另掛 Toggle 元件（預設未勾選），勾選變化由 Toggle 在節點上發出 'toggle' 事件。
     */
    async buildToggle(node: Node, spec: UILayoutNodeSpec): Promise<void> {
        const toggle = node.getComponent(Toggle) || node.addComponent(Toggle);
        toggle.target = node;
        toggle.isChecked = false;
        await this._buildButtonVisuals(node, spec, toggle);
        installMinTouchTarget(node);
    }

    private async _buildButtonVisuals(node: Node, spec: UILayoutNodeSpec, button: Button): Promise<void> {
        const applied = spec.skinSlot
            ? await this.styleBuilder.applyButtonSkin(node, spec.skinSlot, button)
            : false;

        if (!applied) {
            await this.buildPanel(node, spec);
        }

        // 若有文字，建立子 Label 節點
        if (spec.textKey || spec.bind || (spec as any).text !== undefined) {
            const labelNode = new Node('Label');
            labelNode.layer  = node.layer;
            labelNode.parent = node;
            const lt      = labelNode.addComponent(UITransform);
            const parentT = node.getComponent(UITransform);
            if (parentT) lt.setContentSize(parentT.width, parentT.height);
            // 不傳 skinSlot：避免子 Label 節點重複掛背景 skin（Sprite 與 Label UIRenderer 互斥）
            await this.buildLabel(labelNode, { ...spec, skinSlot: undefined });
        }
    }

    /**
     * 建構捲動列表（ScrollView + Content + 可選 VerticalLayout）。
     *
     * 層次：DataList(Sprite背景 + ScrollView) → view(Mask) → Content(Layout)
     * 不能把 Mask 加在 DataList 節點上：buildPanel 已先掛 Sprite（UIRenderer）derivate，
     * cc.Graphics（Mask 內部使用）與 cc.Sprite 同節點會衝突。
     * Unity 對照：ScrollRect + viewport(Mask) + Content RectTransform + VerticalLayoutGroup
     */
    async buildScrollList(
        node: Node,
        spec: UILayoutNodeSpec,
        width: number,
        height: number,
    ): Promise<void> {
        // 規格自帶唯一內容節點：節點路徑要維持 ScrollView/<內容>，走另一種結構
        if (spec.children?.length === 1) {
            await this._buildScrollShell(node, spec, width, height);
            return;
        }

        // 背景 skin 掛在 DataList 節點本身
        await this.buildPanel(node, spec);

        const sv      = node.addComponent(ScrollView);
        sv.horizontal = false;
        sv.vertical   = true;

        // viewport 子節點：放 Mask（避免與 DataList 上的 Sprite 衝突）
        // Unity 對照：ScrollRect.viewport RectTransform with Mask component
        const viewPort        = new Node('view');
        viewPort.layer        = node.layer;
        viewPort.parent       = node;
        const viewPortT       = viewPort.addComponent(UITransform);
        viewPortT.setContentSize(width, height);
        viewPortT.setAnchorPoint(0.5, 1);
        const viewW           = viewPort.addComponent(Widget);
        viewW.isAlignTop      = viewW.isAlignBottom = viewW.isAlignLeft = viewW.isAlignRight = true;
        viewW.top             = viewW.bottom = viewW.left = viewW.right = 0;
        const mask            = viewPort.addComponent(Mask);
        mask.type             = Mask.Type.GRAPHICS_RECT;

        // Content 容器在 viewport 下（Unity 對照：ScrollRect.content RectTransform）
        const content  = new Node('Content');
        content.layer  = viewPort.layer;
        content.parent = viewPort;
        const contentT = content.addComponent(UITransform);
        contentT.setContentSize(width, height);
        contentT.setAnchorPoint(0.5, 1);  // 對齊頂部，往下擴展

        if (spec.layout) {
            this.layoutBuilder.setupLayout(content, spec);
            const layout = content.getComponent(Layout)!;
            layout.resizeMode = Layout.ResizeMode.CONTAINER;
        }

        sv.content = content;

        if (spec.scrollbar) {
            const barWidth = spec.scrollbar.width ?? 12;
            const barRight = spec.scrollbar.right ?? 4;
            const barTop = spec.scrollbar.top ?? 8;
            const barBottom = spec.scrollbar.bottom ?? 8;

            const barNode = new Node('VerticalScrollBar');
            barNode.layer = node.layer;
            barNode.parent = node;

            const barTransform = barNode.addComponent(UITransform);
            barTransform.setContentSize(barWidth, Math.max(0, height - barTop - barBottom));
            barTransform.setAnchorPoint(1, 1);

            const barWidget = barNode.addComponent(Widget);
            barWidget.isAlignTop = true;
            barWidget.isAlignBottom = true;
            barWidget.isAlignRight = true;
            barWidget.isAlignLeft = false;
            barWidget.top = barTop;
            barWidget.bottom = barBottom;
            barWidget.right = barRight;
            barWidget.left = 0;

            const trackSlot = spec.scrollbar.trackSkinSlot ?? 'general.scrollbar.track';
            const thumbSlot = spec.scrollbar.thumbSkinSlot ?? 'general.scrollbar.thumb';
            await this.buildPanel(barNode, { ...spec, skinSlot: trackSlot });

            const handleNode = new Node('Handle');
            handleNode.layer = node.layer;
            handleNode.parent = barNode;
            const handleTransform = handleNode.addComponent(UITransform);
            handleTransform.setContentSize(Math.max(4, barWidth - 4), 48);
            handleTransform.setAnchorPoint(0.5, 1);
            await this.buildPanel(handleNode, { ...spec, skinSlot: thumbSlot });

            const scrollBar = barNode.addComponent(ScrollBar);
            scrollBar.direction = ScrollBar.Direction.VERTICAL;
            scrollBar.enableAutoHide = spec.scrollbar.autoHide ?? true;
            scrollBar.autoHideTime = spec.scrollbar.autoHideTime ?? 1.2;
            const handleSprite = handleNode.getComponent(Sprite);
            if (handleSprite) {
                scrollBar.handle = handleSprite;
            }
            sv.verticalScrollBar = scrollBar;
            scrollBar.setScrollView(sv);
            scrollBar.show();
        }

        // 儲存 itemTemplate，供 onBuildComplete 動態生成列項時取用
        (node as any)._itemTemplate = spec.itemTemplate;
    }

    /**
     * 規格自帶內容的捲動區：ScrollView 節點本身當 viewport。
     * Mask 與 Sprite 不能同節點，所以背景 skin 移到第一個子節點。內容由 bindScrollContent 接上。
     * Unity 對照：ScrollRect 與 Mask 同物件，Background 是獨立子物件
     */
    private async _buildScrollShell(node: Node, spec: UILayoutNodeSpec, width: number, height: number): Promise<void> {
        const bg = new Node('ScrollBg');
        bg.layer = node.layer;
        bg.parent = node;
        bg.addComponent(UITransform).setContentSize(width, height);
        const bgWidget = bg.addComponent(Widget);
        bgWidget.isAlignTop = bgWidget.isAlignBottom = bgWidget.isAlignLeft = bgWidget.isAlignRight = true;
        bgWidget.top = bgWidget.bottom = bgWidget.left = bgWidget.right = 0;
        await this.buildPanel(bg, spec);

        const mask = node.addComponent(Mask);
        mask.type = Mask.Type.GRAPHICS_RECT;

        const sv = node.addComponent(ScrollView);
        sv.horizontal = false;
        sv.vertical = true;
    }

    /**
     * 把規格自帶的內容節點接成 ScrollView.content：頂端對齊、高度跟著子節點，往下捲。
     * ScrollView 在 onEnable 才註冊內容的事件，這裡節點可能已啟用，所以重新啟用一次。
     */
    bindScrollContent(scrollNode: Node, content: Node): void {
        const sv = scrollNode.getComponent(ScrollView);
        const view = scrollNode.getComponent(UITransform);
        const contentT = content.getComponent(UITransform);
        if (!sv || !view || !contentT) return;

        contentT.setAnchorPoint(0.5, 1);
        const layout = content.getComponent(Layout);
        if (layout) {
            layout.resizeMode = Layout.ResizeMode.CONTAINER;
            relayoutIgnoringPlates(layout, true);
        }
        content.setPosition((0.5 - view.anchorX) * view.width, (1 - view.anchorY) * view.height);

        sv.enabled = false;
        sv.content = content;
        sv.enabled = true;
    }

    /**
     * 建構圖片節點。
     * 若 spriteFrame 尚未匯入（開發期常見），讀取 skin slot 的 _fallback 顏色作為佔位背景，
     * 確保節點在截圖與 Editor Preview 中永遠可見。
     *
     * Unity 對照：Image（Source Image 直接指向 Sprite）+ Inspector 預設色塊
     */
    async buildImage(node: Node, spec: UILayoutNodeSpec): Promise<void> {
        if (!spec.skinSlot) {
            const sprite = node.getComponent(Sprite) || node.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            if (spec.interactable) {
                const button = node.getComponent(Button) || node.addComponent(Button);
                button.target = node;
                button.interactable = true;
            }
            return;
        }

        const slot  = this.skinResolver.getSlot(spec.skinSlot);
        const resolveOpacity = (rawOpacity: unknown): number | null => {
            if (typeof rawOpacity !== 'number' || Number.isNaN(rawOpacity)) {
                return null;
            }
            const opacityValue = rawOpacity <= 1 ? Math.round(rawOpacity * 255) : Math.round(rawOpacity);
            return Math.max(0, Math.min(255, opacityValue));
        };

        if (slot && (slot.kind === 'color-rect' || (slot as any).kind === 'color')) {
            await this.styleBuilder.applyBackgroundSkin(node, spec.skinSlot);
            if (spec.interactable) {
                const button = node.getComponent(Button) || node.addComponent(Button);
                button.target = node;
                button.interactable = true;
            }
            return;
        }

        if ((slot as any)?.loadOnShow
            && this.styleBuilder.deferArt?.(node, spec.skinSlot, () => this.buildImage(node, spec))) return;

        const frame = await this.skinResolver.getSpriteFrame(spec.skinSlot);

        if (!frame) {
            // sprite 資源尚未匯入 → 用 _fallback 顏色做可見佔位，避免節點完全透明
            const fallbackHex: string = (slot as any)?._fallback ?? '#2A2A2A';
            const fallbackOpacity: number = (slot as any)?._fallbackOpacity ?? 180;
            const bg = node.addComponent(SolidBackground);
            bg.color = this.skinResolver.resolveColor(fallbackHex);
            bg.color = new Color(bg.color.r, bg.color.g, bg.color.b, fallbackOpacity);
            // 若有 interactable 設定仍要掛 Button
            if (spec.interactable) {
                const button = node.getComponent(Button) || node.addComponent(Button);
                button.target = node;
                button.interactable = true;
            }
            return;
        }

        if (this._usesFittedImage(spec)) {
            this._buildFittedImage(node, spec, frame, resolveOpacity((slot as any)?.opacity ?? (slot as any)?.alpha));
            if (spec.interactable) {
                const button = node.getComponent(Button) || node.addComponent(Button);
                button.target = node;
                button.interactable = true;
            }
            return;
        }

        const sprite       = node.addComponent(Sprite);
        sprite.sizeMode    = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = frame;
        sprite.trim        = false;
        const alpha = resolveOpacity((slot as any)?.opacity ?? (slot as any)?.alpha);
        if (alpha !== null) {
            sprite.color = new Color(sprite.color.r, sprite.color.g, sprite.color.b, alpha);
        }
        if (slot?.kind === 'sprite-frame') {
            this.styleBuilder.applySpriteSkin(sprite, slot.spriteType, slot.border);
        }

        // 讓 image 節點也能作為可點擊控制項使用，供 portrait / icon button 類規格共用。
        if (spec.interactable) {
            const button = node.getComponent(Button) || node.addComponent(Button);
            button.target = node;
            button.interactable = true;
        }
    }

    private _usesFittedImage(spec: UILayoutNodeSpec): boolean {
        const fit = spec.objectFit || 'fill';
        return fit !== 'fill';
    }

    private _buildFittedImage(node: Node, spec: UILayoutNodeSpec, frame: NonNullable<Sprite['spriteFrame']>, alpha: number | null): void {
        const hostTransform = node.getComponent(UITransform) || node.addComponent(UITransform);
        const boxWidth = Math.max(1, hostTransform.width || frame.width || frame.originalSize.width || 1);
        const boxHeight = Math.max(1, hostTransform.height || frame.height || frame.originalSize.height || 1);
        const naturalWidth = Math.max(1, frame.originalSize.width || frame.width || 1);
        const naturalHeight = Math.max(1, frame.originalSize.height || frame.height || 1);
        const fit = spec.objectFit || 'fill';

        const containScale = Math.min(boxWidth / naturalWidth, boxHeight / naturalHeight);
        const coverScale = Math.max(boxWidth / naturalWidth, boxHeight / naturalHeight);
        let scale = containScale;
        if (fit === 'cover') scale = coverScale;
        else if (fit === 'none') scale = 1;
        else if (fit === 'scale-down') scale = Math.min(1, containScale);

        const contentWidth = Math.max(1, naturalWidth * scale);
        const contentHeight = Math.max(1, naturalHeight * scale);
        const position = this._parseObjectPosition(spec.objectPosition);

        if (fit === 'cover') {
            const mask = node.getComponent(Mask) || node.addComponent(Mask);
            mask.type = Mask.Type.GRAPHICS_RECT;
        }

        const contentNode = new Node(`${node.name}_ImageContent`);
        contentNode.layer = node.layer;
        contentNode.parent = node;
        const contentTransform = contentNode.addComponent(UITransform);
        contentTransform.setContentSize(contentWidth, contentHeight);

        const x = -boxWidth / 2 + (boxWidth - contentWidth) * position.x + contentWidth / 2;
        const y = boxHeight / 2 - (boxHeight - contentHeight) * position.y - contentHeight / 2;
        contentNode.setPosition(x, y, 0);

        const sprite = contentNode.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = frame;
        sprite.trim = false;
        if (alpha !== null) {
            sprite.color = new Color(sprite.color.r, sprite.color.g, sprite.color.b, alpha);
        }
    }

    private _parseObjectPosition(raw: string | undefined): { x: number; y: number } {
        if (!raw) return { x: 0.5, y: 0.5 };
        const parts = raw.trim().toLowerCase().split(/\s+/).filter(Boolean);
        let x: number | null = null;
        let y: number | null = null;
        for (const part of parts) {
            const parsed = this._parseObjectPositionToken(part);
            if (!parsed) continue;
            if (parsed.axis === 'x') x = parsed.value;
            else if (parsed.axis === 'y') y = parsed.value;
            else if (x === null) x = parsed.value;
            else if (y === null) y = parsed.value;
        }
        return { x: x ?? 0.5, y: y ?? 0.5 };
    }

    private _parseObjectPositionToken(token: string): { axis: 'x' | 'y' | 'any'; value: number } | null {
        switch (token) {
            case 'left': return { axis: 'x', value: 0 };
            case 'center': return { axis: 'any', value: 0.5 };
            case 'right': return { axis: 'x', value: 1 };
            case 'top': return { axis: 'y', value: 0 };
            case 'bottom': return { axis: 'y', value: 1 };
            default: {
                const percent = token.match(/^(-?\d+(?:\.\d+)?)%$/);
                if (!percent) return null;
                const value = Math.max(0, Math.min(1, Number.parseFloat(percent[1]) / 100));
                return { axis: 'any', value };
            }
        }
    }
}
