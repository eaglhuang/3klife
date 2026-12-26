// @spec-source → 見 docs/cross-reference-index.md
import { tapGuard } from '../../core/systems/TapGuardCore';
import {
    _decorator,
    Component,
    director,
    ResolutionPolicy,
    sys,
    Enum,
    Label,
    LabelOutline,
    Button,
    SpriteFrame,
    Sprite,
    Node,
    Color,
    UIOpacity,
    UITransform,
    Widget,
    resources,
    JsonAsset,
    view,
} from 'cc';
import { SceneLoadProgress, setUnknownTotalTemplate } from '../../shared/SceneLoadProgress';
import { coverFitSize } from '../core/LoadingBackgroundFit';
import { installAdaptiveResolution } from '../core/AdaptiveResolution';
import { services } from '../../core/managers/ServiceLoader';
import { UIScreenPreviewHost } from '../components/UIScreenPreviewHost';
import { BLOODLINE_MIRROR_LOADING_SCREEN_ID, BLOODLINE_MIRROR_STATES_PATH, MirrorLoadingCarousel, sceneLoadingProgressText, type BloodlineMirrorStatesContent } from '../core/UIBloodlineMirrorLoading';
import { startMirrorAmbientMotion } from '../core/UIMirrorAmbientMotion';
import { applyMirrorLoadingBackground, applyMirrorLoadingPortrait, hasMirrorArt, releaseMirrorLoadingArt } from '../core/UIBloodlineMirrorArt';
import { applyMirrorTransitionLayout, applyMirrorUnownedStyle } from '../core/UIBloodlineMirrorTransitionLayout';
import { buildMirrorLoadingRotation, MIRROR_LOADING_ROTATION } from '../../core/systems/MirrorLoadingRotation';
import { GeneralDetailComposite } from '../components/GeneralDetailComposite';
import { GeneralListComposite } from '../components/GeneralListComposite';
import { EliteTroopCodexComposite } from '../components/EliteTroopCodexComposite';
import { LobbyMissionDetailDialogComposite } from '../components/LobbyMissionDetailDialogComposite';
import { LobbyScene } from './LobbyScene';
import { preloadLocaleBeforeScene, I18N_PRELOAD_TIMEOUT_MS } from '../../core/systems/I18nPreload';
import { applyFactorTagTokens, FACTOR_TAG_TOKEN_PATH } from '../../core/systems/FactorTagTokens';
import { BattleTactic } from '../../core/config/Constants';
import { DEFAULT_BATTLE_ENTRY_PARAMS, type IBattleEntryParams } from '../../shared/BattleEntryParams';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { getUIRarityMarkLabel } from '../core/UIRarityMark';
import { applyUIPreviewBinderState, type UIPreviewBinderState } from '../core/UIPreviewStateApplicator';
import { applyUIScreenRuntimeState } from '../core/UIScreenRuntimeStateRegistry';
import { LocalGachaService } from '../../core/services/LocalGachaService';
import { PlayerRosterService } from '../../core/services/PlayerRosterService';
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { prepareBattleGlobals } from './QaBattleEntryRunner';
import { GachaFlowCoordinator, GACHA_SCREEN_ID, GACHA_PULL_RESULT_SCREEN_ID } from '../core/GachaFlowCoordinator';
import { showGachaError, refreshCurrencyDisplay, attachCurrencyCheatPanel, detachCurrencyCheatPanel, detachRosterClearButton, ensureGlobalDevOverlay } from '../dev/GachaDevOverlay';

const { ccclass, property } = _decorator;

enum LoadingPreviewTarget {
    Disabled = 0,
    LobbyMain = 1,
    ShopMain = 2,
    Gacha = 3,
    DuelChallenge = 4,
    BattleScene = 5,
    GeneralDetailOverview = 6,
    SpiritTallyDetail = 7,
    GeneralList = 8,
    EliteTroopCodex = 9,
    LobbyMissionDetailDialog = 10,
    GeneralDetailSkills = 12,
    GeneralDetailStats = 13,
    GeneralDetailBloodline = 14,
    GeneralDetailBasics = 15,
    GeneralDetailAptitude = 16,
    GachaFromLobby = 17,
    CharacterDs3 = 18,
    GeneralDetailFromLobbyGeneralsButton = 19,
    GeneralListNpcDialogueDev = 21,
    GachaPullResult = 22,
    RivalDiplomacy = 23,
}

type GeneralDetailPreviewTab = 'Overview' | 'Basics' | 'Stats' | 'Bloodline' | 'Skills' | 'Aptitude';

/**
 * LoadingScene - 中繼轉場場景
 * 
 * 核心功能：
 * 1. 顯示動態載入進度 (白模)
 * 2. 徹底釋放前一個場景的資源 (releaseUnusedAssets)
 * 3. 確保轉場過程中記憶體不會疊加 (A -> Loading -> B)
 */
@ccclass('LoadingScene')
export class LoadingScene extends Component {

    @property({ tooltip: '背景圖的 resources 路徑（不含副檔名）' })
    public bgTexturePath: string = 'textures/bg_normal_day';

    @property({ tooltip: '開發用：啟用後停留在 LoadingScene.scene，改為載入指定 screen-driven preview，不執行正常場景切換。' })
    public previewMode = false;

    @property({
        type: Enum(LoadingPreviewTarget),
        tooltip: '開發用：選擇要在 LoadingScene.scene 中預覽的 screen-driven UI。',
    })
    public previewTarget: LoadingPreviewTarget = LoadingPreviewTarget.Disabled;

    @property({ tooltip: '開發用：preview 的子狀態，例如 gacha 使用 hero / support / limited。' })
    public previewVariant = '';

    private _bgNode: Node | null = null;
    private _mirrorLoadingHost: UIScreenPreviewHost | null = null;
    /** Entry currently shown on the mirror loading page, re-applied after a rotation or resize */
    private _mirrorLoadingShown: { id: string; owned: boolean } | null = null;
    private _loadingProgressText = '載入中…';
    private _bgSpriteFrame: SpriteFrame | null = null;
    private _previewHost: UIScreenPreviewHost | null = null;
    private _previewViewportFitTimer: number | null = null;
    private _previewVersionBadge: Node | null = null;
    private _previewVersionSerial = 0;
    private _formalScreenId = '';
    private readonly _previewGachaService = new LocalGachaService();
    private _previewGachaFlowCoordinator: GachaFlowCoordinator | null = null;
    private _previewGeneralListPanel: GeneralListComposite | null = null;
    private _generalsCatalog: GeneralConfig[] = [];

    private _setCaptureState(status: 'loading' | 'ready' | 'error', screenId: string, error?: unknown): void {
        const globalScope = globalThis as any;
        globalScope.__UI_CAPTURE_STATE__ = {
            status,
            screenId,
            timestamp: Date.now(),
            error: error ? String(error) : undefined,
        };

        try {
            sys.localStorage.setItem('UI_CAPTURE_STATE', JSON.stringify(globalScope.__UI_CAPTURE_STATE__));
        } catch {
            // localStorage 在部分環境可能不可用，不影響主流程
        }

        if (status === 'ready' && this.previewMode) {
            void this._refreshPreviewVersionBadge(screenId);
        }
    }

    private _ensurePreviewVersionBadgeLabel(): Label | null {
        const root = this._resolveRootNode();
        let badge = this._previewVersionBadge;
        if (!badge || !badge.isValid) {
            badge = root.getChildByName('PreviewVersionBadge');
        }
        if (!badge) {
            badge = new Node('PreviewVersionBadge');
            badge.layer = root.layer;
            root.addChild(badge);
        }

        const tf = badge.getComponent(UITransform) ?? badge.addComponent(UITransform);
        tf.setContentSize(420, 20);

        const widget = badge.getComponent(Widget) ?? badge.addComponent(Widget);
        widget.isAlignTop = true;
        widget.isAlignLeft = true;
        widget.isAlignRight = false;
        widget.isAlignBottom = false;
        widget.top = 4;
        widget.left = 4;

        const opacity = badge.getComponent(UIOpacity) ?? badge.addComponent(UIOpacity);
        opacity.opacity = 255;

        const label = badge.getComponent(Label) ?? badge.addComponent(Label);
        label.fontSize = 14;
        label.lineHeight = 16;
        label.color = new Color(214, 245, 255, 255);
        label.string = '';

        const outline = badge.getComponent(LabelOutline) ?? badge.addComponent(LabelOutline);
        outline.width = 2;
        outline.color = new Color(0, 0, 0, 220);

        this._previewVersionBadge = badge;
        return label;
    }

    private _resolveVersionFromQuery(): string {
        const search = (globalThis as any)?.window?.location?.search as string | undefined;
        if (!search) return '';
        const query = new URLSearchParams(search);
        const raw = query.get('uiVersion') ?? query.get('UI_VERSION') ?? '';
        return raw.trim();
    }

    private _ensureBrowserPreviewVersionBadge(versionText: string): void {
        if (typeof document === 'undefined' || !versionText) return;

        const canvasEl = document.querySelector('canvas') as HTMLElement | null;
        const wrapperEl = document.querySelector('#GameDiv') as HTMLElement | null;
        const anchorEl = canvasEl ?? wrapperEl;
        const anchorRect = anchorEl?.getBoundingClientRect?.() ?? null;
        const topOffset = anchorRect ? Math.max(0, Math.round(anchorRect.top) + 4) : 4;

        let badge = document.getElementById('__ucuf-runtime-version-badge');
        if (!badge) {
            badge = document.createElement('div');
            badge.id = '__ucuf-runtime-version-badge';
            document.body.appendChild(badge);
        }

        badge.textContent = versionText;
        Object.assign(badge.style, {
            position: 'fixed',
            left: '6px',
            top: `${topOffset}px`,
            zIndex: '2147483647',
            fontFamily: 'Consolas, Menlo, monospace',
            fontSize: '12px',
            lineHeight: '1.2',
            padding: '2px 6px',
            color: '#d6f5ff',
            background: 'rgba(0,0,0,0.62)',
            border: '1px solid rgba(120, 196, 214, 0.45)',
            borderRadius: '3px',
            boxShadow: '0 0 0 1px rgba(0,0,0,0.35)',
            pointerEvents: 'none',
            userSelect: 'none',
            whiteSpace: 'nowrap',
        } as Partial<CSSStyleDeclaration>);
    }

