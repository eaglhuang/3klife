/**
 * 戰鬥中途暫存的接線：大廳端（BattleResumeCore）與戰場端（BattleResumeRecorder）。
 * 資料格式與重播在 BattleResume／BattleJournal。
 */
import { battleResumeEnabled } from '../../core/config/BattleResumeSwitch';
import type { FinalizedQuickResolve } from '../../core/systems/AutoResolve';
import type { BattleController } from '../controllers/BattleController';
import { BattleJournal, battleStateDigest, replayBattleJournal, type BattleRandomPort } from '../shared/BattleJournal';
import { services } from '../../core/managers/ServiceLoader';
import { firstSightStorage } from '../../core/systems/BattleSettingsView';
import {
    BATTLE_RESUME_KEY, BATTLE_RESUME_VERSION, battleResumeSaveKeyOfSession, clearBattleResume, readBattleResume, writeBattleResume,
    interruptedBattleStep, type BattleResumeSnapshot,
} from '../../core/systems/BattleResume';
import { RULE_VER } from '../../shared/api/RuleVersion';
import type { BattleResumeCore, BattleResumeRejectReason } from '../../ui/core/BattleResumePort';

/** rematch：這一場是「再戰」開的，接回時要在一般開戰後再走一次再戰流程 */
interface Extra { delegate: boolean; tallyDiscount: boolean; rematch?: boolean; freeRetry?: boolean; quick?: HeldQuickResult; support?: { strategistUid: string | null; deputyUid: string | null } }
export interface PendingBattleResume { snapshot: BattleResumeSnapshot; mode: 'resume' | 'abandon' }

/** 這一場由哪個分頁接手：後開的分頁接走後，舊分頁不寫暫存也不結算 */
const OWNER_KEY = `${BATTLE_RESUME_KEY}.owner`;

function writeOwner(token: string): void {
    try { firstSightStorage()?.setItem(OWNER_KEY, token); } catch { /* 本機儲存不可用 */ }
}

function readOwner(): string {
    try { return firstSightStorage()?.getItem(OWNER_KEY) ?? ''; } catch { return ''; }
}

let pending: PendingBattleResume | null = null;
/** 戰場重播對不上時記下，回大廳說明一次 */
let replayFailed = false;

export function battleRandomPort(): BattleRandomPort {
    return { read: () => services().session.omenSeed(), write: (state) => services().session.restoreRandomState(state) };
}

export function currentBattleSaveKey(leadId: string, support?: Extra['support']): string {
    return battleResumeSaveKeyOfSession(services().session, leadId, [support?.strategistUid, support?.deputyUid].filter((id): id is string => !!id));
}

function leadIdOf(entry: unknown): string {
    return (entry as { playerGeneralId?: string } | null)?.playerGeneralId ?? '';
}

/** 照暫存裡那一隊算目前存檔的指紋 */
function storedSaveKey(): string {
    let held: { entry?: unknown; setup?: { extra?: Extra } } | null = null;
    try { held = JSON.parse(firstSightStorage()?.getItem(BATTLE_RESUME_KEY) || 'null'); } catch { /* 壞資料由 readBattleResume 判 */ }
    return currentBattleSaveKey(leadIdOf(held?.entry), held?.setup?.extra?.support);
}

/**
 * 暫存那一場已在記憶體結好、但還沒寫進檔：記憶體已是打完後的進度，指紋一定不合。
 * 這時不可比指紋、不可丟；寫成功會變「已結算」清掉，關頁重開則回到打之前、照常接回。
 */
function heldUnsaved(): boolean {
    const session = services().session;
    if (!battleResumeEnabled() || !session.battleClaimUnsaved) return false;
    try { return JSON.parse(firstSightStorage()?.getItem(BATTLE_RESUME_KEY) || 'null')?.battleId === session.lastBattleClaimId; } catch { return false; }
}

/** 大廳出戰、大廳開機、戰場接續共用的判斷結果 */
export type UnfinishedBattle =
    | { kind: 'none' }
    | { kind: 'resume'; snapshot: BattleResumeSnapshot }
    | { kind: 'save-first' }
    | { kind: 'rejected'; reason: BattleResumeRejectReason };

