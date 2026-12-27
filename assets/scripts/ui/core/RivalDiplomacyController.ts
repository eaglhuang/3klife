// @spec-source → 治理模式他國AI系統 E-5 外交、E-12 玩家互動（doc_spec_0020）；PROG-2-1088
/**
 * RivalDiplomacyController — 大廳「外交／出征」畫面的流程（純邏輯，不依賴 cc）
 *
 * 職責：
 *   - 左側 8 個勢力按鈕（btnNation0..7）切換選取，右側顯示邦交、兵力、領地
 *   - 送禮／結盟／宣戰／出征 → 呼叫 RivalNations 規則，結果寫回 GameSession
 *   - 出征直接自動模擬，結算句子顯示在 resultLabel
 *
 * 規則（邦交門檻、勝負公式）全在 RivalNations，這裡不重算。
 */
import { zhOnly, type ZhTr } from '../../shared/ZhTr';
import {
    GIFT_GOLD_COST, NATION_DEFS, RELATION_TIER_LABEL,
    autoResolveBattle, declareWar, fromTreatyWorld, nationDef, relationTier, sendGift, toTreatyWorld,
    type AutoBattleResult, type BattleGeneral, type RivalWorld,
} from '../../core/systems/RivalNations';
import { formatRivalProposal, pendingRivalProposal } from '../../core/systems/RivalProposals';
import { allianceTreatyTuning, proposeAlliance, type TreatyReason } from '../../core/systems/diplomacy/AllianceTreaty';
import { campaignLimitText, campaignSortiesLeft, campaignSortiesPerSeason, recordCampaignSortie } from '../../core/systems/RivalCampaignQuota';
import { formatAllianceFormed } from '../../core/systems/RivalRulerLines';

export interface RivalDiplomacyFlowView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export interface RivalDiplomacyDeps {
    world: () => RivalWorld;
    setWorld: (world: RivalWorld) => Promise<void>;
    /** 出征陣容（GameSession.rivalBattleSquad） */
    squad: () => readonly BattleGeneral[];
    gold: () => number;
    spendGold: (amount: number) => boolean;
    grantGold: (amount: number) => void;
    random: () => number;
    /** 目前季序（totalSeasonsElapsed），結盟被拒後的冷卻用；未傳則不套用時間冷卻 */
    season?: () => number;
    /** 翻譯函式（key, 備援, 參數）；未傳則顯示繁中備援 */
    text?: (key: string, fallback: string, ...args: (string | number)[]) => string;
    /** 玩家國力，影響對方答應結盟的機率 */
    playerPower?: () => number;
    /** 君主 id → 中文名（找不到就顯示 id） */
    leaderName?: (generalId: string) => string | undefined;
    /** 出征結算留離線戰鬥快照（GameSession.recordRivalCampaign，PROG-2-1189）；在 setWorld 存檔前呼叫 */
    /** 宣戰成功後通知（配偶母國牽掛：心情／忠誠下降並擋出征，Q-SP2；GameSession.beginHomeWar） */
    onWarDeclared?: (nationId: string) => void;
    recordBattle?: (squad: readonly BattleGeneral[], nationId: string, battle: AutoBattleResult) => void;
    /** 結盟或宣戰成功後推入季事件總線（GameSession.recordRivalDiplomacy，PROG-2-10480） */
    recordDiplomacy?: (kind: 'alliance' | 'war', nationId: string, message: string) => void;
    /** 回覆他國提議（GameSession.respondRivalProposal，PROG-2-1770） */
    respondProposal?: (nationId: string, accept: boolean) => Promise<{ readonly message: string }>;
}

/** 外交畫面目前只有 8 個勢力按鈕（rival-diplomacy-main.json）；2026-12-09 新增的六位諸侯待畫面擴成兩欄後再放進來（另開畫面卡） */
export const RIVAL_NATION_SLOTS = Math.min(NATION_DEFS.length, 8);
const UI_NATION_DEFS = NATION_DEFS.slice(0, RIVAL_NATION_SLOTS);

/** 季序未傳入時的替代值：時間冷卻不成立（避免季序卡在 0 永久封死結盟） */
const UNKNOWN_SEASON = Number.NEGATIVE_INFINITY;

