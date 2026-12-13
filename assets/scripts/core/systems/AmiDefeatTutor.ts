// @spec-source → 阿米敗戰小教學規格書 (doc_spec_1508)；PROG-2-10322
/**
 * AmiDefeatTutor — 戰敗結算的「阿米敗戰小教學」（純邏輯，不依賴 cc）
 *
 * 新手第一次戰敗時，由新手引導官「阿米」指出一個主要輸因（兵種相剋／等級差／五路布陣），
 * 講一句輕鬆吐槽，並附一次免費重打。只用戰報既有資料判定，不碰戰場核心規則。
 *
 * 判定優先序與門檻、台詞鍵名都在 data/ami-defeat-tutor.json（資料驅動）；
 * 台詞文字在 i18n，玩家文案不出現「AI」「系統」，一律稱「阿米」（ui.guide.name）。
 *
 * Unity 對照：戰後教學 Rule 表（ScriptableObject）＋一個純函式 Evaluate(stats)。
 */
import tutorJson from '../../../resources/data/ami-defeat-tutor.json';
import { TROOP_COUNTER_MAP } from '../config/Constants';

export type AmiCauseId = 'level' | 'counter' | 'formation' | 'steady';
export type AmiGender = 'male' | 'female' | 'any';

export interface AmiDeployRecord {
    /** 兵種（TroopType 字串值） */
    type: string;
    /** 路線 0 起算 */
    lane: number;
}

/** 判定輸入：全部來自戰報既有資料 */
export interface AmiDefeatInput {
    playerDeploys: readonly AmiDeployRecord[];
    enemyDeploys: readonly AmiDeployRecord[];
    /** 雙方主將三圍總和（武力＋智力＋統率） */
    playerGeneralStats: number;
    enemyGeneralStats: number;
    /** 雙方主將將階 */
    playerRank: number;
    enemyRank: number;
    enemyGeneralName: string;
}

export interface AmiCauseResult {
    cause: AmiCauseId;
    /** 台詞佔位符 {1}{2}{3} 用：level＝[敵將名]；counter＝[我方兵種, 敵方兵種, 剋敵方的兵種]（兵種為 TroopType 字串，由呼叫端翻成名稱）；formation＝[空路數] */
    params: string[];
}

export interface AmiLineVariant { key: string; gender: AmiGender }

interface AmiTutorConfig {
    firstDefeatOnly: boolean;
    freeRetry: { count: number; chargeStamina: boolean; chargeResources: boolean; keepSettlementRewards: boolean };
    laneCount: number;
    thresholds: {
        levelSevereStatRatio: number; levelSevereRankGap: number;
        levelMildStatRatio: number; levelMildRankGap: number;
        counterMinDeploys: number; counterNetShare: number;
        formationEmptyLanes: number;
    };
    priority: string[];
    fallbackCause: AmiCauseId;
    causes: Record<AmiCauseId, { tagKey: string; lines: AmiLineVariant[] }>;
}

export const AMI_TUTOR_CONFIG = tutorJson as unknown as AmiTutorConfig;

/** 單機存檔欄位（走 GameSession 存檔 API，不直接寫 localStorage） */
export interface AmiTutorSave {
    /** 已跳出過阿米敗戰小教學（之後永不再出） */
    shown: boolean;
    /** 已送出免費重打券 */
    retryGranted: boolean;
    /** 免費重打券已用掉 */
    retryUsed: boolean;
}

export const EMPTY_AMI_TUTOR_SAVE: Readonly<AmiTutorSave> = { shown: false, retryGranted: false, retryUsed: false };

/** 讀檔正規化：缺欄位或型別不對一律當沒出過 */
export function normalizeAmiTutorSave(raw: unknown): AmiTutorSave {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<AmiTutorSave>;
    return { shown: r.shown === true, retryGranted: r.retryGranted === true, retryUsed: r.retryUsed === true };
}

/** 存檔只在「出過」時才寫欄位，舊檔不受影響 */
export function isAmiTutorSaveEmpty(save: AmiTutorSave): boolean {
    return !save.shown && !save.retryGranted && !save.retryUsed;
}

export interface AmiTriggerContext {
    result: string;
    cause?: string;
    retreated?: boolean;
    /** 守城戰守方是玩家（不可重打） */
    isDefenseBattle: boolean;
    /** QA 預覽的模擬戰 */
    isPreview?: boolean;
}

/**
 * 是否跳阿米敗戰小教學：只限我方首敗。
 * 玩家主動撤退、極速決戰、守城戰、預覽模擬都不算；回合用盡（time-up）照算。
 */
