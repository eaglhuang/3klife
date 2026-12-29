/**
 * LobbyScene sortie setup (split step 6): the sortie loadout window (mount, open/confirm/cancel/close/refresh,
 * roster strip tap, combo roster, pre-battle weights). Moved from LobbyScene.ts; behavior-neutral. State fields stay on
 * LobbyScene and are reached through LobbySortieSetupContext (replaces `this`). LobbyScene keeps one-line delegating stubs.
 */
import { firstYearSortieFood } from '../../../core/systems/FirstYearFlow';
import { Canvas, type Node, UITransform, Widget, view } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { getBattleSkillPresentation } from '../../../shared/BattleSkillPresentation';
import { GAME_SESSION_EVENTS } from '../../../core/managers/GameSession';
import { Faction, TROOP_COUNTER_MAP } from '../../../core/config/Constants';
import { GeneralUnit } from '../../../core/models/GeneralUnit';
import { BattleSkillSourceTranslator } from '../../../battle/skills/adapters/BattleSkillSourceTranslator';
import { ultimateDisplayName } from '../../../battle/shared/UltimateNameLabel';
import { bindHeldTallyInstances, buildTallyCardCatalog } from '../../../core/config/TallyCardCatalog';
import { mainTerrainOf, type TallyVerdict } from '../../../core/systems/TallyMatchup';
import type { TallyCardData } from '../../../shared/TallyCardContract';
import type { Weather } from '../../../shared/CommonEnums';
import type { GeneralConfig } from '../../../core/models/GeneralUnit';
import { parsePreBattleWeights, type PreBattleWeights } from '../../../core/systems/PreBattleRecommend';
import { comboHandSources, listCombos } from '../../../core/systems/ComboRoster';
import { COMBO_ULTIMATE_MULTIPLIER, COMBO_ULTIMATE_PAIRS } from '../../../battle/shared/ComboUltimate';
import { UCUFLogger, LogCategory } from '../../../core/utils/UCUFLogger';
import { EncounterConfig, firstBattleOpensLoadout, isTutorialBattle, type SortieLoadoutGate } from '../../../shared/BattleEntryParams';
import { ComboRosterPanel } from '../../components/ComboRosterPanel';
import { SkillExplainCard } from '../../components/SkillExplainCard';
import type { UIScreenPreviewHost } from '../../components/UIScreenPreviewHost';
import { applyFlowView } from '../../core/NurtureFlowViewApplier';
import { SortieMoreMenu, SortiePickSheet } from '../../components/SortieSheets';
import { openSortieNamePick, sortieNamePickEnabled, type SortieNamePickHandle } from '../../components/SortieNamePickPanel';
import { SORTIE_FORMATION_SLOT, sortieFormationActionsOf } from '../../core/SortieFormationActions';
import { SortieDeckSheet } from '../../components/SortieDeckSheet';
import { paintTallyCard } from '../../components/TallyCardPainter';
import { SORTIE_PICK_SORTS, type SortiePickRole, type SortiePickSort } from '../../core/SortiePicker';
import { DetailSubWindow } from '../../core/DetailSubWindow';
import { SORTIE_SKILL_HINT_KEYS, buildSortieSkillHintBody, sortieHintLabel, sortieSkillHintOf } from '../../core/SortieSkillHint';
import { dressSortiePage, sortieTallyArt } from '../../core/PremiumSortieSkin';
import { loadTacticDefinitionMap, loadUltimateDefinitionMap } from '../../components/general-detail/SkillDefinitionCache';
import { DECK_FILTER_ALL, DECK_FILTER_RECOMMEND, SortieSetupController, type SortieDeckCardInfo, type SortieDeckCell, type SortieMenuId, type SortiePickStripCell, type SortieStripCell } from '../../core/SortieSetupController';
import type { DeckSelectController } from '../../core/DeckSelectController';
import type { LeadSelectController } from '../../core/LeadSelectController';
import type { ScreenButtonBinding } from './LobbyConstants';
import { explainTactic, explainUltimate } from '../../../battle/shared/SkillExplainBuilder';
import { buildBattleHandLoadout } from '../../../battle/views/BattleSceneLoader';
import { commandDeckOf, commandEnemyUnknownText, commandRatingEnabled, commandRows, commandShownTroop, createCommandRatingView, type CommandRatingViewHandle } from '../../components/CommandRatingPanel';
import type { CommandTroop } from '../../../core/systems/CommandRatingSource';
import { troopCommandConfig, troopCommandOn } from '../../../core/config/TroopCommandSwitch';
import { openTallyOverview } from '../../components/TigerTallyComposite';
import type { TallyOverviewPortraitView } from '../../components/TallyOverviewPortraitView';

/** Narrow view of LobbyScene used by the sortie setup window (host mounting, pickers, state slots). */
export interface LobbySortieSetupContext {
    readonly generals: GeneralConfig[];
    readonly encounters: EncounterConfig[];
    readonly sessionEventUnsubscribers: Array<() => void>;
    readonly deckSelect: DeckSelectController<UIScreenPreviewHost> | null;
    readonly leadSelect: LeadSelectController<UIScreenPreviewHost> | null;
    readonly loadoutGate: SortieLoadoutGate;
    currentEncounter(): EncounterConfig | undefined;
    /** 這場的天氣（與戰場同一個種子） */
    encounterWeather(encounter: EncounterConfig): Weather;
    ensureWeatherTable(): Promise<void>;
    mountPreviewScreenHost(hostName: string, screenId: string, bindings?: ScreenButtonBinding[], retain?: boolean): Promise<UIScreenPreviewHost>;
    bringNodeToFront(node: Node): void;
    /** 背景排程還沒建好編成視窗時，叫它現在建 */
    demandSortieMount?(): Promise<void>;
    enterBattle(): Promise<void>;
    onClickEnterBattle(): void;
    sortieFromBattleEntry: boolean;
    /** 編制頁被取消（沒有出戰） */
    onSortieCancelled(): void;
    sortieHost: UIScreenPreviewHost | null;
    sortie: SortieSetupController | null;
    comboRoster: ComboRosterPanel | null;
}

