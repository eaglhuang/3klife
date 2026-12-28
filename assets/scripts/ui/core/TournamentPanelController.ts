// @spec-source → 名將挑戰賽系統.md (doc_spec_0007)；PROG-2-1191（挑戰賽彈窗）；§H UI_TOURNAMENT_REWARD 賽季獎勵 PROG-2-1194；§E-2 場地公告 PROG-2-1195；§H UI_TOURNAMENT_BOSS PROG-2-1196；天下沙盤側卡 PROG-2-1431
/**
 * TournamentPanelController — 名將挑戰賽彈窗：賽季卡、報名、參戰（純邏輯，不依賴 cc）。
 *
 * 職責：
 *   - 顯示屆數與杯名、本季地形／天氣（PROG-2-1195）、季節 BOSS 與弱點（PROG-2-1196）、相位、剩餘日、積分與段位、今日剩餘次數（含免費／付費）、出戰陣容
 *   - 報名／參戰後顯示結果或拒絕原因
 *   - 顯示待領賽季獎勵，「領獎」一次領完（PROG-2-1194）
 *   - 輸出扁平 FlowView，key 與 tournament-main 版面節點 id 一一對應
 *
 * 暫定：段位與相位中文名、拒絕原因文案待企劃定版；額外參戰幣別為黃金。
 * Unity 對照：Presenter。
 */
import type { RankTier, TournamentPhase } from '../../core/systems/TournamentSeason';
import { WEATHER_LABEL } from '../../shared/BattleEntryParams';
import { TERRAIN_LABEL } from './EnvScoutPresenter';
import {
    TOURNAMENT_BOSS_TAG_LABEL, TOURNAMENT_BRACKET_ROUNDS, TOURNAMENT_FINAL_ROUND, TOURNAMENT_LOCAL_CONFIG, tournamentVenueOf, type TournamentEntryReason, type TournamentRegisterReason, type TournamentSeasonReward,
    type TournamentSeriesResult, type TournamentStatus,
} from '../../core/systems/TournamentLocal';
import type { TigerTallyCard } from '../../core/models/TigerTallyCard';
import { tallyBossMatch, tallyBossMatchText } from '../../core/systems/TallyBossTags';
import { monthKeyOf, monthlyScenarioOf, MONTHLY_REQUIRED_APTITUDE_RANKS, type MonthlyScenario, type MonthlyScenarioHistoryEntry, type MonthlyScenarioPlayReason, type MonthlyScenarioPlayResult } from '../../core/systems/MonthlyScenarioCup';
import { STAT_LABELS } from './NurtureFlowController';
import {
    tournamentBossIntelLine, tournamentMatchStartLine, tournamentOpeningLine, tournamentPrepHintLine, tournamentSeasonEndLine, tournamentSeriesHeadline,
} from '../../core/systems/TournamentScripts';
import {
    buildTournamentPrepHints, daysUntilCompetition, identityPrepTranslate, TOURNAMENT_PREP_TABLE, tournamentLineupTroopNote, tournamentPrepCardLine, type PrepTranslate,
} from '../../core/systems/TournamentPrepHints';

/** 月度場景賽規則用到的兵種碼（generals troopAptitude）與戰法標籤中文；暫定，待企劃定版（PROG-2-1717） */
export const MONTHLY_TROOP_LABEL: Record<string, string> = {
    INFANTRY: '步兵', ARCHER: '弓兵', CAVALRY: '騎兵', NAVY: '水軍', SIEGE: '器械', ENGINEER: '工兵',
};
export const MONTHLY_TACTIC_TAG_LABEL: Record<string, string> = { cavalry: '騎兵', fire: '火攻' };

/** 月度場景賽規則 → 一句中文 */
export function monthlyScenarioRuleText(rule: MonthlyScenario['rule']): string {
    const troops = (codes: readonly string[]): string => codes.map((c) => MONTHLY_TROOP_LABEL[c] ?? c).join('／');
    switch (rule.kind) {
        case 'ban-tactic-tag': return `禁用${MONTHLY_TACTIC_TAG_LABEL[rule.tag] ?? rule.tag}戰法`;
        case 'require-aptitude': return `需${troops(rule.aptitudes)}適性 ${MONTHLY_REQUIRED_APTITUDE_RANKS[MONTHLY_REQUIRED_APTITUDE_RANKS.length - 1]} 以上`;
        case 'tactic-power': return `${STAT_LABELS[rule.stat] ?? rule.stat}戰法威力 ×${rule.multiplier}`;
        case 'aptitude-bonus': return `${troops([rule.troop])} ${rule.rank} 適性地形加成 ×${rule.multiplier}`;
    }
}

