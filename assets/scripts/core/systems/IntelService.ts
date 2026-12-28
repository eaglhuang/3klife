/**
 * IntelService — 情報購買（PROG-2-11359）。純邏輯，不依賴 cc，只讀天下大勢引擎。
 *
 * 玩家花銀兩買情報，可看到「下一季」某一國的動向。做法：用天下大勢引擎的 directWorldStage 預演下一季
 * （同一套亂數種子、同一份存檔冷卻），只讀不寫，不影響實際結算。
 * 準確度依檔位：便宜的只說大概方向，貴的說行動種類與對象。預演以當下狀態為準，季結算前諸侯兵力或邦交
 * 若有變動，實際結果可能不同，所以低檔位會有「說不準」。
 */
import type { NationState } from './RivalNations';
import type { WorldEventInput } from './RivalWorldEvents';
import { directWorldStage, type WorldStageData } from './WorldStageDirector';
import type { WorldActionKind, WorldStageSave } from './WorldStageTypes';
import type { WalletAuthority } from '../api/localserver/WalletCommands';
import { intelOn } from '../world/CityStartOwners';
import intelJson from '../../../resources/data/world-stage/intel-purchase.json';
import zhTW from '../../../resources/i18n/parts/INTEL.zh-TW.json';
import zhCN from '../../../resources/i18n/parts/INTEL.zh-CN.json';
import en from '../../../resources/i18n/parts/INTEL.en.json';
import ja from '../../../resources/i18n/parts/INTEL.ja.json';

/** presence＝只回答下一季有沒有動靜 */
export type IntelDetail = 'presence' | 'direction' | 'kinds' | 'targets';
export type IntelDirection = 'hostile' | 'friendly' | 'neutral' | 'quiet' | 'moving' | 'unknown';

export interface IntelTier {
    readonly id: string;
    readonly cost: number;
    /** 0～1：方向說得準的比例 */
    readonly accuracy: number;
    /** 0～1：「有沒有動靜」說得準的比例；低於 1 會有固定的「說不準」結果 */
    readonly presenceAccuracy?: number;
    readonly detail: IntelDetail;
    readonly nameKey: string;
}

export interface IntelPurchaseData {
    readonly currency: string;
    readonly tiers: readonly IntelTier[];
}

/** 本季已打聽的內容：own＝這一檔自己的句子，lines＝畫面全文（含先前聽到的） */
export interface IntelMemo {
    readonly tierId: string;
    readonly own: readonly string[];
    readonly lines: readonly string[];
    readonly report: IntelReport;
}

/** 新結果有沒有比已知多：只看內容，同一句話或同樣「沒動靜」不算 */
export function addsIntel(known: IntelReport, next: IntelReport): boolean {
    if (!next.reliable) return false;
    if (!known.reliable) return true;
    const sig = (list?: readonly string[]): string => (list ?? []).slice().sort().join();
    const acts = (r: IntelReport): string => sig(r.actions?.map((a) => `${a.kind}>${a.targetNationId ?? ''}`));
    if (next.actions?.length && acts(next) !== acts(known)) return true;
    if (next.kinds?.length && sig(next.kinds) !== sig(known.kinds)) return true;
    if (next.direction === known.direction) return false;
    return next.direction !== 'moving' || known.direction === 'quiet';
}

export interface IntelAction {
    readonly kind: WorldActionKind;
    readonly targetNationId?: string;
}

export interface IntelReport {
    readonly nationId: string;
    readonly season: number;
    readonly tierId: string;
    /** false＝這次探子說不準，細節全部不給 */
    readonly reliable: boolean;
    readonly direction: IntelDirection;
    /** detail 為 targets 才有：對玩家的行動種類 */
    readonly kinds?: readonly WorldActionKind[];
    /** detail 為 targets 才有：該國下一季全部對外行動（含對象） */
    readonly actions?: readonly IntelAction[];
}

