// @spec-source → 轉蛋系統.md (doc_spec_0042)；PROG-2-1429 依建檔紀錄補標出處
import { sys } from 'cc';
import type { GeneralConfig, GeneralDetailRarityTier } from '../models/GeneralUnit';
import { Faction } from '../config/Constants';
import { services } from '../managers/ServiceLoader';
import { SyncActionType } from '../systems/SyncManager';
import { buildGachaSyncRecord } from '../systems/GachaSyncRecord';
import { featuredGeneralsOf, isLimitedPoolOpen, limitedPoolAcceptsCurrency, type LimitedPoolRates, type LimitedPoolWindow } from '../systems/LimitedPoolSchedule';
import type { GachaCurrencyType } from '../systems/GachaCurrency';
import { checkWalletBalance, formatInsufficientMessage, QA_STARTER_GACHA_WALLET, STARTER_GACHA_WALLET } from './GachaWalletRules';
import { GACHA_MENTOR_RARITY_RATES, GACHA_RARITY_RATES, GACHA_SMALL_PITY_INTERVAL, drawGeneralOnce, normalizeGachaPity, normalizeGachaPityBook, resolveGachaPityBook, type GachaPityBook, type GachaPityState, type GachaPool, type GachaRarity } from '../systems/GachaDraw';
import { destinyShopCredits, exchangeDestinyShop, pullsToNextDestinyCredit, type DestinyShopBlockReason } from '../systems/DestinyShop';
import { formatDrawResultText, inferRarityTier } from '../gacha/GachaRarity';
import { ActionLogStore, type GachaActionType, type GachaCurrencyKey, type GachaHistoryRecord } from './ActionLogStore';
import { clearLegacyGachaPity, clearLegacyGachaWallet, readLegacyGachaPity, readLegacyGachaWallet } from '../api/clientstorage/GachaLegacyStorage';

export interface LocalGachaRollOptions {
    factionFilter?: 'all' | 'player' | 'enemy';
    /** Up 武將 id 名單（規格：SSR 70% / SR 80% 從 Up 抽）；沒有 Up 時所有桶都走常設 */
    upGeneralIds?: readonly string[];
    /** 測試用隨機來源；沒指定時用建構時的預設亂數源 */
    rng?: () => number;
    /** 測試用時間點（毫秒）；沒指定時用現在時間，限定池開放與否以此判斷 */
    nowMs?: number;
}

/** 服務層的貨幣鍵對應 GachaCurrency 的貨幣種類；沒有對應的鍵不做限定池貨幣檢查。 */
const SERVICE_CURRENCY_TYPE: Partial<Record<GachaCurrencyKey, GachaCurrencyType>> = {
    gems: 'SPIRIT_JADE',
    bronze: 'BRONZE_CHARM',
};

export interface LocalGachaResultEntry {
    general: GeneralConfig;
    rarityTier: GeneralDetailRarityTier;
    drawIndex: number;
    displayText: string;
    poolId: string;
    actionType: GachaActionType;
    currencyKey: GachaCurrencyKey;
}

export interface LocalGachaWalletSnapshot {
    gems: number;
    gold: number;
    tickets: number;
    /** 銅錢符（免費貨幣，僅常設池）；PROG-2-0339 新增，舊檔補 0 */
    bronze: number;
    /** 求籤令（定向道具，不是池幣）；PROG-2-0339 新增，舊檔補 0 */
    oracle: number;
    /** 支援券（只用於支援卡池）；PROG-2-1085 新增，舊檔補 0 */
    mentorTickets: number;
    /** 積分（教官卡滿星溢出轉化）；PROG-2-1095 新增，舊檔補 0 */
    scorePoints: number;
}

interface PerformGachaRequest {
    actionType: GachaActionType;
    poolId: string;
    drawCount: number;
    cost: number;
    currencyKey: GachaCurrencyKey;
    /** 第二種貨幣（紅顏池券＋靈玉拆分扣款）：同一批抽卡一起扣 */
    secondary?: { currencyKey: GachaCurrencyKey; cost: number };
    generals: GeneralConfig[];
    options?: LocalGachaRollOptions;
}

const SINGLE_PLAYER_MODE_KEY = 'ucuf.gacha.single-player-mode';
const DEV_AUTO_TOPUP_KEY = 'ucuf.gacha.dev-auto-topup';
/** QA 種子開關：localStorage 設為 'true' 時，新檔起始錢包改用 QA_STARTER_GACHA_WALLET（黃金 128,450）；正式環境不設（PROG-2-9149） */
export const QA_RICH_WALLET_KEY = 'ucuf.qa.rich-wallet';

