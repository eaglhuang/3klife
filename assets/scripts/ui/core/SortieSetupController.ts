// @spec-source → 戰場部署系統.md (doc_spec_0040) §出征前編制槽（參謀官 / 後勤官）；PROG-2-0070 邏輯、PROG-2-0083 畫面；PROG-2-9911 戰前編成視窗（一鍵推薦、卡組槽、文案 i18n）
/**
 * SortieSetupController — 出征編制畫面的流程（純邏輯，不依賴 cc）
 *
 * 職責：
 *   - 以目前出戰主將為中心，挑選參謀官與後勤官（上一位 / 下一位循環，含「不派」）
 *   - 候選人：可出戰、不是主將、不是另一個支援角色；同名血統衝突的會被跳過
 *   - 顯示加成：參謀官計謀點上限 / 開局補點、後勤官軍糧加成，以及本場出征軍勢上限與糧草
 *   - 一鍵推薦編制（PROG-2-9911）：呼叫 PreBattleRecommend，依序寫入主將、參謀官、後勤官與出戰卡組，並列出每個選擇的理由
 *   - 出戰卡組 4 槽只顯示；更換主將與卡組走既有的選擇畫面（由宿主開啟）
 *
 * 所有 texts / actives / enabled 的 key 都等於 sortie-setup-main.json 的節點 id，
 * tests/M5ViewSpec.test.ts 會逐一比對。文案一律經 lookup（services().i18n.t）取得，不寫死中文。
 *
 * Unity 對照：隊伍編成畫面的 Presenter，Support Slot 的左右切換只改 session 狀態，再整頁刷新。
 */
import { weatherSortieLine } from '../../core/systems/WeatherEffectText';
import type { Weather } from '../../shared/CommonEnums';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import type { LeadSubstitution, SortieSupport, SortieSupportSummary } from '../../core/managers/GameSession';
import type { MilitaryReserve } from '../../core/systems/MilitaryReserve';
import type { PendingSceneGambit } from '../../core/systems/HallSceneGambit';
import { gambitHeldTexts, sceneGambitToggleText } from './HallSceneGambitText';
import {
    computeSortiePoolMax,
    getDeputyFoodBonus,
    getStrategistBonus,
    sortieGuaranteeOf,
    sortieShortageNotice,
    SORTIE_LOADOUT_ISSUE_KEY,
    type CreateSortieInput,
    type SortieLoadoutCheck,
} from '../../core/systems/SortieDeploy';
import { sortiePredictText } from '../../core/systems/SortiePrediction';
import { hasUsablePreset, normalizePresetV2, resolvePreset, resolvePresetDeck, resolveSlotLeaders, savePresetFor, type SortiePresetStore } from '../../core/systems/SortieLoadoutPreset';
import {
    recommendForEncounter,
    recommendPreBattleLoadout,
    recommendTally,
    type PreBattleCommanderCandidate,
    type PreBattleEncounterRef,
    type PreBattleRecommendation,
    type PreBattleRosterInput,
    type PreBattleWeights,
} from '../../core/systems/PreBattleRecommend';
import { PLAYER_DECK_MAX_SIZE, toggleDeckCard } from '../../core/services/PlayerDeckRules';
import { isTallyCardPendingEffect } from '../shared/TallyPendingEffect';
import { judgeTallies, type TallyMatch, type TallyMatchField } from '../../core/systems/TallyMatchup';
import type { TallyAffinityProfile } from '../../shared/TallyCardContract';
import { pickStartingLead } from '../../core/services/StarterRosterService';
import { SORTIE_MIN_AGE, type DeployCheck } from '../../core/systems/BattleRoster';
import { sortieSkillHintOf } from './SortieSkillHint';
import { deputyCastLineOf, deputyCastNamesOf, type DeputyCastSources } from './SortieDeputyCast';
import { BOND_HINT_INEFFECTIVE_KEY, BOND_HINT_INEFFECTIVE_ZH, BOND_HINT_PAIR_KEY, BOND_MORALE_HINT_ENABLED, sortieBondHintOf, type SortieBondHint } from './SortieBondHint';
import {
    buildBestSortieLineup,
    buildSortieRosterView,
    type SortieCounterTable,
    type SortieEnemyProfile,
    type SortieLineupResult,
    type SortieRosterRecord,
    type SortieRosterViewEntry,
} from '../../core/systems/SortieBestLineup';
import { buildSortiePickCells, lineupAfterPick, type SortieLineupIds, type SortiePickCell, type SortiePickRole, type SortiePickSort } from './SortiePicker';
import { powerScoreOf } from '../../shared/StatPower';
import { anyStatCapped, battleCapStarNote, battlePowerText, battleView, powerStatDisplay } from '../../core/systems/StatLayers';

/** 選卡面板的篩選值；其他值是兵種 */
export const DECK_FILTER_ALL = 'all';
export const DECK_FILTER_RECOMMEND = 'recommend';
/** 持有超過這個張數，才出現「全部」與兵種篩選 */
const DECK_FILTER_OVER = 8;

export type SortieRole = 'strategist' | 'deputy';

export interface SortieSetupView {
    commanderId: string | null;
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
    /** 看起來上鎖、但按下去會說原因的按鈕 */
    locked: Record<string, boolean>;
    /** 主將名字與四維（圖示列用）；沒有主將就沒有 */
    lead?: SortieLeadStats;
}

export interface SortieLeadStats {
    name: string;
    lea: string;
    str: string;
    int: string;
    pol: string;
}

/** 虎符卡目錄的一筆（推薦與卡組槽顯示用） */
export interface SortieDeckCardInfo {
    cardId: string;
    name: string;
    unitType: string;
    rarity: PreBattleRosterInput['tallies'][number]['rarity'];
    affinity?: TallyAffinityProfile;
    /** 綁定的戰法 id；殼（效果未實作）判定用 */
    battleSkillId?: string;
}

/** 出戰卡組與選卡面板的一張卡；reason 是一行原因（沒有特別有利或不利時為空） */
export interface SortieDeckCell { cardId: string; name: string; unitType: string; verdict: TallyMatch['verdict']; reason: string; selected: boolean }

/** 一鍵推薦所需的資料（PROG-2-9911）；weights 未載入時推薦鈕停用 */
export interface SortiePrebattleDeps {
    weights: PreBattleWeights | null;
    encounters(): readonly PreBattleEncounterRef[];
    currentEncounterId(): string | null;
    cards(): readonly SortieDeckCardInfo[];
}