/** free＝沒有要接的場，照常出戰；entered＝已進那一場；held＝留在大廳（已用提示說明） */
export type UnfinishedGate = 'free' | 'entered' | 'held';

const SAVE_FIRST_TOAST = { key: 'ui.battle_resume.save_first', fallback: '上一場戰果還沒寫進存檔，請稍後再試' };
const GAVE_UP_TOAST = { key: 'ui.battle_resume.gave_up', fallback: '上一場戰鬥連續開不起來，已收掉' };
const CONTINUED_TOAST = { key: 'ui.battle_resume.continued', fallback: '接著打上一場' };

/** 同一場連續開不起來幾次就收掉 */
const ATTEMPT_LIMIT = 2;
const ATTEMPT_KEY = `${BATTLE_RESUME_KEY}.attempt`;

function readAttempt(battleId: string): number {
    try {
        const [id, n] = (firstSightStorage()?.getItem(ATTEMPT_KEY) ?? '').split('|');
        return id === battleId ? Number(n) || 0 : 0;
    } catch { return 0; }
}

function writeAttempt(battleId: string, n: number): void {
    try { firstSightStorage()?.setItem(ATTEMPT_KEY, `${battleId}|${n}`); } catch { /* 本機儲存不可用 */ }
}

/** 接著打成功（重播完、畫面掛好）才呼叫：次數歸零 */
export function clearAttempt(): void {
    try { firstSightStorage()?.setItem(ATTEMPT_KEY, ''); } catch { /* 本機儲存不可用 */ }
}

/** 要接這一場先記一次；已經開不起來 ATTEMPT_LIMIT 次就收掉，回 false */
function takeAttempt(battleId: string): boolean {
    const tries = readAttempt(battleId);
    if (tries >= ATTEMPT_LIMIT) {
        clearBattleResume(firstSightStorage());
        clearAttempt();
        return false;
    }
    writeAttempt(battleId, tries + 1);
    return true;
}

/** 本機有沒有一場還沒打完、可以接的暫存：大廳與戰場只用這一個判斷 */
export function unfinishedBattle(now: number = Date.now()): UnfinishedBattle {
    if (!battleResumeEnabled()) return { kind: 'none' };
    // 存不進去（沒有存檔服務或寫檔失敗）：不顯示接續
    if (!services().session.battleResumeSaveable) return { kind: 'none' };
    if (heldUnsaved()) return { kind: 'save-first' };
    const storage = firstSightStorage();
    const read = readBattleResume(storage, now, RULE_VER, storedSaveKey(), services().session.savedBattleClaimId);
    if (read.status === 'none') return { kind: 'none' };
    if (read.status === 'ok') return { kind: 'resume', snapshot: read.snapshot };
    clearBattleResume(storage);
    return read.reason === 'settled' ? { kind: 'none' } : { kind: 'rejected', reason: read.reason };
}

function toast(t: { key: string; fallback: string }): void {
    try { services().event.emit('SHOW_TOAST', { message: services().i18n.tr(t.key, t.fallback), duration: 3 }); } catch { /* 提示出不來不影響流程 */ }
}

/** 出戰前（大廳出戰、開機）與戰場接續都呼叫這裡；不扣任何出戰成本 */
export async function gateUnfinishedBattle(enterBattle: (entry: unknown) => void, now: () => number = Date.now): Promise<UnfinishedGate> {
    // 另一個分頁已有較新進度：不接手、不計次數、不清暫存（那一頁可能正在打）
    if (services().saveStaleTab) return 'free';
    if (replayFailed) {
        replayFailed = false;
        toast({ key: 'ui.battle_resume.replay_failed', fallback: '上一場戰鬥重播對不上，已收掉' });
        return 'free';
    }
    // 落後的分頁指紋一定不合，不可拿它丟別頁的暫存或開新戰；擋畫面彈窗會自己出現
    if (battleResumeEnabled() && await services().checkStaleTab()) return 'held';
    let state = unfinishedBattle(now());
    if (state.kind === 'save-first') {
        await services().session.flushBattleClaim?.().catch(() => undefined);
        state = unfinishedBattle(now());
        if (state.kind === 'save-first') { toast(SAVE_FIRST_TOAST); return 'held'; }
    }
    if (state.kind === 'none') return 'free';
    if (state.kind === 'rejected') { toast({ key: 'ui.battle_resume.discarded', fallback: '上一場未完成的戰鬥已收掉' }); return 'free'; }
    if (!takeAttempt(state.snapshot.battleId)) { toast(GAVE_UP_TOAST); return 'held'; }
    pending = { snapshot: state.snapshot, mode: 'resume' };
    enterBattle(state.snapshot.entry);
    return 'entered';
}

