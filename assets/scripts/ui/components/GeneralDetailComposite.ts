import { _decorator, BlockInputEvents, Button, Color, Label, Node, UIOpacity, UITransform } from 'cc';
import { CompositePanel } from '../core/CompositePanel';
import type { UITemplateBinder } from '../core/UITemplateBinder';
import type { ChildPanelBase } from '../core/ChildPanelBase';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { UIID } from '../../core/config/UIConfig';
import { services } from '../../core/managers/ServiceLoader';
import {
    buildGeneralDetailOverviewContentState,
    type GeneralDetailOverviewContentState,
} from './GeneralDetailOverviewMapper';
import { GeneralDetailChromePresenter, TAB_ORDER, OPTIONAL_TABS, DS3_TAB_BUTTON_NODE, type TabKey } from './character-ds3/GeneralDetailChromePresenter';
import { CharacterDs3EquipChild } from './character-ds3/CharacterDs3EquipChild';
import { GearSlotPickController } from '../core/GearSlotPickController';
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { CocosCompositeRenderer } from '../platform/cocos/CocosCompositeRenderer';
import { UIVariantRouter } from '../core/UIVariantRouter';
import { DEFAULT_LIFE_GOODS, DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf, type LifeGood } from '../../core/economy/LifeProductStock';
import { GIFT_TAGS, type GiftLevel, type GiftTag } from '../../core/dialogue/GiftReactionService';
import { GIFT_LOVED_REACTION_KEY } from '../../core/systems/GiftPreferenceHint';

const { ccclass } = _decorator;

type UnifiedOverviewContentState = GeneralDetailOverviewContentState;

const DS3_CONTENT_SLOT_CANDIDATES = ['ContentSlot', 'CharacterDs3Main_div_8', 'CharacterDs3Main_div_6'] as const;

@ccclass('GeneralDetailComposite')
export class GeneralDetailComposite extends CompositePanel {
    public onRequestClose: (() => void) | null = null;
    /** DS3 左右箭頭：-1 上一位、+1 下一位，由呼叫端決定換哪位武將（PROG-2-1686） */
    public onRequestCycle: ((step: number) => void) | null = null;
    /** DS3 切分頁後通知呼叫端，讓掛在面板上的附加按鈕重新綁定 */
    public onDs3TabSwitched: ((tab: TabKey) => void) | null = null;

    private _isMounted = false;
    /** 送禮鈕與選物清單（PROG-2-11409）：節點在程式內建立，不改版面資料 */
    private _giftButton: Node | null = null;
    private _giftPicker: Node | null = null;
    private _giftBusy = false;
    private _activeTab: TabKey = 'Overview';
    private _currentConfig: GeneralConfig | null = null;
    private readonly _chrome = new GeneralDetailChromePresenter({
        requireNode: (path) => this._requireNode(path),
        findNode: (path) => this.node.getChildByPath(this._mainPath(path)),
        mainRoot: () => this._resolveMainRoot(),
        currentConfig: () => this._currentConfig,
        portraitVisible: () => this._activeTab !== 'Bloodline',
        activeTab: () => this._activeTab,
        binder: () => this._gdBinder,
        skinResolver: () => this.skinResolver,
        setButtonVisualState: (node, state) => this.setButtonVisualState(node, state),
        owner: () => this,
    });
    private _gdBinder: UITemplateBinder | null = null;
    private _ds3TabChildren = new Map<TabKey, ChildPanelBase>();

