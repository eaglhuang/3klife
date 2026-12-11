// @spec-source → 外交盟軍援兵請援與諸侯派兵決策規格書 (doc_spec_1596) §5.10 盟友也會請玩家出兵、§8 台詞（PROG-2-11451）
/**
 * AllyAidAskHelp — 盟友請玩家出兵（雙向外交，純邏輯，不依賴 cc）。
 *
 * 暫定（可逆）：數值全在 world-stage/ally-askhelp-tuning.json 的 askHelp 段。
 * - 答應只做天下層結算：邦交加、扣少量糧草；不進戰鬥場景。
 * - 婉拒依盟友個性扣邦交；連續婉拒第 2 次起加重。
 * - 規格的「出兵／送物資／婉拒」三選一、「3 季不回應視同婉拒」尚未做，目前只有答應與婉拒。
 *
 * 接線（尚未接，等 RivalNations 解鎖，見 PR 說明）：RivalProposal 加 AskHelpProposal、
 * NationState 加 askHelpDeclines 並在存讀檔保留、RivalProposals 的回覆與 RivalPlayerEvents 的季結算呼叫本檔。
 *
 * Unity 對照：像一個獨立的外交事件系統，吃盟友狀態吐出提議與結算結果，UI 只顯示與回傳選擇。
 */
import askTuningJson from '../../../resources/data/world-stage/ally-askhelp-tuning.json';
import lordPersonalityJson from '../../../resources/data/world-stage/lord-personality.json';
import { clampRelation } from './RivalAiDiplomacy';

/** 盟友請援數值（ally-askhelp-tuning.json askHelp 段，暫定） */
export const ASK_HELP_TUNING = askTuningJson.askHelp;

/** 盟友請援文案鍵（四語系在 parts/ALLYAID.<語系>.json） */
export const ASK_HELP_KEYS = Object.freeze({
    ask: 'worldstage.allyaid.askhelp.ask',
    thanks: 'worldstage.allyaid.askhelp.thanks',
    declineHonor: 'worldstage.allyaid.askhelp.decline.honor',
    declineOther: 'worldstage.allyaid.askhelp.decline.other',
});

/** 文案查詢：由呼叫端提供（例如 i18n.t 的包裝），查不到時用內建繁中預設 */
export type AskHelpTextLookup = (key: string) => string | undefined;

/** 盟友請玩家出兵的提議；honor／caution 於提議時快照，婉拒扣分用 */
export interface AskHelpProposal {
    readonly kind: 'ASK_HELP';
    readonly enemyId: string;
    readonly honor: number;
    readonly caution: number;
}

/** 判斷請援所需的最小盟友狀態 */
export interface AskHelpNationView {
    readonly id: string;
    readonly allied: boolean;
    readonly relation: number;
    readonly fallen?: boolean;
}

/** 盟友個性三軸（lord-personality.json 的 nations.<id>.personality，0～100；缺漏取 50） */
export interface AskHelpTraits {
    readonly aggression: number;
    readonly honor: number;
    readonly caution: number;
}

const DEFAULT_TRAIT = 50;

export function askHelpTraitsOf(nationId: string): AskHelpTraits {
    const nations = lordPersonalityJson.nations as unknown as Readonly<Record<string, { personality?: Readonly<Record<string, number>> }>>;
    const personality = nations[nationId]?.personality ?? {};
    const pick = (axis: string): number => (typeof personality[axis] === 'number' ? personality[axis] : DEFAULT_TRAIT);
    return { aggression: pick('aggression'), honor: pick('honor'), caution: pick('caution') };
}

const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value));

/** 盟友本季有戰事時請援的機率：好戰者多求援、謹慎者少求援 */
export function askHelpChance(aggression: number, caution: number): number {
    const t = ASK_HELP_TUNING;
    return clamp(
        t.baseChance + ((aggression - 50) / 100) * t.aggressionWeight - ((caution - 50) / 100) * t.cautionWeight,
        t.chanceMin,
        t.chanceMax,
    );
}