/**
 * 出征編制畫面（PROG-2-0083）：從選主將卡片開啟，挑參謀官 / 後勤官。
 * 候選與加成都在 SortieSetupController（純邏輯），這裡只綁按鈕、套 view。
 */
export function mountSortieSetup(ctx: LobbySortieSetupContext): Promise<void> {
    const running = mounting.get(ctx);
    if (running) return running;
    if (ctx.sortie && ctx.sortieHost) return Promise.resolve();
    const run = buildSortieSetup(ctx).catch((error: unknown) => {
        // 半成品不留著，不然下次會被當成已就緒
        if (ctx.sortieHost) ctx.sortieHost.node.active = false;
        ctx.sortieHost = null;
        ctx.sortie = null;
        throw error;
    }).finally(() => { mounting.delete(ctx); });
    mounting.set(ctx, run);
    return run;
}

async function buildSortieSetup(ctx: LobbySortieSetupContext): Promise<void> {
    const weights = await loadPreBattleWeights();
    const tallyCards: SortieDeckCardInfo[] = Array.from(buildTallyCardCatalog().entries()).map(([cardId, card]) => ({
        cardId,
        name: card.unitName,
        unitType: card.unitType,
        rarity: card.rarity,
        affinity: card.affinity,
        battleSkillId: card.battleSkillId,
    }));
    // 副將可施放招式提示用的戰法與奧義定義（與戰場同一份 JSON）
    const [castTactics, castUltimates] = await Promise.all([loadTacticDefinitionMap(), loadUltimateDefinitionMap()]);
    // 守方 = 大廳開戰用的當前關卡敵將（與開戰時取的 _currentEncounter() 同一來源）
    // 天氣機率表要先到位，這裡顯示的天氣才會和開戰那場一樣
    await ctx.ensureWeatherTable();
    const sortie = new SortieSetupController({
        session: services().session,
        weather: () => { const encounter = ctx.currentEncounter(); return encounter ? ctx.encounterWeather(encounter) : null; },
        isTutorialBattle: () => isTutorialBattle(services().session.clearedStageIds),
        holdSceneGambit: () => ctx.currentEncounter()?.holdSceneGambit === true,
        stageSortieFood: (food) => firstYearSortieFood(food, ctx.currentEncounter(), services().session.isReworkSave()),
        bondHint: {
            battleKind: () => ctx.currentEncounter()?.battleKind,
            pairAffinity: (a, b) => services().session.pairAffinity(a, b),
        },
        deputyCast: (commander) => ({
            tactics: castTactics,
            ultimates: castUltimates,
            primaryTacticId: new BattleSkillSourceTranslator(() => castTactics).resolvePrimarySeedTacticDescriptor(new GeneralUnit({ ...commander, faction: Faction.Player }))?.tacticId ?? null,
            skillName: (skillId, fallback) => { const presented = getBattleSkillPresentation(skillId).name; return presented !== skillId ? presented : fallback; },
            ultimateName: (id, fallback) => ultimateDisplayName(id, fallback, (key, zh) => { const text = services().i18n.t(key); return text === key ? zh : text; }),
        }),
        getEnemyGeneral: () => {
            const enemyId = ctx.currentEncounter()?.enemyGeneralId;
            return enemyId ? ctx.generals.find((g) => g.id === enemyId) ?? null : null;
        },
        matchField: () => {
            const encounter = ctx.currentEncounter();
            const enemy = ctx.generals.find((g) => g.id === encounter?.enemyGeneralId);
            const listed = (encounter?.enemyInitialDeployment ?? []).map((unit) => unit.type);
            // 關卡沒寫開場部隊時，用敵將擅長（S／A）的兵種
            const good = Object.entries(enemy?.troopAptitude ?? {}).filter(([, grade]) => grade === 'S' || grade === 'A').map(([unit]) => unit.toLowerCase());
            return { enemyTroops: listed.length > 0 ? listed : good, weather: encounter ? ctx.encounterWeather(encounter) : null, terrain: mainTerrainOf(encounter?.terrain) };
        },
        // 編制預設（DEP-14）：寫入 GameSession，隨存檔保存
        presets: {
            get: () => services().session.sortiePresets,
            set: (store) => { void services().session.setSortiePresets(store); },
        },
        lookup: (key: string, ...args: string[]) => services().i18n.t(key, ...args),
        // 一鍵推薦（PROG-2-9911）：權重載入失敗時推薦鈕停用，其餘編制照常
        // 首戰指定主將不在名冊時仍可當主將推薦（PROG-2-9913，總PM 裁決 A）
        fixedCommander: () => {
            // 新流程沒指定主將時用名冊裡的人，不用關卡寫死的主將
            const session = services().session;
            if (session.isReworkSave()) {
                const lead = session.resolveLeadGeneralId('');
                return session.roster.find((g) => g.id === lead) ?? null;
            }
            // 只限新手首戰（非首戰的指定主將不在名冊時行為不變）
            if (!firstBattleOpensLoadout(services().session.clearedStageIds, true)) return null;
            const id = ctx.currentEncounter()?.playerGeneralId;
            if (!id || services().session.roster.some((g) => g.id === id)) return null;
            return ctx.generals.find((g) => g.id === id) ?? null;
        },
        prebattle: {
            weights,
            encounters: () => ctx.encounters,
            currentEncounterId: () => ctx.currentEncounter()?.id ?? null,
            cards: () => tallyCards,
        },
        // 一鍵最佳陣容（doc_spec_1603 卡 C）：剋制表沿用 TROOP_COUNTER_MAP，不另造
        best: { counterTable: TROOP_COUNTER_MAP },
    });
    ctx.sortie = sortie;
    ctx.sortieHost = await ctx.mountPreviewScreenHost('SortieSetupHost', 'sortie-setup-screen', [
        { buttonId: 'btnCloseSortie', handler: () => { cancelSortieSetup(ctx); } },
        { buttonId: 'btnPickLead', handler: () => { openPickSheet(ctx, 'commander'); } },
        { buttonId: 'btnPickStrategist', handler: () => { openPickSheet(ctx, 'strategist'); } },
        { buttonId: 'btnPickDeputy', handler: () => { openPickSheet(ctx, 'deputy'); } },
        { buttonId: 'btnPickDeck', handler: () => { openDeckSheet(ctx); } },
        { buttonId: 'btnMore', handler: () => { openMoreMenu(ctx); } },
        { buttonId: 'btnRecommend', handler: () => { void sortie.recommend().then(() => { refreshSortieSetup(ctx); }); } },
        { buttonId: 'btnBestLineup', handler: () => { void sortie.applyBestLineup().then((ok) => { if (ok) offerUndo(ctx); refreshSortieSetup(ctx); }); } },
        { buttonId: 'btnUndoBestLineup', handler: () => { undoBest(ctx); } },
        { buttonId: 'btnConfirmSortie', handler: () => { confirmSortieSetup(ctx); } },
    ]);
    await mountSortieWidgets(ctx, sortie);
    // 開著時轉向：就地換成該方向的版面（按鈕由大廳重綁），再把程式掛的元件與內容補回
    const host = ctx.sortieHost;
    host.rebuildWhileVisible = true;
    const rebind = host.onOrientationRebuilt;
    host.onOrientationRebuilt = (...args) => {
        rebind?.(...args);
        // 總覽頁依開啟時的畫面大小排版，轉向後收掉回到編制頁
        tallyOverviewView?.close();
        tallyOverviewView = null;
        void mountSortieWidgets(ctx, sortie).then(() => { refreshSortieSetup(ctx); });
    };
    const refresh = (): void => { refreshSortieSetup(ctx); };
    // 轉向途中畫布會先給一個暫時尺寸：等尺寸穩定後重套一次，字級照最後的畫面算
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    const onResize = (): void => {
        if (resizeTimer !== null) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => { resizeTimer = null; refresh(); }, 400);
    };
    view.on('canvas-resize', onResize);
    ctx.sessionEventUnsubscribers.push(() => {
        view.off('canvas-resize', onResize);
        if (resizeTimer !== null) clearTimeout(resizeTimer);
    });
    const event = services().event;
    ctx.sessionEventUnsubscribers.push(
        event.on(GAME_SESSION_EVENTS.LeadGeneralChanged, refresh),
        event.on(GAME_SESSION_EVENTS.RosterChanged, refresh),
        event.on(GAME_SESSION_EVENTS.BattleSettled, refresh),
        event.on(GAME_SESSION_EVENTS.DeckChanged, refresh),
        event.on(GAME_SESSION_EVENTS.Loaded, refresh),
    );
}

