// @spec-source → 見 docs/cross-reference-index.md
import { _decorator, Node, UIOpacity, UITransform } from 'cc';
import { EDITOR, PREVIEW } from 'cc/env';
import { UIPreviewBuilder } from '../core/UIPreviewBuilder';
import type { ICompositeRenderer } from '../core/interfaces/ICompositeRenderer';
import { CocosCompositeRenderer } from '../platform/cocos/CocosCompositeRenderer';
import { services } from '../../core/managers/ServiceLoader';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { applyUIScreenRuntimeState } from '../core/UIScreenRuntimeStateRegistry';
import type { SkinSlot, UILayoutNodeSpec, UILayoutSpec, UIScreenSpec, TabRoute } from '../core/UISpecTypes';
import { UCUFLogger, LogCategory } from '../core/UCUFLogger';
import { hostRebuildsInPlace, orientationReloadHandlesCurrentScene } from '../core/OrientationSceneReload';
import { ensureTopmostPopupGuard } from './TopmostPopupGuard';
import { LazySlotSerialQueue } from '../core/LazySlotSerialQueue';
import { dressPorcelainReskin } from '../core/LobbyMaterialSkin';
import { reskinTickStep } from '../core/MaterialPlateLogic';
import { peekOrientation, peekOrientationManager } from '../core/OrientationManager';
import { applyNodeOverrides, needsOrientationRebuild, remountIfOrientationMoved, pickNodeOverrides, type Orientation } from '../core/OrientationRegions';

const { ccclass, property } = _decorator;

interface PreviewLazySlotEntry {
    spec: UILayoutNodeSpec;
    node: Node;
    parentW: number;
    parentH: number;
    currentFragmentId?: string;
}

interface PreviewInteractionAction {
    id?: string;
    trigger?: string;
    event?: string;
    type?: string;
    target?: string;
    smoke?: { expectActiveTab?: string };
}

interface PreviewInteractionSidecar {
    screenId?: string;
    actions?: PreviewInteractionAction[];
}

interface PreviewTabRoutingSidecar {
    tabs?: Array<{
        id?: string;
        key?: string;
        mount?: string;
        slotId?: string;
        buttonNode?: string;
        fragment?: string;
        regions?: Array<{ mount: string; fragment: string }>;
        hides?: string[];
    }>;
}

interface PreviewInteractionSmokeResult {
    actionId: string;
    trigger: string;
    target: string;
    status: 'bound' | 'missing-trigger' | 'missing-route' | 'unsupported';
    slotId?: string;
    fragment?: string;
}

/** 編輯器／預覽才在每次掛載重讀 spec（方便改 JSON 即時看）；正式版沿用快取（#2115）。 */
export function shouldReloadScreenSpecOnMount(editor: boolean, preview: boolean): boolean {
    return editor || preview;
}

/**
 * UIScreenPreviewHost — 供 Editor / QA 使用的 screen-driven 預覽掛載點。
 *
 * Unity 對照：相當於一個專門 Instantiate UI Prefab Variant 的 PreviewBootstrap，
 * 讓 QA 驗的是 JSON 契約建出的最終畫面，而不是 legacy 手刻版本。
 */
/** restyleWithSlots 用的變體鍵；它的換色記錄與「各池整頁配色」分開，兩邊互不還原 */
const RESTYLE_SLOTS_KEY = 'restyle-slots';

@ccclass('UIScreenPreviewHost')
export class UIScreenPreviewHost extends UIPreviewBuilder {
    /** Emitted on the host node with the step (-1 / +1) when a pool.prev / pool.next action fires. */
    public static readonly EVENT_POOL_CYCLE = 'ucuf-pool-cycle';

    @property({ tooltip: '預覽時使用的語系檔；留空則跟隨目前遊戲語系（services().i18n）。' })
    public locale = '';

    private get _specLoader() { return services().specLoader; }
    private _currentScreenId = '';
    /** 目前掛載所用的方向；有直屏變體（layoutPortrait）的畫面才會在方向改變時重建 */
    private _mountedOrientation: Orientation = 'landscape';
    private _unsubOrientation: (() => void) | null = null;
    /** 因方向改變而重建完成後呼叫（呼叫端需要重新綁事件／刷新資料時用） */
    public onOrientationRebuilt: ((screenId: string, orientation: Orientation) => void) | null = null;
    private _isLoading = false;
    private _binder: UITemplateBinder | null = null;
    private readonly _lazySlots = new Map<string, PreviewLazySlotEntry>();
    private readonly _sidecarInteractionHooks: Array<{ node: Node; callback: () => void }> = [];
    private _interactionSmokeResults: PreviewInteractionSmokeResult[] = [];
    private _interactionActionsBound = 0;
    private _tabRouteMap: Map<string, TabRoute> | null = null;
    private _layoutRoot: UILayoutNodeSpec | null = null;
    /** 同一插槽的切換一次只跑一個，避免新舊片段同時掛在插槽內（PROG-2-9037） */
    private readonly _slotSwitchQueue = new LazySlotSerialQueue<PreviewLazySlotEntry>();

