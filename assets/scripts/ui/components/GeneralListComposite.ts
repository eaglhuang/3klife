// @spec-source → 見 docs/cross-reference-index.md  (UCUF M12)
/**
 * GeneralListComposite — 武將列表面板（CompositePanel 版）
 *
 * UCUF M12 — 將 GeneralListPanel（UIPreviewBuilder）遷移至 CompositePanel 架構。
 *
 * 遷移重點：
 *   - buildScreen(layout, skin, i18n, tokens) → mount('general-list-screen')
 *   - onReady(binder)                          → _onAfterBuildReady(binder)
 *   - 公開 API 完全與原 GeneralListPanel 相同（向後相容）
 *
 * Unity 對照：GeneralRosterPanel，排序可重複點擊欄頭切換升降冪
 */
import { relayoutIgnoringPlates } from '../core/PlateSafeLayout';
import { _decorator, BlockInputEvents, Node, Label, Button, UITransform, Layout, Widget, HorizontalTextAlignment, VerticalTextAlignment, Color, ScrollView, Sprite, Vec2, Tween, UIOpacity, sys } from 'cc';
import { STAT_ICONS } from '../../shared/StatIconConfig';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import type { NpcContextOption, NpcDialogueKeywordSelection, NpcDialogueLocale, NpcDialogueModelPreset, NpcDialogueRequest, NpcDialogueResponse, NpcDialogueSpeechContextMode } from '../../core/services/NpcDialogueService';
import { EVENT_NPC_INTERACTION_COMPLETED } from '../../core/dialogue/NpcMemoryAdapter';
import { services } from '../../core/managers/ServiceLoader';
import { fmtTr } from './general-detail/GeneralDetailFormatters';
import { CompositePanel } from '../core/CompositePanel';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';
import { peekOrientation, peekOrientationManager } from '../core/OrientationManager';
import { createRotateRemount } from '../core/OrientationSceneReload';
import { commercialDisplayTier, pullResultRarityLabel } from '../core/GachaResultRanking';
import { inferRarityTier } from '../../core/gacha/GachaRarity';
import { generalRankTitle } from '../../core/systems/GeneralRankProgress';
import { rosterFactionDisplayName } from '../core/FactionDisplay';
import { borrowGeneralAvatar } from '../core/GeneralAvatarLoader';
import { isLukVisible } from '../../core/systems/LuckVisibility';
import { borrowInto, dropBorrow } from '../core/AvatarBorrows';
import { sortGenerals } from '../core/GeneralListSort';
import {
    battleCapNoteLayout, generalListTops, rosterAnchorIndex, rosterCardSpot, rosterChipWidth, rosterColumns, rosterGridHeight, rosterStatCell,
} from '../core/GeneralListLayout';
import { setMaterialScope } from '../core/MaterialPlateLogic';
import { markWidePage } from '../core/SelfRedrawingScreens';
import { attachArrearsBadgeBesideName, currentArrearsBadgeViews } from '../core/ArrearsBadgeController';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { RetirementFlowController } from '../core/RetirementFlowController';
import { MaterialPlate } from './MaterialPlate';
import { SolidBackground } from './SolidBackground';
import { FieldGlossaryPopup } from './FieldGlossaryPopup';
import { rosterColumnToGlossaryId } from '../core/FieldGlossary';
import { isLineBlockedFor } from '../../core/systems/AdultGate';
import { sharedNpcDialogueCache } from '../../core/dialogue/NpcDialogueCache';
import { applyInsightFromDialogue } from '../../core/dialogue/InsightFlow';
import { bindAvatarTalk } from '../core/AvatarTalkBubble';
import { RETIRE_REVIEW_OPEN_EVENT, type RetireReviewOpenPayload } from '../core/RetireReviewController';
import { BATTLE_CAP_DISPLAY, anyStatCapped, powerStatDisplay } from '../../core/systems/StatLayers';
import { mountBackButton, type UiBackButtonHandle } from '../kit/UiBackButton';
import {
    ROSTER_CHIP_FILTER_DEFAULT_ON, ROSTER_CHIP_ROW_HEIGHT, filterRosterByChip, rosterChipCounts, rosterChipGrid, rosterFactsOf,
    type RosterChipFacts, type RosterChipId, type RosterPayrollRules,
} from '../core/GeneralRosterFilter';
import { loadRosterPayrollRules, mountRosterChipRow, type RosterChipRowHandle } from './GeneralRosterChipRow';
import { previewSearch } from '../../core/systems/PreviewUrl';
import { currentScreenCssScale } from '../core/ReadableText';

/** 將階列文字：「將階 N・封號」走 ui.rank.level（{0} 將階、{1} 封號）；缺鍵回中文備援 */
function rankLevelLabel(rank: number, t: (key: string) => string): string {
    const key = 'ui.rank.level';
    const title = generalRankTitle(rank, t);
    const value = t(key);
    return value && value !== key ? value.replace('{0}', String(rank)).replace('{1}', title) : `將階 ${rank}・${title}`;
}

const { ccclass } = _decorator;

// 欄位排序 key（對應 header col name → GeneralConfig 欄位）
type SortKey = 'name' | 'gender' | 'age' | 'str' | 'int' | 'lea' | 'pol' | 'cha' | 'luk' | 'troop' | 'faction';
type GeneralFilterMode = 'all' | 'player' | 'enemy';
export interface GeneralListShowOptions {
    npcDialogueDevControls?: boolean;
    npcDialogueSaveId?: string;
    /** 只用來選一位武將（例如道具使用對象）：不顯示退役操作列 */
    pickerMode?: boolean;
}

// 下拉選單列的起點與行距（取代三處寫死的 132 - index * 30，畫面位置不變）
const DROPDOWN_ROW_TOP_Y = 132;
const DROPDOWN_ROW_HEIGHT = 30;
const dropdownRowY = (index: number): number => DROPDOWN_ROW_TOP_Y - index * DROPDOWN_ROW_HEIGHT;

// 兵種等級順序，供排序比較
const APTITUDE_ORDER: Record<string, number> = { S: 5, A: 4, B: 3, C: 2, D: 1 };

// 每個 header col name → 對應 SortKey
const COL_SORT_MAP: Record<string, SortKey> = {
    ColName:    'name',
    ColGender:  'gender',
    ColAge:     'age',
    ColStr:     'str',
    ColInt:     'int',
    ColLea:     'lea',
    ColPol:     'pol',
    ColCha:     'cha',
    ColLuk:     'luk',
    ColTroop:   'troop',
    ColFaction: 'faction',
};

const STAT_HEADER_KEYS: ReadonlySet<string> = new Set(['str', 'int', 'lea', 'pol', 'cha', 'luk']);

// 欄頭顯示文字
const DEFAULT_HEADER_LABELS: Record<SortKey, string> = {
    name:    '武將姓名',
    gender:  '性別',
    age:     '年齡',
    str:     '武力',
    int:     '智力',
    lea:     '統率',
    pol:     '政治',
    cha:     '魅力',
    luk:     '運氣',
    troop:   '最強兵種',
    faction: '陣營',
};

const LIST_ROOT_NAME = 'GeneralListRoot';
const MAIN_CONTAINER_REL_PATH = 'MainContainer';
const LIST_PANEL_REL_PATH = 'MainContainer/ListPanel';
const LIST_REL_PATH = `${LIST_PANEL_REL_PATH}/DataList`;
const HEADER_ROW_REL_PATH = `${LIST_PANEL_REL_PATH}/ColumnHeaderRow`;
const TITLE_REL_PATH = `${LIST_PANEL_REL_PATH}/Title`;
const SORT_BACKS_REL_PATH = `${LIST_PANEL_REL_PATH}/SortButtonBacks`;
const CONTENT_REL_PATH = `${LIST_REL_PATH}/view/Content`;
const NPC_DIALOGUE_TOOLBAR_NAME = 'NpcDialogueDevToolbar';
const NPC_DIALOGUE_MENU_NAME = 'NpcDialogueKeywordMenu';
type NpcDialogueMenuMode = 'keyword' | 'speechContext' | 'model';

const NPC_DIALOGUE_LOCALE_OPTIONS: Array<{ value: NpcDialogueLocale; label: string }> = [
    { value: 'zh-TW', label: '繁中' },
    { value: 'en', label: 'EN' },
    { value: 'ja', label: '日文' },
];

const NPC_DIALOGUE_SPEECH_CONTEXT_OPTIONS: Array<{ value: NpcDialogueSpeechContextMode; label: string }> = [
    { value: 'life_chat', label: '生活聊天' },
    { value: 'encounter_speech', label: '遭遇發言' },
    { value: 'inner_monologue', label: '想法獨白' },
    { value: 'meeting_statement', label: '會議發言' },
];

const NPC_DIALOGUE_MODEL_OPTIONS: Array<{ value: NpcDialogueModelPreset; label: string }> = [
    { value: 'fallback_chain', label: 'Fallback' },
    { value: 'gemini_pro', label: 'Gemini Pro' },
    { value: 'gemini_flash', label: 'Gemini Flash' },
    { value: 'gemini_flash_lite', label: 'Flash Lite' },
    { value: 'qwen2_5_7b', label: 'Qwen 7B' },
    { value: 'qwen2_5_3b', label: 'Qwen 3B' },
    { value: 'deepseek_r1_7b', label: 'DeepSeek R1' },
    { value: 'local_llama_env', label: 'Local Env' },
];

/** 退役列字色：深墨與停用色（PROG-2-1643） */
const RETIRE_INK = new Color(232, 220, 190, 255);
const RETIRE_INK_DISABLED = new Color(232, 220, 190, 90);
/** 引擎會把底圖 alpha 乘給子節點，面板底色若半透明，整張列表的字和頭像都會變暗 */
const PANEL_BG = new Color(12, 31, 74, 255);
/** 卡片上的五維圖示，用共用的 StatIconConfig */
const STAT_ICON_NODE_NAME = 'StatIcon';
// 名冊底部說明：有人超過戰場上限才顯示；翻譯鍵未落地用中文備援
const BATTLE_CAP_NOTE_NODE_NAME = 'BattleCapNote';
const BATTLE_CAP_NOTE_KEY = 'ui.general.stat.battle_cap_note';
const BATTLE_CAP_NOTE_FALLBACK = '* 超過戰場上限 {0}';
const STAT_ICON_ROW_SIZE = 40;
/** 卡片：列名 → 五維 id（武力/統率/智力/政治/魅力）；運氣沒有共用圖示，維持文字 */
const ROW_STAT_ICON_ID: Record<string, string> = { Str: 'str', Lea: 'lea', Int: 'int', Pol: 'pol', Cha: 'cha' };
/** 還沒有任何一列時的列高（含列距） */
const ROW_PITCH = 208;
/** 頭像載入多抓的列數，捲動時才不會一直看到空格 */
const AVATAR_PRELOAD_ROWS = 2;
/** 清單底邊距：退役列顯示時要讓出它的高度 */
const LIST_BOTTOM = 20;
/** 退役列：直屏三欄兩排、橫屏一排六格；每格至少 122 高（約 44 點）。橫屏沒有訊息時不留說明那一行 */
const RETIRE_PORTRAIT = { cols: 3, cellW: 320, cellH: 122, gap: 12, font: 34, notice: 88 } as const;
const RETIRE_LANDSCAPE = { cols: 6, cellW: 280, cellH: 122, gap: 12, font: 38, notice: 96 } as const;
/** 沒有共用圖示的數值前面加一個字 */
const PORTRAIT_STAT_PREFIX: Record<string, string> = { Str: '武', Int: '智', Lea: '統', Pol: '政', Cha: '魅', Luk: '運' };
/** 同上前綴的翻譯鍵（沿用詳情頁既有縮寫鍵；運沒有既有鍵，新增 ui.roster.stat_short.luk） */
const PORTRAIT_STAT_PREFIX_KEY: Record<string, string> = {
    Str: 'ui.general.ux.stat_short_str', Int: 'ui.general.ux.stat_short_int', Lea: 'ui.general.ux.stat_short_lea',
    Pol: 'ui.general.ux.stat_short_pol', Cha: 'ui.general.ux.stat_short_cha', Luk: 'ui.general.overview.stat.luk',
};
/** 欄頭非五維欄的翻譯鍵（五維欄仍走 ui.nurture.stat.*） */
const COL_HEADER_KEYS: Partial<Record<SortKey, string>> = {
    name: 'ui.roster.col.name', gender: 'ui.general.ux.id_gender', age: 'ui.general.age', troop: 'ui.roster.col.troop', faction: 'ui.general.faction',
};
/** 卡片與排序鈕共用寶藍琉璃金材質 */
const ROSTER_MATERIAL = 'titan';
const CHIP_GAP = 8;
const ROSTER_CHIP_IDS_COUNT = 5;
const CHIP_INK = new Color(255, 241, 200, 255);
const CHIP_INK_ON = new Color(61, 38, 6, 255);
const ROW_STATS: readonly string[] = ['Str', 'Int', 'Lea', 'Pol', 'Cha', 'Luk'];
const LIST_PAD = 8;

