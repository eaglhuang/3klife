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
import {
    GIFT_GOLD_COST, NATION_DEFS, RELATION_TIER_LABEL,
    autoResolveBattle, declareWar, nationDef, proposeAlliance, relationTier, sendGift,
    type AutoBattleResult, type BattleGeneral, type RivalWorld,
} from '../../core/systems/RivalNations';
import { formatRivalProposal, pendingRivalProposal } from '../../core/systems/RivalProposals';
import { buyIntel, intelText, listIntelTiers, type IntelReport } from '../../core/systems/IntelService';
import type { WorldStageSave } from '../../core/systems/WorldStageTypes';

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
    /** 目前語系代碼（情報文字用；未給回繁中） */
    locale?: () => string;
    random: () => number;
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
    /** 打聽消息（情報購買）：銀兩扣款、下一季存檔與序號（PROG-2-11396） */
    intel?: {
        readonly pay: (amount: number) => Promise<boolean>;
        readonly save: () => WorldStageSave;
        readonly nextSeason: () => number;
        /** 下季預測彈窗（PROG-2-11415）：標題＋預測件，收起後 resolve */
        readonly showForecast?: (title: string, items: readonly string[]) => Promise<void>;
    };
}

/** 外交畫面目前只有 8 個勢力按鈕（rival-diplomacy-main.json）；2026-12-09 新增的六位諸侯待畫面擴成兩欄後再放進來（另開畫面卡） */
export const RIVAL_NATION_SLOTS = Math.min(NATION_DEFS.length, 8);
const UI_NATION_DEFS = NATION_DEFS.slice(0, RIVAL_NATION_SLOTS);

export class RivalDiplomacyController {
    private _index = 0;
    private _lines: string[] = ['選一個勢力，送禮拉近邦交、結盟，或直接出征。'];

    public constructor(private readonly _deps: RivalDiplomacyDeps) {}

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
            this._lines = [`黃金不足（需要 ${GIFT_GOLD_COST}）`];
            return;
        }
        if (result.ok) await this._deps.setWorld(result.world);
        this._lines = [result.message];
    }

    public async alliance(): Promise<void> {
        const result = proposeAlliance(this._deps.world(), this.selectedId);
        if (result.ok) {
            this._deps.recordDiplomacy?.('alliance', this.selectedId, result.message);
            await this._deps.setWorld(result.world);
        }
        this._lines = [result.message];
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

    public async campaign(): Promise<void> {
        const squad = this._deps.squad();
        const battle = autoResolveBattle(this._deps.world(), this.selectedId, squad, this._deps.random);
        if (battle.goldReward > 0) this._deps.grantGold(battle.goldReward);
        this._deps.recordBattle?.(squad, this.selectedId, battle);
        await this._deps.setWorld(battle.world);
        this._lines = ['【出征結算】', ...battle.lines];
    }

    /**
     * 打聽消息（檔位 id：rumor／scout／spy）。扣銀兩後預測選定勢力的下一季動向，
     * 準確度低的檔位（流言）前綴「據說⋯⋯」。結果寫在 resultLabel。
     */
    public async buyIntel(tierId: string): Promise<void> {
        const intel = this._deps.intel;
        const tier = listIntelTiers().find((t) => t.id === tierId);
        if (!intel || !tier) return;
        // 扣款走共通 API（wallet.spend），成功後才做預測；預測本身不再扣錢
        if (!(await intel.pay(tier.cost))) {
            this._lines = ['銀兩不足，打聽不到消息。'];
            return;
        }
        const world = this._deps.world();
        const nationNames = Object.fromEntries(world.nations.map((n) => [n.id, nationDef(n.id)?.name ?? n.id]));
        const result = buyIntel({
            nationId: this.selectedId,
            tierId,
            wallet: { spend: () => true },
            nextSeason: intel.nextSeason(),
            nations: world.nations,
            nationNames,
            save: intel.save(),
        });
        if (!result.ok) {
            this._lines = ['這個門路現在打聽不了。'];
            return;
        }
        const lines = this._intelLines(result.report, nationNames[this.selectedId] ?? this.selectedId, tierId);
        this._lines = lines;
        // 預測彈窗：第一行是標題，其餘是預測件（每件一行）
        await intel.showForecast?.(lines[0], lines.slice(1));
    }

    /** 情報文字依目前語系（未給語系時回繁中） */
    private _t(key: string): string {
        return intelText(key, this._deps.locale?.() ?? 'zh-TW');
    }

    private _intelLines(report: IntelReport, nationName: string, tierId: string): string[] {
        const tier = listIntelTiers().find((t) => t.id === tierId);
        const rumor = tier !== undefined && tier.accuracy < 0.7 ? this._t('intel.rumor.prefix') : '';
        const season = this._t('intel.season').replace('{season}', String(report.season));
        const title = this._t('intel.title').replace('{nation}', nationName);
        const lines = [`【${title}】（${season}）`];
        if (!report.reliable) {
            lines.push(`${rumor}${this._t('intel.dir.unknown')}`);
            return lines;
        }
        lines.push(`${rumor}${this._t(`intel.dir.${report.direction}`)}`);
        if (report.kinds) {
            const kinds = report.kinds.map((k) => this._t(`intel.kind.${k}`)).join('、');
            lines.push(kinds ? this._t('intel.kinds.line').replace('{kinds}', kinds) : this._t('intel.kinds.none'));
        }
        for (const action of report.actions ?? []) {
            const target = action.targetNationId === 'player' ? this._t('intel.target.player') : action.targetNationId ?? '';
            lines.push(this._t('intel.target.line').replace('{target}', target).replace('{kind}', this._t(`intel.kind.${action.kind}`)));
        }
        if (report.actions && report.actions.length === 0) lines.push(this._t('intel.target.none'));
        return lines;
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
            texts[`btnNation${i}Label`] = `${i === this._index ? '▶ ' : ''}${def.name}（${tier}）`;
        });
        const def = nationDef(this.selectedId)!;
        const state = world.nations.find((n) => n.id === def.id)!;
        const squad = this._deps.squad();
        texts.nationDetail = [
            `${def.name}　君主：${this._deps.leaderName?.(def.leaderId) ?? def.leaderId}`,
            `邦交 ${state.relation}（${RELATION_TIER_LABEL[relationTier(state)]}）${state.atWar ? '　交戰中' : ''}${state.allied ? '　同盟' : ''}`,
            `兵力 ${state.troops}　領地 ${state.territories}`,
        ].join('\n');
        texts.goldLabel = `黃金 ${this._deps.gold()}　出征陣容：${squad.map((g) => g.name).join('、') || '無'}`;
        texts.resultLabel = this._lines.join('\n');
        enabled.btnGift = !state.atWar;
        enabled.btnAlliance = !state.allied && !state.atWar;
        enabled.btnWar = !state.atWar;
        enabled.btnCampaign = squad.length > 0;
        const pending = pendingRivalProposal(world);
        texts.proposalLabel = pending ? formatRivalProposal(pending.nationId, pending.proposal) : '';
        texts.btnProposalAcceptLabel = pending?.proposal.kind === 'TRADE' ? '同意' : '接受';
        const actives = { proposalGroup: !!pending };
        return { texts, actives, enabled };
    }
}