/** 版面建好後由程式掛上的元件：合攻名單與底部武將頭像列（版面重建後要重掛） */
async function mountSortieWidgets(ctx: LobbySortieSetupContext, sortie: SortieSetupController): Promise<void> {
    await mountComboRoster(ctx, sortie);
    const slot = ctx.sortieHost?.binder?.getNode('sortieExplainSlot') ?? null;
    explainCard = slot ? new SkillExplainCard(slot, () => { openExplainedSkillHint(ctx); }) : null;
    const reason = ctx.sortieHost?.binder?.getNode('recommendReasonLabel');
    // 推薦理由改放解說卡的「理由」頁
    if (reason && explainCard) reason.active = false;
    ctx.comboRoster?.hideEntry();
    pickSheet = null;
    pickRole = null;
    moreMenu = null;
    deckSheet = null;
}

/** 戰前推薦權重（PROG-2-9910 的 JSON）；讀取或驗證失敗回傳 null，編制視窗的推薦鈕會停用 */
async function loadPreBattleWeights(): Promise<PreBattleWeights | null> {
    try {
        return parsePreBattleWeights(await services().resource.loadJson<unknown>('data/prebattle-recommend-weights'));
    } catch (error) {
        UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 戰前推薦權重載入失敗', error);
        return null;
    }
}

/** 大廳「出征編組」與選主將入口：開同一個視窗但不帶旗標，確認只關窗不進戰場（PROG-2-11953） */
export function openSortieSetupFromLobby(ctx: LobbySortieSetupContext): void {
    ctx.onSortieCancelled();
    ctx.sortieFromBattleEntry = false;
    if (sortieReady(ctx)) { openSortieSetup(ctx); return; }
    // 連點：上一次還在載就不再排一次（免得跳兩次提示）
    if (opening.has(ctx)) return;
    opening.add(ctx);
    void ensureSortieSetup(ctx).then((ready) => {
        opening.delete(ctx);
        if (ready) openSortieSetup(ctx);
        else services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.sortie.load_failed', '載入失敗，再試一次'), duration: 3 });
    });
}

