// @spec-source → 新手開場規格書 OPEN-05 / PROG-2-9010
import type { Node } from 'cc';
import type { GameSession } from '../../core/managers/GameSession';
import type { GachaConfig } from '../../core/models/GachaConfig';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import type { OpeningFlowEvent } from '../../core/config/OpeningFlowConfig';
import { DestinyOpeningController, type DestinyPoolView, type StarterYouthOption } from './DestinyOpeningController';
import { OnboardingFlowController } from './OnboardingFlowController';
import { destinyLockedEvent } from '../../core/systems/DestinyOpening';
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
    /** 開場信整頁（字級固定、可捲）；沒給就用版型面板 */
    openingLetterPage?: (host: Node, text: { title: string; body: string; button?: string }, onClose: () => void) => LetterPage;
    /** 開場面板完成顯示／退場後，通知宿主重查延後彈窗。 */
    onOverlayChanged?: () => void;
    warn: (message: string, error?: unknown) => void;
    focusTutorial?: (host: LobbyOpeningPanelHost, step: number) => void;
    /** 每次重整新手引導後通知（教學剛結束時用來接「去出征」提示，PROG-2-10067） */
    onOnboardingRefreshed?: () => void;
}

type LetterPage = { readonly node?: Node; front(): void; destroy(): void };

/** 大廳開場面板接線；Scene 保留 Cocos 掛載與公開入口。 */
export class LobbyOpeningPanels {
    private _onboarding: OnboardingFlowController | null = null;
    private _onboardingHost: LobbyOpeningPanelHost | null = null;
    private _openingLetterHost: LobbyOpeningPanelHost | null = null;
    private _letterPage: LetterPage | null = null;
    private _destiny: DestinyOpeningController | null = null;
    /** 宿命池畫面節點（轉蛋結果畫面的宿主） */
    private _destinyNode: Node | null = null;
    private _pendingBeauty: string | null = null;
    private _pendingStarterYouth: string | null = null;
    /** 宿命池開局後已推進開場；只推進一次 */
    private _destinyAdvanced = false;

    constructor(private readonly _ports: LobbyOpeningPanelPorts) {}

    /** 目前顯示中的開場面板節點（信件、宿命轉蛋、新手引導），供宿主維持最上層（PROG-2-2223）。 */
    public activeHostNodes(): Node[] {
        const nodes = [this._openingLetterHost, this._onboardingHost]
            .filter((host): host is LobbyOpeningPanelHost => host !== null && host.node.active)
            .map(host => host.node);
        // 整頁信與開信宿主同層：宿主全空卻擋點擊，重排層序時整頁要緊跟著蓋回它上面（1227-c）
        const page = this._letterPage?.node;
        if (page && this._openingLetterHost?.node.active) nodes.splice(1, 0, page);
        if (this._destinyNode?.active && !this._destinyAdvanced) nodes.splice(1, 0, this._destinyNode);
        return nodes;
    }

    /** The mounted onboarding tutorial host (null until mountOnboarding has finished) */
    public get onboardingHost(): LobbyOpeningPanelHost | null {
        return this._onboardingHost;
    }