export interface SortieSetupDeps {
    /** 本場開打時會用的天氣（與戰場同一個來源）；null＝沒有關卡 */
    weather?: () => Weather | null;
    session: {
        /** 併入已啟用的家學奧義（?heirArts=1） */
        withHeirArt?(general: GeneralConfig): GeneralConfig;
        readonly leadGeneralId: string | null;
        readonly sortieSupport: SortieSupport;
        readonly military: MilitaryReserve;
        readonly pendingSceneGambit: PendingSceneGambit | null;
        readonly deck: readonly string[];
        setPendingSceneGambitArmed(armed: boolean): Promise<boolean>;
        getDeployableGenerals(): GeneralConfig[];
        /** commanderUid 省略時用 session 的主將；名冊外的首戰指定主將要明確傳入（PROG-2-9913） */
        setSortieSupport(strategistUid: string | null, deputyUid: string | null, commanderUid?: string | null): SortieLoadoutCheck;
        getSortieSupportSummary(commanderUid: string): SortieSupportSummary;
        getSortieInput(generalId: string): CreateSortieInput | null;
        /** 主將在名冊但不能出戰（例：大廳任務中）時的替補；未提供或沒有替補時當作主將正常（PROG-2-10009） */
        leadSubstitution?(): LeadSubstitution | null;
        setLeadGeneral(generalId: string | null): Promise<boolean>;
        /** 新流程劇情關：這位不能帶隊（只能隨行） */
        isNonMartialStoryLead?(generalId: string): boolean;
        resolveLeadGeneralId?(fallbackId: string): string;
        /** 出戰路徑的可出戰名單／資格（含劇情關特許）；未提供時用一般判定 */
        getSortieGenerals?(): GeneralConfig[];
        checkSortieDeployable?(generalId: string): DeployCheck;
        setDeck(ids: readonly string[], catalogIds?: readonly string[]): Promise<string[]>;
        /** 全名冊（含不能出戰者，底列要顯示原因）；未提供時只用可出戰名單 */
        readonly roster?: readonly GeneralConfig[];
        /** 玩家持有的虎符（templateId＝虎符目錄 cardId）；未提供時視為沒有持有虎符 */
        readonly tallyCards?: Readonly<Record<string, { templateId: string }>>;
        /** 不能出戰原因（BattleRoster.checkDeployable 的結果）；未提供時全部視為可出戰 */
        checkDeployable?(generalId: string): DeployCheck;
        /** 邀請盟軍（GameSession.inviteAllyAid）；未提供時邀請鈕只回「沒有盟友」 */
        inviteAllyAid?(): { status: 'none' | 'already' | 'declined' | 'accepted'; nationName?: string; generalName?: string };
    };
    /** 大廳開戰時的守方敵將（第一個關卡）；未載入時回傳 null，畫面顯示資料未載入 */
    getEnemyGeneral?: () => GeneralConfig | null;
    /**
     * 這場是不是新手首戰教學戰（PROG-2-9994）。教學戰的敵軍血量、兵力、回合上限都被調成穩贏（PROG-2-9951），
     * 粗估勝率只比雙方主將數值，會顯示偏低的 45%，所以教學戰改顯示「穩贏」提示。未提供時一律走粗估勝率。
     */
    isTutorialBattle?: () => boolean;
    /** 本關開打時的軍糧（劇情關街坊送糧補到下限）；未提供時照帳本 */
    stageSortieFood?: (food: number) => number;
    /** 本場是否不發動任務戰法（博望坡）；是的話勾選列改顯示先留著，不能切換 */
    holdSceneGambit?: () => boolean;
    /**
     * 首戰指定主將不在玩家名冊時（總PM 裁決 A，PROG-2-9913）：回傳該關指定的武將資料，讓他仍可被推薦、顯示為主將。
     * 戰場會以關卡資料上陣；lead 留空讓戰場 fallback 到關卡指定主將。名冊內或沒有指定主將時回傳 null。
     */
    fixedCommander?: () => GeneralConfig | null;
    /** 羈絆士氣提示：目前這場的戰場類型與配對好感查詢；未提供時不顯示 */
    bondHint?: {
        battleKind(): string | null | undefined;
        pairAffinity(a: string, b: string): number;
        /** 測試用覆寫總開關；正式走 BOND_MORALE_HINT_ENABLED */
        enabled?: boolean;
    };
    /** 副將可施放招式的一行提示（編隊頁）：依主將給招式來源；未提供時不顯示 */
    deputyCast?: (commander: GeneralConfig) => DeputyCastSources | null;
    /** 編制預設（DEP-14）：每位主將一組；未提供時不能儲存、也沒有推薦 */
    presets?: {
        get(): SortiePresetStore;
        set(store: SortiePresetStore): void;
    };
    /** 目前季數（存預設時記錄 savedAtSeason）；未提供時記 null */
    currentSeason?: () => number | null;
    /** 文案查詢（services().i18n.t，支援 {0}{1} 佔位符）；未提供時直接回傳 key */
    lookup?: (key: string, ...args: string[]) => string;
    /** 一鍵推薦（PROG-2-9911）；未提供時推薦鈕停用 */
    prebattle?: SortiePrebattleDeps;
    /** 這場的敵方兵種、天氣、地形；未提供時卡上不標優劣勢 */
    matchField?: () => TallyMatchField;
    /** 一鍵最佳陣容（doc_spec_1603 卡 C）；權重沿用 prebattle.weights，未提供或權重未載入時按鈕停用 */
    best?: SortieBestDeps;
}

/** 一鍵最佳陣容的額外資料；剋制表以參數注入，不另造剋制表 */
export interface SortieBestDeps {
    counterTable: SortieCounterTable;
    /** 敵方特徵；未提供時由守方敵將的兵種適性推得（S／A 等權） */
    enemy?: () => SortieEnemyProfile | null;
    /** 剛獲得（NEW）的武將 id；未提供時沒有 NEW */
    newGeneralIds?: () => readonly string[];
}

/** 底列一格的顯示資料（rosterStripCells 的回傳） */
export interface SortieStripCell {
    id: string;
    name: string;
    isNew: boolean;
    eligible: boolean;
    /** 不可出戰時的最易解決原因文案；可出戰為 null */
    reasonText: string | null;
    /** 解決提示（對應原因 key 的 .fix）；可出戰為 null */
    fixText: string | null;
    /** 已配置的戰法數、可施放的奧義數（底列圖示用；PROG-2-12588） */
    tacticCount: number;
    ultimateCount: number;
}

/** 「換將」頭像列的一格 */
export interface SortiePickStripCell extends SortieStripCell {
    selected: boolean;
    pickable: boolean;
    /** 名字下面那行：加成、目前職務或不能選的原因 */
    subText: string;
}

export type SortieMenuId = 'undo' | 'savePreset' | 'applyPreset' | 'invite' | 'tally' | 'combo' | 'sceneGambit';
/** reason：停用時按下要說的原因 */
export interface SortieMenuItem { id: SortieMenuId; label: string; enabled: boolean; reason?: string }

/** 一鍵最佳陣容前的編制快照，供「復原」 */
interface SortieBestUndo {
    leadGeneralId: string | null;
    strategistUid: string | null;
    deputyUid: string | null;
    deck: string[];
}

/** 適性 B 以上的兵種才算這位武將可帶的兵種（與 SortieBestLineup 的 units 規則一致） */
const SORTIE_UNIT_GRADES: ReadonlySet<string> = new Set(['S', 'A', 'B']);

function unitsOf(g: GeneralConfig): string[] {
    return Object.entries(g.troopAptitude ?? {})
        .filter(([, grade]) => SORTIE_UNIT_GRADES.has(String(grade)))
        .map(([unit]) => unit.toLowerCase());
}

/** 名冊外指定主將時，主將還原成起始主將的理由文案 key（PROG-2-10008） */
const STARTING_LEAD_REASON_KEY = 'prebattle.reason.commander.startingLead';

/** 主將被派去任務等不能出戰，改由別人出戰的提示 key（{0}=原主將名、{1}=改選者名，PROG-2-10009） */
export const LEAD_BUSY_NOTICE_KEY = 'sortie.leadBusy';

function statOf(g: GeneralConfig, key: 'str' | 'int' | 'pol' | 'lea'): number {
    return Math.floor(g[key] ?? g.stats?.[key] ?? 0);
}

export class SortieSetupController {
    private _notice = '';
    private _reasonLines: string[] = [];
    private _bestUndo: SortieBestUndo | null = null;

    constructor(private readonly _deps: SortieSetupDeps) {}

    /** 查詢文案；翻譯管理員尚未補入該 key 時（回傳 key 本身）退回中文原文 */
    private _tr(key: string, zhSource: string): string {
        const v = this._t(key);
        return v && v !== key ? v : zhSource;
    }