/** 結盟被擋時的文案（原 proposeAlliance 的文字沿用） */
function allianceBlockedMessage(reason: TreatyReason, name: string, relation: number, tr: ZhTr): string {
    const tuning = allianceTreatyTuning();
    switch (reason) {
        case 'UNKNOWN_NATION': return tr('ui.rival.alliance.unknown_nation', '找不到勢力 {0}', name);
        case 'ALREADY_ALLIED': return tr('ui.rival.alliance.already_allied', '已與 {0} 結盟', name);
        case 'REFUSES_ALLIANCE': return tr('ui.rival.alliance.refuses', '{0} 不與任何人結盟', name);
        case 'FALLEN': return tr('ui.rival.alliance.fallen', '{0} 已滅亡，無法結盟', name);
        case 'AT_WAR': return tr('ui.rival.alliance.at_war', '正與 {0} 交戰，無法結盟', name);
        case 'RELATION_TOO_LOW': return tr('ui.rival.alliance.relation_low', '邦交需達 {0} 才能結盟（目前 {1}）', String(tuning.allianceMinRelation), String(relation));
        case 'ALLIANCE_FULL': return tr('ui.rival.alliance.full', '盟友已滿 {0} 個，無法再結盟', String(tuning.maxAllies));
        case 'PROPOSAL_BLOCKED': return tr('ui.rival.alliance.proposal_blocked', '{0} 近期不願再議結盟', name);
        case 'REJOIN_BLOCKED': return tr('ui.rival.alliance.rejoin_blocked', '{0} 曾遭毀約，暫不願重新結盟', name);
        case 'NOT_ALLIED': return tr('ui.rival.alliance.not_allied', '{0} 並未結盟', name);
    }
}

export class RivalDiplomacyController {
    private _index = 0;
    private _lines: string[] = [];

    public constructor(private readonly _deps: RivalDiplomacyDeps) {
        this._lines = [this._tr('ui.rival.intro', '選一個勢力，送禮拉近邦交、結盟，或直接出征。')];
    }

    private readonly _tr: ZhTr = (key, zhTW, ...args) => this._deps.text ? this._deps.text(key, zhTW, ...args) : zhOnly(key, zhTW, ...args);

    public get selectedId(): string {
        return UI_NATION_DEFS[this._index].id;
    }

    public select(index: number): void {
        if (index >= 0 && index < RIVAL_NATION_SLOTS) this._index = index;
    }

    public async gift(): Promise<void> {
        const gold = this._deps.gold();
        const result = sendGift(this._deps.world(), this.selectedId, gold);
        if (result.ok && !this._deps.spendGold(result.goldSpent)) {
            this._lines = [this._tr('ui.rival.gift.no_gold', '黃金不足（需要 {0}）', String(GIFT_GOLD_COST))];
            return;
        }
        if (result.ok) await this._deps.setWorld(result.world);
        this._lines = [result.message];
    }

    public async alliance(): Promise<void> {
        const id = this.selectedId;
        const world = this._deps.world();
        const name = nationDef(id)?.name ?? id;
        const result = proposeAlliance(
            toTreatyWorld(world),
            id,
            { season: this._deps.season?.() ?? UNKNOWN_SEASON, playerPower: this._deps.playerPower?.() ?? 0 },
            this._deps.random,
        );
        if (!result.ok) {
            this._lines = [allianceBlockedMessage(result.reason ?? 'UNKNOWN_NATION', name, world.nations.find((n) => n.id === id)?.relation ?? 0, this._tr)];
            return;
        }
        if (result.accepted) {
            const message = formatAllianceFormed(id, name);
            this._deps.recordDiplomacy?.('alliance', id, message);
            await this._deps.setWorld(fromTreatyWorld(world, result.world));
            this._lines = [message];
            return;
        }
        // 被拒：邦交不扣，但記下冷卻（proposalBlockedUntil）
        await this._deps.setWorld(fromTreatyWorld(world, result.world));
        this._lines = [this._tr('ui.rival.alliance.refused', '{0} 婉拒結盟，{1} 季內不再提議', name, String(allianceTreatyTuning().refuseBlockSeasons))];
    }

    public async war(): Promise<void> {
        const result = declareWar(this._deps.world(), this.selectedId);
        if (result.ok) {
            this._deps.onWarDeclared?.(this.selectedId);
            this._deps.recordDiplomacy?.('war', this.selectedId, result.message);
            await this._deps.setWorld(result.world);
        }
        this._lines = [result.message];
    }

