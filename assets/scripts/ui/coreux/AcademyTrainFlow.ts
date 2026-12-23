// @spec-source → 學府手機版訓練流程（使用者裁定 2026-12-23）；抽出自 AcademySessionPage，派工 2026-12-24
/**
 * AcademyTrainFlow — 「選課→訓練→演出→顯示新值」的小控制器（純 TS，不依賴 cc）。
 *
 * 行為與 AcademySessionPage 原本的寫法相同，只是把狀態收到一處：
 * 1. 第一下點未選的課只選取（course:<stat>），不送訓練；第二下點已選的課或按「決定」才送 train。
 * 2. 按下 train 時 arm() 記下訓練前快照；宿主狀態一改變才 settle() 取得本次結果。同一份狀態不結算。
 * 3. 手機版有訓練前快照時開上課演出（playLesson）；演出期間仍顯示訓練前的數字，播完（或跳過）才換成新值。
 * 4. 演出丟例外就當作播完，不卡住頁面。
 * 5. dispose() 或 cancel() 後，舊的演出回呼一律不再觸發 onDone。
 *
 * cc 的飄字與 tween 仍留在 AcademySessionPage；本檔只管狀態與順序。
 */
import { resolveTrainResult, type TrainResultSnapshot, type TrainVerdict } from './AcademySessionTrainFx';
import type { LessonSceneHandle, LessonSceneInput } from './AcademyMobileTypes';

/** 按下的課名類型：course:<stat> 只是選取，train 才送訓練 */
export type TrainPress = 'select' | 'train' | 'other';

export function trainPressOf(action: string): TrainPress {
    if (action === 'train') return 'train';
    if (action.startsWith('course:')) return 'select';
    return 'other';
}

export interface TrainDelta { stat: string; amount: number }

/** 結算結果：宿主狀態已改變，這次訓練的真實結果 */
export interface TrainSettle<Pre> {
    failed: boolean;
    verdict: TrainVerdict;
    /** 按下當下的訓練前快照（只有手機版會有） */
    pre: Pre | null;
    deltas: TrainDelta[];
}

export type LessonOpener = (input: LessonSceneInput, onDone: () => void) => LessonSceneHandle;

export class AcademyTrainFlow<Pre, Frozen> {
    private pendingKey: string | null = null;
    private pendingBefore: TrainResultSnapshot | null = null;
    private pre: Pre | null = null;
    private handle: LessonSceneHandle | null = null;
    private active = false;
    private frozenData: Frozen | null = null;
    /** 每次開演出加一；舊演出的回呼比對不到就直接忽略 */
    private seq = 0;

    constructor(private readonly warn: (msg: string, err: unknown) => void = () => { /* 預設不印 */ }) {}

    /** 有待處理的修習（已按下、宿主狀態還沒變） */
    get pending(): boolean { return this.pendingKey !== null; }
    /** 上課演出播放中 */
    get lessonActive(): boolean { return this.active; }
    /** 演出期間要顯示的訓練前資料；演出結束後回 null */
    get frozen(): Frozen | null { return this.frozenData; }

    /** 按下修習：記下送出前的宿主狀態字串、最近結果與訓練前快照 */
    arm(key: string, before: TrainResultSnapshot | null, pre: Pre | null): void {
        this.pendingKey = key;
        this.pendingBefore = before;
        this.pre = pre;
    }

    /** 宿主狀態改變才結算；同一份狀態或沒有待處理時回 null */
    settle(key: string, last: TrainResultSnapshot | null, deltas: TrainDelta[]): TrainSettle<Pre> | null {
        if (this.pendingKey === null || key === this.pendingKey) return null;
        const before = this.pendingBefore;
        const pre = this.pre;
        this.pendingKey = null;
        this.pendingBefore = null;
        this.pre = null;
        const res = resolveTrainResult(before, last, deltas.length);
        return { failed: res.failed, verdict: res.verdict, pre, deltas };
    }

    /**
     * 開上課演出：演出期間顯示 frozenData；播完或跳過才 onDone（只一次）。
     * open 丟例外就直接當作播完。
     */
    playLesson(input: LessonSceneInput, frozenData: Frozen, open: LessonOpener, onDone: () => void): void {
        this.release();
        const token = ++this.seq;
        this.frozenData = frozenData;
        this.active = true;
        const done = (): void => {
            if (token !== this.seq || !this.active) return;
            this.release();
            onDone();
        };
        try {
            const h = open(input, done);
            if (token !== this.seq || !this.active) {
                // 演出已在開啟時播完，或中途被 dispose：直接收掉
                try { h.dispose(); } catch (err) { this.warn('[AcademyTrainFlow] 上課演出 dispose 失敗', err); }
            } else {
                this.handle = h;
            }
        } catch (err) {
            this.warn('[AcademyTrainFlow] 上課演出失敗，直接當作播完', err);
            done();
        }
    }

    /** 取消待處理與演出（換頁、其他會改狀態的動作、離頁前）；不觸發 onDone */
    cancel(): void {
        this.pendingKey = null;
        this.pendingBefore = null;
        this.pre = null;
        this.dispose();
    }

    /** 離頁或頁面銷毀：收掉演出，之後舊回呼都不再觸發 */
    dispose(): void {
        this.seq++;
        this.release();
    }

    private release(): void {
        this.active = false;
        this.frozenData = null;
        const h = this.handle;
        this.handle = null;
        if (h) { try { h.dispose(); } catch (err) { this.warn('[AcademyTrainFlow] 上課演出 dispose 失敗', err); } }
    }
}