/** 彈窗的本月場景賽列；月份取裝置當地月份（暫定：規格未指明時區） */
export function monthlyScenarioLine(nowMs: number): string {
    const scenario = monthlyScenarioOf(new Date(nowMs).getMonth() + 1);
    return scenario ? `本月場景賽：${scenario.name}｜${monthlyScenarioRuleText(scenario.rule)}` : '本月場景賽：無';
}

export const TOURNAMENT_PHASE_LABEL: Record<TournamentPhase, string> = {
    PREPARATION: '培育期',
    COMPETITION: '競賽期',
    ENDED: '已結束',
};

export const TOURNAMENT_TIER_LABEL: Record<RankTier, string> = {
    BRONZE: '青銅',
    SILVER: '白銀',
    GOLD: '黃金',
    PLATINUM: '白金',
    DIAMOND: '鑽石',
    LEGEND: '傳說',
};

export const TOURNAMENT_REASON_LABEL: Record<TournamentRegisterReason | TournamentEntryReason, string> = {
    'ended': '本季已結束，請等下一季。',
    'empty-team': '名冊沒有可出戰的武將。',
    'prep-daily-limit': '培育期每天只能重新報名 1 次。',
    'competition-replace-limit': '競賽期整季只能替換 1 次陣容。',
    'not-competition': '競賽期才能參戰。',
    'no-team': '名冊沒有可出戰的武將。',
    'daily-limit': '今日參戰次數已用完。',
    'payment-declined': '黃金不足，無法額外參戰。',
};

export interface TournamentPanelDeps {
    now: () => number;
    status: (nowMs: number) => TournamentStatus;
    register: (nowMs: number) => { ok: boolean; reason?: TournamentRegisterReason };
    play: (nowMs: number) => { ok: boolean; reason?: TournamentEntryReason; result?: TournamentSeriesResult };
    generalName: (generalId: string) => string | undefined;
    pendingRewards: (nowMs: number) => TournamentSeasonReward[];
    /** 持有的虎符；有提供時 BOSS 列附命中弱點張數（E-10，PROG-2-1356） */
    tallies?: () => readonly TigerTallyCard[];
    claimRewards: (nowMs: number) => TournamentSeasonReward[];
    /** 月度場景賽參戰與歷史（PROG-2-1754）；未提供時「場景賽」鈕停用 */
    playMonthly?: (nowMs: number) => MonthlyScenarioPlayResult;
    monthlyHistory?: () => readonly MonthlyScenarioHistoryEntry[];
    /** i18n 翻譯（PROG-2-10096）；未提供時用 zhTW 原文 */
    tr?: PrepTranslate;
    /** 武將的兵種適性（generals troopAptitude）；有提供時比賽後多一行本隊兵種是否命中推薦（PROG-2-10096） */
    generalAptitude?: (generalId: string) => Readonly<Record<string, string>> | undefined;
}

export const MONTHLY_PLAY_REASON_LABEL: Record<MonthlyScenarioPlayReason, string> = {
    'no-scenario': '本月沒有場景賽。',
    'no-eligible': '名冊沒有符合本月場景賽資格的武將。',
};

export interface TournamentPanelFlowView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

/** 賽季導覽三行：屆次／盃名／階段／剩餘天數、場地、報名快照（彈窗與天下沙盤側卡共用，PROG-2-1431） */
export interface TournamentSeasonCardLines {
    season: string;
    venue: string;
    /** 培育期推薦（先練這些）／競賽期收合（這屆主打）；空字串不顯示 */
    prep: string;
    team: string;
}

export function tournamentSeasonCardLines(
    status: TournamentStatus,
    generalName: (generalId: string) => string | undefined,
    tr: PrepTranslate = identityPrepTranslate,
): TournamentSeasonCardLines {
    // 培育期只說距競賽期幾天（不再顯示整季剩餘），競賽期顯示還剩幾天（PROG-2-10096 L.3）
    const phaseText = status.phase === 'PREPARATION'
        ? `培育期｜${tr('tournament.card.prepSubtitle', '快開打了！還有 {0} 天進入競賽期', String(daysUntilCompetition(status.dayInSeason)))}`
        : status.phase === 'COMPETITION'
            ? `競賽期｜${tr('tournament.card.compSubtitle', '開打啦！還剩 {0} 天', String(status.daysLeft))}`
            : `${TOURNAMENT_PHASE_LABEL[status.phase]}｜剩 ${status.daysLeft} 日`;
    return {
        season: `第 ${status.seasonIndex} 屆【${status.venue.cupName}】｜${phaseText}`,
        venue: `地形：${TERRAIN_LABEL[status.venue.terrain]}、天氣：${WEATHER_LABEL[status.venue.weather]}`,
        prep: tournamentPrepCardLine(status, TOURNAMENT_PREP_TABLE, tr),
        team: status.team
            ? `出戰：${status.team.generals.map((id) => generalName(id) ?? id).join('、')}（戰力 ${status.team.totalPower}）`
            : '尚未報名（競賽期首次參戰自動報名）',
    };
}