    public get binder(): UITemplateBinder | null {
        return this._binder;
    }

    public get interactionRuntimeReport(): { status: 'pass' | 'not-run' | 'blocker'; actionsBound: number; smokeResults: PreviewInteractionSmokeResult[] } {
        const blockerCount = this._interactionSmokeResults.filter(result => result.status !== 'bound').length;
        return {
            status: this._interactionSmokeResults.length === 0 ? 'not-run' : blockerCount === 0 ? 'pass' : 'blocker',
            actionsBound: this._interactionActionsBound,
            smokeResults: this._interactionSmokeResults.slice(),
        };
    }

    /**
     * 供 Preview route 動態切換 lazySlot 內容。
     * Unity 對照：Editor preview 下手動切換同一個 ContentHost 的 SubView prefab。
     */
    public async switchLazySlot(slotId: string, fragmentId: string): Promise<boolean> {
        const entry = this._lazySlots.get(slotId);
        if (!entry) {
            console.warn(`[UIScreenPreviewHost] switchLazySlot: 找不到 slotId=${slotId}`);
            console.warn(`[UIScreenPreviewHost] 已知 slotId 清單: ${JSON.stringify(Array.from(this._lazySlots.keys()))}`);
            return false;
        }

        await this._switchPreviewSlot(entry, fragmentId);
        return true;
    }

    /**
     * 在畫面上任一具名節點（anchor）底下掛一份獨立的版面片段，並登記到 binder 以便依名稱填資料。
     * 用於轉換產出之外、由程式附加的區塊（例如轉蛋某一池的附加展示），重轉原稿不會洗掉它。
     * 同一錨點已掛過同一片段時不重建；replaceContent 為 true 時先藏起錨點原有的子節點（例如佔位文字）。
     * Unity 對照：在指定 RectTransform 下 Instantiate 一個 SubView prefab。
     */
    private _isNodeUsable(node: Node | null | undefined): node is Node {
        return Boolean(node && node.isValid !== false && Array.isArray(node.children));
    }

    private _isHostUsable(): boolean {
        return this.isValid !== false && this._isNodeUsable(this.node);
    }

    public async mountSection(anchorName: string, fragmentId: string, replaceContent = false): Promise<Node | null> {
        const anchor = this._binder?.getNode(anchorName) ?? null;
        if (!this._isNodeUsable(anchor)) {
            console.warn(`[UIScreenPreviewHost] mountSection: 找不到錨點 ${anchorName}`);
            return null;
        }
        const fragmentLayout = await this._loadFragmentLayout(fragmentId);
        if (this.isValid === false || !this._isNodeUsable(anchor)) return null;
        const rootName = fragmentLayout.root?.name;
        const existing = rootName ? anchor.getChildByName(rootName) : null;
        if (existing && existing.isValid !== false) return existing;
        if (replaceContent) {
            for (const child of anchor.children) child.active = false;
        }
        const transform = anchor.getComponent(UITransform);
        await this._buildNode(fragmentLayout.root, anchor, transform?.width ?? 0, transform?.height ?? 0);
        if (this.isValid === false || !this._isNodeUsable(anchor)) return null;
        this._postBuildPass(anchor);
        const sectionRoot = anchor.children[anchor.children.length - 1] ?? null;
        if (this._binder && sectionRoot) {
            this._binder.bindLazyFragment(sectionRoot, fragmentLayout.root);
        }
        return sectionRoot;
    }

