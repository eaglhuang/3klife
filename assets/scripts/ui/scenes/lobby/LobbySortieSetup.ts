/**
 * LobbyScene sortie setup (split step 6): the sortie loadout window (mount, open/confirm/cancel/close/refresh,
 * roster strip tap, combo roster, pre-battle weights). Moved from LobbyScene.ts; behavior-neutral. State fields stay on
 * LobbyScene and are reached through LobbySortieSetupContext (replaces `this`). LobbyScene keeps one-line delegating stubs.
 */
import { Canvas, type Node, UITransform, Widget, view } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { getBattleSkillPresentation } from '../../../shared/BattleSkillPresentation';
import { GAME_SESSION_EVENTS } from '../../../core/managers/GameSession';
import { TROOP_COUNTER_MAP } from '../../../core/config/Constants';
import { buildTallyCardCatalog } from '../../../core/config/TallyCardCatalog';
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
import { SortieRosterStrip } from '../../core/SortieRosterStrip';
import { DetailSubWindow } from '../../core/DetailSubWindow';
import { SORTIE_SKILL_HINT_KEYS, buildSortieSkillHintBody, sortieHintLabel, sortieSkillHintOf } from '../../core/SortieSkillHint';
import { dressSortiePage } from '../../core/PremiumSortieSkin';
import { loadTacticDefinitionMap, loadUltimateDefinitionMap } from '../../components/general-detail/SkillDefinitionCache';
import { SortieSetupController, type SortieDeckCardInfo, type SortieRole, type SortieStripCell } from '../../core/SortieSetupController';
import type { DeckSelectController } from '../../core/DeckSelectController';
import type { LeadSelectController } from '../../core/LeadSelectController';
import type { ScreenButtonBinding } from './LobbyConstants';
import { explainTactic, explainUltimate } from '../../../battle/shared/SkillExplainBuilder';
import { buildBattleHandLoadout } from '../../../battle/views/BattleSceneLoader';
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
    mountPreviewScreenHost(hostName: string, screenId: string, bindings?: ScreenButtonBinding[], retain?: boolean): Promise<UIScreenPreviewHost>;
    bringNodeToFront(node: Node): void;
    enterBattle(): Promise<void>;
    onClickEnterBattle(): void;
    sortieFromBattleEntry: boolean;
    sortieHost: UIScreenPreviewHost | null;
    sortieStrip: SortieRosterStrip | null;
    sortie: SortieSetupController | null;
    comboRoster: ComboRosterPanel | null;
}

/**
 * 出征編制畫面（PROG-2-0083）：從選主將卡片開啟，挑參謀官 / 後勤官。
 * 候選與加成都在 SortieSetupController（純邏輯），這裡只綁按鈕、套 view。
 */