    /** 「未畢業」改用學府版文案（少年與子嗣共用）；新 key 併入主表前顯示 zhTW 原文 */
    private _reasonText(key: string): string {
        const local: Record<string, [string, string]> = {
            'sortie.block.underage': ['sortie.block.underage', '未滿 {0} 歲'],
            'sortie.block.underage.fix': ['sortie.block.underage.fix', '滿 {0} 歲才能出戰'],
            'sortie.block.notGraduated': ['sortie.block.needsAcademy', '學府未結業'],
            'sortie.block.notGraduated.fix': ['sortie.block.needsAcademy.fix', '滿 15 歲、念完學府後可出戰'],
            'sortie.block.abducted': ['sortie.block.abducted', '被賊寇擄走'],
            'sortie.block.instructor': ['sortie.block.instructor', '他只教書，不上陣'],
            'sortie.block.instructor.fix': ['sortie.block.instructor.fix', '換別人出戰'],
            'sortie.block.abducted.fix': ['sortie.block.abducted.fix', '打贏黃巾，把人救回來'],
        };
        const next = local[key];
        if (!next) return this._t(key);
        const age = String(SORTIE_MIN_AGE);
        const text = this._t(next[0], age);
        return text === next[0] ? next[1].replace('{0}', age) : text;
    }

    private _t(key: string, ...args: string[]): string {
        return this._deps.lookup ? this._deps.lookup(key, ...args) : key;
    }

    private _deployable(): GeneralConfig[] {
        const session = this._deps.session;
        return session.getSortieGenerals?.() ?? session.getDeployableGenerals();
    }

    private _deployCheck(generalId: string): DeployCheck {
        const session = this._deps.session;
        return session.checkSortieDeployable?.(generalId) ?? session.checkDeployable?.(generalId) ?? { eligible: true, reasons: [] };
    }

    open(): void {
        this._notice = '';
        this._reasonLines = [];
        this._refreshDeckOnOpen();
    }

    /** 進編制頁：卡組裡有殼（舊存檔）或選卡視窗看不到的卡（未持有）就拿掉，空位由推薦補上；不動主將與參謀、後勤 */
    private _refreshDeckOnOpen(): void {
        const cards = this._deps.prebattle?.cards() ?? [];
        const pendingIds = new Set(cards.filter((c) => isTallyCardPendingEffect(c)).map((c) => c.cardId));
        const visible = this._deckPool();
        const deck = this._deps.session.deck;
        const isBad = (id: string): boolean => pendingIds.has(id) || !visible.has(id);
        if (!deck.some(isBad)) return;
        const kept = deck.filter((id) => !isBad(id));
        const weights = this._deps.prebattle?.weights;
        // 補位順序：先玩家持有且可用的（不碰原卡組裡的卡）；還不夠四張，才用新玩家本來就會拿到的預設（排除未開放）
        const owned = this._ownedTallies().filter((c) => !c.pendingEffect && !kept.includes(c.cardId));
        const ownedFill = weights ? recommendTally(owned, weights.tally).picks.map((p) => p.cardId) : owned.map((c) => c.cardId);
        const used = new Set([...kept, ...ownedFill]);
        const defaults = cards.filter((c) => !isTallyCardPendingEffect(c)).slice(0, PLAYER_DECK_MAX_SIZE).map((c) => c.cardId).filter((id) => !used.has(id));
        const fill = [...ownedFill, ...defaults];
        void this._deps.session.setDeck([...kept, ...fill].slice(0, PLAYER_DECK_MAX_SIZE), cards.map((c) => c.cardId));
        this._notice = this._tr('sortie.tally.pending.replaced', '舊卡組裡的未開放兵符已換下，空位改由推薦補上');
    }

    /** 主將（必須仍可出戰），沒有指定或不能出戰時回傳 null */
    commander(): GeneralConfig | null {
        const session = this._deps.session;
        const saved = session.leadGeneralId;
        // 劇情關非武力型掛著主將時，畫面顯示實戰會帶隊的人
        const lead = saved && session.isNonMartialStoryLead?.(saved) ? session.resolveLeadGeneralId?.(saved) ?? saved : saved;
        if (lead) {
            const deployable = this._deployable().find((g) => g.id === lead);
            if (deployable) return deployable;
        }
        // 名冊外的首戰指定主將：lead 為空（或就是他）時視為主將（PROG-2-9913）
        const fixed = this._deps.fixedCommander?.() ?? null;
        if (fixed && (lead === null || lead === fixed.id)) return fixed;
        return null;
    }

    /** 某角色的候選清單（不含主將與另一個角色），第一格是「不派」 */
    options(role: SortieRole): Array<GeneralConfig | null> {
        const commander = this.commander();
        if (!commander) return [null];
        const support = this._effective(commander.id);
        const other = role === 'strategist' ? support.deputyUid : support.strategistUid;
        const list = this._deployable().filter((g) => g.id !== commander.id && g.id !== other);
        return [null, ...list];
    }

    cycle(role: SortieRole, step = 1): void {
        const options = this.options(role);
        if (options.length <= 1) return;
        const commander = this.commander();
        if (!commander) return;
        const support = this._effective(commander.id);
        const currentId = role === 'strategist' ? support.strategistUid : support.deputyUid;
        const start = Math.max(0, options.findIndex((g) => (g?.id ?? null) === currentId));
        // 同名血統衝突的候選會被 session 拒絕，往下一位找，最多繞一圈
        for (let tries = 1; tries < options.length; tries += 1) {
            const next = options[(((start + step * tries) % options.length) + options.length) % options.length];
            const check = this._assign(role, next?.id ?? null);
            if (check.ok) {
                this._notice = '';
                return;
            }
            this._notice = check.issues.map((i) => this._t(SORTIE_LOADOUT_ISSUE_KEY[i])).join('、');
        }
    }

    /** 點名選定某位參謀官或副官（候選清單直接點）；不合規時 session 不改編制，寫通知。uid 為 null 即「不派」 */
    choose(role: SortieRole, uid: string | null): void {
        const check = this._assign(role, uid);
        // 和頭像列選人一樣：改成功就清掉舊的推薦理由與一鍵最佳的復原快照
        if (check.ok) this.clearRecommendation();
        else this._notice = check.issues.map((i) => this._t(SORTIE_LOADOUT_ISSUE_KEY[i])).join('、');
    }

    clear(role: SortieRole): void {
        this._assign(role, null);
        this._notice = '';
    }

    private _lineupIds(): SortieLineupIds {
        const commander = this.commander();
        const support = commander ? this._effective(commander.id) : { strategistUid: null, deputyUid: null };
        return { commander: commander?.id ?? null, strategist: support.strategistUid, deputy: support.deputyUid };
    }

    /** 「換將」頭像列：某個位置的候選人（含已上陣標記與不能出戰的原因） */
    pickCells(role: SortiePickRole, sort: SortiePickSort = 'recommend'): SortiePickCell[] {
        const generals = this._rosterGenerals();
        const candidates = this.rosterStripCells().map((cell) => {
            const g = generals.find((x) => x.id === cell.id)!;
            const aptitude = Object.fromEntries(Object.entries(g.troopAptitude ?? {}).map(([unit, grade]) => [unit.toLowerCase(), String(grade)]));
            return { id: cell.id, name: cell.name, lea: statOf(g, 'lea'), str: statOf(g, 'str'), int: statOf(g, 'int'), pol: statOf(g, 'pol'), aptitude, power: powerScoreOf(g) ?? 0, rank: g.generalRank ?? 0, eligible: cell.eligible, reasonText: cell.reasonText };
        });
        return buildSortiePickCells(role, candidates, this._lineupIds(), sort);
    }