    /**
     * 診斷鉤子：強制在 host 層直接綁定 tab 點擊 → switchLazySlot，
     * 繞開 LobbyScene 的事件路徑，用於切開
     * 「事件沒進來」vs「事件進來但切換失敗」兩種情況。
     *
     * @param slotId           lazySlot 節點名（如 'CharacterDs3Main_div_6'）
     * @param buttonFragmentMap button 節點名 → fragment resource path 的對照表
     * @returns 成功綁定的按鈕數量
     */
    public installTabSwitchHook(slotId: string, buttonFragmentMap: Record<string, string>): number {
        const binder = this._binder;
        if (!binder) {
            console.error('[UIScreenPreviewHost-DIAG] installTabSwitchHook: binder 尚未就緒，請在 showScreen() 完成後呼叫');
            return 0;
        }

        const knownSlots = Array.from(this._lazySlots.keys());
        UCUFLogger.debug(LogCategory.UI, `[UIScreenPreviewHost-DIAG] slotId=${slotId}, 已知 lazySlots=${JSON.stringify(knownSlots)}`);

        let boundCount = 0;

        for (const [buttonName, fragmentId] of Object.entries(buttonFragmentMap)) {
            const button = binder.getButton(buttonName);
            if (!button) {
                console.warn(`[UIScreenPreviewHost-DIAG] 找不到 button: ${buttonName}（可能 binder 未包含此節點）`);
                continue;
            }

            // 診斷：確認 Button component 的 interactable 狀態
            UCUFLogger.debug(LogCategory.UI, `[UIScreenPreviewHost-DIAG] found button: ${buttonName}, interactable=${button.interactable}, node.active=${button.node.active}`);

            button.node.off('__diagHook__', undefined, this);
            button.node.on(Node.EventType.TOUCH_END, () => {
                UCUFLogger.debug(LogCategory.UI, `[UIScreenPreviewHost-DIAG] TOUCH_END → ${buttonName} → fragment=${fragmentId}`);
                void this.switchLazySlot(slotId, fragmentId).then((ok) => {
                    UCUFLogger.debug(LogCategory.UI, `[UIScreenPreviewHost-DIAG] switchLazySlot result=${ok}, slotId=${slotId}, fragment=${fragmentId}`);
                });
            }, this);

            boundCount += 1;
        }

        UCUFLogger.debug(LogCategory.UI, `[UIScreenPreviewHost-DIAG] installTabSwitchHook 完成：boundCount=${boundCount}/${Object.keys(buttonFragmentMap).length}`);
        return boundCount;
    }

    private _svgRenderer: ICompositeRenderer | undefined;

    protected override _getSvgCompositeRenderer(): ICompositeRenderer {
        return this._svgRenderer ??= new CocosCompositeRenderer();
    }

    public async showScreen(screenId: string): Promise<void> {
        ensureTopmostPopupGuard(this.node);
        if (!screenId) {
            console.warn('[UIScreenPreviewHost] screenId 為空，略過載入');
            return;
        }
        if (!this._isHostUsable()) {
            return;
        }

        if (this._isLoading) {
            console.warn(`[UIScreenPreviewHost] 正在載入中，略過重複請求: ${screenId}`);
            return;
        }

        if (this._currentScreenId === screenId && this.node.children.length > 0
            && !needsOrientationRebuild(this._mountedOrientation, peekOrientation(), this._hasPortraitVariant)) {
            UCUFLogger.info(LogCategory.UI, `[UIScreenPreviewHost] screen 已掛載，略過重建: ${screenId}`);
            await this._applyRuntimeState(screenId);
            return;
        }

        this._isLoading = true;
        try {
            this._destroyBuiltChildren();
            // 只在編輯器／預覽重讀最新 spec；正式版 spec 不會變，每次掛載都強制釋放會讓回大廳時重抓約 200 個 JSON（#2115）
            if (shouldReloadScreenSpecOnMount(EDITOR, PREVIEW)) this._specLoader.invalidateScreen(screenId);

            const orientation = this.landscapeOnly ? 'landscape' : peekOrientation();
            const { screen, layout, skin } = await this._specLoader.loadFullScreen(screenId, orientation);
            if (!this._isHostUsable()) return;
            this._layoutRoot = layout.root;
            this._nodeOverrides = pickNodeOverrides(screen, orientation);
            const effectiveLocale = (this.locale ?? '').trim() || services().i18n?.currentLocale?.trim() || 'zh-TW';
            const i18n = await this._specLoader.loadI18n(effectiveLocale).catch(() => ({} as Record<string, string>));
            if (!this._isHostUsable()) return;
            const tokens = await this._specLoader.loadDesignTokensForScreen(screenId);
            if (!this._isHostUsable()) return;

            await this.buildScreen(layout, skin, i18n, tokens);
            if (!this._isHostUsable()) return;
            await this._loadDefaultFragments(screen);
            if (!this._isHostUsable()) return;
            // 深色 skin 頁（白名單 screenId）在節點建好後換白瓷皮；之後列表重繪、翻頁也由 LobbyMaterialSkin 監聽補掛
            void dressPorcelainReskin(screenId, this.node);
            await this._installSyncedInteractionSidecars(screenId, screen);
            if (!this._isHostUsable()) return;
            this._currentScreenId = screenId;
            this._mountedOrientation = orientation;
            this._hasPortraitVariant = !this.landscapeOnly && !!(screen.layoutPortrait || screen.portraitOverrides);
            this._watchOrientation(screenId);
            await this._applyRuntimeState(screenId);

            UCUFLogger.info(LogCategory.UI, `[UIScreenPreviewHost] mounted ${screenId} -> ${screen.uiId}`);
        } catch (error) {
            if (!this._isHostUsable()) {
                return;
            }
            console.error(`[UIScreenPreviewHost] 載入 screen 失敗: ${screenId}`, error);
            throw error;
        } finally {
            this._isLoading = false;
        }
        if (!this._isHostUsable()) return;
        await remountIfOrientationMoved(this._mountedOrientation, this._hasPortraitVariant, peekOrientation, () => this.showScreen(screenId));
    }