    private _loadFactorTagTokens(): void {
        resources.load<JsonAsset>(FACTOR_TAG_TOKEN_PATH, JsonAsset, (err, asset) => {
            if (err || !asset) return;
            applyFactorTagTokens(asset.json);
        });
    }

    private async _resolveRuntimeVersionByScreenId(screenId: string): Promise<string> {
        if (!screenId) return '';
        const assetPath = `ui-spec/screens/${screenId}.runtime-version`;
        const jsonAsset = await new Promise<JsonAsset | null>((resolve) => {
            resources.load<JsonAsset>(assetPath, JsonAsset, (err, asset) => {
                if (err || !asset) {
                    resolve(null);
                    return;
                }
                resolve(asset);
            });
        });
        const payload = jsonAsset?.json as { uiVersion?: string } | null;
        const version = typeof payload?.uiVersion === 'string' ? payload.uiVersion.trim() : '';
        return version;
    }

    private async _refreshPreviewVersionBadge(screenId: string): Promise<void> {
        const serial = ++this._previewVersionSerial;
        const fromQuery = this._resolveVersionFromQuery();
        const fromStorage = (sys.localStorage.getItem('UI_CAPTURE_VERSION') ?? sys.localStorage.getItem('UI_VERSION') ?? '').trim();
        const resolvedVersion = fromQuery || fromStorage || await this._resolveRuntimeVersionByScreenId(screenId);

        if (!this.isValid || serial !== this._previewVersionSerial) {
            return;
        }

        const text = resolvedVersion || 'version: n/a';
        const label = this._ensurePreviewVersionBadgeLabel();
        if (!label || !this._previewVersionBadge) {
            this._ensureBrowserPreviewVersionBadge(text);
            return;
        }

        label.string = text;
        this._previewVersionBadge.active = true;
        this._ensureBrowserPreviewVersionBadge(text);
    }

    private _applyPreviewParamsFromQuery(): void {
        const globalScope = globalThis as any;
        const search = globalScope?.window?.location?.search as string | undefined;
        if (!search || search.length <= 1) {
            return;
        }

        const query = new URLSearchParams(search);
        const mode = query.get('previewMode') ?? query.get('PREVIEW_MODE');
        const target = query.get('previewTarget') ?? query.get('PREVIEW_TARGET');
        const variant = query.get('previewVariant') ?? query.get('PREVIEW_VARIANT');
        const formalScreenId = query.get('formalScreenId') ?? query.get('FORMAL_SCREEN_ID');

        if (mode === 'true' || mode === '1') {
            this.previewMode = true;
        }
        if (target) {
            const targetValue = parseInt(target, 10);
            if (!Number.isNaN(targetValue)) {
                this.previewTarget = targetValue;
            }
        }
        if (variant) {
            this.previewVariant = variant.trim();
        }
        if (formalScreenId) {
            this.previewMode = true;
            this._formalScreenId = formalScreenId.trim();
        }
    }

    private _resolvePreviewScreenId(): string {
        switch (this.previewTarget) {
        case LoadingPreviewTarget.LobbyMain:
            return 'lobby-main-screen';
        case LoadingPreviewTarget.ShopMain:
            return 'shop-main-screen';
        case LoadingPreviewTarget.Gacha:
            return GACHA_SCREEN_ID;
        case LoadingPreviewTarget.GachaFromLobby:
            return GACHA_SCREEN_ID;
        case LoadingPreviewTarget.CharacterDs3:
            return 'character-ds3-main';
        case LoadingPreviewTarget.GeneralDetailFromLobbyGeneralsButton:
            return 'character-ds3-main';
        case LoadingPreviewTarget.DuelChallenge:
            return 'duel-challenge-screen';
        case LoadingPreviewTarget.BattleScene:
            return 'battle-scene';
        case LoadingPreviewTarget.GeneralDetailOverview:
            return 'general-detail-unified-screen';
        case LoadingPreviewTarget.GeneralDetailStats:
            return 'general-detail-unified-screen';
        case LoadingPreviewTarget.GeneralDetailBloodline:
            return 'general-detail-unified-screen';
        case LoadingPreviewTarget.GeneralDetailBasics:
            return 'general-detail-unified-screen';
        case LoadingPreviewTarget.GeneralDetailAptitude:
            return 'general-detail-unified-screen';
        case LoadingPreviewTarget.GachaPullResult:
            return GACHA_PULL_RESULT_SCREEN_ID;
        case LoadingPreviewTarget.GeneralList:
        case LoadingPreviewTarget.GeneralListNpcDialogueDev:
            return 'general-list-screen';
        case LoadingPreviewTarget.EliteTroopCodex:
            return 'elite-troop-codex-screen';
        case LoadingPreviewTarget.LobbyMissionDetailDialog:
            return 'lobby-mission-detail-dialog-screen';
        case LoadingPreviewTarget.GeneralDetailSkills:
            return 'general-detail-unified-screen';
        case LoadingPreviewTarget.SpiritTallyDetail:
            return 'spirit-tally-detail-screen';
        case LoadingPreviewTarget.RivalDiplomacy:
            return 'rival-diplomacy-screen';
        case LoadingPreviewTarget.Disabled:
        default:
            return 'lobby-main-screen';
        }
    }

    private _resolvePreviewBattleParams(): IBattleEntryParams {
        const query = new URLSearchParams(globalThis?.window?.location?.search ?? '');
        const battleTactic = this._parseBattleTactic(query.get('battleTactic') ?? query.get('BATTLE_TACTIC'));

        return {
            ...DEFAULT_BATTLE_ENTRY_PARAMS,
            battleTactic,
        };
    }

    private _parseBattleTactic(rawValue: string | null): BattleTactic {
        switch ((rawValue ?? '').trim()) {
        case 'fire-attack':
            return BattleTactic.FireAttack;
        case 'flood-attack':
            return BattleTactic.FloodAttack;
        case 'rock-slide':
            return BattleTactic.RockSlide;
        case 'ambush-attack':
            return BattleTactic.AmbushAttack;
        case 'night-raid':
            return BattleTactic.NightRaid;
        default:
            return BattleTactic.Normal;
        }
    }

    onLoad() {
        this._applyPreviewParamsFromQuery();
        this._loadFactorTagTokens();

        const eagerQueryVersion = this._resolveVersionFromQuery();
        if (eagerQueryVersion) {
            this._ensureBrowserPreviewVersionBadge(eagerQueryVersion);
        }

        // [UI-2-0023] 支援從 sys.localStorage 注入 previewMode，方便 headless 自動化
        const storedPreviewMode = sys.localStorage.getItem('PREVIEW_MODE');
        if (storedPreviewMode === 'true') {
            this.previewMode = true;
            const storedTarget = sys.localStorage.getItem('PREVIEW_TARGET');
            if (storedTarget) {
                this.previewTarget = parseInt(storedTarget, 10);
            }
            const storedVariant = sys.localStorage.getItem('PREVIEW_VARIANT');
            if (storedVariant) {
                this.previewVariant = storedVariant.trim();
            }
            const storedFormalScreenId = sys.localStorage.getItem('FORMAL_SCREEN_ID');
            if (storedFormalScreenId) {
                this._formalScreenId = storedFormalScreenId.trim();
            }

            const storedVersion = (sys.localStorage.getItem('UI_CAPTURE_VERSION') ?? sys.localStorage.getItem('UI_VERSION') ?? '').trim();
            if (!eagerQueryVersion && storedVersion) {
                this._ensureBrowserPreviewVersionBadge(storedVersion);
            }
        }

        if (this.previewMode) {
            this._applyPreviewViewportPolicy();
            this._buildPreviewHost();
            return;
        }
        this._buildUI();
    }

    start() {
        if (!this.previewMode) installAdaptiveResolution();
        if (this.previewMode) {
            void this._startPreview().finally(() => {
                if (!this.isValid) {
                    return;
                }
                if (this._formalScreenId) {
                    return;
                }
                if (this.previewTarget === LoadingPreviewTarget.Gacha) {
                    ensureGlobalDevOverlay(this._previewGachaService, undefined, () => { PlayerRosterService.clear(); }, () => {
                        this._refreshPreviewGachaWalletState();
                    });
                    return;
                }
                ensureGlobalDevOverlay();
            });
            return;
        }
        ensureGlobalDevOverlay();
        this._startTransition();
    }

    /** 動態建立白模 UI */
    private _buildUI() {
        const root = this._resolveRootNode();

        // 建立背景節點
        this._bgNode = new Node('LoadingBackground');
        this._bgNode.layer = root.layer;
        root.addChild(this._bgNode);

        const tf = this._bgNode.addComponent(UITransform);
        tf.setContentSize(1920, 1080);
        
        const widget = this._bgNode.addComponent(Widget);
        widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
        widget.top = widget.bottom = widget.left = widget.right = 0;

        // 載入背景圖
        this._loadBackground();
        const unknownTotal = services().i18n?.t('loading.progress.preparing');
        if (unknownTotal && unknownTotal !== 'loading.progress.preparing') setUnknownTotalTemplate(unknownTotal);
        void this._mountBloodlineMirrorLoading(root);
    }

