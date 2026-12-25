// @spec-source → 戰場規格初稿 1226 第五節 ③⑤；底子 doc_spec_0039、0368、0370
/**
 * IntelWar — 用計、識破、破解、將計就計的完整判定（純邏輯，還沒接進戰鬥）。
 *
 * 流程（敵我規則相同，攻方先）：
 *   選計 → 用計成不成 → 對方識不識破 → 破解或將計就計 → 結果。最多到計中計，不再往下一層。
 *
 * 需要玩家決定時會停下來（status: 'awaiting-response'），用 answerIntelWar 補上答案續算。
 * 它會重算並核對暫停結果：換掉已定的計、或改動到已公布的內容會丟錯。它不核對整份輸入
 * （放核對碼會把軍師資料帶進暫停結果），所以伺服器必須自己保存第一次的輸入，不可用玩家端送回來的。
 *
 * 結果物件刻意不含智力、門檻、機率，也不說對方有沒有軍師。
 */
import { loadIntelWarTuning, type IntelWarTuning, type SchemeId, type SchemeOutcome } from './IntelWarConfig';
import { createIntelWarRoll, type IntelWarRoll } from './IntelWarRng';
import {
    counterRate, detectRate, effectiveIntellect, requireStat, schemeSuccessRate, schemeThreshold, type SideMinds, type WorldIntellect,
} from './IntelWarRates';
import {
    assertField, assertUsage, otherSide, planScheme, schemeBlockOf, schemeStrength, type BattlefieldView, type SchemeBlock, type SideId,
} from './SchemePicker';

export type CounterResponse = 'break' | 'turn';

export interface IntelWarSide extends SideMinds {
    /** 對這個對手的情報值 */
    readonly intel: number;
}

/** 一方在這場之前（同一場戰鬥內）已經用過的計 */
export interface SchemeUsage {
    readonly used: number;
    readonly spent: readonly SchemeId[];
}

export interface IntelWarInput {
    /** 0～4294967295 的整數；同種子、同輸入、同指令，結果完全相同 */
    readonly seed: number;
    readonly world: WorldIntellect;
    readonly field: BattlefieldView;
    readonly ally: IntelWarSide;
    readonly foe: IntelWarSide;
    readonly usage?: Readonly<Partial<Record<SideId, SchemeUsage>>>;
}

/** 一方的指令。scheme：指定一計、'auto' 自動挑、'none' 不用計。response：識破對方時怎麼做 */
export interface IntelWarCommand {
    readonly scheme: SchemeId | 'auto' | 'none';
    readonly response: CounterResponse | 'auto' | 'ask';
}

export interface SchemeResult {
    readonly by: SideId;
    readonly scheme: SchemeId;
    readonly outcome: SchemeOutcome;
    /** 誰吃到效果；沒人吃到就是 null */
    readonly victim: SideId | null;
    /** 效果倍率：1＝這一計的一般效果，0＝沒有效果 */
    readonly strength: number;
    /** 用錯計的代價：另一方士氣加多少 */
    readonly moraleGain: { readonly side: SideId; readonly amount: number } | null;
}

export interface IntelWarResolved {
    readonly status: 'resolved';
    readonly results: readonly SchemeResult[];
    /** 算出這個結果的設定檔版本；重演要用同一版 */
    readonly tuningVersion: number;
    /** 帶到同一場戰鬥的下一次用計 */
    readonly usage: Readonly<Record<SideId, SchemeUsage>>;
}

export interface IntelWarAwaiting {
    readonly status: 'awaiting-response';
    /** 要做決定的一方，與它識破的計 */
    readonly side: SideId;
    readonly scheme: SchemeId;
    /** 做決定那一方自己這輪已定的計（自動挑的也寫明），續算時不能換 */
    readonly locked: SchemeId | 'none';
    readonly results: readonly SchemeResult[];
}

export interface IntelWarRejected {
    readonly status: 'rejected';
    readonly side: SideId;
    readonly reason: SchemeBlock;
}

export type IntelWarOutcome = IntelWarResolved | IntelWarAwaiting | IntelWarRejected;

export const AUTO_COMMAND: IntelWarCommand = Object.freeze({ scheme: 'auto', response: 'auto' });
const NO_USAGE: SchemeUsage = Object.freeze({ used: 0, spent: Object.freeze([] as SchemeId[]) });

/**
 * 自動應對：只拿雙方看得到的主將智力估勝算，兩邊的軍師都不算。
 * 一把軍師算進去，光看「會不會反制」就能猜出有沒有軍師。
 */
export function autoResponse(ownCommanderInt: number, schemerCommanderInt: number, tuning: IntelWarTuning): CounterResponse {
    return counterRate(ownCommanderInt, schemerCommanderInt, tuning) >= tuning.counter.autoTurnMinRate ? 'turn' : 'break';
}

type Attempt = SchemeResult | 'ask';

