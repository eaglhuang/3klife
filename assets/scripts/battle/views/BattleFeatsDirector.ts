// @spec-source → doc_spec_0353 §1 戰術通關目標；獎勵框架 doc_spec_1186；PROG-2-11204
/**
 * BattleFeatsDirector — 把戰功目標接到戰場：出題、觀察事件、開戰顯示、結算打勾與發賞。
 *
 * BattleUIBridge 只需三個呼叫：attach（訂閱）、sync（偵測新的一場）、settle（結算列）。
 * 賞銀走 reward.claim（去重紀錄隨存檔 rewardMeta 保存），入帳後走既有 session.save。
 * 任何一步失敗都只記警告，不影響戰鬥與結算。
 */
import type { Component } from 'cc';
import { EVENT_NAMES, Faction } from '../../core/config/Constants';
import { services } from '../../core/managers/ServiceLoader';
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { isApiFail } from '../../shared/api/ApiProtocol';
import type { ResultDetailRow } from '../../shared/ResultDetailSections';
import {
    FEAT_CONFIG_PATH, FEAT_REWARD_SOURCE, isAimFeat, FeatTracker, featGrantKey, parseFeatConfig, pickFeats, settleFeats,
    type FeatConfig, type FeatDef, type FeatResult,
} from '../../core/systems/BattleFeats';
import { battleTr } from '../../core/managers/BattleTr';
import type { BattleStatusGoal } from '../../core/systems/BattleStatusModel';
import { BattleFeatsPanel } from './BattleFeatsPanel';
import type { BattleSceneContext } from './BattleUIBridge';

/** 繁中預設字串（語系缺鍵時用） */
const FEAT_NAMES: Readonly<Record<string, string>> = {
    swift: '{0} 回合內取勝',
    fewLosses: '取勝且我方折損不超過 {0} 隊',
    holdCenter: '取勝且中路不讓敵軍逼近我方兩排',
    healthy: '取勝時主將生命至少 {0}%',
    kills: '擊破敵軍 {0} 隊',
    mixed: '派出 {0} 種兵種',
    castSkill: '施放戰法或奧義 {0} 次',
    deployMany: '部署 {0} 隊兵力',
    noGeneralLost: '取勝且主將平安',
};

export function featName(def: FeatDef): string {
    return battleTr(`ui.feat.${def.id}`, FEAT_NAMES[def.id] ?? def.id, def.value);
}

type Subscribe = (event: string, handler: (data: any) => void) => () => void;

/** 接回戰鬥時最多等目標表多久（毫秒） */
const FEAT_WAIT_LIMIT_MS = 8000;

export class BattleFeatsDirector {
    private config: FeatConfig | null = null;
    private loading: Promise<void> | null = null;
    private readonly tracker = new FeatTracker();
    private feats: FeatDef[] = [];
    /** 目前這一場的我方主將物件；換了一個代表開了新的一場（含再戰） */
    private battleOwner: unknown = null;
    private settled = false;
    /** 這一場出過題了沒；統計不等出題，目標表晚到也不歸零 */
    private picked = false;
    private readonly panel: BattleFeatsPanel;

    constructor(private readonly ctx: BattleSceneContext, scheduler: Component) {
        this.panel = new BattleFeatsPanel(scheduler, () => this.ctx.hud?.node ?? null);
    }

    /** 訂閱戰場事件；回傳取消函式 */
    public attach(on: Subscribe): () => void {
        this.battleOwner = null;
        const watch = (event: string, handler: (data: any) => void) => on(event, (data) => {
            this.sync();
            if (this.settled) return;
            handler(data);
            if (this.feats.length > 0) this.refresh(false);
        });
        const offs = [
            watch(EVENT_NAMES.UnitDeployed, (d: { unitId: string; faction: Faction; type: string }) => {
                // 主將出陣也發這個事件（固定帶步兵），不是玩家派兵，不計入部署數與兵種數
                if (d.unitId === this.ctx.ctrl?.playerGeneralUnitId) return;
                this.tracker.observeDeploy(d.faction === Faction.Player, d.type);
            }),
            watch(EVENT_NAMES.UnitMoved, (d: { unitId: string; lane: number; depth: number }) => {
                if (this.ctx.ctrl?.state.units.get(d.unitId)?.faction === Faction.Enemy) this.tracker.observeEnemyAt(d.lane, d.depth);
            }),
            watch(EVENT_NAMES.UnitDied, (d: { faction: Faction; unitId?: string }) => {
                this.tracker.observeDeath(d.faction === Faction.Player, !!d.unitId && d.unitId === this.ctx.ctrl?.playerGeneralUnitId);
            }),
            watch(EVENT_NAMES.GeneralSkillUsed, (d: { faction: Faction }) => {
                if (d.faction === Faction.Player) this.tracker.observePlayerSkill();
            }),
        ];
        return () => {
            offs.forEach((off) => off?.());
            this.panel.hide();
        };
    }