function defaultWallet(): LocalGachaWalletSnapshot {
    let qa = false;
    try { qa = sys.localStorage.getItem(QA_RICH_WALLET_KEY) === 'true'; } catch { qa = false; }
    return { ...(qa ? QA_STARTER_GACHA_WALLET : STARTER_GACHA_WALLET) };
}

function cloneGeneral(general: GeneralConfig): GeneralConfig {
    try {
        return JSON.parse(JSON.stringify(general)) as GeneralConfig;
    } catch {
        return { ...general };
    }
}

function normalizeCount(value: number): number {
    return Math.max(1, Math.floor(Number.isFinite(value) ? value : 1));
}

function normalizeCost(value: number): number {
    const resolved = Math.floor(Number.isFinite(value) ? value : 0);
    return Math.max(0, resolved);
}

function normalizeWalletValue(value: unknown, fallback: number): number {
    const resolved = Math.floor(Number(value));
    if (!Number.isFinite(resolved)) {
        return fallback;
    }
    return Math.max(0, resolved);
}

/** 錢包欄位缺漏或壞掉時用預設值補齊 */
function normalizeWalletSnapshot(value: Partial<LocalGachaWalletSnapshot>): LocalGachaWalletSnapshot {
    const DEFAULT_WALLET = defaultWallet();
    return {
        gems: normalizeWalletValue(value.gems, DEFAULT_WALLET.gems),
        gold: normalizeWalletValue(value.gold, DEFAULT_WALLET.gold),
        tickets: normalizeWalletValue(value.tickets, DEFAULT_WALLET.tickets),
        bronze: normalizeWalletValue(value.bronze, DEFAULT_WALLET.bronze),
        oracle: normalizeWalletValue(value.oracle, DEFAULT_WALLET.oracle),
        mentorTickets: normalizeWalletValue(value.mentorTickets, DEFAULT_WALLET.mentorTickets),
        scorePoints: normalizeWalletValue(value.scorePoints, DEFAULT_WALLET.scorePoints),
    };
}

function isSsrTier(tier: GeneralDetailRarityTier): boolean {
    return tier === 'legendary' || tier === 'mythic';
}

/** 候選武將分桶：legendary／mythic 為 SSR，epic 為 SR，其餘為 R；Up 名單命中者進 Up 桶 */
function buildGachaPool(candidates: GeneralConfig[], upGeneralIds: readonly string[]): GachaPool<GeneralConfig> {
    const up = new Set(upGeneralIds);
    const ssrUp: GeneralConfig[] = [];
    const ssrOther: GeneralConfig[] = [];
    const srUp: GeneralConfig[] = [];
    const srOther: GeneralConfig[] = [];
    const rOther: GeneralConfig[] = [];
    for (const general of candidates) {
        const tier = inferRarityTier(general);
        const isUp = up.has(general.id);
        if (isSsrTier(tier)) (isUp ? ssrUp : ssrOther).push(general);
        else if (tier === 'epic') (isUp ? srUp : srOther).push(general);
        else rOther.push(general);
    }
    return { ssrUp, ssrOther, srUp, srOther, rOther };
}



/**
 * 轉蛋的存放處（保底表與錢包，由呼叫端接到存檔）；沒有時只存在記憶體中，例如載入畫面的預覽服務。
 * read* 回傳 null 代表存檔裡沒有這筆資料（舊檔），會改讀舊 localStorage 做一次性遷移。
 */
export interface GachaSaveStore {
    readPity(): GachaPityBook | null;
    writePity(book: GachaPityBook): void;
    readWallet(): Partial<LocalGachaWalletSnapshot> | null;
    writeWallet(wallet: LocalGachaWalletSnapshot): void;
    /** 選填：存檔端的轉蛋資料版本號。外部改動（讀檔、新遊戲、成就入帳）會讓它改變，服務據此丟掉過期快取 */
    revision?(): number;
    /** 選填：抽卡結果同步入冊（不存檔）。扣款與保底寫入前呼叫，與扣款落在同一次存檔 */
    enroll?(results: readonly LocalGachaResultEntry[]): void;
    /** 選填：把 fn 內的寫入併成一次存檔（扣款、保底、入冊要嘛全寫、要嘛全不寫）；沒有時逐筆寫入 */
    batch?<T>(fn: () => T): T;
}