/** 名冊內是否有任一武將運氣揭曉；全無揭曉時「運氣」欄頭隱藏（排序鈕不可按）。只看 isLukVisible，空名單為 false。 */
export function lukHeaderVisible(list: ReadonlyArray<{ lukVisible?: boolean }>): boolean {
    return list.some(g => isLukVisible({ isVisible: g.lukVisible }));
}

@ccclass('GeneralListComposite')

export class GeneralListComposite extends CompositePanel {

    public static readonly GENERAL_FILTER_ALL = 'all';
    public static readonly GENERAL_FILTER_PLAYER = 'player';
    public static readonly GENERAL_FILTER_ENEMY = 'enemy';

    /** 選中武將時的回呼，外部（如場景/父面板）設定 */
    public onSelectGeneral: ((config: GeneralConfig) => void) | null = null;
    public onRequestClose: (() => void) | null = null;

    private _isMounted   = false;
    private _binder:    UITemplateBinder | null = null;
    private _allGenerals: GeneralConfig[] = [];
    private readonly _retirementFlow = new RetirementFlowController({
        roster: () => services().session.roster,
        retireGeneral: async (id, options) => {
            const session = services().session;
            const result = await session.retireGeneral(id, options);
            // 主將換人、虎符收回：當場告知，不等到下次換季
            for (const message of session.consumeTallyNotices((key, ...args) => services().i18n.t(key, ...args))) {
                services().event.emit('SHOW_TOAST', { message, duration: 3 });
            }
            return result;
        },
        hasEquippedGear: (id) => services().session.inventoryRecords.some((record) => record.Item_Type === 'OTHER' && record.equippedBy === id),
    });
    private _filterMode: GeneralFilterMode = 'all';
    /** 篩選鈕列旗標；關閉時不建篩選列、不改版面，行為與原本相同 */
    /** 預覽網址 ?rosterChips=1 才打開篩選列（公開版讀到的是空字串，維持關閉） */
    public chipFilterEnabled = ROSTER_CHIP_FILTER_DEFAULT_ON || /[?&]rosterChips=1(&|$)/.test(previewSearch());
    private _rosterChip: RosterChipId = 'all';
    private _rosterChipRow: RosterChipRowHandle | null = null;
    private _rosterPayroll: RosterPayrollRules | null = null;
    /** 已排一次重繪、還沒開始：這段時間再點只換代號，不重複排 */
    private _rosterChipQueued = false;
    private _sortKey: SortKey | null = null;
    private _sortAsc     = false;
    private _headerBaseLabels: Partial<Record<SortKey, string>> = {};
    /** 欄位說明小彈窗：節點只建一次，之後重用 */
    private _glossaryPopup: FieldGlossaryPopup | null = null;
    private readonly _renderedRowsByGeneralId = new Map<string, Node>();
    private _npcDialogueDevControls = false;
    private _npcDialogueMemorySaveId = '';
    private _npcDialogueSelectedGeneral: GeneralConfig | null = null;
    private _npcDialogueKeywords: NpcDialogueKeywordSelection[] = [];
    private _npcDialogueContextOptions: NpcContextOption[] = [];
    private _npcDialogueSelectedKeyword: NpcDialogueKeywordSelection | null = null;
    private _npcDialogueSelectedContext: NpcContextOption | null = null;
    private _npcDialogueLocale: NpcDialogueLocale = 'zh-TW';
    private _npcDialogueSpeechContextMode: NpcDialogueSpeechContextMode = 'life_chat';

    private _npcDialogueModelPreset: NpcDialogueModelPreset = 'fallback_chain';
    private _npcDialogueStatusLabel: Label | null = null;
    private _npcDialogueKeywordLabel: Label | null = null;
    private _npcDialogueLocaleLabel: Label | null = null;
    private _npcDialogueSpeechContextLabel: Label | null = null;
    private _npcDialogueModelLabel: Label | null = null;
    private _npcDialogueHintLabel: Label | null = null;
    private _npcDialogueProviderLabel: Label | null = null;
    private _npcDialogueProviderTraceLabel: Label | null = null;
    private _npcDialogueMenuNode: Node | null = null;
    private _npcDialogueMenuMode: NpcDialogueMenuMode = 'keyword';
    private _pickerMode = false;
    /** 開啟時就帶開發旗標才顯示對話測試開關，正式入口看不到 */
    private _npcDialogueDevEntry = false;
    private _repopulateTail: Promise<void> = Promise.resolve();
    private _avatarRows: Array<{ row: Node; generalId: string; requested: boolean }> = [];
    private _avatarScrollBound = false;
    /** Layout variant this panel was mounted with; the scene reload is deferred while the list is open, so it remounts itself */
    private _portrait = false;
    private _offRotate: (() => void) | null = null;
    private readonly _remountOnRotate = createRotateRemount(
        () => this.isValid && this.node.active && this._isMounted && this._portrait !== (peekOrientation() === 'portrait'),
        () => this._remount(),
    );

    // ── 生命週期 ─────────────────────────────────────────────

    protected onDestroy(): void {
        this._offRotate?.();
        this._offRotate = null;
        this.unmount();
        this._isMounted = false;
        this._binder = null;
    }

    // ── 公開 API ─────────────────────────────────────────────

