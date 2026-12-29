// @spec-source → 治理模式他國AI系統.md (doc_spec_0020) E-5 外交決策與邦交變動、E-6 交易比率、§G-1 事件文案；PROG-2-1770
/**
 * RivalProposals — 他國主動提出、等玩家回覆的求盟與商隊提議（純邏輯，不依賴 cc）。
 *
 * 暫定（可逆）：
 * - 規格沒寫商隊交易量；暫定 300 黃金換 600 糧草，比率照 E-6 的 2:1。
 * - 規格沒寫提議頻率；回覆後同一國 4 季內不再提議，避免條件成立時每季重複。
 * - 提議等到玩家回覆為止；開戰、結盟（求盟）或滅亡時自動取消。
 * - 拒絕求盟規格沒有邦交變動；拒絕商隊照 E-5 -5。
 *
 * Unity 對照：像存在世界狀態裡的待處理對話事件，UI 只負責顯示與回傳選擇。
 */
import tuningJson from '../../../resources/data/world-stage/alliance-treaty-tuning.json';
import { zhOnly, type ZhTr } from '../../shared/ZhTr';
import { hashText, mulberry32Next } from '../mission/MissionRng';
import { previewSearch } from './PreviewUrl';
import { applyRelationEvent } from './RivalAiDiplomacy';
import { nationDef, type NationState, type RivalProposal, type RivalWorld } from './RivalNations';
import { RULER_LINES } from './RivalRulerLines';

export const PROPOSAL_TUNING = Object.freeze({
    tradeGiveGold: 300,
    tradeAskFood: 600,
    cooldownSeasons: 4,
});

export interface PendingProposal {
    readonly nationId: string;
    readonly proposal: RivalProposal;
}

export interface ProposalResponse {
    readonly ok: boolean;
    readonly world: RivalWorld;
    readonly foodSpent: number;
    readonly goldGained: number;
    readonly message: string;
}

let diploLetterOverride: boolean | null = null;

/** 測試用；null＝照網址參數 */
export function setDiploLetterOverride(value: boolean | null): void {
    diploLetterOverride = value;
}

/** 外交拜帖錦囊來源（年終獎勵、使者來訪）預覽開關：預設關，預覽版網址加 ?diploLetter=1 開 */
export function diploLetterEnabled(): boolean {
    return diploLetterOverride ?? new URLSearchParams(previewSearch()).get('diploLetter') === '1';
}

export const DIPLO_LETTER_TUNING: Readonly<{ envoyChance: number }> = tuningJson.diplomacyLetter;
/** reward-config.json 的套件（內容 1 份錦囊） */
export const DIPLO_LETTER_BUNDLE_ID = 'BUNDLE_DIPLO_LETTER';

export function yearEndLetterKey(year: number): string {
    return `diploLetter:yearEnd:${year}`;
}

/** 這一年使者帶不帶拜帖：只看本局固定值與年份，讀檔重來結果相同 */
export function envoyBringsLetter(clanId: string, year: number, chance: number = DIPLO_LETTER_TUNING.envoyChance): boolean {
    return hashText(`diploLetter|${clanId}|${year}`) % 10000 < chance * 10000;
}

/**
 * 這一年使者在哪一季（1～4）送：只看本局固定值與年份，一年只有一季，所以上限不靠發放紀錄。
 * 那一季沒有使者上門就不送、也不順延：「今年送過沒」只有發放紀錄（僅留 200 筆）知道，順延可能多送。
 * 第一年開局就在第 1 季、沒有「進到第 1 季」的時點，只在 2～4 季裡挑。
 */
export function envoyLetterSeason(clanId: string, year: number): number {
    const roll = mulberry32Next(hashText(`diploLetterSeason|${clanId}|${year}`)).value;
    return year <= 1 ? 2 + Math.floor(roll * 3) : 1 + Math.floor(roll * 4);
}

/** 發放紀錄鍵（存於 rewardMeta.grants）：同一次發放不重領 */
export function envoyLetterKey(year: number): string {
    return `diploLetter:envoy:${year}`;
}

/** 本季有沒有新上門的使者（求盟或商隊；上季沒有提議、這季有了） */
export function hasNewEnvoy(before: RivalWorld, after: RivalWorld): boolean {
    return after.nations.some((n) => n.proposal && !before.nations.find((b) => b.id === n.id)?.proposal);
}