export type IntelBuyResult =
    | { readonly ok: true; readonly cost: number; readonly report: IntelReport }
    | { readonly ok: false; readonly reason: 'UNKNOWN_TIER' | 'UNKNOWN_NATION' | 'INSUFFICIENT_FUNDS' };

/** 錢包扣款 port：與 WalletAuthority.spend 同形，呼叫端可傳入權威錢包（或 wallet.spend 命令包裝） */
export type IntelWalletPort = Pick<WalletAuthority, 'spend'>;

export interface IntelPreviewInput {
    /** 即將執行的那一季序號（GameSession 的 totalSeasonsElapsed） */
    readonly nextSeason: number;
    readonly nations: readonly NationState[];
    readonly nationNames?: Readonly<Record<string, string>>;
    readonly save: WorldStageSave;
    readonly data?: WorldStageData;
    /** 下一季會向玩家宣戰的諸侯（GameSession.previewLordRaiders） */
    readonly raiders?: ReadonlySet<string>;
}

export const INTEL_PLAYER_ID = 'player';

/** 對玩家的行動（kind 集合）：敵意、友好；其餘為中立 */
const HOSTILE_KINDS: ReadonlySet<WorldActionKind> = new Set<WorldActionKind>(['war', 'scheme', 'assassination']);
const FRIENDLY_KINDS: ReadonlySet<WorldActionKind> = new Set<WorldActionKind>(['trade', 'gift', 'diplomacy', 'summit', 'marriage', 'beauty_show']);

const LOCALES: Readonly<Record<string, Readonly<Record<string, string>>>> = { 'zh-TW': zhTW, 'zh-CN': zhCN, en, ja };

/** 情報文字（四語系）；查不到回 key 本身 */
export function intelText(key: string, locale: string = 'zh-TW'): string {
    return LOCALES[locale]?.[key] ?? LOCALES['zh-TW'][key] ?? key;
}

/** 檔位設定：依 cost 由低到高排序，準確度必須不遞減，否則丟錯 */
export function normalizeIntelPurchase(raw: unknown): IntelPurchaseData {
    const obj = raw as { currency?: unknown; tiers?: unknown };
    if (typeof obj?.currency !== 'string' || !Array.isArray(obj.tiers) || obj.tiers.length === 0) {
        throw new Error('intel-purchase: 缺 currency 或 tiers');
    }
    const details: readonly string[] = ['presence', 'direction', 'kinds', 'targets'];
    const tiers: IntelTier[] = obj.tiers.map((t: Record<string, unknown>) => {
        const tier: IntelTier = {
            id: String(t.id ?? ''),
            cost: Number(t.cost),
            accuracy: Number(t.accuracy),
            detail: t.detail as IntelDetail,
            nameKey: String(t.nameKey ?? ''),
            ...(t.presenceAccuracy !== undefined ? { presenceAccuracy: Number(t.presenceAccuracy) } : {}),
        };
        if (!tier.id || !Number.isInteger(tier.cost) || tier.cost <= 0) throw new Error(`intel-purchase: 檔位 ${tier.id} 價格不合法`);
        if (!(tier.accuracy >= 0 && tier.accuracy <= 1)) throw new Error(`intel-purchase: 檔位 ${tier.id} 準確度不合法`);
        if (tier.presenceAccuracy !== undefined && !(tier.presenceAccuracy >= 0 && tier.presenceAccuracy <= 1)) throw new Error(`intel-purchase: 檔位 ${tier.id} 有無動靜可信度不合法`);
        if (!details.includes(tier.detail)) throw new Error(`intel-purchase: 檔位 ${tier.id} detail 不合法`);
        return tier;
    });
    for (let i = 1; i < tiers.length; i++) {
        if (tiers[i].cost < tiers[i - 1].cost || tiers[i].accuracy < tiers[i - 1].accuracy
            || (tiers[i].presenceAccuracy ?? 1) < (tiers[i - 1].presenceAccuracy ?? 0)) {
            throw new Error('intel-purchase: 檔位需依價格與準確度遞增');
        }
    }
    return { currency: obj.currency, tiers };
}