/** 黃金召喚、召喚券的抽卡紀錄與保底帳本 id */
const SUMMON_PITY_POOL_ID = 'GENERAL_STANDARD_01';

export class LocalGachaService {
    private readonly _actionLogStore = ActionLogStore.getInstance();
    private _singlePlayerModeEnabled = this._loadSinglePlayerModeEnabled();
    /** 錢包（第一次用到才讀取，避免建構時就碰存檔） */
    private _walletCache: LocalGachaWalletSnapshot | null = null;
    /** 各池保底計數（poolId → 狀態）；各池獨立計數（轉蛋系統 §保底計算）；第一次用到才讀取，避免建構時就碰存檔 */
    private _pityBookCache: GachaPityBook | null = null;
    private _limitedWindows: readonly LimitedPoolWindow[] = [];
    /** 限定池機率（data/limited-pool-schedule.json 的 rates）；沒有或不合法時限定池退回共用名將池機率 */
    private _limitedRates: LimitedPoolRates | null = null;
    /** 快取對應的存檔版本號；和存檔端現在的版本不同就代表快取過期 */
    private _syncedRevision: number | undefined;
    /** 舊 localStorage 錢包／保底是否還待遷移（每個實例最多讀一次舊鍵；存檔已有資料時不讀） */
    private _legacyWalletPending = true;
    private _legacyPityPending = true;

    /** defaultRng：沒指定 options.rng 時用的亂數源；正式環境傳存檔亂數源（Q25），讀檔不能重抽 */
    constructor(
        private readonly _saveStore: GachaSaveStore | null = null,
        private readonly _defaultRng: () => number = Math.random,
    ) {}

    /** 設定限定池排程（由 data/limited-pool-schedule.json 解析而來）；沒有設定時沒有任何限定池。 */
    public setLimitedPoolWindows(windows: readonly LimitedPoolWindow[]): void {
        this._limitedWindows = [...windows];
    }

    /** 設定限定池機率（由排程檔的 rates 解析而來）；傳 null 就退回共用名將池機率。 */
    public setLimitedPoolRates(rates: LimitedPoolRates | null): void {
        this._limitedRates = rates ? { ...rates } : null;
    }

    /** 此池抽取用的稀有度機率：限定池用排程檔的 rates，其餘池用共用名將池機率（轉蛋共用一套規則，只換數值）。 */
    public ratesOf(poolId: string): Readonly<Record<GachaRarity, number>> {
        const isLimited = this._limitedWindows.some((window) => window.poolId === poolId);
        return isLimited && this._limitedRates ? this._limitedRates : GACHA_RARITY_RATES;
    }

    public isSinglePlayerModeEnabled(): boolean {
        return this._singlePlayerModeEnabled;
    }

    public toggleSinglePlayerModeEnabled(): boolean {
        this._singlePlayerModeEnabled = !this._singlePlayerModeEnabled;
        this._persistSinglePlayerModeEnabled();
        return this._singlePlayerModeEnabled;
    }

    public setSinglePlayerModeEnabled(enabled: boolean): void {
        this._singlePlayerModeEnabled = !!enabled;
        this._persistSinglePlayerModeEnabled();
    }

    /** 開發開關：餘額不足時自動補款。正式流程預設關閉。 */
    public isDevAutoTopUpEnabled(): boolean {
        try { return sys.localStorage.getItem(DEV_AUTO_TOPUP_KEY) === 'true'; } catch { return false; }
    }

    /** 開發用自動補款開著時，餘額不夠 cost 就補到夠並回 true（共通 API 路徑的抽卡報價用，與舊路徑同一套補款規則） */
    public devTopUp(currencyKey: GachaCurrencyKey, cost: number): boolean {
        if (!this.isDevAutoTopUpEnabled()) return false;
        try { this._assertSufficientCurrency(currencyKey, cost); return true; } catch { return false; }
    }

    public setDevAutoTopUpEnabled(enabled: boolean): void {
        try { sys.localStorage.setItem(DEV_AUTO_TOPUP_KEY, enabled ? 'true' : 'false'); } catch { /* 本機偏好寫不進去不影響遊戲 */ }
    }

    public getWalletSnapshot(): LocalGachaWalletSnapshot {
        return { ...this._walletOf() };
    }

    public getCurrencyAmount(currencyKey: GachaCurrencyKey): number {
        return this._walletOf()[currencyKey];
    }

