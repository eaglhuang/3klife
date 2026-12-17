// @spec-source docs/cross-reference-index.md
import {
    _decorator,
    Button,
    Color,
    EventKeyboard,
    Input,
    input,
    KeyCode,
    Label,
    Layout,
    Node,
    Tween,
    UIOpacity,
    UITransform,
    Vec3,
    tween,
} from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { CompositePanel } from '../core/CompositePanel';
import { UIContentBinder, type ContentContractSchema } from '../core/UIContentBinder';
import type { ContentContractRef } from '../core/UISpecTypes';
import type { UITemplateBinder } from '../core/UITemplateBinder';
import { SolidBackground } from './SolidBackground';
import type { ThemeService } from '../core/ThemeService';

const { ccclass } = _decorator;

const SCREEN_ID = 'lobby-mission-detail-dialog-screen';
const CONTENT_PATH = 'ui-spec/content/lobby-mission-detail-dialog-states-v1';
import { detailActionBlockedText, missionText, resolveDetailActionStates, type MissionTr } from '../core/HallDetailActionStates';
import { MISSION_COST_SHORT_MARKER } from '../mission/MissionDetailPresenter';
import { GUIDE_NAME_KEY, guideText } from '../../core/systems/GuideName';
import { personalityTypeOf } from '../../core/mind/MindRules';
import { MISSION_BLOCK_TEXT } from '../../core/mission/MissionTypes';
import type { MissionDetailContext } from '../mission/MissionDetailModel';
import { MissionDetailScreen } from '../mission/MissionDetailScreen';
import { applyIntelConfirmChoice, IntelConfirmChoice, resolveExecutePress } from '../core/HallExecuteConfirm';

const CONTENT_TAG = 'LobbyMissionDetailDialog';
const DEFAULT_STATE_KEY = 'smoke-military-partial';
const DIALOG_ENTER_SCALE = 0.96;
const ROW_HEIGHT = 44;
const ROW_SPACING = 8;
const ROW_PADDING = 12;
const DROPDOWN_TITLE_HEIGHT = 28;
const DROPDOWN_TITLE_GAP = 10;

export type LobbyMissionActionKey = 're-scout' | 'execute' | 'wait' | 'assign';

/** 按鈕副標節點 id（單屏版面，doc_spec_1342 §4） */
const ACTION_SUBTITLE_IDS: Record<LobbyMissionActionKey, string> = {
    're-scout': 'btnScoutSub',
    execute: 'btnExecuteSub',
    wait: 'btnWaitSub',
    assign: 'btnAssignSub',
};
/** 再探耗糧（doc_spec_1178 §6）；只用於副標顯示，實際扣款仍由任務流程決定 */
const SCOUT_FOOD_COST = 50;
const ACTION_BUTTON_IDS: Record<LobbyMissionActionKey, string> = {
    're-scout': 'btnScout',
    execute: 'btnExecute',
    wait: 'btnWait',
    assign: 'btnAssign',
};

const CONTRACT: ContentContractRef = {
    schemaId: 'lobby-mission-detail-dialog-content',
    familyId: 'lobby-mission-detail-dialog',
    requiredFields: [
        'missionTypeLabel',
        'missionTitle',
        'missionBrief',
        'intelRevealPercent',
        'intelBody',
        'intelFogVisible',
        'intelHintLabel',
        'envScoutTerrainLine',
        'envScoutWeatherLine',
        'selectedGeneralLabel',
        'generalSelectHintLabel',
        'costFoodValueLabel',
        'costTroopValueLabel',
        'costFundNameLabel',
        'costFundValueLabel',
        'costTimeValueLabel',
        'rewardBaseLabel',
        'rewardPerfectLabel',
        'aiDelegateHintLabel',
    ],
};

export interface MissionGeneralOption {
    id: string;
    label: string;
    volunteer?: boolean;
    /** 不可選的原因（例如「出任務中」）；有值時列為灰色、顯示原因、點了沒有反應 */
    blockedText?: string;
    /** 可派者的記憶提示（例「曾 3 次勝任軍事」），顯示在名字旁 */
    memoryHint?: string;
    /** 分組：有填時下拉清單分「可派／不可派」兩組並加組標題（PROG-2-9152） */
    group?: 'available' | 'unavailable';
}

export interface LobbyMissionDetailDialogContentState {
    missionTypeLabel: string;
    missionTitle: string;
    missionBrief: string;
    intelRevealPercent: number;
    intelBody: string;
    intelFogVisible: boolean;
    intelHintLabel: string;
    /** 環境偵察：地形格數一行（PROG-2-0403） */
    envScoutTerrainLine: string;
    /** 環境偵察：天氣預報一行（PROG-2-0403） */
    envScoutWeatherLine: string;
    selectedGeneralLabel: string;
    generalSelectHintLabel: string;
    costFoodValueLabel: string;
    costFoodRatio: number;
    costTroopValueLabel: string;
    costTroopRatio: number;
    costFundNameLabel: string;
    costFundValueLabel: string;
    costFundRatio: number;
    costTimeValueLabel: string;
    costTimeRatio: number;
    rewardBaseLabel: string;
    rewardPerfectLabel: string;
    aiDelegateHintLabel: string;
    availableActions?: LobbyMissionActionKey[];
    /** 停用原因（大廳任務完整循環 §6）：有填的行動一律不可按，點了顯示這段文字（PROG-2-9130） */
    actionBlockedText?: Partial<Record<LobbyMissionActionKey, string>>;
    /** 派遣後鎖定中：情報提示列以金色顯示（PROG-2-9152） */
    locked?: boolean;
}

interface LobbyMissionDetailDialogContentFile {
    version: number;
    templateFamily: string;
    layout: string;
    defaultState: string;
    states: Record<string, LobbyMissionDetailDialogContentState>;
}

export interface LobbyMissionDetailDialogSnapshot extends LobbyMissionDetailDialogContentState {
    stateKey: string;
    selectedGeneralId: string | null;
    selectedGeneralLabel: string;
    selectedGeneralVolunteer: boolean;
    availableGenerals: MissionGeneralOption[];
}