const opening = new WeakSet<LobbySortieSetupContext>();
/** 進行中的掛載：背景排程與點擊補建共用同一次 */
const mounting = new WeakMap<LobbySortieSetupContext, Promise<void>>();

const sortieReady = (ctx: LobbySortieSetupContext): boolean => !!(ctx.sortie && ctx.sortieHost) && !mounting.has(ctx);

/** 編成視窗還沒掛好（背景建構中，或上次載入失敗）就等它或重建；回傳能不能開。失敗下次再按會重載 */
export async function ensureSortieSetup(ctx: LobbySortieSetupContext): Promise<boolean> {
    if (sortieReady(ctx)) return true;
    try {
        await ctx.demandSortieMount?.();
    } catch {
        // 背景那次失敗（排程器記過了）：下面自己重建
    }
    try {
        await mountSortieSetup(ctx);
    } catch (error) {
        UCUFLogger.warn(LogCategory.UI, '[LobbyScene] 出征編制載入失敗', error);
        return false;
    }
    return sortieReady(ctx);
}

export function openSortieSetup(ctx: LobbySortieSetupContext): void {
    const host = ctx.sortieHost;
    if (!host || !ctx.sortie) {
        return;
    }
    ctx.sortie.open();
    host.node.active = true;
    ctx.bringNodeToFront(host.node);
    refreshSortieSetup(ctx);
}

/**
 * 新手首戰的出戰（PROG-2-9912）：先開戰前編成視窗並預填一鍵推薦，玩家按「確認出戰」後才進戰場。
 * 編成視窗是背景掛載的面板，_openSortieSetup 會先補建；補建失敗時不擋玩家，直接進戰場。
 */
export async function openFirstBattleLoadout(ctx: LobbySortieSetupContext): Promise<void> {
    try {
        // 載不到就照舊不擋玩家，往下直接進戰場
        if (!sortieReady(ctx)) await ensureSortieSetup(ctx);
        openSortieSetup(ctx);
    } catch (error) {
        UCUFLogger.warn(LogCategory.UI, '[LobbyScene] 首戰編成視窗開啟失敗，改直接進戰場', error);
        void ctx.enterBattle();
        return;
    }
    const sortie = ctx.sortie;
    if (!ctx.sortieHost || !sortie) {
        void ctx.enterBattle();
        return;
    }
    await sortie.recommend();
    refreshSortieSetup(ctx);
}

/**
 * 編成視窗的「確認出戰」（PROG-2-9912、PROG-2-11953）：
 * 戰前入口確認 → 旗標設 true；教學戰直接進戰場，其餘進模式彈窗（不再重開編制）。
 * 大廳「出征編組」入口開的視窗不帶旗標，確認只關窗、不進戰場（規格 §7.2-4）。
 */
export function confirmSortieSetup(ctx: LobbySortieSetupContext): void {
    closeSortieSetup(ctx);
    if (!ctx.sortieFromBattleEntry) return;
    ctx.sortieFromBattleEntry = false;
    const encounter = ctx.currentEncounter();
    ctx.loadoutGate.confirm(encounter?.id);
    if (firstBattleOpensLoadout(services().session.clearedStageIds, !!encounter)) {
        void ctx.enterBattle();
        return;
    }
    ctx.onClickEnterBattle();
}

/** 編成視窗的「取消」：關窗並把本次已確認旗標歸零 */
export function cancelSortieSetup(ctx: LobbySortieSetupContext): void {
    closeSortieSetup(ctx);
    ctx.sortieFromBattleEntry = false;
    ctx.loadoutGate.reset();
    ctx.onSortieCancelled();
}

/** 編制頁的虎符總覽（橫直版）：開在編制頁之上，✕ 回到編制頁；關窗時一併收掉 */
let tallyOverviewView: TallyOverviewPortraitView | null = null;

function openSortieTallyOverview(ctx: LobbySortieSetupContext): void {
    if (tallyOverviewView?.isOpen) return;
    let canvas: Node | null = ctx.sortieHost?.binder?.getNode('btnMore') ?? null;
    while (canvas && !canvas.getComponent(Canvas)) canvas = canvas.parent;
    if (!canvas) return;
    const session = services().session;
    const { cards } = buildBattleHandLoadout(session.deck, '', session.tallyCards);
    void openTallyOverview(canvas, cards, () => null, () => { tallyOverviewView = null; })
        .then((view) => { tallyOverviewView = view; });
}

export function closeSortieSetup(ctx: LobbySortieSetupContext): void {
    tallyOverviewView?.close();
    tallyOverviewView = null;
    ctx.comboRoster?.close();
    closeSheets();
    if (ctx.sortieHost) {
        ctx.sortieHost.node.active = false;
    }
    ctx.deckSelect?.close();
    const leadSelectHost = ctx.leadSelect?.host;
    if (leadSelectHost) leadSelectHost.node.active = false;
}

export function refreshSortieSetup(ctx: LobbySortieSetupContext): void {
    const binder = ctx.sortieHost?.binder;
    if (!binder || !ctx.sortie || !ctx.sortieHost?.node.active) {
        return;
    }
    applyFlowView(binder, ctx.sortie.getView());
    const undo = binder.getNode('btnUndoBestLineup');
    if (undo) undo.active = undoOffered && ctx.sortie.getView().enabled.btnUndoBestLineup === true;
    ctx.comboRoster?.refresh();
    refreshPickSheet(ctx);
    namePick?.refresh();
    if (deckSheet?.isOpen) refreshDeckSheet(ctx);
    // 要在外觀套用之前：四維列讓出位置後才排圖示
    if (commandRatingEnabled()) refreshCommandRating(ctx);
    dressSortieLook(ctx);
    void refreshExplainCard(ctx);
}