    private _hasPortraitVariant = false;
    /** 大廳彈窗開著時換場景重載會延後：回 true 的宿主改就地重建，版面才跟得上方向 */
    public rebuildWhileReloadDeferred: (() => boolean) | null = null;
    /** 開著時轉向要就地重建（大廳的場景重載在子畫面開著時會延後，舊方向版面會被切掉、按鈕按不到） */
    public rebuildWhileVisible = false;
    /** With rebuildWhileVisible: rebuild even while hidden (pages mounted up front and shown later) */
    public rebuildWhileHidden = false;
    /** 只用橫屏版面（不套直屏變體）；學府打斷宿主在 ACADEMY_MOBILE_UI_ON 關閉時設為 true，掛載前設定 */
    public landscapeOnly = false;
    /** 目前畫面的直屏節點改版表；插槽片段是切換時才載入，載入後也要套同一份 */
    private _nodeOverrides: NonNullable<UIScreenSpec['portraitOverrides']> | null = null;

    private async _loadFragmentLayout(fragmentId: string): Promise<UILayoutSpec> {
        const layout = await this._specLoader.loadLayout(fragmentId);
        return this._nodeOverrides ? { ...layout, root: applyNodeOverrides(layout.root, this._nodeOverrides) } : layout;
    }

    /** 掛上的畫面是否有直屏版面（沒有的由呼叫端整頁縮放） */
    public get hasPortraitVariant(): boolean { return this._hasPortraitVariant; }

    /** 有直屏變體的畫面才訂閱方向改變（管理器沒啟用就什麼都不做）；方向變了就以新變體重建 */
    private _watchOrientation(screenId: string): void {
        this._unsubOrientation?.();
        this._unsubOrientation = null;
        if (!this._hasPortraitVariant) return;
        const mgr = peekOrientationManager();
        if (!mgr) return;
        this._unsubOrientation = mgr.on('changed', (info) => {
            if (!this._isHostUsable()) return;
            // 大廳由換場景重載處理方向改變（做法 C）；例外：開著且要求就地重建的畫面（隱藏中也要重建的宿主），或大廳彈窗開著使重載延後的宿主
            if (!hostRebuildsInPlace(orientationReloadHandlesCurrentScene(), this.rebuildWhileVisible, this.rebuildWhileHidden || this.node.activeInHierarchy) && !this.rebuildWhileReloadDeferred?.()) return;
            if (!needsOrientationRebuild(this._mountedOrientation, info.orientation, this._hasPortraitVariant)) return;
            // 重建會回到 JSON 預設狀態：先記下執行期設過的 active（例如 show() 關掉的節點），重建後補回
            const activeSnapshot = this._binder?.snapshotActives() ?? {};
            this._currentScreenId = '';
            void this.showScreen(screenId).then(() => {
                this._binder?.setActives(activeSnapshot);
                this.onOrientationRebuilt?.(screenId, info.orientation);
            });
        });
    }

    private _reskinTick = { clock: 0 };
    /** 列表重繪會把黃字寫回節點（節點重用、不觸發加子節點）：白名單頁每 0.5 秒重掛一次換皮；非白名單、頁關閉、節點停用或銷毀即停且不累計 */
    protected update(dt: number): void {
        const alive = this.isValid && this.node.isValid && this.node.activeInHierarchy;
        if (reskinTickStep(this._reskinTick, dt, this._currentScreenId, alive)) void dressPorcelainReskin(this._currentScreenId, this.node);
    }

    onDestroy(): void {
        this._unsubOrientation?.();
        this._unsubOrientation = null;
    }

    private _destroyBuiltChildren(): void {
        this._clearInteractionSidecarHooks();
        this._interactionSmokeResults = [];
        this._interactionActionsBound = 0;
        this._binder = null;
        this._lazySlots.clear();
        if (!this._isNodeUsable(this.node)) return;
        const children = [...this.node.children];
        for (const child of children) {
            child.destroy();
        }
    }

    protected onReady(binder: UITemplateBinder): void {
        this._binder = binder;
    }