export class TournamentPanelController {
    private _message = '';

    constructor(private readonly _deps: TournamentPanelDeps) {}

    /** 打開時清掉上次訊息 */
    public reset(): void {
        this._message = '';
    }

    public register(): boolean {
        const result = this._deps.register(this._deps.now());
        if (!result.ok) {
            this._message = TOURNAMENT_REASON_LABEL[result.reason ?? 'empty-team'];
            return false;
        }
        // 培育期報名附 §G 培育期提示（PROG-2-1746）
        const status = this._deps.status(this._deps.now());
        const hint = status.phase === 'PREPARATION' ? `\n${tournamentPrepHintLine(status.daysLeft)}` : '';
        // §G 開幕句（PROG-2-1747）
        const opening = tournamentOpeningLine(status.seasonIndex, status.venue.cupName, TERRAIN_LABEL[status.venue.terrain], WEATHER_LABEL[status.venue.weather]);
        // §G BOSS 情報句（PROG-2-1748）
        const intel = tournamentBossIntelLine(status.venue.boss.name, status.venue.boss.weaknessTags.map((t) => TOURNAMENT_BOSS_TAG_LABEL[t]));
        this._message = `${opening}\n${intel}\n已報名，陣容鎖定為目前戰力前三。${hint}`;
        return true;
    }

    public play(): boolean {
        const played = this._deps.play(this._deps.now());
        if (!played.ok || !played.result) {
            this._message = TOURNAMENT_REASON_LABEL[played.reason ?? 'no-team'];
            return played.ok;
        }
        // §G 對戰開始句（PROG-2-1748，決賽改用巔峰對決句）＋勝利／決賽開頭句（PROG-2-1746）：主將取報名陣容第一位
        const status = this._deps.status(this._deps.now());
        const leadId = status.team?.generals[0];
        const lines: string[] = [];
        if (leadId) {
            const general = this._deps.generalName(leadId) ?? leadId;
            const isFinal = played.result.round === TOURNAMENT_FINAL_ROUND;
            if (!isFinal) lines.push(tournamentMatchStartLine(general));
            const headline = tournamentSeriesHeadline({ general, cupName: status.venue.cupName, win: played.result.win, isFinal });
            if (headline) lines.push(headline);
        }
        lines.push(seriesText(played.result));
        const troopNote = this._lineupTroopNote(status);
        if (troopNote) lines.push(troopNote);
        this._message = lines.join('\n');
        return true;
    }

    /** 比賽後一行：本隊有沒有用到本屆推薦兵種，與下次調整；沒接適性來源時不顯示 */
    private _lineupTroopNote(status: Readonly<TournamentStatus>): string {
        const lookup = this._deps.generalAptitude;
        if (!lookup) return '';
        const codes = buildTournamentPrepHints(status.venue, TOURNAMENT_PREP_TABLE).troops.map((p) => p.id);
        const aptitudes = (status.team?.generals ?? []).map((id) => lookup(id));
        return tournamentLineupTroopNote(codes, aptitudes, this._deps.tr ?? identityPrepTranslate);
    }

    /** 打一場月度場景賽（PROG-2-1754）：顯示得分、本月最佳與出戰名單；成功回 true */
    public playMonthly(): boolean {
        if (!this._deps.playMonthly) return false;
        const r = this._deps.playMonthly(this._deps.now());
        if (!r.ok) {
            this._message = MONTHLY_PLAY_REASON_LABEL[r.reason ?? 'no-eligible'];
            return false;
        }
        const names = r.memberIds.map((id) => this._deps.generalName(id) ?? id).join('、');
        const excluded = r.rejected > 0 ? `｜${r.rejected} 名不合資格未出戰` : '';
        this._message = `場景賽【${r.scenarioName}】得分 ${r.score}（本月最佳 ${r.best}）｜出戰：${names}${excluded}`;
        return true;
    }

    /** 領取全部待領賽季獎勵；有領到回 true */
    public claim(): boolean {
        const rewards = this._deps.claimRewards(this._deps.now());
        this._message = rewards.length > 0 ? `已領取：${rewardsText(rewards)}\n${seasonEndText(rewards)}` : '沒有可領取的賽季獎勵。';
        return rewards.length > 0;
    }

    public get message(): string {
        return this._message;
    }