    /** 頭像下方那行字：放在這個位置能帶來什麼（主將看統率、參謀官看計謀點、後勤官看軍糧） */
    supportEffect(role: SortiePickRole, g: GeneralConfig): string {
        const fill = (key: string, zh: string, value: string): string => {
            const text = this._t(key, value);
            return text && text !== key ? text : zh.replace('{0}', value);
        };
        if (role === 'commander') return fill('sortie.pick.effect.commander', '統率 {0}', powerStatDisplay(g, 'lea', (key, ...args) => this._t(key, ...args)) ?? '0');
        // 與 GameSession.getSortieSupportSummary 同一套算法：戰場數值、目前存糧
        const b = battleView(g);
        const member = { id: b.id, int: b.int ?? b.stats?.int, pol: b.pol ?? b.stats?.pol, lea: b.lea ?? b.stats?.lea };
        if (role === 'strategist') return fill('sortie.pick.effect.strategist', '計謀 +{0}', String(getStrategistBonus(member).maxTacticBonus));
        return fill('sortie.pick.effect.deputy', '軍糧 +{0}', String(getDeputyFoodBonus(member, this._deps.session.military?.food ?? 0).startingFoodBonus));
    }

    /** 「換將」頭像列要顯示的格子：不能選的寫原因，已在別的位置的寫目前職務 */
    pickStripCells(role: SortiePickRole, sort: SortiePickSort = 'recommend'): SortiePickStripCell[] {
        const strip = new Map(this.rosterStripCells().map((cell) => [cell.id, cell]));
        const generals = this._rosterGenerals();
        const titles: Record<SortiePickRole, string> = { commander: this._t('prebattle.role.commander'), strategist: this._t('prebattle.role.strategist'), deputy: this._t('prebattle.role.deputy') };
        return this.pickCells(role, sort).map((cell) => {
            const other = cell.assignedRole !== null && cell.assignedRole !== role ? titles[cell.assignedRole] : null;
            const general = generals.find((g) => g.id === cell.id)!;
            return { ...strip.get(cell.id)!, selected: cell.selected, pickable: cell.pickable, subText: cell.reasonText ?? other ?? this.supportEffect(role, general) };
        });
    }

    /** 「更多」選單的項目；停用的仍列出，讓玩家知道有這功能 */
    menuItems(): SortieMenuItem[] {
        const commander = this.commander();
        const hasPreset = commander !== null && this._deps.presets?.get()[commander.id] !== undefined;
        const items: SortieMenuItem[] = [
            { id: 'undo', label: this._t('sortie.best.undo'), enabled: this._bestUndo !== null, reason: this._t('sortie.best.noUndo') },
            { id: 'savePreset', label: this._t('sortie.preset.save'), enabled: commander !== null && this._deps.presets !== undefined },
            { id: 'applyPreset', label: this._t('sortie.preset.apply'), enabled: hasPreset, reason: this._tr('sortie.preset.none', '還沒存過這位主將的預設，先按「儲存預設」') },
            { id: 'invite', label: this._t('sortie.invite'), enabled: commander !== null },
            { id: 'tally', label: this._tr('ui.tally.overview.open', '虎符總覽'), enabled: commander !== null },
            { id: 'combo', label: '', enabled: commander !== null },
        ];
        const gambit = this._deps.session.pendingSceneGambit;
        if (gambit && this._deps.holdSceneGambit?.()) {
            const held = gambitHeldTexts((key) => this._t(key), gambit.tactic);
            items.push({ id: 'sceneGambit', label: held.toggle, enabled: false, reason: held.body });
        } else if (gambit) items.push({ id: 'sceneGambit', label: sceneGambitToggleText(gambit.tactic, !gambit.disarmed), enabled: true });
        return commander ? items : items.map((item) => ({ ...item, reason: this._tr('sortie.menu.needCommander', '先選主將才能用') }));
    }

    /** 按到停用的功能：把原因寫在通知列 */
    explainBlocked(reason: string): void {
        this._notice = reason;
    }

    /** 從頭像列選人（null＝清空）；被拒絕時編制不變，原因放在通知文字 */
    async pick(role: SortiePickRole, id: string | null): Promise<boolean> {
        const before = this._lineupIds();
        const next = lineupAfterPick(role, id, before);
        if (!next || (id !== null && !this.pickCells(role).some((c) => c.id === id && c.pickable))) return false;
        const session = this._deps.session;
        if (next.commander !== before.commander && !(await session.setLeadGeneral(next.commander))) {
            if (next.commander && session.isNonMartialStoryLead?.(next.commander)) this._notice = this._tr('sortie.firstYear.martialLead', '這一戰只能由武力型少年帶隊');
            return false;
        }
        const check = session.setSortieSupport(next.strategist, next.deputy, next.commander);
        if (!check.ok) {
            if (next.commander !== before.commander) await session.setLeadGeneral(before.commander);
            session.setSortieSupport(before.strategist, before.deputy, before.commander);
            this._notice = check.issues.map((i) => this._t(SORTIE_LOADOUT_ISSUE_KEY[i])).join('、');
            return false;
        }
        this.clearRecommendation();
        return true;
    }

    /** 使用者手動改動編制後，清掉舊的推薦理由與通知，避免顯示過時文字 */
    clearRecommendation(): void {
        this._reasonLines = [];
        this._notice = '';
        this._bestUndo = null;
    }

    /** 目前的推薦理由；沒按一鍵最佳就是空的 */
    reasonText(): string | null {
        return this._reasonLines.length > 0 ? this._reasonLines.join('\n') : null;
    }