let cachedPurchase: { readonly on: boolean; readonly data: IntelPurchaseData } | null = null;

/** 讀 intel-purchase.json（快取，依 intelOn 分開快取）：intelOn 開著用 v66 新價，關著用 pkg/1230-a 基準價 */
export function loadIntelPurchase(): IntelPurchaseData {
    const on = intelOn();
    if (!cachedPurchase || cachedPurchase.on !== on) {
        const data = on
            ? normalizeIntelPurchase(intelJson)
            : normalizeIntelPurchase({ currency: intelJson.currency, tiers: intelJson.baselineTiers });
        cachedPurchase = { on, data };
    }
    return cachedPurchase.data;
}

/** 下一季的預演事件（只讀：不改輸入、不套效果、不動 RNG 流以外的狀態）；種子與 GameSession 的季結算一致（未傳種子 = 0） */
export function previewNextSeason(input: IntelPreviewInput): readonly WorldEventInput[] {
    const events: readonly WorldEventInput[] = directWorldStage({
        season: input.nextSeason,
        nations: input.nations,
        ...(input.nationNames ? { nationNames: input.nationNames } : {}),
        save: input.save,
        ...(input.data ? { data: input.data } : {}),
    }).events;
    // 諸侯 AI 要宣戰的也算「下一季的動作」；天下大勢已經有同一件就不重複
    const declaring = Array.from(input.raiders ?? []).filter((id) => !events.some((e) => e.nationId === id && e.kind === 'war' && e.targetNationId === INTEL_PLAYER_ID));
    return declaring.length === 0 ? events : events.concat(declaring.map((nationId): WorldEventInput => (
        { season: input.nextSeason, kind: 'war', source: 'ai', nationId, targetNationId: INTEL_PLAYER_ID, message: '' })));
}

/** 固定的「說不準」判定：同季同國同檔每次結果相同，重買不會洗出新結果 */
function fnv1a(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}

/** 固定的「說不準」判定（舊檔位，沒有 presenceAccuracy 時用）：同季同國同檔每次相同 */
export function isIntelMisread(season: number, nationId: string, tier: IntelTier): boolean {
    if (tier.accuracy >= 1) return false;
    const bucket = fnv1a(`${season}|${nationId}|${tier.id}`) % 10000;
    return bucket >= Math.round(tier.accuracy * 10000);
}

/** 各檔位共用同一顆骰（不含檔位）：可信度高的一定涵蓋低的，高級不會輸低級 */
function sharedRoll(season: number, nationId: string, field: 'presence' | 'direction', accuracy: number): boolean {
    return fnv1a(`${season}|${nationId}|${field}`) % 10000 < Math.round(accuracy * 10000);
}

function buildSplitReport(actions: readonly IntelAction[], nationId: string, season: number, tier: IntelTier): IntelReport {
    const base = { nationId, season, tierId: tier.id };
    if (!sharedRoll(season, nationId, 'presence', tier.presenceAccuracy ?? 1)) return { ...base, reliable: false, direction: 'unknown' };
    if (actions.length === 0) return { ...base, reliable: true, direction: 'quiet', ...(tier.detail === 'targets' ? { kinds: [], actions: [] } : {}) };
    if (tier.detail === 'presence' || !sharedRoll(season, nationId, 'direction', tier.accuracy)) return { ...base, reliable: true, direction: 'moving' };
    const direction = directionOf(actions);
    if (tier.detail !== 'targets') return { ...base, reliable: true, direction };
    const kinds = Array.from(new Set(actions.filter((a) => a.targetNationId === INTEL_PLAYER_ID).map((a) => a.kind)));
    return { ...base, reliable: true, direction, kinds, actions };
}

function directionOf(actions: readonly IntelAction[]): IntelDirection {
    if (actions.length === 0) return 'quiet';
    const toPlayer = actions.filter((a) => a.targetNationId === INTEL_PLAYER_ID);
    if (toPlayer.some((a) => HOSTILE_KINDS.has(a.kind))) return 'hostile';
    if (toPlayer.some((a) => FRIENDLY_KINDS.has(a.kind))) return 'friendly';
    return 'neutral';
}