    public grantCurrency(currencyKey: GachaCurrencyKey, amount: number): number {
        const resolvedAmount = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
        if (resolvedAmount <= 0) {
            return this._walletOf()[currencyKey];
        }

        this._walletOf()[currencyKey] = Math.max(0, this._walletOf()[currencyKey] + resolvedAmount);
        this._persistWalletSnapshot();
        return this._walletOf()[currencyKey];
    }

    /** 非抽卡用途的扣款（例如招募俘虜，PROG-2-0082）；餘額不足時不扣、回傳 false */
    public spendCurrency(currencyKey: GachaCurrencyKey, amount: number): boolean {
        const cost = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
        if (cost <= 0) {
            return true;
        }
        if (this._walletOf()[currencyKey] < cost) {
            return false;
        }
        this._spendCurrency(currencyKey, cost);
        return true;
    }

    public async getRecentPullHistory(limit: number): Promise<{ total: number; records: GachaHistoryRecord[] }> {
        return this._actionLogStore.getRecentGachaHistory(limit);
    }

    public async performLocalGacha(
        poolId: string,
        drawCount: number,
        cost: number,
        generals: GeneralConfig[],
        options: LocalGachaRollOptions = {},
        currencyKey: 'gems' | 'bronze' = 'gems',
    ): Promise<LocalGachaResultEntry[]> {
        return this._performGacha({
            actionType: 'LOCAL_GACHA_PULL',
            poolId,
            drawCount,
            cost,
            currencyKey,
            generals,
            options,
        });
    }

    public async performGoldSummon(
        drawCount: number,
        generals: GeneralConfig[],
        options: LocalGachaRollOptions = {},
    ): Promise<LocalGachaResultEntry[]> {
        const resolvedCount = normalizeCount(drawCount);
        return this._performGacha({
            actionType: 'LOCAL_GOLD_SUMMON',
            poolId: SUMMON_PITY_POOL_ID,
            drawCount: resolvedCount,
            cost: 500 * resolvedCount,
            currencyKey: 'gold',
            generals,
            options,
        });
    }

    public async performTicketSummon(
        drawCount: number,
        generals: GeneralConfig[],
        options: LocalGachaRollOptions = {},
    ): Promise<LocalGachaResultEntry[]> {
        const resolvedCount = normalizeCount(drawCount);
        return this._performGacha({
            actionType: 'LOCAL_TICKET_SUMMON',
            poolId: SUMMON_PITY_POOL_ID,
            drawCount: resolvedCount,
            cost: resolvedCount,
            currencyKey: 'tickets',
            generals,
            options,
        });
    }

    /**
     * 紅顏池券＋靈玉拆分扣款（12/09 PM 裁定）：券與靈玉同一批扣，抽到的武將照常入名冊。
     * payment.tickets 張券＋payment.gems 靈玉；兩者任一不夠整批不扣。
     */
    public async performMixedPoolGacha(
        poolId: string,
        drawCount: number,
        payment: { tickets: number; gems: number },
        generals: GeneralConfig[],
        options: LocalGachaRollOptions = {},
    ): Promise<LocalGachaResultEntry[]> {
        return this._performGacha({
            actionType: 'LOCAL_GACHA_PULL',
            poolId,
            drawCount: normalizeCount(drawCount),
            cost: payment.gems,
            currencyKey: 'gems',
            secondary: { currencyKey: 'tickets', cost: payment.tickets },
            generals,
            options,
        });
    }

    /** 指定卡池的召喚券召喚（PROG-2-1086 紅顏池）：扣召喚券，抽到的武將照常入名冊 */
    public async performPoolTicketSummon(
        poolId: string,
        drawCount: number,
        generals: GeneralConfig[],
        options: LocalGachaRollOptions = {},
    ): Promise<LocalGachaResultEntry[]> {
        const resolvedCount = normalizeCount(drawCount);
        return this._performGacha({
            actionType: 'LOCAL_TICKET_SUMMON',
            poolId,
            drawCount: resolvedCount,
            cost: resolvedCount,
            currencyKey: 'tickets',
            generals,
            options,
        });
    }

    /**
     * 支援卡池召喚（PROG-2-1085）：扣支援券，每抽 1 張。generals 由呼叫端先篩成支援卡目錄裡的武將；
     * 抽到的只會變成教官卡（入冊回呼端依 poolId 判斷），不進名冊。
     */
    public async performSupportCardSummon(
        poolId: string,
        drawCount: number,
        generals: GeneralConfig[],
        options: LocalGachaRollOptions = {},
    ): Promise<LocalGachaResultEntry[]> {
        const resolvedCount = normalizeCount(drawCount);
        return this._performGacha({
            actionType: 'LOCAL_SUPPORT_SUMMON',
            poolId,
            drawCount: resolvedCount,
            cost: resolvedCount,
            currencyKey: 'mentorTickets',
            generals,
            options,
        });
    }