    public getFlowView(): TournamentPanelFlowView {
        const cfg = TOURNAMENT_LOCAL_CONFIG;
        const nowMs = this._deps.now();
        const status = this._deps.status(nowMs);
        const pending = this._deps.pendingRewards(nowMs);
        const competing = status.phase === 'COMPETITION';
        const used = cfg.maxDailyEntries - status.entriesLeftToday;
        const freeLeft = Math.max(0, cfg.dailyFreeEntries - used);
        const entries = !competing
            ? '競賽期才能參戰'
            : status.entriesLeftToday === 0
                ? '今日參戰次數已用完'
                : `今日剩 ${status.entriesLeftToday} 次（${freeLeft > 0 ? `免費 ${freeLeft} 次` : `每次 ${cfg.extraEntryCost} 金`}）`;
        const tr = this._deps.tr ?? identityPrepTranslate;
        const card = tournamentSeasonCardLines(status, this._deps.generalName, tr);
        const bossLine = `賽季 BOSS：${status.venue.boss.name}（弱點：${status.venue.boss.weaknessTags.map((t) => TOURNAMENT_BOSS_TAG_LABEL[t]).join('、')}）`;
        const monthKey = monthKeyOf(nowMs);
        const monthlyBest = this._deps.monthlyHistory?.().find((h) => h.monthKey === monthKey)?.score ?? null;
        const bossMatch = this._deps.tallies ? `｜${tallyBossMatchText(tallyBossMatch(this._deps.tallies(), status.venue.boss))}` : '';
        return {
            texts: {
                trnTitle: '名將挑戰賽',
                trnSeasonLabel: card.season,
                trnVenueLabel: card.venue,
                trnBossLabel: `${bossLine}${bossMatch}`,
                trnMonthlyLabel: `${monthlyScenarioLine(nowMs)}${monthlyBest === null ? '' : `｜本月最佳 ${monthlyBest}`}`,
                trnRankLabel: `積分 ${status.points}｜${TOURNAMENT_TIER_LABEL[status.tier]}`,
                trnEntriesLabel: entries,
                trnPrepLabel: card.prep,
                trnTeamLabel: card.team,
                trnRewardLabel: `賽季獎勵：${pending.length > 0 ? rewardsText(pending) : '無待領取'}`,
                trnResultLabel: this._message,
                btnRegisterLabel: status.team ? '重新報名' : '報名',
                btnPlayLabel: competing && status.entriesLeftToday > 0 && freeLeft === 0 ? `參戰（${cfg.extraEntryCost} 金）` : '參戰',
                btnPrepareLabel: tr('tournament.card.btnPrepare', '去培育'),
                btnClaimLabel: '領獎',
                btnMonthlyLabel: '場景賽',
                btnCloseLabel: '關閉',
            },
            // 培育期：不出現參戰鈕，改出現「去培育」；競賽期反過來（PROG-2-10096 L.3）
            actives: { trnResultLabel: this._message !== '', trnPrepLabel: card.prep !== '', btnPlay: competing, btnPrepare: status.phase === 'PREPARATION' },
            enabled: {
                btnRegister: status.phase !== 'ENDED',
                btnPrepare: true,
                btnPlay: competing && status.entriesLeftToday > 0,
                btnClaim: pending.length > 0,
                btnMonthly: !!this._deps.playMonthly && monthlyScenarioOf(new Date(nowMs).getMonth() + 1) !== null,
                btnClose: true,
            },
        };
    }
}

/** 獎勵清單一句話：「第 N 季 段位：黃金 X」以「、」相接 */
export function rewardsText(rewards: readonly TournamentSeasonReward[]): string {
    return rewards.map((r) => `第 ${r.seasonIndex} 季 ${TOURNAMENT_TIER_LABEL[r.tier]}：黃金 ${r.gold}`).join('、');
}

/** §G 賽季落幕句（PROG-2-1747）：每筆獎勵一行，盃名依季序輪替、排名用段位名 */
export function seasonEndText(rewards: readonly TournamentSeasonReward[]): string {
    return rewards.map((r) => tournamentSeasonEndLine(r.seasonIndex, tournamentVenueOf(r.seasonIndex).cupName, TOURNAMENT_TIER_LABEL[r.tier])).join('\n');
}

/** 系列賽結果一句話：勝負、比分、積分變化 */
export function seriesText(result: TournamentSeriesResult): string {
    const wins = result.games.filter((g) => g).length;
    const losses = result.games.length - wins;
    const delta = result.pointsDelta >= 0 ? `+${result.pointsDelta}` : `${result.pointsDelta}`;
    return `${TOURNAMENT_BRACKET_ROUNDS[result.round] ?? ''}${result.champion ? '奪冠' : result.win ? '勝' : '敗'} ${wins}:${losses}｜積分 ${delta} → ${result.pointsAfter}（${TOURNAMENT_TIER_LABEL[result.tierAfter]}）${result.paidExtra ? `｜花費 ${TOURNAMENT_LOCAL_CONFIG.extraEntryCost} 金` : ''}`;
}
