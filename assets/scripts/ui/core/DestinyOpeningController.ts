// @spec-source → 使用者裁定 2026-11-12（doc_spec_0471 文首：十連全收、單鍵確定、無選擇框）；轉蛋系統.md §L；PROG-2-2243
/**
 * DestinyOpeningController — 新手開場「宿命池」的流程（純邏輯，不依賴 cc）。
 *
 * 宿命池是轉蛋系統的一池：畫面用轉蛋十連結果畫面，只有「重轉」與「確定」。
 *   - roll／reroll：免費無限重轉，每輪恰一位六大宿命名將＋一般武將（規則在 gacha-config.json 的 destiny-pool）
 *   - confirm：十位全收，本輪的宿命名將當核心主將，開新局後交給呼叫端存檔
 *
 * Unity 對照：Presenter。結果畫面的按鈕只呼叫這裡的方法，畫面層拿 view 重畫。
 */
import { firstYearFlowConfig, isFirstYearReworkOn } from '../../core/systems/FirstYearFlow';
import type { GachaConfig } from '../../core/models/GachaConfig';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import {
    createDestinyGachaState, resetDestinyGacha, rollDestinyGacha, selectDestinyGacha,
    type DestinyGachaResult, type DestinyGachaState,
} from '../../core/systems/DestinyGacha';
import {
    destinyCoreOf, destinyOptionsFromConfig, isDestinyStar, rollDestinyPool, startNewGameFromDestiny,
    type DestinyNewGameTarget,
} from '../../core/systems/DestinyPool';
import type { StarterGeneralId } from '../../core/services/StarterRosterService';
import { getStarterYouthConfig, type YouthCareer } from '../../core/services/StarterYouthService';

/** 開場按鈕等存檔／API 的上限與背景重試間隔（1227-c）：本機儲存卡住時按了要能往下走 */
export const SAVE_TIMING = { waitMs: 1500, rollWaitMs: 3000, retryMs: [3000, 10000, 30000] };

/** 最多等 waitMs：期限內照原樣（失敗會丟出）；逾時回 fallback 往下走，之後才失敗交給 onLate */
export function within<T>(task: Promise<T>, waitMs: number, fallback: T, onLate: (error: unknown) => void): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        let late = false;
        const timer = setTimeout(() => { late = true; resolve(fallback); }, waitMs);
        task.then(
            value => { clearTimeout(timer); resolve(value); },
            error => { clearTimeout(timer); if (late) onLate(error); else reject(error); },
        );
    });
}

/**
 * 存檔但不讓按鈕死住：最多等 waitMs。期限內成功就回來；期限內失敗照舊丟給呼叫端（retryFailure 時改走背景重試）。
 * 逾時就回來，背景按 retryMs 重試；每次重新呼叫 save()（取當下進度），寫入端依序寫，舊快照蓋不掉新的。
 * 任一次成功就停；次數用完呼叫 giveUp。
 */
export function saveOrMoveOn(save: () => Promise<unknown>, giveUp: (error: unknown) => void, retryFailure = false): Promise<void> {
    return new Promise<void>((resolve, reject) => {
        let saved = false;
        let moved = false;
        let tries = 0;
        const moveOn = (): void => { if (!moved) { moved = true; resolve(); } };
        const attempt = (): void => {
            const delay = SAVE_TIMING.retryMs[tries++];
            let handled = false;
            const retry = (error: unknown): void => {
                if (handled || saved) return;
                handled = true;
                if (delay === undefined) giveUp(error);
                else setTimeout(() => { if (!saved) attempt(); }, delay);
            };
            const timer = setTimeout(() => { moveOn(); retry(new Error('存檔逾時')); }, SAVE_TIMING.waitMs);
            new Promise<unknown>(done => done(save())).then(
                () => { saved = true; clearTimeout(timer); moveOn(); },
                error => {
                    clearTimeout(timer);
                    if (!moved && !retryFailure) { moved = true; reject(error); return; }
                    moveOn();
                    retry(error);
                },
            );
        };
        attempt();
    });
}

/** 少年名將三選一的一個選項（PROG-2-9194） */
export interface StarterYouthOption {
    id: string;
    name: string;
    title: string;
    career: YouthCareer;
}