/** 一鍵最佳之後，「復原」鈕只露出幾秒；之後仍可從「更多」復原 */
const UNDO_OFFER_MS = 5000;
let undoOffered = false;
let undoTimer: ReturnType<typeof setTimeout> | null = null;

function offerUndo(ctx: LobbySortieSetupContext): void {
    stopUndoOffer();
    undoOffered = true;
    undoTimer = setTimeout(() => { stopUndoOffer(); refreshSortieSetup(ctx); }, UNDO_OFFER_MS);
}

function stopUndoOffer(): void {
    if (undoTimer !== null) clearTimeout(undoTimer);
    undoTimer = null;
    undoOffered = false;
}

function undoBest(ctx: LobbySortieSetupContext): void {
    stopUndoOffer();
    void ctx.sortie?.undoBestLineup().then(() => { refreshSortieSetup(ctx); });
}

/** 換將頭像列：點人物開啟，選了立刻換，按完成或點外面收起 */
let pickSheet: SortiePickSheet | null = null;
let pickRole: SortiePickRole | null = null;
let pickSortIndex = 0;
let moreMenu: SortieMoreMenu | null = null;
/** 點名直選面板（預覽版開關） */
let namePick: SortieNamePickHandle | null = null;

const PICK_SORT_TEXTS: Readonly<Record<SortiePickSort, readonly [string, string]>> = {
    recommend: ['sortie.pick.sort.recommend', '排序：推薦'],
    power: ['sortie.pick.sort.power', '排序：能力高'],
    rank: ['sortie.pick.sort.rank', '排序：官階'],
};
const PICK_TEXTS: Readonly<Record<SortiePickRole, { title: [string, string]; hint: [string, string] }>> = {
    commander: { title: ['sortie.pick.title.commander', '換主將'], hint: ['sortie.pick.hint.commander', '統率越高，能帶的兵越多'] },
    strategist: { title: ['sortie.pick.title.strategist', '換參謀官'], hint: ['sortie.pick.hint.strategist', '智力、政治越高，計謀點越多'] },
    deputy: { title: ['sortie.pick.title.deputy', '換後勤官'], hint: ['sortie.pick.hint.deputy', '統率、政治越高，軍糧越多'] },
};

function closeSheets(): void {
    pickRole = null;
    namePick?.close();
    namePick = null;
    pickSheet?.close();
    moreMenu?.close();
    deckSheet?.close();
    stopUndoOffer();
    commandView?.close();
}

/** 統兵評價（預覽版 ?commandRating=1）：小牌在主將四維旁，敵將沒有打探資料所以顯示「？」 */
let commandView: CommandRatingViewHandle | null = null;
let commandPicked: CommandTroop | null = null;
let commandDeckKey = '';

export function refreshCommandRating(ctx: LobbySortieSetupContext): void {
    const binder = ctx.sortieHost?.binder;
    const sortie = ctx.sortie;
    const stats = binder?.getNode('sortieLeadStats');
    if (!binder || !sortie) return;
    const sub = binder.getLabel('sortieEncounterSub');
    if (sub && ctx.currentEncounter()?.enemyGeneralId) {
        sub.string = [sub.string, commandEnemyUnknownText()].filter(Boolean).join('　');
    }
    if (!stats) return;
    commandView ??= createCommandRatingView((from) => canvasOf(from) ?? from, (troop) => { commandPicked = troop; refreshSortieSetup(ctx); });
    const general = sortie.commander();
    if (!general) { commandView.show(stats, null); return; }
    const session = services().session;
    const ids = sortie.deckSlotCells().flatMap((cell) => (cell ? [cell.cardId] : []));
    // 換了虎符就回到跟著卡組走
    if (ids.join() !== commandDeckKey) { commandDeckKey = ids.join(); commandPicked = null; }
    const faces = tallyFaceOf(ids);
    const deck = commandDeckOf(ids.flatMap((id) => faces.get(id) ?? []), session.tallyCards);
    const encounter = ctx.currentEncounter();
    const strategist = session.getSortieSupportSummary(general.id).strategist;
    const rows = commandRows(general, deck, {
        strategist: strategist ? { int: strategist.int ?? strategist.stats?.int ?? 0, pol: strategist.pol ?? strategist.stats?.pol ?? 0 } : null,
        terrain: mainTerrainOf(encounter?.terrain),
        weather: encounter ? ctx.encounterWeather(encounter) : null,
        // 統軍加成：開關、權重表、武將輸入都和戰場共用（?troopCommand=1）
        troopCommand: troopCommandOn() ? troopCommandConfig() : null,
        battleConfig: troopCommandOn() ? session.getBattleConfig(general.id, general.faction) : null,
    });
    commandView.show(stats, { name: general.name, rows, current: commandShownTroop(rows, commandPicked, deck) });
}

function openPickSheet(ctx: LobbySortieSetupContext, role: SortiePickRole): void {
    const card = ctx.sortieHost?.binder?.getNode('sortieCard');
    const sortie = ctx.sortie;
    if (!card || !sortie) return;
    if (role !== 'commander' && sortieNamePickEnabled()) { openNamePick(ctx, sortie, role); return; }
    pickRole = role;
    pickSortIndex = 0;
    const apply = (id: string | null): void => {
        if (pickRole) void sortie.pick(pickRole, id).then(() => { refreshSortieSetup(ctx); });
    };
    if (!pickSheet?.node.isValid) {
        pickSheet = new SortiePickSheet(card, {
            onPick: apply,
            onInfo: (cell) => { onPickBlocked(ctx, cell); },
            onSort: () => { pickSortIndex = (pickSortIndex + 1) % SORTIE_PICK_SORTS.length; refreshPickSheet(ctx); },
            onClear: () => { apply(null); },
            onDone: () => { pickRole = null; pickSheet?.close(); },
        });
    }
    refreshPickSheet(ctx);
}