    getView(): SortieSetupView {
        const t = (key: string, ...args: string[]) => this._t(key, ...args);
        const commander = this.commander();
        const texts: Record<string, string> = {
            sortieTitle: t('sortie.title'),
            closeSortieLabel: t('common.back'),
            sortieEmptyHint: t('sortie.emptyHint'),
            sortieCommander: t('sortie.commander.none'),
            moreLabel: this._tr('sortie.more', '更多'),
            deckTitleLabel: this.deckTitle(),
            pickDeckLabel: this._tr('sortie.deck.tapHint', '點卡片更換'),
            strategistTitle: t('sortie.strategist.title'),
            strategistName: this._tr('sortie.slot.assign', '點我派人'),
            strategistEffect: this._tr('sortie.pick.empty.strategist', '可加計謀'),
            deputyTitle: t('sortie.deputy.title'),
            deputyName: this._tr('sortie.slot.assign', '點我派人'),
            deputyEffect: this._tr('sortie.pick.empty.deputy', '可加軍糧'),
            sortieSummary: '',
            sortiePredict: '',
            sortieNotice: this._notice,
            sortieEncounter: this._encounterText(),
            sortieEncounterSub: '',
            sortieWeather: this._weatherText(),
            recommendLabel: t('sortie.recommend'),
            bestLineupLabel: t('sortie.best.button'),
            undoBestLabel: t('sortie.best.undo'),
            recommendReasonLabel: this._reasonLines.length > 0 ? this._reasonLines.join('\n') : t('sortie.recommend.hint'),
            confirmSortieLabel: this._tr('sortie.go', '出戰'),
        };
        this._deckSlotTexts(texts);
        const actives: Record<string, boolean> = {
            sortiePanel: commander !== null,
            // 舊「一鍵推薦編制」鈕已併入一鍵最佳陣容：節點保留隱藏（LobbyScene 仍綁定 btnRecommend，刪節點會開窗 throw）
            btnRecommend: false,
            sortieEmptyHint: commander === null,
            // 預判與通知共用同一塊：有通知就先看通知
            sortiePredict: this._notice === '',
            sortieNotice: this._notice !== '',
        };
        const enabled: Record<string, boolean> = {
            btnCloseSortie: true,
            btnPickLead: true,
            btnPickDeck: true,
            btnBestLineup: true,
            btnUndoBestLineup: this._bestUndo !== null,
            btnConfirmSortie: commander !== null,
        };
        const locked = { btnBestLineup: !this._canBestLineup() };
        if (!commander) {
            return { commanderId: null, texts, actives, enabled, locked };
        }

        const summary = this._deps.session.getSortieSupportSummary(commander.id);
        texts.sortieCommander = t('sortie.commander', commander.name, powerStatDisplay(commander, 'lea', t, 'star') ?? '0');
        const star = (key: 'str' | 'int' | 'lea' | 'pol'): string => powerStatDisplay(commander, key, t, 'star') ?? '0';
        texts.sortieCommander += '\n' + t('sortie.commander.stats', star('str'), star('int'), star('lea'), star('pol'));
        if (summary.strategist) {
            const s = summary.strategist;
            texts.strategistName = s.name;
            texts.strategistEffect = this.supportEffect('strategist', s);
        }
        if (summary.deputy) {
            const d = summary.deputy;
            texts.deputyName = d.name;
            texts.deputyEffect = this.supportEffect('deputy', d);
        }
        texts.strategistSkillHint = this.deputyCastText(summary.strategist, commander);
        texts.deputySkillHint = this.deputyCastText(summary.deputy, commander);

        const bond = this.bondHint();
        if (bond.visible) {
            texts.sortieEncounterSub = bond.grayed
                ? this._tr(BOND_HINT_INEFFECTIVE_KEY, BOND_HINT_INEFFECTIVE_ZH)
                : t(bond.lineKey, String(bond.bonus));
            if (bond.pair) {
                texts.sortieBondPair = t(BOND_HINT_PAIR_KEY, this.nameOf(bond.pair[0]), this.nameOf(bond.pair[1]));
            }
        }

        const input = this._deps.session.getSortieInput(commander.id);
        if (input) {
            const pool = computeSortiePoolMax(input.commandCapacity, input.cityTroops, input.stageSortieCap);
            const bonus = input.foodBonus ?? 0;
            const shortage = sortieShortageNotice(pool);
            texts.sortieSummary = t(
                'sortie.summary',
                String(pool + sortieGuaranteeOf(pool)),
                String((this._deps.stageSortieFood?.(input.food) ?? input.food) + bonus),
                bonus > 0 ? t('sortie.summary.foodBonus', String(bonus)) : '',
                String(input.cityTroops),
            ) + (shortage ? `\n${shortage}` : '');
        }

        texts.sortiePredict = this._deps.isTutorialBattle?.()
            ? this._tr('sortie.predict.tutorial_goal', '首戰教學戰：派兵頂住 10 回合就贏')
            : sortiePredictText(commander, this._deps.getEnemyGeneral?.() ?? null);
        // 主將欄塞不下再一行（會壓到選主將鈕），「*」的說明接在勝算列後面（有提示訊息時這列讓給提示）
        if (anyStatCapped([commander])) texts.sortiePredict += '　' + battleCapStarNote(t);

        const power = (stat: 'lea' | 'str' | 'int' | 'pol') => powerStatDisplay(commander, stat, t) ?? '0';
        const lead = { name: commander.name, lea: power('lea'), str: power('str'), int: power('int'), pol: power('pol') };
        return { commanderId: commander.id, texts, actives, enabled, locked, lead };
    }

    /** 副將一行「奧義：X｜戰法：Y」；沒派人回空字串，兩項都沒有顯示無可施放招式 */
    deputyCastText(general: GeneralConfig | null | undefined, commander: GeneralConfig): string {
        const src = general ? this._deps.deputyCast?.(commander) : null;
        if (!general || !src) return '';
        return deputyCastLineOf(deputyCastNamesOf(this._deps.session.withHeirArt?.(general) ?? general, src), (key) => this._deps.lookup?.(key));
    }

    /** 羈絆士氣提示（開關關閉、無加成時 visible=false）；名單與 BattleSceneLoader.configureBondMorale 相同 */
    bondHint(): SortieBondHint {
        const dep = this._deps.bondHint;
        const commander = this.commander();
        if (!dep || !commander) return sortieBondHintOf(false, null, null, null, null, () => 0);
        const summary = this._deps.session.getSortieSupportSummary(commander.id);
        return sortieBondHintOf(dep.enabled ?? BOND_MORALE_HINT_ENABLED, dep.battleKind(), commander.id, summary.deputy?.id, summary.strategist?.id, dep.pairAffinity);
    }

    /** 出戰卡組 4 槽目前放的卡（空槽為 null）：有手動卡組就依序，沒有時用目錄前幾張 */
    deckSlotCards(): Array<SortieDeckCardInfo | null> {
        const cards = this._deps.prebattle?.cards() ?? [];
        const manual = this._deps.session.deck;
        const ids = manual.length === 0 ? cards.filter((c) => !isTallyCardPendingEffect(c)).slice(0, PLAYER_DECK_MAX_SIZE).map((c) => c.cardId) : manual;
        return Array.from({ length: PLAYER_DECK_MAX_SIZE }, (_, slot) => cards.find((c) => c.cardId === ids[slot]) ?? null);
    }

    /** 每張虎符這場的評語，照推薦順序排 */
    private _deckMatches(): Array<{ cardId: string; verdict: TallyMatch['verdict']; reason: string }> {
        const cards = this._deps.prebattle?.cards() ?? [];
        const field = this._deps.matchField?.();
        if (!field) return cards.map((c) => ({ cardId: c.cardId, verdict: 'even', reason: '' }));
        return judgeTallies(cards.filter((c) => this._deckPool().has(c.cardId)), field, PLAYER_DECK_MAX_SIZE).map((m) => ({
            cardId: m.cardId,
            verdict: m.verdict,
            reason: m.reasons.slice(0, 2).map((r) => {
                const name = !r.arg ? '' : 'troop' in r.arg ? this._t(`battle.troop.${r.arg.troop}`) : this._t(`battle.terrain.${r.arg.terrain}`);
                return this._tr(r.key, r.zh).replace('{0}', name);
            }).join('、'),
        }));
    }

    /** 可以選的虎符：預設那幾張加上玩家持有的 */
    private _deckPool(): Set<string> {
        const cards = this._deps.prebattle?.cards() ?? [];
        return new Set([...cards.slice(0, PLAYER_DECK_MAX_SIZE), ...this._ownedTallies()].map((c) => c.cardId));
    }

    /** 選卡面板要出現的篩選鈕：「推薦」一定有；持有超過 8 張才加「全部」與手上有的兵種 */
    deckFilters(types: readonly string[]): string[] {
        const pool = this._deckPool();
        if (pool.size <= DECK_FILTER_OVER) return [DECK_FILTER_RECOMMEND];
        const cards = this._deps.prebattle?.cards() ?? [];
        return [DECK_FILTER_RECOMMEND, DECK_FILTER_ALL, ...types.filter((t) => cards.some((c) => pool.has(c.cardId) && c.unitType === t))];
    }

    /** 選卡面板的格子：推薦的排前面；filter 可為「全部」「推薦」或某個兵種 */
    deckPickCells(filter: string = DECK_FILTER_ALL): SortieDeckCell[] {
        const cards = this._deps.prebattle?.cards() ?? [];
        const picked = new Set(this.deckSlotCards().map((c) => c?.cardId));
        const cells: SortieDeckCell[] = [];
        for (const match of this._deckMatches()) {
            const card = cards.find((c) => c.cardId === match.cardId)!;
            if (!this._deckPool().has(card.cardId)) continue;
            if (filter === DECK_FILTER_RECOMMEND ? match.verdict !== 'recommend' : filter !== DECK_FILTER_ALL && card.unitType !== filter) continue;
            cells.push({ ...match, name: card.name, unitType: card.unitType, selected: picked.has(card.cardId) });
        }
        return cells;
    }

