// @spec-source → 新手開場規格書 OPEN-05 / PROG-2-9010
import { heldOpeningNotices } from './HeldOpeningNotices';
import type { Node } from 'cc';
import type { GameSession } from '../../core/managers/GameSession';
import type { GachaConfig } from '../../core/models/GachaConfig';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import type { OpeningFlowEvent } from '../../core/config/OpeningFlowConfig';
import { DestinyOpeningController, saveOrMoveOn, type DestinyPoolView, type StarterYouthOption } from './DestinyOpeningController';
import { OnboardingFlowController } from './OnboardingFlowController';
import { firstYearOnboardingView } from './FirstYearOnboardingCard';
import { DESTINY_LOCKED_EVENT_TYPE, destinyLockedEvent } from '../../core/systems/DestinyOpening';
import { DESTINY_POOL_ID } from '../../core/systems/DestinyPool';
import { shouldShowOpeningLetter } from '../../core/systems/OpeningLetter';
import { OPENING_BEAUTY_POOL_ID, rollOpeningBeauty } from '../../core/systems/OpeningBeauty';
import { isYouthGeneral } from '../../core/services/StarterYouthService';
import { applyFlowView } from './NurtureFlowViewApplier';
import { services } from '../../core/managers/ServiceLoader';
import { grantPlayerOriginGift } from './PlayerOriginOpening';
import { loadRecruitLine, topRarityGeneralId } from '../../core/dialogue/RecruitLineSpeech';

/** Scene supplies the existing Cocos host; tests need only these used capabilities. */
export interface LobbyOpeningPanelHost {
    node: Node;
    binder: Parameters<typeof applyFlowView>[0] | null;
}

export interface LobbyOpeningPanelPorts {
    session: () => GameSession;
    generals: () => readonly GeneralConfig[];
    /** 新局，或讀檔後開場尚未播完 */
    isNewPlayer: () => boolean;
    /** 大廳面板是否已掛完；開場優先掛載時新手引導要等它（引導指向大廳按鈕，PROG-2-2223）。未提供視為已就緒 */
    lobbyReady?: () => boolean;
    loadGachaConfig: () => Promise<GachaConfig[]>;
    mountHost: (name: string, screen: string, bindings: { buttonId: string; handler: () => void }[]) => Promise<LobbyOpeningPanelHost>;
    bringToFront: (node: Node) => void;
    refreshSeasonHud: () => void;
    notifyBeauty: (name: string) => void;
    /** 開局投靠的少年名將到了：提示他幾歲、年底滿 15 歲可入學（PROG-2-9194） */
    notifyStarterYouth?: (name: string) => void;
    canNotifyBeauty?: () => boolean;
    advanceOpening: (event: OpeningFlowEvent) => void;
    /**
     * 宿命池（PROG-2-2243）：用轉蛋系統的十連結果畫面顯示這一輪，按鈕只有重轉／確定。
     * 每次重轉、確定失敗都會再呼叫一次重畫；回傳畫面節點供維持最上層。未提供則略過宿命池。
     */
    presentDestinyPool?: (view: DestinyPoolView, actions: { reroll: () => void; confirm: () => void }) => Promise<Node | null>;
    /**
     * 開局前三選一挑少年名將（PROG-2-9194）：宿命池按「確定」後先出這一步，挑完才開新局。
     * 回傳選中的成年版武將 id；未提供時用設定的預設人選。
     */
    pickStarterYouth?: (options: readonly StarterYouthOption[]) => Promise<string>;
    /** 宿命池抽一輪走共通 API（reward.roll，draw.slots）：回傳十位武將 id；未提供或回 null 時用本機抽法 */
    rollDestinyRound?: () => Promise<readonly string[] | null>;
    /** 抽宿命池太久：跳重試提示，玩家按下才 resolve */
    askDestinyRollRetry?: (retried: boolean) => Promise<void>;
    /** 第一年新流程開局失敗（畫面上沒有別的可按）：出重試鈕，玩家按下才 resolve */
    askOpeningRetry?: () => Promise<void>;
    /** 確定開局後收掉宿命池畫面 */
    closeDestinyPool?: () => void;
    /**
     * 開局後最高稀有度新武將說一句 recruit_intro（PROG-2-11302）：回傳台詞文字，取不到回 null（退回既有登場台詞，不另外顯示）。
     * 未提供時用 services() 的台詞來源。
     */
    recruitIntroLine?: (generalId: string) => Promise<string | null>;
    /** 顯示招募台詞的 toast；未提供時送 SHOW_TOAST 事件 */
    showToast?: (message: string) => void;
    /** 開場信件的標題與本文（已查好 i18n 的字串） */
    openingLetterText?: () => { title: string; body: string; button?: string };
    /** 開場信整頁（字級固定、可捲）；沒給就不出信 */
    openingLetterPage?: (text: { title: string; body: string; button?: string }, onClose: () => void) => LetterPage;
    /** 開場面板完成顯示／退場後，通知宿主重查延後彈窗。 */
    onOverlayChanged?: () => void;
    warn: (message: string, error?: unknown) => void;
    focusTutorial?: (host: LobbyOpeningPanelHost, step: number) => void;
    /** 每次重整新手引導後通知（教學剛結束時用來接「去出征」提示，PROG-2-10067） */
    onOnboardingRefreshed?: () => void;
}

