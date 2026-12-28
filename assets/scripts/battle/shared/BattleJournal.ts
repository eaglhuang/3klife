/**
 * BattleJournal — 記下對 BattleController 的每一步操作，重開後原樣重播（戰鬥中途暫存）。
 *
 * 只記最外層呼叫（控制器內部互相呼叫不記）。每步另記執行前的亂數狀態，場外程式用掉亂數也不影響重播。
 * 不改任何戰鬥規則；沒掛上紀錄器時控制器行為完全相同。
 * 事件監聽裡回呼控制器（例如副將自動放招）算內層呼叫不另記：重播時必須掛著同一批監聽。
 *
 * Unity 對照：像在 Command 入口包一層 recorder，回放時照順序再 Invoke 一次。
 */
import type { BattleController } from '../controllers/BattleController';
import { services } from '../../core/managers/ServiceLoader';
import { sha256Hex, stableStringify } from '../../shared/battle/BattleInputLog';
import type { BattleJournalOp } from '../../core/systems/BattleResume';

/** 畫面層會呼叫、且會改戰場狀態或用掉亂數的方法；新增這類方法要加進來 */
export const BATTLE_JOURNAL_METHODS = [
    'tryDeployTroop', 'deployTroop', 'tryDelegateDeploy', 'tryDelegateDeployAuto', 'runPlayerDelegateDeployPhase',
    'setDelegateEnabled', 'enableDelegateFromGeneral', 'disableDelegate', 'pickDelegateLane', 'tryDelegateGeneralSortie',
    'runDelegateSkillPhase', 'runDelegateSupportSkills', 'runDeputyAutoCast', 'activateSupportSkill',
    'startGeneralDuel', 'cancelGeneralDuelPlacement', 'placeGeneralOnBoard',
    'triggerGeneralSkill', 'triggerPlayerSeedTactic', 'triggerPlayerBattleSkill', 'triggerTigerTallySkill', 'castBattleSkill',
    'useWeatherItem', 'trySpendTacticPoints', 'spendEnemyTacticPoints', 'publishEnemyIntent',
    'advanceTurn', 'resolvePlayerTurn', 'resolveEnemyTurn', 'finalizeEnemyTurn', 'finalizeAdvanceTurn',
    'offerDuelChoice', 'takeDuelChoice', 'answerDuelChoice', 'resolveDuelChallenge',
    'attemptRetreat', 'retreatBattle', 'awardBattleFame',
] as const;

export interface BattleRandomPort { read(): number; write(state: number): void }

const UNDEF = '\u0000u';

function encode(value: unknown): unknown {
    if (value === undefined) return UNDEF;
    if (Array.isArray(value)) return value.map(encode);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)]));
    return value;
}

function decode(value: unknown): unknown {
    if (value === UNDEF) return undefined;
    if (Array.isArray(value)) return value.map(decode);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decode(v)]));
    return value;
}

/** 戰場摘要：部隊、雙方主將、城寨、回合與糧、出征帳本、亂數狀態 */
export function battleStateDigest(ctrl: BattleController, random: BattleRandomPort): string {
    const units = Array.from(ctrl.state.units.values())
        .map((u) => [u.id, u.faction, u.type, u.lane, u.depth, u.currentHp, u.maxHp, u.attack, u.defense])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    const general = (g: typeof ctrl.state.playerGeneral): unknown => (g ? [g.id, g.currentHp, g.maxHp, g.currentSp] : null);
    const snap = services().battle.getSnapshot();
    return sha256Hex(stableStringify(JSON.parse(JSON.stringify({
        units, p: general(ctrl.state.playerGeneral), e: general(ctrl.state.enemyGeneral),
        fortress: [ctrl.state.playerFortressHp, ctrl.state.enemyFortressHp], turn: snap.turn, food: snap.playerFood,
        // 關卡回合上限換版：開戰準備就判對不上，不能重播到一半才超限結算
        limit: services().battle.getTurnLimit(),
        weather: ctrl.state.weather, sortie: ctrl.getSortieState(), rng: random.read(),
        deploy: ctrl.getPlayerDeployProgress(), delegate: ctrl.isDelegateEnabled(), duel: ctrl.pendingDuelChoice()?.id ?? null,
        tactic: [ctrl.getPlayerTacticPointState().current ?? null, ctrl.getEnemyTacticPoints()],
    }))));
}