    /**
     * 顯示武將列表。
     * 初次呼叫時掛載畫面；後續呼叫僅刷新列表。
     */
    public async show(generals: GeneralConfig[], filterMode: GeneralFilterMode = 'all', options: GeneralListShowOptions = {}): Promise<void> {
        this._applyOpaquePanelBg();
        this.node.active = true;
        this._retirementFlow.cancel();
        this._allGenerals = generals;
        this._filterMode = filterMode;
        this._npcDialogueDevControls = !!options.npcDialogueDevControls;
        this._npcDialogueDevEntry = !!options.npcDialogueDevControls;
        this._pickerMode = !!options.pickerMode;
        this._npcDialogueMemorySaveId = options.npcDialogueSaveId?.trim() || services().sync.getMemorySaveId();

        UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralListComposite] show start', {
            generalCount: generals.length,
            filterMode,
            isMounted: this._isMounted,
            nodeActive: this.node.active,
        });

        if (this.chipFilterEnabled) {
            this._rosterPayroll = await loadRosterPayrollRules();
            if (!this.isValid) return;
        }

        if (!this._isMounted || this._portrait !== (peekOrientation() === 'portrait')) {
            await this._mountScreen();
            UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralListComposite] mount completed', {
                childCount: this.node.children.length,
            });
        }

        this._syncNpcDialogueDevToolbarVisibility();
        this._ensureRetirementToolbar();
        await this._repopulate();
        if (!this.isValid) return;
        this.playEnterTransition(this.node);
        UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralListComposite] show complete', {
            rowCount: this._allGenerals.length,
            sortKey: this._sortKey,
            sortAsc: this._sortAsc,
        });
    }

    private async _mountScreen(): Promise<void> {
        if (this._isMounted) this.unmount();
        this._isMounted = false;
        this._clearLegacySceneChildren();
        this._avatarScrollBound = false;
        this._glossaryPopup = null;
        this._npcDialogueMenuNode = null;
        this._headerBaseLabels = {};
        // 篩選列節點跟著舊畫面一起銷毀，這裡只丟掉參照
        this._rosterChipRow = null;
        this._portrait = peekOrientation() === 'portrait';
        setMaterialScope(this.node, ROSTER_MATERIAL);
        // 點到空隙不可按到後面的大廳
        if (BlockInputEvents && !this.node.getComponent(BlockInputEvents)) this.node.addComponent(BlockInputEvents);
        // 沒登記的話，大廳會按住設計方向，名冊開著轉橫就不會換版
        markWidePage(this.node);
        await this.mount('general-list-screen');
        this._fillScreen();
        this.node.off(Node.EventType.SIZE_CHANGED, this._onScreenResized, this);
        this.node.on(Node.EventType.SIZE_CHANGED, this._onScreenResized, this);
        this._isMounted = true;
        this._offRotate ??= peekOrientationManager()?.on('changed', () => { void this._remountOnRotate(); }) ?? null;
    }

    /** 轉向時畫布尺寸會晚一點才換好，先掛好的版面量到舊尺寸會整頁偏掉：尺寸定了再貼一次 */
    private _onScreenResized(): void {
        if (!this._isMounted || !this._fillScreen()) return;
        this._syncContentWidth();
        if (this._portrait) return;
        this._arrangeCards();
        this._fitSortChips();
    }

    /** 撐滿畫面（橫版預設只有 1920 寬，寬螢幕手機兩側會露出大廳），橫版讓開瀏海；畫布還沒轉到這個方向時不動，回傳 false */
    private _fillScreen(): boolean {
        const safe = this.node.getChildByName('__safeArea');
        const ui = safe?.getComponent(UITransform);
        const screen = this.node.parent?.getComponent(UITransform);
        if (!safe || !ui || !screen || (screen.height > screen.width) !== this._portrait) return false;
        const size = { width: screen.width, height: screen.height };
        const insets = computeSafeInsets(size, sys?.getSafeAreaRect?.() ?? null);
        const [left, right] = this._portrait ? [0, 0] : [insets.left, insets.right];
        ui.setContentSize(size.width - left - right, size.height);
        safe.setPosition((left - right) / 2, 0, 0);
        const backdrop = safe.getChildByPath(`${LIST_ROOT_NAME}/Backdrop`)?.getComponent(Widget);
        if (backdrop) { backdrop.left = -left; backdrop.right = -right; }
        const align = (node: Node): void => {
            node.getComponent(Widget)?.updateAlignment();
            for (const child of node.children) align(child);
        };
        align(safe);
        return true;
    }

    private _listScroll(): ScrollView | null {
        return this.node.getChildByPath(this._mainPath(LIST_REL_PATH))?.getComponent(ScrollView) ?? null;
    }

    /** 目前最上面是第幾位武將（可含小數）；直屏一欄、橫屏兩欄，用人數記才對得上 */
    public scrollRow(): number {
        return (this._listScroll()?.getScrollOffset().y ?? 0) / this._rowPitch() * rosterColumns(this._portrait);
    }

    public scrollToRow(index: number): void {
        if (index <= 0) return;
        const content = this.node.getChildByPath(this._mainPath(CONTENT_REL_PATH));
        // 剛建好的清單高度要到下一幀才更新，先算好，否則會被夾回最上面
        const layout = content?.getComponent(Layout);
        if (layout?.enabled) relayoutIgnoringPlates(layout, true);
        this._listScroll()?.scrollToOffset(new Vec2(0, index / rosterColumns(this._portrait) * this._rowPitch()));
        this._loadVisibleAvatars();
    }

    /** 重開前先設成透明：列還沒建好時，底下的詳情頁照樣看得到 */
    public conceal(): void {
        this._opacity().opacity = 0;
    }

    /** 列建好後直接顯示，不走淡入（淡入期間會透出大廳） */
    public revealNow(): void {
        const opacity = this._opacity();
        Tween.stopAllByTarget(opacity);
        opacity.opacity = 255;
    }

    private _opacity(): UIOpacity {
        return this.node.getComponent(UIOpacity) ?? this.node.addComponent(UIOpacity);
    }

    /** Rotation while open: same data, filter, sort and retirement selection, back at the same top row */
    private async _remount(): Promise<void> {
        const top = this.scrollRow();
        await this._mountScreen();
        this._syncNpcDialogueDevToolbarVisibility();
        this._ensureRetirementToolbar();
        await this._repopulate();
        if (!this.isValid) return;
        this.scrollToRow(rosterAnchorIndex(top, rosterColumns(this._portrait)));
        this._loadVisibleAvatars();
    }

    public hide(): void {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralListComposite] hide', {
            nodeActive: this.node.active,
        });
        this._retirementFlow.cancel();
        this.playExitTransition(this.node, undefined, () => {
            this.node.active = false;
            this._avatarRows.forEach((entry) => this._dropRowAvatar(entry));
        });
    }

    public requestClose(): void {
        if (this.onRequestClose) {
            this.onRequestClose();
            return;
        }
        this.hide();
    }

    public selectGeneralById(generalId: string): boolean {
        const normalizedId = generalId.trim();
        if (!normalizedId) {
            return false;
        }

        const row = this._renderedRowsByGeneralId.get(normalizedId);
        if (!row?.active) {
            UCUFLogger.warn(LogCategory.LIFECYCLE, '[GeneralListComposite] selectGeneralById missing rendered row', {
                generalId: normalizedId,
            });
            return false;
        }

        UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralListComposite] selectGeneralById emit row click', {
            generalId: normalizedId,
            rowName: row.name,
        });
        // 程式化呼叫（smoke route）直接觸發，繞過雙擊保護
        const general = this._allGenerals.find((g) => g.id === normalizedId) ?? null;
        if (general) {
            this.onSelectGeneral?.(general);
        } else {
            row.emit(Button.EventType.CLICK);
        }
        return true;
    }

    public hasRenderedGeneralById(generalId: string): boolean {
        const normalizedId = generalId.trim();
        return !!normalizedId && !!this._renderedRowsByGeneralId.get(normalizedId)?.active;
    }

    public async previewNpcDialogueDevSmoke(generalId = 'zhang-fei', runDialogue = true): Promise<void> {
        if (!this._npcDialogueDevControls) {
            throw new Error('[GeneralListComposite] NPC dialogue dev controls are not enabled');
        }

        const normalizedId = generalId.trim();
        const targetGeneral = this._allGenerals.find((general) => general.id === normalizedId);
        if (!targetGeneral) {
            throw new Error(`[GeneralListComposite] NPC dialogue smoke target not found: ${normalizedId}`);
        }

        await this._selectNpcDialogueGeneral(targetGeneral);
        if (!this.isValid) return;
        if (this._npcDialogueKeywords.length === 0 || !this._npcDialogueSelectedKeyword) {
            throw new Error(`[GeneralListComposite] NPC dialogue smoke target has no keywords: ${normalizedId}`);
        }

        if (runDialogue) {
            await this._runNpcDialogueTest();
        }
    }

    // ── CompositePanel 鉤子 ───────────────────────────────────

    private _backHandle: UiBackButtonHandle | null = null;

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        this._binder = binder;
        this._backHandle?.destroy();
        this._backHandle = mountBackButton(this.node, () => this.requestClose(), 'list.back');
        this._bindSortHandlers();
        this._ensureDialogueModeToggle();
    }

    // ── 私有邏輯 ─────────────────────────────────────────────

    /** 清空並重新填入列表 */
    private _repopulate(): Promise<void> {
        // 列是逐一非同步建的：連點排序或篩選時依序做完，不讓兩次同時建列（會重複）
        const run = this._repopulateTail.then(() => this.node?.isValid ? this._repopulateNow() : undefined);
        this._repopulateTail = run.catch(() => undefined);
        return run;
    }

    private async _repopulateNow(): Promise<void> {
        const sorted = this._sortedList();
        // 欠薪／快離職徽章只掛在需要的列（沒事的列不建節點）；重用的列由 attachArrearsBadgeBesideName 更新或隱藏舊徽章
        const badgeViews = await currentArrearsBadgeViews();
        if (!this.node?.isValid) return;
        UCUFLogger.info(LogCategory.DATA, '[GeneralListComposite] repopulate', {
            rowCount: sorted.length,
            listPath: this._mainPath(LIST_REL_PATH),
            sortKey: this._sortKey,
            sortAsc: this._sortAsc,
            filterMode: this._filterMode,
        });
        const bindRow = (g: GeneralConfig, row: Node) => {
            const set = (name: string, val: string | number) => {
                const lbl = this._getRowLabel(row, name);
                if (!lbl) return;
                const statAt = ROW_STATS.indexOf(name);
                if (statAt >= 0) this._placeStat(lbl.node, statAt, row.getComponent(UITransform)?.width ?? 0);
                const statIcon = ROW_STAT_ICON_ID[name] ? STAT_ICONS.find((s) => s.id === ROW_STAT_ICON_ID[name]) : undefined;
                if (statIcon) {
                    // 數字不加字，五維改共用圖示貼在數字框外的左側，不互相蓋住
                    lbl.string = String(val);
                    const w = lbl.node.getComponent(UITransform)?.width ?? 130;
                    const x = -w / 2 - STAT_ICON_ROW_SIZE / 2 - 2;
                    this._applyStatIcon(lbl.node, statIcon.icon, STAT_ICON_ROW_SIZE, x);
                    return;
                }
                lbl.string = PORTRAIT_STAT_PREFIX[name] ? `${fmtTr(PORTRAIT_STAT_PREFIX_KEY[name], PORTRAIT_STAT_PREFIX[name])} ${val}` : String(val);
            };
            set('Name',    g.name ?? '—');
            const age = typeof g.age === 'number' ? Math.floor(g.age) : (g.age ?? '—');
            set('Age',     fmtTr('ui.general.ux.age_fmt', '{0} 歲', String(age)));
            // 遊戲沒有武將等級，成長看將階；稀有度與轉蛋結果卡同一套算法
            set('Rarity', pullResultRarityLabel(commercialDisplayTier({ general: g, rarityTier: inferRarityTier(g) })));
            set('Level', rankLevelLabel(g.generalRank ?? 0, key => services().i18n.t(key)));
            const plate = row.getChildByName('CardPlate');
            if (plate) MaterialPlate.attach(plate, { kind: 'panel' });
            set('Str',     powerStatDisplay(g, 'str', undefined, 'star') ?? 0);
            set('Int',     powerStatDisplay(g, 'int', undefined, 'star') ?? 0);
            set('Lea',     powerStatDisplay(g, 'lea', undefined, 'star') ?? 0);
            set('Pol',     powerStatDisplay(g, 'pol', undefined, 'star') ?? 0);
            set('Cha',     powerStatDisplay(g, 'cha', undefined, 'star') ?? 0);
            // 運氣未揭曉（LUK-08）：整欄不輸出；列是重用的，要把舊文字清掉
            if (isLukVisible({ isVisible: g.lukVisible })) {
                set('Luk', g.luk ?? 0);
            } else {
                const lukLbl = this._getRowLabel(row, 'Luk');
                if (lukLbl) lukLbl.string = '';
            }
            set('Troop',   this._bestTroop(g));
            set('Faction', rosterFactionDisplayName(g.faction));
            this._renderedRowsByGeneralId.set(g.id, row);
            const nameNode = row.getChildByName('Name');
            if (nameNode) attachArrearsBadgeBesideName(nameNode, badgeViews.get(g.id), row.getComponent(UITransform)?.height ?? 40);

            const button = row.getComponent(Button) ?? row.addComponent(Button);
            button.transition = Button.Transition.NONE;
            button.node.off(Button.EventType.CLICK);
            button.node.on(Button.EventType.CLICK, () => {
                UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralListComposite] row clicked', {
                    generalId: g.id,
                    generalName: g.name,
                    rowName: row.name,
                });
                if (this._npcDialogueDevControls) {
                    void this._selectNpcDialogueGeneral(g);
                    return;
                }
                this.onSelectGeneral?.(g);
            }, this);
        };
        await this._syncRosterRows(sorted, bindRow);
        if (!this.isValid) return;
        this._syncRosterChipRow(sorted.length);
        this._syncContentWidth();
        if (!this._portrait) this._arrangeCards();
        this._syncBattleCapNote();
        if (!this._portrait) this._fitSortChips();
        this._updateHeaderLabels();
        this._syncLukHeader(sorted);
        this._bindAvatarScroll();
        this._loadVisibleAvatars();
    }

    /**
     * 名冊列依武將 id 保留：只為新 id 建列（populateList），消失的 id 銷毀，
     * 其餘列重綁資料；排序與篩選只改兄弟順序與顯示/隱藏（篩掉的列 active=false，不銷毀）。
     * 重用的列會把頭像釋放並由 _loadVisibleAvatars 重新載入；別的每列狀態（徽章等）請在 bindRow 內以冪等方式更新。
     */
    private async _syncRosterRows(sorted: GeneralConfig[], bindRow: (g: GeneralConfig, row: Node) => void): Promise<void> {
        const content = this.node.getChildByPath(this._mainPath(CONTENT_REL_PATH));
        const alive = new Map(this._allGenerals.map((g) => [g.id, g] as const));
        // 重掛（mountScreen）後舊列已不在這個 content 底下，不能重用
        const kept = new Map<string, Node>();
        for (const [id, row] of this._renderedRowsByGeneralId) {
            if (content && alive.has(id) && row.isValid && row.parent === content) kept.set(id, row);
        }
        const keptRows = new Set(kept.values());
        if (content) {
            for (const child of [...content.children]) {
                if (keptRows.has(child)) continue;
                child.removeFromParent();
                child.destroy();
            }
        }
        const oldAvatarRows = this._avatarRows;
        this._renderedRowsByGeneralId.clear();
        kept.forEach((row, id) => this._renderedRowsByGeneralId.set(id, row));

        const fresh = sorted.filter((g) => !kept.has(g.id));
        await this.populateList(this._mainPath(LIST_REL_PATH), fresh, bindRow);
        if (!this.isValid) return;
        kept.forEach((row, id) => bindRow(alive.get(id)!, row));

        // 依排序重排可見列；篩掉的列隱藏、排到後面
        const shown = new Set<Node>();
        this._avatarRows = [];
        const prevAvatar = new Map(oldAvatarRows.map((e) => [e.row, e] as const));
        for (const g of sorted) {
            const row = this._renderedRowsByGeneralId.get(g.id);
            if (!row) continue;
            row.active = true;
            row.setSiblingIndex(this._avatarRows.length);
            shown.add(row);
            this._avatarRows.push({ row, generalId: g.id, requested: prevAvatar.get(row)?.requested ?? false });
        }
        for (const row of this._renderedRowsByGeneralId.values()) {
            if (!shown.has(row)) row.active = false;
        }
        // 被篩掉的列先放掉頭像（隱藏的列不在 _avatarRows，_loadVisibleAvatars 管不到）
        for (const entry of oldAvatarRows) {
            if (keptRows.has(entry.row) && !shown.has(entry.row)) this._dropRowAvatar(entry);
        }
    }

    private _applyOpaquePanelBg(): void {
        const solid = this.node.getComponent(SolidBackground);
        if (solid) {
            solid.color = PANEL_BG.clone();
            return;
        }
        const sprite = this.node.getComponent(Sprite);
        if (sprite) sprite.color = PANEL_BG;
    }

    private _bindAvatarScroll(): void {
        if (this._avatarScrollBound) return;
        const listNode = this.node.getChildByPath(this._mainPath(LIST_REL_PATH));
        if (!listNode) return;
        listNode.on(ScrollView.EventType.SCROLLING, this._loadVisibleAvatars, this);
        this._avatarScrollBound = true;
    }

    /** 名冊可能有上百列，只載入看得到的頭像，避免一次吃掉整批貼圖記憶體。 */
    private _loadVisibleAvatars(): void {
        const listNode = this.node.getChildByPath(this._mainPath(LIST_REL_PATH));
        const offset = listNode?.getComponent(ScrollView)?.getScrollOffset().y ?? 0;
        const height = listNode?.getComponent(UITransform)?.height ?? 0;
        const pitch = this._rowPitch();
        const columns = rosterColumns(this._portrait);
        const first = Math.max(0, Math.floor(offset / pitch) - AVATAR_PRELOAD_ROWS) * columns;
        const last = (Math.ceil((offset + height) / pitch) + AVATAR_PRELOAD_ROWS) * columns;
        // 捲出視窗的列還掉頭像，捲回來再載
        this._avatarRows.forEach((entry, i) => { if (i < first || i >= last) this._dropRowAvatar(entry); });
        for (const entry of this._avatarRows.slice(first, last)) {
            if (entry.requested) continue;
            entry.requested = true;
            const sprite = entry.row.getChildByPath('AvatarBox/Avatar')?.getComponent(Sprite);
            if (!sprite) continue;
            bindAvatarTalk(sprite.node, entry.generalId);
            void borrowInto(sprite.node, () => borrowGeneralAvatar(entry.generalId)).then((frame) => {
                if (!frame || !sprite.isValid) return;
                sprite.trim = false;
                sprite.sizeMode = Sprite.SizeMode.CUSTOM;
                sprite.spriteFrame = frame;
            });
        }
    }

    private _dropRowAvatar(entry: { row: Node; requested: boolean }): void {
        if (!entry.requested) return;
        entry.requested = false;
        const sprite = entry.row.getChildByPath('AvatarBox/Avatar')?.getComponent(Sprite);
        if (!sprite) return;
        sprite.spriteFrame = null;
        dropBorrow(sprite.node);
    }

    /** 一列佔的高度（含列距），用實際尺寸算 */
    private _rowPitch(): number {
        const row = this._avatarRows[0]?.row;
        const height = row?.getComponent(UITransform)?.height ?? 0;
        return height > 0 ? height + (row!.parent?.getComponent(Layout)?.spacingY ?? 0) : ROW_PITCH;
    }

    /** 綁定欄頭排序按鈕 */
    private _bindSortHandlers(): void {
        const headerRow = this.node.getChildByPath(this._mainPath(HEADER_ROW_REL_PATH));
        if (!headerRow) return;

        for (const colNode of headerRow.children) {
            const sortKey = COL_SORT_MAP[colNode.name];
            // 橫屏多一顆「說明」：講目前排序的那一欄；直屏這排放不下
            const isInfo = colNode.name === 'SortInfo';
            if (!sortKey && !isInfo) continue;
            const label = colNode.getComponent(Label);
            const baseLabel = label?.string?.replace(/[▲▼]$/, '')?.trim();
            if (baseLabel && sortKey) {
                this._headerBaseLabels[sortKey] = baseLabel;
            }
            const button = colNode.getComponent(Button) ?? colNode.addComponent(Button);
            button.transition = Button.Transition.NONE;
            button.node.off(Button.EventType.CLICK);
            button.node.on(Button.EventType.CLICK, () => {
                if (!sortKey) { this._openFieldGlossary(); return; }
                if (this._sortKey === sortKey) {
                    this._sortAsc = !this._sortAsc;
                } else {
                    this._sortKey = sortKey;
                    this._sortAsc = false;
                }
                void this._repopulate();
            }, this);
        }
    }

    /** 能力格依卡片寬度平均分 */
    private _placeStat(node: Node, index: number, cardW: number): void {
        // 沒有圖示的那格（運氣）連圖示的位置一起用
        const cell = rosterStatCell(index, cardW, !ROW_STAT_ICON_ID[ROW_STATS[index]]);
        const ui = node.getComponent(UITransform);
        const widget = node.getComponent(Widget);
        if (!ui || !widget || cell.width <= 0) return;
        ui.setContentSize(cell.width, ui.height);
        widget.left = cell.left;
        widget.updateAlignment();
    }

    /** 橫屏把卡片排成兩欄；清單高度一起定好 */
    private _arrangeCards(): void {
        const content = this.node.getChildByPath(this._mainPath(CONTENT_REL_PATH));
        const ui = content?.getComponent(UITransform);
        const card = this._avatarRows[0]?.row.getComponent(UITransform);
        if (!content || !ui) return;
        const layout = content.getComponent(Layout);
        if (layout) layout.enabled = false;
        const grid = { cardW: card?.width ?? 0, cardH: card?.height ?? 0, gap: layout?.spacingY ?? 0, pad: LIST_PAD };
        ui.setContentSize(ui.width, rosterGridHeight(this._avatarRows.length, grid));
        const left = -ui.width * ui.anchorX;
        const top = ui.height * (1 - ui.anchorY);
        this._avatarRows.forEach(({ row }, i) => {
            const spot = rosterCardSpot(i, grid);
            row.setPosition(left + ui.width / 2 + spot.x, top - spot.y, 0);
        });
    }

    private _fitSortChips(): void {
        const panel = this.node.getChildByPath(this._mainPath(LIST_PANEL_REL_PATH));
        for (const name of ['SortButtonBacks', 'ColumnHeaderRow']) {
            const bar = panel?.getChildByName(name);
            const width = bar?.getComponent(UITransform)?.width ?? 0;
            if (!bar || width <= 0) continue;
            const chipW = rosterChipWidth(width, bar.children.length, CHIP_GAP);
            for (const chip of bar.children) {
                const ui = chip.getComponent(UITransform);
                ui?.setContentSize(chipW, ui.height);
            }
            relayoutIgnoringPlates(bar.getComponent(Layout), true);
        }
    }

    private _openFieldGlossary(): void {
        const column = Object.keys(COL_SORT_MAP).find((name) => COL_SORT_MAP[name] === this._sortKey) ?? '';
        if (!this._glossaryPopup) this._glossaryPopup = new FieldGlossaryPopup();
        this._glossaryPopup.show(this.node, rosterColumnToGlossaryId(column) ?? 'str');
    }

    /** 清除場景中遺留的舊版 GeneralList 子節點，避免與新 screen 疊在一起。 */
    private _clearLegacySceneChildren(): void {
        for (const child of [...this.node.children]) {
            // detach first: destroy() is deferred and a remount must not find the old __safeArea
            child.removeFromParent();
            child.destroy();
        }
    }

    /** 名冊（全部武將，不看篩選）有人超過戰場上限才在畫面底部顯示說明；沒人超過就隱藏 */
    private _syncBattleCapNote(): void {
        const show = anyStatCapped(this._allGenerals);
        const layout = battleCapNoteLayout(show);
        // 顯示時讓出底部一列（MainContainer 底邊抬高），列表與退役列往上縮，不被說明蓋住
        const mainWidget = this.node.getChildByPath(this._mainPath(MAIN_CONTAINER_REL_PATH))?.getComponent(Widget);
        if (mainWidget && mainWidget.bottom !== layout.mainBottom) {
            mainWidget.bottom = layout.mainBottom;
            mainWidget.updateAlignment();
        }
        let note = this.node.getChildByName(BATTLE_CAP_NOTE_NODE_NAME);
        if (!show) {
            note?.destroy();
            return;
        }
        if (!note) {
            note = new Node(BATTLE_CAP_NOTE_NODE_NAME);
            note.layer = this.node.layer;
            this.node.addChild(note);
            note.addComponent(UITransform).setContentSize(1680, layout.height);
            const widget = note.addComponent(Widget);
            widget.isAlignLeft = widget.isAlignRight = widget.isAlignBottom = true;
            widget.left = 48;
            widget.right = 48;
            widget.bottom = 0;
            widget.alignMode = Widget.AlignMode.ON_WINDOW_RESIZE;
            const label = note.addComponent(Label);
            label.fontSize = layout.fontSize;
            label.lineHeight = layout.height;
            label.color = new Color(240, 230, 200, 255);
            label.horizontalAlign = HorizontalTextAlignment.LEFT;
            label.verticalAlign = VerticalTextAlignment.CENTER;
            label.overflow = Label.Overflow.SHRINK;
        }
        const tpl = services().i18n.t(BATTLE_CAP_NOTE_KEY);
        const template = tpl && tpl !== BATTLE_CAP_NOTE_KEY ? tpl : BATTLE_CAP_NOTE_FALLBACK;
        const label = note.getComponent(Label);
        if (label) label.string = template.replace('{0}', String(BATTLE_CAP_DISPLAY));
        note.active = true;
    }

    private _syncContentWidth(): void {
        const listNode = this.node.getChildByPath(this._mainPath(LIST_REL_PATH));
        const contentNode = this.node.getChildByPath(this._mainPath(CONTENT_REL_PATH));
        const listTransform = listNode?.getComponent(UITransform);
        const contentTransform = contentNode?.getComponent(UITransform);
        if (!listTransform || !contentTransform) {
            return;
        }
        if (Math.abs(contentTransform.width - listTransform.width) < 0.5) {
            return;
        }
        contentTransform.setContentSize(listTransform.width, contentTransform.height);
        relayoutIgnoringPlates(contentNode.getComponent(Layout), true);
    }

    /** 橫屏「運氣」欄頭：名冊內無人揭曉時 active=false（不可按）；直屏版面沒有此節點，略過 */
    private _syncLukHeader(list: GeneralConfig[]): void {
        const headerRow = this.node.getChildByPath(this._mainPath(HEADER_ROW_REL_PATH));
        const lukHdr = headerRow?.getChildByName('ColLuk');
        if (lukHdr) lukHdr.active = lukHeaderVisible(list);
    }

    /** 更新欄頭文字顯示當前排序方向 */
    private _updateHeaderLabels(): void {
        const headerRow = this.node.getChildByPath(this._mainPath(HEADER_ROW_REL_PATH));
        if (!headerRow) return;

        for (const colNode of headerRow.children) {
            const sortKey = COL_SORT_MAP[colNode.name];
            if (!sortKey) continue;
            const lbl  = colNode.getComponent(Label);
            if (!lbl)  continue;
            const fromLayout = this._headerBaseLabels[sortKey] ?? DEFAULT_HEADER_LABELS[sortKey];
            // 五維欄頭走鍵（版面檔寫的是繁中）
            const colKey = COL_HEADER_KEYS[sortKey];
            const base = STAT_HEADER_KEYS.has(sortKey) ? services().i18n.tr(`ui.nurture.stat.${sortKey}`, DEFAULT_HEADER_LABELS[sortKey]) : colKey ? fmtTr(colKey, fromLayout) : fromLayout;
            if (this._sortKey === sortKey) {
                lbl.string = `${base}${this._sortAsc ? '▲' : '▼'}`;
            } else {
                lbl.string = base;
            }
            const on = this._sortKey === sortKey;
            lbl.color = on ? CHIP_INK_ON : CHIP_INK;
            const back = headerRow.parent?.getChildByPath(`SortButtonBacks/SortBg${colNode.name.replace('Col', '')}`);
            if (back) MaterialPlate.attach(back, { kind: on ? 'main' : 'sub' });
        }
        const infoBack = headerRow.parent?.getChildByPath('SortButtonBacks/SortBgSortInfo');
        if (infoBack) MaterialPlate.attach(infoBack, { kind: 'sub' });
    }

    /** 在 ListPanel 頂部建立「對話測試模式」開關按鈕，並維持其狀態同步 */
    private _ensureDialogueModeToggle(): void {
        const listPanel = this.node.getChildByPath(this._mainPath(LIST_PANEL_REL_PATH));
        if (!listPanel) return;

        const TOGGLE_NAME = 'DialogueModeToggle';
        let toggleNode = listPanel.getChildByName(TOGGLE_NAME);
        if (!toggleNode) {
            toggleNode = new Node(TOGGLE_NAME);
            toggleNode.layer = listPanel.layer;
            listPanel.addChild(toggleNode);

            const tf = toggleNode.addComponent(UITransform);
            tf.setContentSize(180, 32);

            const w = toggleNode.addComponent(Widget);
            w.isAlignTop = true;
            w.isAlignRight = true;
            w.top = 4;
            w.right = 8;
            w.alignMode = Widget.AlignMode.ON_WINDOW_RESIZE;

            const lbl = toggleNode.addComponent(Label);
            lbl.horizontalAlign = HorizontalTextAlignment.CENTER;
            lbl.verticalAlign = VerticalTextAlignment.CENTER;
            lbl.fontSize = 18;
            lbl.color = new Color(220, 200, 120, 255);

            toggleNode.addComponent(Button).transition = Button.Transition.NONE;
        }

        toggleNode.active = this._npcDialogueDevEntry;

        // 同步標籤文字
        const label = toggleNode.getComponent(Label)!;
        label.string = this._npcDialogueDevControls ? '✦ 對話測試模式 ON' : '☐ 對話測試模式 OFF';
        label.color = this._npcDialogueDevControls
            ? new Color(80, 220, 120, 255)
            : new Color(160, 160, 160, 255);

        // 綁定點擊（先清除舊監聽再重掛）
        toggleNode.off(Button.EventType.CLICK);
        toggleNode.on(Button.EventType.CLICK, () => {
            this._npcDialogueDevControls = !this._npcDialogueDevControls;
            UCUFLogger.info(LogCategory.LIFECYCLE, '[GeneralListComposite] dialogue mode toggled', {
                npcDialogueDevControls: this._npcDialogueDevControls,
            });
            // 同步標籤
            label.string = this._npcDialogueDevControls ? '✦ 對話測試模式 ON' : '☐ 對話測試模式 OFF';
            label.color = this._npcDialogueDevControls
                ? new Color(80, 220, 120, 255)
                : new Color(160, 160, 160, 255);
            // 同步 NPC 工具列顯示 + 刷新列表
            this._syncNpcDialogueDevToolbarVisibility();
            void this._repopulate();
        }, this);
    }

    private _syncNpcDialogueDevToolbarVisibility(): void {
        const listPanel = this.node.getChildByPath(this._mainPath(LIST_PANEL_REL_PATH));
        if (!listPanel) {
            return;
        }

        if (!this._npcDialogueDevControls) {
            listPanel.getChildByName(NPC_DIALOGUE_TOOLBAR_NAME)?.destroy();
            listPanel.getChildByName(NPC_DIALOGUE_MENU_NAME)?.destroy();
            this._npcDialogueStatusLabel = null;
            this._npcDialogueKeywordLabel = null;
            this._npcDialogueLocaleLabel = null;
            this._npcDialogueSpeechContextLabel = null;
            this._npcDialogueModelLabel = null;
            this._npcDialogueHintLabel = null;
            this._npcDialogueProviderLabel = null;
            this._npcDialogueProviderTraceLabel = null;
            this._npcDialogueMenuNode = null;
            this._npcDialogueContextOptions = [];
            this._npcDialogueSelectedContext = null;
            const tops = this._chipShiftedTops(generalListTops(this._portrait, false));
            this._setWidgetTop(HEADER_ROW_REL_PATH, tops.header);
            this._setWidgetTop(LIST_REL_PATH, tops.list);
            this._setChipShiftedHeaderParts(tops.header);
            return;
        }

        this._ensureNpcDialogueDevToolbar(listPanel);
        const devTops = this._chipShiftedTops(generalListTops(this._portrait, true));
        this._setWidgetTop(HEADER_ROW_REL_PATH, devTops.header);
        this._setWidgetTop(LIST_REL_PATH, devTops.list);
        this._setChipShiftedHeaderParts(devTops.header);
    }

    /** 篩選列開啟時，標題（橫屏在名冊列內）與排序底板跟著欄頭列（已讓出後的 top）往下；關閉時不動 */
    private _setChipShiftedHeaderParts(shiftedHeader: number): void {
        if (!this.chipFilterEnabled) return;
        this._setWidgetTop(TITLE_REL_PATH, shiftedHeader);
        this._setWidgetTop(SORT_BACKS_REL_PATH, shiftedHeader);
    }

    /** 篩選列開啟時，欄頭列與名冊往下讓出一段；關閉時原樣回傳 */
    private _chipShiftedTops<T extends { header: number; list: number }>(tops: T): T {
        if (!this.chipFilterEnabled) return tops;
        const shift = this._rosterChipShift();
        return { ...tops, header: tops.header + shift, list: tops.list + shift };
    }

    /** 篩選列整列高（設計單位）：依列寬與目前縮放，單排或兩排；取不到列寬時用單排高 */
    private _rosterChipShift(): number {
        const listPanel = this.node.getChildByPath(this._mainPath(LIST_PANEL_REL_PATH));
        const width = listPanel?.getComponent(UITransform)?.width ?? 0;
        if (width <= 0) return ROSTER_CHIP_ROW_HEIGHT;
        return rosterChipGrid(width, ROSTER_CHIP_IDS_COUNT, currentScreenCssScale()).height;
    }

    /** 篩選鈕列：旗標關閉時不建立；開啟時建一次，之後只刷新計數與選取 */
    private _syncRosterChipRow(shownCount: number): void {
        if (!this.chipFilterEnabled) {
            this._rosterChipRow?.destroy();
            this._rosterChipRow = null;
            return;
        }
        const listPanel = this.node.getChildByPath(this._mainPath(LIST_PANEL_REL_PATH));
        if (!listPanel) return;
        if (!this._rosterChipRow) this._rosterChipRow = mountRosterChipRow(listPanel, (chip) => this._selectRosterChip(chip));
        const base = this._factionFiltered();
        const tops = generalListTops(this._portrait, this._npcDialogueDevControls);
        this._rosterChipRow.update({
            selected: this._rosterChip,
            counts: rosterChipCounts(base, this._rosterChipFacts()),
            showEmpty: this._rosterChip !== 'all' && shownCount === 0,
            top: tops.header,
            listTop: this._chipShiftedTops(tops).list,
            width: listPanel.getComponent(UITransform)?.width ?? 0,
        });
    }

    /** 每位武將的篩選事實；filter／count 傳進來的是武將物件，這裡取 id 再查 */
    private _rosterChipFacts(): (general: GeneralConfig) => RosterChipFacts {
        const factsById = rosterFactsOf(services().session, this._rosterPayroll);
        return (general) => factsById(general.id);
    }

    /** 點篩選鈕：只記下代號；重繪交給 _repopulate 的佇列（不並行、失敗不卡住後面的點擊） */
    private _selectRosterChip(chip: RosterChipId): void {
        if (chip === this._rosterChip) return;
        this._rosterChip = chip;
        if (this._rosterChipQueued) return;
        this._rosterChipQueued = true;
        void Promise.resolve().then(() => {
            this._rosterChipQueued = false;
            return this.isValid ? this._repopulate() : undefined;
        }).catch((error) => UCUFLogger.warn(LogCategory.LIFECYCLE, '[GeneralListComposite] roster chip redraw failed', { error: String(error) }));
    }

    private _ensureNpcDialogueDevToolbar(listPanel: Node): void {
        let toolbar = listPanel.getChildByName(NPC_DIALOGUE_TOOLBAR_NAME);
        if (!toolbar) {
            toolbar = new Node(NPC_DIALOGUE_TOOLBAR_NAME);
            toolbar.layer = listPanel.layer;
            listPanel.addChild(toolbar);
            toolbar.addComponent(UITransform).setContentSize(1680, 112);
            const toolbarWidget = toolbar.addComponent(Widget);
            toolbarWidget.isAlignTop = toolbarWidget.isAlignLeft = toolbarWidget.isAlignRight = true;
            toolbarWidget.top = 18;
            toolbarWidget.left = 24;
            toolbarWidget.right = 24;

            this._npcDialogueStatusLabel = this._addToolbarLabel(toolbar, 'SelectedGeneralLabel', 250, 28, -720, 28, '選取武將：尚未選取', 19, HorizontalTextAlignment.LEFT);
            this._npcDialogueKeywordLabel = this._addToolbarButton(toolbar, 'KeywordDropdownButton', 300, 34, -450, 28, '關鍵字：尚未載入', () => this._toggleNpcDialogueKeywordMenu());
            this._npcDialogueSpeechContextLabel = this._addToolbarButton(toolbar, 'SpeechContextButton', 190, 34, -205, 28, this._npcDialogueSpeechContextButtonText(), () => this._toggleNpcDialogueSpeechContextMenu());
            this._npcDialogueModelLabel = this._addToolbarButton(toolbar, 'ModelPresetButton', 200, 34, -5, 28, this._npcDialogueModelButtonText(), () => this._toggleNpcDialogueModelMenu());
            this._npcDialogueLocaleLabel = this._addToolbarButton(toolbar, 'LocaleButton', 120, 34, 160, 28, this._npcDialogueLocaleButtonText(), () => this._cycleNpcDialogueLocale());
            this._addToolbarButton(toolbar, 'DialogueTestButton', 130, 34, 290, 28, '對話測試', () => { void this._runNpcDialogueTest(); });
            this._npcDialogueProviderLabel = this._addToolbarLabel(toolbar, 'DialogueProviderLabel', 360, 26, 540, 28, 'Provider：-', 18, HorizontalTextAlignment.LEFT);
            this._npcDialogueHintLabel = this._addToolbarLabel(toolbar, 'DialogueResultLabel', 960, 32, -360, -26, '點擊武將後載入可選關鍵字。', 18, HorizontalTextAlignment.LEFT);
            this._npcDialogueProviderTraceLabel = this._addToolbarLabel(toolbar, 'DialogueProviderTraceLabel', 760, 28, 470, -26, 'Quality：-｜Trace：-', 16, HorizontalTextAlignment.LEFT);
        } else {
            this._npcDialogueStatusLabel = toolbar.getChildByName('SelectedGeneralLabel')?.getComponent(Label) ?? null;
            this._npcDialogueKeywordLabel = toolbar.getChildByName('KeywordDropdownButton')?.getComponent(Label) ?? null;
            this._npcDialogueLocaleLabel = toolbar.getChildByName('LocaleButton')?.getComponent(Label) ?? null;
            this._npcDialogueSpeechContextLabel = toolbar.getChildByName('SpeechContextButton')?.getComponent(Label) ?? null;
            this._npcDialogueModelLabel = toolbar.getChildByName('ModelPresetButton')?.getComponent(Label) ?? null;
            this._npcDialogueHintLabel = toolbar.getChildByName('DialogueResultLabel')?.getComponent(Label) ?? null;
            this._npcDialogueProviderLabel = toolbar.getChildByName('DialogueProviderLabel')?.getComponent(Label) ?? null;
            this._npcDialogueProviderTraceLabel = toolbar.getChildByName('DialogueProviderTraceLabel')?.getComponent(Label) ?? null;
        }
        toolbar.active = true;
        toolbar.setSiblingIndex(listPanel.children.length - 1);
        this._syncNpcDialogueModeLabels();
        this._setNpcDialogueProvider('Provider：-');
        this._setNpcDialogueProviderTrace('Quality：-｜Trace：-');
        this._ensureNpcDialogueKeywordMenu(listPanel);
    }

    private _addToolbarLabel(parent: Node, name: string, width: number, height: number, x: number, y: number, text: string, fontSize: number, align: HorizontalTextAlignment): Label {
        const node = new Node(name);
        node.layer = parent.layer;
        parent.addChild(node);
        node.setPosition(x, y);
        node.addComponent(UITransform).setContentSize(width, height);
        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = fontSize;
        label.lineHeight = height;
        label.color = new Color(44, 38, 28, 255);
        label.horizontalAlign = align;
        label.verticalAlign = VerticalTextAlignment.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        return label;
    }

    private _addToolbarButton(parent: Node, name: string, width: number, height: number, x: number, y: number, text: string, handler: () => void): Label {
        const label = this._addToolbarLabel(parent, name, width, height, x, y, text, 19, HorizontalTextAlignment.CENTER);
        const button = label.node.addComponent(Button);
        button.transition = Button.Transition.NONE;
        button.node.on(Button.EventType.CLICK, handler, this);
        return label;
    }

    /** Uses the owned roster even when this list is showing the full template catalogue. */
    private _ensureRetirementToolbar(): void {
        const panel = this.node.getChildByPath(this._mainPath(LIST_PANEL_REL_PATH));
        if (!panel) return;
        let toolbar = panel.getChildByName('RetirementToolbar');
        if (!toolbar) {
            toolbar = new Node('RetirementToolbar');
            toolbar.layer = panel.layer;
            panel.addChild(toolbar);
            toolbar.addComponent(UITransform).setContentSize(940, 110);
            const widget = toolbar.addComponent(Widget);
            widget.isAlignLeft = true;
            widget.isAlignRight = true;
            widget.isAlignBottom = true;
            widget.left = 24;
            widget.right = 24;
            widget.bottom = 12;
            widget.alignMode = Widget.AlignMode.ON_WINDOW_RESIZE;
            const controls = new Node('RetirementControls');
            controls.layer = toolbar.layer;
            toolbar.addChild(controls);
            controls.addComponent(UITransform).setContentSize(940, 48);
            const controlsWidget = controls.addComponent(Widget);
            controlsWidget.isAlignTop = controlsWidget.isAlignLeft = controlsWidget.isAlignRight = true;
            controlsWidget.top = controlsWidget.left = controlsWidget.right = 0;
            const layout = controls.addComponent(Layout);
            layout.type = Layout.Type.HORIZONTAL;
            layout.resizeMode = Layout.ResizeMode.NONE;
            layout.spacingX = 10;
            this._addToolbarLabel(controls, 'RetirementTarget', 200, 48, 0, 0, '', 19, HorizontalTextAlignment.LEFT);
            this._addToolbarButton(controls, 'RetirementNext', 100, 48, 0, 0, fmtTr('ui.roster.retire.next', '下一位'), () => {
                this._retirementFlow.selectNext(); this._refreshRetirementToolbar();
            });
            this._addToolbarButton(controls, 'RetirementCatalyst', 150, 48, 0, 0, fmtTr('ui.roster.retire.catalyst_none', '媒介：無'), () => {
                this._retirementFlow.selectNextCatalystChild(); this._refreshRetirementToolbar();
            });
            this._addToolbarButton(controls, 'RetirementHeir', 150, 48, 0, 0, fmtTr('ui.roster.retire.heir_none', '接收：無'), () => {
                this._retirementFlow.selectNextHeirChild(); this._refreshRetirementToolbar();
            });
            this._addToolbarButton(controls, 'RetirementConfirm', 170, 48, 0, 0, fmtTr('ui.roster.retire.start', '退役轉教官'), () => { void this._retireSelected(); });
            this._addToolbarButton(controls, 'RetirementCancel', 100, 48, 0, 0, fmtTr('ui.cancel', '取消'), () => {
                this._retirementFlow.cancel(); this._refreshRetirementToolbar();
            });
            const notice = this._addToolbarLabel(toolbar, 'RetirementNotice', 940, 44, 0, 0, '', 17, HorizontalTextAlignment.LEFT);
            // 行高固定 22 才放得下兩行；沿用框高當行高時，長句會被 SHRINK 縮到看不清
            notice.lineHeight = 22;
            // 底部列放在深色底上，字一律用淺色
            for (const child of controls.children) {
                const label = child.getComponent(Label);
                if (label) label.color = RETIRE_INK;
            }
            notice.color = RETIRE_INK;
            this._arrangeRetirement(toolbar, controls, notice);
            const noticeWidget = notice.node.addComponent(Widget);
            noticeWidget.isAlignLeft = noticeWidget.isAlignRight = noticeWidget.isAlignBottom = true;
            noticeWidget.left = noticeWidget.right = noticeWidget.bottom = 0;
            widget.updateAlignment();
            controlsWidget.updateAlignment();
            noticeWidget.updateAlignment();
        }
        toolbar.setSiblingIndex(panel.children.length - 1);
        this._refreshRetirementToolbar();
    }

    private _retireSpec(): typeof RETIRE_PORTRAIT | typeof RETIRE_LANDSCAPE {
        return this._portrait ? RETIRE_PORTRAIT : RETIRE_LANDSCAPE;
    }

    private _retireHeight(withNotice: boolean): number {
        const { cols, cellH, gap, notice } = this._retireSpec();
        const rows = 6 / cols;
        return rows * cellH + (rows - 1) * gap + (withNotice ? gap + notice : 0);
    }

    /** 直屏三欄兩排、橫屏一排六格，每顆墊按鈕底，說明文字在最下面。 */
    private _arrangeRetirement(toolbar: Node, controls: Node, notice: Label): void {
        const { cols, cellW, cellH, gap, font, notice: noticeH } = this._retireSpec();
        const width = cellW * cols + gap * (cols - 1);
        const rows = 6 / cols;
        toolbar.getComponent(UITransform)?.setContentSize(width, this._retireHeight(true));
        controls.getComponent(UITransform)?.setContentSize(width, this._retireHeight(false));
        const layout = controls.getComponent(Layout);
        if (layout) layout.enabled = false;
        const cells = [...controls.children];
        const backs = new Node('RetirementButtonBacks');
        backs.layer = controls.layer;
        backs.addComponent(UITransform);
        controls.insertChild(backs, 0);
        cells.forEach((cell, i) => {
            const x = (i % cols - (cols - 1) / 2) * (cellW + gap);
            const y = ((rows - 1) / 2 - Math.floor(i / cols)) * (cellH + gap);
            cell.getComponent(UITransform)?.setContentSize(cellW - 24, cellH);
            cell.setPosition(x, y, 0);
            const label = cell.getComponent(Label);
            if (label) { label.fontSize = font; label.lineHeight = font + 8; }
            // 第一格是文字說明，不是按鈕
            if (i === 0) return;
            const back = new Node(`${cell.name}Back`);
            back.layer = controls.layer;
            back.addComponent(UITransform).setContentSize(cellW, cellH);
            back.setPosition(x, y, 0);
            backs.addChild(back);
            MaterialPlate.attach(back, { kind: 'sub' });
        });
        notice.node.getComponent(UITransform)?.setContentSize(width, noticeH);
        notice.fontSize = font;
        notice.lineHeight = font + 8;
    }

    private _refreshRetirementToolbar(): void {
        const toolbar = this.node.getChildByPath(this._mainPath(LIST_PANEL_REL_PATH))?.getChildByName('RetirementToolbar');
        if (!toolbar) return;
        const flow = this._retirementFlow;
        const target = flow.selected;
        // 沒人可退役就整列收起；剛退役完還要留著顯示結果訊息
        const visible = !this._pickerMode && (!!target || !!flow.notice);
        toolbar.active = visible;
        const listWidget = this.node.getChildByPath(this._mainPath(LIST_REL_PATH))?.getComponent(Widget);
        // 橫屏高度小：沒有訊息時不留說明那一行
        const barHeight = this._retireHeight(this._portrait || !!flow.notice);
        const barUi = toolbar.getComponent(UITransform);
        if (barUi && barUi.height !== barHeight) {
            barUi.setContentSize(barUi.width, barHeight);
            toolbar.getComponent(Widget)?.updateAlignment();
            toolbar.getChildByName('RetirementControls')?.getComponent(Widget)?.updateAlignment();
        }
        if (listWidget) { listWidget.bottom = visible ? barHeight + 24 : LIST_BOTTOM; listWidget.updateAlignment(); }
        const controls = toolbar.getChildByName('RetirementControls');
        const targetLabel = controls?.getChildByName('RetirementTarget')?.getComponent(Label);
        if (targetLabel) targetLabel.string = target ? fmtTr('ui.roster.retire.target', '可退役：{0}（{1} 歲）', String(target.name), String(typeof target.age === 'number' ? Math.floor(target.age) : target.age)) : fmtTr('ui.roster.retire.none', '自有名冊沒有可退役的武將（60 歲起）');
        const notice = toolbar.getChildByName('RetirementNotice')?.getComponent(Label);
        if (notice) notice.string = flow.notice;
        const confirm = controls?.getChildByName('RetirementConfirm');
        const confirmLabel = confirm?.getComponent(Label);
        if (confirmLabel) confirmLabel.string = flow.busy ? fmtTr('ui.roster.retire.busy', '退役中…') : flow.confirming ? fmtTr('ui.roster.retire.confirm', '確認退役') : fmtTr('ui.roster.retire.start', '退役轉教官');
        const catalyst = flow.catalystChild;
        const catalystLabel = controls?.getChildByName('RetirementCatalyst')?.getComponent(Label);
        if (catalystLabel) catalystLabel.string = catalyst ? fmtTr('ui.roster.retire.catalyst', '媒介：{0}', String(catalyst.name)) : fmtTr('ui.roster.retire.catalyst_none', '媒介：無');
        const heir = flow.heirChild;
        const heirLabel = controls?.getChildByName('RetirementHeir')?.getComponent(Label);
        if (heirLabel) heirLabel.string = heir ? fmtTr('ui.roster.retire.heir', '接收：{0}', String(heir.name)) : fmtTr('ui.roster.retire.heir_none', '接收：無');
        for (const name of ['RetirementNext', 'RetirementCatalyst', 'RetirementHeir', 'RetirementConfirm', 'RetirementCancel']) {
            const button = controls?.getChildByName(name)?.getComponent(Button);
            if (button) {
                button.interactable = !flow.busy && !!target && (name !== 'RetirementCancel' || flow.confirming);
                const label = button.node.getComponent(Label);
                if (label) label.color = button.interactable ? RETIRE_INK : RETIRE_INK_DISABLED;
            }
        }
    }

    private async _retireSelected(): Promise<void> {
        // 退役後武將仍留在名冊（標 isMentorCard），退役前先留快照給退役回顧畫面
        const retiring = this._retirementFlow.selected;
        const pending = this._retirementFlow.retire();
        this._refreshRetirementToolbar();
        const outcome = await pending;
        if (!this.isValid) return;
        if (outcome === 'retired') {
            const owned = new Map(services().session.roster.map(g => [g.id, g]));
            this._allGenerals = this._allGenerals.map(g => owned.get(g.id) ?? g);
            await this._repopulate();
            if (retiring) {
                // 退役當下才凝練的因子只在退役後的名冊上，回顧要用它才看得到
                const payload: RetireReviewOpenPayload = { general: owned.get(retiring.id) ?? retiring };
                services().event.emit(RETIRE_REVIEW_OPEN_EVENT, payload);
            }
        }
        if (!this.isValid) return;
        this._refreshRetirementToolbar();
    }

    private _ensureNpcDialogueKeywordMenu(listPanel: Node): void {
        let menu = listPanel.getChildByName(NPC_DIALOGUE_MENU_NAME);
        if (!menu) {
            menu = new Node(NPC_DIALOGUE_MENU_NAME);
            menu.layer = listPanel.layer;
            listPanel.addChild(menu);
            menu.addComponent(UITransform).setContentSize(560, 320);
            const widget = menu.addComponent(Widget);
            widget.isAlignTop = widget.isAlignLeft = true;
            widget.top = 74;
            widget.left = 560;
        }
        menu.active = false;
        menu.setSiblingIndex(listPanel.children.length - 1);
        this._npcDialogueMenuNode = menu;
    }

    private async _selectNpcDialogueGeneral(general: GeneralConfig): Promise<void> {
        this._npcDialogueSelectedGeneral = general;
        this._npcDialogueKeywords = [];
        this._npcDialogueContextOptions = [];
        this._npcDialogueSelectedKeyword = null;
        this._npcDialogueSelectedContext = null;
        this._setNpcDialogueStatus(`選取武將：${general.name ?? general.id}`);
        this._setNpcDialogueKeywordLabel('關鍵字：載入中...');
        this._setNpcDialogueHint(`正在載入 ${general.name ?? general.id} 的關鍵字。`);
        this._setNpcDialogueProvider('Provider：-');
        this._setNpcDialogueProviderTrace('Trace：-');
        this._hideNpcDialogueKeywordMenu();

        try {
            const response = await services().npcDialogue.getKeywordOptions(general.id, ['person', 'item', 'event'], 8);
            this._npcDialogueKeywords = services().npcDialogue.flattenKeywordOptions(response);
            this._npcDialogueSelectedKeyword = this._npcDialogueKeywords[0] ?? null;
            this._setNpcDialogueKeywordLabel(this._npcDialogueSelectedKeyword
                ? `關鍵字：${this._npcDialogueSelectedKeyword.label}`
                : '關鍵字：無可選內容');
            this._setNpcDialogueHint(this._npcDialogueSelectedKeyword
                ? `已載入 ${this._npcDialogueKeywords.length} 個關鍵字，點下拉可切換。`
                : '此武將目前沒有 keyword pack。');
            UCUFLogger.info(LogCategory.DATA, '[GeneralListComposite] npc dialogue keywords loaded', {
                generalId: general.id,
                keywordCount: this._npcDialogueKeywords.length,
            });
            try {
                const contextResponse = await services().npcDialogue.getContextOptions(general.id, 8);
                this._npcDialogueContextOptions = services().npcDialogue.flattenContextOptions(contextResponse);
                this._npcDialogueSelectedContext = this._npcDialogueContextOptions[0] ?? null;
                UCUFLogger.info(LogCategory.DATA, '[GeneralListComposite] npc dialogue contexts loaded', {
                    generalId: general.id,
                    contextCount: this._npcDialogueContextOptions.length,
                    selectedContextKey: this._npcDialogueSelectedContext?.contextKey ?? null,
                });
            } catch (contextError) {
                this._npcDialogueContextOptions = [];
                this._npcDialogueSelectedContext = null;
                UCUFLogger.warn(LogCategory.DATA, '[GeneralListComposite] npc dialogue context load failed', { generalId: general.id, error: contextError });
            }
            this._setNpcDialogueHint(this._npcDialogueSelectedKeyword
                ? `已載入 ${this._npcDialogueKeywords.length} 個關鍵字、${this._npcDialogueContextOptions.length} 個情境，預設情境：${this._npcDialogueSelectedContext?.label ?? '預設'}`
                : '此武將目前沒有 keyword pack。');
        } catch (error) {
            this._setNpcDialogueKeywordLabel('關鍵字：載入失敗');
            this._setNpcDialogueHint('NPC brain 連線失敗，確認 http://127.0.0.1:8765 是否已啟動。');
            services().event.emit('SHOW_TOAST', { message: 'NPC brain 連線失敗', duration: 2.5 });
            UCUFLogger.warn(LogCategory.DATA, '[GeneralListComposite] npc dialogue keyword load failed', { generalId: general.id, error });
        }
    }

    private _toggleNpcDialogueKeywordMenu(): void {
        if (!this._npcDialogueMenuNode) {
            return;
        }
        if (this._npcDialogueMenuNode.active && this._npcDialogueMenuMode === 'keyword') {
            this._hideNpcDialogueKeywordMenu();
            return;
        }
        this._npcDialogueMenuMode = 'keyword';
        this._renderNpcDialogueKeywordMenu();
        this._npcDialogueMenuNode.active = true;
    }

    private _toggleNpcDialogueSpeechContextMenu(): void {
        if (!this._npcDialogueMenuNode) {
            return;
        }
        if (this._npcDialogueMenuNode.active && this._npcDialogueMenuMode === 'speechContext') {
            this._hideNpcDialogueKeywordMenu();
            return;
        }
        this._npcDialogueMenuMode = 'speechContext';
        this._renderNpcDialogueSpeechContextMenu();
        this._npcDialogueMenuNode.active = true;
    }

    private _toggleNpcDialogueModelMenu(): void {
        if (!this._npcDialogueMenuNode) {
            return;
        }
        if (this._npcDialogueMenuNode.active && this._npcDialogueMenuMode === 'model') {
            this._hideNpcDialogueKeywordMenu();
            return;
        }
        this._npcDialogueMenuMode = 'model';
        this._renderNpcDialogueModelMenu();
        this._npcDialogueMenuNode.active = true;
    }

    private _renderNpcDialogueKeywordMenu(): void {
        const menu = this._npcDialogueMenuNode;
        if (!menu) {
            return;
        }
        for (const child of [...menu.children]) {
            child.destroy();
        }
        const visibleKeywords = this._npcDialogueKeywords.slice(0, 10);
        if (visibleKeywords.length === 0) {
            this._addMenuItem(menu, 0, '無可選關鍵字', null);
            return;
        }
        visibleKeywords.forEach((keyword, index) => {
            this._addMenuItem(menu, index, `${this._categoryLabel(keyword.category)}｜${keyword.label}`, keyword);
        });
    }

    private _renderNpcDialogueSpeechContextMenu(): void {
        const menu = this._npcDialogueMenuNode;
        if (!menu) {
            return;
        }
        for (const child of [...menu.children]) {
            child.destroy();
        }
        NPC_DIALOGUE_SPEECH_CONTEXT_OPTIONS.forEach((option, index) => {
            this._addSpeechContextMenuItem(menu, index, option.label, option.value);
        });
    }

    private _renderNpcDialogueModelMenu(): void {
        const menu = this._npcDialogueMenuNode;
        if (!menu) {
            return;
        }
        for (const child of [...menu.children]) {
            child.destroy();
        }
        NPC_DIALOGUE_MODEL_OPTIONS.forEach((option, index) => {
            this._addModelMenuItem(menu, index, option.label, option.value);
        });
    }

    private _addMenuItem(parent: Node, index: number, text: string, keyword: NpcDialogueKeywordSelection | null): void {
        const node = new Node(`KeywordOption_${index}`);
        node.layer = parent.layer;
        parent.addChild(node);
        node.setPosition(0, dropdownRowY(index));
        node.addComponent(UITransform).setContentSize(540, 28);
        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = 17;
        label.lineHeight = 24;
        label.color = new Color(44, 38, 28, 255);
        label.horizontalAlign = HorizontalTextAlignment.LEFT;
        label.verticalAlign = VerticalTextAlignment.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        if (keyword) {
            const button = node.addComponent(Button);
            button.transition = Button.Transition.NONE;
            button.node.on(Button.EventType.CLICK, () => {
                this._npcDialogueSelectedKeyword = keyword;
                this._setNpcDialogueKeywordLabel(`關鍵字：${keyword.label}`);
                this._setNpcDialogueHint(`已選：${this._categoryLabel(keyword.category)} / ${keyword.label}`);
                this._hideNpcDialogueKeywordMenu();
            }, this);
        }
    }

    private _addSpeechContextMenuItem(parent: Node, index: number, text: string, mode: NpcDialogueSpeechContextMode): void {
        const node = new Node(`SpeechContextOption_${index}`);
        node.layer = parent.layer;
        parent.addChild(node);
        node.setPosition(0, dropdownRowY(index));
        node.addComponent(UITransform).setContentSize(540, 28);
        const label = node.addComponent(Label);
        label.string = `${mode ===this._npcDialogueSpeechContextMode ? '✓ ' : ''}${text}`;
        label.fontSize = 17;
        label.lineHeight = 24;
        label.color = new Color(44, 38, 28, 255);
        label.horizontalAlign = HorizontalTextAlignment.LEFT;
        label.verticalAlign = VerticalTextAlignment.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        const button = node.addComponent(Button);
        button.transition = Button.Transition.NONE;
        button.node.on(Button.EventType.CLICK, () => {
            this._npcDialogueSpeechContextMode = mode;
            this._syncNpcDialogueModeLabels();
            this._setNpcDialogueHint(`情境已切換：${text}`);
            this._hideNpcDialogueKeywordMenu();
        }, this);
    }

    private _addModelMenuItem(parent: Node, index: number, text: string, preset: NpcDialogueModelPreset): void {
        const node = new Node(`ModelPresetOption_${index}`);
        node.layer = parent.layer;
        parent.addChild(node);
        node.setPosition(0, dropdownRowY(index));
        node.addComponent(UITransform).setContentSize(540, 28);
        const label = node.addComponent(Label);
        label.string = `${preset === this._npcDialogueModelPreset ? '✓ ' : ''}${text}`;
        label.fontSize = 17;
        label.lineHeight = 24;
        label.color = new Color(44, 38, 28, 255);
        label.horizontalAlign = HorizontalTextAlignment.LEFT;
        label.verticalAlign = VerticalTextAlignment.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        const button = node.addComponent(Button);
        button.transition = Button.Transition.NONE;
        button.node.on(Button.EventType.CLICK, () => {
            this._npcDialogueModelPreset = preset;
            this._syncNpcDialogueModeLabels();
            this._setNpcDialogueHint(`模型已切換：${text}`);
            this._hideNpcDialogueKeywordMenu();
        }, this);
    }

    private async _runNpcDialogueTest(): Promise<void> {
        if (!this._npcDialogueSelectedGeneral || !this._npcDialogueSelectedKeyword) {
            services().event.emit('SHOW_TOAST', { message: '請先點選武將並選擇關鍵字', duration: 2.5 });
            return;
        }
        const requestedSpeechContextMode = this._npcDialogueSpeechContextMode;
        const requestedModelPreset = this._npcDialogueModelPreset;
        this._setNpcDialogueHint('正在產生測試對白...');
        this._setNpcDialogueProvider(`Provider：請求中 / preset：${this._npcDialogueModelPresetLabel(requestedModelPreset)}`);
        this._setNpcDialogueProviderTrace(`Quality：-｜Resolve：pending｜Trace：${requestedSpeechContextMode} / ${requestedModelPreset} / ${this._npcDialogueSelectedKeyword.keywordKey}`);
        try {
            const dialogueRequest: NpcDialogueRequest = {
                generalId: this._npcDialogueSelectedGeneral.id,
                contextKey: this._npcDialogueSelectedContext?.contextKey,
                selectedKeywordKeys: [this._npcDialogueSelectedKeyword.keywordKey],
                toneMode: 'in-character',
                locale: this._npcDialogueLocale,
                speechContextMode: requestedSpeechContextMode,
                llmModelPreset: requestedModelPreset,
                maxChars: 90,
                saveId: this._npcDialogueMemorySaveId,
            };
            const response = await services().npcDialogue.requestDialogue(dialogueRequest);
            // 非降級的 AI 台詞存進本機快取：之後點該武將頭像會優先說這句（PROG-2-9885）
            if (!response.fallbackUsed) sharedNpcDialogueCache.put(dialogueRequest, response, Date.now());
            // 生成句同一道年齡閘
            const spoken = isLineBlockedFor(response.generalId, response.text) ? '' : response.text;
            this._setNpcDialogueHint(spoken);
            this._setNpcDialogueProvider(this._npcDialogueProviderButtonText(response, requestedModelPreset));
            const presetMismatch = response.llmModelPreset !== requestedModelPreset;
            const presetWarning = presetMismatch ? [`preset-mismatch:${requestedModelPreset}->${response.llmModelPreset ?? 'missing'}`] : [];
            const qualityText = [...presetWarning, ...(response.qualityWarnings ?? [])].join(',') || (response.repairUsed ? 'repaired' : 'pass');
            const resolutionText = this._npcDialogueResolutionText(response);
            this._setNpcDialogueProviderTrace(
                `Quality：${qualityText}｜Resolve：${resolutionText}｜Trace：${(response.providerTrace ?? []).join(' > ') || '-'}`
            );
            if (!response.fallbackUsed) {
                services().event.emit(EVENT_NPC_INTERACTION_COMPLETED, {
                    saveId: this._npcDialogueMemorySaveId,
                    generalId: this._npcDialogueSelectedGeneral.id,
                    eventType: 'dialogue_test',
                    summary: `對話測試｜${this._npcDialogueSelectedGeneral.name ?? this._npcDialogueSelectedGeneral.id}｜${this._npcDialogueSelectedKeyword.label}｜${this._npcDialogueSelectedContext?.label ?? '預設情境'}`,
                    keywords: response.usedKeywords.map((keyword) => keyword.keywordKey),
                    playerAction: `speechContext=${requestedSpeechContextMode}, locale=${response.locale ?? this._npcDialogueLocale}`,
                    generalReaction: response.text,
                    isMilestone: false,
                    fallbackUsed: response.fallbackUsed,
                });
            }
            if (spoken) services().event.emit('SHOW_TOAST', { message: spoken, duration: 4 });
            if (!response.fallbackUsed) {
                void applyInsightFromDialogue(response.generalId, response.text, this._npcDialogueSelectedGeneral.name ?? response.generalId);
            }
            UCUFLogger.info(LogCategory.DATA, '[GeneralListComposite] npc dialogue response', {
                generalId: response.generalId,
                selectedKeywordKey: this._npcDialogueSelectedKeyword.keywordKey,
                selectedContextKey: this._npcDialogueSelectedContext?.contextKey ?? null,
                saveId: this._npcDialogueMemorySaveId,
                locale: response.locale ?? this._npcDialogueLocale,
                requestedSpeechContextMode,
                speechContextMode: response.speechContextMode ?? null,
                requestedModelPreset,
                llmModelPreset: response.llmModelPreset ?? null,
                evidenceRefs: response.evidenceRefs,
                usedEvidenceRefs: response.usedEvidenceRefs ?? [],
                unresolvedEvidenceRefs: response.unresolvedEvidenceRefs ?? [],
                resolutionTrace: response.resolutionTrace ?? [],
                usedKeywords: response.usedKeywords,
                provider: response.provider ?? null,
                model: response.model ?? null,
                providerTrace: response.providerTrace ?? [],
                qualityWarnings: response.qualityWarnings ?? [],
                presetMismatch,
                repairUsed: response.repairUsed ?? false,
                fallbackUsed: response.fallbackUsed,
            });
        } catch (error) {
            this._setNpcDialogueHint('對話測試失敗，請確認 NPC brain server。');
            this._setNpcDialogueProvider('Provider：request-failed');
            this._setNpcDialogueProviderTrace(`Quality：request-failed｜Trace：${this._npcDialogueErrorPreview(error)}`);
            services().event.emit('SHOW_TOAST', { message: '對話測試失敗', duration: 2.5 });
            UCUFLogger.warn(LogCategory.DATA, '[GeneralListComposite] npc dialogue request failed', { error });
        }
    }

    private _hideNpcDialogueKeywordMenu(): void {
        if (this._npcDialogueMenuNode) {
            this._npcDialogueMenuNode.active = false;
        }
    }

    private _cycleNpcDialogueLocale(): void {
        const currentIndex = NPC_DIALOGUE_LOCALE_OPTIONS.findIndex(option => option.value === this._npcDialogueLocale);
        const nextOption = NPC_DIALOGUE_LOCALE_OPTIONS[(currentIndex + 1) % NPC_DIALOGUE_LOCALE_OPTIONS.length];
        this._npcDialogueLocale = nextOption.value;
        this._syncNpcDialogueModeLabels();
        this._setNpcDialogueHint(`語系已切換：${nextOption.label}`);
    }

    private _syncNpcDialogueModeLabels(): void {
        if (this._npcDialogueLocaleLabel) {
            this._npcDialogueLocaleLabel.string = this._npcDialogueLocaleButtonText();
        }
        if (this._npcDialogueSpeechContextLabel) {
            this._npcDialogueSpeechContextLabel.string = this._npcDialogueSpeechContextButtonText();
        }
        if (this._npcDialogueModelLabel) {
            this._npcDialogueModelLabel.string = this._npcDialogueModelButtonText();
        }
    }

    private _npcDialogueLocaleButtonText(): string {
        const option = NPC_DIALOGUE_LOCALE_OPTIONS.find(item => item.value === this._npcDialogueLocale);
        return `語系：${option?.label ?? this._npcDialogueLocale}`;
    }

    private _npcDialogueSpeechContextButtonText(): string {
        const option = NPC_DIALOGUE_SPEECH_CONTEXT_OPTIONS.find(item => item.value === this._npcDialogueSpeechContextMode);
        return `情境：${option?.label ?? this._npcDialogueSpeechContextMode}`;
    }

    private _npcDialogueModelButtonText(): string {
        const option = NPC_DIALOGUE_MODEL_OPTIONS.find(item => item.value === this._npcDialogueModelPreset);
        return `模型：${option?.label ?? this._npcDialogueModelPreset}`;
    }

    private _npcDialogueModelPresetLabel(preset: NpcDialogueModelPreset | string | null | undefined): string {
        const option = NPC_DIALOGUE_MODEL_OPTIONS.find(item => item.value === preset);
        return option?.label ?? preset ?? 'missing';
    }

    private _npcDialogueResolutionText(response: NpcDialogueResponse): string {
        const unresolvedCount = (response.unresolvedEvidenceRefs ?? []).length;
        const trace = (response.resolutionTrace ?? []).slice(-2).join(' > ') || '-';
        return unresolvedCount > 0 ? `unresolved=${unresolvedCount}; ${trace}` : trace;
    }

    private _npcDialogueProviderButtonText(response: NpcDialogueResponse, requestedPreset: NpcDialogueModelPreset): string {
        const provider = response.provider ?? 'unknown';
        const model = response.model ? `/${response.model}` : '';
        const actualPreset = response.llmModelPreset ?? 'missing';
        const presetText = actualPreset === requestedPreset
            ? this._npcDialogueModelPresetLabel(actualPreset)
            : `${this._npcDialogueModelPresetLabel(requestedPreset)}→${this._npcDialogueModelPresetLabel(actualPreset)}`;
        return `Provider：${provider}${model} / preset：${presetText} / repair：${response.repairUsed ? 'yes' : 'no'} / fallback：${response.fallbackUsed ? 'yes' : 'no'}`;
    }

    private _npcDialogueErrorPreview(error: unknown): string {
        const message = error instanceof Error ? error.message : String(error);
        return message.length > 120 ? `${message.slice(0, 117)}...` : message;
    }

    private _setNpcDialogueStatus(text: string): void {
        if (this._npcDialogueStatusLabel) {
            this._npcDialogueStatusLabel.string = text;
        }
    }

    private _setNpcDialogueKeywordLabel(text: string): void {
        if (this._npcDialogueKeywordLabel) {
            this._npcDialogueKeywordLabel.string = text;
        }
    }

    private _setNpcDialogueHint(text: string): void {
        if (this._npcDialogueHintLabel) {
            this._npcDialogueHintLabel.string = text;
        }
    }

    private _setNpcDialogueProvider(text: string): void {
        if (this._npcDialogueProviderLabel) {
            this._npcDialogueProviderLabel.string = text;
        }
    }

    private _setNpcDialogueProviderTrace(text: string): void {
        if (this._npcDialogueProviderTraceLabel) {
            this._npcDialogueProviderTraceLabel.string = text;
        }
    }

    private _setWidgetTop(relativePath: string, top: number): void {
        const node = this.node.getChildByPath(this._mainPath(relativePath));
        const widget = node?.getComponent(Widget);
        if (!widget) {
            return;
        }
        widget.top = top;
        widget.updateAlignment();
    }

    private _categoryLabel(category: string): string {
        switch (category) {
            case 'person': return '人物';
            case 'item': return '物品';
            case 'event': return '事件';
            case 'location': return '地點';
            case 'creature': return '生物';
            default: return category;
        }
    }

    // ── 排序 ─────────────────────────────────────────────────

    /** 陣營篩選（原本的 filterMode）；篩選鈕計數也以這一批為基準 */
    private _factionFiltered(): GeneralConfig[] {
        return this._allGenerals.filter((general) => {
            switch (this._filterMode) {
                case 'player':
                    return general.faction === 'player';
                case 'enemy':
                    return general.faction === 'enemy';
                case 'all':
                default:
                    return true;
            }
        });
    }

    private _sortedList(): GeneralConfig[] {
        // 篩選鈕只隱藏列：先篩、再排序，所以切換篩選鈕後排序不變
        const faction = this._factionFiltered();
        const list = this.chipFilterEnabled ? filterRosterByChip(faction, this._rosterChip, this._rosterChipFacts()) : faction;
        if (!this._sortKey) return list;
        // 缺值一律排最後，避免數字與字串混比造成排序錯亂（PROG-2-1882）
        return sortGenerals(list, this._sortKey, this._sortAsc);
    }

    // ── 工具 ─────────────────────────────────────────────────

    private _getRowLabel(row: Node, nodeName: string): Label | null {
        return row.getChildByName(nodeName)?.getComponent(Label) ?? null;
    }

    /** 在節點上掛（或更新）共用五維圖示；貼圖走 resources，載入前不顯示 */
    private _applyStatIcon(host: Node, iconPath: string, size: number, x: number, y = 0): void {
        let iconNode = host.getChildByName(STAT_ICON_NODE_NAME);
        if (!iconNode) {
            iconNode = new Node(STAT_ICON_NODE_NAME);
            iconNode.layer = host.layer; // 不設圖層的話畫面相機看不到
            iconNode.addComponent(UITransform).setContentSize(size, size);
            host.addChild(iconNode);
        }
        iconNode.setPosition(x, y, 0);
        const sprite = iconNode.getComponent(Sprite) ?? iconNode.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        void services().resource.loadSpriteFrame(iconPath.replace(/\/texture$/, ''), { preferTextureFallback: true }).then((frame) => {
            if (frame && sprite.isValid) sprite.spriteFrame = frame;
        }).catch(() => undefined);
    }

    private _resolveMainRoot(): Node | null {
        return this.node.getChildByPath(`__safeArea/${LIST_ROOT_NAME}`)
            ?? this.node.getChildByName(LIST_ROOT_NAME);
    }

    private _mainPath(path: string): string {
        const rootPath = this._resolveMainRoot()?.parent?.name === '__safeArea'
            ? `__safeArea/${LIST_ROOT_NAME}`
            : LIST_ROOT_NAME;
        return `${rootPath}/${path}`;
    }

    private _bestTroop(g: GeneralConfig): string {
        const apt = g.troopAptitude;
        if (!apt) return '—';
        const TROOP_ZH: Record<string, string> = {
            CAVALRY:  '騎兵', INFANTRY: '步兵', ARCHER:   '弓兵',
            SIEGE:    '攻城', NAVY:     '水軍', CHARIOT:  '戰車',
            ENGINEER: '工兵',
        };
        const TROOP_KEY: Record<string, string> = {
            CAVALRY: 'ui.general.ux.apt_troop_cavalry', INFANTRY: 'ui.general.ux.apt_troop_infantry', ARCHER: 'ui.general.ux.apt_troop_archer',
            SIEGE: 'ui.deployForm.unit.SIEGE', NAVY: 'ui.general.ux.apt_troop_navy', CHARIOT: 'ui.roster.troop.chariot',
            ENGINEER: 'battle.troop.engineer',
        };
        let bestKey = '';
        let bestRank = -1;
        for (const [tKey, grade] of Object.entries(apt)) {
            const rank = APTITUDE_ORDER[grade as string] ?? 0;
            if (rank > bestRank) { bestRank = rank; bestKey = tKey; }
        }
        if (!bestKey) return '—';
        const zh    = TROOP_ZH[bestKey] ? fmtTr(TROOP_KEY[bestKey], TROOP_ZH[bestKey]) : bestKey;
        const grade = apt[bestKey];
        return `${zh} ${grade}`;
    }
}