    private _buildPreviewHost() {
        const root = this._resolveRootNode();

        // Hide the static loading hint in preview mode so it does not cover the preview.
        const loadingHintLabel = root.getChildByName('LoadingHintLabel');
        if (loadingHintLabel) loadingHintLabel.active = false;

        let previewNode = root.getChildByName('UIScreenPreviewHost');
        if (!previewNode) {
            previewNode = new Node('UIScreenPreviewHost');
            previewNode.layer = root.layer;
            root.addChild(previewNode);
        }

        const tf = previewNode.getComponent(UITransform) ?? previewNode.addComponent(UITransform);
        tf.setContentSize(1920, 1080);

        const widget = previewNode.getComponent(Widget) ?? previewNode.addComponent(Widget);
        widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
        widget.top = widget.bottom = widget.left = widget.right = 0;

        this._previewHost = previewNode.getComponent(UIScreenPreviewHost) ?? previewNode.addComponent(UIScreenPreviewHost);
        this._startPreviewViewportFitLoop();
    }

    private _startPreviewViewportFitLoop(): void {
        if (typeof window === 'undefined') return;

        if (this._previewViewportFitTimer !== null) {
            window.clearInterval(this._previewViewportFitTimer);
            this._previewViewportFitTimer = null;
        }

        let attempts = 0;
        const tick = () => {
            if (!this.isValid || !this.previewMode) {
                if (this._previewViewportFitTimer !== null) {
                    window.clearInterval(this._previewViewportFitTimer);
                    this._previewViewportFitTimer = null;
                }
                return;
            }

            this._fitPreviewHostToViewport();
            attempts += 1;

            const wrapper = document.getElementById('GameDiv') as HTMLElement | null;
            if ((wrapper && wrapper.style.transform && wrapper.style.transform !== 'none') || attempts >= 20) {
                if (this._previewViewportFitTimer !== null) {
                    window.clearInterval(this._previewViewportFitTimer);
                    this._previewViewportFitTimer = null;
                }
            }
        };

        this._previewViewportFitTimer = window.setInterval(tick, 100);
        tick();
    }

    private _applyPreviewViewportPolicy(): void {
        if (typeof window === 'undefined') return;

        try {
            // Keep the design resolution fixed for editor/browser QA; the host wrapper handles browser fit.
            director.getScene();
            const designWidth = 1920;
            const designHeight = 1080;
            const view = (globalThis as any).cc?.view ?? null;
            if (view?.setDesignResolutionSize) {
                view.setDesignResolutionSize(designWidth, designHeight, ResolutionPolicy.SHOW_ALL);
            }
        } catch {
            // Keep the default flow when cc.view is unavailable in the preview environment.
        }
    }

    private _fitPreviewHostToViewport(): void {
        if (typeof document === 'undefined' || typeof window === 'undefined') return;

        const wrapper = document.getElementById('GameDiv') as HTMLElement | null;
        const contentWrap = document.querySelector('.contentWrap') as HTMLElement | null;
        if (!wrapper) return;

        const wrapperRect = wrapper.getBoundingClientRect();
        if (wrapperRect.width <= 0 || wrapperRect.height <= 0) return;

        const availableWidth = contentWrap?.clientWidth ?? window.innerWidth;
        const availableHeight = contentWrap?.clientHeight ?? window.innerHeight;
        if (availableWidth <= 0 || availableHeight <= 0) return;

        const scale = Math.min(1, availableWidth / wrapperRect.width, availableHeight / wrapperRect.height);
        wrapper.style.transformOrigin = 'top center';
        wrapper.style.transform = scale < 1 ? `scale(${scale})` : 'none';
    }

    onDestroy() {
        this._detachMirrorLoadingResize();
        if (typeof window !== 'undefined' && this._previewViewportFitTimer !== null) {
            window.clearInterval(this._previewViewportFitTimer);
            this._previewViewportFitTimer = null;
        }
        services().ui.onSceneWillChange();
        void services().ui.closeAll();
        detachCurrencyCheatPanel();
        detachRosterClearButton();
    }

    private _resolveRootNode(): Node {
        const canvas = director.getScene()?.getComponentInChildren('cc.Canvas') as any;
        return canvas ? canvas.node : this.node;
    }

    private _loadBackground() {
        if (!this.bgTexturePath || !this._bgNode || !this._bgNode.isValid) return;

        // 💡 Cocos 3.x 技巧：resources.load 載入 SpriteFrame。
        const path = this.bgTexturePath;
        
        UCUFLogger.info(LogCategory.LIFECYCLE, `[LoadingScene] 嘗試載入背景: ${path}`);
        
        resources.load<SpriteFrame>(path, SpriteFrame, (err, sf) => {
            if (!this._bgNode || !this._bgNode.isValid || !this.isValid) return;
            if (err) {
                // 備援：嘗試強制 /spriteFrame 後綴
                resources.load<SpriteFrame>(path + '/spriteFrame', SpriteFrame, (err2, sf2) => {
                    if (err2) {
                        UCUFLogger.warn(LogCategory.LIFECYCLE, `[LoadingScene] 背景圖載入失敗: ${path}，Fallback 黑畫面。`);
                        return;
                    }
                    this._applySpriteFrame(sf2);
                });
                return;
            }
            this._applySpriteFrame(sf);
        });
    }

    private _applySpriteFrame(sf: SpriteFrame) {
        if (!this._bgNode || !this._bgNode.isValid || !this.isValid) return;

        this._bgSpriteFrame = sf;
        this._bgSpriteFrame.addRef();
        
        let spr = this._bgNode.getComponent(Sprite);
        if (!spr) spr = this._bgNode.addComponent(Sprite);
        spr.spriteFrame = this._bgSpriteFrame;
        this._fitBackgroundCover(this._bgSpriteFrame);
    }

    // PROG-2-12231: cover fit (see ui/core/LoadingBackgroundFit.ts)
    private _fitBackgroundCover(sf: SpriteFrame): void {
        if (!this._bgNode?.isValid) return;
        const scale = view.getScaleX() || 1;
        const canvas = view.getCanvasSize();
        const img = sf.originalSize;
        const size = coverFitSize(img.width, img.height, canvas.width / scale, canvas.height / scale);
        const widget = this._bgNode.getComponent(Widget);
        if (widget) widget.enabled = false;
        this._bgNode.getComponent(UITransform)?.setContentSize(size.width, size.height);
        this._bgNode.setPosition(0, 0, 0);
    }

    private async _startPreview(): Promise<void> {
        if (!this._previewHost) {
            this._buildPreviewHost();
        }

        if (this._formalScreenId) {
            // Plan 4 formal gate 必須直掛本輪 screenId，避免走舊產品 route 造成錯畫面比對。
            const screenId = this._formalScreenId;
            this._setCaptureState('loading', screenId);
            try {
                UCUFLogger.info(LogCategory.LIFECYCLE, `[LoadingScene] Formal HTML-to-UCUF preview -> ${screenId}`);
                await this._previewHost?.showScreen(screenId);
                this._setCaptureState('ready', screenId);
                return;
            } catch (error) {
                this._setCaptureState('error', screenId, error);
                throw error;
            }
        }

        const fallbackScreenId = this._resolvePreviewScreenId();
        this._setCaptureState('loading', fallbackScreenId);

        try {
            switch (this.previewTarget) {
            case LoadingPreviewTarget.LobbyMain:
                await this._previewLobbyMain();
                this._setCaptureState('ready', 'lobby-main-screen');
                return;
            case LoadingPreviewTarget.ShopMain:
                await this._previewShopMain();
                this._setCaptureState('ready', 'shop-main-screen');
                return;
            case LoadingPreviewTarget.Gacha:
                await this._previewGacha();
                this._setCaptureState('ready', GACHA_SCREEN_ID);
                return;
            case LoadingPreviewTarget.GachaFromLobby:
                await this._previewGachaFromLobby();
                this._setCaptureState('ready', GACHA_SCREEN_ID);
                return;
            case LoadingPreviewTarget.CharacterDs3:
                await this._previewCharacterDs3();
                this._setCaptureState('ready', 'character-ds3-main');
                return;
            case LoadingPreviewTarget.DuelChallenge:
                await this._previewDuelChallenge();
                this._setCaptureState('ready', 'duel-challenge-screen');
                return;
            case LoadingPreviewTarget.BattleScene:
                await this._previewBattleScene();
                return;
            case LoadingPreviewTarget.GeneralDetailOverview:
                await this._previewGeneralDetailOverview();
                return;
            case LoadingPreviewTarget.GeneralDetailStats:
                await this._previewGeneralDetailStats();
                return;
            case LoadingPreviewTarget.GeneralDetailBloodline:
                await this._previewGeneralDetailBloodline();
                return;
            case LoadingPreviewTarget.GeneralDetailBasics:
                await this._previewGeneralDetailBasics();
                return;
            case LoadingPreviewTarget.GeneralDetailAptitude:
                await this._previewGeneralDetailAptitude();
                return;
            case LoadingPreviewTarget.GeneralDetailFromLobbyGeneralsButton:
                await this._previewGeneralDetailFromLobbyEntry('ucuf-nav');
                return;
            case LoadingPreviewTarget.GeneralList:
                await this._previewGeneralList();
                this._setCaptureState('ready', 'general-list-screen');
                return;
            case LoadingPreviewTarget.GachaPullResult:
                await this._previewGachaPullResult();
                this._setCaptureState('ready', GACHA_PULL_RESULT_SCREEN_ID);
                return;
            case LoadingPreviewTarget.GeneralListNpcDialogueDev:
                await this._previewGeneralListNpcDialogueDev();
                this._setCaptureState('ready', 'general-list-screen');
                return;
            case LoadingPreviewTarget.EliteTroopCodex:
                await this._previewEliteTroopCodex();
                return;
            case LoadingPreviewTarget.LobbyMissionDetailDialog:
                await this._previewLobbyMissionDetailDialog();
                this._setCaptureState('ready', 'lobby-mission-detail-dialog-screen');
                return;
            case LoadingPreviewTarget.GeneralDetailSkills:
                await this._previewGeneralDetailSkills();
                return;
            case LoadingPreviewTarget.SpiritTallyDetail:
                await this._previewSpiritTallyDetail();
                this._setCaptureState('ready', 'spirit-tally-detail-screen');
                return;
            case LoadingPreviewTarget.RivalDiplomacy:
                await this._previewRivalDiplomacy();
                this._setCaptureState('ready', 'rival-diplomacy-screen');
                return;
            case LoadingPreviewTarget.Disabled:
            default:
                UCUFLogger.warn(LogCategory.LIFECYCLE, '[LoadingScene] previewMode=true 但 previewTarget 未指定，預設載入 lobby-main-screen');
                await this._previewLobbyMain();
                this._setCaptureState('ready', 'lobby-main-screen');
                return;
            }
        } catch (error) {
            this._setCaptureState('error', fallbackScreenId, error);
            throw error;
        }
    }