export class BattleJournal {
    public readonly ops: BattleJournalOp[];
    private depth = 0;
    private attached: string[] = [];

    constructor(
        private readonly ctrl: BattleController,
        private readonly random: BattleRandomPort,
        /** 每記一步呼叫一次：畫面層在這裡寫暫存或（戰鬥結束時）清掉 */
        private readonly onStep?: () => void,
        ops: readonly BattleJournalOp[] = [],
    ) {
        this.ops = [...ops];
    }

    /** 開戰準備完成後才掛上：準備階段重開時由畫面層照原流程再做一次 */
    public attach(): void {
        const target = this.ctrl as unknown as Record<string, unknown>;
        for (const name of BATTLE_JOURNAL_METHODS) {
            const original = target[name];
            if (typeof original !== 'function') throw new Error(`BattleJournal: 控制器沒有方法 ${name}`);
            target[name] = (...args: unknown[]): unknown => {
                if (this.depth > 0) return (original as (...a: unknown[]) => unknown).apply(this.ctrl, args);
                const op: BattleJournalOp = [name, encode(args) as unknown[], this.random.read()];
                this.depth += 1;
                let threw = true;
                try {
                    const result = (original as (...a: unknown[]) => unknown).apply(this.ctrl, args);
                    threw = false;
                    return result;
                } finally {
                    this.depth -= 1;
                    if (threw) op[3] = 1;
                    this.ops.push(op);
                    // 單挑「收下回覆」和結算是兩步：停在中間的狀態不寫，重開才會重問、不能靠重開避戰
                    // 這一步裡面若已 detach（打完清暫存），flush 不會再寫回去
                    if (name !== 'takeDuelChoice') this.flush();
                }
            };
            this.attached.push(name);
        }
        // 開戰當下就寫一份：第一步之前重開也要問，不能看完敵陣就無損離開
        this.flush();
    }

    /** 掛著時把目前狀態交給 onStep（紀錄以外的旗標變了也用它重寫） */
    public flush(): void {
        if (this.attached.length > 0) this.onStep?.();
    }

    public detach(): void {
        const target = this.ctrl as unknown as Record<string, unknown>;
        for (const name of this.attached) delete target[name];
        this.attached = [];
    }
}

export type BattleReplayResult = { ok: true } | { ok: false; reason: 'setup-mismatch' | 'replay-mismatch' | 'replay-error' };

/**
 * 在「照原流程準備好、還沒掛紀錄器」的控制器上重播。失敗時控制器已不可用，呼叫端要丟掉暫存並重新開戰或回大廳。
 */
export function replayBattleJournal(
    ctrl: BattleController, random: BattleRandomPort,
    snapshot: { setup: { digest: string }; ops: readonly BattleJournalOp[]; digest: string },
): BattleReplayResult {
    const prior = random.read();
    const fail = (reason: 'setup-mismatch' | 'replay-mismatch' | 'replay-error'): BattleReplayResult => {
        random.write(prior); // 接不起來：亂數源還原，不把正式存檔的亂數倒回去
        return { ok: false, reason };
    };
    try {
        if (battleStateDigest(ctrl, random) !== snapshot.setup.digest) return fail('setup-mismatch');
        const target = ctrl as unknown as Record<string, (...a: unknown[]) => unknown>;
        for (const [name, args, rng, threw] of snapshot.ops) {
            if (!(BATTLE_JOURNAL_METHODS as readonly string[]).includes(name)) return fail('replay-error');
            random.write(rng);
            // 當時就丟例外的步驟（畫面層吞掉後繼續打）照樣執行、照樣吞掉，結果由最後的摘要把關
            try { target[name](...(decode(args) as unknown[])); } catch (error) { if (!threw) throw error; }
        }
        // 沒有任何步驟時，摘要就是開戰準備的摘要
        return battleStateDigest(ctrl, random) === snapshot.digest ? { ok: true } : fail('replay-mismatch');
    } catch {
        return fail('replay-error');
    }
}