/** 婉拒的邦交變化（負數）：重信最重；好戰但不重信、或謹慎者最輕；priorDeclines≥1（連續第 2 次起）再加重 */
export function askHelpRejectPenalty(honor: number, caution: number, priorDeclines: number): number {
    const r = ASK_HELP_TUNING.refuse;
    const base = honor >= r.honorHighMin
        ? r.honorHighPenalty
        : honor <= r.lowKeenHonorMax || caution >= r.lowKeenCautionMin
            ? r.lowKeenPenalty
            : r.normalPenalty;
    return base + (priorDeclines >= 1 ? r.repeatRefusalExtra : 0);
}

function lookupText(lookup: AskHelpTextLookup | undefined, key: string, fallback: string, params: Readonly<Record<string, string>> = {}): string {
    const raw = lookup?.(key);
    const template = raw && raw.trim() ? raw : fallback;
    return Object.entries(params).reduce((text, [name, value]) => text.split(`{${name}}`).join(value), template);
}

/** 婉拒時盟友的反應台詞（重信者與其他人不同） */
export function askHelpRefusalLine(honor: number, lookup?: AskHelpTextLookup): string {
    return honor >= ASK_HELP_TUNING.refuse.honorHighMin
        ? lookupText(lookup, ASK_HELP_KEYS.declineHonor, '說好同盟，怎麼見死不救……')
        : lookupText(lookup, ASK_HELP_KEYS.declineOther, '也行，下回我也……再說吧。');
}

/** 請援提議的文字（外交畫面與季結算通知共用） */
export function formatAskHelpText(lordName: string, enemyName: string, lookup?: AskHelpTextLookup): string {
    return lookupText(lookup, ASK_HELP_KEYS.ask, '{lord}來信：{enemy}打過來了，請派人支援。', { lord: lordName, enemy: enemyName });
}

/**
 * 盟友被打時的請援提議。條件：已結盟、未滅亡、邦交達 minRelation、allyWarOf 記有它的敵方（且不是自己）。
 * 通過條件後才擲一次 askHelpChance；沒有戰事資料時完全不擲骰。
 */
export function askHelpProposalFor(
    nation: AskHelpNationView,
    allyWarOf: Readonly<Record<string, string>>,
    random: () => number,
): AskHelpProposal | null {
    const enemyId = allyWarOf[nation.id];
    if (!nation.allied || nation.fallen || !enemyId || enemyId === nation.id || nation.relation < ASK_HELP_TUNING.minRelation) return null;
    const traits = askHelpTraitsOf(nation.id);
    if (random() >= askHelpChance(traits.aggression, traits.caution)) return null;
    return { kind: 'ASK_HELP', enemyId, honor: traits.honor, caution: traits.caution };
}

export interface AskHelpAnswerInput {
    readonly proposal: AskHelpProposal;
    /** 盟友目前邦交 */
    readonly relation: number;
    /** 盟友連續婉拒次數（答應後歸零） */
    readonly declines: number;
    readonly accept: boolean;
    readonly playerFood: number;
    readonly lordName: string;
    readonly lookup?: AskHelpTextLookup;
}

export interface AskHelpAnswerResult {
    readonly ok: boolean;
    readonly relation: number;
    readonly declines: number;
    readonly foodSpent: number;
    readonly message: string;
}

/** 玩家回覆請援：答應只做天下層結算（邦交加、扣糧草）；婉拒扣邦交並累計連續次數。糧草不足時失敗、狀態不變 */
export function answerAskHelp(input: AskHelpAnswerInput): AskHelpAnswerResult {
    const { proposal, relation, declines, lordName, lookup } = input;
    if (!input.accept) {
        const penalty = askHelpRejectPenalty(proposal.honor, proposal.caution, declines);
        return {
            ok: true,
            relation: clampRelation(relation + penalty),
            declines: declines + 1,
            foodSpent: 0,
            message: `已婉拒 ${lordName} 的求援：${askHelpRefusalLine(proposal.honor, lookup)}`,
        };
    }
    const cost = ASK_HELP_TUNING.acceptFoodCost;
    if (input.playerFood < cost) {
        return { ok: false, relation, declines, foodSpent: 0, message: `糧草不足（需要 ${cost}）` };
    }
    const thanks = lookupText(lookup, ASK_HELP_KEYS.thanks, '這份情我記下了。');
    return {
        ok: true,
        relation: clampRelation(relation + ASK_HELP_TUNING.acceptRelationGain),
        declines: 0,
        foodSpent: cost,
        message: `${thanks}（${lordName} 收到援助：付出 ${cost} 糧草，邦交上升）`,
    };
}
