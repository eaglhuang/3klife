// @spec-source → doc_spec_1596 §5.12 結盟流程、永久、上限 3（12/09 裁決；數值暫定）
/**
 * AllianceTreaty — 玩家結盟與毀約的純邏輯（不依賴 cc，不改 RivalNations）。
 *
 * - 結盟門檻：邦交 ≥ allianceMinRelation 才能提出；對方依個性擲骰，pAccept 夾在 [pAcceptMin, pAcceptMax]。
 * - 結盟永久，沒有到期欄位；玩家最多 maxAllies 個盟友，滿了不能再提。
 * - 被拒：proposalBlockedUntil = 季 + refuseBlockSeasons（沿用既有欄位），邦交不扣。
 * - 毀約（玩家主動）：被毀約者邦交 + betrayRelationDelta、解盟；名聲經回呼傳出（不在這裡存名聲）；
 *   全天下其他勢力邦交依各自 honor 扣分；與被背叛者友好者 ×betrayedFriendMult；與被背叛者敵對者降為 enemyWorldDelta；
 *   同一國 rejoinBlockSeasons 季內不可重結。
 *
 * 數值在 assets/resources/data/world-stage/alliance-treaty-tuning.json（暫定）。
 * 不寫存檔、不接畫面；呼叫端負責把回傳的 world 寫回狀態。
 */
import tuningJson from '../../../../resources/data/world-stage/alliance-treaty-tuning.json';

export interface AllianceTreatyTuning {
    readonly schemaVersion: number;
    readonly allianceMinRelation: number;
    readonly allianceRelationGain: number;
    readonly maxAllies: number;
    readonly pAcceptBase: number;
    readonly pAcceptMin: number;
    readonly pAcceptMax: number;
    readonly relationWeight: number;
    readonly honorWeight: number;
    readonly commonEnemyTerm: number;
    readonly ambitionWeight: number;
    readonly cautionWeight: number;
    readonly fullAlliesPenalty: number;
    readonly refuseBlockSeasons: number;
    readonly rejoinBlockSeasons: number;
    readonly betrayRelationDelta: number;
    readonly betrayRenown: number;
    readonly worldRelationBase: number;
    readonly worldRelationHonorScale: number;
    readonly worldRelationMin: number;
    readonly worldRelationMax: number;
    readonly betrayedFriendMult: number;
    readonly friendlyRelationMin: number;
    readonly enemyRelationMax: number;
    readonly enemyWorldDelta: number;
}

export function allianceTreatyTuning(): AllianceTreatyTuning {
    return tuningJson as AllianceTreatyTuning;
}

/** 個性值缺漏時的中性值 */
const NEUTRAL_TRAIT = 50;
const RELATION_MIN = -100;
const RELATION_MAX = 100;

export interface TreatyPersonality {
    readonly honor?: number;
    readonly ambition?: number;
    readonly caution?: number;
}

export interface TreatyNation extends TreatyPersonality {
    readonly id: string;
    readonly relation: number;
    readonly allied: boolean;
    readonly atWar: boolean;
    readonly fallen?: boolean;
    /** 拒絕任何結盟（原 RivalNations 的 WARLORD／RAIDER 規則，由呼叫端依勢力性格設定） */
    readonly refusesAlliance?: boolean;
    /** 國力（與玩家比較用；缺漏視為 0） */
    readonly power?: number;
    /** 對方自己已有的盟約數（缺漏視為 0） */
    readonly allyCount?: number;
    /** 到這一季之前不再提議（沿用 RivalNations 的 proposalBlockedUntil 語意） */
    readonly proposalBlockedUntil?: number;
    /** 到這一季之前不可重新結盟（毀約後 rejoinBlockSeasons 季） */
    readonly rejoinBlockedUntil?: number;
}

export interface TreatyWorld {
    readonly nations: readonly TreatyNation[];
}

export interface TreatyContext {
    readonly season: number;
    readonly playerPower: number;
    /** 與玩家有共同敵人時為真（缺漏視為 false） */
    readonly hasCommonEnemy?: (nationId: string) => boolean;
    /** 勢力與勢力之間的邦交（資料不足回 undefined，毀約時只套用基本扣分） */
    readonly relationBetween?: (a: string, b: string) => number | undefined;
}

export interface TreatyCallbacks {
    /** 名聲變動回呼（名聲系統由另一位同事實作；這裡只傳出 delta） */
    readonly onRenownChange?: (delta: number, reason: 'BETRAY_ALLIANCE') => void;
}

/** 邏輯回傳的拒絕原因代碼；畫面文字用 TREATY_REASON_I18N_KEY 查 i18n */
export type TreatyReason =
    | 'UNKNOWN_NATION'
    | 'ALREADY_ALLIED'
    | 'REFUSES_ALLIANCE'
    | 'FALLEN'
    | 'AT_WAR'
    | 'RELATION_TOO_LOW'
    | 'ALLIANCE_FULL'
    | 'PROPOSAL_BLOCKED'
    | 'REJOIN_BLOCKED'
    | 'NOT_ALLIED';