export function shouldShowAmiTutor(ctx: AmiTriggerContext, save: AmiTutorSave): boolean {
    if (AMI_TUTOR_CONFIG.firstDefeatOnly && save.shown) return false;
    if (ctx.result !== 'enemy-win') return false;
    if (ctx.cause === 'auto') return false;
    if (ctx.retreated === true && ctx.cause !== 'time-up') return false;
    if (ctx.isDefenseBattle || ctx.isPreview === true) return false;
    return true;
}

/** 跳出教學的同時送一張免費重打券（只送一次） */
export function grantAmiTutor(save: AmiTutorSave): AmiTutorSave {
    return { shown: true, retryGranted: true, retryUsed: save.retryUsed };
}

/** 免費重打券還在不在 */
export function hasFreeRetry(save: AmiTutorSave): boolean {
    return save.retryGranted && !save.retryUsed;
}

/** 使用免費重打券：沒有券就回 granted=false 且存檔不變 */
export function consumeFreeRetry(save: AmiTutorSave): { save: AmiTutorSave; granted: boolean } {
    if (!hasFreeRetry(save)) return { save, granted: false };
    return { save: { ...save, retryUsed: true }, granted: true };
}

/** 找出剋制 type 的兵種（五角剋制表反查）；沒有就 null */
export function counterOfTroop(type: string): string | null {
    for (const [attacker, victim] of Object.entries(TROOP_COUNTER_MAP)) {
        if (victim === type) return attacker;
    }
    return null;
}

function countByType(records: readonly AmiDeployRecord[]): Map<string, number> {
    const map = new Map<string, number>();
    for (const r of records) map.set(r.type, (map.get(r.type) ?? 0) + 1);
    return map;
}

/** 兵種相剋：回傳淨吃虧占比與最嚴重的一組（我方被剋兵種, 剋它的敵方兵種） */
export function counterPressure(input: AmiDefeatInput): { share: number; ours: string; theirs: string } | null {
    const mine = countByType(input.playerDeploys);
    const theirs = countByType(input.enemyDeploys);
    const total = input.playerDeploys.length * input.enemyDeploys.length;
    if (total <= 0) return null;
    let disadvantaged = 0;
    let advantaged = 0;
    let worst: { ours: string; theirs: string; pairs: number } | null = null;
    for (const [ours, n] of mine) {
        for (const [enemy, m] of theirs) {
            const pairs = n * m;
            if (TROOP_COUNTER_MAP[enemy as keyof typeof TROOP_COUNTER_MAP] === ours) {
                disadvantaged += pairs;
                if (!worst || pairs > worst.pairs) worst = { ours, theirs: enemy, pairs };
            } else if (TROOP_COUNTER_MAP[ours as keyof typeof TROOP_COUNTER_MAP] === enemy) {
                advantaged += pairs;
            }
        }
    }
    if (!worst) return null;
    return { share: (disadvantaged - advantaged) / total, ours: worst.ours, theirs: worst.theirs };
}

/** 空路：敵軍有部署、我方一隊都沒派的路線數 */
export function emptyLaneCount(input: AmiDefeatInput): number {
    const mine = new Set(input.playerDeploys.map((r) => r.lane));
    const enemy = new Set(input.enemyDeploys.map((r) => r.lane));
    let empty = 0;
    for (const lane of enemy) if (!mine.has(lane)) empty += 1;
    return empty;
}

/**
 * 判定最主要輸因（只選一個）。優先序：
 *   levelSevere（嚴重等級差）> counter（兵種相剋）> formation（空路）> levelMild（輕度等級差）> steady（沒明顯主因）
 */
export function judgeAmiCause(input: AmiDefeatInput): AmiCauseResult {
    const t = AMI_TUTOR_CONFIG.thresholds;
    const statRatio = input.enemyGeneralStats / Math.max(1, input.playerGeneralStats);
    const rankGap = input.enemyRank - input.playerRank;
    const level = (): AmiCauseResult => ({ cause: 'level', params: [input.enemyGeneralName] });
    for (const step of AMI_TUTOR_CONFIG.priority) {
        if (step === 'levelSevere' && (statRatio >= t.levelSevereStatRatio || rankGap >= t.levelSevereRankGap)) return level();
        if (step === 'counter') {
            const pressure = input.playerDeploys.length >= t.counterMinDeploys ? counterPressure(input) : null;
            if (pressure && pressure.share >= t.counterNetShare) {
                const answer = counterOfTroop(pressure.theirs) ?? pressure.ours;
                return { cause: 'counter', params: [pressure.ours, pressure.theirs, answer] };
            }
        }
        if (step === 'formation') {
            const empty = emptyLaneCount(input);
            if (empty >= t.formationEmptyLanes) return { cause: 'formation', params: [String(empty)] };
        }
        if (step === 'levelMild' && (statRatio >= t.levelMildStatRatio || rankGap >= t.levelMildRankGap)) return level();
    }
    return { cause: AMI_TUTOR_CONFIG.fallbackCause, params: [] };
}