    protected override _onLazySlotCreated(spec: UILayoutNodeSpec, node: Node, w: number, h: number): void {
        if (!spec.name) {
            throw new Error('[UIScreenPreviewHost] lazySlot 缺少 spec.name，無法載入 defaultFragment');
        }
        const entry = { spec, node, parentW: w, parentH: h };
        this._lazySlots.set(spec.name, entry);
        // 互動路由以語意 id（如 right-content）指定插槽，節點名是轉換器產生的流水號，兩者都要查得到
        if (spec.id && spec.id !== spec.name) this._lazySlots.set(spec.id, entry);
    }

    private async _installSyncedInteractionSidecars(screenId: string, screen: UIScreenSpec): Promise<void> {
        this._clearInteractionSidecarHooks();
        this._interactionSmokeResults = [];
        this._interactionActionsBound = 0;

        const interaction = await this._specLoader.loadScreenSidecar<PreviewInteractionSidecar>(screenId, 'interaction');
        if (!interaction || !Array.isArray(interaction.actions) || interaction.actions.length === 0) {
            return;
        }

        const tabSidecar = await this._specLoader.loadScreenSidecar<PreviewTabRoutingSidecar>(screenId, 'tab-routing');
        const routeMap = this._buildTabRouteMap(screen, tabSidecar);
        this._tabRouteMap = routeMap;
        for (const action of interaction.actions) {
            this._bindSidecarInteractionAction(action, routeMap);
        }
        this._bindTabActiveStyles(interaction.actions, routeMap);

        UCUFLogger.info(LogCategory.UI, `[UIScreenPreviewHost] interaction sidecar bound ${this._interactionActionsBound}/${interaction.actions.length}`);
    }

    /**
     * 分頁鈕的啟用外觀：轉換器只看得到開場狀態（一顆啟用、其餘未啟用）。
     * 同一插槽的分頁鈕成一組，點擊時把開場啟用鈕的樣式套到被點的鈕，其餘套未啟用鈕的樣式。
     * 只收語意直達的分頁（prev／next 這類相對切換不算分頁鈕）。
     */
    private _bindTabActiveStyles(actions: PreviewInteractionAction[], routeMap: Map<string, TabRoute>): void {
        const groups = new Map<string, Array<{ node: Node; spec: UILayoutNodeSpec; fragment: string }>>();
        for (const action of actions) {
            if (action.type !== 'tabSwitch') continue;
            const route = routeMap.get(this._normalizeRouteKey(action.target || action.smoke?.expectActiveTab || ''));
            const node = action.trigger ? this._binder?.getButton(action.trigger)?.node : null;
            const spec = action.trigger ? this.findLayoutSpec(action.trigger) : null;
            if (!route || !node || !spec) continue;
            const group = groups.get(route.slotId) ?? [];
            group.push({ node, spec, fragment: route.fragment });
            groups.set(route.slotId, group);
        }

        for (const [slotId, group] of groups) {
            const current = this._lazySlots.get(slotId)?.currentFragmentId;
            const activeTemplate = group.find(tab => tab.fragment === current);
            const inactiveTemplate = group.find(tab => tab !== activeTemplate);
            if (group.length < 2 || !activeTemplate || !inactiveTemplate) continue;
            for (const clicked of group) {
                const callback = () => {
                    for (const tab of group) {
                        const source = tab === clicked ? activeTemplate.spec : inactiveTemplate.spec;
                        void this._restyleFromSpec(tab.node, tab.spec, source);
                    }
                };
                clicked.node.on(Node.EventType.TOUCH_END, callback, this);
                this._sidecarInteractionHooks.push({ node: clicked.node, callback });
            }
        }
    }