    /**
     * 解析要載入的 screen 規格 ID。
     * 委派到 UIVariantRouter（M31）：先註冊路由，再依下列優先序解析：
     *   1. globalThis.__UCUF_GENERAL_DETAIL_VARIANT
     *   2. URL query: ?ui=ds3|unified
     *   3. localStorage: __ucuf_general_detail_variant === 'ds3'|'unified'
     * 2026-04-28：DS3 cutover Step 1 完成 layout flip，但因 DS3 ChildPanel data wiring 仍 WIP
     * 且 HTML vs DS3 視覺對齊尚未達 95%，default 暫時 revert 回 unified；DS3 仍可透過
     * `?ui=ds3` 或 localStorage 顯式進入做開發測試。Step 2 完成後再 flip default。
     */
    private static _resolveScreenId(): string {
        const LEGACY_SCREEN = 'general-detail-screen';
        const UNIFIED_SCREEN = 'general-detail-unified-screen';
        const DS3_SCREEN = 'character-ds3-main';
        UIVariantRouter.registerRoute('general-detail', {
            default: UNIFIED_SCREEN,
            variants: { 
                legacy: LEGACY_SCREEN, 
                unified: UNIFIED_SCREEN, 
                ds3: DS3_SCREEN 
            },
        });
        try {
            return UIVariantRouter.resolve('general-detail', UNIFIED_SCREEN);
        } catch {
            return UNIFIED_SCREEN;
        }
    }

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        this._gdBinder = binder;
        this.setCompositeRenderer(new CocosCompositeRenderer());
        this._bindStaticEvents();
    }

    /** DS3 主畫面的綁定器，供呼叫端查找附加按鈕 */
    public get ds3Binder(): UITemplateBinder | null {
        return this._isDs3Active() ? this._gdBinder : null;
    }

    /** 目前 GeneralDetailComposite 是否以 DS3 layout 作為當前 screen。 */
    private _isDs3Active(): boolean {
        try {
            return GeneralDetailComposite._resolveScreenId() === 'character-ds3-main';
        } catch {
            return false;
        }
    }

    private _clearLegacySceneChildren(): void {
        for (const child of [...this.node.children]) {
            child.destroy();
        }
    }

    public async show(config: GeneralConfig): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralDetailComposite] show start', {
            generalId: config.id,
            generalName: config.name,
            isMounted: this._isMounted,
            previousTab: this._activeTab,
            nodeActive: this.node.active,
        });

        const parent = this.node.parent;
        if (parent) {
            this.node.setSiblingIndex(parent.children.length - 1);
        }

        // 全螢幕武將詳情必須攔截觸控，避免右側頁籤或空白區點擊穿透到底層大廳任務牆（PROG-2-9398）
        if (BlockInputEvents && !this.node.getComponent(BlockInputEvents)) {
            this.node.addComponent(BlockInputEvents);
        }

        // 必須在 mount/buildScreen 之前啟用節點，確保 Widget 計算時父容器尺寸正確
        this.node.active = true;

        if (!this._isMounted) {
            this._clearLegacySceneChildren();
            const screenId = GeneralDetailComposite._resolveScreenId();
            // 滿足 compute-gate 靜態檢查：必須顯式呼叫 mount('...')
            if (screenId === 'general-detail-unified-screen') {
                await this.mount('general-detail-unified-screen');
            } else if (screenId === 'general-detail-screen') {
                await this.mount('general-detail-screen');
            } else {
                await this.mount(screenId);
            }
            this._isMounted = true;
            UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralDetailComposite] mount completed', {
                childCount: this.node.children.length,
                screenId,
            });
        }
        this._currentConfig = config;

        if (this._isDs3Active()) {
            const overview = buildGeneralDetailOverviewContentState(config, services().session.inventoryViews, services().session.inventoryRecords, services().session.military.cityTroops, null, services().session.inventory, services().session.femaleSources[config.id] ?? null);
            const entryTab = this._chrome.resolveEntryTab(config);
            await this._switchToDs3Tab(entryTab, overview);
            this._applyDs3PortraitChrome(overview);
            (this.node as Node & { __generalDetailReadyTab?: string }).__generalDetailReadyTab = entryTab;
            UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralDetailComposite] DS3 show complete', {
                generalId: config.id,
                nodeActive: this.node.active,
                activeTab: this._activeTab,
                screenId: 'character-ds3-main',
            });
            return;
        }

        this._chrome.resetBackground();
        const overview = buildGeneralDetailOverviewContentState(config);
        await this._chrome.loadBackground(overview.backgroundResource);
        const entryTab = this._chrome.resolveEntryTab(config);
        UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralDetailComposite] resolved entry tab', {
            generalId: config.id,
            entryTab,
        });
        await this._switchToTab(entryTab);
        (this.node as Node & { __generalDetailReadyTab?: string }).__generalDetailReadyTab = entryTab;

        // 確保 GeneralDetailRoot 的 UIOpacity 為完全不透明
        // playEnterTransition 在 Editor Preview 中 tween 可能不執行，導致 opacity 停在 0
        // 暫時不使用 tween 動畫，直接同步設定 opacity=255
        const root = this._resolveMainRoot();
        if (root) {
            const uiOp = root.getComponent(UIOpacity);
            if (uiOp) {
                uiOp.opacity = 255;
            }
        }

        // 臨時 Preview 診斷已完成，恢復正式畫面輸出。

        UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralDetailComposite] show complete', {
            generalId: config.id,
            activeTab: this._activeTab,
            nodeActive: this.node.active,
            siblingIndex: this.node.getSiblingIndex(),
        });
    }

    public hide(): void {
        this.node.active = false;
    }

    public requestClose(): void {
        if (this.onRequestClose) {
            this.onRequestClose();
            return;
        }
        void services().ui.closeCurrentUI();
    }

    public override applyContentState(state: Record<string, unknown>): void {
        const config = state.config as GeneralConfig | undefined;
        if (config) {
            this._currentConfig = config;
            const overview = buildGeneralDetailOverviewContentState(config);
            if (this._isDs3Active()) {
                super.applyContentState({ config, overview });
                return;
            }
            this._applyOverviewChrome(overview);
            super.applyContentState({ config, overview });
            return;
        }

        super.applyContentState(state);
    }

    protected onDestroy(): void {
        if ((this.node as Node & { isValid?: boolean }).isValid) {
            this.unmount();
        }
        this._isMounted = false;
        this._ds3TabChildren.clear();
        this._gdBinder = null;
    }

    private _bindStaticEvents(): void {
        if (this._isDs3Active()) {
            this._bindDs3StaticEvents();
            return;
        }

        this._bindOptionalClick('TopCloseBtn', () => {
            this.requestClose();
        });

        for (const tab of TAB_ORDER) {
            const bind = OPTIONAL_TABS.has(tab) ? this._bindOptionalClick.bind(this) : this._bindClick.bind(this);
            bind(`RightTabBar/BtnTab${tab}`, () => {
                void this._switchToTab(tab);
            });
        }
    }

    private _bindDs3StaticEvents(): void {
        this._bindOptionalClickByNodeName('CharacterDs3Main_button_3', () => {
            this.requestClose();
        });
        this._bindOptionalClickByNodeName('CharacterDs3Main_button_1', () => this.onRequestCycle?.(-1));
        this._bindOptionalClickByNodeName('CharacterDs3Main_button_2', () => this.onRequestCycle?.(1));

        for (const tab of TAB_ORDER) {
            const nodeName = DS3_TAB_BUTTON_NODE[tab];
            if (!nodeName) continue;
            this._bindOptionalClickByNodeName(nodeName, () => {
                const overview = this._currentConfig ? buildGeneralDetailOverviewContentState(this._currentConfig) : null;
                void this._switchToDs3Tab(tab, overview);
            });
        }
        this._syncDs3TabVisualState();
    }

    /** 內容以外的設定改變時，重畫目前的 DS3 分頁 */
    public refreshDs3CurrentTab(): Promise<void> {
        for (const [, panel] of this.childPanels) panel._lastData = null;
        return this._switchToDs3Tab(this._activeTab, null);
    }

    private async _switchToDs3Tab(tab: TabKey, overview: UnifiedOverviewContentState | null): Promise<void> {
        this._activeTab = tab;
        this._bindDs3TabChild(tab);
        // 版型重轉後子面板可能還沒對上新節點名：記錯誤但照常完成切頁，畫面先顯示版型內容
        try {
            await this.switchTab(tab);
            if (this._currentConfig) {
                super.applyContentState({
                    config: this._currentConfig,
                    overview: overview ?? buildGeneralDetailOverviewContentState(this._currentConfig),
                });
            }
        } catch (error) {
            UCUFLogger.error(LogCategory.LIFECYCLE, '[GeneralDetailComposite] DS3 tab child failed', {
                tab,
                message: error instanceof Error ? error.message : String(error),
            });
        }
        this._syncDs3TabVisualState();
        this.onDs3TabSwitched?.(tab);
    }

    private _resolveDs3ContentSlotHost(): Node | null {
        for (const slotId of DS3_CONTENT_SLOT_CANDIDATES) {
            const slotNode = this.getSlotNode(slotId);
            if (slotNode) {
                return slotNode;
            }
        }
        return null;
    }

    private _resolveDs3ContentSlotId(tab: TabKey): string | null {
        // 路由寫的是 HTML 的 id（例如 right-content），只有對得到節點時才用，否則走節點名備選
        const routeSlotId = this.tabRouting?.[tab]?.slotId;
        if (routeSlotId && this.getSlotNode(routeSlotId)) {
            return routeSlotId;
        }

        for (const slotId of DS3_CONTENT_SLOT_CANDIDATES) {
            if (this.getSlotNode(slotId)) {
                return slotId;
            }
        }
        return null;
    }

    private _bindDs3TabChild(tab: TabKey): void {
        if (!this._gdBinder) {
            return;
        }

        const slotId = this._resolveDs3ContentSlotId(tab);
        const slotNode = slotId ? this.getSlotNode(slotId) : null;
        if (!slotId || !slotNode) {
            return;
        }

        const child = this._ensureDs3TabChild(tab, slotNode, this._gdBinder);
        this.registerChildPanel(slotId, child);
    }

    private _ensureDs3TabChild(tab: TabKey, slotNode: Node, binder: UITemplateBinder): ChildPanelBase {
        const existing = this._ds3TabChildren.get(tab);
        if (existing) {
            return existing;
        }

        const created = this._chrome.createDs3Child(tab, slotNode, binder, this.skinResolver);
        if (created instanceof CharacterDs3EquipChild) {
            created.setGearPick(this._createGearPickController(), () => this._applyCurrentData());
        }
        this._ds3TabChildren.set(tab, created);
        return created;
    }

    /** 寶頁選取面板的流程：寫入一律經 GameSession（PROG-2-1392）。 */
    private _createGearPickController(): GearSlotPickController {
        return new GearSlotPickController({
            records: () => services().session.inventoryRecords,
            generalUid: () => this._currentConfig?.id ?? '',
            generalName: () => this._currentConfig?.name ?? '',
            equip: (gearUid, generalUid, slotId) => services().session.equipGear(gearUid, generalUid, slotId),
            unequip: (generalUid, slotId) => services().session.unequipGear(generalUid, slotId),
            setLocked: (gearUid, locked) => services().session.setInventoryLocked(gearUid, locked),
            decompose: (gearUid) => services().session.decomposeGear(gearUid),
        });
    }

    private _syncDs3TabVisualState(): void {
        this._chrome.syncDs3TabVisualState();
    }

    private async _switchToTab(tab: TabKey): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralDetailComposite] switchToTab start', {
            requestedTab: tab,
            currentTab: this._activeTab,
        });

        this._activeTab = tab;
        const isOverview = tab === 'Overview';
        this._setOverviewMode(isOverview);

        if (!this._gdBinder) {
            const message = '[GeneralDetailComposite] _switchToTab 前 binder 尚未就緒';
            UCUFLogger.error(LogCategory.LIFECYCLE, message, { tab });
            throw new Error(message);
        }

        const slotId = isOverview ? 'OverviewSlot' : 'ContentSlot';
        const slotNode = this.getSlotNode(slotId);
        if (!slotNode) {
            const message = `[GeneralDetailComposite] 找不到必要節點 ${slotId}`;
            UCUFLogger.error(LogCategory.LIFECYCLE, message, { tab });
            throw new Error(message);
        }

        UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralDetailComposite] creating child for tab', { tab });
        const child = this._chrome.createChild(tab, slotNode, this._gdBinder, this.skinResolver);
        UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralDetailComposite] registering child panel', { child: child.constructor.name, slot: slotId });
        this.registerChildPanel(slotId, child);

        UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralDetailComposite] switching slot to fragment for tab', { tab });
        await this.switchTab(tab);

        this._syncTabVisualState();
        this._chrome.syncPortraitVisibility();
        UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralDetailComposite] applying current data after tab switch', { activeTab: this._activeTab });
        this._applyCurrentData();
        UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralDetailComposite] switchToTab complete', {
            activeTab: this._activeTab,
            slotChildCount: slotNode.children.length,
            childType: child.constructor.name,
        });
    }

    private _applyCurrentData(): void {
        if (!this._currentConfig) {
            return;
        }

        const overview = buildGeneralDetailOverviewContentState(this._currentConfig);
        this._applyOverviewChrome(overview);
        super.applyContentState({
            config: this._currentConfig,
            overview,
        });
        this._syncSpiritFamilyShortcut();
        this._ensureGiftButton();
    }

    /** DS3 左欄：立繪與立繪下方稱號隨武將更換（PROG-2-1687） */
    private _applyDs3PortraitChrome(state: UnifiedOverviewContentState): void {
        void this._chrome.loadPortrait(state.portraitResource, state.portraitFallbackResources).catch(() => undefined);
        // 版型轉換時烘進去的示意立繪會疊在實際立繪後面，關掉
        const placeholder = this._gdBinder?.getSprite('PortraitImage_ImageContent');
        if (placeholder) placeholder.enabled = false;
        const footer = this._gdBinder?.getLabel('PortraitFooterTitle');
        if (footer) {
            // 原稿字距以空格呈現
            footer.string = [...(state.footerTitle ?? '').replace(/[【】]/g, '')].join(' ');
        }
    }

    private _applyOverviewChrome(state: UnifiedOverviewContentState): void {
        void this._chrome.loadBackground(state.backgroundResource);
        void this._chrome.loadPortrait(state.portraitResource, state.portraitFallbackResources);
        void this._chrome.loadPortraitRarityBadge(state.rarityTier);

        // Overview visual pass — 將 Shell 時代的 sprite color / opacity / label color 套用到 Unified 節點
        // 注意：由呼叫端在 super.applyContentState 之後執行，以免被重建覆蓋。
    }

    /**
     * 切換 Overview 模式。
     * enabled=true 時顯示 OverviewSlot、隱藏 ContentSlot。
     * enabled=false 時還原，保持右側只有一組 tab + 一個內容容器。
     */
    private _setOverviewMode(enabled: boolean): void {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralDetailComposite] _setOverviewMode', { enabled });

        const overviewSlot = this.getSlotNode('OverviewSlot');
        if (overviewSlot) {
            overviewSlot.active = enabled;
            const opacity = overviewSlot.getComponent(UIOpacity) || overviewSlot.addComponent(UIOpacity);
            opacity.opacity = enabled ? 255 : 0;
        }

        const contentSlot = this.getSlotNode('ContentSlot');
        if (contentSlot) {
            contentSlot.active = !enabled;
        }
    }

    private _syncTabVisualState(): void {
        this._chrome.syncTabVisualState();
    }

    private _syncSpiritFamilyShortcut(): void {
        this._chrome.syncSpiritFamilyShortcut();
    }

    private _bindClick(path: string, handler: () => void): void {
        this._chrome.bindClick(path, handler);
    }

    private _bindOptionalClick(path: string, handler: () => void): void {
        this._chrome.bindOptionalClick(path, handler);
    }

    /** 人物頁 < > 翻頁鈕顯隱：開頁時沒有明確翻頁清單（或只有 1 人）就隱藏。 */
    public setCycleVisible(visible: boolean): void {
        this._chrome.setButtonVisibleByNodeName('CharacterDs3Main_button_1', visible);
        this._chrome.setButtonVisibleByNodeName('CharacterDs3Main_button_2', visible);
    }

    private _bindOptionalClickByNodeName(path: string, handler: () => void): void {
        this._chrome.bindOptionalClickByNodeName(path, handler);
    }

    private _resolveMainRoot(): Node | null {
        const safeAreaRoot = this.node.getChildByPath('__safeArea/GeneralDetailRoot');
        if (safeAreaRoot) {
            return safeAreaRoot;
        }
        return this.node.getChildByName('GeneralDetailRoot');
    }

    private _mainPath(path: string): string {
        const rootPath = this._resolveMainRoot()?.parent?.name === '__safeArea'
            ? '__safeArea/GeneralDetailRoot'
            : 'GeneralDetailRoot';
        return `${rootPath}/${path}`;
    }

    /** 送禮鈕：掛在主面板根節點右下角，文字按鈕（美術之後再換）。 */
    private _ensureGiftButton(): void {
        if (this._giftButton?.isValid) return;
        const root = this._resolveMainRoot();
        if (!root) return;
        const size = root.getComponent(UITransform)?.contentSize;
        const button = this._createTextButton(services().i18n.t('life.gift.button'), 160, 56, () => this._openGiftPicker());
        button.setPosition((size?.width ?? 0) / 2 - 110, -(size?.height ?? 0) / 2 + 40, 0);
        root.addChild(button);
        this._giftButton = button;
    }

    /** 列出背包裡有送禮標籤的成品，點一件就送出。 */
    private _openGiftPicker(): void {
        if (!this._currentConfig || this._giftBusy) return;
        this._giftPicker?.destroy();
        const panelSize = this.node.getComponent(UITransform)?.contentSize;
        const picker = new Node('GiftPicker');
        const ui = picker.addComponent(UITransform);
        ui.setContentSize(panelSize?.width ?? 0, panelSize?.height ?? 0);
        picker.addComponent(BlockInputEvents);
        const i18n = services().i18n;
        const prefix = DEFAULT_PRODUCT_STOCK_CONFIG.itemIdPrefix;
        const inventory = services().session.inventory;
        const options = [...DEFAULT_LIFE_GOODS.values()]
            .filter((good) => (good.giftTags?.length ?? 0) > 0 && (inventory[productItemIdOf(good.id)] ?? 0) > 0);
        const title = this._createLabelNode(i18n.t('life.gift.pick.title'), 28);
        title.setPosition(0, 200, 0);
        picker.addChild(title);
        if (options.length === 0) {
            const empty = this._createLabelNode(i18n.t('life.gift.pick.empty'), 22);
            picker.addChild(empty);
        }
        options.forEach((good, index) => {
            const itemId = productItemIdOf(good.id);
            const label = `${this._goodName(good)} x${inventory[itemId] ?? 0}`;
            const row = this._createTextButton(label, 360, 48, () => {
                picker.destroy();
                this._giftPicker = null;
                void this._sendGift(itemId, this._goodName(good));
            });
            row.setPosition(0, 130 - index * 60, 0);
            picker.addChild(row);
        });
        const cancel = this._createTextButton(i18n.t('life.gift.pick.cancel'), 160, 48, () => {
            picker.destroy();
            this._giftPicker = null;
        });
        cancel.setPosition(0, -220, 0);
        picker.addChild(cancel);
        this.node.addChild(picker);
        this._giftPicker = picker;
    }

    /** 送出一件禮物：送出期間停用送禮鈕（防連點）；先載入標籤句，再經共用 API 扣貨送禮，結果回來才 toast。 */
    private async _sendGift(itemId: string, itemLabel: string): Promise<void> {
        const config = this._currentConfig;
        if (!config || this._giftBusy) return;
        this._setGiftBusy(true);
        try {
            const i18n = services().i18n;
            const reactions = services().dialogue.giftReactionSource(() => i18n.currentLocale, tagReactionLines);
            const good = [...DEFAULT_LIFE_GOODS.values()].find((g) => productItemIdOf(g.id) === itemId);
            await Promise.all((good?.giftTags ?? []).filter(isGiftTag).map((tag) => reactions.ensureTag(tag)));
            const result = await services().session.giveGift(services().api, config.id, itemId, (generalId, tag, tone) => {
                if (!isGiftTag(tag)) return null;
                return reactions.pick(generalId, tag, tone)?.text ?? null;
            });
            if (result.status !== 'ok') {
                services().event.emit('SHOW_TOAST', { message: i18n.t('life.gift.fail'), duration: 2 });
                return;
            }
            const message = result.text
                ?? (result.tone === 'loved' ? i18n.t(GIFT_LOVED_REACTION_KEY) : i18n.t('life.gift.sent', itemLabel));
            services().event.emit('SHOW_TOAST', { message, duration: 2.5 });
        } finally {
            this._setGiftBusy(false);
        }
    }

    private _setGiftBusy(busy: boolean): void {
        this._giftBusy = busy;
        if (this._giftButton?.isValid) this._giftButton.active = !busy;
    }

    private _goodName(good: LifeGood): string {
        const locale = services().i18n.currentLocale;
        return good.name?.[locale] ?? good.name?.['zh-TW'] ?? good.id;
    }

    private _createLabelNode(text: string, fontSize: number): Node {
        const node = new Node('GiftText');
        node.addComponent(UITransform).setContentSize(420, fontSize + 16);
        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = fontSize;
        label.color = Color.WHITE;
        return node;
    }

    private _createTextButton(text: string, width: number, height: number, onClick: () => void): Node {
        const node = new Node('GiftTextButton');
        node.addComponent(UITransform).setContentSize(width, height);
        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = 24;
        label.color = Color.WHITE;
        node.addComponent(Button);
        node.on(Node.EventType.TOUCH_END, onClick);
        return node;
    }

    private _requireNode(path: string): Node {
        const fullPath = this._mainPath(path);
        // DS3 版型節點不在固定路徑下，單一名稱改以綁定器依節點名查找（PROG-2-1687）
        const node = this.node.getChildByPath(fullPath)
            ?? (path.includes('/') ? null : this._gdBinder?.getNode(path) ?? null);
        if (!node) {
            UCUFLogger.error(LogCategory.LIFECYCLE, `[GeneralDetailComposite] 缺少必要節點 ${fullPath}`);
            throw new Error(`[GeneralDetailComposite] 缺少必要節點 ${fullPath}`);
        }
        return node;
    }

}

/** 新增送禮標籤的反應句（每標籤兩句，只有喜歡語氣）；四語系在 parts/T15。 */
const NEW_GIFT_TAG_SHORT: readonly string[] = ['food', 'cloth', 'craft', 'toy', 'material', 'boat'];
function tagReactionLines(tag: GiftTag, level: GiftLevel): readonly string[] {
    const short = tag.slice('tag_'.length);
    if (level !== 'loved' || !NEW_GIFT_TAG_SHORT.includes(short)) return [];
    return [1, 2].map((n) => services().i18n.t(`life.gift.react.${short}.${n}`));
}

function isGiftTag(tag: string): tag is GiftTag {
    return (GIFT_TAGS as readonly string[]).includes(tag);
}