/**
 * 挑台詞：先過濾性別（符合玩家性別或 any），沒有符合的就退回全部；
 * seed 決定用哪一句（呼叫端用當下年季或場次，同一場結果固定）。
 */
export function pickAmiLine(cause: AmiCauseId, gender: AmiGender, seed: number): AmiLineVariant {
    const lines = AMI_TUTOR_CONFIG.causes[cause].lines;
    const matched = lines.filter((l) => l.gender === gender || l.gender === 'any');
    const pool = matched.length > 0 ? matched : lines;
    const index = ((Math.floor(seed) % pool.length) + pool.length) % pool.length;
    return pool[index];
}

export function amiTagKey(cause: AmiCauseId): string {
    return AMI_TUTOR_CONFIG.causes[cause].tagKey;
}

/** 一張阿米卡片要顯示的內容（鍵名＋參數，翻譯在 UI 端做） */
export interface AmiCardContent {
    cause: AmiCauseId;
    tagKey: string;
    lineKey: string;
    /** 翻譯參數：不含 {0}（阿米），由 UI 端先放；其餘依 AmiCauseResult.params */
    params: string[];
}

export function buildAmiCard(input: AmiDefeatInput, gender: AmiGender, seed: number): AmiCardContent {
    const judged = judgeAmiCause(input);
    return {
        cause: judged.cause,
        tagKey: amiTagKey(judged.cause),
        lineKey: pickAmiLine(judged.cause, gender, seed).key,
        params: judged.params,
    };
}

/** 免費重打的戰敗結算是否整筆略過（不扣體力與資源、不記統計）；勝利照常結算獎勵 */
export function skipSettlementForFreeRetry(freeRetryActive: boolean, result: string): boolean {
    return freeRetryActive && result === 'enemy-win';
}

// ─── 免費重打流程（先確認券可用 → 載入戰場成功 → 才正式用券） ─────────────────────

export type AmiRetryOutcome =
    | 'started'      // 載入成功、券已消耗並存檔
    | 'rejected'     // 沒有可用的券：不得走成一般重打
    | 'busy'         // 已有一次重打在進行（快速連點）
    | 'load-failed' // 載入失敗：券沒動，玩家可再按
    | 'not-started'; // 載入函式返回但沒有真的開戰（沒有場景流程／戰場控制器）：券沒動，窗不關，可再按

export interface AmiRetryDeps {
    /** 目前存檔的阿米教學資料（每次都重讀，重讀存檔後不會重複扣券） */
    getSave(): AmiTutorSave;
    /** 載入並開始下一場；失敗請丟錯（或 reject） */
    load(): Promise<boolean>;
    /** 寫回用券後的存檔（含持久化）；失敗不影響已開始的戰鬥 */
    commit(save: AmiTutorSave): void | Promise<void>;
    /** 開始免費重打：之後這場戰敗不結算 */
    onStarted(): void;
}

/**
 * 免費重打執行器：順序固定為「確認券 → 載入 → 消耗券並存檔 → 標記免費重打」。
 * 載入成功前券不動，所以載入失敗可以再試；進行中重複點擊直接回 busy，只會載入一次。
 */
export class AmiFreeRetryRunner {
    private _busy = false;

    constructor(private readonly deps: AmiRetryDeps) {}

    public get busy(): boolean { return this._busy; }

    public async run(): Promise<AmiRetryOutcome> {
        if (this._busy) return 'busy';
        if (!hasFreeRetry(this.deps.getSave())) return 'rejected';
        this._busy = true;
        try {
            try {
                if (!(await this.deps.load())) return 'not-started';
            } catch {
                return 'load-failed';
            }
            // 載入期間存檔可能被改過：用券前再確認一次，避免重複扣券
            const used = consumeFreeRetry(this.deps.getSave());
            if (!used.granted) return 'rejected';
            this.deps.onStarted();
            try { await this.deps.commit(used.save); } catch { /* 存檔失敗不影響已開始的戰鬥；下次存檔會補寫 */ }
            return 'started';
        } finally {
            this._busy = false;
        }
    }
}

/** 場景流程可能不存在：不存在或沒真的開戰都回 false（BattleScene 與測試共用，避免「返回」被當成「開戰成功」） */
export async function restartBattleStarted(flow: { restartBattle(): Promise<boolean> } | null | undefined): Promise<boolean> {
    if (!flow) return false;
    return (await flow.restartBattle()) === true;
}