/** 第一個等待回覆的提議（依勢力順序）；外交畫面一次處理一件 */
export function pendingRivalProposal(world: RivalWorld): PendingProposal | null {
    for (const nation of world.nations) {
        if (nation.proposal && !nation.fallen) return { nationId: nation.id, proposal: nation.proposal };
    }
    return null;
}

/** 提議的敘述句（不含「同意 / 拒絕」）。君主台詞原樣帶入，不翻譯 */
export function formatRivalProposalBody(nationId: string, proposal: RivalProposal, tr: ZhTr = zhOnly): string {
    const name = nationDef(nationId)?.name ?? nationId;
    if (proposal.kind === 'TRADE') {
        return tr('ui.rival.proposal.trade', '{0} 商隊抵達：願以 {1} 黃金 換取 {2} 糧草。', name, String(proposal.giveGold), String(proposal.askFood));
    }
    const line = RULER_LINES[nationId]?.alliance;
    return line ? tr('ui.rival.proposal.envoy_line', '{0} 派遣使者求盟：『{1}』', name, line) : tr('ui.rival.proposal.envoy', '{0} 派遣使者求盟。', name);
}

/** G-1 AI 結盟提議與貿易提議；沒有外交台詞的君主省略台詞段 */
export function formatRivalProposal(nationId: string, proposal: RivalProposal, tr: ZhTr = zhOnly): string {
    const ask = proposal.kind === 'TRADE'
        ? tr('ui.rival.proposal.trade_ask', '同意 / 拒絕？')
        : tr('ui.rival.proposal.envoy_ask', '接受 / 拒絕？');
    return `${formatRivalProposalBody(nationId, proposal, tr)}${ask}`;
}

function settle(nation: NationState, season: number): NationState {
    const { proposal: _answered, ...rest } = nation;
    return { ...rest, proposalBlockedUntil: season + PROPOSAL_TUNING.cooldownSeasons };
}

export function respondToRivalProposal(world: RivalWorld, nationId: string, accept: boolean, playerFood: number, season: number): ProposalResponse {
    const nation = world.nations.find((n) => n.id === nationId);
    const proposal = nation?.proposal;
    const name = nationDef(nationId)?.name ?? nationId;
    const fail = (message: string): ProposalResponse => ({ ok: false, world, foodSpent: 0, goldGained: 0, message });
    if (!nation || nation.fallen || !proposal) return fail(`${name} 沒有等待回覆的提議`);
    const done = (next: NationState, message: string, foodSpent = 0, goldGained = 0): ProposalResponse => ({
        ok: true,
        world: { nations: world.nations.map((n) => (n.id === nationId ? next : n)) },
        foodSpent,
        goldGained,
        message,
    });
    const answered = settle(nation, season);

    if (proposal.kind === 'ALLIANCE') {
        // 使者上門也守盟友上限（自己求盟在 checkProposeAlliance 擋）
        if (accept && world.nations.filter((n) => n.allied).length >= tuningJson.maxAllies) return fail(`盟友已滿 ${tuningJson.maxAllies} 個`);
        return accept
            ? done({ ...answered, allied: true, atWar: false, relation: applyRelationEvent(nation.relation, 'ALLIANCE') }, `已與 ${name} 結盟`)
            : done(answered, `已婉拒 ${name} 的求盟`);
    }
    if (!accept) {
        return done({ ...answered, relation: applyRelationEvent(nation.relation, 'REFUSE_TRADE') }, `已拒絕 ${name} 的商隊`);
    }
    if (playerFood < proposal.askFood) return fail(`糧草不足（需要 ${proposal.askFood}）`);
    const resources = nation.resources && {
        ...nation.resources,
        gold: Math.max(0, nation.resources.gold - proposal.giveGold),
        food: nation.resources.food + proposal.askFood,
    };
    return done(
        { ...answered, relation: applyRelationEvent(nation.relation, 'TRADE'), ...(resources ? { resources } : {}) },
        `與 ${name} 交易：付出 ${proposal.askFood} 糧草，收到 ${proposal.giveGold} 黃金`,
        proposal.askFood,
        proposal.giveGold,
    );
}