    public async mountOnboarding(): Promise<void> {
        this._onboarding = new OnboardingFlowController({
            // 結算畫面還開著時不出引導，避免疊在結算上（PROG-2-2236）
            ready: () => (this._ports.lobbyReady?.() ?? true)
                && (!this._ports.isNewPlayer() || this._destiny?.started === true),
            state: () => this._ports.session().onboarding,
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
        if (this._pendingBeauty) {
            const name = this._pendingBeauty;
            this._pendingBeauty = null;
            this._ports.notifyBeauty(name);
        }
        if (this._pendingStarterYouth) {
            const childName = this._pendingStarterYouth;
            this._pendingStarterYouth = null;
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
        if (host.binder) applyFlowView(host.binder, onboarding.getFlowView());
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
     * 開場信件面板（PROG-2-1305）。新局在第一幕後由 openLetterThen 開信，關信後才接下一步
     * （PROG-2-2222：信 → 六名將登場 → 宿命轉蛋）；舊玩家未讀照常顯示。已讀後不再自動開；關閉時記為已讀並存檔。
     */
    public async mountOpeningLetter(): Promise<void> {
        this._openingLetterHost = await this._ports.mountHost('OpeningLetterHost', 'opening-letter-screen', [
            { buttonId: 'btnCloseOpeningLetter', handler: () => { void this.closeOpeningLetter(); } },
        ]);
        this.refreshOpeningLetter();
    }

    public refreshOpeningLetter(): void {
        const host = this._openingLetterHost;
        if (!host) return;
        const ready = this._afterLetter !== null || (!this._ports.isNewPlayer() && (this._ports.lobbyReady?.() ?? true));
        const show = ready && shouldShowOpeningLetter(this._ports.session().openingLetter);
        host.node.active = show;
        this._ports.onOverlayChanged?.();
        if (!show) { this._closeLetterPage(); return; }
        this._ports.bringToFront(host.node);
        if (host.binder) {
            const text = this._ports.openingLetterText?.() ?? { title: '', body: '' };
            // 信裡寫「就按下：XXX」，按鈕字要跟信對得上（字由語系鍵 copy.letter.opening.button 決定，12/22 起改中性字，見 i18n-requests/newbie-opening-1222.json）；沒給 button 就維持版面原字
            host.binder.setTexts({ openingLetterTitle: text.title, openingLetterBody: text.body, ...(text.button ? { btnCloseOpeningLetterLabel: text.button } : {}) });
        }
        if (this._letterPage) {
            // 轉向重建會把版型面板的子節點長回來：再藏一次
            for (const child of host.node.children ?? []) child.active = false;
            this._letterPage.front();
        }
        else if (this._ports.openingLetterPage) {
            const text = this._ports.openingLetterText?.() ?? { title: '', body: '' };
            this._letterPage = this._ports.openingLetterPage(host.node, text, () => { void this.closeOpeningLetter(); });
        }
    }

    public async closeOpeningLetter(): Promise<void> {
        const host = this._openingLetterHost;
        if (host) host.node.active = false;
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
            onStarted: async () => {
                if (session.hasSaveService) await session.save();
                const beautyId = this._destiny?.beautyId;
                const beautyName = beautyId ? this._ports.generals().find(g => g.id === beautyId)?.name : null;
                if (beautyName) {
                    this._pendingBeauty = beautyName;
                }
                const starterChild = session.roster.find(g => isYouthGeneral(g));
                if (starterChild) {
                    this._pendingStarterYouth = starterChild.name;
                }
                this.flushPendingBeauty();
                this._ports.refreshSeasonHud();
            },
        });
    }

    /**
     * 新局開信，讀完關掉才執行 next（PROG-2-2222：信之後接六名將登場）。
     * 信已讀或面板沒掛上時直接執行 next，不讓開場卡住。
     */
    public openLetterThen(next: () => void): void {
        if (this._openingLetterHost && shouldShowOpeningLetter(this._ports.session().openingLetter)) {
            this._afterLetter = next;
            this.refreshOpeningLetter();
            return;
        }
        next();
    }

    /** 打開宿命池：第一次自動轉一輪；設定載入失敗、沒有畫面接口時回 false */
    public openDestiny(): boolean {
        if (!this._destiny || !this._ports.presentDestinyPool) return false;
        const destiny = this._destiny;
        if (destiny.state.phase === 'idle' && this._ports.rollDestinyRound) {
            void destiny.rollAsync().then(() => this._presentDestiny());
            return true;
        }
        if (destiny.state.phase === 'idle') destiny.roll();
        void this._presentDestiny();
        return true;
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
                    if (!this._ports.rollDestinyRound) { if (destiny.reroll()) void this._presentDestiny(); return; }
                    void destiny.rerollAsync().then((ok) => { if (ok) void this._presentDestiny(); });
                },
                confirm: () => { void destiny.confirm().then(() => this.afterDestinyAction()); },
            });
            if (this._destinyNode) this._ports.bringToFront(this._destinyNode);
        } catch (error) {
            this._ports.warn('[LobbyScene] 宿命池畫面顯示失敗', error);
        }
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
        this._destinyAdvanced = true;
        this._ports.closeDestinyPool?.();
        const event = destinyLockedEvent(destiny.state);
        if (event) this._ports.advanceOpening(event);
        this.refreshOnboarding();
        void this._announceRecruitIntro(destiny.state.rolled);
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