function attempt(
    by: SideId, scheme: SchemeId, usedBefore: number, input: IntelWarInput, response: IntelWarCommand['response'], tuning: IntelWarTuning, rollOf: IntelWarRoll,
): Attempt {
    const target = otherSide(by);
    const ownInt = effectiveIntellect(input[by]);
    const targetInt = effectiveIntellect(input[target]);
    const label = `${by}.${usedBefore}`;
    const strength = schemeStrength(scheme, by, input.field, tuning);
    const done = (outcome: SchemeOutcome, victim: SideId | null, share: number): SchemeResult => ({
        by, scheme, outcome, victim, strength: strength * share,
        moraleGain: outcome === 'failed' ? { side: target, amount: tuning.misuse.opponentMoraleDelta } : null,
    });

    const threshold = schemeThreshold(targetInt, input.world, tuning, tuning.schemes[scheme].thresholdOffset);
    if (rollOf(`${label}.success`) >= schemeSuccessRate(ownInt, threshold, tuning)) return done('failed', null, 0);
    if (rollOf(`${label}.detect`) >= detectRate(targetInt, ownInt, input[target].intel, tuning)) return done('landed', target, 1);

    if (response === 'ask') return 'ask';
    const choice = response === 'auto' ? autoResponse(input[target].commanderInt, input[by].commanderInt, tuning) : response;
    if (choice === 'break') return done('broken', null, 0);
    if (rollOf(`${label}.counter`) < counterRate(targetInt, ownInt, tuning)) return done('turned', by, tuning.counter.successStrength);
    return done('turnFailed', target, tuning.counter.failStrength);
}

function assertCommand(side: SideId, command: IntelWarCommand): void {
    const ok = ['break', 'turn', 'auto', 'ask'].indexOf(command.response) >= 0;
    if (!ok) throw new Error(`[IntelWar] ${side} 的應對不合法：${String(command.response)}`);
}

function nextUsage(before: SchemeUsage, result: SchemeResult, tuning: IntelWarTuning): SchemeUsage {
    const spent = tuning.limits.spentOutcomes.indexOf(result.outcome) >= 0 ? before.spent.concat(result.scheme) : before.spent.slice();
    return { used: before.used + 1, spent };
}

/** 判定一輪情報戰：雙方各至多用一計，攻方先 */
export function resolveIntelWar(
    input: IntelWarInput, commands: Readonly<Record<SideId, IntelWarCommand>>, tuning: IntelWarTuning = loadIntelWarTuning(),
): IntelWarOutcome {
    const rollOf = createIntelWarRoll(input.seed);
    assertField(input.field);
    const order: readonly SideId[] = [input.field.attacker, otherSide(input.field.attacker)];
    const copyUsage = (u: SchemeUsage = NO_USAGE): SchemeUsage => ({ used: u.used, spent: Array.isArray(u.spent) ? u.spent.slice() : u.spent });
    const usage: Record<SideId, SchemeUsage> = { ally: copyUsage(input.usage?.ally), foe: copyUsage(input.usage?.foe) };
    // 先把輸入全部檢查完，壞資料不會因為剛好沒擲到那一步而漏過
    requireStat('世界智力基本值', input.world.base);
    requireStat('世界智力中位數', input.world.median);
    for (const side of order) {
        assertUsage(usage[side].used, usage[side].spent);
        effectiveIntellect(input[side]);
        requireStat('情報', input[side].intel);
        assertCommand(side, commands[side]);
    }

    // 先定好雙方的計再開始判定；指令不合法就整輪不算，不留下算到一半的結果
    const plans: { side: SideId; scheme: SchemeId }[] = [];
    for (const side of order) {
        const wanted = commands[side].scheme;
        const { used, spent } = usage[side];
        if (wanted === 'none') continue;
        if (wanted === 'auto') {
            const scheme = planScheme(side, input.field, input[side].intel, used, spent, tuning, rollOf);
            if (scheme) plans.push({ side, scheme });
            continue;
        }
        const reason = schemeBlockOf(wanted, side, input.field, input[side].intel, used, spent, tuning);
        if (reason) return { status: 'rejected', side, reason };
        plans.push({ side, scheme: wanted });
    }

    const results: SchemeResult[] = [];
    for (const { side, scheme } of plans) {
        const target = otherSide(side);
        const got = attempt(side, scheme, usage[side].used, input, commands[target].response, tuning, rollOf);
        if (got === 'ask') return { status: 'awaiting-response', side: target, scheme, locked: plans.find((p) => p.side === target)?.scheme ?? 'none', results };
        results.push(got);
        usage[side] = nextUsage(usage[side], got, tuning);
    }
    return { status: 'resolved', tuningVersion: tuning.version, results, usage };
}

/** 比內容用：欄位順序不影響（暫停結果存進資料庫再讀出來，順序可能被重排） */
function canonical(value: unknown): string {
    return JSON.stringify(value, (_key, v) => (v && typeof v === 'object' && !Array.isArray(v)
        ? Object.keys(v).sort().reduce<Record<string, unknown>>((out, k) => { out[k] = (v as Record<string, unknown>)[k]; return out; }, {})
        : v));
}

/**
 * 補上玩家的答案續算。commands 用暫停時那一份；回傳的 commands 已填好答案，
 * 若接著換另一方要決定，拿它再答一次即可。
 */
export function answerIntelWar(
    input: IntelWarInput, commands: Readonly<Record<SideId, IntelWarCommand>>, paused: IntelWarAwaiting, response: CounterResponse,
    tuning: IntelWarTuning = loadIntelWarTuning(),
): { readonly commands: Readonly<Record<SideId, IntelWarCommand>>; readonly outcome: IntelWarOutcome } {
    if (response !== 'break' && response !== 'turn') throw new Error(`[IntelWar] 應對不合法：${String(response)}`);
    if (canonical(resolveIntelWar(input, commands, tuning)) !== canonical(paused)) throw new Error('[IntelWar] 和暫停前對不上，不能續算');
    const answered: Record<SideId, IntelWarCommand> = { ally: commands.ally, foe: commands.foe };
    answered[paused.side] = { scheme: paused.locked, response };
    return { commands: answered, outcome: resolveIntelWar(input, answered, tuning) };
}