/** 背景重試用完仍沒存到時的提示（鍵見 i18n-requests/save-retry-1227c.json） */
export function saveRetryFailedText(): string {
    try { return services().i18n.tr('ui.save.retry_failed', SAVE_RETRY_FAILED_ZH); } catch { return SAVE_RETRY_FAILED_ZH; }
}
const SAVE_RETRY_FAILED_ZH = '存檔沒有成功，之後自動存檔時會再試一次';

type LetterPage = { readonly node?: Node; front(): void; destroy(): void };

/** 大廳開場面板接線；Scene 保留 Cocos 掛載與公開入口。 */
export class LobbyOpeningPanels {
    private _onboarding: OnboardingFlowController | null = null;
    private _onboardingHost: LobbyOpeningPanelHost | null = null;
    /** 語系載好、可以出信了（mountOpeningLetter 之後） */
    private _letterMounted = false;
    private _letterPage: LetterPage | null = null;
    private _destiny: DestinyOpeningController | null = null;
    /** 宿命池畫面節點（轉蛋結果畫面的宿主） */
    private _destinyNode: Node | null = null;
    /** 宿命池開局後已推進開場；只推進一次 */
    private _destinyAdvanced = false;

    constructor(private readonly _ports: LobbyOpeningPanelPorts) {}

    /** 目前顯示中的開場面板節點（宿命轉蛋、新手引導、開場信整頁），由下到上，供宿主維持最上層（PROG-2-2223）。 */
    public activeHostNodes(): Node[] {
        const nodes: Node[] = [];
        if (this._destinyNode?.active && !this._destinyAdvanced) nodes.push(this._destinyNode);
        if (this._onboardingHost?.node.active) nodes.push(this._onboardingHost.node);
        // 信是整頁彈窗，排最後：其他開場面板（含擋點擊的底板）不可蓋住它（1227-c）
        const page = this._letterPage?.node;
        if (page?.active) nodes.push(page);
        return nodes;
    }

    /** The mounted onboarding tutorial host (null until mountOnboarding has finished) */
    public get onboardingHost(): LobbyOpeningPanelHost | null {
        return this._onboardingHost;
    }

    public async mountOnboarding(): Promise<void> {
        this._onboarding = new OnboardingFlowController({
            // 結算畫面還開著時不出引導，避免疊在結算上（PROG-2-2236）
            ready: () => (this._ports.lobbyReady?.() ?? true) && this._letterPage === null
                && (!this._ports.isNewPlayer() || this._destiny?.started === true),
            state: () => this._ports.session().onboarding,
            firstYear: () => this._ports.session().isReworkSave?.() === true,
            acknowledge: segmentId => this._ports.session().acknowledgeOnboarding(segmentId),
            // 缺鍵回傳原鍵，OnboardingFlowController 會改用繁中後備
            t: key => {
                try { return services().i18n.t(key); } catch { return key; }
            },
        });
        this._onboardingHost = await this._ports.mountHost('OnboardingTutorialHost', 'onboarding-tutorial-screen', [
            { buttonId: 'btnNextTutorial', handler: () => { void this.nextTutorial(); } },
        ]);
        this.refreshOnboarding();
    }