    /**
     * 套用同一畫面的配色變體（例如轉蛋各池主題）：變體只換 slot 樣式，不重建節點。
     * slots 以原 slot id 為鍵；傳 null 代表回到原配色。
     * Unity 對照：切換 Theme 時對已存在的 Image／Text 重新套色。
     */
    public async applySkinVariant(variantKey: string | null, slots: Record<string, SkinSlot> | null): Promise<void> {
        if (!this._layoutRoot || !this._binder) return;
        const overrides = variantKey && slots ? slots : {};
        // 換過色的節點記在各自的變體底下：同一個 host 先後掛不同畫面（轉蛋池主題、十連結果）時，
        // 池主題重套不能把結果畫面剛換好的稀有度配色又還原成預設
        const touchedSet = this._touchedOf(variantKey === RESTYLE_SLOTS_KEY ? RESTYLE_SLOTS_KEY : 'skin-variant');
        const registered: Record<string, SkinSlot> = {};
        for (const [slotId, slot] of Object.entries(overrides)) registered[`${slotId}@${variantKey}`] = slot;
        this.skinResolver.registerSlots(registered);
        const pick = (slotId: string | undefined): string | undefined =>
            slotId && overrides[slotId] ? `${slotId}@${variantKey}` : slotId;
        const stack: UILayoutNodeSpec[] = [this._layoutRoot];
        while (stack.length > 0) {
            const spec = stack.pop()!;
            stack.push(...(spec.children ?? []));
            await this._restyleSkinLayers(spec, overrides, pick, touchedSet);
            if (!this.isValid) return;
            const touched = (spec.skinSlot && overrides[spec.skinSlot]) || (spec.styleSlot && overrides[spec.styleSlot]);
            // 換過色的節點即使這次沒有覆寫也要重套一次，才能回到原配色
            if (!spec.name || (!touched && !touchedSet.has(spec.name))) continue;
            const node = this._binder.getNode(spec.name);
            if (!node) continue;
            const source: UILayoutNodeSpec = { ...spec, children: [], skinSlot: pick(spec.skinSlot), styleSlot: pick(spec.styleSlot) };
            await this._restyleFromSpec(node, { ...spec, children: [] }, source);
            if (!this.isValid) return;
            if (touched) touchedSet.add(spec.name);
            else touchedSet.delete(spec.name);
        }
    }

    /**
     * 照對應表換樣式：aliases 的鍵是畫面上節點的 slot id、值是要改用的 slot id（例如結果卡依實際稀有度，
     * 把 card_3 的框線 slot 指到 `gacha.card.SR.frame`）。沒有對應 slot 的項目略過；傳空物件即回到原配色。
     * 與 applySkinVariant 共用同一套節點重繪，只是 slot 來源改成「資料驅動的對應表」而不是畫面內另一張示意卡。
     */
    public async restyleWithSlots(aliases: Readonly<Record<string, string>>): Promise<void> {
        const slots: Record<string, SkinSlot> = {};
        for (const [targetSlot, themeSlot] of Object.entries(aliases)) {
            const slot = this.skinResolver.getSlot(themeSlot);
            if (slot) slots[targetSlot] = slot;
        }
        await this.applySkinVariant(RESTYLE_SLOTS_KEY, slots);
    }

    private readonly _variantTouched = new Map<string, Set<string>>();

    private _touchedOf(variantKey: string): Set<string> {
        let set = this._variantTouched.get(variantKey);
        if (!set) { set = new Set<string>(); this._variantTouched.set(variantKey, set); }
        return set;
    }

    /** 最佳化併進 skinLayers 的整面背景（例如 body 底色）也要跟著換色；圖層節點名為 skinLayer_<layerId> */
    private async _restyleSkinLayers(spec: UILayoutNodeSpec, overrides: Record<string, SkinSlot>,
        pick: (slotId: string | undefined) => string | undefined, touchedSet: Set<string>): Promise<void> {
        if (!spec.name || !spec.skinLayers?.length) return;
        const host = this._binder!.getNode(spec.name);
        if (!host) return;
        for (const layer of spec.skinLayers) {
            const key = `${spec.name}/${layer.layerId}`;
            const touched = !!overrides[layer.slotId];
            if (!touched && !touchedSet.has(key)) continue;
            const child = host.getChildByName(`skinLayer_${layer.layerId}`);
            if (child) await this.styleBuilder.applyBackgroundSkin(child, pick(layer.slotId)!);
            if (touched) touchedSet.add(key);
            else touchedSet.delete(key);
        }
    }

    /** 依節點名找目前畫面的版面規格 */
    public findLayoutSpec(name: string): UILayoutNodeSpec | null {
        const stack = this._layoutRoot ? [this._layoutRoot] : [];
        while (stack.length > 0) {
            const spec = stack.pop()!;
            if (spec.name === name) return spec;
            stack.push(...(spec.children ?? []));
        }
        return null;
    }

    private _buildTabRouteMap(screen: UIScreenSpec, tabSidecar: PreviewTabRoutingSidecar | null): Map<string, TabRoute> {
        const routeMap = new Map<string, TabRoute>();
        const addRoute = (key: string | undefined, route: Partial<TabRoute> | null | undefined): void => {
            if (!key || !route || !route.slotId || !route.fragment) return;
            routeMap.set(this._normalizeRouteKey(key), {
                slotId: route.slotId,
                fragment: route.fragment,
                transition: route.transition,
                regions: route.regions,
                hides: route.hides,
            });
        };

        for (const [key, route] of Object.entries(screen.tabRouting ?? {})) {
            addRoute(key, route);
        }

        for (const tab of tabSidecar?.tabs ?? []) {
            const slotId = tab.slotId ?? tab.mount;
            addRoute(tab.id ?? tab.key, slotId && tab.fragment ? { slotId, fragment: tab.fragment, regions: tab.regions, hides: tab.hides } : null);
        }

        return routeMap;
    }