    /** 本池累計抽數與上次出 SSR 的抽數（PROG-2-9024，轉蛋 API 的保底顯示用） */
    public getPoolPityState(poolId: string): { pullCount: number; lastSsrPull: number } {
        const state = normalizeGachaPity(this._pityBookOf()[poolId]);
        return { pullCount: state.pullCount, lastSsrPull: state.lastSsrPull ?? 0 };
    }

    /** 此刻各限定池的焦點武將（池未開放時為空陣列） */
    public getFeaturedGeneralIds(poolId: string, nowMs: number = Date.now()): string[] {
        return featuredGeneralsOf(this._limitedWindows, poolId, nowMs);
    }

    /** 此刻開放中的限定池時間窗（沒有時為 null） */
    public getOpenLimitedWindow(poolId: string, nowMs: number = Date.now()): LimitedPoolWindow | null {
        return this._limitedWindows.find((w) => w.poolId === poolId && isLimitedPoolOpen(w, nowMs)) ?? null;
    }

    private _limitedHardPity = false;

    /** 單機限定池 SSR 天井開關（大廳依 limitedHardPityEnabled 設定，預設開） */
    public setLimitedHardPity(on: boolean): void {
        this._limitedHardPity = on;
    }

    /** 本池此刻生效的 SSR 天井抽數；沒開或不是限定池回 undefined */
    public limitedSsrHardAtOf(poolId: string): number | undefined {
        return this._limitedHardPity && this._limitedWindows.some((window) => window.poolId === poolId) ? GACHA_SMALL_PITY_INTERVAL : undefined;
    }

    /**
     * 黃金召喚與召喚券（名將）的 SSR 天井：與限定池同一個開關、同一個抽數。
     * 兩者共用 GENERAL_STANDARD_01 這本保底帳；開關沒開回 null。畫面三處的數字都讀這裡。
     */
    public summonPity(): { hardAt: number; sinceSsr: number; ssrRate: number; srRate: number; srEvery: number } | null {
        if (!this._limitedHardPity) return null;
        const state = this.getPoolPityState(SUMMON_PITY_POOL_ID);
        const rates = this.ratesOf(SUMMON_PITY_POOL_ID);
        return {
            hardAt: GACHA_SMALL_PITY_INTERVAL,
            sinceSsr: Math.min(GACHA_SMALL_PITY_INTERVAL - 1, Math.max(0, state.pullCount - state.lastSsrPull)),
            ssrRate: rates.SSR, srRate: rates.SR, srEvery: GACHA_SMALL_PITY_INTERVAL,
        };
    }

    private _ssrHardAtOfPull(poolId: string, actionType: GachaActionType): number | undefined {
        const summon = poolId === SUMMON_PITY_POOL_ID && (actionType === 'LOCAL_GOLD_SUMMON' || actionType === 'LOCAL_TICKET_SUMMON');
        return summon ? this.summonPity()?.hardAt : this.limitedSsrHardAtOf(poolId);
    }

    /** 舊保底表（遷移到 reward.pity 時讀；GCH-R5） */
    public readPityBook(): GachaPityBook {
        return this._pityBookOf();
    }

    /** 天命商店（PROG-2-1157）：本池目前可兌換次數（每池每滿 200 抽 1 次） */
    public getDestinyShopCredits(poolId: string): number {
        return destinyShopCredits(this._pityBookOf()[poolId]);
    }

    /** 天命商店（PROG-2-1157）：本池距離下一次兌換資格還差幾抽 */
    public getPullsToNextDestinyCredit(poolId: string): number {
        return pullsToNextDestinyCredit(this._pityBookOf()[poolId]);
    }

    /** 天命商店（PROG-2-1158）：本池可兌換的 SSR 候選；與 exchangeDestinyShop 走同一條篩選規則 */
    public getDestinyShopCandidates(generals: GeneralConfig[]): GeneralConfig[] {
        return this._filterCandidates(generals).filter((general) => isSsrTier(inferRarityTier(general)));
    }

