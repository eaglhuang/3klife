// @spec-source → 外交盟軍援兵請援與諸侯派兵決策規格書（doc_spec_1596）§5.2 兩難事件；PROG-2-11450（原誤用 11419，已改號；11419 為 #3686 盟軍規格所用）
/**
 * AllyDilemma — 盟友與本場敵方也有盟約時的「兩難事件」（純邏輯，不依賴 cc）。
 *
 * 盟友不直接拒絕，而是依個性（honor／greed／cunning／caution）與兩邊邦交決定：
 *   - help_player：幫玩家 → 呼叫端照常走 AllyAidDecision 的答應擲骰，並加 aidAcceptBonus
 *   - help_enemy ：幫敵方 → 拒絕（dilemma_help_enemy），可能附回信勸和（不扣邦交）
 *   - neutral    ：兩邊都不幫 → 拒絕（neutral_stance）
 * 同時回傳兩邊邦交增減（relationDeltas），由 applyDilemmaRelations 套用並夾取。
 *
 * 擲骰種子 = battleId + 盟友 + 敵方（同一場同一組結果不變，讀檔重擲不會變）。
 * 數值在 ally-dilemma-tuning.json，台詞 key 在 ally-dilemma-strings.json。
 *
 * Unity 對照：像一個有種子的決策表，輸入是資料、輸出是結果代碼與演出 key，UI 只讀。
 */
import { makeRng } from '../life/LifeSeedRng';
import { clampRelation } from './RivalAiDiplomacy';
import tuningJson from '../../../resources/data/world-stage/ally-dilemma-tuning.json';

export type DilemmaStance = 'help_player' | 'help_enemy' | 'neutral';

/** 七軸個性（0～100）；未給或未知視為 50（中性，不加不減） */
export interface DilemmaAxes {
    readonly aggression?: number;
    readonly ambition?: number;
    readonly greed?: number;
    readonly honor?: number;
    readonly cunning?: number;
    readonly charm?: number;
    readonly caution?: number;
}

export interface AllyDilemmaTuning {
    readonly tilt: {
        readonly relationWeight: number;
        readonly honorWeight: number;
        readonly greedWeight: number;
        readonly cunningWeight: number;
    };
    readonly pHelpPlayerMin: number;
    readonly pHelpPlayerMax: number;
    readonly neutralChance: { readonly base: number; readonly cautionWeight: number; readonly min: number; readonly max: number };
    readonly aidAcceptBonus: number;
    readonly peaceLetterChance: number;
    readonly relationDeltas: Readonly<Record<DilemmaStance, { readonly allyToPlayer: number; readonly allyToEnemy: number }>>;
    readonly honorBetrayal: { readonly honorThreshold: number; readonly allyToPlayerOnHelpEnemy: number };
}

export const ALLY_DILEMMA_TUNING: AllyDilemmaTuning = tuningJson as AllyDilemmaTuning;

export interface AllyDilemmaInput {
    readonly battleId: string;
    readonly allyNationId: string;
    readonly enemyNationId: string;
    readonly axes: DilemmaAxes;
    /** 盟友對玩家的邦交（-100..100） */
    readonly relationToPlayer: number;
    /** 盟友對本場敵方的邦交（-100..100） */
    readonly relationToEnemy: number;
    /** 我方是否為先被宣戰的一方（重信者站被欺負的一方） */
    readonly playerWasDeclaredOn: boolean;
    /** 敵方是否送過禮給盟友（貪財者會偏向送禮的一方） */
    readonly enemyGiftedAlly: boolean;
    /** 我方兵力／綜合實力是否較強（詭計者押強者） */
    readonly playerStronger: boolean;
    readonly tuning?: AllyDilemmaTuning;
}

export type DilemmaReasonCode = 'dilemma_help_enemy' | 'neutral_stance';

export interface AllyDilemmaResult {
    readonly stance: DilemmaStance;
    readonly tilt: number;
    readonly pHelpPlayer: number;
    readonly neutralChance: number;
    /** 拒絕時的理由代碼；help_player 為 null（交給 AllyAidDecision 的答應擲骰） */
    readonly reasonCode: DilemmaReasonCode | null;
    /** true 時呼叫端要接著跑 AllyAidDecision 的 rollAidResponse */
    readonly proceedToAidRoll: boolean;
    /** 傳給 rollAidResponse 的額外答應機率加成（只有 help_player 才有，否則 0） */
    readonly aidAcceptBonus: number;
    /** 幫敵方時是否附「回信勸和」（不扣邦交） */
    readonly peaceLetter: boolean;
    /** 台詞 key：為難獨白、決定台詞；peaceKey 只在 peaceLetter 為 true 時有 */
    readonly lines: { readonly tornKey: string; readonly stanceKey: string; readonly peaceKey: string | null };
    /** 兩邊邦交增減（未夾取），用 applyDilemmaRelations 套用 */
    readonly relationDeltas: { readonly allyToPlayer: number; readonly allyToEnemy: number };
}