    /** 「出戰卡組 4/4」；張數照畫面看到的算，用預設卡組時也一樣 */
    deckTitle(): string {
        return `${this._t('sortie.deck.label')} ${this.deckSlotCards().filter((c) => c !== null).length}/${PLAYER_DECK_MAX_SIZE}`;
    }

    /** 出戰卡組 4 槽（含優劣勢）；空槽為 null */
    deckSlotCells(): Array<SortieDeckCell | null> {
        const all = this.deckPickCells();
        const cards = this.deckSlotCards();
        return cards.map((card) => (card ? all.find((c) => c.cardId === card.cardId) ?? { cardId: card.cardId, name: card.name, unitType: card.unitType, verdict: 'even', reason: '', selected: true } : null));
    }

    /** 選卡面板點一張卡：放進或拿出卡組；還在用預設卡組時，從預設那幾張開始改 */
    async toggleDeckPick(cardId: string): Promise<'added' | 'removed' | 'full' | 'unknown' | 'pending'> {
        const cards = this._deps.prebattle?.cards() ?? [];
        // 殼卡不能選：已在卡組的可以拿掉，沒在的擋下並跳說明
        const shell = cards.find((c) => c.cardId === cardId);
        if (shell && isTallyCardPendingEffect(shell) && !this.deckSlotCards().some((c) => c?.cardId === cardId)) {
            this._notice = this._tr('sortie.tally.pending', '這張兵符還沒開放，先換別張');
            return 'pending';
        }
        const current = this.deckSlotCards().filter((c) => c !== null).map((c) => c!.cardId);
        const { deck, outcome } = toggleDeckCard(current, cardId, Array.from(this._deckPool()));
        if (outcome !== 'added' && outcome !== 'removed') return outcome;
        this.clearRecommendation();
        await this._deps.session.setDeck(deck, cards.map((c) => c.cardId));
        return outcome;
    }

    /** 出戰卡組 4 槽的文字；標題的「手動 n/4」已說明是不是預設卡組 */
    private _deckSlotTexts(texts: Record<string, string>): void {
        for (const [slot, card] of this.deckSlotCards().entries()) {
            if (!card) {
                texts[`deckSlotLabel${slot}`] = this._t('sortie.deck.empty');
                continue;
            }
            texts[`deckSlotLabel${slot}`] = card.name;
        }
    }

    /**
     * 邀請援軍鈕（PROG-2-11638）：援軍流程另卡，目前只顯示「即將開放」。
     * LobbyScene 的 btnInvite 已綁定此方法（PROG-2-11964）；提示文字走 sortieNotice 顯示。
     */
    inviteComingSoon(): string {
        this._notice = this._t('sortie.invite.comingSoon');
        return this._notice;
    }

    /** 邀請援軍（doc_spec_1596 §4.3）：對盟友發邀請，先答應者來；結果文字走 sortieNotice，開戰時才寫冷卻 */
    invite(): string {
        const out = this._deps.session.inviteAllyAid?.() ?? { status: 'none' as const };
        const general = out.generalName ?? '';
        this._notice = out.status === 'accepted' ? this._t('sortie.invite.accepted', general)
            : out.status === 'already' ? this._t('sortie.invite.locked.chosen')
            : out.status === 'declined' ? this._t('sortie.invite.none')
            : this._t('sortie.invite.noAlly');
        return this._notice;
    }

    /** 頭列關卡名：守方敵將（資料未載入時空白）；關卡名稱資料目前沒有，不寫死假文字 */
    private _weatherText(): string {
        const weather = this._deps.weather?.() ?? null;
        return weather === null ? '' : weatherSortieLine(weather, (key, ...args) => this._t(key, ...args));
    }

    private _encounterText(): string {
        const enemy = this._deps.getEnemyGeneral?.() ?? null;
        return enemy ? this._t('sortie.encounter.enemy', enemy.name) : '';
    }

    /** 切換任務戰法加成的勾選；沒有待發動時不變更 */
    async toggleSceneGambit(): Promise<void> {
        const gambit = this._deps.session.pendingSceneGambit;
        if (gambit) await this._deps.session.setPendingSceneGambitArmed(Boolean(gambit.disarmed));
    }

    /**
     * 一鍵推薦編制（PROG-2-9911）：依 PreBattleRecommend 推薦主將、參謀官、後勤官與出戰卡組，寫入 session，並記下每個選擇的理由。
     * 候選不足時仍套用能填的部分，並把缺口列在通知裡；沒有可出戰主將時不改動任何東西。
     */
    async recommend(): Promise<boolean> {
        const t = (key: string, ...args: string[]) => this._t(key, ...args);
        const prebattle = this._deps.prebattle;
        this._reasonLines = [];
        if (!prebattle || !prebattle.weights) {
            this._notice = t('sortie.recommend.unavailable');
            return false;
        }
        const generals = this._deployable();
        const cards = prebattle.cards();
        const pool = this._deckPool();
        const toCandidate = (g: GeneralConfig): PreBattleCommanderCandidate => ({
            id: g.id,
            str: statOf(g, 'str'),
            int: statOf(g, 'int'),
            lea: statOf(g, 'lea'),
            pol: statOf(g, 'pol'),
            bloodlineId: g.bloodlineId,
        });
        // 主將在名冊但不能出戰（任務中等）：改選可出戰武將，不採用名冊外的關卡指定主將（PROG-2-10009）
        const busy = this._deps.session.leadSubstitution?.() ?? null;
        const fixed = busy ? null : this._deps.fixedCommander?.() ?? null;
        const commanderPool = generals.map(toCandidate);
        if (fixed && !generals.some((g) => g.id === fixed.id)) commanderPool.push(toCandidate(fixed));
        const roster: PreBattleRosterInput = {
            commanders: commanderPool,
            strategists: generals.map(toCandidate),
            deputies: generals.map(toCandidate),
            // 推薦只從玩家池挑（與手動選卡 _deckPool 同一個池：持有的可用卡＋預設四張），不從全目錄挑
            tallies: cards.filter((c) => pool.has(c.cardId)).map((c) => ({ cardId: c.cardId, unitType: c.unitType, rarity: c.rarity, pendingEffect: isTallyCardPendingEffect(c) })),
        };
        const encounterId = prebattle.currentEncounterId();
        const rec: PreBattleRecommendation = encounterId
            ? recommendForEncounter(encounterId, roster, prebattle.encounters(), prebattle.weights)
            : recommendPreBattleLoadout(roster, prebattle.weights);
        // 年終守城等不在關卡表的對戰會標 UNKNOWN_ENCOUNTER：那是給程式看的，不寫給玩家
        const issueText = rec.issues.filter((i) => i !== 'UNKNOWN_ENCOUNTER').map((i) => t(`prebattle.issue.${i}`)).join('、');
        if (!rec.commander) {
            this._notice = issueText || t('sortie.recommend.failed');
            return false;
        }
        const nameOf = (id: string): string => (fixed?.id === id ? fixed.name : generals.find((g) => g.id === id)?.name) ?? id;
        const line = (role: string, name: string, reasonKey: string): string => t('sortie.recommend.line', role, name, t(reasonKey));

        // 名冊外的指定主將：出戰主將不設為空（空會讓戰場退回名冊外主將、沒有出征帳本，PROG-2-10008），
        // 還原成起始主將；名冊裡完全沒有可出戰武將時才維持空
        const recommendedId = rec.commander.id;
        const outsideRoster = !generals.some((g) => g.id === recommendedId);
        const leadTarget = busy ? busy.substitute.id : outsideRoster ? this._startingLeadId(generals) : recommendedId;
        if (this._deps.session.leadGeneralId !== leadTarget && !(await this._deps.session.setLeadGeneral(leadTarget))) {
            this._notice = t('sortie.recommend.failed');
            return false;
        }
        const commanderId = leadTarget ?? recommendedId;
        // 還原的主將已是主將，不能再兼參謀官 / 後勤官
        const strategist = rec.strategist && rec.strategist.id !== commanderId ? rec.strategist : null;
        const deputy = rec.deputy && rec.deputy.id !== commanderId ? rec.deputy : null;
        const commanderReason = (outsideRoster || busy) && leadTarget ? STARTING_LEAD_REASON_KEY : rec.commander.reasonKey;
        this._reasonLines.push(line(t('prebattle.role.commander'), nameOf(commanderId), commanderReason));
        const check = this._deps.session.setSortieSupport(strategist?.id ?? null, deputy?.id ?? null, commanderId);
        if (strategist) this._reasonLines.push(line(t('prebattle.role.strategist'), nameOf(strategist.id), strategist.reasonKey));
        if (deputy) this._reasonLines.push(line(t('prebattle.role.deputy'), nameOf(deputy.id), deputy.reasonKey));
        // 推薦沒有可用卡可補（留空）時，舊卡組裡的殼也要拿掉
        if (rec.tallyCards.length === 0 && this._deps.session.deck.some((id) => cards.some((c) => c.cardId === id && isTallyCardPendingEffect(c)))) {
            await this._deps.session.setDeck([], cards.map((c) => c.cardId));
        }
        if (rec.tallyCards.length > 0) {
            const names = rec.tallyCards.map((p) => cards.find((c) => c.cardId === p.cardId)?.name ?? p.cardId);
            await this._deps.session.setDeck(rec.tallyCards.map((p) => p.cardId), cards.map((c) => c.cardId));
            this._reasonLines.push(line(t('sortie.deck.label'), names.join('、'), rec.tallyCards[0].reasonKey));
        }
        const supportIssue = check.ok ? '' : check.issues.map((i) => this._t(SORTIE_LOADOUT_ISSUE_KEY[i])).join('、');
        const gaps = [issueText, supportIssue].filter((s) => s.length > 0).join('、');
        const done = gaps ? `${t('sortie.recommend.done')}（${gaps}）` : t('sortie.recommend.done');
        this._notice = busy ? `${t(LEAD_BUSY_NOTICE_KEY, busy.lead.name, busy.substitute.name)}；${done}` : done;
        return true;
    }