/** 六位初始名將的稱號與登場台詞（新手開場規格書 §6 建議稱號、§5.2 登場台詞） */
export const DESTINY_INTRO: Readonly<Record<StarterGeneralId, { title: string; quote: string }>> = {
    'zhang-fei': { title: '萬人敵', quote: '主公！俺老張等這封信等得嗓子都乾了！' },
    'wei-yan': { title: '漢中鎮守', quote: '他們都說我有反骨，只有你願意給我這封信。' },
    'xiahou-dun': { title: '魏武元勳', quote: '雙眼尚在，戰魂未冷。' },
    'zhang-he': { title: '巧變之將', quote: '在這渾沌的亂世中，唯有主公的選擇，才配得上我這華麗的謝幕。' },
    'sun-ce': { title: '江東小霸王', quote: '江東的風吹到了現代，還是這麼燙人。' },
    'gan-ning': { title: '錦帆賊', quote: '這長江水，往後就歸主公管，我負責開路！' },
};

/** 結果畫面要的資料 */
export interface DestinyPoolView {
    rolledIds: readonly string[];
    /** 本輪核心（宿命名將） */
    coreId: string | null;
    /** 本輪核心的登場台詞 */
    quote: string;
    resets: number;
    message: string;
    busy: boolean;
}

export interface DestinyOpeningDeps {
    /** 宿命池設定（gacha-config.json 的 destiny-pool）。 */
    config: () => Readonly<GachaConfig>;
    /** 武將資料（generals.json），開新局與顯示名字用。 */
    generals: () => readonly GeneralConfig[];
    /** 開新局的目標（GameSession）。 */
    session: DestinyNewGameTarget;
    /** 抽卡亂數（services().session.randomSource，Q25）。 */
    random: () => number;
    /** 新局種子。 */
    seed: () => number;
    /** 開局紅顏（紅顏池抽 1 位的武將 id）；沒有時回 null。 */
    beauty?: () => string | null;
    /** 開局前挑一位 14 歲少年名將（三選一）；沒提供時用設定的預設人選。回傳選中的成年版武將 id */
    pickYouth?: (options: readonly StarterYouthOption[]) => Promise<string>;
    /**
     * 走共通 API 抽一輪（reward.roll 的宿命池，draw.slots：1 位宿命名將＋9 位一般武將，不重複）：回傳這一輪的武將 id；
     * 取不到（獎池沒載入、API 失敗）回 null，改用本機抽法。提供時 rollAsync／rerollAsync 優先走它。
     */
    rollRound?: () => Promise<readonly string[] | null>;
    /**
     * 新局剛開好（startNewGame 清空一切之後）、存檔之前呼叫，每次真正開新局只一次；存檔失敗重試不會再呼叫。
     * 開局出身禮物要放這裡：放在選出身那一步會被 startNewGame 洗掉。失敗只通知畫面，不影響開局。
     */
    onNewGame?: (coreId: StarterGeneralId) => Promise<void> | void;
    /** onNewGame 超過等待上限才結束（成功或失敗）時呼叫：開局存檔可能拍在入帳前，要再存一次（1227-c） */
    onGiftLate?: () => void;
    /**
     * rollRound 超過 rollWaitMs 時顯示重試提示，玩家按下才 resolve；之後續等同一筆，不另抽。
     * 不可改本機抽：排隊中的 reward.roll 之後照樣執行（1227-c）。
     * retried＝已按過重試仍逾時：畫面要多給「重新整理」（佇列可能永遠不動，整頁重載才丟得掉）。
     */
    askRollRetry?: (retried: boolean) => Promise<void>;
    /** 鎖定並開局後呼叫，通常是存檔。 */
    onStarted: (coreId: StarterGeneralId) => Promise<void> | void;
    /** 開局或存檔失敗時通知畫面（顯示給玩家），訊息已含原因；沒提供時只寫進 message。 */
    onError?: (message: string) => void;
}

export class DestinyOpeningController {
    private _state: DestinyGachaState = createDestinyGachaState();
    private _lastMessage = '';
    private _busy = false;
    private _startedId: StarterGeneralId | null = null;
    private _beautyId: string | null = null;
    /** 本輪已選好的少年名將；開局失敗重按確定時沿用，不再重問（少年投靠循環修正） */
    private _youthId: string | null = null;
    /** 新局已開但存檔失敗：不退回宿命池，重按確定只重試存檔 */
    private _saveFailed = false;
    /** 進行中的 API 抽取：同時多次呼叫共用，不重送命令 */
    private _round: Promise<readonly string[] | null> | null = null;
    /** 第一年新流程：沒抽十連就開好局了 */
    private _skipped = false;