export function lobbyBattleResumeCore(enterBattle: (entry: unknown) => void, now: () => number = Date.now): BattleResumeCore {
    const load = (): BattleResumeSnapshot | { reason: BattleResumeRejectReason } | null => {
        const storage = firstSightStorage();
        // 落後的分頁不可動暫存：那是另一個分頁的
        if (!battleResumeEnabled() || services().saveStaleTab || heldUnsaved()) return null;
        if (!services().session.battleResumeSaveable) return null;
        const read = readBattleResume(storage, now(), RULE_VER, storedSaveKey(), services().session.savedBattleClaimId);
        if (read.status === 'none') return null;
        if (read.status === 'ok') return read.snapshot;
        clearBattleResume(storage);
        // 已入帳的場：安靜清掉即可
        return read.reason === 'settled' ? null : { reason: read.reason };
    };
    const enter = async (mode: PendingBattleResume['mode']): Promise<boolean> => {
        const found = load();
        if (!found || 'reason' in found) return false;
        pending = { snapshot: found, mode };
        enterBattle(found.entry);
        return true;
    };
    return {
        check: async () => {
            pending = null;
            if (battleResumeEnabled()) await services().checkStaleTab();
            // 上一場結好沒寫成功：先補寫，寫成了暫存自然當已結清掉
            await services().session.flushBattleClaim?.().catch(() => undefined);
            if (replayFailed) { replayFailed = false; return { kind: 'rejected', reason: 'mismatch' }; }
            const found = load();
            if (!found) return { kind: 'none' };
            return 'reason' in found ? { kind: 'rejected', reason: found.reason } : { kind: 'ready', turn: found.turn };
        },
        resume: () => enter('resume'),
        abandon: async () => { if (!(await enter('abandon'))) throw new Error('BattleResume: 暫存已不在'); },
    };
}

/** 極速決戰決出的結果（暫存 setup.extra.quick） */
export type HeldQuickResult = Pick<FinalizedQuickResolve, 'result' | 'reportLines' | 'playerPower' | 'enemyPower'>;

export class BattleResumeRecorder {
    private journal: BattleJournal | null = null;
    private eligible = false;
    /** 本紀錄器是否掛過分頁鎖；沒掛過（教學、預覽、開關關著）就不受鎖影響 */
    private claimed = false;
    private seed = 0;
    private tallyDiscount = false;
    private support: Extra['support'];
    /** 接著打之前的亂數狀態：重播對不上要寫回去 */
    private original = 0;
    private extra: Extra | null = null;
    private readonly token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    public resuming: PendingBattleResume | null;
    /** 接手時發現暫存已經不在（別的分頁打完了） */
    private gone = false;
    /** 別的分頁有一場沒打完：這一頁不可開新戰（暫存與分頁鎖都不動） */
    private refused = false;
    private refusedToast: { key: string; fallback: string } | null = null;

    /** 接不了時要說的一句話（戰場端失敗後用） */
    public get refusedMessage(): { key: string; fallback: string } | null { return this.refusedToast; }

    private refuse(t: { key: string; fallback: string }): void {
        this.refused = true;
        this.refusedToast = t;
        this.eligible = false;
    }

