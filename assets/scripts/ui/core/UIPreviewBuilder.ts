// @spec-source → 見 docs/cross-reference-index.md
/**
 * UIPreviewBuilder
 *
 * 根據 UILayoutSpec（JSON）與 UISkinManifest 動態建構 Cocos 節點樹的主控器。
 * 本身只負責 orchestration，細節職責委派給三個協作模組：
 *   - UIPreviewNodeFactory    → 各類型元件建構（panel / label / button / scroll / image）
 *   - UIPreviewStyleBuilder   → 背景/按鈕 skin、Label 樣式、Widget 對齊
 *   - UIPreviewShadowManager  → shadow / noise 層附加與每幀位置同步
 *
 * Unity 對照：Prefab Variant Builder + EditorWindow 動態生成 UI 的組合
 */
import { relayoutIgnoringPlates } from './PlateSafeLayout';
import { _decorator, Button, Component, Label, Node, Sprite, UITransform,
         UIOpacity, Color, tween, Font, Widget, Layout, Graphics, view } from 'cc';
import { UISkinResolver, ResolvedButtonSkin } from './UISkinResolver';
import { services } from '../../core/managers/ServiceLoader';
import { resolveSize, widgetStretchSize, DEFAULT_TRANSITION } from './UISpecTypes';
import type { UILayoutNodeSpec, UILayoutSpec, UISkinManifest, TransitionDef,
               SkinLayerDef } from './UISpecTypes';
import { UIPreviewDiagnostics } from './UIPreviewDiagnostics';
import { isBuildHostAlive } from './UIBuildHostGuard';
import { UIPreviewStyleBuilder, ButtonVisualState } from './UIPreviewStyleBuilder';
// TODO: UIPreviewShadowManager 已移至 _pending-delete/，待所有面板遷移至 CompositePanel 後可一併刪除
import { UIPreviewShadowManager } from './_pending-delete/UIPreviewShadowManager';
import { UIPreviewNodeFactory } from './UIPreviewNodeFactory';
import { UIPreviewLayoutBuilder } from './UIPreviewLayoutBuilder';
import { UITemplateBinder } from './UITemplateBinder';
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { CssClipPathMask } from './CssClipPathMask';
import { resolveLabelText, type LabelTextSpec } from './UILabelText';
import type { ICompositeRenderer, RadarSourceSvgGeometry } from './interfaces/ICompositeRenderer';
import { radarConfigFromSourceSvg } from './RadarSvgConfig';
import { isSvgLineArtMeta, layoutSvgLineArt } from './SvgLineArt';
import { enableUnderlayOcclusion } from './UnderlayOcclusion';
import { coverSize, resolveScreenBackdrop, SCREEN_BACKDROP_TABLE_PATH,
         type ScreenBackdropTable } from './ScreenBackdrop';
import { RoundedRectBackground } from '../components/RoundedRectBackground';
import { SolidBackground } from '../components/SolidBackground';
import { GradientBackground } from '../components/GradientBackground';

const { ccclass } = _decorator;

/** True when a skin layer is a full-cover background: equal to the parent on one axis, not larger on the other. */
export function coversParentOnOneAxis(
    layerWidth: number | undefined, layerHeight: number | undefined, parentWidth: number, parentHeight: number,
): boolean {
    if (layerWidth === undefined || layerHeight === undefined || parentWidth <= 0 || parentHeight <= 0) return false;
    const sameW = Math.abs(layerWidth - parentWidth) <= 1;
    const sameH = Math.abs(layerHeight - parentHeight) <= 1;
    return (sameW && layerHeight <= parentHeight + 1) || (sameH && layerWidth <= parentWidth + 1);
}

@ccclass('UIPreviewBuilder')
export class UIPreviewBuilder extends Component {

    /** Skin 解析器：將 slot id 解析為 SpriteFrame / Color / LabelStyle */
    protected skinResolver: UISkinResolver = new UISkinResolver();

    /** i18n 字串對照表（key → 顯示文字） */
    protected i18nStrings: Record<string, string> = {};

    /** Design Tokens（顏色、elevation 等設計變數） */
    protected tokens: any = {};

    // 字型預載快取，buildScreen 前預載，applyLabelStyle 時直接取用
    private _fontCache = new Map<string, Font | null>();

    // 協作模組（Unity 對照：各 Manager / Helper component，採用 Lazy Getter 確保 Component 生命週期中永不為 null）
    private _layoutBuilder: UIPreviewLayoutBuilder | null = null;
    private get layoutBuilder(): UIPreviewLayoutBuilder {
        if (!this._layoutBuilder) {
            this._layoutBuilder = new UIPreviewLayoutBuilder();
        }
        return this._layoutBuilder;
    }

    private _styleBuilder: UIPreviewStyleBuilder | null = null;
    protected get styleBuilder(): UIPreviewStyleBuilder {
        if (!this._styleBuilder) {
            if (!this.skinResolver) this.skinResolver = new UISkinResolver();
            if (!this._fontCache) this._fontCache = new Map();
            this._styleBuilder = new UIPreviewStyleBuilder(this.skinResolver, this._fontCache);
        }
        return this._styleBuilder;
    }

    private _nodeFactory: UIPreviewNodeFactory | null = null;
    private get nodeFactory(): UIPreviewNodeFactory {
        if (!this._nodeFactory) {
            this._nodeFactory = new UIPreviewNodeFactory(this.skinResolver, this.styleBuilder, this.layoutBuilder);
        }
        return this._nodeFactory;
    }

    private _shadowManager: UIPreviewShadowManager | null = null;
    private get shadowManager(): UIPreviewShadowManager {
        if (!this._shadowManager) {
            this._shadowManager = new UIPreviewShadowManager(
                this.skinResolver, this.styleBuilder, this.layoutBuilder, () => this.node,
            );
        }
        return this._shadowManager;
    }

    // ─── 公開 API ─────────────────────────────────────────────────────────────