    /** 目標表載完、失敗或等滿上限就放行（接回戰鬥先等它再重播） */
    public whenReady(limitMs = FEAT_WAIT_LIMIT_MS): Promise<void> {
        this.sync();
        if (this.config) return Promise.resolve();
        return new Promise((resolve) => {
            const timer = setTimeout(resolve, limitMs);
            void this.load().then(() => { clearTimeout(timer); resolve(); });
        });
    }

    /** 偵測新的一場並出題；可重複呼叫 */
    public sync(): void {
        try {
            const ctrl = this.ctx.ctrl;
            const general = ctrl?.state?.getGeneral?.(Faction.Player);
            if (!ctrl || !general) return;
            if (general !== this.battleOwner) {
                this.battleOwner = general;
                this.settled = false;
                this.picked = false;
                this.feats = [];
                this.tracker.reset();
            }
            if (this.picked || this.feats.length > 0) return;
            if (!this.config) { void this.load(); return; }
            this.picked = true;
            // 首戰教學不出題，畫面讓給引導
            this.feats = ctrl.tutorialBattle ? [] : pickFeats(this.config, {
                seed: `${this.encounterKey()}:${this.seasonKey()}`,
                battleKind: ctrl.state.siegeDefender === Faction.Player ? 'defense' : 'field',
                hasSkill: !!ctrl.getPlayerSeedTacticDescriptor?.(),
            });
            if (this.feats.length === 0) this.panel.hide();
            else this.refresh(false); // 開戰收合，玩家點標籤才展開（issue 5462）；達成重畫不展開
        } catch (error) {
            UCUFLogger.warn(LogCategory.BATTLE, '[BattleFeats] 出題略過', error);
        }
    }

    /** 結算：回傳打勾列（放在戰報重點最前面），並發出這次該領的賞銀 */
    public settle(result: string, relief: boolean, cause: string | undefined): ResultDetailRow[] {
        try {
            this.sync(); // 目標表剛載到的話，趁結算前出題
            if (this.settled || this.feats.length === 0 || result === 'ongoing') return [];
            this.settled = true;
            this.panel.hide();
            const ctrl = this.ctx.ctrl;
            const general = ctrl?.state.getGeneral(Faction.Player);
            const results = settleFeats(this.feats, this.tracker, {
                wonByPlay: result === 'player-win' && !relief && cause !== 'auto',
                turn: services().battle.getSnapshot().turn,
                generalHpRatio: general && general.maxHp > 0 ? general.currentHp / general.maxHp : 0,
            }, {
                encounterKey: this.encounterKey(),
                seasonKey: this.seasonKey(),
                claimedKeys: this.claimedKeys(),
                payable: !(ctrl?.isPreviewSortie?.() ?? false),
            });
            void this.claim(results.filter((r) => r.status === 'rewarded' && r.def.silver > 0));
            const rows = results.map((r) => this.resultRow(r));
            // 第二目標列放最前面：只顯示達成與否
            return [...rows.filter((_, i) => isAimFeat(results[i].def)), ...rows.filter((_, i) => !isAimFeat(results[i].def))];
        } catch (error) {
            UCUFLogger.warn(LogCategory.BATTLE, '[BattleFeats] 結算略過', error);
            return [];
        }
    }

    private resultRow(r: FeatResult): ResultDetailRow {
        const name = featName(r.def);
        if (isAimFeat(r.def)) {
            const hit = r.status !== 'missed';
            return { key: battleTr('ui.feat.aimKey', '第二目標'), value: battleTr(hit ? 'ui.feat.aimHit' : 'ui.feat.aimMiss', hit ? '{0}　達成' : '{0}　未達成', name) };
        }
        if (r.status === 'missed') return { key: battleTr('ui.feat.miss', '✘ 戰功'), value: battleTr('ui.feat.failed', '{0}　未達成', name) };
        const value = r.status === 'rewarded' ? battleTr('ui.feat.item', '{0}　賞銀 {1}', name, r.def.silver)
            : r.status === 'claimed' ? battleTr('ui.feat.claimed', '{0}　本季賞銀已領', name)
                : battleTr('ui.feat.nowin', '{0}　打勝才發賞', name);
        return { key: battleTr('ui.feat.done', '✔ 戰功'), value };
    }