    private async _previewLobbyMain(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LoadingScene] Preview target -> lobby-main-screen');
        await this._previewHost?.showScreen('lobby-main-screen');

        const binder = this._previewHost?.binder;
        const gachaButton = binder?.getButton('btnGacha');
        if (!gachaButton) {
            throw new Error('[LoadingScene] lobby-main-screen is missing btnGacha binding');
        }

        gachaButton.node.off(Button.EventType.CLICK, this._onPreviewLobbyGachaClick, this);
        gachaButton.node.on(Button.EventType.CLICK, this._onPreviewLobbyGachaClick, this);

        // Generals button: show the player roster stored in PlayerRosterService.
        const generalsButton = binder?.getButton('btnGenerals');
        if (generalsButton) {
            generalsButton.node.off(Button.EventType.CLICK, this._onPreviewLobbyGeneralsClick, this);
            generalsButton.node.on(Button.EventType.CLICK, this._onPreviewLobbyGeneralsClick, this);
        }
    }

    private _onPreviewLobbyGeneralsClick(): void {
        void this._showPreviewGeneralList();
    }

    private async _showPreviewGeneralList(): Promise<void> {
        // Prefer the player roster; fall back to the full generals catalog when empty.
        let roster = PlayerRosterService.getAll();
        if (roster.length === 0) {
            if (this._generalsCatalog.length === 0) {
                try {
                    const data = await services().resource.loadJson<GeneralConfig[]>('data/generals', { tags: ['GeneralListPreview'] });
                    this._generalsCatalog = Array.isArray(data) ? data : ((data as any)?.data ?? []);
                } catch (err) {
                    UCUFLogger.warn(LogCategory.DATA, '[LoadingScene] Failed to load generals catalog', err);
                }
            }
            roster = this._generalsCatalog;
        }

        // Lazily create the GeneralListComposite panel.
        if (!this._previewGeneralListPanel || !this._previewGeneralListPanel.node.isValid) {
            const root = this._resolveRootNode();
            const listNode = new Node('GeneralListPanel');
            listNode.layer = root.layer;
            root.addChild(listNode);

            const tf = listNode.addComponent(UITransform);
            tf.setContentSize(1920, 1080);
            const w = listNode.addComponent(Widget);
            w.isAlignTop = w.isAlignBottom = w.isAlignLeft = w.isAlignRight = true;
            w.top = w.bottom = w.left = w.right = 0;

            this._previewGeneralListPanel = listNode.addComponent(GeneralListComposite);
            this._previewGeneralListPanel.onRequestClose = () => {
                this._previewGeneralListPanel?.node && (this._previewGeneralListPanel.node.active = false);
            };
        }

        this._previewGeneralListPanel.node.active = true;
        // roster already contains the player roster or the full catalog fallback; always show in all mode.
        await this._previewGeneralListPanel.show(roster, 'all');
        UCUFLogger.info(LogCategory.DATA, `[LoadingScene] General list shown with ${roster.length} entries`);
    }

    private _onPreviewLobbyGachaClick(): void {
        void this._previewGacha();
    }

    private async _previewShopMain(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LoadingScene] Preview target -> shop-main-screen');
        await this._previewHost?.showScreen('shop-main-screen');
    }

    private async _previewGachaPullResult(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, `[LoadingScene] Preview target -> ${GACHA_PULL_RESULT_SCREEN_ID}`);
        await this._previewHost?.showScreen(GACHA_PULL_RESULT_SCREEN_ID);
    }

    private async _previewGacha(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, `[LoadingScene] Preview target -> ${GACHA_SCREEN_ID}`);
        await this._previewHost?.showScreen(GACHA_SCREEN_ID);
        if (this._previewHost?.binder) {
            await applyUIScreenRuntimeState(this._previewHost.binder, GACHA_SCREEN_ID, {
                previewVariant: this.previewVariant,
                tags: ['LoadingScenePreview'],
            });
            this._refreshPreviewGachaWalletState();
        }
        // Load the real generals catalog for gacha odds on the first preview only.
        if (this._generalsCatalog.length === 0) {
            try {
                const data = await services().resource.loadJson<GeneralConfig[]>('data/generals', { tags: ['GachaPreview'] });
                this._generalsCatalog = Array.isArray(data) ? data : ((data as any)?.data ?? []);
                UCUFLogger.info(LogCategory.DATA, `[LoadingScene] Loaded ${this._generalsCatalog.length} generals for gacha preview`);
            } catch (err) {
                UCUFLogger.warn(LogCategory.DATA, '[LoadingScene] Failed to load generals catalog for gacha preview', err);
            }
        }
        this._wireGachaPreviewButtons();
        attachCurrencyCheatPanel(this._previewGachaService, undefined, () => { PlayerRosterService.clear(); }, () => {
            this._refreshPreviewGachaWalletState();
        });
    }

    private _wireGachaPreviewButtons(): void {
        const binder = this._previewHost?.binder;
        if (!binder) return;

        // TopBar is hidden in the layout spec (active:false) to match the HTML
        // parity baseline, but the preview still needs the BackBtn accessible.
        const topBar = binder.getNode('TopBar');
        if (topBar) {
            topBar.active = true;
        }

        const btnBindings: Array<[string, () => void]> = [
            ['Pull1Btn',      () => { void tapGuard.runExclusive(() => this._onPreviewGachaPull(1)); }],
            ['Pull10Btn',     () => { void tapGuard.runExclusive(() => this._onPreviewGachaPull(10)); }],
            ['HistoryBtn',    () => { this._onPreviewGachaHistory(); }],
            ['GoldSummonBtn', () => { void tapGuard.runExclusive(() => this._onPreviewGoldSummon()); }],
            ['UseTicketBtn',  () => { void tapGuard.runExclusive(() => this._onPreviewTicketSummon()); }],
            ['BackBtn',       () => { void this._onPreviewGachaBack(); }],
        ];
        for (const [id, handler] of btnBindings) {
            const btn = binder.getButton(id);
            if (!btn) {
                UCUFLogger.warn(LogCategory.DATA, `[LoadingScene] gacha preview: button not found: ${id}`);
                continue;
            }
            btn.node.on(Button.EventType.CLICK, handler, this);
        }
    }

    private _refreshPreviewGachaWalletState(): void {
        if (!this._previewHost?.binder) {
            return;
        }

        const wallet = this._previewGachaService.getWalletSnapshot();
        this._previewHost.binder.setTexts({
            CostBalanceValue: `◈ ${wallet.gems.toLocaleString('zh-TW')}`,
        });
    }

    private static readonly GEMS_COST_PER_PULL = 100;
    private static readonly GACHA_POOL_ID = 'GENERAL_STANDARD_01';

    private async _onPreviewGachaPull(count: number): Promise<void> {
        await this._getPreviewGachaFlowCoordinator().runLocalGacha(count);
    }

    private _onPreviewGachaHistory(): void {
        void this._getPreviewGachaFlowCoordinator().showHistory(30);
    }

    private async _onPreviewGachaBack(): Promise<void> {
        await this._previewLobbyMain();
    }

    private async _onPreviewGoldSummon(): Promise<void> {
        await this._getPreviewGachaFlowCoordinator().runGoldSummon();
    }

    private async _onPreviewTicketSummon(): Promise<void> {
        await this._getPreviewGachaFlowCoordinator().runTicketSummon();
    }

    private _getPreviewGachaFlowCoordinator(): GachaFlowCoordinator {
        if (this._previewGachaFlowCoordinator) {
            return this._previewGachaFlowCoordinator;
        }

        this._previewGachaFlowCoordinator = new GachaFlowCoordinator({
            gachaService: this._previewGachaService,
            getHost: () => this._previewHost,
            getGenerals: () => this._generalsCatalog,
            factionFilter: 'all',
            poolId: LoadingScene.GACHA_POOL_ID,
            gemsCostPerPull: LoadingScene.GEMS_COST_PER_PULL,
            tenPullHeaderText: '本地轉蛋結果 · 十連抽（Preview）',
            onAfterPullSuccess: (results) => {
                PlayerRosterService.addGenerals(results.map((entry) => entry.general));
            },
            onWalletChanged: () => {
                this._refreshPreviewGachaWalletState();
                refreshCurrencyDisplay();
            },
            onShowError: (message) => {
                showGachaError(message);
            },
            formatError: (error, fallbackMessage) => {
                const raw = error instanceof Error ? error.message : fallbackMessage;
                return this._formatGachaError(raw);
            },
            onBackToGacha: () => this._previewGacha(),
            onRepullTen: () => this._onPreviewGachaPull(10),
        });

        return this._previewGachaFlowCoordinator;
    }

    private _formatGachaError(err: unknown): string {
        const raw = err instanceof Error ? err.message : String(err);
        return raw
            .replace(/^gems\b/, '🔹 鑽石')
            .replace(/^gold\b/, '🪙 黃金')
            .replace(/^tickets\b/, '🎫 召喚券');
    }

    private _emitPreviewToast(message: string): void {
        UCUFLogger.info(LogCategory.DATA, `[LoadingScene] preview toast: ${message}`);
        try {
            services().event.emit('SHOW_TOAST', { message, duration: 2.5 });
        } catch {
            // services may not be fully initialized in preview mode yet.
        }
    }

    private async _previewDuelChallenge(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LoadingScene] Preview target -> duel-challenge-screen');
        await this._previewHost?.showScreen('duel-challenge-screen');
    }

    private async _previewCharacterDs3(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LoadingScene] Preview target -> LobbyScene CharacterDs3 smoke route', {
            previewVariant: this.previewVariant,
        });

        await new Promise<void>((resolve, reject) => {
            director.loadScene('LobbyScene', (error) => {
                if (error) {
                    reject(error);
                    return;
                }
                resolve();
            });
        });

        const lobbyScene = director.getScene()?.getComponentInChildren(LobbyScene) ?? null;
        if (!lobbyScene) {
            throw new Error('LobbyScene component not found after CharacterDs3 preview load');
        }

        const isReady = await lobbyScene.waitForReady(10000);
        if (!isReady) {
            throw new Error('[LoadingScene] LobbyScene not ready within 10s (character ds3 smoke route)');
        }

        await lobbyScene.previewCharacterDs3Smoke(this.previewVariant);
        await this._delay(180);
    }

    private async _previewGeneralDetailFromLobbyEntry(source: 'ucuf-nav'): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LoadingScene] Preview target -> LobbyScene formal GeneralDetail entry smoke route', {
            source,
            previewVariant: this.previewVariant,
        });

        await new Promise<void>((resolve, reject) => {
            director.loadScene('LobbyScene', (error) => {
                if (error) {
                    reject(error);
                    return;
                }
                resolve();
            });
        });

        const lobbyScene = director.getScene()?.getComponentInChildren(LobbyScene) ?? null;
        if (!lobbyScene) {
            throw new Error('LobbyScene component not found after formal GeneralDetail entry preview load');
        }

        const isReady = await lobbyScene.waitForReady(10000);
        if (!isReady) {
            throw new Error('[LoadingScene] LobbyScene not ready within 10s (formal GeneralDetail entry route)');
        }

        await lobbyScene.previewGeneralDetailEntrySmoke(source, this.previewVariant || 'zhang-fei');
        await lobbyScene.waitForCharacterDs3VisualReady(this.previewVariant || 'zhang-fei');
        await this._delay(180);
        this._setCaptureState('ready', 'character-ds3-main');
    }

    private async _previewBattleScene(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LoadingScene] Preview target -> BattleScene.scene');
        // PROG-2-9710: preview skips lobby, load i18n first (else labels show keys)
        await prepareBattleGlobals();
        services().scene.setNextScene('BattleScene', this._resolvePreviewBattleParams());
        await new Promise<void>((resolve, reject) => {
            director.loadScene('BattleScene', (error) => {
                if (error) {
                    reject(error);
                    return;
                }
                resolve();
            });
        });
    }

    private async _previewGeneralDetailOverview(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LoadingScene] Preview target -> LobbyScene GeneralDetailOverview smoke route');
        await this._previewGeneralDetailByTab('Overview');
    }

    private async _previewGeneralDetailSkills(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LoadingScene] Preview target -> LobbyScene GeneralDetailSkills smoke route');
        await this._previewGeneralDetailByTab('Skills');
    }

    private async _previewGeneralDetailStats(): Promise<void> {
        await this._previewGeneralDetailByTab('Stats');
    }

    private async _previewGeneralDetailBloodline(): Promise<void> {
        await this._previewGeneralDetailByTab('Bloodline');
    }

    private async _previewGeneralDetailBasics(): Promise<void> {
        await this._previewGeneralDetailByTab('Basics');
    }

    private async _previewGeneralDetailAptitude(): Promise<void> {
        await this._previewGeneralDetailByTab('Aptitude');
    }

    private async _previewGeneralList(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LoadingScene] Preview target -> LobbyScene GeneralList smoke route');

        await new Promise<void>((resolve, reject) => {
            director.loadScene('LobbyScene', (error) => {
                if (error) {
                    reject(error);
                    return;
                }
                resolve();
            });
        });

        const lobbyScene = director.getScene()?.getComponentInChildren(LobbyScene) ?? null;
        if (!lobbyScene) {
            throw new Error('LobbyScene component not found after preview load');
        }

        const isReady = await lobbyScene.waitForReady(10000);
        if (!isReady) {
            throw new Error('[LoadingScene] LobbyScene not ready within 10s (generals not loaded)');
        }

        await lobbyScene.previewGeneralListSmoke();
        await this._delay(180);
        this._fitPreviewHostToViewport();
        await this._delay(80);
        this._fitPreviewHostToViewport();
    }

    private async _previewGachaFromLobby(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LoadingScene] Preview target -> LobbyScene GachaMain smoke route');

        await new Promise<void>((resolve, reject) => {
            director.loadScene('LobbyScene', (error) => {
                if (error) {
                    reject(error);
                    return;
                }
                resolve();
            });
        });

        const lobbyScene = director.getScene()?.getComponentInChildren(LobbyScene) ?? null;
        if (!lobbyScene) {
            throw new Error('LobbyScene component not found after preview load');
        }

        const isReady = await lobbyScene.waitForReady(10000);
        if (!isReady) {
            throw new Error('[LoadingScene] LobbyScene not ready within 10s (gacha hosts not loaded)');
        }

        await lobbyScene.previewGachaMainSmoke();
        await this._delay(180);
        this._fitPreviewHostToViewport();
        await this._delay(80);
        this._fitPreviewHostToViewport();
    }

    private async _previewGeneralListNpcDialogueDev(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LoadingScene] Preview target -> LobbyScene GeneralList NPC dialogue dev route', {
            previewVariant: this.previewVariant,
        });

        await new Promise<void>((resolve, reject) => {
            director.loadScene('LobbyScene', (error) => {
                if (error) {
                    reject(error);
                    return;
                }
                resolve();
            });
        });

        const lobbyScene = director.getScene()?.getComponentInChildren(LobbyScene) ?? null;
        if (!lobbyScene) {
            throw new Error('LobbyScene component not found after NPC dialogue preview load');
        }

        const isReady = await lobbyScene.waitForReady(10000);
        if (!isReady) {
            throw new Error('[LoadingScene] LobbyScene not ready within 10s (NPC dialogue route)');
        }

        await lobbyScene.previewGeneralListNpcDialogueSmoke(this.previewVariant || 'zhang-fei');
        await this._delay(180);
        this._fitPreviewHostToViewport();
        await this._delay(80);
        this._fitPreviewHostToViewport();
    }

    private async _previewEliteTroopCodex(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LoadingScene] Preview target -> LobbyScene EliteTroopCodex smoke route');

        await new Promise<void>((resolve, reject) => {
            director.loadScene('LobbyScene', (error) => {
                if (error) {
                    reject(error);
                    return;
                }
                resolve();
            });
        });

        const lobbyScene = director.getScene()?.getComponentInChildren(LobbyScene) ?? null;
        if (!lobbyScene) {
            throw new Error('LobbyScene component not found after preview load');
        }

        const isReady = await lobbyScene.waitForReady(10000);
        if (!isReady) {
            throw new Error('[LoadingScene] LobbyScene not ready within 10s (EliteTroopCodex data not loaded)');
        }

        await lobbyScene.onClickEliteTroopCodexSmoke(this.previewVariant);
        await this._waitForEliteTroopCodexVisualReady();
        await this._delay(180);

        this._setCaptureState('ready', 'elite-troop-codex-screen');
    }

    private async _previewLobbyMissionDetailDialog(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LoadingScene] Preview target -> LobbyScene LobbyMissionDetailDialog smoke route');

        await new Promise<void>((resolve, reject) => {
            director.loadScene('LobbyScene', (error) => {
                if (error) {
                    reject(error);
                    return;
                }
                resolve();
            });
        });

        const lobbyScene = director.getScene()?.getComponentInChildren(LobbyScene) ?? null;
        if (!lobbyScene) {
            throw new Error('LobbyScene component not found after preview load');
        }

        const isReady = await lobbyScene.waitForReady(10000);
        if (!isReady) {
            throw new Error('[LoadingScene] LobbyScene not ready within 10s (mission dialog data not loaded)');
        }

        await lobbyScene.previewMissionDetailSmoke(this.previewVariant);
        await this._waitForLobbyMissionDetailDialogVisualReady(this.previewVariant);
        await this._delay(180);
    }

    private async _previewRivalDiplomacy(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LoadingScene] Preview target -> LobbyScene rival-diplomacy-screen');

        await new Promise<void>((resolve, reject) => {
            director.loadScene('LobbyScene', (error) => {
                if (error) {
                    reject(error);
                    return;
                }
                resolve();
            });
        });

        const lobbyScene = director.getScene()?.getComponentInChildren(LobbyScene) ?? null;
        if (!lobbyScene) {
            throw new Error('LobbyScene component not found after preview load');
        }
        if (!(await lobbyScene.waitForReady(10000))) {
            throw new Error('[LoadingScene] LobbyScene not ready within 10s (rival diplomacy not mounted)');
        }

        lobbyScene.previewRivalDiplomacy();
        await this._delay(600); // 等頭像槽圖片載入
    }

    private async _previewGeneralDetailByTab(tab: GeneralDetailPreviewTab): Promise<void> {
        const previewVariant = this.previewVariant.trim();

        await new Promise<void>((resolve, reject) => {
            director.loadScene('LobbyScene', (error) => {
                if (error) {
                    reject(error);
                    return;
                }
                resolve();
            });
        });

        const lobbyScene = director.getScene()?.getComponentInChildren(LobbyScene) ?? null;
        if (!lobbyScene) {
            throw new Error('LobbyScene component not found after preview load');
        }

        // Wait for async start() so the generals data is fully loaded before smoke routing.
        const isReady = await lobbyScene.waitForReady(10000);
        if (!isReady) {
            throw new Error('[LoadingScene] LobbyScene not ready within 10s (generals not loaded)');
        }

        switch (tab) {
        case 'Overview':
            await lobbyScene.onClickGeneralDetailOverviewSmoke(previewVariant);
            break;
        case 'Stats':
            await lobbyScene.onClickGeneralDetailStatsSmoke(previewVariant);
            break;
        case 'Bloodline':
            await lobbyScene.onClickGeneralDetailBloodlineSmoke(previewVariant);
            break;
        case 'Basics':
            await lobbyScene.onClickGeneralDetailBasicsSmoke(previewVariant);
            break;
        case 'Aptitude':
            await lobbyScene.onClickGeneralDetailAptitudeSmoke(previewVariant);
            break;
        case 'Skills':
            await lobbyScene.onClickGeneralDetailSkillsSmoke(previewVariant);
            break;
        }

        await this._waitForGeneralDetailVisualReady(tab);
        await this._delay(180);

        this._setCaptureState('ready', 'general-detail-unified-screen');
    }

    private async _waitForGeneralDetailVisualReady(tab: GeneralDetailPreviewTab): Promise<void> {
        const startedAt = Date.now();
        let lastError: Error | null = null;

        while (Date.now() - startedAt < 2500) {
            const detailPanel = director.getScene()?.getComponentInChildren(GeneralDetailComposite) ?? null;
            if (!detailPanel || !detailPanel.node.active) {
                lastError = new Error(
                    `[LoadingScene] GeneralDetail preview missing active GeneralDetailComposite; tab=${tab} active=${detailPanel?.node?.active ?? false}`,
                );
                await this._delay(120);
                continue;
            }

            try {
                if (tab === 'Skills') {
                    this._assertGeneralDetailSkillsVisualReady(detailPanel);
                } else if (tab === 'Stats') {
                    this._assertGeneralDetailStatsVisualReady(detailPanel);
                } else if (tab === 'Bloodline') {
                    this._assertGeneralDetailBloodlineVisualReady(detailPanel);
                } else if (tab === 'Basics') {
                    this._assertGeneralDetailBasicsVisualReady(detailPanel);
                } else if (tab === 'Aptitude') {
                    this._assertGeneralDetailAptitudeVisualReady(detailPanel);
                } else {
                    this._assertGeneralDetailOverviewVisualReady(detailPanel);
                }
                return;
            } catch (error) {
                lastError = error instanceof Error
                    ? error
                    : new Error(String(error));
                await this._delay(120);
            }
        }

        throw lastError ?? new Error(`[LoadingScene] GeneralDetail preview readiness timed out: tab=${tab}`);
    }

    private async _waitForLobbyMissionDetailDialogVisualReady(previewVariant: string): Promise<void> {
        const startedAt = Date.now();
        let lastError: Error | null = null;
        const highIntelVariant = this._isLobbyMissionDetailHighIntelVariant(previewVariant);

        while (Date.now() - startedAt < 2500) {
            const dialogPanel = director.getScene()?.getComponentInChildren(LobbyMissionDetailDialogComposite) ?? null;
            if (!dialogPanel || !dialogPanel.node.activeInHierarchy) {
                lastError = new Error(
                    `[LoadingScene] LobbyMissionDetailDialog preview missing active LobbyMissionDetailDialogComposite; active=${dialogPanel?.node?.active ?? false}`,
                );
                await this._delay(120);
                continue;
            }

            const root = dialogPanel.node.getChildByPath('__safeArea/LobbyMissionDetailDialogRoot')
                ?? dialogPanel.node.getChildByName('LobbyMissionDetailDialogRoot');
            if (!root || !root.activeInHierarchy) {
                lastError = new Error('[LoadingScene] LobbyMissionDetailDialog preview missing LobbyMissionDetailDialogRoot');
                await this._delay(120);
                continue;
            }

            try {
                this._requireMissionDetailNonEmptyLabel(root, 'DialogCard/HeaderBar/HeaderTitleGroup/DialogTitleLabel');
                this._requireMissionDetailNonEmptyLabel(root, 'DialogCard/Body/ColLeft/OverviewPanel/MissionTitleLabel');
                this._requireMissionDetailNonEmptyLabel(root, 'DialogCard/Body/ColLeft/IntelPanel/IntelBodyLabel');
                this._requireMissionDetailNonEmptyLabel(root, 'DialogCard/Body/ColRight/RewardPanel/RewardRow/BaseRewardCard/RewardBaseLabel');
                this._requireMissionDetailNonEmptyLabel(root, 'DialogCard/Body/ColRight/RewardPanel/RewardRow/PerfectRewardCard/RewardPerfectLabel');
                this._requireMissionDetailNode(root, 'DialogCard/FooterBar/AiDelegateRow/AiDelegateHintLabel');
                this._requireMissionDetailNode(root, 'DialogCard/Body/ColRight/AssignmentPanel/GeneralSelectButton');

                const fogMask = root.getChildByPath('DialogCard/Body/ColLeft/IntelPanel/IntelFogMask');
                if (!fogMask) {
                    throw new Error('[LoadingScene] LobbyMissionDetailDialog preview missing IntelFogMask');
                }
                if (highIntelVariant && fogMask.activeInHierarchy) {
                    throw new Error('[LoadingScene] LobbyMissionDetailDialog preview should hide IntelFogMask in 100% intel mode');
                }
                if (!highIntelVariant && !fogMask.activeInHierarchy) {
                    throw new Error('[LoadingScene] LobbyMissionDetailDialog preview should show IntelFogMask in partial intel mode');
                }

                return;
            } catch (error) {
                lastError = error instanceof Error
                    ? error
                    : new Error(String(error));
                await this._delay(120);
            }
        }

        throw lastError ?? new Error('[LoadingScene] LobbyMissionDetailDialog preview readiness timed out');
    }

    private _requireMissionDetailNode(root: Node, path: string): Node {
        const node = root.getChildByPath(path);
        if (!node || !node.activeInHierarchy) {
            throw new Error(`[LoadingScene] LobbyMissionDetailDialog preview missing active node: ${path}`);
        }
        return node;
    }

    private _requireMissionDetailNonEmptyLabel(root: Node, path: string): void {
        const node = this._requireMissionDetailNode(root, path);
        const label = node.getComponent(Label);
        if (!label || !label.string.trim()) {
            throw new Error(`[LoadingScene] LobbyMissionDetailDialog preview missing label content: ${path}`);
        }
    }

    private _isLobbyMissionDetailHighIntelVariant(previewVariant: string): boolean {
        const requested = previewVariant.trim().toLowerCase();
        if (!requested) {
            return false;
        }

        const normalized = requested.replace(/[\s_-]/g, '');
        return requested === 'domestic'
            || requested === 'revealed'
            || requested === 'full'
            || requested === '100'
            || requested === '100%'
            || requested === 'smoke-domestic-revealed'
            || normalized === '100';
    }

    private async _waitForEliteTroopCodexVisualReady(): Promise<void> {
        const startedAt = Date.now();
        let lastError: Error | null = null;

        while (Date.now() - startedAt < 2500) {
            const codexPanel = director.getScene()?.getComponentInChildren(EliteTroopCodexComposite) ?? null;
            if (!codexPanel || !codexPanel.node.activeInHierarchy) {
                lastError = new Error(
                    `[LoadingScene] EliteTroopCodex preview missing active EliteTroopCodexComposite; active=${codexPanel?.node?.active ?? false}`,
                );
                await this._delay(120);
                continue;
            }

            const root = codexPanel.node.getChildByPath('__safeArea/EliteTroopCodexRoot')
                ?? codexPanel.node.getChildByName('EliteTroopCodexRoot');
            if (!root || !root.activeInHierarchy) {
                lastError = new Error('[LoadingScene] EliteTroopCodex preview missing EliteTroopCodexRoot');
                await this._delay(120);
                continue;
            }

            try {
                this._requireNonEmptyLabel(root, 'HeaderRow/CodexTitle');
                this._requireNonEmptyLabel(root, 'HeaderRow/CodexSubtitle');
                this._requireActiveNode(root, 'RightDetailPanel/DetailContent/SelectedTroopBannerShell/SelectedTroopBannerArt');
                this._requireActiveNode(root, 'RightDetailPanel/DetailContent/SelectedTroopCrestShell/SelectedTroopCrestArt');

                const bannerArt = root.getChildByPath('RightDetailPanel/DetailContent/SelectedTroopBannerShell/SelectedTroopBannerArt')?.getComponent(Sprite);
                const crestArt = root.getChildByPath('RightDetailPanel/DetailContent/SelectedTroopCrestShell/SelectedTroopCrestArt')?.getComponent(Sprite);
                if (!bannerArt?.spriteFrame) {
                    throw new Error('[LoadingScene] EliteTroopCodex preview missing banner spriteFrame');
                }
                if (!crestArt?.spriteFrame) {
                    throw new Error('[LoadingScene] EliteTroopCodex preview missing crest spriteFrame');
                }

                const listContent = root.getChildByPath('CenterGridPanel/TroopList/view/Content');
                if (!listContent || !listContent.activeInHierarchy || listContent.children.length < 34) {
                    throw new Error(
                        `[LoadingScene] EliteTroopCodex preview list not ready: childCount=${listContent?.children.length ?? 0}`,
                    );
                }

                const firstRow = listContent.children[0];
                if (!firstRow) {
                    throw new Error('[LoadingScene] EliteTroopCodex preview missing first row');
                }
                const firstRowArt = firstRow.getChildByPath('CardArtShell/CardArt')?.getComponent(Sprite);
                if (!firstRowArt?.spriteFrame) {
                    throw new Error('[LoadingScene] EliteTroopCodex preview missing first row spriteFrame');
                }

                return;
            } catch (error) {
                lastError = error instanceof Error
                    ? error
                    : new Error(String(error));
                await this._delay(120);
            }
        }

        throw lastError ?? new Error('[LoadingScene] EliteTroopCodex preview readiness timed out');
    }

    private async _previewSpiritTallyDetail(): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LoadingScene] Preview target -> spirit-tally-detail-screen');
        await this._previewHost?.showScreen('spirit-tally-detail-screen');
        const previewState = await this._loadSpiritTallyDetailPreviewState();
        if (previewState && this._previewHost?.binder) {
            applyUIPreviewBinderState(this._previewHost.binder, previewState);
        }
        await this._delay(180);
    }

    private _toPreviewText(value: unknown): string {
        if (typeof value === 'string') {
            return value;
        }
        if (typeof value === 'number') {
            return String(value);
        }
        return '';
    }

    private async _loadSpiritTallyDetailPreviewState(): Promise<UIPreviewBinderState | null> {
        try {
            const generals = await services().resource.loadJson<GeneralConfig[]>('data/generals', { tags: ['LoadingScenePreview'] });
            const smokeGeneral = this._resolvePreviewGeneral(generals, this.previewVariant);
            if (!smokeGeneral) {
                return null;
            }

            const rarityTier = smokeGeneral.rarityTier ?? 'rare';

            return {
                texts: {
                    HeroName: smokeGeneral.name || '\u5c07\u9b42\u540d\u9304',
                    TallyTitle: smokeGeneral.title || smokeGeneral.awakeningTitle || '\u5c07\u9b42\u547d\u93e1',
                    SpiritRank: getUIRarityMarkLabel(rarityTier),
                },
                rarityDocks: [
                    {
                        tier: rarityTier,
                        binding: {
                            dockNodeName: 'SpiritRankDock',
                            underlayNodeName: 'SpiritRankUnderlay',
                            badgeNodeName: 'SpiritRankBadge',
                            labelNodeName: 'SpiritRank',
                        },
                    },
                ],
            };
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LoadingScene] 載入 SpiritTallyDetail preview state 失敗', error);
            return null;
        }
    }

    private _resolvePreviewGeneral(generals: GeneralConfig[], previewVariant: string): GeneralConfig | null {
        const requested = previewVariant.trim().toLowerCase();
        let preferredId: string | null = null;

        if (requested === 'zhen-ji' || requested === 'zhenji' || requested === 'smoke-zhen-ji') {
            preferredId = 'zhen-ji';
        } else if (requested === 'zhao-yun' || requested === 'zhaoyun') {
            preferredId = 'zhao-yun';
        } else if (requested === 'zhang-fei' || requested === 'zhangfei' || requested === 'smoke-zhang-fei') {
            preferredId = 'zhang-fei';
        } else if (requested && requested !== 'default') {
            preferredId = requested;
        }

        return (preferredId ? generals.find((item) => item.id === preferredId) : null)
            ?? generals[0]
            ?? null;
    }

    private _assertGeneralDetailOverviewVisualReady(detailPanel: GeneralDetailComposite): void {
        // DS3 cutover (2026-04-28)：DS3 layout 沒有 GeneralDetailRoot 等 unified-only 節點，
        // 偵測到 DS3 layout 已掛載即視為「ready」（chrome wiring 仍待 ChildPanel 補齊）。
        const ds3Root = detailPanel.node.getChildByName('CharacterDs3Main');
        if (ds3Root && ds3Root.activeInHierarchy) {
            return;
        }

        const root = detailPanel.node.getChildByPath('__safeArea/GeneralDetailRoot')
            ?? detailPanel.node.getChildByName('GeneralDetailRoot');
        if (!root) {
            throw new Error('[LoadingScene] GeneralDetailOverview preview missing GeneralDetailRoot');
        }

        const overviewSlot = root.getChildByName('OverviewSlot')
            ?? root.getChildByPath('RightContentArea/OverviewSlot');
        const overviewContent = overviewSlot?.activeInHierarchy
            ? overviewSlot.getChildByName('OverviewTabContent')
            : null;

        if (!overviewContent?.activeInHierarchy) {
            throw new Error('[LoadingScene] GeneralDetailOverview preview missing active OverviewSlot/OverviewTabContent');
        }

        this._requireNonEmptyLabel(overviewContent, 'HeaderRow/NameTitleColumn/NameTitleRow/NameLabel');
        this._requireActiveNode(overviewContent, 'OverviewSummaryModules/CoreStatsCard');
        this._requireActiveNode(overviewContent, 'BloodlineOverviewModules');
        this._assertGeneralDetailOverviewPortraitReady(root);
    }

    private _requireActiveNode(root: Node, path: string): Node {
        const node = root.getChildByPath(path);
        if (!node || !node.activeInHierarchy) {
            throw new Error(`[LoadingScene] GeneralDetailOverview preview missing active node: ${path}`);
        }
        return node;
    }

    private _requireNonEmptyLabel(root: Node, path: string): void {
        const node = this._requireActiveNode(root, path);
        const label = node.getComponent(Label);
        if (!label || !label.string.trim()) {
            throw new Error(`[LoadingScene] GeneralDetailOverview preview missing label content: ${path}`);
        }
    }

    private _assertGeneralDetailOverviewPortraitReady(root: Node): void {
        const portraitNode = this._requireActiveNode(root, 'PortraitImage');
        const sprite = portraitNode.getComponent(Sprite);
        if (!sprite?.spriteFrame) {
            throw new Error('[LoadingScene] GeneralDetailOverview preview missing portrait spriteFrame: PortraitImage');
        }

        const portraitArtwork = root.getChildByPath('PortraitArtworkOverlayHost/PortraitArtworkCarrier/PortraitArtwork')
            ?? root.getChildByPath('PortraitImage/PortraitArtworkCarrier/PortraitArtwork');
        if (!portraitArtwork || !portraitArtwork.activeInHierarchy) {
            throw new Error('[LoadingScene] GeneralDetailOverview preview missing active PortraitArtwork child: PortraitArtworkOverlayHost/PortraitArtworkCarrier/PortraitArtwork');
        }

        const portraitArtworkSprite = portraitArtwork.getComponent(Sprite);
        if (!portraitArtworkSprite?.spriteFrame) {
            throw new Error('[LoadingScene] GeneralDetailOverview preview missing portrait artwork spriteFrame: PortraitArtwork');
        }

        const opacity = portraitNode.getComponent(UIOpacity);
        if (opacity && opacity.opacity <= 0) {
            throw new Error('[LoadingScene] GeneralDetailOverview preview portrait opacity is zero: PortraitImage');
        }

        const transform = portraitNode.getComponent(UITransform);
        if (!transform || transform.width < 64 || transform.height < 64) {
            throw new Error(
                `[LoadingScene] GeneralDetailOverview preview portrait collapsed: PortraitImage size=${transform?.width ?? 'null'}x${transform?.height ?? 'null'}`,
            );
        }
    }

    private _assertGeneralDetailSkillsVisualReady(detailPanel: GeneralDetailComposite): void {
        if (this._isGeneralDetailDs3TabReady(detailPanel, 'Tactics')) {
            return;
        }

        const root = detailPanel.node.getChildByPath('__safeArea/GeneralDetailRoot')
            ?? detailPanel.node.getChildByName('GeneralDetailRoot');
        if (!root) {
            throw new Error('[LoadingScene] GeneralDetailSkills preview missing GeneralDetailRoot');
        }

        this._requireActiveDescendant(root, 'PrimarySkillCard');
        this._requireNonEmptyDescendantLabel(root, 'PrimarySkillValue');
        this._requireActiveDescendant(root, 'LearnedSkillsCard');
        this._requireNonEmptyDescendantLabel(root, 'LearnedSkillsValue');
        this._requireActiveDescendant(root, 'LockedSkillsCard');
        this._requireNonEmptyDescendantLabel(root, 'LockedSkillsValue');
        this._requireNonEmptyDescendantLabel(root, 'SkillNoteValue');
    }

    private _assertGeneralDetailStatsVisualReady(detailPanel: GeneralDetailComposite): void {
        if (this._isGeneralDetailDs3TabReady(detailPanel, 'Stats')) {
            return;
        }

        const root = detailPanel.node.getChildByPath('__safeArea/GeneralDetailRoot')
            ?? detailPanel.node.getChildByName('GeneralDetailRoot');
        if (!root) {
            throw new Error('[LoadingScene] GeneralDetailStats preview missing GeneralDetailRoot');
        }

        const readyTab = (detailPanel.node as Node & { __generalDetailReadyTab?: string }).__generalDetailReadyTab;
        if (readyTab !== 'Stats') {
            throw new Error(`[LoadingScene] GeneralDetail preview not ready for Stats: ${readyTab ?? 'null'}`);
        }
    }

    private _assertGeneralDetailBloodlineVisualReady(detailPanel: GeneralDetailComposite): void {
        if (this._isGeneralDetailDs3TabReady(detailPanel, 'Bloodline')) {
            return;
        }

        const root = detailPanel.node.getChildByPath('__safeArea/GeneralDetailRoot')
            ?? detailPanel.node.getChildByName('GeneralDetailRoot');
        if (!root) {
            throw new Error('[LoadingScene] GeneralDetailBloodline preview missing GeneralDetailRoot');
        }

        this._requireActiveDescendant(root, 'BloodlineSummaryCard');
        this._requireNonEmptyDescendantLabel(root, 'EpRatingValue');
        this._requireNonEmptyDescendantLabel(root, 'AwakeningValue');
        this._requireActiveDescendant(root, 'AncestorTree');
    }

    private _assertGeneralDetailBasicsVisualReady(detailPanel: GeneralDetailComposite): void {
        if (this._isGeneralDetailDs3TabReady(detailPanel, 'Equip')) {
            return;
        }

        const root = detailPanel.node.getChildByPath('__safeArea/GeneralDetailRoot')
            ?? detailPanel.node.getChildByName('GeneralDetailRoot');
        if (!root) {
            throw new Error('[LoadingScene] GeneralDetailBasics preview missing GeneralDetailRoot');
        }

        this._requireNonEmptyDescendantLabel(root, 'UidValue');
        this._requireNonEmptyDescendantLabel(root, 'NameValue');
        this._requireNonEmptyDescendantLabel(root, 'RoleValue');
        this._requireNonEmptyDescendantLabel(root, 'SourceValue');
    }

    private _assertGeneralDetailAptitudeVisualReady(detailPanel: GeneralDetailComposite): void {
        if (this._isGeneralDetailDs3TabReady(detailPanel, 'Aptitude')) {
            return;
        }

        const root = detailPanel.node.getChildByPath('__safeArea/GeneralDetailRoot')
            ?? detailPanel.node.getChildByName('GeneralDetailRoot');
        if (!root) {
            throw new Error('[LoadingScene] GeneralDetailAptitude preview missing GeneralDetailRoot');
        }

        this._requireActiveDescendant(root, 'TroopCard');
        this._requireNonEmptyDescendantLabel(root, 'TroopValue');
        this._requireNonEmptyDescendantLabel(root, 'PreferredTerrainValue');
        this._requireNonEmptyDescendantLabel(root, 'TerrainBonusValue');
    }

    private _isGeneralDetailDs3TabReady(detailPanel: GeneralDetailComposite, expectedTab: 'Overview' | 'Stats' | 'Tactics' | 'Bloodline' | 'Equip' | 'Aptitude'): boolean {
        const ds3Root = detailPanel.node.getChildByName('CharacterDs3Main');
        if (!ds3Root || !ds3Root.activeInHierarchy) {
            return false;
        }

        const readyTab = (detailPanel.node as Node & { __generalDetailReadyTab?: string }).__generalDetailReadyTab;
        return readyTab === expectedTab;
    }

    private _requireActiveDescendant(root: Node, nodeName: string): Node {
        const node = this._findActiveDescendantByName(root, nodeName)
            ?? this._findDescendantByName(root, nodeName);
        if (!node || !node.activeInHierarchy) {
            throw new Error(`[LoadingScene] GeneralDetail preview missing active descendant: ${nodeName}`);
        }
        return node;
    }

    private _requireNonEmptyDescendantLabel(root: Node, nodeName: string): void {
        const node = this._requireActiveDescendant(root, nodeName);
        const label = node.getComponent(Label);
        if (!label || !label.string.trim()) {
            throw new Error(`[LoadingScene] GeneralDetail preview missing label content: ${nodeName}`);
        }
    }

    private _findDescendantByName(root: Node, nodeName: string): Node | null {
        if (root.name === nodeName) {
            return root;
        }

        for (const child of root.children) {
            const match = this._findDescendantByName(child, nodeName);
            if (match) {
                return match;
            }
        }

        return null;
    }

    private _findActiveDescendantByName(root: Node, nodeName: string): Node | null {
        if (root.name === nodeName && root.activeInHierarchy) {
            return root;
        }

        for (const child of root.children) {
            const match = this._findActiveDescendantByName(child, nodeName);
            if (match) {
                return match;
            }
        }

        return null;
    }

    private _delay(ms: number): Promise<void> {
        return new Promise((resolve) => {
            setTimeout(resolve, ms);
        });
    }

    /** BML-05: bloodline mirror loading carousel; on failure keep the plain background. */
    private async _mountBloodlineMirrorLoading(root: Node): Promise<void> {
        let hostNode: Node | null = null;
        try {
            hostNode = new Node('BloodlineMirrorLoadingHost');
            hostNode.active = false;
            hostNode.layer = root.layer;
            root.addChild(hostNode);
            hostNode.addComponent(UITransform).setContentSize(1920, 1080);
            const widget = hostNode.addComponent(Widget);
            widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
            widget.top = widget.bottom = widget.left = widget.right = 0;

            const host = hostNode.addComponent(UIScreenPreviewHost);
            await host.showScreen(BLOODLINE_MIRROR_LOADING_SCREEN_ID);
            if (!this.isValid || !host.binder) return;
            startMirrorAmbientMotion(host);

            const [content, all] = await Promise.all([
                services().resource.loadJson<BloodlineMirrorStatesContent>(BLOODLINE_MIRROR_STATES_PATH, { tags: ['BloodlineMirrorLoading'] }),
                services().resource.loadJson<GeneralConfig[]>('data/generals', { tags: ['BloodlineMirrorLoading'] }),
            ]);
            const withArt = (general: { id: string }): boolean => hasMirrorArt(general.id);
            const entries = buildMirrorLoadingRotation(PlayerRosterService.getAll().filter(withArt), (all ?? []).filter(withArt));
            const carousel = await MirrorLoadingCarousel.create(() => host.binder, content, entries);
            const first = carousel.next();
            if (!this.isValid || !first) { hostNode.destroy(); return; }
            this._mirrorLoadingHost = host;
            this._mirrorLoadingShown = first;
            this._refreshSceneLoadingProgress();
            hostNode.active = true;
            // rotation rebuilds the screen (new nodes, default state): re-apply everything on the new binder
            host.onOrientationRebuilt = () => {
                carousel.refresh();
                this._refreshSceneLoadingProgress();
                this._onMirrorLoadingResize();
            };
            view.on('canvas-resize', this._onMirrorLoadingResize, this);
            // the page shows its own progress text; keep the shared web overlay as a corner bar
            SceneLoadProgress.minimize();
            // layout and art (non-blocking) on the current binder
            this._onMirrorLoadingResize();
            host.schedule(() => {
                const entry = carousel.next();
                if (entry) {
                    this._mirrorLoadingShown = entry;
                    const binder = host.binder;
                    if (binder) void applyMirrorLoadingPortrait(binder, entry.id, entry.owned);
                }
                this._refreshSceneLoadingProgress();
            }, MIRROR_LOADING_ROTATION.intervalSec);
        } catch (error) {
            hostNode?.destroy();
            UCUFLogger.warn(LogCategory.LIFECYCLE, '[LoadingScene] bloodline mirror loading mount failed', error);
        }
    }

    /** Rotation or orientation change: re-fit the page layout, background and hero; no-op once the page is gone */
    private _onMirrorLoadingResize = (): void => {
        const binder = this._mirrorLoadingHost?.binder;
        if (!binder || !this.isValid) return;
        applyMirrorTransitionLayout(binder);
        void applyMirrorLoadingBackground(binder);
        const shown = this._mirrorLoadingShown;
        if (shown) void applyMirrorLoadingPortrait(binder, shown.id, shown.owned);
    };

    private _detachMirrorLoadingResize(): void {
        view.off('canvas-resize', this._onMirrorLoadingResize, this);
        if (this._mirrorLoadingHost) this._mirrorLoadingHost.onOrientationRebuilt = null;
    }

    private _refreshSceneLoadingProgress(): void {
        const binder = this._mirrorLoadingHost?.binder;
        binder?.setTexts({ ProgressLabel: this._loadingProgressText });
        if (binder) applyMirrorUnownedStyle(binder);
        // 載入只顯示真進度，隱藏展示佔位。
        // keep PublicHero (portrait) visible; hide veil and state icon
        binder?.setActives({ PrimaryActionButton: false, SpiritHero: false,
            SigilField: false, MirrorGate: false, VesselCore: false, CrestBadge: false,
            StoryStrip: false, StoryRail: false, UnownedVeil: false, StateBadgeIcon: false });
        const hint = this._resolveRootNode().getChildByName('LoadingHintLabel')?.getComponent(Label);
        if (hint) hint.string = this._loadingProgressText;
    }

    private async _startTransition() {
        const target = services().scene.getTargetScene();
        if (!target.name) return;

        UCUFLogger.info(LogCategory.LIFECYCLE, `[LoadingScene] 開始預載入 ${target.name}...`);

        if (sys.isNative) {
            // @ts-ignore
            if (typeof garbageCollect === 'function') garbageCollect();
        }

        // PROG-2-12337: load locale strings in parallel with scene preload; wait <=3s, never block entry
        const localeReady = preloadLocaleBeforeScene(services().i18n, I18N_PRELOAD_TIMEOUT_MS, (m, e) => UCUFLogger.warn(LogCategory.LIFECYCLE, m, e));

        // 預載入目標場景
        director.preloadScene(target.name, (completedCount, totalCount) => {
            SceneLoadProgress.report(completedCount, totalCount);
            this._loadingProgressText = sceneLoadingProgressText(completedCount, totalCount);
            this._refreshSceneLoadingProgress();
        }, async (error) => {
            if (error) {
                SceneLoadProgress.fail();
                UCUFLogger.error(LogCategory.LIFECYCLE, `[LoadingScene] 載入場景 ${target.name}失敗:`, error);
                return;
            }

            // 場景切換由 Cocos director 負責資源生命週期；
            // 舊場景在 loadScene 後自然 unload，不需要手動 releaseAll。

            // PROG-2-12370: wait for locale FIRST, then release bg and loadScene in the same tick.
            // (awaiting between decRef and loadScene let the bg node render with a freed texture.)
            // Guard test: tests/LoadingSceneReleaseOrder.test.ts
            await localeReady;

            // Release the bg: detach from Sprite first, then decRef.
            if (this._bgSpriteFrame) {
                const bgSprite = this._bgNode?.isValid ? this._bgNode.getComponent(Sprite) : null;
                if (bgSprite) bgSprite.spriteFrame = null;
                this._bgSpriteFrame.decRef();
                this._bgSpriteFrame = null;
            }
            // release mirror loading art (sync, before loadScene)
            this._detachMirrorLoadingResize();
            releaseMirrorLoadingArt(this._mirrorLoadingHost?.binder);

            // No await allowed between decRef and loadScene.
            director.loadScene(target.name, (error: Error | null) => {
                if (!error) return;
                SceneLoadProgress.fail();
                // loadScene failed: bg already released, reload it so the screen is not blank.
                if (this.isValid) this._loadBackground();
            });
        });
    }
}