    /** 與季報共用宿主的開場守衛；出場介紹或教學未結束時保留通知。 */
    public flushPendingBeauty(): void {
        if (this._ports.canNotifyBeauty?.() === false) return;
        if (heldOpeningNotices.beauty) {
            const name = heldOpeningNotices.beauty;
            heldOpeningNotices.beauty = null;
            this._ports.notifyBeauty(name);
        }
        if (heldOpeningNotices.starterYouth) {
            const childName = heldOpeningNotices.starterYouth;
            heldOpeningNotices.starterYouth = null;
            this._ports.notifyStarterYouth?.(childName);
        }
    }

    public refreshOnboarding(): void {
        this.flushPendingBeauty();
        const host = this._onboardingHost;
        const onboarding = this._onboarding;
        if (!host || !onboarding) return;
        host.node.active = onboarding.shouldShow();
        this._ports.onOverlayChanged?.();
        this._ports.onOnboardingRefreshed?.();
        if (!host.node.active) return;
        this._ports.bringToFront(host.node);
        const view = onboarding.getFlowView();
        const firstYear = this._ports.session().isReworkSave?.() === true;
        if (host.binder) applyFlowView(host.binder, firstYear ? firstYearOnboardingView(view, (k, f) => services().i18n.tr(k, f)) : view);
        this._ports.focusTutorial?.(host, this._ports.session().onboarding.nextIndex);
    }

    public async nextTutorial(): Promise<void> {
        if (!this._onboarding) return;
        // 先收卡片再存檔：本機儲存卡住時按了也要有反應；沒存成功時 refresh 會再端出來
        if (this._onboardingHost) this._onboardingHost.node.active = false;
        try {
            await this._onboarding.next();
        } catch (error) {
            this._ports.warn('[LobbyScene] 新手引導存檔失敗', error);
        } finally {
            this.refreshOnboarding();
        }
    }

    /**
     * 開場信件（PROG-2-1305）。新局在第一幕後由 openLetterThen 開信，關信後才接下一步
     * （PROG-2-2222：信 → 六名將登場 → 宿命轉蛋）；舊玩家未讀照常顯示。已讀後不再自動開；關閉時記為已讀並存檔。
     * 信只有整頁彈窗一個節點，沒有底下的版型宿主（1227-c）。
     */
    public async mountOpeningLetter(): Promise<void> {
        this._letterMounted = true;
        this.refreshOpeningLetter();
    }

    public refreshOpeningLetter(): void {
        if (!this._letterMounted) return;
        const ready = this._afterLetter !== null || (!this._ports.isNewPlayer() && (this._ports.lobbyReady?.() ?? true));
        if (!ready || !shouldShowOpeningLetter(this._ports.session().openingLetter)) {
            this._closeLetterPage();
            this._ports.onOverlayChanged?.();
            return;
        }
        if (this._letterPage) this._letterPage.front();
        else {
            // 信裡寫「就按下：XXX」，按鈕字要跟信對得上（字由語系鍵 copy.letter.opening.button 決定）
            const text = this._ports.openingLetterText?.() ?? { title: '', body: '' };
            try {
                this._letterPage = this._ports.openingLetterPage?.(text, () => { void this.closeOpeningLetter(); }) ?? null;
            } catch (error) {
                this._ports.warn('[LobbyScene] 開場信件顯示失敗', error);
            }
            // 引導卡等信讀完才出（它的底板會擋住整個畫面）
            if (this._letterPage && this._onboardingHost?.node.active) this.refreshOnboarding();
        }
        this._ports.onOverlayChanged?.();
    }

    public async closeOpeningLetter(): Promise<void> {
        this._closeLetterPage();
        // 已讀旗標在呼叫當下就改好；不等存檔寫完，本機儲存卡住時按了也要往下走
        const failed = (error: unknown): void => this._ports.warn('[LobbyScene] 開場信件已讀存檔失敗', error);
        try {
            void this._ports.session().markOpeningLetterSeen().catch(failed);
        } catch (error) {
            failed(error);
        }
        const next = this._afterLetter;
        this._afterLetter = null;
        this._ports.onOverlayChanged?.();
        if (this._onboarding) this.refreshOnboarding();
        next?.();
    }