/** 掛在畫布上：編制頁轉向重建時面板不會跟著被拆掉 */
function openNamePick(ctx: LobbySortieSetupContext, sortie: SortieSetupController, role: 'strategist' | 'deputy'): void {
    const host = ctx.sortieHost?.node;
    if (!host) return;
    let canvas: Node | null = host;
    while (canvas && !canvas.getComponent(Canvas)) canvas = canvas.parent;
    closeSheets();
    const [key, zh] = PICK_TEXTS[role].title;
    namePick = openSortieNamePick(canvas ?? host, {
        title: { key, zhTW: zh },
        slot: SORTIE_FORMATION_SLOT[role],
        actions: sortieFormationActionsOf(sortie),
        currentId: () => sortie.pickCells(role).find((cell) => cell.selected)?.id ?? null,
        notice: () => sortie.getView().texts.sortieNotice ?? '',
        onChosen: () => { refreshSortieSetup(ctx); },
        onClose: () => { namePick = null; },
    });
}

function refreshPickSheet(ctx: LobbySortieSetupContext): void {
    if (!pickRole || !pickSheet || !ctx.sortie) return;
    const { i18n } = services();
    const texts = PICK_TEXTS[pickRole];
    const sort = SORTIE_PICK_SORTS[pickSortIndex];
    const [key, zh] = PICK_SORT_TEXTS[sort];
    const cells = ctx.sortie.pickStripCells(pickRole, sort);
    pickSheet.show({
        title: i18n.tr(texts.title[0], texts.title[1]),
        hint: i18n.tr(texts.hint[0], texts.hint[1]),
        sortLabel: i18n.tr(key, zh),
        clearLabel: i18n.tr('sortie.pick.clear', '清空'),
        doneLabel: i18n.tr('sortie.pick.done', '完成'),
        canClear: pickRole !== 'commander' && cells.some((cell) => cell.selected),
        cells,
    });
}

function openMoreMenu(ctx: LobbySortieSetupContext): void {
    const card = ctx.sortieHost?.binder?.getNode('sortieCard');
    const sortie = ctx.sortie;
    if (!card || !sortie) return;
    const items = sortie.menuItems().map((item) => (item.id === 'combo' ? { ...item, label: ctx.comboRoster?.entryText ?? '' } : item));
    const run: Record<SortieMenuId, () => void> = {
        undo: () => { undoBest(ctx); },
        savePreset: () => { sortie.savePreset(); refreshSortieSetup(ctx); },
        applyPreset: () => { sortie.applyPreset(); refreshSortieSetup(ctx); },
        // 邀請援軍（PROG-2-11964、PROG-2-12182）：對盟友發邀請，結果走 sortieNotice
        invite: () => { sortie.invite(); refreshSortieSetup(ctx); },
        tally: () => { openSortieTallyOverview(ctx); },
        combo: () => { ctx.comboRoster?.open(); },
        sceneGambit: () => { void sortie.toggleSceneGambit().then(() => { refreshSortieSetup(ctx); }); },
    };
    moreMenu = new SortieMoreMenu(card, items, (id) => { run[id](); }, (item) => {
        sortie.explainBlocked(item.reason ?? '');
        refreshSortieSetup(ctx);
    });
}

/** 選虎符面板：按兵種篩選，點卡放進或拿出卡組 */
let deckSheet: SortieDeckSheet | null = null;
let deckFilter: string = DECK_FILTER_ALL;
let deckHint = '';
const DECK_TROOP_SHORT: Readonly<Record<string, string>> = { cavalry: '騎', infantry: '步', pikeman: '槍', shield: '盾', archer: '弓', navy: '水' };
const DECK_FILTERS = Object.keys(DECK_TROOP_SHORT);

/** 畫面用的虎符資料：持有的卡用自己的星級與品質 */
function tallyFaceOf(cardIds: readonly string[]): Map<string, TallyCardData> {
    const catalog = buildTallyCardCatalog();
    const cards = cardIds.map((id) => catalog.get(id)).filter((card): card is TallyCardData => !!card);
    return new Map(bindHeldTallyInstances(cards, services().session.tallyCards).map((card) => [card.tacticId!, card]));
}

function verdictText(verdict: TallyVerdict): string {
    const { i18n } = services();
    if (verdict === 'recommend') return i18n.tr('sortie.match.recommend', '推薦');
    if (verdict === 'good') return i18n.tr('sortie.match.good', '優勢');
    return verdict === 'bad' ? i18n.tr('sortie.match.bad', '劣勢') : '';
}

function deckFaces(cells: ReadonlyArray<SortieDeckCell | null>): Array<{ data: TallyCardData; verdict: TallyVerdict; verdictText: string } | null> {
    const faces = tallyFaceOf(cells.flatMap((cell) => (cell ? [cell.cardId] : [])));
    return cells.map((cell) => {
        const data = cell ? faces.get(cell.cardId) : undefined;
        return cell && data ? { data, verdict: cell.verdict, verdictText: verdictText(cell.verdict) } : null;
    });
}