export interface LobbyMissionDetailDialogOpenPayload {
    /** 有填就用新版任務詳情畫面，內容直接讀任務服務（PROG-2-12393）；沒填沿用舊視窗 */
    missionId?: string;
    stateKey?: string;
    previewVariant?: string;
    state?: Partial<LobbyMissionDetailDialogContentState>;
    availableGenerals?: MissionGeneralOption[];
    selectedGeneralId?: string;
    selectedGeneralLabel?: string;
    selectedGeneralVolunteer?: boolean;
    onRequestClose?: () => void;
    /** 回傳 false 代表這個行動沒成功（例如再探糧不足），執行前的「先再探」流程會因此中止（PROG-2-9128）。 */
    onActionSelected?: (action: LobbyMissionActionKey, snapshot: Pick<LobbyMissionDetailDialogSnapshot, 'selectedGeneralId'>) => void | boolean | Promise<void | boolean>;
    /** 情報未滿按執行時的「是否再探一次？」選擇（PROG-2-0460）；沒有提供時沿用直接執行。 */
    onIntelConfirmRequested?: (snapshot: LobbyMissionDetailDialogSnapshot) => Promise<IntelConfirmChoice>;
    onGeneralSelected?: (general: MissionGeneralOption, snapshot: LobbyMissionDetailDialogSnapshot) => void | Promise<void>;
}

@ccclass('LobbyMissionDetailDialogComposite')
export class LobbyMissionDetailDialogComposite extends CompositePanel {
    public onRequestClose: (() => void) | null = null;

    private readonly _contentBinder = new UIContentBinder();
    private _templateBinder: UITemplateBinder | null = null;
    private _contentSchema: ContentContractSchema | null = null;
    private _contentSource: LobbyMissionDetailDialogContentFile | null = null;
    private _isMounted = false;
    private _isVisible = false;
    /** 新版任務詳情畫面；第一次用到才建 */
    private _screen: MissionDetailScreen | null = null;
    private _stateKey = DEFAULT_STATE_KEY;
    private _currentState: LobbyMissionDetailDialogSnapshot | null = null;
    private _selectedGeneralId: string | null = null;
    private _selectedGeneralLabel = '';
    private _selectedGeneralVolunteer = false;
    private _availableGenerals: MissionGeneralOption[] = [];
    private _dropdownPanel: Node | null = null;
    private _dropdownVisible = false;
    private _scrollContent: Node | null = null;
    private _scrollContentTransform: UITransform | null = null;
    private _scrollContentLayout: Layout | null = null;
    private _scrollContentBaseHeight = 1120;
    private _dialogCard: Node | null = null;
    /** 主題服務：下拉選單與警示色取 settle.* token（結算風格家族）；取不到用預設色 */
    private _theme: ThemeService | null = null;

    /** 讀 settle.* 顏色 token（#RRGGBB）；缺值回 fallback。 */
    private _tok(key: string, fallback: Color): Color {
        const hex = this._theme?.token<string>(key);
        return hex ? new Color().fromHEX(hex) : fallback;
    }
    private _dialogCardOpacity: UIOpacity | null = null;
    private _actionButtons: Record<LobbyMissionActionKey, Button | null> = {
        're-scout': null,
        execute: null,
        wait: null,
        assign: null,
    };
    private _onActionSelected: LobbyMissionDetailDialogOpenPayload['onActionSelected'] | null = null;
    private _onIntelConfirmRequested: LobbyMissionDetailDialogOpenPayload['onIntelConfirmRequested'] | null = null;
    private _onGeneralSelected: LobbyMissionDetailDialogOpenPayload['onGeneralSelected'] | null = null;

    protected onLoad(): void {
        services().initialize(this.node);
        input.on(Input.EventType.KEY_DOWN, this._onKeyDown, this);
    }