    /** 天命商店兌換對象是否合法（在本池且為 SSR）；合法回 null。共通 API 扣資格前先驗，不合法不消耗次數 */
    public checkDestinyTarget(generals: GeneralConfig[], targetId: string): DestinyShopBlockReason | null {
        if (!this._filterCandidates(generals).some((general) => general.id === targetId)) return 'not-in-pool';
        if (!this.getDestinyShopCandidates(generals).some((general) => general.id === targetId)) return 'not-ssr';
        return null;
    }

    /**
     * 天命商店兌換（PROG-2-1157）：用一次大保底資格換本池任一位 SSR。
     * generals 是本池候選名單（與抽卡時相同）。成功時回傳 entry，入冊與保底寫回同一批存檔；
     * 資格不足或目標不合法時 entry 為 null、回傳擋下原因，不改任何狀態。
     */
    public exchangeDestinyShop(
        poolId: string,
        generals: GeneralConfig[],
        targetId: string,
        /** 資格已由共通 API（reward.pity.redeem）扣過：只驗對象、入冊與寫紀錄，不碰舊保底表（GCH-R5） */
        externalCredit = false,
    ): { entry: LocalGachaResultEntry | null; reason: DestinyShopBlockReason | null } {
        const candidates = this._filterCandidates(generals);
        const ssrIds = this.getDestinyShopCandidates(generals).map((general) => general.id);
        let nextPity: GachaPityState | null = null;
        if (externalCredit) {
            const blocked = this.checkDestinyTarget(generals, targetId);
            if (blocked) return { entry: null, reason: blocked };
        } else {
            const outcome = exchangeDestinyShop(this._pityBookOf()[poolId], targetId, candidates.map((general) => general.id), ssrIds);
            nextPity = outcome.nextPity;
            if (!nextPity) return { entry: null, reason: outcome.reason };
        }

        const general = cloneGeneral(candidates.find((candidate) => candidate.id === targetId)!);
        const rarityTier = inferRarityTier(general);
        const entry: LocalGachaResultEntry = {
            general,
            rarityTier,
            drawIndex: 1,
            displayText: `天命商店兌換 [${rarityTier}] ${general.name}`,
            poolId,
            actionType: 'LOCAL_DESTINY_SHOP_EXCHANGE',
            currencyKey: 'gems',
        };
        const logged = services().sync.pushAction(
            'LOCAL_DESTINY_SHOP_EXCHANGE',
            {
                poolId,
                drawCount: 1,
                cost: 0,
                currencyKey: 'gems',
                localOnly: true,
                results: [{ id: general.id, name: general.name, rarityTier, displayText: entry.displayText }],
            },
            SyncActionType.DEFERRABLE,
        );
        if (!logged) {
            throw new Error('[LocalGachaService] 天命商店兌換紀錄寫入失敗。');
        }

        const commit = (): void => {
            this._saveStore?.enroll?.([entry]);
            if (nextPity) {
                this._pityBookCache = { ...this._pityBookOf(), [poolId]: nextPity };
                this._persistPityBook();
            }
        };
        if (this._saveStore?.batch) {
            this._saveStore.batch(commit);
        } else {
            commit();
        }
        return { entry, reason: null };
    }

    /**
     * 抽卡改走共通 API（reward.roll）後，只補抽卡紀錄（不扣款、不入冊、不動舊保底表）：
     * 扣款在錢包命令、入冊在發武將 handler，這裡讓「抽卡紀錄」畫面看得到這一批。
     */
    public recordExternalPull(poolId: string, currencyKey: GachaCurrencyKey, cost: number, results: readonly LocalGachaResultEntry[]): boolean {
        return services().sync.pushAction(
            'LOCAL_GACHA_PULL',
            {
                poolId,
                drawCount: results.length,
                cost,
                currencyKey,
                localOnly: true,
                results: results.map((entry) => ({
                    id: entry.general.id,
                    name: entry.general.name,
                    rarityTier: entry.rarityTier,
                    displayText: entry.displayText,
                })),
            },
            SyncActionType.DEFERRABLE,
        );
    }