/** 依檔位組出情報報告；只讀預演事件，不改任何狀態 */
export function buildIntelReport(events: readonly WorldEventInput[], nationId: string, season: number, tier: IntelTier): IntelReport {
    const own = events.filter((e) => e.nationId === nationId);
    const actions: IntelAction[] = own.map((e) => ({ kind: e.kind as WorldActionKind, ...(e.targetNationId ? { targetNationId: e.targetNationId } : {}) }));
    if (tier.presenceAccuracy !== undefined) return buildSplitReport(actions, nationId, season, tier);
    if (isIntelMisread(season, nationId, tier)) {
        return { nationId, season, tierId: tier.id, reliable: false, direction: 'unknown' };
    }
    const direction = directionOf(actions);
    if (tier.detail === 'direction') return { nationId, season, tierId: tier.id, reliable: true, direction };
    const kinds = Array.from(new Set(actions.filter((a) => a.targetNationId === INTEL_PLAYER_ID).map((a) => a.kind)));
    if (tier.detail === 'kinds') return { nationId, season, tierId: tier.id, reliable: true, direction, kinds };
    return { nationId, season, tierId: tier.id, reliable: true, direction, kinds, actions };
}

/** 購買情報：先扣款（失敗不給情報），再預演下一季並組報告。純函式，除扣款外無副作用 */
export function buyIntel(input: IntelPreviewInput & { readonly nationId: string; readonly tierId: string; readonly wallet: IntelWalletPort; readonly purchase?: IntelPurchaseData }): IntelBuyResult {
    const purchase = input.purchase ?? loadIntelPurchase();
    const tier = purchase.tiers.find((t) => t.id === input.tierId);
    if (!tier) return { ok: false, reason: 'UNKNOWN_TIER' };
    const nation = input.nations.find((n) => n.id === input.nationId);
    if (!nation || nation.fallen || input.nationId === INTEL_PLAYER_ID) return { ok: false, reason: 'UNKNOWN_NATION' };
    if (!input.wallet.spend(purchase.currency, tier.cost)) return { ok: false, reason: 'INSUFFICIENT_FUNDS' };
    const events = previewNextSeason(input);
    return { ok: true, cost: tier.cost, report: buildIntelReport(events, input.nationId, input.nextSeason, tier) };
}

/** 候選檔位（暫定、待裁，預設不用）：便宜只答有無動靜、中級給方向、高級給對象與件數 */
export const INTEL_PURCHASE_CANDIDATE: IntelPurchaseData = {
    currency: 'silver',
    tiers: [
        { id: 'rumor', cost: 25, accuracy: 0, presenceAccuracy: 0.95, detail: 'presence', nameKey: 'intel.tier.rumor' },
        { id: 'scout', cost: 60, accuracy: 0.9, presenceAccuracy: 0.95, detail: 'direction', nameKey: 'intel.tier.scout' },
        { id: 'spy', cost: 120, accuracy: 1, presenceAccuracy: 1, detail: 'targets', nameKey: 'intel.tier.spy' },
    ],
};

/** 假消息的可調數值（intel-purchase.json 的 rumor；暫定） */
export const RUMOR_TUNING: Readonly<{ cost: number; believeChance: number; believedEnemyFactor: number; exposedEnemyFactor: number }> = intelJson.rumor;

/** 假消息下場換成出征時的敵方戰力倍率；沒放過（undefined）＝1。出征前估算、按鈕說明、實際結算都讀這一個 */
export function rumorEnemyFactorOf(believed: boolean | undefined): number {
    return believed === undefined ? 1 : believed ? RUMOR_TUNING.believedEnemyFactor : RUMOR_TUNING.exposedEnemyFactor;
}

/** 給 UI 用的檔位清單（已依價格排序） */
export function listIntelTiers(purchase: IntelPurchaseData = loadIntelPurchase()): readonly IntelTier[] {
    return purchase.tiers;
}