    private _closeLetterPage(): void {
        this._letterPage?.destroy();
        this._letterPage = null;
    }

    public async mountDestiny(): Promise<void> {
        const config = await this._ports.loadGachaConfig();
        const heroPool = (Array.isArray(config) ? config : []).find(pool => pool.poolId === DESTINY_POOL_ID);
        if (!heroPool) {
            this._ports.warn('[LobbyScene] 找不到 destiny-pool 轉蛋設定，略過宿命轉蛋');
            return;
        }
        const beautyPool = (Array.isArray(config) ? config : []).find(pool => pool.poolId === OPENING_BEAUTY_POOL_ID);
        const session = this._ports.session();
        this._destiny = new DestinyOpeningController({
            config: () => heroPool,
            beauty: () => rollOpeningBeauty(beautyPool, this._ports.generals(), session.randomSource),
            generals: () => this._ports.generals(),
            session,
            random: session.randomSource,
            seed: () => Math.floor(session.randomSource() * 4294967296),
            rollRound: this._ports.rollDestinyRound ? () => this._ports.rollDestinyRound!() : undefined,
            pickYouth: this._ports.pickStarterYouth ? options => this._ports.pickStarterYouth!(options) : undefined,
            onError: message => this._ports.showToast?.(message),
            // 出身禮物：選出身那步只記 id，新局開好（被 startNewGame 洗過）之後才發，且每次開新局只發一次
            onNewGame: () => grantPlayerOriginGift(session.playerOriginId),
            // 禮物慢回：只再存檔、不重發
            onGiftLate: () => {
                if (!session.hasSaveService) return;
                void saveOrMoveOn(() => session.save(), error => {
                    this._ports.warn('[LobbyScene] 開局禮物入帳後存檔重試仍失敗', error);
                    this._ports.showToast?.(saveRetryFailedText());
                }, true);
            },
            askRollRetry: this._ports.askDestinyRollRetry ? retried => this._ports.askDestinyRollRetry!(retried) : undefined,
            onStarted: async () => {
                // 期限內失敗照舊（提示、按確定重試）；卡住就往下，背景重試每次存當下進度
                if (session.hasSaveService) {
                    await saveOrMoveOn(() => session.save(), error => {
                        this._ports.warn('[LobbyScene] 開局存檔重試仍失敗', error);
                        this._ports.showToast?.(saveRetryFailedText());
                    });
                }
                const beautyId = this._destiny?.beautyId;
                const beautyName = beautyId ? this._ports.generals().find(g => g.id === beautyId)?.name : null;
                if (beautyName) {
                    heldOpeningNotices.beauty = beautyName;
                }
                // 六少年開局不是「投靠」，不發那則提示
                const starterChild = session.isReworkSave?.() === true ? undefined : session.roster.find(g => isYouthGeneral(g));
                if (starterChild) {
                    heldOpeningNotices.starterYouth = starterChild.name;
                }
                this.flushPendingBeauty();
                this._ports.refreshSeasonHud();
            },
        });
    }

    /**
     * 新局開信，讀完關掉才執行 next（PROG-2-2222：信之後接六名將登場）。
     * 信已讀、還沒掛或畫不出來時直接執行 next，不讓開場卡住。
     */
    public openLetterThen(next: () => void): void {
        if (this._letterMounted && shouldShowOpeningLetter(this._ports.session().openingLetter)) {
            this._afterLetter = next;
            this.refreshOpeningLetter();
            if (this._letterPage) return;
            this._afterLetter = null;
        }
        next();
    }

    /** 打開宿命池：第一次自動轉一輪；設定載入失敗、沒有畫面接口時回 false */
    public openDestiny(): boolean {
        if (!this._destiny || !this._ports.presentDestinyPool) return false;
        const destiny = this._destiny;
        if (this._ports.session().isReworkSave?.() === true) {
            // 第一年新流程：不抽、不出宿命池畫面，開好局就離開這一幕
            void this._startFirstYear(destiny);
            return true;
        }
        if (destiny.state.phase === 'idle' && this._ports.rollDestinyRound) {
            void destiny.rollAsync().then(() => this._presentDestiny());
            return true;
        }
        if (destiny.state.phase === 'idle') destiny.roll();
        void this._presentDestiny();
        return true;
    }