    /**
     * 建構整個 UI 畫面（主入口）。
     * @param layout  Layout Spec（描述節點結構與尺寸）
     * @param skin    Skin Manifest；傳 null 時使用 SolidBackground fallback
     * @param i18n    i18n 字串對照表；傳 null 時顯示 key 作為 placeholder
     * @param tokens  Design Tokens（顏色與 elevation 等變數）
     * @param host    掛載父節點，預設 this.node
     */
    public async buildScreen(
        layout: UILayoutSpec,
        skin: UISkinManifest | null,
        i18n?: Record<string, string>,
        tokens?: any,
        host: Node = this.node,
    ): Promise<Node> {
        // ⚠️ 防禦：layout 或 layout.root 為 null 時提前拋出有意義的錯誤
        // 這可讓 BattleHUD catch 區段印出詳細來源，而不是神秘的 "reading 'root'"
        if (!layout) {
            const err = new Error('[UIPreviewBuilder] buildScreen 收到 null layout，請確認 UISpecLoader 是否成功載入 JSON');
            UCUFLogger.error(LogCategory.UI, err.message);
            throw err;
        }
        if (!layout.root) {
            const err = new Error(`[UIPreviewBuilder] buildScreen layout "${layout.id ?? '?'}" 缺少 root 欄位`);
            UCUFLogger.error(LogCategory.UI, err.message, layout);
            throw err;
        }
        // PROG-2-9196: host null or destroyed (scene switch) -> abort quietly, no error overlay
        if (!isBuildHostAlive(host)) return this._abortedBuild(layout);
        UCUFLogger.info(LogCategory.UI, `[UIPreviewBuilder] buildScreen 開始 layout="${layout.id ?? '?'}" skin="${skin?.id ?? 'null'}" node="${this.node?.name ?? 'null'}"`);

        this.shadowManager?.clearDetachedShadows();

        if (skin) {
            this.skinResolver.setManifest(skin, tokens);
            await this._preloadFonts(skin);
            // G3: 並行預載所有 sprite slot，避免 buildScreen 內逐一等待（160ms → 30ms）
            // Unity 對照：Resources.LoadAll<Sprite>() 批載
            const hidden = host.activeInHierarchy === false;
            this._artHost = host;
            this._deferredArt = [];
            this.styleBuilder.deferArt = (node, _slot, apply) => this._deferArtUntilShown(node, apply);
            await this.skinResolver.preloadSlots(Object.keys(skin.slots)
                .filter((id) => !(hidden && (skin.slots[id] as { loadOnShow?: boolean }).loadOnShow)));
            if (!isBuildHostAlive(host)) return this._abortedBuild(layout);
        }
        if (i18n)   { this.i18nStrings = i18n; }
        if (tokens) { this.tokens = tokens; if (this.shadowManager) this.shadowManager.tokens = tokens; }

        // 每次 buildScreen 前同步 i18nStrings 給 nodeFactory
        if (this.nodeFactory) {
            this.nodeFactory.i18nStrings = this.i18nStrings ?? {};
        }

        // 實際尺寸優先 (PROG-2-1628)
        const hostT = host.getComponent(UITransform);
        const designWidth  = hostT && hostT.width  > 0 ? hostT.width  : (layout.canvas.designWidth  ?? 1920);
        const designHeight = hostT && hostT.height > 0 ? hostT.height : (layout.canvas.designHeight ?? 1080);
        const _tBuildScreen = UCUFLogger.perfBegin('UIPreviewBuilder.buildScreen');

        let rootNode: Node;
        try {
            rootNode = await this._buildNode(layout.root, host, designWidth, designHeight);
        } catch (e) {
            // PROG-2-9196: host destroyed mid-build is a normal abort
            if (!isBuildHostAlive(host)) return this._abortedBuild(layout);
            UIPreviewDiagnostics.buildScreenError(layout.id ?? '?', e as Error);
            throw e;
        }
        if (!isBuildHostAlive(host)) return this._abortedBuild(layout);

        // ─── Post-build Widget realignment pass ──────────────────────────────
        // 整棵節點樹建完後，統一重算所有 Widget 的對齊位置。
        //
        // 原因：_buildNode 遞迴時，Widget.updateAlignment() 是在各節點建立瞬間呼叫的，
        // 但此時父節點的 Layout 分組（VerticalLayout / HorizontalLayout 等）尚未執行，
        // 父節點的實際世界座標尚未穩定。整棵樹建完後再重算，才能拿到正確的父尺寸與位置。
        //
        // Unity 對照：Canvas.ForceUpdateCanvases() — 強制更新所有 RectTransform
        // ─────────────────────────────────────────────────────────────────────
        this._postBuildPass(rootNode);
        this._watchHostResize(host);
        this._dedupeTabSwitchNodes(rootNode);
        await this._applyScreenBackdrop(layout.id, host, rootNode, designWidth, designHeight);
        if (!isBuildHostAlive(host)) return this._abortedBuild(layout);
        UCUFLogger.perfEnd('UIPreviewBuilder.buildScreen', _tBuildScreen);

        // 通用佔位符清除：所有 UIPreviewBuilder 子類在 onBuildComplete 鉤子前
        // 清除任何 {xxx} 格式的 bind 暫存佔位文字（包含 {dynamic}、{name}、{title} …）。
        // Unity 對照：初始化前的 Text.text = "" 預設清空
        try {
            const _BIND_RE = /^\{[^}]+\}$/;
            const clearDynamic = (n: Node) => {
                const lbl = n.getComponent(Label);
                if (lbl && _BIND_RE.test(lbl.string)) lbl.string = '';
                for (const c of n.children) clearDynamic(c);
            };
            clearDynamic(rootNode);
        } catch (_e) { /* silent: 不阻擋後續綁定流程 */ }

        this.onBuildComplete(rootNode);

        // Template 自動綁定機制：掃描節點樹中帶 id 的節點，建立映射後呼叫 onReady
        const binder = new UITemplateBinder();
        binder.bind(rootNode, layout.root);
        this.onReady(binder);

