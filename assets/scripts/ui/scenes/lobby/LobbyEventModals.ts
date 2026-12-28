/**
 * LobbyEventModals — every lobby event modal goes through one queue: season events,
 * domestic outcome shows and reward screens open one at a time, and none opens while the lobby
 * reports another window open (isBlocked).
 *
 * Presentation only. Effects, grants and saves stay where they were; this decides when a
 * window opens.
 */
import { Canvas, director, Director, game, Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { EventModalCoordinator, type EventModalJob } from '../../../core/systems/EventModalCoordinator';
import type { EventModalKind } from '../../../core/systems/EventModalQueue';
import type { RewardNotice } from '../../../core/reward/RewardScreenLogic';
import { settleEntrustedChild } from './FirstYearEntrust';
import { seasonStoryId, type SeasonStoryCard } from '../../../core/systems/SeasonStoryEvents';
import { isApiFail } from '../../../shared/api/ApiProtocol';
import { seasonStoryCardModel } from '../../core/SeasonStoryCardModel';
import type { CityUpgradePrompt } from '../../../core/systems/CityDevelopment';
import { askCityUpgradeConfirm, cityTributeNameKey, cityTributeNameOf, openCityTributeTable } from '../../city-tribute/CityTributePage';
import { cityUpgradeConfirmPress, cityUpgradePromptCard } from '../../city-tribute/CityTributeTableModel';
import { UCUFLogger, LogCategory } from '../../core/UCUFLogger';
import { UISkinResolver } from '../../core/UISkinResolver';
import type { OutcomeCue } from '../../core/DomesticOutcomePlayback';
import type { RewardScreen } from '../../core/RewardScreen';
import { SeasonEventModalHost } from '../../core/SeasonEventModalHost';
import { DomesticOutcomeView } from '../../components/DomesticOutcomeView';
import { EventModalView } from '../../components/EventModalView';
import type { EventModalModel } from '../../core/SeasonEventModalModel';

/** A tab switched away reports a huge delta; do not count it as time the modal was missing */
const MAX_TICK_MS = 500;

type LobbyModal =
    | { readonly type: 'domestic'; readonly cue: OutcomeCue }
    | { readonly type: 'reward'; readonly notices: readonly RewardNotice[] }
    | { readonly type: 'custom'; readonly job: EventModalJob };

export interface LobbyEventModalsContext {
    /** The lobby scene node */
    node(): Node;
    rewards(): RewardScreen;
    season(): number;
    bringNodeToFront(node: Node): void;
    /** Toasts wait while a window is open and play once the queue is empty */
    holdBanners?(on: boolean): void;
    /** A lobby window that needs the player (captive, proposal, ...) is open: queued modals wait */
    isBlocked?(): boolean;
    toast?(message: string): void;
    /** 開某項生活技能的練習（開場故事的邀約） */
    openPractice?(skillId: string): void;
    /** 升根據地（開場故事） */
    upgradeCity?(cityId: string): void;
}

export class LobbyEventModals {
    private readonly _domestic = new DomesticOutcomeView();
    private readonly _coordinator = new EventModalCoordinator<LobbyModal>({
        jobFor: (_kind, payloads) => this._jobFor(payloads),
        isBlocked: () => this._ctx.isBlocked?.() === true,
        onError: (error) => { UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] event modal failed', error); },
    });
    private _ticking = false;
    private _disposed = false;

    constructor(private readonly _ctx: LobbyEventModalsContext) {}

    public isIdle(): boolean {
        return this._coordinator.isIdle();
    }

    public whenIdle(): Promise<void> {
        return this._coordinator.whenIdle();
    }

    /** Outcomes of one season that are still waiting are shown on a single card */
    public domestic(cues: readonly OutcomeCue[]): void {
        if (this._disposed) return;
        for (const cue of cues) void this._enqueue('domestic-outcome', this._ctx.season(), { type: 'domestic', cue });
    }

    /** Already credited by the caller; the top bar holds the old values until the screen is collected */
    public reward(...notices: ReadonlyArray<RewardNotice | null>): Promise<void> {
        const real = notices.filter((notice): notice is RewardNotice => notice !== null);
        // Late async callers: a destroyed component no longer has a node at all
        if (real.length === 0 || this._disposed || !this._ctx.node()?.isValid) return Promise.resolve();
        for (const notice of real) this._ctx.rewards().reserve(notice);
        return this._enqueue('reward', null, { type: 'reward', notices: real });
    }

    /** A notice whose amounts the top bar already holds; queued like any reward, never reserved twice */
    public reservedReward(notice: RewardNotice): Promise<void> {
        if (this._disposed || !this._ctx.node()?.isValid) return Promise.resolve();
        return this._enqueue('reward', null, { type: 'reward', notices: [notice] });
    }

    /** 一次性季事件小卡：一張一張排進同一條佇列；選項沒有任何效果，點了就收起並記「看過」 */
    public story(cards: readonly SeasonStoryCard[] | undefined): void {
        if (this._disposed) return;
        const tr = (key: string, zhTW: string): string => services().i18n.tr(key, zhTW);
        for (const card of cards ?? []) {
            // 沒有可顯示的文字就整張略過（也不記看過，文字補上後同一季還會出）
            if (!seasonStoryCardModel(card, tr)) continue;
            const surface = new EventModalView(() => this._ctx.node(), {
                rootName: 'SeasonStoryHost',
                optionNames: ['btnStoryOptionA', 'btnStoryOptionB'],
                skins: new UISkinResolver(),
                raise: (root) => this._ctx.bringNodeToFront(root),
            });
            const job: EventModalJob = {
                present: () => {
                    // 排隊期間可能換語系，輪到時重取
                    const model = seasonStoryCardModel(card, tr);
                    const upgradeId = card.goUpgradeCityId;
                    // 升級提示同一城同一階只出一次（大廳小卡提示過，這張就不再出）
                    if (!model || (upgradeId && services().session.cityUpgradePromptSeen(upgradeId))) return Promise.resolve();
                    return surface.show(model).then((picked) => {
                        // null＝換場、清佇列時被收掉，不算看過
                        if (picked === null) return;
                        if (upgradeId) services().session.markCityUpgradePrompted(upgradeId);
                        const recorded = this._recordStorySeen(card);
                        const go = card.goSkillId ?? card.goUpgradeCityId;
                        if (!go || picked !== 0) { void recorded; return; }
                        void recorded.then(() => {
                            if (this._disposed) return;
                            if (card.goSkillId) this._ctx.openPractice?.(go);
                            else this._ctx.upgradeCity?.(go);
                        });
                    });
                },
                isShowing: () => surface.active,
                cancel: () => { surface.dismiss(); },
            };
            void this._enqueue('story-card', this._ctx.season(), { type: 'custom', job });
        }
    }

    /** 大廳「可以升級」小卡（?cityTribute=1）：同一張小卡、同一條佇列；確認框或總表關掉前不放下一個窗 */
    public cityUpgrade(offer: CityUpgradePrompt): void {
        if (this._disposed) return;
        const tr = (key: string, zhTW: string, ...args: string[]): string => services().i18n.tr(key, zhTW, ...args);
        const nameKey = cityTributeNameKey(offer.cityId);
        const card = cityUpgradePromptCard(offer, cityTributeNameOf(tr)(offer.cityId), nameKey);
        const surface = new EventModalView(() => this._ctx.node(), {
            rootName: 'SeasonStoryHost',
            optionNames: ['btnStoryOptionA', 'btnStoryOptionB'],
            skins: new UISkinResolver(),
            raise: (root) => this._ctx.bringNodeToFront(root),
        });
        let following = false;
        const job: EventModalJob = {
            present: () => {
                const { session } = services();
                const model = seasonStoryCardModel(card, tr);
                // 排隊期間已升級或已提示過就不出
                if (!model || session.cityUpgradePrompt()?.cityId !== offer.cityId) return Promise.resolve();
                return surface.show(model).then(async (picked) => {
                    // null＝換場時被收掉，不算提示過
                    if (picked === null) return;
                    session.markCityUpgradePrompted(offer.cityId);
                    if (picked !== 0 || this._disposed) return;
                    following = true;
                    try { await this._upgradeFromPrompt(offer); } finally { following = false; }
                });
            },
            isShowing: () => surface.active || following,
            cancel: () => { surface.dismiss(); },
        };
        void this._enqueue('story-card', this._ctx.season(), { type: 'custom', job });
    }

    /** 走現有升級確認（確認框 → 壓存檔 → 升級 → 存一次）；要選大城類型的步驟開各城收益總表讓玩家選 */
    private async _upgradeFromPrompt(offer: CityUpgradePrompt): Promise<void> {
        const { session } = services();
        const tr = (key: string, zhTW: string, ...args: string[]): string => services().i18n.tr(key, zhTW, ...args);
        const node = this._ctx.node();
        const host = node.scene?.getComponentInChildren(Canvas)?.node ?? node;
        const save = async (): Promise<void> => { if (session.hasSaveService) await session.save(); };
        const view = session.cityExpView(offer.cityId);
        if (!view) return;
        if (offer.chooseType) {
            await new Promise<void>((resolve) => {
                openCityTributeTable(host, session.cityTributeTableSnapshot(offer.cityId), tr, {
                    hold: () => session.holdActionSaves(),
                    autoAppoint: () => session.autoAppointOfficersRealm(),
                    toast: (message) => this._ctx.toast?.(message),
                    closed: resolve,
                    upgrade: { view: (id) => session.cityExpView(id), apply: (id, t) => session.applyCityUpgrade(id, t), save },
                });
            });
            return;
        }
        const result = await cityUpgradeConfirmPress({
            hold: () => session.holdActionSaves(),
            apply: (id, t) => session.applyCityUpgrade(id, t),
            save,
            confirm: () => askCityUpgradeConfirm(host, view, undefined, tr),
        }, offer.cityId);
        if (!result || this._disposed) return;
        if (!result.ok) { if ('reason' in result) this._ctx.toast?.(result.reason); return; }
        const posts = view.gains.find((g) => g.id === 'officers')?.to ?? '';
        this._ctx.toast?.(tr('ui.city_upgrade.done_posts', '{0}升為{1}，官職格開到 {2} 格', cityTributeNameOf(tr)(offer.cityId), offer.nextTier.name, String(posts)));
        // 開場故事接著走升級那張卡
        this.story(session.pendingSeasonStories().filter((next) => next.id.startsWith('OPENING_')));
    }

    /** 看過紀錄走 story.trigger（既有 storyMeta）；失敗只記 log，下次進大廳同一季會再出 */
    private async _recordStorySeen(card: SeasonStoryCard): Promise<void> {
        try {
            // 開場故事不在劇本表裡，直接記看過
            if (card.id.startsWith('OPENING_')) {
                const { session } = services();
                await session.markOpeningStorySeen(card.id);
                // 故事接著走（例如一起做完事就提醒升城）；同一張不重出
                this.story(session.pendingSeasonStories().filter((next) => next.id.startsWith('OPENING_') && next.id !== card.id));
                return;
            }
            await services().loadBloodlineRuleTables(); // 劇本表是延遲載入
            const { api, session } = services();
            const done = await api.cmd('story.trigger', { storyId: seasonStoryId(card.id), refId: String(session.gameTime.totalSeasonsElapsed) });
            if (isApiFail(done)) { UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] season story record failed', done.reason); return; }
            settleEntrustedChild((message) => this._ctx.toast?.(message));
            // story.trigger 只改記憶體，接著存檔
            if (session.hasSaveService) await session.save();
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] season story record failed', error);
        }
    }

    /** 他國提議小卡：第一顆鈕「前往」才呼叫 go；輪到它時提議已回覆就不出 */
    public proposal(model: EventModalModel, stillPending: () => boolean, go: () => void): void {
        if (this._disposed) return;
        const surface = new EventModalView(() => this._ctx.node(), {
            rootName: 'RivalProposalHost',
            optionNames: ['btnProposalGo', 'btnProposalLater'],
            skins: new UISkinResolver(),
            raise: (root) => this._ctx.bringNodeToFront(root),
        });
        const job: EventModalJob = {
            present: () => (stillPending()
                ? surface.show(model).then((picked) => { if (picked === 0) go(); })
                : Promise.resolve()),
            isShowing: () => surface.active,
            cancel: () => { surface.dismiss(); },
        };
        void this._enqueue('story-card', this._ctx.season(), { type: 'custom', job });
    }

    private _seasonCardOpen = false;

    /** 點大廳季節牌：本季效果與趕路倒數；排進同一條佇列，已經開著就不再疊一張 */
    public seasonCard(model: EventModalModel): void {
        if (this._disposed || this._seasonCardOpen) return;
        this._seasonCardOpen = true;
        const surface = new EventModalView(() => this._ctx.node(), {
            rootName: 'SeasonPlateHost',
            optionNames: ['btnSeasonCardClose', 'btnSeasonCardOther'],
            skins: new UISkinResolver(),
            raise: (root) => this._ctx.bringNodeToFront(root),
        });
        const job: EventModalJob = {
            present: () => surface.show(model).then(() => { this._seasonCardOpen = false; }),
            isShowing: () => surface.active,
            cancel: () => { this._seasonCardOpen = false; surface.dismiss(); },
        };
        void this._enqueue('story-card', this._ctx.season(), { type: 'custom', job });
    }

    /** 阿米十封名帖：排在同一條佇列；一次只排一件 */
    private _amiQueued = false;

    public amiTenLetters(job: EventModalJob): void {
        if (this._disposed || this._amiQueued) return;
        this._amiQueued = true;
        const present = job.present.bind(job);
        void this._enqueue('story-card', this._ctx.season(), { type: 'custom', job: { ...job, present: () => present().finally(() => { this._amiQueued = false; }) } });
    }

    /** Host for SeasonEventPopupController; `respond` is wired to the controller by the caller */
    public seasonEventHost(respond: (optionIndex: 0 | 1) => Promise<void>): SeasonEventModalHost {
        const surface = new EventModalView(() => this._ctx.node(), {
            rootName: 'SeasonEventHost',
            optionNames: ['btnEventOptionA', 'btnEventOptionB'],
            skins: new UISkinResolver(),
            raise: (root) => this._ctx.bringNodeToFront(root),
        });
        return new SeasonEventModalHost({
            surface,
            respond,
            enqueue: (job) => { void this._enqueue('season-event', this._ctx.season(), { type: 'custom', job }); },
            onError: (error) => { UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] season event resolve failed', error); },
        });
    }

    public dispose(): void {
        this._disposed = true;
        this._stopTicking();
        this._coordinator.dispose();
        this._domestic.dispose();
    }

    private _enqueue(kind: EventModalKind, season: number | null, modal: LobbyModal): Promise<void> {
        if (this._disposed) return Promise.resolve();
        this._startTicking();
        return this._coordinator.enqueue(kind, season, modal);
    }

    private _jobFor(payloads: readonly LobbyModal[]): EventModalJob {
        const [first] = payloads;
        if (first.type === 'custom') return first.job;
        if (first.type === 'reward') {
            const screen = this._ctx.rewards();
            return {
                present: () => Promise.all(first.notices.map((notice) => screen.show(notice, true))).then(() => undefined),
                // Waiting for another reward screen to close counts as showing, so it is not dropped
                isShowing: () => screen.node.isValid && (screen.isOpen || screen.isBusy),
                cancel: () => { if (screen.node.isValid) screen.close(); },
            };
        }
        const cues: OutcomeCue[] = [];
        for (const modal of payloads) if (modal.type === 'domestic') cues.push(modal.cue);
        const node = this._ctx.node();
        const host = node.scene?.getComponentInChildren(Canvas)?.node ?? node;
        return {
            present: () => this._domestic.show(host, cues[0], cues.slice(1)),
            isShowing: () => this._domestic.active,
            cancel: () => { this._domestic.dismiss(); },
        };
    }

    private _startTicking(): void {
        if (this._ticking) return;
        this._ticking = true;
        this._ctx.holdBanners?.(true);
        director.on(Director.EVENT_BEFORE_UPDATE, this._tick, this);
    }

    private _stopTicking(): void {
        if (!this._ticking) return;
        this._ticking = false;
        this._ctx.holdBanners?.(false);
        director.off(Director.EVENT_BEFORE_UPDATE, this._tick, this);
    }

    private _tick(): void {
        this._coordinator.tick(Math.min(MAX_TICK_MS, game.deltaTime * 1000));
        if (this._coordinator.isIdle()) this._stopTicking();
        // Toasts keep playing while the queue waits: they are the feedback of the window the player is in
        else this._ctx.holdBanners?.(!this._coordinator.isHeld());
    }
}