function openDeckSheet(ctx: LobbySortieSetupContext): void {
    const card = ctx.sortieHost?.binder?.getNode('sortieCard');
    const sortie = ctx.sortie;
    if (!card || !sortie) return;
    deckFilter = DECK_FILTER_ALL;
    deckHint = '';
    if (!deckSheet?.node.isValid) {
        deckSheet = new SortieDeckSheet(card, DECK_FILTERS, {
            onToggle: (cell) => {
                void sortie.toggleDeckPick(cell.cardId).then((outcome) => {
                    deckHint = outcome === 'full' ? services().i18n.tr('sortie.deck.full', '卡組滿了，先點一張已選的拿出來') : outcome === 'pending' ? services().i18n.tr('sortie.tally.pending', '這張兵符還沒開放，先換別張') : deckReason(cell);
                    refreshSortieSetup(ctx);
                }).catch((error) => { UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 卡組存檔失敗', error); });
            },
            onReason: (cell) => { deckHint = deckReason(cell); refreshDeckSheet(ctx); },
            // 「推薦」再按一次就看回全部（卡少時沒有「全部」鈕）
            onFilter: (id) => {
                deckFilter = id === deckFilter ? DECK_FILTER_ALL : id;
                deckHint = '';
                if (id === DECK_FILTER_RECOMMEND && sortie.deckPickCells(id).length === 0) {
                    deckFilter = DECK_FILTER_ALL;
                    deckHint = services().i18n.tr('sortie.deck.noRecommend', '這場沒有特別推薦的虎符');
                }
                refreshDeckSheet(ctx);
            },
            onDone: () => { deckSheet?.close(); },
            paint: (host, cell) => {
                const data = tallyFaceOf(sortie.deckPickCells().map((c) => c.cardId)).get(cell.cardId);
                if (data) void paintTallyCard(host, data, { font: 36, art: () => sortieTallyArt(data.unitName) });
            },
        });
    }
    refreshDeckSheet(ctx);
}

function deckReason(cell: SortieDeckCell): string {
    return `${cell.name}：${cell.reason || services().i18n.tr('sortie.match.even', '這場沒有特別有利或不利')}`;
}

function deckFilterText(id: string): string {
    const { i18n } = services();
    if (id === DECK_FILTER_RECOMMEND) return verdictText('recommend');
    if (id === DECK_FILTER_ALL) return i18n.t('ui.academy.deck.filter.all');
    return i18n.tr(`sortie.deck.troop.${id}`, DECK_TROOP_SHORT[id]);
}

function refreshDeckSheet(ctx: LobbySortieSetupContext): void {
    if (!deckSheet || !ctx.sortie) return;
    const { i18n } = services();
    deckSheet.show({
        title: ctx.sortie.deckTitle(),
        hint: deckHint || i18n.tr('sortie.deck.pickHint', '點卡片放進或拿出；點角標看原因'),
        doneLabel: i18n.tr('sortie.pick.done', '完成'),
        filters: ctx.sortie.deckFilters(DECK_FILTERS).map((id) => ({ id, label: deckFilterText(id) })),
        filter: deckFilter,
        cells: ctx.sortie.deckPickCells(deckFilter),
        verdictText: (cell) => verdictText(cell.verdict),
    });
}

/** 編制頁的招式解說卡：看目前主將 */
let explainCard: SkillExplainCard | null = null;

function explainedGeneralId(ctx: LobbySortieSetupContext): string | null {
    return ctx.sortie?.commander()?.id ?? null;
}

function generalById(ctx: LobbySortieSetupContext, id: string): GeneralConfig | undefined {
    const found = (services().session.roster ?? []).find((g) => g.id === id) ?? ctx.generals.find((g) => g.id === id);
    return found ? services().session.withHeirArt?.(found) ?? found : undefined;
}

async function refreshExplainCard(ctx: LobbySortieSetupContext): Promise<void> {
    const card = explainCard;
    const slot = card?.node.parent;
    const id = explainedGeneralId(ctx);
    if (!card || !slot) return;
    if (!id) { card.node.active = false; return; }
    try {
        const [tactics, ultimates, numbers] = await Promise.all([
            loadTacticDefinitionMap(), loadUltimateDefinitionMap(),
            services().resource.loadJson<{ NumericalConfig?: { Ult_Base_Power?: Record<string, number> } }>('data/numerical-config'),
        ]);
        // 等資料時可能已換人或版面已重建
        if (card !== explainCard || !card.node.isValid || id !== explainedGeneralId(ctx)) return;
        const general = generalById(ctx, id);
        const hint = sortieSkillHintOf(general, ultimates);
        const choice = hint.choices[0];
        const ultimate = choice?.ultimateId ? ultimates.get(choice.ultimateId)
            : Array.from(ultimates.values()).find((u) => choice && u.battleSkillId === choice.skillId);
        const tactic = hint.tacticIds.length > 0 ? tactics.get(hint.tacticIds[0]) : undefined;
        const box = slot.getComponent(UITransform);
        slot.getComponent(Widget)?.updateAlignment();
        if (!box) return;
        const i18n = services().i18n;
        const desc = tactic?.descKey ? i18n.t(tactic.descKey) : undefined;
        card.setContent({
            generalId: id,
            ultimate: ultimate ? explainUltimate(ultimate, {
                basePower: numbers.NumericalConfig?.Ult_Base_Power ?? {},
                level: general?.ultimateSlots?.find((slot) => slot.ultimateId === ultimate.id)?.ultLevel,
            }) : null,
            tactic: tactic ? explainTactic(tactic, desc === tactic.descKey ? undefined : desc) : null,
            reason: ctx.sortie?.reasonText() ?? null,
        }, box.width, box.height);
    } catch (error) {
        UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 招式解說卡載入失敗', error);
    }
}

function openExplainedSkillHint(ctx: LobbySortieSetupContext): void {
    const id = explainedGeneralId(ctx);
    const node = ctx.sortieHost?.node;
    const general = id ? generalById(ctx, id) : undefined;
    if (general && node) void openSortieSkillHint(ctx, { id: general.id, name: general.name }, node);
}

/** 尊爵外觀與主將／敵將／支援官頭像（只改外觀，可重複呼叫） */
function dressSortieLook(ctx: LobbySortieSetupContext): void {
    const binder = ctx.sortieHost?.binder;
    if (!binder || !ctx.sortie) return;
    const lead = ctx.sortie.commander()?.id ?? null;
    const support = lead ? services().session.getSortieSupportSummary(lead) : null;
    const view = ctx.sortie.getView();
    void dressSortiePage(binder, {
        enemy: ctx.currentEncounter()?.enemyGeneralId ?? null,
        lead,
        strategist: support?.strategist?.id ?? null,
        deputy: support?.deputy?.id ?? null,
    }, deckFaces(ctx.sortie.deckSlotCells()), view.lead, view.locked).catch((error) => { UCUFLogger.warn(LogCategory.UI, '[LobbyScene] 出征編制外觀套用失敗', error); });
}

/** 長按頭像看奧義／戰法；不可出戰者先顯示原因與解決提示（§10.2） */
function onPickBlocked(ctx: LobbySortieSetupContext, cell: SortiePickStripCell): void {
    if (cell.eligible || !cell.reasonText) {
        if (pickSheet) void openSortieSkillHint(ctx, cell, pickSheet.node);
        return;
    }
    const message = cell.fixText ? `${cell.reasonText}：${cell.fixText}` : cell.reasonText;
    services().event.emit('SHOW_TOAST', { message, duration: 3 });
}

/** 往上找掛有 cc.Canvas 的節點；子視窗掛在它底下才會蓋在最上層 */
function canvasOf(start: Node): Node | null {
    let current: Node | null = start;
    while (current) {
        if (current.getComponent('cc.Canvas')) return current;
        current = current.parent;
    }
    return null;
}

let skillHintWindow: DetailSubWindow | null = null;
let skillHintCanvas: Node | null = null;

/** 說明子視窗（全頁共用一個） */
function hintWindowFor(start: Node): DetailSubWindow | null {
    const canvas = canvasOf(start);
    if (!canvas) return null;
    if (!skillHintWindow || skillHintCanvas !== canvas) {
        skillHintWindow?.destroy();
        skillHintWindow = new DetailSubWindow(canvas);
        skillHintCanvas = canvas;
    }
    return skillHintWindow;
}

/** 底列「？」或長按、主將卡「？」：開這位武將的奧義／軍師戰法說明（PROG-2-12588） */
async function openSortieSkillHint(ctx: LobbySortieSetupContext, cell: Pick<SortieStripCell, 'id' | 'name'>, startNode: Node): Promise<void> {
    const hintWindow = hintWindowFor(startNode);
    if (!hintWindow) return;
    try {
        const [tactics, ultimates, numbers] = await Promise.all([
            loadTacticDefinitionMap(), loadUltimateDefinitionMap(),
            services().resource.loadJson<{ NumericalConfig?: { Ult_Base_Power?: Record<string, number> } }>('data/numerical-config'),
        ]);
        const general = generalById(ctx, cell.id);
        const body = buildSortieSkillHintBody(sortieSkillHintOf(general, ultimates), {
            tactics,
            ultimates,
            label: (key) => services().i18n.t(key),
            // 後備招名稱：招式顯示名；沒翻譯時改用 action 的技能名，仍沒有才退回 id
            skillName: (skillId) => {
                const presented = getBattleSkillPresentation(skillId).name;
                return presented !== skillId ? presented : (services().action.getSkill(skillId)?.label ?? skillId);
            },
            describeTactic: (key) => {
                const text = services().i18n.t(key);
                return text === key ? undefined : text;
            },
        });
        hintWindow.open({ title: cell.name, kindLabel: sortieHintLabel(SORTIE_SKILL_HINT_KEYS.title, (key) => services().i18n.t(key)), body }, startNode);
    } catch (error) {
        UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 編隊技能提示載入失敗', error);
    }
}

/** 編成卡上的「合攻組合」入口與名單（PROG-2-11201） */
async function mountComboRoster(ctx: LobbySortieSetupContext, sortie: SortieSetupController): Promise<void> {
    if (!services().historicalPairTable()) await services().loadHistoricalPairs();
    const card = ctx.sortieHost?.binder?.getNode('sortieCard');
    if (!card) return;
    ctx.comboRoster = ComboRosterPanel.mount(card, {
        entries: () => {
            const session = services().session;
            const held = session.tallyCards;
            return listCombos({
                commanderId: sortie.commander()?.id ?? null,
                handSources: comboHandSources(session.deck, held),
                pairs: services().historicalPairTable(),
                dynamic: session.dynamicRelations.snapshot(),
                ultimates: COMBO_ULTIMATE_PAIRS,
                deployableIds: new Set(session.getSortieGenerals().map((g) => g.id)),
                held,
            });
        },
        t: (key: string, ...args: string[]) => services().i18n.t(key, ...args),
        nameOf: (id) => ctx.generals.find((g) => g.id === id)?.name ?? id,
        multiplier: COMBO_ULTIMATE_MULTIPLIER,
    });
}