    /** 開局中或等玩家按重試：這段期間再叫開場不重複開局 */
    private _startingFirstYear = false;

    private async _startFirstYear(destiny: DestinyOpeningController): Promise<void> {
        if (this._startingFirstYear) return;
        this._startingFirstYear = true;
        try {
            while (!this._destinyAdvanced) {
                if (await destiny.startWithoutDraw()) { this._leaveDestiny({ type: DESTINY_LOCKED_EVENT_TYPE }); return; }
                if (!this._ports.askOpeningRetry) return;
                await this._ports.askOpeningRetry();
            }
        } finally {
            this._startingFirstYear = false;
        }
    }

    /** Redraw the current destiny round after the result screen was rebuilt; no-op before the first roll or once closed. */
    public async redrawDestiny(): Promise<void> {
        if (!this._destiny || this._destinyAdvanced || this._destiny.state.phase === 'idle') return;
        await this._presentDestiny();
    }

    /** 新局信件讀完後要接著做的下一步 */
    private _afterLetter: (() => void) | null = null;

    private async _presentDestiny(): Promise<void> {
        const destiny = this._destiny;
        const present = this._ports.presentDestinyPool;
        if (!destiny || !present) return;
        try {
            this._destinyNode = await present(destiny.getView(), {
                reroll: () => {
                    if (destiny.waitingRoll) { this._showRollWaiting(); return; }
                    if (!this._ports.rollDestinyRound) { if (destiny.reroll()) void this._presentDestiny(); return; }
                    void destiny.rerollAsync().then((ok) => { if (ok) void this._presentDestiny(); });
                },
                confirm: () => {
                    if (destiny.waitingRoll) { this._showRollWaiting(); return; }
                    void destiny.confirm().then(() => this.afterDestinyAction());
                },
            });
            if (this._destinyNode) this._ports.bringToFront(this._destinyNode);
        } catch (error) {
            this._ports.warn('[LobbyScene] 宿命池畫面顯示失敗', error);
        }
    }

    /** 重轉的結果還沒回來，舊畫面上的鈕按了要有回應 */
    private _showRollWaiting(): void {
        let text = '載入中...';
        try { text = services().i18n.tr('ui.loading', text); } catch { /* 用後備字 */ }
        this._ports.showToast?.(text);
    }

    private afterDestinyAction(): void {
        this.refreshOnboarding();
        this.refreshOpeningLetter();
        const destiny = this._destiny;
        if (!destiny?.started) {
            void this._presentDestiny();
            return;
        }
        if (this._destinyAdvanced) return;
        this._leaveDestiny(destinyLockedEvent(destiny.state));
        void this._announceRecruitIntro(destiny.state.rolled);
    }

    /** 離開宿命轉蛋幕（只一次） */
    private _leaveDestiny(event: OpeningFlowEvent | null): void {
        if (this._destinyAdvanced) return;
        this._destinyAdvanced = true;
        this._ports.closeDestinyPool?.();
        if (event) this._ports.advanceOpening(event);
        this.refreshOnboarding();
    }

    /** 十連（本輪）中稀有度最高的那位說一句 recruit_intro；取不到台詞就不出 toast，原有登場台詞照常顯示。 */
    private async _announceRecruitIntro(ids: readonly string[]): Promise<void> {
        const generalId = topRarityGeneralId(ids, this._ports.generals());
        if (!generalId) return;
        const line = await this._recruitIntroText(generalId).catch(() => null);
        if (!line) return;
        if (this._ports.showToast) this._ports.showToast(line);
        else services().event.emit('SHOW_TOAST', { message: line, duration: 3 });
    }

    private async _recruitIntroText(generalId: string): Promise<string | null> {
        if (this._ports.recruitIntroLine) return this._ports.recruitIntroLine(generalId);
        try {
            const source = services().dialogue.recruitLineSource(() => services().i18n.currentLocale);
            return (await loadRecruitLine(source, generalId, 'recruit_intro'))?.text ?? null;
        } catch {
            return null;
        }
    }
}