    constructor(private readonly _deps: DestinyOpeningDeps) {}

    public get state(): Readonly<DestinyGachaState> { return this._state; }
    /** API 抽取還沒回來：畫面上的重轉／確定要回應「載入中」 */
    public get waitingRoll(): boolean { return this._round !== null; }
    /** 已鎖定並開完新局。 */
    public get started(): boolean { return this._skipped || this._state.phase === 'locked' && !this._busy && this._startedId !== null && !this._saveFailed; }
    /** 開局抽到的紅顏武將 id（未開局或沒有時為 null）。 */
    public get beautyId(): string | null { return this._beautyId; }

    private _rules() {
        return { ...destinyOptionsFromConfig(this._deps.config()), confirmRequired: false };
    }

    private _apply(result: DestinyGachaResult): boolean {
        this._lastMessage = result.ok ? '' : `無法操作（${result.reason}）`;
        if (result.ok) this._state = result.state;
        return result.ok;
    }

    private _nameOf(id: string): string {
        return this._deps.generals().find(general => general.id === id)?.name ?? id;
    }

    /** 轉蛋：抽出本輪十位。 */
    public roll(): boolean {
        if (this._busy) return false;
        return this._apply(rollDestinyPool(this._state, this._rules(), this._deps.generals(), this._deps.random));
    }

    /** 重轉：免費、不限次數，直接抽新的一輪。 */
    public reroll(): boolean {
        if (this._busy || this._state.phase !== 'rolled') return false;
        if (!this._apply(resetDestinyGacha(this._state, this._rules()))) return false;
        return this.roll();
    }

    /**
     * 轉蛋（非同步版）：有 rollRound 就走共通 API 抽；結果不是「十位不重複且恰好一位宿命名將」或取不到時退回本機抽法，
     * 狀態一律經宿命轉蛋狀態機（rollDestinyGacha），規則與同步版相同。
     */
    public async rollAsync(): Promise<boolean> {
        if (this._busy) return false;
        const rules = this._rules();
        const ids = this._deps.rollRound ? await this._fetchRound() : null;
        if (ids && ids.length === rules.pickCount && new Set(ids).size === ids.length
            && ids.filter(isDestinyStar).length === Math.min(rules.guaranteedCount, rules.guaranteedIds.length)) {
            return this._apply(rollDestinyGacha(this._state, ids, { ...rules, firstPickOnly: true }, this._deps.random));
        }
        return this.roll();
    }

    /** API 命令排隊執行、首次還要載獎池，可能很慢：逾時出重試提示續等同一筆；明確失敗才回 null（改本機抽） */
    private _fetchRound(): Promise<readonly string[] | null> {
        this._round ??= (async () => {
            const task = new Promise<readonly string[] | null>(done => done(this._deps.rollRound!())).catch(() => null);
            const late = Symbol('late');
            for (let retried = false; ; retried = true) {
                const ids = await within<readonly string[] | null | symbol>(task, SAVE_TIMING.rollWaitMs, late, () => undefined);
                if (typeof ids !== 'symbol') return ids;
                if (!this._deps.askRollRetry) return task;
                await this._deps.askRollRetry(retried);
            }
        })().finally(() => { this._round = null; });
        return this._round;
    }

    /** 重轉（非同步版）：免費、不限次數 */
    public async rerollAsync(): Promise<boolean> {
        if (this._busy || this._state.phase !== 'rolled') return false;
        if (!this._apply(resetDestinyGacha(this._state, this._rules()))) return false;
        return this.rollAsync();
    }

    /** 少年名將三選一的選項（名單與預設在 starter-youth-config.json；查不到武將資料的略過） */
    public youthOptions(): StarterYouthOption[] {
        const options: StarterYouthOption[] = [];
        for (const { id, career } of getStarterYouthConfig().candidates) {
            const general = this._deps.generals().find(g => g.id === id);
            if (general) options.push({ id, name: general.name, title: general.title ?? '', career });
        }
        return options;
    }

    /** 確定：十位全收，本輪的宿命名將當核心並開新局。 */
    public async confirm(): Promise<boolean> {
        if (this._busy) return false;
        if (this._saveFailed && this._startedId) return this._saveStarted(this._startedId);
        const core = destinyCoreOf(this._state);
        if (this._state.phase !== 'rolled' || !core) { this._lastMessage = '請先轉蛋'; return false; }
        if (!this._apply(selectDestinyGacha(this._state, core, this._rules()))) return false;
        return this._startGame();
    }