    protected onDestroy(): void {
        input.off(Input.EventType.KEY_DOWN, this._onKeyDown, this);
        this._screen?.destroy();
        this._screen = null;
        this.unmount();
        this._isMounted = false;
        this._templateBinder = null;
        this._contentSchema = null;
        this._contentSource = null;
    }

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        this._templateBinder = binder;
        this._dialogCard = binder.getNode('DialogCard');
        this._dialogCardOpacity = this._dialogCard?.getComponent(UIOpacity) ?? this._dialogCard?.addComponent(UIOpacity) ?? null;
        // 單屏版面（doc_spec_1342）沒有捲動區；下拉選單改浮在對話框上，不再撐高內容
        this._scrollContent = this._dialogCard;
        this._scrollContentTransform = null;
        this._scrollContentLayout = null;
        this._actionButtons['re-scout'] = binder.getButton('btnScout');
        this._actionButtons.execute = binder.getButton('btnExecute');
        this._actionButtons.wait = binder.getButton('btnWait');
        this._actionButtons.assign = binder.getButton('btnAssign');
        this._bindStaticEvents();
    }

    /** 新版畫面：不載入舊視窗的版面與內容檔。任務資料還沒就緒或任務不存在時回 false */
    private _showScreen(missionId: string, payload: LobbyMissionDetailDialogOpenPayload): boolean {
        const session = services().session;
        const service = session.missionService;
        const data = session.missionData;
        if (!service || !data) return false;
        const balance = data.balance;
        const context = (): MissionDetailContext => {
            const facts = new Map(session.missionGeneralFacts().map((g) => [g.id, g.stats]));
            const roster = new Map(session.roster.map((g) => [g.id, g]));
            return {
                service,
                season: session.gameTime.totalSeasonsElapsed,
                stock: session.hallMissionStock(),
                reconGrainCost: balance.recon.grainCost,
                hiddenRevealIntel: balance.hiddenRevealIntel,
                intelMarks: [balance.intelBands.vague, balance.intelBands.clear],
                statsOf: (id) => facts.get(id),
                personalityOf: (id) => {
                    const general = roster.get(id);
                    return general && personalityTypeOf(general as unknown as Parameters<typeof personalityTypeOf>[0]);
                },
                blockLabel: (block) => missionText(this._tr, `ui.mission.block.${block}`, MISSION_BLOCK_TEXT[block]),
                guideName: guideText(`{@${GUIDE_NAME_KEY}}`),
                tr: this._tr,
            };
        };
        this.node.active = true;
        if (this.node.parent) this.node.setSiblingIndex(this.node.parent.children.length - 1);
        this._screen ??= new MissionDetailScreen(this.node);
        return this._screen.show(missionId, context, {
            onAction: async (action, selectedGeneralId) => { await payload.onActionSelected?.(action, { selectedGeneralId }); },
            onClose: () => this.requestClose(),
        });
    }

    public async show(payload?: LobbyMissionDetailDialogOpenPayload): Promise<void> {
        this.onRequestClose = payload?.onRequestClose ?? null;
        if (payload?.missionId && this._showScreen(payload.missionId, payload)) {
            if (this._dialogCard) this._dialogCard.active = false;
            this._isVisible = true;
            return;
        }
        this._screen?.close();
        if (this._dialogCard) this._dialogCard.active = true;

        if (!this._isMounted) {
            await this.mount(SCREEN_ID);
            this._isMounted = true;
        }

        this._theme = await services().specLoader.getThemeService().catch(() => null);
        await this._ensureContentAssets();

        this._onActionSelected = payload?.onActionSelected ?? null;
        this._onIntelConfirmRequested = payload?.onIntelConfirmRequested ?? null;
        this._onGeneralSelected = payload?.onGeneralSelected ?? null;
        this.onRequestClose = payload?.onRequestClose ?? null;

        this._setDropdownVisible(false);

        const snapshot = this._resolveRuntimeState(payload);
        this._applyRuntimeSnapshot(snapshot);

        this.node.active = true;
        const parent = this.node.parent;
        if (parent) {
            this.node.setSiblingIndex(parent.children.length - 1);
        }

        this._playEnterTransition();
        this._isVisible = true;
    }

    /** 視窗開著時更新部分欄位（例如再探後情報度到 100），不重開視窗、不動已選武將（PROG-2-9128）。 */
    public applyStatePatch(patch: Partial<LobbyMissionDetailDialogSnapshot>): void {
        if (this._screen?.isOpen) {
            this._screen.refresh();
            return;
        }
        const snapshot = this._buildSnapshot();
        if (!snapshot) return;
        this._applyRuntimeSnapshot({ ...snapshot, ...patch });
    }

    public hide(): void {
        if (!this._isVisible && !this.node.active) {
            return;
        }

        this._isVisible = false;
        if (this._screen?.isOpen) {
            this._screen.close();
            this.node.active = false;
            return;
        }
        this._setDropdownVisible(false);

        const card = this._dialogCard ?? this.node;
        const opacity = this._dialogCardOpacity ?? card.getComponent(UIOpacity) ?? card.addComponent(UIOpacity);
        tween(card)
            .to(0.14, { scale: new Vec3(DIALOG_ENTER_SCALE, DIALOG_ENTER_SCALE, 1) }, { easing: 'quadOut' })
            .start();
        tween(opacity)
            .to(0.14, { opacity: 0 })
            .call(() => {
                this.node.active = false;
            })
            .start();
    }

    public requestClose(): void {
        if (this.onRequestClose) {
            this.onRequestClose();
            return;
        }
        void services().ui.closeCurrentUI();
    }

    public resetState(): void {
        this.onRequestClose = null;
        this._onActionSelected = null;
        this._onGeneralSelected = null;
        this._currentState = null;
        this._stateKey = DEFAULT_STATE_KEY;
        this._selectedGeneralId = null;
        this._selectedGeneralLabel = '';
        this._selectedGeneralVolunteer = false;
        this._availableGenerals = [];
        this._setDropdownVisible(false);
        this._setScrollContentBaseHeight();
    }

    private _bindStaticEvents(): void {
        this._bindButton('overlayMask', () => this.requestClose());
        this._bindButton('btnClose', () => this.requestClose());

        const selectButton = this._templateBinder?.getButton('generalSelectButton');
        if (!selectButton) {
            throw new Error('[LobbyMissionDetailDialogComposite] missing generalSelectButton');
        }
        selectButton.transition = Button.Transition.NONE;
        selectButton.target = selectButton.node;
        selectButton.node.off(Button.EventType.CLICK);
        selectButton.node.on(Button.EventType.CLICK, this._onGeneralSelectButtonClick, this);

        for (const action of Object.keys(ACTION_BUTTON_IDS) as LobbyMissionActionKey[]) {
            const button = this._actionButtons[action];
            if (!button) {
                throw new Error(`[LobbyMissionDetailDialogComposite] missing action button: ${action}`);
            }
            button.transition = Button.Transition.NONE;
            button.target = button.node;
            button.node.off(Button.EventType.CLICK);
            button.node.on(Button.EventType.CLICK, () => this._emitAction(action), this);
        }
    }

    private _bindButton(nodeId: string, handler: () => void): void {
        const button = this._templateBinder?.getButton(nodeId);
        if (!button) {
            throw new Error(`[LobbyMissionDetailDialogComposite] missing button: ${nodeId}`);
        }
        button.transition = Button.Transition.NONE;
        button.target = button.node;
        button.node.off(Button.EventType.CLICK);
        button.node.on(Button.EventType.CLICK, handler, this);
    }

    private async _ensureContentAssets(): Promise<void> {
        if (!this._contentSource) {
            this._contentSource = await services().resource.loadJson<LobbyMissionDetailDialogContentFile>(
                CONTENT_PATH,
                { tags: [CONTENT_TAG] },
            );
        }

        if (!this._contentSource) {
            throw new Error(`[LobbyMissionDetailDialogComposite] missing content file: ${CONTENT_PATH}`);
        }

        if (!this._contentSchema) {
            this._contentSchema = await this._contentBinder.preloadSchema(CONTRACT);
        }
        if (!this._contentSchema) {
            throw new Error(`[LobbyMissionDetailDialogComposite] missing content schema: ${CONTRACT.schemaId}`);
        }
    }

    private _resolveRuntimeState(payload?: LobbyMissionDetailDialogOpenPayload): LobbyMissionDetailDialogSnapshot {
        if (!this._contentSource) {
            throw new Error('[LobbyMissionDetailDialogComposite] content source not ready');
        }

        const stateKey = this._resolveStateKey(payload);
        const baseState = this._contentSource.states[stateKey]
            ?? this._contentSource.states[this._contentSource.defaultState]
            ?? this._contentSource.states[DEFAULT_STATE_KEY];
        if (!baseState) {
            throw new Error(`[LobbyMissionDetailDialogComposite] missing content state: ${stateKey}`);
        }

        const mergedState = {
            ...baseState,
            ...(payload?.state ?? {}),
        } as LobbyMissionDetailDialogContentState;

        const availableGenerals = this._normalizeGeneralOptions(
            payload?.availableGenerals,
        );
        const selectedGeneral = this._resolveSelectedGeneral(
            availableGenerals,
            payload,
            mergedState.selectedGeneralLabel,
        );

        return {
            ...mergedState,
            stateKey,
            selectedGeneralId: selectedGeneral.id,
            selectedGeneralLabel: selectedGeneral.label,
            selectedGeneralVolunteer: selectedGeneral.volunteer === true,
            availableGenerals,
        };
    }

    private _resolveStateKey(payload?: LobbyMissionDetailDialogOpenPayload): string {
        const fromPayload = (payload?.stateKey ?? '').trim();
        if (fromPayload && this._contentSource?.states?.[fromPayload]) {
            return fromPayload;
        }

        const variant = (payload?.previewVariant ?? '').trim().toLowerCase();
        if (!variant) {
            return this._contentSource?.defaultState ?? DEFAULT_STATE_KEY;
        }
        if (this._contentSource?.states?.[variant]) {
            return variant;
        }

        switch (variant) {
        case 'military':
        case 'partial':
        case '50':
        case '50%':
        case 'smoke-military-partial':
            return 'smoke-military-partial';
        case 'domestic':
        case 'revealed':
        case 'full':
        case '100':
        case '100%':
        case 'smoke-domestic-revealed':
            return 'smoke-domestic-revealed';
        default:
            return this._contentSource?.defaultState ?? DEFAULT_STATE_KEY;
        }
    }

    private _normalizeGeneralOptions(
        options: MissionGeneralOption[] | undefined,
    ): MissionGeneralOption[] {
        const source = Array.isArray(options) ? options : [];
        const normalized = source
            .filter((item) => !!item && typeof item.label === 'string')
            .map((item, index) => ({
                id: (item.id?.trim() || `${item.label.trim()}-${index}`),
                label: item.label.trim(),
                volunteer: item.volunteer === true,
                ...(item.blockedText ? { blockedText: item.blockedText } : {}),
                ...(item.memoryHint ? { memoryHint: item.memoryHint } : {}),
                ...(item.group ? { group: item.group } : {}),
            }));

        // 名冊裡沒有武將就回空清單，由下拉面板顯示「目前沒有可選武將」；不再憑空補一位設計稿的武將（PROG-2-9148）
        return normalized;
    }

    private _resolveSelectedGeneral(
        options: MissionGeneralOption[],
        payload: LobbyMissionDetailDialogOpenPayload | undefined,
        stateLabel: string,
    ): MissionGeneralOption {
        const payloadId = payload?.selectedGeneralId?.trim() ?? '';
        const payloadLabel = payload?.selectedGeneralLabel?.trim() ?? '';
        const matchedById = payloadId ? options.find((item) => item.id === payloadId) ?? null : null;
        const matchedByLabel = payloadLabel
            ? options.find((item) => item.label === payloadLabel) ?? null
            : null;
        const matchedByState = options.find((item) => item.label === stateLabel) ?? null;
        const selected = matchedById ?? matchedByLabel ?? matchedByState ?? options.find((item) => !item.blockedText) ?? options[0];

        // 名冊沒有任何武將時不沿用設計稿預設的武將名，顯示空狀態文字
        if (options.length === 0) {
            return { id: 'fallback-empty', label: this._mt('mission.detail.no_general', '目前沒有可選武將'), volunteer: false };
        }
        return {
            id: selected?.id ?? payloadId ?? payloadLabel ?? 'general-unknown',
            label: payloadLabel || selected?.label || stateLabel || this._mt('mission.detail.unspecified_general', '未指定武將'),
            volunteer: payload?.selectedGeneralVolunteer ?? selected?.volunteer ?? false,
        };
    }

    private _applyRuntimeSnapshot(snapshot: LobbyMissionDetailDialogSnapshot): void {
        this._stateKey = snapshot.stateKey;
        this._currentState = snapshot;
        this._selectedGeneralId = snapshot.selectedGeneralId;
        this._selectedGeneralLabel = snapshot.selectedGeneralLabel;
        this._selectedGeneralVolunteer = snapshot.selectedGeneralVolunteer;
        this._availableGenerals = [...snapshot.availableGenerals];

        if (!this._templateBinder || !this._contentSchema) {
            throw new Error('[LobbyMissionDetailDialogComposite] binder/schema not ready');
        }

        const bindingState = this._buildBindingState(snapshot);
        void this._contentBinder.bindWithSchema(
            this._templateBinder,
            CONTRACT,
            this._contentSchema,
            bindingState,
        );

        this._applyRatios(snapshot);
        this._tintLockedHint(snapshot.locked === true);
        this._tintShortageLabels();
        this._refreshActionButtons(snapshot);
        this._setScrollContentBaseHeight();
    }

    /** 耗費不足的那一行用紅字（doc_spec_1178 §5）：文字含不足標記（各語系 mission.detail.cost_short_marker）就染紅，之後補足了再還原 */
    private _shortageOrigColors = new WeakMap<Label, Color>();
    private _tintShortageLabels(): void {
        for (const label of this.node.getComponentsInChildren(Label)) {
            const short = label.string.includes(this._mt('mission.detail.cost_short_marker', MISSION_COST_SHORT_MARKER));
            const orig = this._shortageOrigColors.get(label);
            if (short) {
                if (!orig) this._shortageOrigColors.set(label, label.color.clone());
                label.color = this._tok('settle.text.alert', new Color(179, 38, 30, 255));
            } else if (orig) {
                label.color = orig;
                this._shortageOrigColors.delete(label);
            }
        }
    }

    /** 鎖定中的情報提示列用金色，一眼看出這張任務已派出、內容不會再變（PROG-2-9152） */
    private _lockedHintOrigColor: Color | null = null;
    private _tintLockedHint(locked: boolean): void {
        const label = this._templateBinder?.getLabelByPath('DialogCard/Body/ColLeft/IntelPanel/IntelFogMask/IntelFogLabel');
        if (!label) return;
        if (!this._lockedHintOrigColor) this._lockedHintOrigColor = label.color.clone();
        label.color = locked ? this._tok('settle.text.accent', new Color(154, 91, 16, 255)) : this._lockedHintOrigColor;
    }

    /**
     * 再探／等待後在情報百分比旁飄出一行浮字（例「情報 +25 → 78%」），約 1.3 秒淡出。
     * 只重用一個節點，連按時重播，不累積節點。
     */
    private _intelGainNode: Node | null = null;
    public showIntelGain(text: string): void {
        if (this._screen?.isOpen) {
            this._screen.playIntelGain(text);
            return;
        }
        const card = this._dialogCard;
        if (!card || !text) return;
        if (!this._intelGainNode?.isValid) {
            const created = new Node('IntelGainFloat');
            created.layer = card.layer;
            created.parent = card;
            created.addComponent(UITransform).setContentSize(360, 36);
            const label = created.addComponent(Label);
            label.fontSize = 26;
            label.lineHeight = 32;
            label.color = new Color(255, 214, 102, 255);
            label.enableOutline = true;
            label.outlineColor = new Color(30, 20, 0, 255);
            label.outlineWidth = 3;
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            label.verticalAlign = Label.VerticalAlign.CENTER;
            label.overflow = Label.Overflow.CLAMP;
            created.addComponent(UIOpacity);
            this._intelGainNode = created;
        }
        const node = this._intelGainNode;
        const chip = this._templateBinder?.getNode('intelPercentValue');
        const cardTransform = card.getComponent(UITransform);
        const start = chip && cardTransform
            ? cardTransform.convertToNodeSpaceAR(chip.worldPosition)
            : new Vec3(0, 0, 0);
        const opacity = node.getComponent(UIOpacity)!;
        Tween.stopAllByTarget(node);
        Tween.stopAllByTarget(opacity);
        node.getComponent(Label)!.string = text;
        node.setPosition(start.x + 20, start.y - 30, 0);
        node.setScale(new Vec3(0.8, 0.8, 1));
        node.active = true;
        node.setSiblingIndex(card.children.length - 1);
        opacity.opacity = 255;
        tween(node)
            .to(0.18, { scale: new Vec3(1.15, 1.15, 1) }, { easing: 'backOut' })
            .to(0.12, { scale: new Vec3(1, 1, 1) })
            .to(0.9, { position: new Vec3(start.x + 20, start.y - 30 + 56, 0) }, { easing: 'quadOut' })
            .start();
        tween(opacity)
            .delay(0.7)
            .to(0.5, { opacity: 0 })
            .call(() => { node.active = false; })
            .start();
    }

    private _buildBindingState(snapshot: LobbyMissionDetailDialogSnapshot): Record<string, unknown> {
        return {
            missionTypeLabel: snapshot.missionTypeLabel,
            missionTitle: snapshot.missionTitle,
            missionBrief: snapshot.missionBrief,
            intelRevealPercent: snapshot.intelRevealPercent,
            intelBody: snapshot.intelBody,
            intelFogVisible: snapshot.intelFogVisible,
            intelHintLabel: snapshot.intelHintLabel,
            envScoutTerrainLine: snapshot.envScoutTerrainLine,
            envScoutWeatherLine: snapshot.envScoutWeatherLine,
            selectedGeneralLabel: snapshot.selectedGeneralLabel,
            generalSelectHintLabel: snapshot.generalSelectHintLabel,
            costFoodValueLabel: snapshot.costFoodValueLabel,
            costTroopValueLabel: snapshot.costTroopValueLabel,
            costFundNameLabel: snapshot.costFundNameLabel,
            costFundValueLabel: snapshot.costFundValueLabel,
            costTimeValueLabel: snapshot.costTimeValueLabel,
            rewardBaseLabel: snapshot.rewardBaseLabel,
            rewardPerfectLabel: snapshot.rewardPerfectLabel,
            aiDelegateHintLabel: snapshot.aiDelegateHintLabel,
        };
    }

    private _applyRatios(snapshot: LobbyMissionDetailDialogSnapshot): void {
        this._setRatioBar('costFoodRatio', snapshot.costFoodRatio);
        this._setRatioBar('costTroopRatio', snapshot.costTroopRatio);
        this._setRatioBar('costFundRatio', snapshot.costFundRatio);
        this._setRatioBar('costTimeRatio', snapshot.costTimeRatio);
    }

    private _setRatioBar(path: string, ratio: number): void {
        if (!this._templateBinder) {
            return;
        }

        const fillNode = this._templateBinder.getNode(path) ?? this._templateBinder.getNodeByPath(path);
        if (!fillNode) {
            return;
        }

        const fillTransform = fillNode.getComponent(UITransform);
        const trackWidth = fillNode.parent?.getComponent(UITransform)?.width ?? 0;
        if (!fillTransform || trackWidth <= 0) {
            return;
        }

        const clampedRatio = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
        fillTransform.setAnchorPoint(0, 0.5);
        fillTransform.width = Math.max(0, Math.floor(trackWidth * clampedRatio));
    }

    /** 按鈕啟用規則由 resolveDetailActionStates 統一算出（PROG-2-0457），這裡只套到節點。 */
    private _refreshActionButtons(snapshot: LobbyMissionDetailDialogSnapshot): void {
        const { states } = resolveDetailActionStates({
            availableActions: snapshot.availableActions,
            intelRevealPercent: snapshot.intelRevealPercent,
            selectedGeneralId: snapshot.selectedGeneralId,
        });

        for (const action of Object.keys(ACTION_BUTTON_IDS) as LobbyMissionActionKey[]) {
            const button = this._actionButtons[action];
            if (!button) {
                continue;
            }

            const enabled = states[action].enabled && !snapshot.actionBlockedText?.[action];
            // 停用只變暗、不關掉點擊：點了要跳出原因，不能毫無反應（PROG-2-9123）
            button.interactable = true;
            const opacity = button.node.getComponent(UIOpacity) ?? button.node.addComponent(UIOpacity);
            opacity.opacity = enabled ? 255 : 120;
            this._setActionSubtitle(action, states[action].enabled ? snapshot.actionBlockedText?.[action] : snapshot.actionBlockedText?.[action] ?? detailActionBlockedText(states[action].reason ?? 'not-offered', this._tr), enabled);
        }
    }

    /** 翻譯函式：走 services().i18n；查不到鍵時由 missionText 退回繁中原文 */
    private readonly _tr: MissionTr = (key, ...args) => services().i18n.t(key, ...args.map(String));
    private _mt(key: string, fallback: string, ...args: Array<string | number>): string {
        return missionText(this._tr, key, fallback, ...args);
    }

    /** 按鈕副標：可用時顯示耗費或效果，停用時直接寫原因，玩家不必點進去才知道（doc_spec_1342 §4） */
    private _setActionSubtitle(action: LobbyMissionActionKey, blockedText: string | undefined, enabled: boolean): void {
        const label = this._templateBinder?.getLabel(ACTION_SUBTITLE_IDS[action]);
        if (!label) return;
        const t = (key: string, ...args: string[]): string => services().i18n.t(key, ...args);
        label.string = enabled
            ? (action === 're-scout' ? t('mission.detail.btn.scout.sub', String(SCOUT_FOOD_COST))
                : action === 'wait' ? t('mission.detail.btn.wait.sub')
                    : action === 'execute' ? t('mission.detail.btn.execute.sub')
                        : t('mission.detail.btn.assign.sub'))
            : (blockedText ?? '');
        label.overflow = Label.Overflow.SHRINK;
        // 副標跟主標同色、字小一點；不用 muted 色，不然金色主按鈕上看不清
        const main = label.node.parent?.children[0]?.getComponent(Label);
        label.fontSize = 14;
        label.lineHeight = 18;
        if (main) label.color = new Color(main.color.r, main.color.g, main.color.b, enabled ? 220 : 255);
    }

    private _onGeneralSelectButtonClick(): void {
        this._setDropdownVisible(!this._dropdownVisible);
    }

    private _setDropdownVisible(visible: boolean): void {
        this._dropdownVisible = visible;
        if (visible) {
            const dropdown = this._ensureDropdownPanel();
            dropdown.active = true;
            this._populateDropdownPanel();
            return;
        }

        if (this._dropdownPanel?.isValid) {
            this._dropdownPanel.active = false;
            this._clearDropdownPanel();
        }
        this._setScrollContentBaseHeight();
    }

    private _ensureDropdownPanel(): Node {
        if (this._dropdownPanel?.isValid) {
            return this._dropdownPanel;
        }

        const scrollContent = this._scrollContent;
        if (!scrollContent) {
            throw new Error('[LobbyMissionDetailDialogComposite] missing dialog card');
        }

        const panel = new Node('GeneralSelectDropdownPanel');
        panel.layer = scrollContent.layer;
        panel.parent = scrollContent;

        const transform = panel.addComponent(UITransform);
        transform.setContentSize(this._dropdownWidth(), 120);

        const background = panel.addComponent(SolidBackground);
        background.color = this._tok('settle.dropdown.bg', new Color(43, 39, 36, 240));

        const layout = panel.addComponent(Layout);
        layout.type = Layout.Type.VERTICAL;
        layout.spacingY = ROW_SPACING;
        layout.paddingTop = ROW_PADDING;
        layout.paddingBottom = ROW_PADDING;
        layout.paddingLeft = ROW_PADDING;
        layout.paddingRight = ROW_PADDING;
        layout.resizeMode = Layout.ResizeMode.NONE;

        panel.active = false;
        this._dropdownPanel = panel;
        this._setDropdownSiblingIndex();
        return panel;
    }

    private _setDropdownSiblingIndex(): void {
        // 浮層：蓋在所有區塊與底部按鈕之上
        this._dropdownPanel?.setSiblingIndex(this._scrollContent?.children.length ?? 0);
    }

    /** 下拉選單寬度＝「更換武將」按鈕寬度（中欄寬），單屏版面下跟著欄寬走 */
    private _dropdownWidth(): number {
        const w = this._templateBinder?.getNode('generalSelectButton')?.getComponent(UITransform)?.width ?? 0;
        return w > 0 ? w : 520;
    }

    /** 把浮層貼在「更換武將」按鈕正下方（以對話框座標） */
    private _placeDropdown(panelHeight: number): void {
        const card = this._dialogCard;
        const btn = this._templateBinder?.getNode('generalSelectButton');
        const cardUi = card?.getComponent(UITransform);
        const btnUi = btn?.getComponent(UITransform);
        if (!card || !btn || !cardUi || !btnUi || !this._dropdownPanel) return;
        const local = cardUi.convertToNodeSpaceAR(btn.worldPosition);
        const x = local.x;
        let y = local.y - btnUi.height / 2 - 6 - panelHeight / 2;
        // 太長就上推，但不蓋到底部行動列（72px＋留邊）
        y = Math.max(y, -cardUi.height / 2 + 80 + panelHeight / 2);
        this._dropdownPanel.setPosition(x, y, 0);
    }

    private _populateDropdownPanel(): void {
        const dropdown = this._ensureDropdownPanel();
        dropdown.removeAllChildren();

        const panelTransform = dropdown.getComponent(UITransform);
        const panelWidth = this._dropdownWidth();
        const rowWidth = Math.max(300, panelWidth - ROW_PADDING * 2);
        const rows: MissionGeneralOption[] = this._availableGenerals.length > 0
            ? [...this._availableGenerals]
            : [{ id: 'fallback-empty', label: this._mt('mission.detail.no_general', '目前沒有可選武將'), volunteer: false }];

        // 有分組資訊時分「可派／不可派（附原因）」兩組，各加組標題（PROG-2-9152）；否則沿用單一標題
        const grouped = rows.some((r) => r.group !== undefined);
        const availableRows = rows.filter((r) => r.group === 'available');
        const unavailableRows = rows.filter((r) => r.group === 'unavailable');
        const sections: { title: string; items: MissionGeneralOption[] }[] = grouped
            ? [{ title: this._mt('mission.detail.dropdown.available', '可派武將（{0}）', availableRows.length), items: availableRows }]
            : [{ title: this._mt('mission.detail.dropdown.selectable', '可選武將'), items: rows }];
        if (grouped && unavailableRows.length > 0) {
            sections.push({ title: this._mt('mission.detail.dropdown.unavailable', '不可派武將（{0}，附原因）', unavailableRows.length), items: unavailableRows });
        }

        let nodeCount = 0;
        let blockHeight = 0;
        for (const sec of sections) {
            this._createDropdownHeader(dropdown, panelWidth, sec.title);
            blockHeight += DROPDOWN_TITLE_HEIGHT;
            nodeCount += 1;
            for (const option of sec.items) {
                this._createDropdownRow(dropdown, option, rowWidth);
                blockHeight += ROW_HEIGHT;
                nodeCount += 1;
            }
        }
        const panelHeight = blockHeight + Math.max(0, nodeCount - 1) * ROW_SPACING + ROW_PADDING * 2 + (grouped ? 0 : DROPDOWN_TITLE_GAP);
        if (panelTransform) {
            panelTransform.setContentSize(panelWidth, panelHeight);
        }

        dropdown.getComponent(Layout)?.updateLayout(true);
        dropdown.getComponent(Layout)?.updateLayout();

        this._setDropdownSiblingIndex();
        this._placeDropdown(panelHeight);
    }

    private _createDropdownHeader(parent: Node, panelWidth: number, title = this._mt('mission.detail.dropdown.selectable', '可選武將')): Node {
        const titleNode = new Node('DropdownTitle');
        titleNode.layer = parent.layer;
        titleNode.parent = parent;

        const transform = titleNode.addComponent(UITransform);
        transform.setContentSize(panelWidth - ROW_PADDING * 2, DROPDOWN_TITLE_HEIGHT);

        const label = titleNode.addComponent(Label);
        label.string = title;
        label.fontSize = 18;
        label.color = this._tok('settle.dropdown.text', new Color(255, 243, 214, 255));
        label.horizontalAlign = Label.HorizontalAlign.LEFT;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.CLAMP;
        return titleNode;
    }

    private _createDropdownRow(parent: Node, option: MissionGeneralOption, rowWidth: number): void {
        const rowNode = new Node(`GeneralOption_${this._sanitizeNodeName(option.id)}`);
        rowNode.layer = parent.layer;
        rowNode.parent = parent;

        const rowTransform = rowNode.addComponent(UITransform);
        rowTransform.setContentSize(rowWidth, ROW_HEIGHT);

        const rowBg = rowNode.addComponent(SolidBackground);
        const isSelected = option.label === this._selectedGeneralLabel;
        rowBg.color = isSelected
            ? this._tok('settle.dropdown.selected', new Color(110, 78, 34, 245))
            : this._tok('settle.dropdown.row', new Color(60, 52, 46, 235));

        const button = rowNode.addComponent(Button);
        button.transition = Button.Transition.NONE;
        button.target = rowNode;
        // 不可派的列也要能點：點了收起下拉、保留原選擇，不能留下一個擋住標題列的開啟下拉（PROG-2-9186）
        button.interactable = option.id !== 'fallback-empty';
        this._clipRowHitToScrollView(rowTransform);

        const layout = rowNode.addComponent(Layout);
        layout.type = Layout.Type.HORIZONTAL;
        layout.spacingX = 10;
        layout.paddingLeft = 12;
        layout.paddingRight = 12;
        layout.paddingTop = 8;
        layout.paddingBottom = 8;
        layout.resizeMode = Layout.ResizeMode.NONE;

        const hasHint = !!option.memoryHint;
        const raised = option.volunteer === true && !option.blockedText;
        const nameWidth = hasHint ? 120 : raised ? 96 : Math.max(220, rowWidth - 150);
        this._createDropdownLabel(
            rowNode,
            `GeneralOptionName_${this._sanitizeNodeName(option.id)}`,
            nameWidth,
            option.label,
            16,
            this._tok('settle.dropdown.text', new Color(255, 243, 214, 255)),
            Label.HorizontalAlign.LEFT,
        );
        // 毛遂自薦：名字後面直接接紅字「（舉手）」；不可派者在右側顯示原因
        if (raised) {
            this._createDropdownLabel(
                rowNode,
                `GeneralOptionRaised_${this._sanitizeNodeName(option.id)}`,
                70,
                this._mt('mission.detail.volunteer_raised', '（舉手）'),
                14,
                this._tok('settle.dropdown.raised', new Color(255, 96, 84, 255)),
                Label.HorizontalAlign.LEFT,
            );
        }
        if (hasHint) {
            // 記憶提示（例「曾 3 次勝任軍事」）：名字旁的小字，可派者才有
            this._createDropdownLabel(
                rowNode,
                `GeneralOptionHint_${this._sanitizeNodeName(option.id)}`,
                Math.max(120, rowWidth - nameWidth - 150 - 44 - (raised ? 70 : 0)),
                option.memoryHint ?? '',
                14,
                this._tok('settle.dropdown.hint', new Color(232, 200, 140, 255)),
                Label.HorizontalAlign.LEFT,
            );
        }
        if (option.blockedText) {
            this._createDropdownLabel(
                rowNode,
                `GeneralOptionBadge_${this._sanitizeNodeName(option.id)}`,
                150,
                option.blockedText,
                14,
                this._tok('settle.dropdown.blocked', new Color(255, 138, 122, 255)),
                Label.HorizontalAlign.RIGHT,
            );
        }

        button.node.off(Button.EventType.CLICK);
        button.node.on(Button.EventType.CLICK, () => {
            if (option.id === 'fallback-empty') {
                return;
            }
            if (option.blockedText) {
                this._setDropdownVisible(false);
                return;
            }
            this._selectGeneral(option);
        }, this);

        layout.updateLayout(true);
        layout.updateLayout();

        const opacity = rowNode.getComponent(UIOpacity) ?? rowNode.addComponent(UIOpacity);
        opacity.opacity = option.blockedText ? 150 : isSelected ? 255 : 230;
    }

    /**
     * 引擎的 Mask 只裁畫面、不裁輸入：捲出可視範圍的列照樣接收點擊，會蓋住標題列的關閉鈕。
     * 這裡讓列的命中檢查同時要求點在捲動區可視範圍內（PROG-2-9186）。
     */
    private _clipRowHitToScrollView(rowTransform: UITransform): void {
        let viewNode: Node | null = this._scrollContent?.parent ?? null;
        while (viewNode && viewNode.name !== 'ScrollView') {
            viewNode = viewNode.parent;
        }
        const viewTransform = viewNode?.getComponent(UITransform);
        if (!viewTransform) {
            return;
        }
        const baseHitTest = rowTransform.hitTest.bind(rowTransform) as (p: unknown, w?: number) => boolean;
        const viewHitTest = viewTransform.hitTest.bind(viewTransform) as (p: unknown, w?: number) => boolean;
        (rowTransform as unknown as { hitTest: (p: unknown, w?: number) => boolean }).hitTest =
            (point: unknown, windowId?: number) => baseHitTest(point, windowId) && viewHitTest(point, windowId);
    }

    private _createDropdownLabel(
        parent: Node,
        nodeName: string,
        width: number,
        text: string,
        fontSize: number,
        color: Color,
        align: number,
    ): Node {
        const labelNode = new Node(nodeName);
        labelNode.layer = parent.layer;
        labelNode.parent = parent;

        const transform = labelNode.addComponent(UITransform);
        transform.setContentSize(width, ROW_HEIGHT - 16);

        const label = labelNode.addComponent(Label);
        label.string = text;
        label.fontSize = fontSize;
        label.color = color;
        label.horizontalAlign = align;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.CLAMP;
        return labelNode;
    }

    private _clearDropdownPanel(): void {
        if (!this._dropdownPanel?.isValid) {
            return;
        }
        this._dropdownPanel.removeAllChildren();
    }

    private _selectGeneral(option: MissionGeneralOption): void {
        this._selectedGeneralId = option.id;
        this._selectedGeneralLabel = option.label;
        this._selectedGeneralVolunteer = option.volunteer === true;

        this._templateBinder?.setTexts({
            selectedGeneralLabel: option.label,
        });

        const snapshot = this._buildSnapshot();
        if (snapshot) {
            this.node.emit('general-selected', { option, snapshot });
            void Promise.resolve(this._onGeneralSelected?.(option, snapshot));
        }
        this._setDropdownVisible(false);
    }

    private async _emitAction(action: LobbyMissionActionKey): Promise<boolean> {
        const snapshot = this._buildSnapshot();
        if (!snapshot) {
            return false;
        }

        const blocked = resolveDetailActionStates({
            availableActions: snapshot.availableActions,
            intelRevealPercent: snapshot.intelRevealPercent,
            selectedGeneralId: snapshot.selectedGeneralId,
        }).states[action];
        const customBlock = snapshot.actionBlockedText?.[action];
        if (!blocked.enabled || customBlock) {
            services().event.emit('SHOW_TOAST', { message: customBlock ?? detailActionBlockedText(blocked.reason ?? 'not-offered', this._tr), duration: 2 });
            return false;
        }

        if (action === 'execute' && resolveExecutePress(snapshot.intelRevealPercent) === 'ask-intel-confirm') {
            const choice = this._onIntelConfirmRequested
                ? await this._onIntelConfirmRequested(snapshot)
                : 'execute-now';
            const outcome = applyIntelConfirmChoice(snapshot.intelRevealPercent, choice);
            if (!outcome.shouldExecute) {
                return false;
            }
            // 先再探：失敗（糧草不足）就中止，不帶著未揭露的情報直接執行
            if (outcome.shouldRescout && !(await this._emitAction('re-scout'))) {
                return false;
            }
            return this._emitActionNow('execute', { ...snapshot, intelRevealPercent: outcome.intelRevealPercent });
        }

        return this._emitActionNow(action, snapshot);
    }

    private async _emitActionNow(action: LobbyMissionActionKey, snapshot: LobbyMissionDetailDialogSnapshot): Promise<boolean> {
        this.node.emit('mission-action', { action, snapshot });
        if (this._onActionSelected) {
            return (await this._onActionSelected(action, snapshot)) !== false;
        }
        return true;
    }

    private _playEnterTransition(): void {
        const card = this._dialogCard ?? this.node;
        const opacity = this._dialogCardOpacity ?? card.getComponent(UIOpacity) ?? card.addComponent(UIOpacity);
        opacity.opacity = 0;
        card.setScale(new Vec3(DIALOG_ENTER_SCALE, DIALOG_ENTER_SCALE, 1));
        tween(card)
            .to(0.16, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
            .start();
        tween(opacity)
            .to(0.16, { opacity: 255 })
            .start();
    }

    private _buildSnapshot(): LobbyMissionDetailDialogSnapshot | null {
        if (!this._currentState) {
            return null;
        }

        return {
            ...this._currentState,
            stateKey: this._stateKey,
            selectedGeneralId: this._selectedGeneralId,
            selectedGeneralLabel: this._selectedGeneralLabel,
            selectedGeneralVolunteer: this._selectedGeneralVolunteer,
            availableGenerals: [...this._availableGenerals],
        };
    }

    private _setScrollContentBaseHeight(): void {
        if (!this._scrollContentTransform) {
            return;
        }

        const currentHeight = this._dropdownVisible
            ? this._scrollContentTransform.height
            : this._scrollContentBaseHeight;
        this._scrollContentTransform.setContentSize(this._scrollContentTransform.width, currentHeight);
    }

    private _sanitizeNodeName(value: string): string {
        return value.replace(/[^a-zA-Z0-9_-]/g, '_') || 'general';
    }

    private _onKeyDown(event: EventKeyboard): void {
        if (!this._isVisible || !this.node.active) {
            return;
        }
        if (event.keyCode === KeyCode.ESCAPE) {
            this.requestClose();
        }
    }
}