    private _canBestLineup(): boolean {
        return !this._deps.isTutorialBattle?.() && this._deps.best !== undefined && this._deps.prebattle?.weights != null && this._deployable().length > 0;
    }

    /** 底列的候選資料（NEW 置頂、不可出戰附最易解決的原因；dead 不列） */
    rosterView(): SortieRosterViewEntry[] {
        return buildSortieRosterView(this._sortieRecords());
    }

    /** 底列每格要顯示的文字：名字、NEW、可否出戰、原因與解決提示（已套文案，畫面端只負責排版） */
    rosterStripCells(): SortieStripCell[] {
        const generals = this._rosterGenerals();
        return this.rosterView().map((entry) => {
            const hint = sortieSkillHintOf(generals.find((g) => g.id === entry.id));
            return {
                id: entry.id,
                name: this.nameOf(entry.id),
                isNew: entry.isNew,
                eligible: entry.eligible,
                reasonText: entry.primaryReasonKey ? this._reasonText(entry.primaryReasonKey) : null,
                fixText: entry.primaryReasonKey ? this._reasonText(`${entry.primaryReasonKey}.fix`) : null,
                tacticCount: hint.tacticIds.length,
                ultimateCount: hint.ultimateIds.length || hint.choices.length,
            };
        });
    }

    /** 底列某位武將的名字（找不到回 id） */
    nameOf(id: string): string {
        return this._rosterGenerals().find((g) => g.id === id)?.name ?? id;
    }

    private _rosterGenerals(): readonly GeneralConfig[] {
        const list = this._deps.session.roster ?? this._deployable();
        const merge = this._deps.session.withHeirArt?.bind(this._deps.session);
        return merge ? list.map((g) => merge(g)) : list;
    }

    private _sortieRecords(): SortieRosterRecord[] {
        const session = this._deps.session;
        const newIds = new Set(this._deps.best?.newGeneralIds?.() ?? []);
        return this._rosterGenerals().map((g) => ({
            id: g.id,
            str: statOf(g, 'str'),
            int: statOf(g, 'int'),
            lea: statOf(g, 'lea'),
            pol: statOf(g, 'pol'),
            bloodlineId: g.bloodlineId,
            units: unitsOf(g),
            skillTags: [],
            isNew: newIds.has(g.id),
            deployCheck: this._deployCheck(g.id),
        }));
    }

    /** 玩家持有、且在虎符目錄內的卡（不是全目錄） */
    private _ownedTallies(): Array<{ cardId: string; unitType: string; rarity: string; pendingEffect?: boolean }> {
        const owned = new Set(Object.values(this._deps.session.tallyCards ?? {}).map((card) => card.templateId));
        return (this._deps.prebattle?.cards() ?? [])
            .filter((card) => owned.has(card.cardId))
            .map((card) => ({ cardId: card.cardId, unitType: card.unitType, rarity: card.rarity, pendingEffect: isTallyCardPendingEffect(card) }));
    }

    /** 敵方特徵：優先用注入的；否則由守方敵將的兵種適性推得（S／A 等權，無資料時沒有主力兵種） */
    private _enemyProfile(): SortieEnemyProfile {
        const injected = this._deps.best?.enemy?.();
        if (injected) return injected;
        const apt = this._deps.getEnemyGeneral?.()?.troopAptitude ?? {};
        const units = Object.entries(apt).filter(([, grade]) => grade === 'S' || grade === 'A').map(([unit]) => unit.toLowerCase());
        const share = units.length > 0 ? 1 / units.length : 0;
        return { unitShare: Object.fromEntries(units.map((unit) => [unit, share])), skillTags: [] };
    }

    /** 一鍵最佳陣容的純邏輯結果（不寫入 session）；權重或剋制表未就緒時回傳 null */
    bestLineup(): SortieLineupResult | null {
        const best = this._deps.best;
        const weights = this._deps.prebattle?.weights ?? null;
        if (!best || !weights) return null;
        const encounterId = this._deps.prebattle?.currentEncounterId() ?? null;
        const encounter = encounterId ? this._deps.prebattle?.encounters().find((e) => e.id === encounterId) : undefined;
        return buildBestSortieLineup({
            roster: this._sortieRecords(),
            tallies: this._ownedTallies(),
            enemy: this._enemyProfile(),
            counterTable: best.counterTable,
            lockedCommanderId: encounter?.playerGeneralId,
            override: encounterId ? weights.encounterOverrides[encounterId] ?? {} : {},
        }, weights);
    }