export async function mountSortieSetup(ctx: LobbySortieSetupContext): Promise<void> {
    const weights = await loadPreBattleWeights();
    const tallyCards: SortieDeckCardInfo[] = Array.from(buildTallyCardCatalog().entries()).map(([cardId, card]) => ({
        cardId,
        name: card.unitName,
        unitType: card.unitType,
        rarity: card.rarity,
    }));
    // 守方 = 大廳開戰用的當前關卡敵將（與開戰時取的 _currentEncounter() 同一來源）
    const sortie = new SortieSetupController({
        session: services().session,
        isTutorialBattle: () => isTutorialBattle(services().session.clearedStageIds),
        bondHint: {
            battleKind: () => ctx.currentEncounter()?.battleKind,
            pairAffinity: (a, b) => services().session.pairAffinity(a, b),
        },
        getEnemyGeneral: () => {
            const enemyId = ctx.currentEncounter()?.enemyGeneralId;
            return enemyId ? ctx.generals.find((g) => g.id === enemyId) ?? null : null;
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
    const step = (role: SortieRole, delta: number): void => { sortie.cycle(role, delta); refreshSortieSetup(ctx); };
    ctx.sortieHost = await ctx.mountPreviewScreenHost('SortieSetupHost', 'sortie-setup-screen', [
        { buttonId: 'btnCloseSortie', handler: () => { cancelSortieSetup(ctx); } },
        { buttonId: 'btnPickLead', handler: () => { openHostFromSortie(ctx, ctx.leadSelect); } },
        { buttonId: 'btnPickDeck', handler: () => { openHostFromSortie(ctx, ctx.deckSelect); } },
        { buttonId: 'btnTallyOverview', handler: () => { openSortieTallyOverview(ctx); } },
        { buttonId: 'btnRecommend', handler: () => { void sortie.recommend().then(() => { refreshSortieSetup(ctx); }); } },
        { buttonId: 'btnBestLineup', handler: () => { void sortie.applyBestLineup().then(() => { refreshSortieSetup(ctx); }); } },
        { buttonId: 'btnUndoBestLineup', handler: () => { void sortie.undoBestLineup().then(() => { refreshSortieSetup(ctx); }); } },
        { buttonId: 'btnConfirmSortie', handler: () => { confirmSortieSetup(ctx); } },
        { buttonId: 'btnPrevStrategist', handler: () => { step('strategist', -1); } },
        { buttonId: 'btnNextStrategist', handler: () => { step('strategist', 1); } },
        { buttonId: 'btnClearStrategist', handler: () => { sortie.clear('strategist'); refreshSortieSetup(ctx); } },
        { buttonId: 'btnPrevDeputy', handler: () => { step('deputy', -1); } },
        { buttonId: 'btnNextDeputy', handler: () => { step('deputy', 1); } },
        { buttonId: 'btnClearDeputy', handler: () => { sortie.clear('deputy'); refreshSortieSetup(ctx); } },
        { buttonId: 'btnSavePreset', handler: () => { sortie.savePreset(); refreshSortieSetup(ctx); } },
        { buttonId: 'btnApplyPreset', handler: () => { sortie.applyPreset(); refreshSortieSetup(ctx); } },
        { buttonId: 'btnToggleSceneGambit', handler: () => { void sortie.toggleSceneGambit().then(() => { refreshSortieSetup(ctx); }); } },
        // 邀請援軍（PROG-2-11964、PROG-2-12182）：對盟友發邀請，結果走 sortieNotice
        { buttonId: 'btnInvite', handler: () => { sortie.invite(); refreshSortieSetup(ctx); } },
        // 「？」說明鈕：主將看奧義／戰法，參謀官、後勤官看加成說明
        { buttonId: 'btnLeadHelp', handler: () => { openLeadSkillHint(ctx); } },
        { buttonId: 'btnStrategistHelp', handler: () => { openSupportHint(ctx, 'strategist'); } },
        { buttonId: 'btnDeputyHelp', handler: () => { openSupportHint(ctx, 'deputy'); } },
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
    // 底部武將頭像列（doc_spec_1603 §8）：節點池掛在 sortieRosterStrip 下；點不可出戰者顯示原因與解決提示
    const stripNode = ctx.sortieHost?.binder?.getNode('sortieRosterStrip') ?? null;
    ctx.sortieStrip = stripNode ? new SortieRosterStrip(stripNode, (cell) => { onSortieStripTap(ctx, cell); }, (cell) => { void openSortieSkillHint(ctx, cell, stripNode); }) : null;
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

/** 從出征編制開啟主將／卡組選擇畫面（既有畫面，不另開一套）；畫面關閉後仍停在編制視窗之下 */
function openHostFromSortie(ctx: LobbySortieSetupContext, picker: { host: UIScreenPreviewHost | null; refresh(): void } | null): void {
    const host = picker?.host;
    if (!host) {
        return;
    }
    picker?.refresh();
    host.node.active = true;
    ctx.bringNodeToFront(host.node);
}

/** 大廳「出征編組」與選主將入口：開同一個視窗但不帶旗標，確認只關窗不進戰場（PROG-2-11953） */
export function openSortieSetupFromLobby(ctx: LobbySortieSetupContext): void {
    ctx.sortieFromBattleEntry = false;
    openSortieSetup(ctx);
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
        await openSortieSetup(ctx);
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
}

/** 編制頁的虎符總覽（橫直版）：開在編制頁之上，✕ 回到編制頁；關窗時一併收掉 */
let tallyOverviewView: TallyOverviewPortraitView | null = null;

function openSortieTallyOverview(ctx: LobbySortieSetupContext): void {
    if (tallyOverviewView?.isOpen) return;
    let canvas: Node | null = ctx.sortieHost?.binder?.getNode('btnTallyOverview') ?? null;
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
    ctx.sortieStrip?.setCells(ctx.sortie.rosterStripCells());
    ctx.comboRoster?.refresh();
    dressSortieLook(ctx);
    void refreshExplainCard(ctx);
}

/** 編制頁下方的招式解說卡：預設看主將，點頭像列就換成那位武將 */
let explainCard: SkillExplainCard | null = null;
let explainPick: { lead: string; id: string } | null = null;

function explainedGeneralId(ctx: LobbySortieSetupContext): string | null {
    const lead = ctx.sortie?.commander()?.id ?? null;
    // 換了主將就回到主將
    return explainPick && explainPick.lead === lead ? explainPick.id : lead;
}

function generalById(ctx: LobbySortieSetupContext, id: string): GeneralConfig | undefined {
    return (services().session.roster ?? []).find((g) => g.id === id) ?? ctx.generals.find((g) => g.id === id);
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
    void dressSortiePage(binder, {
        enemy: ctx.currentEncounter()?.enemyGeneralId ?? null,
        lead,
        strategist: support?.strategist?.id ?? null,
        deputy: support?.deputy?.id ?? null,
    }, ctx.sortie.deckSlotCards().map((card) => card?.name ?? null), ctx.sortie.getView().lead).catch((error) => { UCUFLogger.warn(LogCategory.UI, '[LobbyScene] 出征編制外觀套用失敗', error); });
}

function openLeadSkillHint(ctx: LobbySortieSetupContext): void {
    const lead = ctx.sortie?.commander();
    const node = ctx.sortieHost?.node;
    if (lead && node) void openSortieSkillHint(ctx, { id: lead.id, name: lead.name }, node);
}

function openSupportHint(ctx: LobbySortieSetupContext, role: SortieRole): void {
    const node = ctx.sortieHost?.node;
    if (!ctx.sortie || !node) return;
    const { texts } = ctx.sortie.getView();
    hintWindowFor(node)?.open({ title: texts[`${role}Title`], kindLabel: texts[`${role}Name`], body: texts[`${role}Info`] }, node);
}

/** 點底列頭像：解說卡換成這位武將；不可出戰者另外顯示原因與解決提示（§10.2） */
function onSortieStripTap(ctx: LobbySortieSetupContext, cell: SortieStripCell): void {
    const lead = ctx.sortie?.commander()?.id;
    if (lead) {
        explainPick = { lead, id: cell.id };
        void refreshExplainCard(ctx);
    }
    if (cell.eligible || !cell.reasonText) return;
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
        const general = (services().session.roster ?? ctx.generals).find((g) => g.id === cell.id);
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
                deployableIds: new Set(session.getDeployableGenerals().map((g) => g.id)),
                held,
            });
        },
        t: (key: string, ...args: string[]) => services().i18n.t(key, ...args),
        nameOf: (id) => ctx.generals.find((g) => g.id === id)?.name ?? id,
        multiplier: COMBO_ULTIMATE_MULTIPLIER,
    });
}