    /** 這一季還能征伐幾次；沒傳季序（舊呼叫端、測試）＝不限制 */
    public sortiesLeft(): number | null {
        const season = this._deps.season?.();
        return season === undefined ? null : campaignSortiesLeft(this._deps.world(), season);
    }

    public async campaign(): Promise<void> {
        if (this.sortiesLeft() === 0) {
            this._lines = [campaignLimitText(campaignSortiesPerSeason(), this._deps.text)];
            return;
        }
        const squad = this._deps.squad();
        const first = autoResolveBattle(this._deps.world(), this.selectedId, squad, this._deps.random);
        const season = this._deps.season?.();
        // 開戰才算一次（走到這裡就是開戰）；取消、被擋都不會記
        const battle = season === undefined ? first : { ...first, world: recordCampaignSortie(first.world, this.selectedId, season) };
        if (battle.goldReward > 0) this._deps.grantGold(battle.goldReward);
        this._deps.recordBattle?.(squad, this.selectedId, battle);
        await this._deps.setWorld(battle.world);
        this._lines = [this._tr('ui.rival.campaign.header', '【出征結算】'), ...battle.lines];
    }

    /** 回覆目前顯示的他國提議 */
    public async respondProposal(accept: boolean): Promise<void> {
        const pending = pendingRivalProposal(this._deps.world());
        if (!pending || !this._deps.respondProposal) return;
        const result = await this._deps.respondProposal(pending.nationId, accept);
        this._lines = [result.message];
    }

    /** 各勢力君主武將 id（依按鈕順序），供列表畫小頭像 */
    public leaderIds(): string[] {
        return UI_NATION_DEFS.map((def) => def.leaderId);
    }

    public getFlowView(): RivalDiplomacyFlowView {
        const world = this._deps.world();
        const texts: Record<string, string> = {};
        const enabled: Record<string, boolean> = {};
        UI_NATION_DEFS.forEach((def, i) => {
            const state = world.nations.find((n) => n.id === def.id);
            const tier = state ? RELATION_TIER_LABEL[relationTier(state)] : '';
            texts[`btnNation${i}Label`] = this._tr('ui.rival.nation_btn', '{0}{1}（{2}）', i === this._index ? '▶ ' : '', def.name, tier);
        });
        const def = nationDef(this.selectedId)!;
        const state = world.nations.find((n) => n.id === def.id)!;
        const squad = this._deps.squad();
        texts.nationDetail = [
            this._tr('ui.rival.detail.leader', '{0}　君主：{1}', def.name, this._deps.leaderName?.(def.leaderId) ?? def.leaderId),
            this._tr('ui.rival.detail.relation', '邦交 {0}（{1}）{2}{3}',
                String(state.relation), RELATION_TIER_LABEL[relationTier(state)],
                state.atWar ? this._tr('ui.rival.detail.at_war', '　交戰中') : '',
                state.allied ? this._tr('ui.rival.detail.allied', '　同盟') : ''),
            this._tr('ui.rival.detail.troops_territory', '兵力 {0}　領地 {1}', String(state.troops), String(state.territories)),
        ].join('\n');
        texts.goldLabel = this._tr('ui.rival.gold_squad', '黃金 {0}　出征陣容：{1}', String(this._deps.gold()), squad.map((g) => g.name).join('、') || this._tr('ui.rival.squad_none', '無'));
        texts.resultLabel = this._lines.join('\n');
        enabled.btnGift = !state.atWar;
        enabled.btnAlliance = !state.allied && !state.atWar;
        enabled.btnWar = !state.atWar;
        const left = this.sortiesLeft();
        enabled.btnCampaign = squad.length > 0 && left !== 0;
        if (left === 0) texts.campaignLimitLabel = campaignLimitText(campaignSortiesPerSeason(), this._deps.text);
        const pending = pendingRivalProposal(world);
        texts.proposalLabel = pending ? formatRivalProposal(pending.nationId, pending.proposal, this._tr) : '';
        texts.btnProposalAcceptLabel = pending?.proposal.kind === 'TRADE'
            ? this._tr('ui.rival.proposal.accept_trade', '同意')
            : this._tr('ui.rival.proposal.accept_envoy', '接受');
        const actives = { proposalGroup: !!pending };
        return { texts, actives, enabled };
    }
}