    private async _performGacha(request: PerformGachaRequest): Promise<LocalGachaResultEntry[]> {
        const drawCount = normalizeCount(request.drawCount);
        const cost = normalizeCost(request.cost);
        const candidates = this._filterCandidates(request.generals, request.options?.factionFilter);

        if (candidates.length === 0) {
            throw new Error('[LocalGachaService] 沒有可用的武將資料。');
        }

        this._assertSufficientCurrency(request.currencyKey, cost);
        if (request.secondary) this._assertSufficientCurrency(request.secondary.currencyKey, request.secondary.cost);

        const nowMs = request.options?.nowMs ?? Date.now();
        const windows = this._limitedWindows;
        const poolWindows = windows.filter((window) => window.poolId === request.poolId);
        if (poolWindows.length > 0) {
            this._assertLimitedPool(poolWindows, request.currencyKey, nowMs);
        }
        const featured = request.options?.upGeneralIds ?? featuredGeneralsOf(windows, request.poolId, nowMs);
        const pool = buildGachaPool(candidates, featured);
        const rng = request.options?.rng ?? this._defaultRng;
        let pity = normalizeGachaPity(this._pityBookOf()[request.poolId]);
        const rates = request.actionType === 'LOCAL_SUPPORT_SUMMON' ? GACHA_MENTOR_RARITY_RATES : this.ratesOf(request.poolId);

        const results: LocalGachaResultEntry[] = [];
        const pickedThisRun = new Set<GeneralConfig>();
        for (let index = 0; index < drawCount; index++) {
            const drawn = drawGeneralOnce(pool, pity, rng, rates, pickedThisRun, this._ssrHardAtOfPull(request.poolId, request.actionType));
            pity = drawn.nextPity;
            const picked = drawn.item;
            pickedThisRun.add(picked);
            const clonedGeneral = cloneGeneral(picked);
            const rarityTier = inferRarityTier(clonedGeneral);

            results.push({
                general: clonedGeneral,
                rarityTier,
                drawIndex: index + 1,
                displayText: formatDrawResultText(index, clonedGeneral, rarityTier),
                poolId: request.poolId,
                actionType: request.actionType,
                currencyKey: request.currencyKey,
            });
        }

        const logged = services().sync.pushAction(
            request.actionType,
            {
                poolId: request.poolId,
                drawCount,
                cost,
                currencyKey: request.currencyKey,
                localOnly: true,
                ...(request.secondary ? { secondaryCurrencyKey: request.secondary.currencyKey, secondaryCost: request.secondary.cost } : {}),
                gachaSync: buildGachaSyncRecord(pity, services().session.bondPoints),
                results: results.map((entry) => ({
                    id: entry.general.id,
                    name: entry.general.name,
                    rarityTier: entry.rarityTier,
                    displayText: entry.displayText,
                })),
            },
            SyncActionType.DEFERRABLE,
        );

        if (!logged) {
            throw new Error(`[LocalGachaService] ${request.currencyKey} 召喚紀錄寫入失敗。`);
        }

        // 紀錄寫入成功才算這批抽數：失敗時不扣款，保底計數也不能前進
        // 入冊、保底、扣款同一批寫入：若中途強關，存檔裡不會出現「已扣款未入冊」
        const commit = (): void => {
            this._saveStore?.enroll?.(results);
            this._pityBookCache = { ...this._pityBookOf(), [request.poolId]: pity };
            this._persistPityBook();
            this._spendCurrency(request.currencyKey, cost);
            if (request.secondary) this._spendCurrency(request.secondary.currencyKey, request.secondary.cost);
        };
        if (this._saveStore?.batch) {
            this._saveStore.batch(commit);
        } else {
            commit();
        }

        return results;
    }

    private _filterCandidates(generals: GeneralConfig[], factionFilter: 'all' | 'player' | 'enemy' = 'all'): GeneralConfig[] {
        const list = Array.isArray(generals) ? generals.filter((general): general is GeneralConfig => !!general) : [];

        switch (factionFilter) {
            case 'player':
                return list.filter((general) => general.faction === Faction.Player);
            case 'enemy':
                return list.filter((general) => general.faction === Faction.Enemy);
            case 'all':
            default:
                return list;
        }
    }

    private _loadSinglePlayerModeEnabled(): boolean {
        let stored: string | null = null;
        try { stored = sys.localStorage.getItem(SINGLE_PLAYER_MODE_KEY); } catch { /* 讀不到照預設 */ }
        if (stored === 'false') {
            return false;
        }
        if (stored === 'true') {
            return true;
        }
        return true;
    }

    private _persistSinglePlayerModeEnabled(): void {
        try { sys.localStorage.setItem(SINGLE_PLAYER_MODE_KEY, this._singlePlayerModeEnabled ? 'true' : 'false'); } catch { /* 本機偏好寫不進去不影響遊戲 */ }
    }