const DEFAULT_AXIS = 50;

function axis(axes: DilemmaAxes, key: keyof DilemmaAxes): number {
    const v = axes[key];
    return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : DEFAULT_AXIS;
}

function clamp01(v: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, v));
}

/** 傾向值 tilt（正值偏向玩家）；公式見 doc_spec_1596 §5.2 */
export function dilemmaTilt(input: AllyDilemmaInput, tuning: AllyDilemmaTuning = ALLY_DILEMMA_TUNING): number {
    const t = tuning.tilt;
    const honor = axis(input.axes, 'honor');
    const greed = axis(input.axes, 'greed');
    const cunning = axis(input.axes, 'cunning');
    const relationDiff = (input.relationToPlayer - input.relationToEnemy) / 100;
    return t.relationWeight * relationDiff
        + t.honorWeight * ((honor - 50) / 100) * (input.playerWasDeclaredOn ? 1 : -1)
        + t.greedWeight * ((greed - 50) / 100) * (input.enemyGiftedAlly ? -1 : 0)
        + t.cunningWeight * ((cunning - 50) / 100) * (input.playerStronger ? 1 : -1);
}

/** 兩邊都不幫的機率：謹慎者更常置身事外（只看 caution） */
export function dilemmaNeutralChance(axes: DilemmaAxes, tuning: AllyDilemmaTuning = ALLY_DILEMMA_TUNING): number {
    const n = tuning.neutralChance;
    const raw = n.base + ((axis(axes, 'caution') - 50) / 100) * n.cautionWeight;
    return clamp01(raw, n.min, n.max);
}

/**
 * 決定兩難事件結果。
 * 擲骰順序固定：先擲「兩邊都不幫」，再擲「幫哪邊」（pHelpPlayer 只在非中立時生效），
 * 再擲「回信勸和」與台詞變體。同種子同結果。
 */
export function resolveAllyDilemma(input: AllyDilemmaInput): AllyDilemmaResult {
    const tuning = input.tuning ?? ALLY_DILEMMA_TUNING;
    const tilt = dilemmaTilt(input, tuning);
    const pHelpPlayer = clamp01(0.5 + tilt, tuning.pHelpPlayerMin, tuning.pHelpPlayerMax);
    const neutralChance = dilemmaNeutralChance(input.axes, tuning);

    const rng = makeRng(['dilemma', input.battleId, input.allyNationId, input.enemyNationId].join('|'));
    const rollNeutral = rng();
    const rollSide = rng();
    const rollPeace = rng();
    const variant: 1 | 2 = rng() < 0.5 ? 1 : 2;

    let stance: DilemmaStance;
    if (rollNeutral < neutralChance) stance = 'neutral';
    else stance = rollSide < pHelpPlayer ? 'help_player' : 'help_enemy';

    const honorBetrayal = stance === 'help_enemy' && axis(input.axes, 'honor') >= tuning.honorBetrayal.honorThreshold;
    const base = tuning.relationDeltas[stance];
    const allyToPlayer = honorBetrayal ? tuning.honorBetrayal.allyToPlayerOnHelpEnemy : base.allyToPlayer;

    const peaceLetter = stance === 'help_enemy' && rollPeace < tuning.peaceLetterChance;
    const reasonCode: DilemmaReasonCode | null = stance === 'help_enemy'
        ? 'dilemma_help_enemy'
        : stance === 'neutral' ? 'neutral_stance' : null;

    return {
        stance,
        tilt,
        pHelpPlayer,
        neutralChance,
        reasonCode,
        proceedToAidRoll: stance === 'help_player',
        aidAcceptBonus: stance === 'help_player' ? tuning.aidAcceptBonus : 0,
        peaceLetter,
        lines: {
            tornKey: `worldstage.allyaid.dilemma.torn.${variant}`,
            stanceKey: `worldstage.allyaid.dilemma.${stance}.${variant}`,
            peaceKey: peaceLetter ? `worldstage.allyaid.dilemma.peace_letter.${variant}` : null,
        },
        relationDeltas: { allyToPlayer, allyToEnemy: base.allyToEnemy },
    };
}

/** 套用兩邊邦交增減，統一走 clampRelation 夾取（不另寫夾取） */
export function applyDilemmaRelations(
    relationToPlayer: number,
    relationToEnemy: number,
    result: AllyDilemmaResult,
): { readonly relationToPlayer: number; readonly relationToEnemy: number } {
    return {
        relationToPlayer: clampRelation(relationToPlayer + result.relationDeltas.allyToPlayer),
        relationToEnemy: clampRelation(relationToEnemy + result.relationDeltas.allyToEnemy),
    };
}