    /** 在開戰準備用到亂數與折扣之前建立；接著打時把它們撥回當時 */
    constructor(private readonly entry: { entrySource?: string; tutorial?: boolean }, capture: boolean, private readonly rematch = false) {
        this.resuming = rematch ? null : pending;
        if (!rematch) pending = null;
        // 存不進去就不存接續檔：本場照一般流程結算
        this.eligible = battleResumeEnabled() && services().session.battleResumeSaveable && !capture && entry.entrySource !== 'qa' && entry.entrySource !== 'preview' && entry.tutorial !== true;
        if (!this.eligible) return;
        // 另一個分頁已有較新進度：不接手、不清暫存，回大廳看提示
        if (services().saveStaleTab) {
            this.refused = true;
            this.eligible = false;
            return;
        }
        if (!this.resuming && !rematch) {
            const state = unfinishedBattle();
            if (state.kind === 'save-first') { this.refuse(SAVE_FIRST_TOAST); return; }
            // 沒經過大廳的接續（別的分頁剛開打）：這裡掛的是新一場的武將，硬接會對不上而清掉那一場；退回大廳由大廳接
            if (state.kind === 'resume') { this.refused = true; this.eligible = false; return; }
        }
        writeOwner(this.token);
        this.claimed = true;
        if (this.resuming) this.reread();
        const session = services().session;
        if (this.resuming) {
            this.original = session.omenSeed();
            session.restoreRandomState(this.resuming.snapshot.setup.rng);
            session.restoreTallyFoodDiscount((this.resuming.snapshot.setup.extra as Extra).tallyDiscount);
            const support = (this.resuming.snapshot.setup.extra as Extra).support;
            if (support) session.restoreBattleSupport(support);
        } else {
            clearBattleResume(firstSightStorage());
        }
        this.seed = session.omenSeed();
        this.tallyDiscount = session.tallyFoodDiscountArmed;
        this.support = session.sortieSupport;
    }

    /** 掛上分頁鎖後重讀本機暫存：大廳問過之後別的分頁可能又寫了（含極速決戰結果） */
    private reread(): void {
        const held = this.resuming!;
        const read = readBattleResume(firstSightStorage(), Date.now(), RULE_VER, held.snapshot.saveKey, services().session.savedBattleClaimId);
        if (read.status === 'ok') this.resuming = { ...held, snapshot: read.snapshot };
        else this.gone = true;
    }

    public get rewardSeed(): number | null { return this.resuming?.snapshot.setup.rewardSeed ?? null; }

    /** 接著打的是再戰那一場 */
    public get resumingRematch(): boolean { return (this.resuming?.snapshot.setup.extra as Extra | undefined)?.rematch === true; }

    public get resumingFreeRetry(): boolean { return (this.resuming?.snapshot.setup.extra as Extra | undefined)?.freeRetry === true; }

    /** 一般開戰做完、走再戰流程之前：亂數與折扣撥回再戰當時 */
    public rewindForRematch(): void {
        if (!this.resuming) return;
        const session = services().session;
        session.restoreRandomState(this.resuming.snapshot.setup.rng);
        session.restoreTallyFoodDiscount((this.resuming.snapshot.setup.extra as Extra).tallyDiscount);
    }

    /** 阿米免費重打成立（打輸不扣）：寫進暫存 */
    public markFreeRetry(): void {
        if (!this.extra) return;
        this.extra.freeRetry = true;
        this.journal?.flush();
    }

    /** 極速決戰的勝負：公布與結算之前先寫進暫存，中途關頁回來沿用同一結果 */
    public holdQuickResult(quick: HeldQuickResult): void {
        if (!this.extra) return;
        this.extra.quick = quick;
        this.journal?.flush();
    }

    /** 接著打時：上次已經決出、還沒入帳的極速決戰結果 */
    public get heldQuickResult(): HeldQuickResult | null { return (this.resuming?.snapshot.setup.extra as Extra | undefined)?.quick ?? null; }