    private _bindSidecarInteractionAction(action: PreviewInteractionAction, routeMap: Map<string, TabRoute>): void {
        const actionId = action.id || `${action.trigger || 'unknown'}.${action.type || 'action'}`;
        const trigger = action.trigger || '';
        const target = action.target || action.smoke?.expectActiveTab || '';

        if (action.type !== 'tabSwitch' && action.type !== 'openPanel' && action.type !== 'closeModal') {
            this._interactionSmokeResults.push({ actionId, trigger, target, status: 'unsupported' });
            return;
        }

        const button = this._binder?.getButton(trigger);
        if (!button) {
            this._interactionSmokeResults.push({
                actionId,
                trigger,
                target,
                status: 'missing-trigger',
            });
            return;
        }

        if (action.type === 'openPanel' || action.type === 'closeModal') {
            const targetNode = target && target !== 'self' ? this._binder?.getNode(target) : button.node;
            if (!targetNode) {
                this._interactionSmokeResults.push({ actionId, trigger, target, status: 'missing-route' });
                return;
            }
            // Plan 4.1：簡單面板開關必須真的在 runtime 綁定，不能只靠 workflow 複製 sidecar 宣稱通過。
            const panelCallback = () => {
                targetNode.active = action.type === 'openPanel';
            };
            button.node.on(Node.EventType.TOUCH_END, panelCallback, this);
            this._sidecarInteractionHooks.push({ node: button.node, callback: panelCallback });
            this._interactionActionsBound += 1;
            this._interactionSmokeResults.push({ actionId, trigger, target, status: 'bound' });
            return;
        }

        // Relative targets (pool.prev / pool.next) step through the screen's data pool, e.g. the
        // previous/next general; they are not routes, so hand the step to whoever owns the pool.
        const cycleStep = poolCycleStep(target);
        if (cycleStep !== null) {
            const cycleCallback = () => this.node.emit(UIScreenPreviewHost.EVENT_POOL_CYCLE, cycleStep);
            button.node.on(Node.EventType.TOUCH_END, cycleCallback, this);
            this._sidecarInteractionHooks.push({ node: button.node, callback: cycleCallback });
            this._interactionActionsBound += 1;
            this._interactionSmokeResults.push({ actionId, trigger, target, status: 'bound' });
            return;
        }

        const route = this._resolveInteractionRoute(routeMap, target);
        if (!route) {
            this._interactionSmokeResults.push({ actionId, trigger, target, status: 'missing-route' });
            return;
        }

        // Plan 4：sidecar 綁定必須由 runtime 執行，不能只在 workflow 複製 JSON 後宣稱通過。
        const callback = () => {
            void this._applyTabRegions(route, routeMap);
            void this.switchLazySlot(route.slotId, route.fragment).then((ok) => {
                if (!ok) {
                    console.warn(`[UIScreenPreviewHost] sidecar tabSwitch failed: ${actionId}`);
                }
            });
        };
        button.node.on(Node.EventType.TOUCH_END, callback, this);
        this._sidecarInteractionHooks.push({ node: button.node, callback });
        this._interactionActionsBound += 1;
        this._interactionSmokeResults.push({
            actionId,
            trigger,
            target,
            status: 'bound',
            slotId: route.slotId,
            fragment: route.fragment,
        });
    }

    /**
     * Callers that switch tabs themselves (instead of through the sidecar buttons) use this to get
     * the same out-of-slot areas shown or hidden for the tab whose content fragment is `fragment`.
     */
    public async applyTabRegionsForFragment(fragment: string): Promise<void> {
        const routeMap = this._tabRouteMap;
        if (!routeMap) return;
        for (const route of routeMap.values()) {
            if (route.fragment === fragment) {
                await this._applyTabRegions(route, routeMap);
                return;
            }
        }
    }

    /**
     * Show the areas this tab owns outside its content slot (filling each from its fragment) and
     * hide the ones it covers; areas other tabs own go back to hidden, hidden ones come back.
     */
    private async _applyTabRegions(route: TabRoute, routeMap: Map<string, TabRoute>): Promise<void> {
        const shown = new Set((route.regions ?? []).map(region => region.mount));
        const hidden = new Set(route.hides ?? []);
        for (const other of new Set(routeMap.values())) {
            for (const region of other.regions ?? []) {
                if (!shown.has(region.mount)) this._setSourceAreaVisible(region.mount, false);
            }
            for (const id of other.hides ?? []) {
                if (!hidden.has(id)) this._setSourceAreaVisible(id, true);
            }
        }
        for (const id of hidden) this._setSourceAreaVisible(id, false);
        for (const region of route.regions ?? []) {
            this._setSourceAreaVisible(region.mount, true);
            await this.switchLazySlot(region.mount, region.fragment);
        }
    }