    /** 限定池：時間窗外不能抽；貨幣不被限定池接受（例如銅錢符）時也不能抽。 */
    private _assertLimitedPool(windows: readonly LimitedPoolWindow[], currencyKey: GachaCurrencyKey, nowMs: number): void {
        if (!windows.some((window) => isLimitedPoolOpen(window, nowMs))) {
            throw new Error('[LocalGachaService] 限定池目前未開放。');
        }
        const currency = SERVICE_CURRENCY_TYPE[currencyKey];
        if (currency !== undefined && !limitedPoolAcceptsCurrency(currency)) {
            throw new Error(`[LocalGachaService] 限定池不接受 ${currencyKey}。`);
        }
    }

    private _assertSufficientCurrency(currencyKey: GachaCurrencyKey, cost: number): void {
        if (cost <= 0) {
            return;
        }

        const check = checkWalletBalance(
            this._walletOf()[currencyKey],
            cost,
            this.isDevAutoTopUpEnabled(),
            defaultWallet()[currencyKey],
        );
        if (!check.ok) {
            throw new Error(formatInsufficientMessage(currencyKey, check.shortfall));
        }
        if (check.toppedUpBalance !== undefined) {
            this._walletOf()[currencyKey] = check.toppedUpBalance;
            this._persistWalletSnapshot();
        }
    }

    private _spendCurrency(currencyKey: GachaCurrencyKey, cost: number): void {
        if (cost <= 0) {
            return;
        }

        this._walletOf()[currencyKey] = Math.max(0, this._walletOf()[currencyKey] - cost);
        this._persistWalletSnapshot();
    }

    /** 存檔端版本變了（讀檔、新遊戲、世代成就入帳）就丟掉快取，下次用到時重讀 */
    private _dropStaleCaches(): void {
        const revision = this._saveStore?.revision?.();
        if (revision !== undefined && revision !== this._syncedRevision) {
            this._walletCache = null;
            this._pityBookCache = null;
            this._syncedRevision = revision;
        }
    }

    private _pityBookOf(): GachaPityBook {
        this._dropStaleCaches();
        if (this._pityBookCache === null) {
            this._pityBookCache = this._loadPityBook();
            // 讀取時的遷移寫入是自己寫的，不算外部改動
            this._syncedRevision = this._saveStore?.revision?.();
        }
        return this._pityBookCache;
    }

    /** 讀取保底表：存檔優先；存檔沒有、舊版本機資料有時一次性遷移進存檔（PROG-2-0337，PROG-2-11173 舊鍵集中到 GachaLegacyStorage） */
    private _loadPityBook(): GachaPityBook {
        if (!this._saveStore) return {};
        const saved = this._saveStore.readPity();
        const savedHasData = Object.keys(normalizeGachaPityBook(saved)).length > 0;
        const legacy = this._legacyPityPending && !savedHasData ? readLegacyGachaPity() : null;
        this._legacyPityPending = false;
        const { book, migrateLegacy } = resolveGachaPityBook(saved, legacy);
        if (migrateLegacy) {
            this._saveStore.writePity(book);
            clearLegacyGachaPity();
        }
        return book;
    }

    private _persistPityBook(): void {
        this._saveStore?.writePity(this._pityBookOf());
        this._syncedRevision = this._saveStore?.revision?.();
    }

    private _walletOf(): LocalGachaWalletSnapshot {
        this._dropStaleCaches();
        if (this._walletCache === null) {
            this._walletCache = this._loadWalletSnapshot();
            this._syncedRevision = this._saveStore?.revision?.();
        }
        return this._walletCache;
    }

    /** 讀取錢包：存檔優先；存檔沒有、舊版本機資料有時一次性遷移（PROG-2-0338，PROG-2-11173 舊鍵集中到 GachaLegacyStorage） */
    private _loadWalletSnapshot(): LocalGachaWalletSnapshot {
        if (!this._saveStore) return defaultWallet();
        const saved = this._saveStore.readWallet();
        if (saved) {
            this._legacyWalletPending = false;
            return normalizeWalletSnapshot(saved);
        }
        const legacy = this._legacyWalletPending ? readLegacyGachaWallet() as Partial<LocalGachaWalletSnapshot> | null : null;
        this._legacyWalletPending = false;
        if (legacy) {
            const migrated = normalizeWalletSnapshot(legacy);
            this._saveStore.writeWallet(migrated);
            clearLegacyGachaWallet();
            return migrated;
        }
        return defaultWallet();
    }

    private _persistWalletSnapshot(): void {
        this._saveStore?.writeWallet({ ...this._walletOf() });
        this._syncedRevision = this._saveStore?.revision?.();
    }
}