    /**
     * 畫面與事件監聽都掛好後呼叫。接著打時在這裡重播。
     * false＝重播對不上（暫存已丟掉）或別頁有沒打完的場（暫存保留，大廳會問），呼叫端要回大廳。
     */
    public ready(ctrl: BattleController, rewardSeed: number): boolean {
        if (this.refused) return false;
        if (!this.eligible) return true;
        const random = battleRandomPort();
        const resumed = this.resuming?.snapshot ?? null;
        if (resumed) ctrl.setDelegateEnabled((resumed.setup.extra as Extra).delegate);
        const extra: Extra = { delegate: ctrl.isDelegateEnabled(), tallyDiscount: this.tallyDiscount, support: this.support, ...(this.rematch ? { rematch: true } : {}) };
        const setup = resumed ? resumed.setup : { rng: this.seed, rewardSeed, digest: battleStateDigest(ctrl, random), extra };
        this.extra = setup.extra as Extra;
        if (resumed && (this.gone || !replayBattleJournal(ctrl, random, resumed).ok)) {
            random.write(this.original);
            replayFailed = true;
            this.settle();
            return false;
        }
        if (resumed) clearAttempt();
        // 重播中就結算掉了（settle 已被呼叫）：不再掛紀錄器
        if (!this.eligible) return true;
        const journal: BattleJournal = new BattleJournal(ctrl, random, () => {
            // 結算可能發生在這一步裡面（BattleEnded 同步發出）：清掉後不可再寫回
            if (!this.eligible || this.takenOver) return;
            writeBattleResume(firstSightStorage(), {
                v: BATTLE_RESUME_VERSION, battleId: `battle-${setup.rewardSeed}`, ruleVer: RULE_VER, savedAt: Date.now(),
                saveKey: currentBattleSaveKey(leadIdOf(this.entry), this.extra?.support), entry: this.entry, setup,
                ops: journal.ops, digest: battleStateDigest(ctrl, random), turn: services().battle.getSnapshot().turn,
            });
        }, resumed?.ops);
        this.journal = journal;
        journal.attach();
        return true;
    }

    /** 重播停在半個回合時要補的步驟 */
    public interruptedStep(): ReturnType<typeof interruptedBattleStep> {
        return this.resuming ? interruptedBattleStep(this.resuming.snapshot.ops) : 'none';
    }

    /** 中斷前，最後一次回合結算之後是否已經判過單挑 */
    public interruptedDuelChecked(): boolean {
        const ops = this.resuming?.snapshot.ops ?? [];
        for (let i = ops.length - 1; i >= 0; i -= 1) {
            if (ops[i][0] === 'offerDuelChoice') return true;
            if (ops[i][0] === 'resolvePlayerTurn' || ops[i][0] === 'resolveEnemyTurn') break;
        }
        return false;
    }

    /** 另一個分頁接走了這一場 */
    public get takenOver(): boolean {
        if (!this.claimed) return false;
        const owner = readOwner();
        return owner !== '' && owner !== this.token;
    }

    /** 入帳、撤退結算或同一頁重打：停記並刪掉暫存。false＝已被另一個分頁接走，本頁不可結算 */
    public settle(): boolean {
        this.journal?.detach();
        this.journal = null;
        const allowed = !this.takenOver;
        if (this.eligible && allowed) clearBattleResume(firstSightStorage());
        if (allowed) this.eligible = false;
        return allowed;
    }
}

/** 重播完之後接下去做什麼：已決出的照套；放棄的直接撤退（不開單挑窗）；其餘把停在半途的回合補完 */
export function continueResumedBattle(
    resume: Pick<BattleResumeRecorder, 'resuming' | 'heldQuickResult' | 'interruptedStep' | 'interruptedDuelChecked'>,
    flow: { resumeAfterReplay(step: ReturnType<typeof interruptedBattleStep>, duelChecked: boolean): void; discardReplayedVisuals(): void } | null,
    bridge: { applyQuickResult(held: HeldQuickResult): void; retreatNow(): void } | null,
): void {
    const held = resume.heldQuickResult;
    if (held) { flow?.discardReplayedVisuals(); bridge?.applyQuickResult(held); return; }
    if (resume.resuming?.mode === 'abandon') { flow?.discardReplayedVisuals(); bridge?.retreatNow(); return; }
    flow?.resumeAfterReplay(resume.interruptedStep(), resume.interruptedDuelChecked());
}