    /**
     * 一鍵最佳陣容（doc_spec_1603 §9）：寫入主將、參謀官、後勤官與卡組，並記下理由；可用 undoBestLineup 復原。
     * 教學戰不排（§14）；結果結構不通過時不改動任何東西。
     */
    async applyBestLineup(): Promise<boolean> {
        const t = (key: string, ...args: string[]) => this._t(key, ...args);
        this._reasonLines = [];
        if (this._deps.isTutorialBattle?.()) {
            this._notice = t('sortie.best.disabled.tutorial');
            return false;
        }
        const result = this.bestLineup();
        if (!result || !result.ok || !result.commander) {
            this._notice = t('sortie.best.failed');
            return false;
        }
        const session = this._deps.session;
        const before = this.commander();
        const prev: SortieBestUndo = {
            leadGeneralId: session.leadGeneralId,
            ...(before ? this._effective(before.id) : { strategistUid: null, deputyUid: null }),
            deck: [...session.deck],
        };
        const commanderId = result.commander.id;
        if (session.leadGeneralId !== commanderId && !(await session.setLeadGeneral(commanderId))) {
            this._notice = t('sortie.best.failed');
            return false;
        }
        const check = session.setSortieSupport(result.strategist?.id ?? null, result.deputy?.id ?? null, commanderId);
        if (!check.ok) {
            await session.setLeadGeneral(prev.leadGeneralId);
            this._notice = t('sortie.best.failed');
            return false;
        }
        const cards = this._deps.prebattle?.cards() ?? [];
        const deckIds = result.tallyCards.map((p) => p.cardId);
        await session.setDeck(deckIds, cards.map((c) => c.cardId));

        const line = (role: string, name: string, reasonKey: string): string => t('sortie.recommend.line', role, name, t(reasonKey));
        this._reasonLines.push(line(t('prebattle.role.commander'), this.nameOf(commanderId), result.commander.reasonKey));
        if (result.strategist) this._reasonLines.push(line(t('prebattle.role.strategist'), this.nameOf(result.strategist.id), result.strategist.reasonKey));
        if (result.deputy) this._reasonLines.push(line(t('prebattle.role.deputy'), this.nameOf(result.deputy.id), result.deputy.reasonKey));
        if (result.tallyCards.length > 0) {
            const names = result.tallyCards.map((p) => cards.find((c) => c.cardId === p.cardId)?.name ?? p.cardId);
            this._reasonLines.push(line(t('sortie.deck.label'), names.join('、'), result.tallyCards[0].reasonKey));
        }
        const notes = [t('sortie.best.done')];
        for (const miss of result.newNotPicked) {
            const reason = t(miss.reason === 'no-counter' ? 'sortie.best.reason.noCounter' : 'sortie.best.reason.power');
            notes.push(t('sortie.best.newNotPicked', this.nameOf(miss.id), reason));
        }
        this._bestUndo = prev;
        this._notice = notes.join('；');
        return true;
    }

    /** 復原最近一次一鍵最佳陣容前的編制；沒有可復原的快照時回傳 false */
    async undoBestLineup(): Promise<boolean> {
        const prev = this._bestUndo;
        if (!prev) {
            this._notice = this._t('sortie.best.noUndo');
            return false;
        }
        const session = this._deps.session;
        if (session.leadGeneralId !== prev.leadGeneralId) await session.setLeadGeneral(prev.leadGeneralId);
        session.setSortieSupport(prev.strategistUid, prev.deputyUid, prev.leadGeneralId);
        await session.setDeck(prev.deck, (this._deps.prebattle?.cards() ?? []).map((c) => c.cardId));
        this._bestUndo = null;
        this._reasonLines = [];
        this._notice = this._t('sortie.best.undone');
        return true;
    }

    /**
     * 起始主將（PROG-2-10008）：名冊外的指定主將不能當出戰主將時，出戰主將還原成這個人。
     * 優先目前主將（開局指定的核心主將），其次張飛（預設核心），最後退回統率最高的可出戰武將；沒有可出戰武將回傳 null。
     */
    private _startingLeadId(generals: readonly GeneralConfig[]): string | null {
        return pickStartingLead(generals, this._deps.session.leadGeneralId)?.id ?? null;
    }

    /** 最近一次套用預設時解析出的帶隊武將（卡 D 之後接卡槽用；失效者為 null） */
    lastAppliedSlotLeaders: (string | null)[] = [];

    /** 把目前的參謀官 / 後勤官存成這位主將的編制預設（DEP-14）；沒有預設儲存時回傳 false */
    savePreset(): boolean {
        const commander = this.commander();
        const store = this._deps.presets;
        if (!commander || !store) return false;
        const old = normalizePresetV2(store.get()[commander.id], commander.id);
        store.set(savePresetFor(store.get(), commander.id, this._effective(commander.id), {
            deck: this._deps.session.deck,
            // 帶隊武將要等卡 D 才有狀態；先保留舊預設的值，不覆蓋成空
            slotLeaders: old?.slotLeaders ?? [],
            savedAtSeason: this._deps.currentSeason?.() ?? null,
        }));
        this._notice = this._t('sortie.preset.saved');
        return true;
    }

    /**
     * 套用這位主將的編制預設（DEP-14 推薦）：只保留仍可出戰的人選，失效的欄位改為不派。
     * 回傳是否套用成功；沒有預設或預設全部失效時回傳 false，不改動目前編制。
     */
    applyPreset(): boolean {
        const commander = this.commander();
        const store = this._deps.presets;
        if (!commander || !store) return false;
        const deployableIds = new Set(this._deployable().map((g) => g.id));
        const entry = normalizePresetV2(store.get()[commander.id], commander.id);
        const resolved = resolvePreset(entry, commander.id, deployableIds);
        const owned = new Set(Object.values(this._deps.session.tallyCards ?? {}).map((card) => card.templateId));
        const catalog = this._deps.prebattle?.cards();
        const usableCards = new Set((catalog ? catalog.filter((c) => !isTallyCardPendingEffect(c)).map((c) => c.cardId) : Array.from(owned)).filter((id) => owned.has(id)));
        const deckResult = resolvePresetDeck(entry?.deck, usableCards);
        this.lastAppliedSlotLeaders = resolveSlotLeaders(entry?.slotLeaders, commander.id, deployableIds);
        if (!hasUsablePreset(resolved) && deckResult.deck.length === 0) {
            this._notice = this._t('sortie.preset.unavailable');
            return false;
        }
        const t = (key: string, ...args: string[]) => this._t(key, ...args);
        const nameOfCard = (id: string): string => catalog?.find((c) => c.cardId === id)?.name ?? id;
        // 失效欄位置空並顯示原因（不自動替補）
        const invalid = [
            ...[entry?.strategistUid, entry?.deputyUid]
                .filter((uid): uid is string | null => uid !== undefined)
                .filter((uid) => uid && uid !== resolved.strategistUid && uid !== resolved.deputyUid)
                .map((uid) => this.nameOf(uid as string)),
            ...deckResult.dropped.map(nameOfCard),
        ];
        // setDeck 的卡組是同步先寫入、存檔才非同步，這裡不等存檔
        if (entry && entry.deck.length > 0) void this._deps.session.setDeck(deckResult.deck, (catalog ?? []).map((c) => c.cardId));
        const check = this._deps.session.setSortieSupport(resolved.strategistUid, resolved.deputyUid, commander.id);
        const notes = [check.ok ? t('sortie.preset.applied') : check.issues.map((i) => t(SORTIE_LOADOUT_ISSUE_KEY[i])).join('、')];
        for (const name of invalid) notes.push(t('sortie.preset.invalid', name));
        this._notice = notes.join('；');
        return check.ok;
    }

    /** 實際生效的支援（存著但已失效的人，例如後來被改成主將，視為不派） */
    private _effective(commanderId: string): SortieSupport {
        const summary = this._deps.session.getSortieSupportSummary(commanderId);
        return { strategistUid: summary.strategist?.id ?? null, deputyUid: summary.deputy?.id ?? null };
    }

    private _assign(role: SortieRole, uid: string | null): SortieLoadoutCheck {
        const commander = this.commander();
        const support = commander ? this._effective(commander.id) : { strategistUid: null, deputyUid: null };
        return role === 'strategist'
            ? this._deps.session.setSortieSupport(uid, support.deputyUid, commander?.id ?? null)
            : this._deps.session.setSortieSupport(support.strategistUid, uid, commander?.id ?? null);
    }
}