export const TREATY_REASON_I18N_KEY: Readonly<Record<TreatyReason, string>> = Object.freeze({
    UNKNOWN_NATION: 'TREATY.reason.UNKNOWN_NATION',
    ALREADY_ALLIED: 'TREATY.reason.ALREADY_ALLIED',
    REFUSES_ALLIANCE: 'TREATY.reason.REFUSES_ALLIANCE',
    FALLEN: 'TREATY.reason.FALLEN',
    AT_WAR: 'TREATY.reason.AT_WAR',
    RELATION_TOO_LOW: 'TREATY.reason.RELATION_TOO_LOW',
    ALLIANCE_FULL: 'TREATY.reason.ALLIANCE_FULL',
    PROPOSAL_BLOCKED: 'TREATY.reason.PROPOSAL_BLOCKED',
    REJOIN_BLOCKED: 'TREATY.reason.REJOIN_BLOCKED',
    NOT_ALLIED: 'TREATY.reason.NOT_ALLIED',
});

export type TreatyCheck = { readonly ok: true } | { readonly ok: false; readonly reason: TreatyReason };

export interface ProposeResult {
    readonly ok: boolean;
    readonly reason?: TreatyReason;
    /** 擲骰前算出的答應機率（ok 為假時不存在） */
    readonly pAccept?: number;
    readonly accepted?: boolean;
    readonly world: TreatyWorld;
}

export interface BetrayResult {
    readonly ok: boolean;
    readonly reason?: TreatyReason;
    readonly world: TreatyWorld;
    /** 其他勢力實際套用的邦交變動（id → delta） */
    readonly worldDeltas: Readonly<Record<string, number>>;
    readonly renownDelta: number;
}

const clampRelation = (value: number): number =>
    Math.max(RELATION_MIN, Math.min(RELATION_MAX, Math.round(value)));

const clamp01Range = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

function traitOf(value: number | undefined): number {
    return Number.isFinite(value) ? (value as number) : NEUTRAL_TRAIT;
}

function findNation(world: TreatyWorld, id: string): TreatyNation | undefined {
    return world.nations.find((n) => n.id === id);
}

function updateNation(world: TreatyWorld, id: string, fn: (n: TreatyNation) => TreatyNation): TreatyWorld {
    return { nations: world.nations.map((n) => (n.id === id ? fn(n) : n)) };
}

/** 玩家目前的盟友數 */
export function playerAllyCount(world: TreatyWorld): number {
    return world.nations.filter((n) => n.allied).length;
}

/**
 * 對方答應結盟的機率（規格 §5.12 公式）。
 * playerStronger：玩家國力高於對方時，野心項為正；否則為負。
 */
export function allianceAcceptChance(
    input: {
        readonly relation: number;
        readonly honor?: number;
        readonly ambition?: number;
        readonly caution?: number;
        readonly commonEnemy: boolean;
        readonly playerStronger: boolean;
        readonly nationAllyCount: number;
    },
    tuning: AllianceTreatyTuning = allianceTreatyTuning(),
): number {
    const honor = traitOf(input.honor);
    const ambition = traitOf(input.ambition);
    const caution = traitOf(input.caution);
    const raw =
        tuning.pAcceptBase +
        ((input.relation - tuning.allianceMinRelation) / 100) * tuning.relationWeight +
        ((honor - NEUTRAL_TRAIT) / 100) * tuning.honorWeight +
        (input.commonEnemy ? tuning.commonEnemyTerm : 0) +
        ((ambition - NEUTRAL_TRAIT) / 100) * tuning.ambitionWeight * (input.playerStronger ? 1 : -1) -
        ((caution - NEUTRAL_TRAIT) / 100) * tuning.cautionWeight -
        (input.nationAllyCount >= tuning.maxAllies ? tuning.fullAlliesPenalty : 0);
    return clamp01Range(raw, tuning.pAcceptMin, tuning.pAcceptMax);
}

/** 能不能提出結盟（不擲骰）；按鈕灰掉時看 reason */
export function checkProposeAlliance(
    world: TreatyWorld,
    id: string,
    ctx: TreatyContext,
    tuning: AllianceTreatyTuning = allianceTreatyTuning(),
): TreatyCheck {
    const nation = findNation(world, id);
    if (!nation) return { ok: false, reason: 'UNKNOWN_NATION' };
    if (nation.allied) return { ok: false, reason: 'ALREADY_ALLIED' };
    if (nation.refusesAlliance) return { ok: false, reason: 'REFUSES_ALLIANCE' };
    if (nation.fallen) return { ok: false, reason: 'FALLEN' };
    if (nation.atWar) return { ok: false, reason: 'AT_WAR' };
    if (nation.relation < tuning.allianceMinRelation) return { ok: false, reason: 'RELATION_TOO_LOW' };
    if (playerAllyCount(world) >= tuning.maxAllies) return { ok: false, reason: 'ALLIANCE_FULL' };
    if (ctx.season < (nation.proposalBlockedUntil ?? -Infinity)) return { ok: false, reason: 'PROPOSAL_BLOCKED' };
    if (ctx.season < (nation.rejoinBlockedUntil ?? -Infinity)) return { ok: false, reason: 'REJOIN_BLOCKED' };
    return { ok: true };
}