    private async claim(results: readonly FeatResult[]): Promise<void> {
        if (results.length === 0) return;
        try {
            let silver = 0;
            for (const r of results) {
                const res = await services().api.cmd('reward.claim', {
                    bundleId: r.def.bundleId, grantKey: r.grantKey,
                    source: { kind: FEAT_REWARD_SOURCE, ref: r.def.id },
                });
                if (isApiFail(res)) UCUFLogger.warn(LogCategory.BATTLE, `[BattleFeats] 賞銀入帳失敗 ${r.def.id}`);
                else silver += r.def.silver;
            }
            if (silver <= 0) return;
            this.ctx.resultPopup?.appendDetails?.([battleTr('ui.feat.reward', '戰利品：戰功賞銀 +{0}', silver)]);
            const session = services().session;
            if (session.hasSaveService) await session.save();
        } catch (error) {
            UCUFLogger.warn(LogCategory.BATTLE, '[BattleFeats] 賞銀入帳略過', error);
        }
    }

    /** 本季已領過的去重鍵（唯讀查存檔的發放紀錄） */
    private claimedKeys(): Set<string> {
        const grants = services().session.rewardAuthority?.().meta().grants ?? [];
        return new Set(grants.map((g) => g.key));
    }

    private encounterKey(): string { return this.ctx.encounterId ?? 'field'; }

    private seasonKey(): string {
        const clock = services().session.gameTime;
        return `${clock.currentYear}-${clock.currentSeason}`;
    }

    /** QA 掛鉤：強制展開或收起清單；沒有題目時回 false */
    public qaSetOpen(open: boolean): boolean {
        if (!this.config || this.feats.length === 0) return false;
        this.refresh(open);
        return true;
    }

    /** 目前的戰功清單文字（手機版放進「戰況」） */
    public get rows(): readonly string[] { return this.lastRows; }

    /** 手機「戰況」用的結構化目標；勾＝照目前戰況打贏就拿得到 */
    public goals(turn: number, generalHpRatio: number): BattleStatusGoal[] {
        if (!this.config) return [];
        const claimed = this.claimedKeys();
        return this.feats.map((def) => {
            const met = this.tracker.achievedAtEnd(def, { wonByPlay: true, turn, generalHpRatio });
            // 取勝型目標除了主將生命會回復，其餘一旦不符就回不來
            const lost = !met && def.rule.startsWith('win') && def.rule !== 'winGeneralHpPercent';
            return {
                name: featName(def), silver: def.silver, aim: isAimFeat(def),
                state: met ? 'met' : lost ? 'failed' : 'unmet',
                claimed: claimed.has(featGrantKey(this.encounterKey(), this.seasonKey(), def.id)),
            };
        });
    }
    private lastRows: string[] = [];

    private refresh(open: boolean): void {
        if (!this.config || this.feats.length === 0) return;
        const claimed = this.claimedKeys();
        let done = 0;
        const rows = this.feats.map((def) => {
            const ok = this.tracker.achievedNow(def);
            if (ok) done += 1;
            const name = featName(def);
            const failed = this.tracker.failedNow(def);
            const text = isAimFeat(def) ? (failed ? battleTr('ui.feat.aimBroken', '{0}　已破功', name) : battleTr('ui.feat.aimKey', '第二目標') + '：' + name)
                : claimed.has(featGrantKey(this.encounterKey(), this.seasonKey(), def.id))
                ? battleTr('ui.feat.claimed', '{0}　本季賞銀已領', name)
                : battleTr('ui.feat.item', '{0}　賞銀 {1}', name, def.silver);
            return `${ok ? '✔' : failed ? '✘' : '□'} ${text}`;
        });
        rows.push(battleTr('ui.feat.note', '打勝才發賞，每季限領一次'));
        this.lastRows = rows;
        this.panel.show(this.config.layout, { chip: battleTr('ui.feat.chip', '戰功 {0}/{1}', done, this.feats.length), rows }, open);
    }

    private load(): Promise<void> {
        this.loading ??= Promise.resolve(services().resource.loadJson<unknown>(FEAT_CONFIG_PATH, { tags: ['battle'] }))
            .then((raw) => { this.config = parseFeatConfig(raw); this.sync(); })
            .catch((error) => UCUFLogger.warn(LogCategory.BATTLE, '[BattleFeats] 目標資料讀取失敗', error))
            .then(() => { this.loading = null; });
        return this.loading;
    }
}