    /**
     * 第一年新流程：開場不抽十連（打贏黃巾後由阿米送名帖），直接開局、發出身禮物、存檔。
     * 沒有宿命池畫面可按重試，所以存檔卡住或失敗只提示、不擋開場。開局本身失敗回 false。
     */
    public async startWithoutDraw(): Promise<boolean> {
        if (this._busy || this._skipped) return false;
        this._busy = true;
        try {
            const opened = this._deps.session.startNewGameWithStarters(this._deps.seed(), this._deps.generals());
            await within(opened, SAVE_TIMING.waitMs, undefined, error => this._reportError('開局失敗', error));
            const coreId = firstYearFlowConfig().leadId as StarterGeneralId;
            try {
                const gift = Promise.resolve(this._deps.onNewGame?.(coreId));
                if (!await within(gift.then(() => true), SAVE_TIMING.waitMs, false, error => this._reportError('開局禮物發放失敗', error))) {
                    const settled = (): void => this._deps.onGiftLate?.();
                    void gift.then(settled, settled);
                }
            } catch (error) { this._reportError('開局禮物發放失敗', error); }
            this._skipped = true;
            try { await this._deps.onStarted(coreId); } catch (error) { this._reportError('存檔失敗', error); }
            return true;
        } catch (error) {
            this._reportError('開局失敗', error);
            return false;
        } finally {
            this._busy = false;
        }
    }

    private async _startGame(): Promise<boolean> {
        this._busy = true;
        try {
            // 第一年新流程沒有開局紅顏（不抽，也就不顯示「已加入名冊」、不排通知）
            const beautyId = isFirstYearReworkOn() ? null : this._deps.beauty?.() ?? null;
            const options = this.youthOptions();
            if (this._youthId === null && this._deps.pickYouth && options.length > 0) {
                this._youthId = await this._deps.pickYouth(options);
            }
            const coreId = await startNewGameFromDestiny(this._deps.session, this._deps.seed(), this._deps.generals(), this._state, beautyId, this._youthId);
            this._startedId = coreId;
            this._beautyId = beautyId;
            if (this._deps.onNewGame) {
                const giftFailed = (error: unknown): void => this._reportError('開局禮物發放失敗', error);
                try {
                    const gift = Promise.resolve(this._deps.onNewGame(coreId));
                    if (!await within(gift.then(() => true), SAVE_TIMING.waitMs, false, giftFailed)) {
                        const settled = (): void => this._deps.onGiftLate?.();
                        void gift.then(settled, settled);
                    }
                } catch (error) { giftFailed(error); }
            }
            this._lastMessage = beautyId ? `紅顏 ${this._nameOf(beautyId)} 前來相會，已加入名冊，可到「武將 → 結緣」配對` : '';
        } catch (error) {
            // 開局失敗：退回「已抽未鎖」，讓玩家能再按確定（沿用已選少年），不卡死在鎖定終態
            this._state = { ...this._state, phase: 'rolled', locked: null, selected: null };
            this._startedId = null;
            this._reportError('開局失敗', error);
            return false;
        } finally {
            this._busy = false;
        }
        return this._saveStarted(this._startedId!);
    }

    /** 新局已開：呼叫存檔；失敗時記住，不退回宿命池，玩家重按確定即重試存檔 */
    private async _saveStarted(coreId: StarterGeneralId): Promise<boolean> {
        this._busy = true;
        try {
            await this._deps.onStarted(coreId);
            this._saveFailed = false;
            return true;
        } catch (error) {
            this._saveFailed = true;
            this._reportError('存檔失敗（新局已開，請再按確定重試存檔）', error);
            return false;
        } finally {
            this._busy = false;
        }
    }

    private _reportError(prefix: string, error: unknown): void {
        const message = `${prefix}：${error instanceof Error ? error.message : String(error)}`;
        this._lastMessage = message;
        this._deps.onError?.(message);
    }

    /** 結果畫面資料 */
    public getView(): DestinyPoolView {
        const coreId = destinyCoreOf(this._state);
        const intro = coreId ? DESTINY_INTRO[coreId] : undefined;
        return {
            rolledIds: [...this._state.rolled],
            coreId,
            quote: intro ? intro.quote : '',
            resets: this._state.resets,
            message: this._lastMessage,
            busy: this._busy,
        };
    }
}