    private _setSourceAreaVisible(sourceId: string, visible: boolean): void {
        const spec = this._findLayoutSpecById(sourceId);
        const node = spec?.name ? this._binder?.getNode(spec.name) : null;
        if (!node) return;
        node.active = visible;
        const opacity = node.getComponent(UIOpacity);
        if (visible && opacity && opacity.opacity === 0) opacity.opacity = 255;
    }

    private _findLayoutSpecById(sourceId: string): UILayoutNodeSpec | null {
        const stack = this._layoutRoot ? [this._layoutRoot] : [];
        while (stack.length > 0) {
            const spec = stack.pop()!;
            if (spec.id === sourceId) return spec;
            stack.push(...(spec.children ?? []));
        }
        return null;
    }

    private _resolveInteractionRoute(routeMap: Map<string, TabRoute>, target: string): TabRoute | undefined {
        const key = this._normalizeRouteKey(target);
        const direct = routeMap.get(key);
        if (direct) {
            return direct;
        }
        const routes = Array.from(routeMap.values());
        if (/^(?:pool-)?prev(?:ious)?$/.test(key)) {
            return routes[routes.length - 1];
        }
        if (/^(?:pool-)?next$/.test(key)) {
            return routes[0];
        }
        return undefined;
    }

    private _clearInteractionSidecarHooks(): void {
        for (const hook of this._sidecarInteractionHooks) {
            hook.node.off(Node.EventType.TOUCH_END, hook.callback, this);
        }
        this._sidecarInteractionHooks.length = 0;
    }

    private _normalizeRouteKey(value: string | undefined): string {
        return String(value || '')
            .trim()
            .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
            .replace(/[^a-z0-9]+/gi, '-')
            .replace(/^-+|-+$/g, '')
            .toLowerCase();
    }

    private async _loadDefaultFragments(screen: UIScreenSpec): Promise<void> {
        const previewFragments = screen.preview?.lazySlotFragments ?? {};
        // 同一插槽可能以節點名與 id 各登記一次，去重後再載入
        for (const entry of new Set(this._lazySlots.values())) {
            const fragmentId = previewFragments[entry.spec.name] ?? entry.spec.defaultFragment;
            if (!fragmentId) {
                continue;
            }
            await this._switchPreviewSlot(entry, fragmentId);
        }
    }

    private _switchPreviewSlot(entry: PreviewLazySlotEntry, fragmentId: string): Promise<void> {
        return this._slotSwitchQueue.run(entry, () => this._applyPreviewSlot(entry, fragmentId));
    }

    private async _applyPreviewSlot(entry: PreviewLazySlotEntry, fragmentId: string): Promise<void> {
        if (this.isValid === false || !this._isNodeUsable(entry.node)) {
            return;
        }
        if (entry.currentFragmentId === fragmentId && entry.node.children.length > 0) {
            return;
        }

        // 先從父節點拿掉再銷毀：銷毀是幀末才真正生效，不拿掉的話舊片段這一幀仍會畫出來
        for (const child of [...entry.node.children]) {
            child.removeFromParent();
            child.destroy();
        }

        const fragmentLayout = await this._loadFragmentLayout(fragmentId);
        if (this.isValid === false || !this._isNodeUsable(entry.node)) return;
        await this._buildNode(fragmentLayout.root, entry.node, entry.parentW, entry.parentH);
        if (this.isValid === false || !this._isNodeUsable(entry.node)) return;
        this._postBuildPass(entry.node);

        const fragmentRootNode = entry.node.children[entry.node.children.length - 1] ?? null;
        if (this._binder && fragmentRootNode) {
            this._binder.bindLazyFragment(fragmentRootNode, fragmentLayout.root);
        }
        entry.currentFragmentId = fragmentId;
    }

    private async _applyRuntimeState(screenId: string): Promise<void> {
        if (!this._binder) {
            return;
        }

        await applyUIScreenRuntimeState(this._binder, screenId, {
            tags: ['UIScreenPreviewHost'],
        });
    }
}

/** Step for a relative pool target (pool.prev / pool-next / prev / next), or null for a route target. */
export function poolCycleStep(target: string): number | null {
    const match = /^(?:pool[-.])?(prev|next)$/.exec(String(target || '').trim());
    if (!match) return null;
    return match[1] === 'prev' ? -1 : 1;
}