        UIPreviewDiagnostics.buildScreenSuccess(layout.id ?? '?', rootNode.children.length);
        return rootNode;
    }

    /** Detached empty node returned when host is gone: callers get a Node, nothing joins the scene. */
    private _abortedBuild(layout: UILayoutSpec): Node {
        UCUFLogger.debug(LogCategory.UI, `[UIPreviewBuilder] buildScreen aborted (host destroyed) layout="${layout?.id ?? '?'}"`);
        return new Node('__aborted-build');
    }

    protected lateUpdate(): void {
        this.shadowManager.syncDetachedShadows();
        this._realignIfHostResized();
    }

    /**
     * 供子類覆寫的鉤子，在 buildScreen 完成後執行。
     * 典型用途：綁定資料、啟動動畫。
     * Unity 對照：Start() 或 Awake() 中的初始化邏輯
     *
     * @deprecated 新畫面請改用 onReady(binder)，可直接透過 binder 查找節點
     */
    protected onBuildComplete(_rootNode: Node): void { /* 子類覆寫 */ }

    /**
     * Template 時代的新鉤子：buildScreen 完成 + 自動綁定完成後呼叫。
     * 子類只需覆寫此方法，透過 binder 直接取用節點，不再需要手寫 BFS。
     *
     * Unity 對照：MonoBehaviour.Start() 搭配已自動連結好的 SerializeField
     */
    protected onReady(_binder: UITemplateBinder): void { /* 子類覆寫 */ }

    /**
     * 手動切換按鈕視覺狀態（補充 Cocos Button 原生不支援 selected 態）。
     * Unity 對照：Selectable.spriteState + Toggle.isOn 判斷視覺狀態
     */
    protected setButtonVisualState(node: Node, state: ButtonVisualState): boolean {
        const proceduralStates = (node as any)._proceduralButtonStates as Partial<Record<ButtonVisualState, string>> | undefined;
        if (proceduralStates) {
            const slotId = proceduralStates[state] ?? proceduralStates.normal;
            if (!slotId) return false;
            void this.styleBuilder.applyBackgroundSkin(node, slotId);
            return true;
        }
        const sprite   = node.getComponent(Sprite);
        const stateMap = (node as any)._buttonSkinStateMap as Record<ButtonVisualState, ResolvedButtonSkin['normal']> | undefined;
        if (!sprite || !stateMap) return false;
        const frame = stateMap[state] ?? stateMap.normal;
        if (!frame) return false;
        sprite.spriteFrame = frame;
        return true;
    }

    /** 解析 Design Token 顏色（tokenKey 可為 token 路徑或 Hex 字串） */
    public resolveColor(tokenKey: string): Color {
        return this.skinResolver.resolveColor(tokenKey);
    }

    // ─── 動畫 ─────────────────────────────────────────────────────────────────

    /**
     * 播放進場動畫（淡入）。
     * Unity 對照：Animator.SetTrigger("Show") 或 DOFade(1, duration)
     */
    public playEnterTransition(node: Node, transition?: TransitionDef): void {
        const t = { ...DEFAULT_TRANSITION, ...transition };
        if (t.enter === 'none') return;
        const opacity = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
        opacity.opacity = 0;
        tween(opacity).to(t.duration, { opacity: 255 }).start();
    }

    /**
     * 播放退場動畫（淡出），完成後執行回調。
     * Unity 對照：Animator.SetTrigger("Hide") + OnAnimationComplete callback
     */
    public playExitTransition(node: Node, transition?: TransitionDef, onComplete?: () => void): void {
        const t = { ...DEFAULT_TRANSITION, ...transition };
        if (t.exit === 'none') { onComplete?.(); return; }
        const opacity = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
        tween(opacity).to(t.duration, { opacity: 0 }).call(() => onComplete?.()).start();
    }

    // ─── 工具方法 ─────────────────────────────────────────────────────────────

    /** 取得 i18n 文字，找不到 key 時直接回傳 key 作為 fallback */
    protected t(key: string): string {
        return this.i18nStrings[key] ?? key;
    }

    /**
     * 動態填充 scroll-list 資料列。
     * @param listPath  列表節點路徑（例如 "Panel/ScrollList"）
     * @param data      資料陣列
     * @param bindFn    綁定函式，將資料寫入 row 節點（Label 等）
     */
    protected async populateList<T>(
        listPath: string,
        data: T[],
        bindFn: (item: T, row: Node) => void,
    ): Promise<void> {
        const listNode = this.node.getChildByPath(listPath);
        if (!listNode) {
            UIPreviewDiagnostics.populateListNodeNotFound(listPath, this.node.children.map(c => c.name));
            return;
        }
        const template = (listNode as any)._itemTemplate as UILayoutNodeSpec | undefined;
        if (!template) {
            UIPreviewDiagnostics.populateListTemplateNotFound(listPath, listNode.children.map(c => c.name));
            return;
        }
        // Content 可能在 view/Content（新架構）或直接在 listNode/Content（舊架構）
        const content = listNode.getChildByPath('view/Content') ?? listNode.getChildByName('Content');
        if (!content) {
            UIPreviewDiagnostics.populateListContentNotFound(listPath, listNode.children.map(c => c.name));
            return;
        }

        UIPreviewDiagnostics.populateListStart(listPath, data.length);
        const _contentT = content.getComponent(UITransform);
        // Row 子欄位的百分比間距應相對於 Row 內容區（扣掉 Row 自身的 paddingLeft/paddingRight）。
        // Content.width 在 Layout.CONTAINER 且尚未建立子節點時，可能只剩 paddingLeft + paddingRight。
        // viewPort（view）本身是 Widget(all=0) 撐滿 DataList，post-Widget 後尺寸會更可靠。
        const viewNode = listNode.getChildByName('view');
        const viewT    = viewNode?.getComponent(UITransform);
        const listT    = listNode.getComponent(UITransform);
        const availableW = (viewT?.width ?? 0) > 0 ? viewT!.width
                         : (listT?.width ?? 0) > 0 ? listT!.width
                         : 800;
        const parentW  = Math.max(availableW, 100);
        const parentH  = template.height  ?? 50;

        for (let i = 0; i < data.length; i++) {
            try {
                const row = await this._buildNode(template, content, parentW, parentH as number);
                bindFn(data[i], row);
            } catch (e) {
                UIPreviewDiagnostics.populateListRowError(i, e as Error);
            }
        }
        UIPreviewDiagnostics.populateListComplete(content.children.length);
    }

    // ─── 節點建構核心 ─────────────────────────────────────────────────────────

    protected async _buildNode(
        spec: UILayoutNodeSpec,
        parent: Node,
        parentWidth: number,
        parentHeight: number,
    ): Promise<Node> {
        const node   = new Node(spec.name);
        node.layer   = parent.layer;  // 繼承 UI_2D layer，確保 2D 攝影機下可見
        node.parent  = parent;
        const contract = typeof (spec as any)._contract === 'string' ? String((spec as any)._contract).trim().toLowerCase() : '';
        if (contract.length > 0) (node as any)._ucufContract = contract;
        const ucufId = typeof (spec as any)._ucufId === 'string' ? String((spec as any)._ucufId).trim() : '';
        if (ucufId.length > 0) (node as any)._ucufId = ucufId; // 供 UcufNodeLookup 依語意 id 找節點

        const flowChildInLayout = this._isLayoutFlowChild(spec, parent);
        const widgetDef = flowChildInLayout ? undefined : spec.widget;
        const parentLayout = parent.getComponent(Layout);
        const parentLayoutType = parentLayout?.type;
        // Grid flow child 通用規則支援：取父容器 cellSize 供 _resolveNodeSize 使用。
        const parentGridCellW = parentLayoutType === Layout.Type.GRID ? (parentLayout?.cellSize.width ?? 0) : undefined;
        const parentGridCellH = parentLayoutType === Layout.Type.GRID ? (parentLayout?.cellSize.height ?? 0) : undefined;

        if (spec.active === false) node.active = false;

        // UITransform（Unity 對照：RectTransform）
        const transform = node.addComponent(UITransform);
        const w = this._resolveNodeSize(spec.width, parentWidth, flowChildInLayout, spec, 'width', parentLayoutType, parentWidth, parentGridCellW);
        const h = this._resolveNodeSize(spec.height, parentHeight, flowChildInLayout, spec, 'height', parentLayoutType, w || parentWidth, parentGridCellH);
        transform.setContentSize(w, h);

        // Widget 對齊（Unity 對照：RectTransform anchor / stretch）
        if (widgetDef) this.layoutBuilder.applyWidget(node, widgetDef, parentWidth, parentHeight);

        // Layout（Unity 對照：LayoutGroup 系列元件）
        const isScrollListRoot = spec.type === 'scroll-list' || spec.type === 'scroll-view';
        if (!isScrollListRoot) {
            this.layoutBuilder.setupLayout(node, spec);
        }

        // 依類型建立元件（委派給 UIPreviewNodeFactory）
        switch (spec.type) {
            case 'container':
                if (spec.skinSlot) await this.styleBuilder.applyBackgroundSkin(node, spec.skinSlot);
                break;
            case 'panel':           await this.nodeFactory.buildPanel(node, spec);        break;
            case 'label':           await this.nodeFactory.buildLabel(node, spec);        this._measureFlowLabel(node, spec, flowChildInLayout); break;
            case 'button':          await this.nodeFactory.buildButton(node, spec);       break;
            case 'toggle':          await this.nodeFactory.buildToggle(node, spec);       break;
            case 'scroll-list':
            case 'scroll-view': {
                let scrollW = w;
                let scrollH = h;
                ({ width: scrollW, height: scrollH } = widgetStretchSize(widgetDef, parentWidth, parentHeight, scrollW, scrollH));
                await this.nodeFactory.buildScrollList(node, spec, scrollW, scrollH);
                break;
            }
            case 'image':           await this.nodeFactory.buildImage(node, spec);        break;
            case 'resource-counter': await this.nodeFactory.buildLabel(node, spec);       this._measureFlowLabel(node, spec, flowChildInLayout); break;
            case 'spacer': break;  // 空白佔位，無需掛載元件
            case 'composite-image': await this._buildCompositeImage(node, spec); break;
        }

        // 附加 skinLayers（UCUF 圖層疊合）
        if (spec.skinLayers && spec.skinLayers.length > 0) {
            await this._applySkinLayers(node, spec.skinLayers);
        }

        const compositeSpec = spec as UILayoutNodeSpec & {
            rendererHint?: string;
            svgMeta?: Record<string, unknown>;
        };
        if (compositeSpec.rendererHint) {
            (node as Node & { __ucufRendererHint?: string }).__ucufRendererHint = compositeSpec.rendererHint;
        }
        if (compositeSpec.svgMeta) {
            (node as Node & { __ucufSvgMeta?: Record<string, unknown> }).__ucufSvgMeta = compositeSpec.svgMeta;
            // Draw converted SVG radar through the engine-neutral renderer.
            const renderer = compositeSpec.rendererHint === 'svg-radar-chart' ? this._getSvgCompositeRenderer() : undefined;
            const radar = renderer
                ? radarConfigFromSourceSvg(compositeSpec.svgMeta as unknown as RadarSourceSvgGeometry, w, h)
                : null;
            if (renderer && radar) await renderer.drawRadarChart(node, radar);
            if (isSvgLineArtMeta(compositeSpec.svgMeta)) this._drawSvgLineArt(node, compositeSpec.svgMeta, w, h);
        }

        this._applySpecOpacity(node, spec.opacity);
        this._applySpecClipPath(node, spec.clipPath);

        // lazySlot：延遲載入插槽 — 建立空容器後停止遞迴（由 CompositePanel._onLazySlotCreated 接管）
        if (spec.lazySlot === true) {
            this._onLazySlotCreated(spec, node, w, h);
            return node;
        }

        // 附加 shadow / noise 層（委派給 UIPreviewShadowManager）
        await this.shadowManager.attachShadowLayer(node, spec, parent, w, h);
        await this.shadowManager.attachNoiseLayer(node, spec, parent, w, h);

        // 遞迴建立子節點（Widget 對齊後的實際尺寸作為 parentWidth/Height，確保百分比子節點正確計算）
        if (spec.children) {
            const nodeT      = node.getComponent(UITransform);
            let effectiveW = nodeT && nodeT.width  > 0 ? nodeT.width  : w;
            let effectiveH = nodeT && nodeT.height > 0 ? nodeT.height : h;
            ({ width: effectiveW, height: effectiveH } = widgetStretchSize(widgetDef, parentWidth, parentHeight, effectiveW, effectiveH));
            const layoutDef = spec.layout;
            if (layoutDef) {
                effectiveW = Math.max(
                    effectiveW - (layoutDef.paddingLeft ?? 0) - (layoutDef.paddingRight ?? 0),
                    0,
                );
                effectiveH = Math.max(
                    effectiveH - (layoutDef.paddingTop ?? 0) - (layoutDef.paddingBottom ?? 0),
                    0,
                );
            }
            const childWidthAllocations = this._allocateHorizontalFlowWidths(spec, effectiveW);
            for (const child of spec.children) {
                const childNode = await this._buildNode(child, node, childWidthAllocations.get(child) ?? effectiveW, effectiveH);
                if (isScrollListRoot && spec.children.length === 1) {
                    this.nodeFactory.bindScrollContent(node, childNode);
                }
            }
            this._resizeFlowNodeToContent(node, spec, flowChildInLayout);
        }

        return node;
    }

    // ─── 私有工具 ─────────────────────────────────────────────────────────────

    /**
     * lazySlot 鉤子（UCUF M2）。
     * 基類為空實作；CompositePanel 覆寫此方法以記錄插槽 entry。
     * Unity 對照：Component.OnEnable() 虛函式鉤子模式。
     */
    protected _onLazySlotCreated(_spec: UILayoutNodeSpec, _node: Node, _w: number, _h: number): void { /* no-op */ }

    /** Restyle a node built from `target` with the looks of a same-shaped `source` spec (e.g. tab active/inactive). */
    /** Draw converted line-only SVG (e.g. family-tree connectors) stretched to the node box. */
    private _drawSvgLineArt(node: Node, meta: Parameters<typeof layoutSvgLineArt>[0], w: number, h: number): void {
        const t = node.getComponent(UITransform);
        const bw = t && t.width > 0 ? t.width : w;
        const bh = t && t.height > 0 ? t.height : h;
        const segments = layoutSvgLineArt(meta, bw, bh);
        if (segments.length === 0) return;
        const g = node.getComponent(Graphics) ?? node.addComponent(Graphics);
        g.clear();
        const left = -bw * (t ? t.anchorX : 0.5);
        const top = bh * (1 - (t ? t.anchorY : 0.5));
        for (const seg of segments) {
            g.lineWidth = seg.width;
            g.strokeColor = new Color(seg.rgba[0], seg.rgba[1], seg.rgba[2], seg.rgba[3]);
            g.moveTo(left + seg.x1, top - seg.y1);
            g.lineTo(left + seg.x2, top - seg.y2);
            g.stroke();
        }
    }

    /** Renderer for converted SVG composites; subclasses supply one. */
    protected _getSvgCompositeRenderer(): ICompositeRenderer | undefined {
        return undefined;
    }

    protected async _restyleFromSpec(node: Node, target: UILayoutNodeSpec, source: UILayoutNodeSpec): Promise<void> {
        if (source.type === 'label') {
            const label = node.getComponent(Label);
            const style = source.styleSlot ? this.skinResolver.getLabelStyle(source.styleSlot) : null;
            if (label && style) {
                this.styleBuilder.applyLabelStyle(label, style);
                // 換色後補回直屏字級
                if (typeof target.fontSize === 'number' && target.fontSize > 0) {
                    label.fontSize = target.fontSize;
                    label.lineHeight = Math.round(target.fontSize * 1.25);
                }
            }
        } else if (source.skinSlot) {
            // Same fallback as buildButton: gradient skins are not button skins
            const button = node.getComponent(Button);
            const applied = button ? await this.styleBuilder.applyButtonSkin(node, source.skinSlot, button) : false;
            if (!applied) await this.styleBuilder.applyBackgroundSkin(node, source.skinSlot);
        }
        const targetChildren = target.children ?? [];
        const sourceChildren = source.children ?? [];
        for (let i = 0; i < targetChildren.length && i < sourceChildren.length; i++) {
            // Match children by name: style helpers may add extra nodes such as Background
            const child = node.getChildByName(targetChildren[i].name ?? '');
            if (child) await this._restyleFromSpec(child, targetChildren[i], sourceChildren[i]);
        }
    }

    private _dedupeTabSwitchNodes(rootNode: Node): void {
        const seenContracts = new Set<string>();
        const duplicates: Array<{ contract: string; path: string }> = [];

        const walk = (node: Node, path: string): void => {
            const contract = String((node as any)._ucufContract || '').trim().toLowerCase();
            if (/^tab\.switch(?:\.|$)/.test(contract)) {
                if (seenContracts.has(contract)) {
                    node.active = false;
                    duplicates.push({ contract, path });
                } else {
                    seenContracts.add(contract);
                }
            }

            for (const child of node.children) {
                walk(child, `${path}/${child.name}`);
            }
        };

        walk(rootNode, rootNode.name || 'Root');
        if (duplicates.length > 0) {
            UCUFLogger.warn(LogCategory.LIFECYCLE,
                `[UIPreviewBuilder] duplicate tab.switch nodes disabled count=${duplicates.length}`,
                { duplicates });
        }
    }

    private _applySpecClipPath(node: Node, clipPath?: string): void {
        const normalized = typeof clipPath === 'string' ? clipPath.trim() : '';
        const existing = node.getComponent(CssClipPathMask);
        if (!normalized) {
            if (existing) existing.enabled = false;
            return;
        }

        const clipMask = existing || node.addComponent(CssClipPathMask);
        clipMask.enabled = true;
        clipMask.clipPath = normalized;
    }

    private _allocateHorizontalFlowWidths(parentSpec: UILayoutNodeSpec, availableWidth: number): Map<UILayoutNodeSpec, number> {
        const allocations = new Map<UILayoutNodeSpec, number>();
        if (!parentSpec.children || parentSpec.layout?.type !== 'horizontal' || availableWidth <= 0) {
            return allocations;
        }

        const flowChildren = parentSpec.children.filter(child =>
            !child.widget || this._isSyntheticFillWidget(child.widget)
        );
        if (flowChildren.length === 0) return allocations;

        const spacing = parentSpec.layout.spacingX ?? parentSpec.layout.spacing ?? 0;
        const totalSpacing = Math.max(0, flowChildren.length - 1) * spacing;
        let fixedWidth = 0;
        const flexibleChildren: UILayoutNodeSpec[] = [];
        for (const child of flowChildren) {
            if (child.width !== undefined) {
                fixedWidth += resolveSize(child.width, availableWidth);
            } else {
                flexibleChildren.push(child);
            }
        }
        if (flexibleChildren.length === 0) return allocations;

        const flexibleWidth = Math.max(1, (availableWidth - fixedWidth - totalSpacing) / flexibleChildren.length);
        for (const child of flexibleChildren) {
            allocations.set(child, flexibleWidth);
        }
        return allocations;
    }

    private _isLayoutFlowChild(spec: UILayoutNodeSpec, parent: Node): boolean {
        const parentLayout = parent.getComponent(Layout);
        if (!parentLayout || parentLayout.type === Layout.Type.NONE) {
            return false;
        }
        if (!spec.widget) {
            return true;
        }
        return this._isSyntheticFillWidget(spec.widget);
    }

    private _isSyntheticFillWidget(widgetDef: UILayoutNodeSpec['widget'] | undefined): boolean {
        if (!widgetDef || typeof widgetDef !== 'object' || Array.isArray(widgetDef)) {
            return false;
        }

        const normalized = {
            top: widgetDef.top,
            left: widgetDef.left,
            right: widgetDef.right,
            bottom: widgetDef.bottom,
            hCenter: (widgetDef as any).hCenter,
            vCenter: (widgetDef as any).vCenter,
        };

        return normalized.top === 0
            && normalized.left === 0
            && normalized.right === 0
            && normalized.bottom === 0
            && normalized.hCenter === undefined
            && normalized.vCenter === undefined;
    }

    private _resolveNodeSize(
        rawValue: number | string | undefined,
        parentSize: number,
        flowChildInLayout: boolean,
        spec?: UILayoutNodeSpec,
        axis?: 'width' | 'height',
        parentLayoutType?: number,
        availableWidth?: number,
        gridCellSize?: number,
    ): number {
        if (rawValue !== undefined) {
            return resolveSize(rawValue, parentSize);
        }
        if (flowChildInLayout && spec && parentLayoutType === Layout.Type.VERTICAL && axis === 'width') {
            return Math.max(1, parentSize);
        }
        if (flowChildInLayout && spec && parentLayoutType === Layout.Type.HORIZONTAL && axis === 'width') {
            return Math.max(1, parentSize);
        }
        // Grid flow child 通用規則：未宣告尺寸時繼承 cellSize，避免 container 0×0 導致
        // 子節點 Label 觸發 SHRINK 縮字。此規則適用於任何使用 Grid layout 的 UI。
        // Unity 對照：GridLayoutGroup.cellSize 作為子節點的預設 RectTransform 尺寸。
        if (flowChildInLayout && parentLayoutType === Layout.Type.GRID && gridCellSize !== undefined && gridCellSize > 0) {
            return Math.max(1, Math.round(gridCellSize));
        }
        if (flowChildInLayout && spec && axis) {
            return this._estimateFlowNodeSize(spec, axis, availableWidth);
        }
        return flowChildInLayout ? 0 : parentSize;
    }

    private _estimateFlowNodeSize(spec: UILayoutNodeSpec, axis: 'width' | 'height', availableWidth?: number): number {
        if (spec.type !== 'label' && spec.type !== 'resource-counter') {
            return 0;
        }

        const style = spec.styleSlot ? this.skinResolver.getLabelStyle(spec.styleSlot) : null;
        const fontSize = style?.fontSize ?? 16;
        const lineHeight = style?.lineHeight ?? Math.ceil(fontSize * 1.4);
        const text = this._resolveSpecText(spec);
        const slot = spec.styleSlot ? this.skinResolver.getSlot(spec.styleSlot) : null;
        const letterSpacing = typeof (slot as any)?.letterSpacing === 'number'
            ? (slot as any).letterSpacing
            : 0;
        const chars = Array.from(text || ' ');
        const textWidth = chars.reduce((sum, char) => {
            const isWideChar = char.charCodeAt(0) > 255;
            return sum + (isWideChar ? fontSize : fontSize * 0.62);
        }, 0);
        const spacingWidth = Math.max(0, chars.length - 1) * letterSpacing;
        const estimatedWidth = Math.max(1, Math.ceil(textWidth + spacingWidth + 2));

        if (axis === 'height') {
            const wrapWidth = Math.max(0, availableWidth ?? 0);
            if (wrapWidth > 0 && estimatedWidth > wrapWidth) {
                const lines = Math.max(1, Math.ceil(estimatedWidth / wrapWidth));
                return Math.max(1, Math.ceil(lines * lineHeight));
            }
            return Math.max(1, lineHeight);
        }

        return estimatedWidth;
    }

    /** 估寬只是後備；Label 自己決定尺寸的模式下改用實測 (PROG-2-1630) */
    private _measureFlowLabel(node: Node, spec: UILayoutNodeSpec, flowChildInLayout: boolean): void {
        if (!flowChildInLayout || (spec.width !== undefined && spec.height !== undefined)) return;
        const lbl = node.getComponent(Label);
        if (!lbl) return;
        const measured = lbl.overflow === Label.Overflow.NONE
            || (lbl.overflow === Label.Overflow.RESIZE_HEIGHT && spec.height === undefined);
        if (measured) (lbl as Label & { updateRenderData?: (force?: boolean) => void }).updateRenderData?.(true);
    }

    private _resolveSpecText(spec: UILayoutNodeSpec): string {
        return resolveLabelText(spec as LabelTextSpec, this.i18nStrings);
    }

    private _resizeFlowNodeToContent(node: Node, spec: UILayoutNodeSpec, flowChildInLayout: boolean): void {
        if (!flowChildInLayout || (spec.width !== undefined && spec.height !== undefined)) {
            return;
        }

        const transform = node.getComponent(UITransform);
        if (!transform) return;

        const activeChildren = node.children.filter(child =>
            child.active &&
            child.getComponent(UITransform) &&
            !child.name.startsWith('skinLayer_')
        );
        if (activeChildren.length === 0) return;

        const layout = node.getComponent(Layout);
        let contentWidth = 0;
        let contentHeight = 0;

        if (layout && layout.type === Layout.Type.GRID) {
            const itemCount = activeChildren.length;
            const fixedCols = layout.constraint === Layout.Constraint.FIXED_COL && layout.constraintNum > 0;
            const fixedRows = layout.constraint === Layout.Constraint.FIXED_ROW && layout.constraintNum > 0;
            const columns = fixedCols
                ? layout.constraintNum
                : fixedRows
                    ? Math.max(1, Math.ceil(itemCount / layout.constraintNum))
                    : Math.max(1, itemCount);
            const rows = fixedRows
                ? layout.constraintNum
                : Math.max(1, Math.ceil(itemCount / columns));

            contentWidth = columns * layout.cellSize.width
                + Math.max(0, columns - 1) * layout.spacingX
                + layout.paddingLeft
                + layout.paddingRight;
            contentHeight = rows * layout.cellSize.height
                + Math.max(0, rows - 1) * layout.spacingY
                + layout.paddingTop
                + layout.paddingBottom;
        } else if (layout && layout.type !== Layout.Type.NONE) {
            const isVertical = layout.type === Layout.Type.VERTICAL;
            const spacing = isVertical ? layout.spacingY : layout.spacingX;
            const spacingTotal = Math.max(0, activeChildren.length - 1) * spacing;
            for (const child of activeChildren) {
                const childTransform = child.getComponent(UITransform)!;
                if (isVertical) {
                    contentWidth = Math.max(contentWidth, childTransform.width);
                    contentHeight += childTransform.height;
                } else {
                    contentWidth += childTransform.width;
                    contentHeight = Math.max(contentHeight, childTransform.height);
                }
            }
            if (isVertical) {
                contentHeight += spacingTotal + layout.paddingTop + layout.paddingBottom;
                contentWidth += layout.paddingLeft + layout.paddingRight;
            } else {
                contentWidth += spacingTotal + layout.paddingLeft + layout.paddingRight;
                contentHeight += layout.paddingTop + layout.paddingBottom;
            }
        } else {
            for (const child of activeChildren) {
                const childTransform = child.getComponent(UITransform)!;
                contentWidth = Math.max(contentWidth, childTransform.width);
                contentHeight = Math.max(contentHeight, childTransform.height);
            }
        }

        const nextWidth = spec.width === undefined ? Math.max(1, Math.ceil(Math.max(contentWidth, transform.width))) : transform.width;
        const nextHeight = spec.height === undefined ? Math.max(1, Math.ceil(Math.max(contentHeight, transform.height))) : transform.height;
        transform.setContentSize(nextWidth, nextHeight);
    }

    private _applySpecOpacity(node: Node, rawOpacity: number | undefined): void {
        if (typeof rawOpacity !== 'number' || Number.isNaN(rawOpacity)) {
            return;
        }

        const resolvedOpacity = rawOpacity <= 1 ? Math.round(rawOpacity * 255) : Math.round(rawOpacity);
        const clampedOpacity = Math.max(0, Math.min(255, resolvedOpacity));
        const opacity = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
        opacity.opacity = clampedOpacity;
    }

    /**
     * composite-image 節點：將 compositeImageLayers 依 zOrder 排序後，
     * 逐層建立子 Sprite 節點疊合。
     * Unity 對照：多層 RawImage 手動疊合的 Composite Image 元件。
     */
    private async _buildCompositeImage(node: Node, spec: UILayoutNodeSpec): Promise<void> {
        const layers = spec.compositeImageLayers;
        if (!layers || layers.length === 0) return;

        const sorted = [...layers].sort((a, b) => a.zOrder - b.zOrder);
        const ut = node.getComponent(UITransform)!;

        for (const layer of sorted) {
            const frame = await this.skinResolver.getSpriteFrame(layer.spriteSlotId);
            if (!frame) continue;

            const child = new Node(`composite_${layer.spriteSlotId}`);
            child.layer = node.layer;  // UI camera only renders UI_2D
            node.addChild(child);

            const childT = child.addComponent(UITransform);
            childT.width  = ut.width;
            childT.height = ut.height;

            const sprite       = child.addComponent(Sprite);
            sprite.sizeMode    = Sprite.SizeMode.CUSTOM;
            sprite.spriteFrame = frame;

            if (layer.opacity !== undefined && layer.opacity < 1) {
                const op = child.addComponent(UIOpacity);
                op.opacity = Math.round(layer.opacity * 255);
            }
            if (layer.tint) {
                sprite.color = this.skinResolver.resolveColor(layer.tint);
            }
        }
    }

    /**
     * UCUF skinLayers：在任意節點上疊加額外圖層（texture / pattern / overlay）。
     * 各層依 zOrder 排序後建立為子 Sprite 節點。
     * Unity 對照：CanvasRenderer 的 additionalMaterial stack。
     */
    private async _applySkinLayers(node: Node, skinLayers: SkinLayerDef[]): Promise<void> {
        if (skinLayers.length > 12) {
            UCUFLogger.warn(LogCategory.UI, `[UIPreviewBuilder] skinLayers count (${skinLayers.length}) exceeds recommended max 12`);
        }

        const sorted = [...skinLayers].sort((a, b) => this._resolveSkinLayerZOrder(a) - this._resolveSkinLayerZOrder(b));
        const ut = node.getComponent(UITransform);
        const parentWidth = ut ? ut.width : 0;
        const parentHeight = ut ? ut.height : 0;

        for (const layer of sorted) {
            const child = new Node(`skinLayer_${layer.layerId}`);
            child.layer = node.layer;  // UI camera only renders UI_2D
            node.addChild(child);

            const childT = child.addComponent(UITransform);
            const hasExplicitGeometry = layer.width !== undefined || layer.height !== undefined;
            if (hasExplicitGeometry) {
                childT.width = layer.width ?? parentWidth;
                childT.height = layer.height ?? parentHeight;
            } else if (layer.expand !== false && ut) {
                childT.width = ut.width;
                childT.height = ut.height;
            } else {
                const frame = await this.skinResolver.getSpriteFrame(layer.slotId);
                childT.width = frame ? frame.width : parentWidth;
                childT.height = frame ? frame.height : parentHeight;
            }

            if (layer.widget) {
                this.layoutBuilder.applyWidget(child, layer.widget, parentWidth, parentHeight);
            } else if (layer.expand !== false || coversParentOnOneAxis(layer.width, layer.height, parentWidth, parentHeight)) {
                // Full-cover layers must follow the parent, or wide screens show the clear color at the sides
                this.layoutBuilder.applyWidget(child, { top: 0, left: 0, right: 0, bottom: 0 }, parentWidth, parentHeight);
            }

            const applied = await this.styleBuilder.applyBackgroundSkin(child, layer.slotId);
            if (!applied) {
                child.destroy();
                continue;
            }

            if (layer.opacity !== undefined && layer.opacity < 1) {
                const op = child.addComponent(UIOpacity);
                op.opacity = Math.round(layer.opacity * 255);
            }
        }
    }

    private _resolveSkinLayerZOrder(layer: SkinLayerDef): number {
        const legacyOrder = (layer as SkinLayerDef & { order?: number }).order;
        if (typeof layer.zOrder === 'number' && !Number.isNaN(layer.zOrder)) return layer.zOrder;
        if (typeof legacyOrder === 'number' && !Number.isNaN(legacyOrder)) return legacyOrder;
        return 0;
    }

    /**
     * Post-build 收斂階段（M8 效能優化）。
     * 整棵樹建完後依序執行：
     *   1. realign → layout（初步穩定 Widget + LayoutGroup）
     *   2. realign（以穩定後父尺寸再對齊）
     *   3. enforceContainerBounds（溢出保護）
     *   4. layout → realign（bounds 修正後再收斂）
     *
     * 統一以 perfBegin/perfEnd 包裹供 UCUFLogger 監控。
     * Unity 對照：Canvas.ForceUpdateCanvases() + LayoutRebuilder 組合
     */
    /**
     * Table-driven full-screen backdrop (data/ui-screen-backdrops.json). A cover-fit
     * sprite goes beneath the screen; opaque fills of containers covering at least
     * replaceFillCoverRatio of the screen are disabled so the picture shows through.
     * Overlay layers (__bgLayer_*, pseudo elements) stay on top as decoration.
     */
    private async _applyScreenBackdrop(screenId: string | undefined, host: Node, root: Node,
                                       width: number, height: number): Promise<void> {
        const old = host.getChildByName('__screenBackdrop');
        if (old) { old.removeFromParent(); old.destroy(); }
        const table = await services().resource.loadJson<ScreenBackdropTable>(SCREEN_BACKDROP_TABLE_PATH).catch(() => null);
        const backdrop = resolveScreenBackdrop(table, screenId);
        const stale = this._pendingBackdrops.get(host);
        if (stale) { host.off?.(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, stale); this._pendingBackdrops.delete(host); }
        if (!backdrop) return;
        const load = async (): Promise<void> => this._loadScreenBackdrop(backdrop, host, root, width, height);
        // 沒顯示先不載 (lazy backdrop: load on first show)
        if (host.activeInHierarchy === false) {
            const onShown = (): void => {
                if (!host.activeInHierarchy) return;
                host.off(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, onShown);
                this._pendingBackdrops.delete(host);
                if (root.isValid !== false) void load();
            };
            this._pendingBackdrops.set(host, onShown);
            host.on(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, onShown);
            return;
        }
        // 全螢幕背景圖的畫面啟用時，底下的畫面不必再渲染（PROG-2-9802）
        if (backdrop.occludeUnderlay) enableUnderlayOcclusion(host);
        await load();
    }

    private _artHost: Node | null = null;
    private _deferredArt: Array<() => void> = [];
    private _artShownListener: (() => void) | null = null;

    /** 顯示時才套圖 (queue sprite apply until host is shown) */
    private _deferArtUntilShown(node: Node, apply: () => Promise<unknown>): boolean {
        const host = this._artHost;
        if (!host || host.activeInHierarchy !== false) return false;
        this._deferredArt.push(() => { if (node.isValid !== false) void apply(); });
        if (!this._artShownListener) {
            const onShown = (): void => {
                if (!host.activeInHierarchy) return;
                host.off(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, onShown);
                this._artShownListener = null;
                this._deferredArt.splice(0).forEach((run) => run());
            };
            this._artShownListener = onShown;
            host.on(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, onShown);
        }
        return true;
    }

    private readonly _pendingBackdrops = new Map<Node, () => void>();

    private async _loadScreenBackdrop(backdrop: NonNullable<ReturnType<typeof resolveScreenBackdrop>>, host: Node,
                                      root: Node, width: number, height: number): Promise<void> {
        const frame = await services().resource.loadSpriteFrame(backdrop.sprite, { preferTextureFallback: true }).catch(() => null);
        if (!frame) {
            UCUFLogger.warn(LogCategory.UI, `[UIPreviewBuilder] backdrop sprite missing: ${backdrop.sprite}`);
            return;
        }
        // lazy load: occlude underlay only after the image arrives, avoids a black flash
        if (backdrop.occludeUnderlay) enableUnderlayOcclusion(host);
        const node = new Node('__screenBackdrop');
        node.layer = host.layer;
        const t = node.addComponent(UITransform);
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = frame;
        // Cover the actual host size (Widget-stretched on wide windows), not only the design size
        const hostSize = host.getComponent(UITransform);
        // Host may be widened after build on wide screens: also use the visible size, refit on resize
        const refit = (): void => {
            const visible = view.getVisibleSize?.();
            const coverWidth = Math.max(width, hostSize?.width ?? 0, visible?.width ?? 0);
            const coverHeight = Math.max(height, hostSize?.height ?? 0, visible?.height ?? 0);
            const fit = coverSize(frame.originalSize.width, frame.originalSize.height, coverWidth, coverHeight);
            t.width = fit.width;
            t.height = fit.height;
        };
        refit();
        view.on?.('canvas-resize', refit);
        node.once(Node.EventType.NODE_DESTROYED, () => view.off?.('canvas-resize', refit));
        host.addChild(node);
        // Keep centered on host; cover size is never smaller than host, so no edge is exposed
        const centering = node.addComponent(Widget);
        centering.isAlignHorizontalCenter = true;
        centering.isAlignVerticalCenter = true;
        centering.horizontalCenter = 0;
        centering.verticalCenter = 0;
        node.setSiblingIndex(0);
        const minArea = width * height * backdrop.replaceFillCoverRatio;
        const strip = (n: Node) => {
            const ut = n.getComponent(UITransform);
            if (!ut || ut.width * ut.height < minArea) return;
            let filled = false;
            for (const C of [SolidBackground, GradientBackground, RoundedRectBackground]) {
                const c = n.getComponent(C as any) as Component | null;
                if (c) { c.enabled = false; filled = true; }
            }
            // Fill components render through the node's Sprite.
            const fillSprite = filled ? n.getComponent(Sprite) : null;
            if (fillSprite) fillSprite.enabled = false;
            for (const c of n.children) {
                if (!c.name.startsWith('__bgLayer_') && !c.name.endsWith('_PseudoAfter')
                    && !c.name.endsWith('_PseudoBefore')) strip(c);
            }
        };
        strip(root);
    }

    private _watchedHost: Node | null = null;
    private _alignedHostW = -1;
    private _alignedHostH = -1;

    /**
     * Wide/narrow screens: the host is resized after build (activation or window resize), but children
     * with ON_WINDOW_RESIZE widgets (incl. skin background layers) do not follow, exposing the clear color.
     * Remember the build-time host size; lateUpdate re-aligns widgets top-down once when it changes.
     */
    private _watchHostResize(host: Node): void {
        this._watchedHost = host;
        const t = host.getComponent(UITransform);
        this._alignedHostW = t?.width ?? -1;
        this._alignedHostH = t?.height ?? -1;
    }

    private _realignIfHostResized(): void {
        const host = this._watchedHost;
        if (!host || !isBuildHostAlive(host)) return;
        const t = host.getComponent(UITransform);
        if (!t || (t.width === this._alignedHostW && t.height === this._alignedHostH)) return;
        this._alignedHostW = t.width;
        this._alignedHostH = t.height;
        this._realignAllWidgets(host);
    }

    protected _postBuildPass(root: Node): void {
        const t = UCUFLogger.perfBegin('UIPreviewBuilder._postBuildPass');
        this._realignAllWidgets(root);
        this._updateAllLayouts(root);
        this._realignAllWidgets(root);
        this._enforceContainerBounds(root);
        this.layoutBuilder.applyPostLayoutAlignment(root);
        this._realignAllWidgets(root);
        UCUFLogger.perfEnd('UIPreviewBuilder._postBuildPass', t);
    }

    /**
     * Post-build Widget realignment pass：遞迴遍歷整棵節點樹，
     * 對每個掛有 Widget 元件的節點呼叫 updateAlignment()。
     *
     * 必須在 _buildNode 完成（整棵樹建立後）才呼叫，確保：
     *   1. 所有父節點的 UITransform 已設定正確尺寸
     *   2. Layout 分組（VerticalLayout 等）已有完整子節點可計算
     *   3. Widget 的 top/bottom/left/right/hCenter/vCenter 計算以正確尺寸為基準
     *
     * Unity 對照：Canvas.ForceUpdateCanvases()
     */
    private _realignAllWidgets(node: Node): void {
        const widget = node.getComponent(Widget);
        if (widget) {
            widget.updateAlignment();
        }
        for (const child of node.children) {
            this._realignAllWidgets(child);
        }
    }

    /**
     * Post-build Layout pass：子節點全數建立完成後，補跑 LayoutGroup 重新排版。
     * Unity 對照：Instantiate 完整個 hierarchy 後，呼叫 LayoutRebuilder.ForceRebuildLayoutImmediate。
     */
    private _updateAllLayouts(node: Node): void {
        for (const child of node.children) {
            this._updateAllLayouts(child);
        }

        const layout = node.getComponent(Layout);
        if (layout) {
            relayoutIgnoringPlates(layout, true);
        }
    }

    /**
     * 預載 skin 裡所有 label-style slot 使用的字型到 _fontCache。
     * Unity 對照：Resources.Load<Font>() 預載字型
     */
    private async _preloadFonts(skin: UISkinManifest): Promise<void> {
        const paths = new Set<string>();
        for (const slot of Object.values(skin.slots)) {
            if (slot.kind === 'label-style' && (slot as any).font) {
                paths.add((slot as any).font as string);
                const bold = (slot as any).isBold ? this.skinResolver.resolveBoldFontPath((slot as any).font) : undefined;
                if (bold) paths.add(bold);
            }
        }
        await Promise.all(Array.from(paths).map(async (path) => {
            if (this._fontCache.has(path)) return;
            try {
                const font = await services().resource.loadFont(path);
                this._fontCache.set(path, font);
            } catch {
                UIPreviewDiagnostics.fontLoadWarning(path);
                this._fontCache.set(path, null);
            }
        }));
    }

    // ─── 容器溢出自動修正 ─────────────────────────────────────────────────────

    /**
     * Post-build 容器溢出保護 pass（bottom-up 遞迴）。
     *
     * 對每個使用 vertical / horizontal Layout 的容器：
     *   1. 計算可用空間 = 容器尺寸 − padding
     *   2. 計算子節點總需求 = Σ childSize + (n−1) × spacing
     *   3. 若需求 > 可用空間 → 按比例縮減子節點尺寸使其剛好填滿
     *   4. 同時確保被縮減的 label 子節點保持 overflow ≥ SHRINK
     *
     * 只縮不擴，不影響原本不溢出的容器。
     *
     * Unity 對照：ContentSizeFitter 配合 LayoutGroup.childForceExpand 的邊界保護邏輯
     */
    private _enforceContainerBounds(node: Node): void {
        // bottom-up：先處理子節點，再處理本節點
        for (const child of node.children) {
            this._enforceContainerBounds(child);
        }

        const layout = node.getComponent(Layout);
        if (!layout || layout.type === Layout.Type.NONE || layout.type === Layout.Type.GRID) return;

        const layoutDef = (node as any).__ucufLayoutDef as UILayoutNodeSpec['layout'] | undefined;
        if (layoutDef?.enforceBounds !== true) return;

        const containerT = node.getComponent(UITransform);
        if (!containerT) return;

        const isVertical = layout.type === Layout.Type.VERTICAL;
        const containerSize = isVertical ? containerT.height : containerT.width;
        const padStart = isVertical ? layout.paddingTop : layout.paddingLeft;
        const padEnd   = isVertical ? layout.paddingBottom : layout.paddingRight;
        const spacing  = isVertical ? layout.spacingY : layout.spacingX;

        // skinLayer_ 前置詞的子節點是 decorative overlay（expand:true），不參與 Layout 計算
        const activeChildren = node.children.filter(c =>
            c.active &&
            c.getComponent(UITransform) &&
            !c.name.startsWith('skinLayer_')
        );
        if (activeChildren.length === 0) return;

        const totalSpacing = Math.max(0, activeChildren.length - 1) * spacing;
        const available = containerSize - padStart - padEnd - totalSpacing;

        let totalChildSize = 0;
        for (const child of activeChildren) {
            const ct = child.getComponent(UITransform)!;
            totalChildSize += isVertical ? ct.height : ct.width;
        }

        if (totalChildSize <= available || totalChildSize <= 0) return;

        // 溢出偵測 → 按比例縮減
        const scale = available / totalChildSize;
        UCUFLogger.warn(LogCategory.UI, 
            `[UIPreviewBuilder] 容器 "${node.name}" 子節點溢出` +
            `（需 ${Math.round(totalChildSize)}px，可用 ${Math.round(available)}px）→ 自動縮減 ×${scale.toFixed(3)}`
        );

        for (const child of activeChildren) {
            const ct = child.getComponent(UITransform)!;
            if (isVertical) {
                ct.setContentSize(ct.width, Math.floor(ct.height * scale));
            } else {
                ct.setContentSize(Math.floor(ct.width * scale), ct.height);
            }
            // 確保被縮減的 label 保持 SHRINK overflow
            const lbl = child.getComponent(Label);
            if (lbl && lbl.overflow === Label.Overflow.NONE) {
                lbl.overflow = Label.Overflow.SHRINK;
            }
        }
    }
}