/**
 * 提出結盟並擲骰。rng 由呼叫端注入（回傳 [0,1)）；擲中（rng() < pAccept）即答應。
 * 被拒：proposalBlockedUntil = 季 + refuseBlockSeasons，邦交不變。
 * 答應：allied = true，邦交 + allianceRelationGain，不設到期欄位。
 */
export function proposeAlliance(
    world: TreatyWorld,
    id: string,
    ctx: TreatyContext,
    rng: () => number,
    tuning: AllianceTreatyTuning = allianceTreatyTuning(),
): ProposeResult {
    const check = checkProposeAlliance(world, id, ctx, tuning);
    if (!check.ok) return { ok: false, reason: check.reason, world };

    const nation = findNation(world, id) as TreatyNation;
    const pAccept = allianceAcceptChance(
        {
            relation: nation.relation,
            honor: nation.honor,
            ambition: nation.ambition,
            caution: nation.caution,
            commonEnemy: ctx.hasCommonEnemy?.(id) ?? false,
            playerStronger: ctx.playerPower > (nation.power ?? 0),
            nationAllyCount: nation.allyCount ?? 0,
        },
        tuning,
    );
    const accepted = rng() < pAccept;
    const next = accepted
        ? updateNation(world, id, (n) => ({
              ...n,
              allied: true,
              relation: clampRelation(n.relation + tuning.allianceRelationGain),
          }))
        : updateNation(world, id, (n) => ({
              ...n,
              proposalBlockedUntil: ctx.season + tuning.refuseBlockSeasons,
          }));
    return { ok: true, pAccept, accepted, world: next };
}

/**
 * 毀約（玩家主動）。名聲不在這裡存，只經 callbacks.onRenownChange 傳出。
 * 其他勢力扣分：base = clamp(round(worldRelationBase + (honor−50)/100×scale), min, max)，
 * 與被背叛者友好（邦交 ≥ friendlyRelationMin）→ −round(base × betrayedFriendMult)；
 * 與被背叛者敵對（邦交 ≤ enemyRelationMax）→ enemyWorldDelta；
 * 勢力間邦交不明 → 只套 base。
 */
export function betrayAlliance(
    world: TreatyWorld,
    id: string,
    ctx: TreatyContext,
    callbacks: TreatyCallbacks = {},
    tuning: AllianceTreatyTuning = allianceTreatyTuning(),
): BetrayResult {
    const victim = findNation(world, id);
    if (!victim) return { ok: false, reason: 'UNKNOWN_NATION', world, worldDeltas: {}, renownDelta: 0 };
    if (!victim.allied) return { ok: false, reason: 'NOT_ALLIED', world, worldDeltas: {}, renownDelta: 0 };

    const worldDeltas: Record<string, number> = {};
    for (const other of world.nations) {
        if (other.id === id || other.fallen) continue;
        const honor = traitOf(other.honor);
        const base = clamp01Range(
            Math.round(tuning.worldRelationBase + ((honor - NEUTRAL_TRAIT) / 100) * tuning.worldRelationHonorScale),
            tuning.worldRelationMin,
            tuning.worldRelationMax,
        );
        const toVictim = ctx.relationBetween?.(other.id, id);
        let delta = -base;
        if (toVictim !== undefined) {
            if (toVictim <= tuning.enemyRelationMax) {
                delta = tuning.enemyWorldDelta;
            } else if (toVictim >= tuning.friendlyRelationMin) {
                delta = -Math.round(base * tuning.betrayedFriendMult);
            }
        }
        worldDeltas[other.id] = delta;
    }

    let next = updateNation(world, id, (n) => ({
        ...n,
        allied: false,
        relation: clampRelation(n.relation + tuning.betrayRelationDelta),
        rejoinBlockedUntil: ctx.season + tuning.rejoinBlockSeasons,
    }));
    for (const [otherId, delta] of Object.entries(worldDeltas)) {
        next = updateNation(next, otherId, (n) => ({ ...n, relation: clampRelation(n.relation + delta) }));
    }

    callbacks.onRenownChange?.(tuning.betrayRenown, 'BETRAY_ALLIANCE');
    return { ok: true, world: next, worldDeltas, renownDelta: tuning.betrayRenown };
}
