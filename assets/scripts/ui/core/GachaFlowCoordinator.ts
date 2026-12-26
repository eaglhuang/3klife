// @spec-source → 轉蛋系統.md (doc_spec_0042)；PROG-2-1429 依建檔紀錄補標出處
import { tapGuard } from '../../core/systems/TapGuardCore';
import { Button, Color, Graphics, Label, Node, Rect, Sprite, SpriteFrame, UIOpacity, UITransform, Widget, tween } from 'cc';
import { fullScreenPanelScale } from './GachaFullScreenPanel';
import { disableCharCache } from './LabelCjkCache';
import { formatGachaLine, loadGachaLines, type GachaLineTable } from './GachaLines';
import { shouldSwitchShowcase, showcaseDesc } from './GachaShowcaseBanner';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { LocalGachaService, type LocalGachaResultEntry } from '../../core/services/LocalGachaService';
import { UIScreenPreviewHost } from '../components/UIScreenPreviewHost';
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { awaitWithTimeout } from '../../core/utils/AwaitGuard';
import { showGachaHistory, showGachaResults } from '../dev/GachaDevOverlay';
import type { GachaConfig } from '../../core/models/GachaConfig';
import { GachaSystem, type GachaPullOutcome } from '../../core/systems/GachaSystem';
import { GOLD_SUMMON_POOL_ID, TICKET_SUMMON_POOL_ID, registerLocalGachaRules } from '../../core/systems/GachaLocalRules';
import { gachaPoolHeader, gachaPoolTitle } from '../../core/systems/GachaPoolPresentation';
import { bestGachaRevealSfxKey } from '../../core/systems/UiSfxTable';
import { services } from '../../core/managers/ServiceLoader';
import { DESTINY_POOL_ID } from '../../core/systems/DestinyPool';
import { parseGachaMainPools, type GachaCurrencyId, type GachaMainPoolConfig } from '../../core/gacha/GachaApi';
import { pullByQuote, type RewardGachaPort, type RewardGachaPullOutcome } from '../../core/gacha/RewardGachaPull';
import { isInstructorPullCancelled, portCostText } from '../../core/gacha/InstructorGachaScreen';
import {
    commercialDisplayTier, countPullResultRarities, coverCropRect, fitContain, heroRarityText, pickTopGachaResult, pullResultRarityLabel,
    raritySummaryCellActives, raritySummarySlots, renderedBoxAspect, heroBustCropRect,
} from './GachaResultRanking';
import { amiBagLaterFor, amiBagModeFor, type AmiBagContext } from './AmiLetterBagGate';
import { runAmiBag } from './AmiLetterBagModel';
import { showAmiLetterBag } from '../coreux/AmiLetterBag';
import { gachaTenSubtitle, isPlainBatch, leaveConfirm, rerollConfirm } from '../../core/systems/GachaTenPortraitModel';
import { dressLayoutButton, drawHeroRays, drawRoyalBackdrop, openTenConfirm, playReveal } from './GachaTenPortraitFx';
import { buildHeroSlotAliases, buildResultSlotAliases, gachaCardStars, gachaLayoutNodeSlotId, toGachaCardTier } from './GachaResultCardTheme';
import { gachaResultBadges, gachaResultText, gachaResultTitle, type GachaResultBadge, type GachaResultTextKey } from '../../core/systems/GachaResultTexts';
import { centeredTop } from './GachaFitRules';
import { GACHA_GOLD_SUMMON_COST, repullSpend, syncMainPoolCosts } from '../../core/gacha/GachaButtonRules';
import { loadGeneralAvatar, loadGeneralPortrait, resolveGachaArtId } from './GeneralAvatarLoader';
import { bindAvatarTalk } from './AvatarTalkBubble';
import { MissionSceneArt } from '../mission/MissionScreenBase';
import { DRAW_RESULT_SWITCH } from '../coreux/DrawResultModel';
import { DrawResultPage } from '../coreux/DrawResultPage';
import { drawResultText } from '../coreux/DrawResultText';
import { getTitleI18nKey } from '../../core/models/GeneralIdentity';
import { mountTenPull, type TenPullHandle, type TenPullView } from '../kit/UiTenPull';
import { tenPullHeroTitle } from '../kit/UiTenPullLogic';

export const DEFAULT_POOL_ID = 'GENERAL_STANDARD_01';
/** 傳承卡池（PM 12/18）：卡池未定前不能抽，入口顯示「池未定」 */
export const LINEAGE_CARD_POOL_ENTRY_ID = 'lineage-card';
export const LINEAGE_CARD_POOL_UNDECIDED_KEY = 'gacha.lineage.undecided';

export { GACHA_SCREEN_ID } from './GachaScreenNodes';
export const GACHA_PULL_RESULT_SCREEN_ID = 'gacha-pull-result';

const REPULL_ENABLED_COLOR = new Color(245, 210, 122, 255);

/** 卡片頭像節點名（PROG-2-2247） */
const CARD_PORTRAIT_NODE = 'CardPortrait';

function portraitRarityText(entry: LocalGachaResultEntry): string {
    const tier = commercialDisplayTier(entry);
    return `${pullResultRarityLabel(tier)}　${gachaCardStars(toGachaCardTier(tier))}`;
}
/** 正在說話的那張卡外面的亮框；整頁只有一個，跟著換卡移動 */
const SELECTED_FRAME_NODE = 'SelectedFrame';
/** 結果頁的室內底圖，壓暗後墊在最底下 */
const RESULT_BACKDROP_SCENE = 'gov_hall';
const RESULT_BACKDROP_DIM = 150;

/** 十連結果卡節點（原稿 Design System 3/ui_kits/gacha-pull-result，data-name 指定） */
/** 取同一張貼圖裁成指定寬高比的 SpriteFrame（共用貼圖，只是另一個矩形；不複製像素） */
function cropFrameToAspect(frame: SpriteFrame, aspect: number, cropOf = coverCropRect): SpriteFrame {
    const rect = frame.rect;
    const crop = cropOf(rect.width, rect.height, aspect);
    const cropped = frame.clone();
    cropped.rect = new Rect(rect.x + crop.x, rect.y + crop.y, crop.width, crop.height);
    return cropped;
}

const GACHA_PULL_RESULT_CARDS = Array.from({ length: 10 }, (_, i) => `GachaPullResult_card_${i}`);
/** 統計列三格容器（每格內含文字與綠點），與 raritySummarySlots 的三格一一對應 */
const GACHA_PULL_RESULT_SUMMARY_CELLS = ['GachaPullResult_div_1', 'GachaPullResult_div_3', 'GachaPullResult_div_5'];
const GACHA_PULL_RESULT_CARD_NODE_MAP =GACHA_PULL_RESULT_CARDS.map((card) => ({ rarityId: `${card}_tag`, nameId: `${card}_name`, starsId: `${card}_stars` }));

export interface GachaFlowCoordinatorOptions {
    gachaService: LocalGachaService;
    getHost: () => UIScreenPreviewHost | null;
    getGenerals: () => GeneralConfig[];
    factionFilter: 'all' | 'player' | 'enemy';
    onShowError: (message: string) => void;
    onWalletChanged?: () => void;
    /** shown：結果頁出現（或載入失敗）後完成；會跳彈窗的後續處理要等它，才不會蓋在還沒出來的結果上 */
    onAfterPullSuccess?: (results: LocalGachaResultEntry[], shown: Promise<void>) => void;
    /** 這一輪真正新入冊的武將；不標新／重複的池（支援卡）回 null */
    newIdsOf?: (results: LocalGachaResultEntry[]) => ReadonlySet<string> | null;
    /** 結果頁主按鈕「回大廳」；沒給時沿用 onBackToGacha */
    onBackToLobby?: () => void;
    /** 結果頁告知列的「看升星」；沒給就不顯示 */
    onViewStarUp?: () => void;
    /** 這位武將的初次自我介紹與主角心想；說過或沒有資料回 null */
    introOf?: (generalId: string) => Promise<{ text: string; os: string } | null>;
    /** 查翻譯；缺譯時用 GachaResultTexts 的繁中保底 */
    translate?: (key: string, ...args: string[]) => string;
    onBackToGacha: () => void | Promise<void>;
    onRepullTen?: () => void | Promise<void>;
    poolId?: string;
    gemsCostPerPull?: number;
    tenPullHeaderText?: string;
    formatError?: (error: unknown, fallbackMessage: string) => string;
    /**
     * 抽取改走共通 API（GCH-R4）：旗標開啟且獎池已載入時回傳轉接，該池就走 reward.roll；回 null 走舊規則。
     * rewardQuote 依餘額與價格表決定這次付哪種貨幣、付多少；餘額不足時丟錯（訊息直接顯示給玩家）。
     */
    rewardPull?: () => Pick<RewardGachaPort, 'handles' | 'pull'> | null;
    rewardQuote?: (poolId: string, drawCount: number) => Promise<{ currency: GachaCurrencyId; cost: number; tickets?: number }>;
    /** 走共通 API 抽完（入冊、扣款都完成）後、顯示結果前通知，讓大廳記下入冊結果給提示用 */
    onRewardPulled?: (outcome: RewardGachaPullOutcome) => void;
    /** 讀池設定（data/gacha-config）；沒給時各池用 poolType 預設呈現 */
    loadPools?: () => Promise<GachaConfig[] | null>;
    /** 某位武將被展示時要跳的提示橫幅（只該武將的）；由外層依入冊結果提供（PROG-2-9143） */
    bannerLinesOf?: (generalId: string) => string[] | Promise<string[]>;
    /** 顯示提示橫幅 */
    onShowBanner?: (message: string) => void;
    /** 換人時先收掉上一位還沒播完的提示橫幅，避免它跟著新人物出現 */
    onClearBanner?: () => void;
}

/** 揭曉提示節點名（掛在結果畫面的 stage 底下，重轉時重用） */

/**
 * 轉蛋流程各個「等資源」步驟的上限（毫秒，PROG-2-9404，issue #2223）：
 * 卡池清單、台詞表、結果畫面規格、卡面換皮任何一個下載卡住，結果畫面就一直停在底層遮罩、玩家沒有按鈕可按。
 * 逾時就略過（台詞、換皮）或回報失敗（結果畫面），讓流程繼續或給出錯誤提示。
 */
const GACHA_LOAD_MAX_MS = 10000;

export class GachaFlowCoordinator {
    private _heroPortraitSeq = 0;
    private _backdrop: MissionSceneArt | null = null;
    private _selectedFrame: Graphics | null = null;
    private _cardPortraitSeq = 0;
    /** 目前結果畫面的 host 與「每張卡的換色對應」；點卡切換展示武將時要連同卡片對應一起重套（換色是整組覆寫） */
    private _resultHost: UIScreenPreviewHost | null = null;
    private _resultCardAliases: Record<string, string> = {};
    private readonly _options: GachaFlowCoordinatorOptions;
    private _resultBackAction: (() => void | Promise<void>) | null = null;
    private _resultCloseAction: (() => void | Promise<void>) | null = null;
    private _resultRepullAction: (() => void | Promise<void>) | null = null;
    private _resultRepullPending = false;
    /** The result page on screen uses the portrait layout */
    private _portraitPage = false;
    /** Data of the portrait confirm cards for the batch on screen */
    private _portraitBatch = { count: 0, topLabel: '', topName: '', topId: '', freeReroll: false };
    private _confirmDialog: Node | null = null;
    /** 展示區目前顯示的武將 id（切換才換畫面／跳提示）與本輪結果、台詞表（PROG-2-9143） */
    private _showcaseId: string | null = null;
    private _showcaseResults: LocalGachaResultEntry[] = [];
    private _showcaseBinder: any = null;
    /** 這一輪已取過的自我介紹（取一次就記成說過，所以同一輪要留著） */
    private readonly _showcaseIntros = new Map<string, Promise<{ text: string; os: string } | null>>();
    private _showcaseLines: GachaLineTable = {};
    /** 十張卡的點選處理（只建一次，重轉時重用，不重複建立） */
    private _cardTapHandlers: Array<() => void> = [];

    private _pools: GachaConfig[] = [];
    private _poolsLoaded: Promise<void> | null = null;
    private readonly _system: GachaSystem;

    public constructor(options: GachaFlowCoordinatorOptions) {
        this._options = options;
        // 所有抽卡都走轉蛋系統的一池（PROG-2-9020）；常設池 id 不在設定檔，另外掛名將池規則
        this._system = registerLocalGachaRules(
            new GachaSystem(() => this._pools), options.gachaService,
            { rollOptions: { factionFilter: options.factionFilter }, gemsCostPerPull: options.gemsCostPerPull },
            [options.poolId ?? DEFAULT_POOL_ID],
        );
    }

    /** 轉蛋系統（給大廳其他入口共用同一套池與規則） */
    public get system(): GachaSystem { return this._system; }

    private _ensurePools(): Promise<void> {
        if (!this._poolsLoaded) {
            const load = this._options.loadPools;
            this._poolsLoaded = load
                ? awaitWithTimeout(load().then((pools) => { this._pools = Array.isArray(pools) ? pools : []; }).catch(() => undefined),
                    GACHA_LOAD_MAX_MS, undefined, { label: 'gacha:load-pools' })
                : Promise.resolve();
        }
        return this._poolsLoaded;
    }

    /** 統一抽卡：轉蛋系統抽 → 通知 → 依池呈現設定顯示結果 */
    private async _runPool(poolId: string, drawCount: number, generals: GeneralConfig[], poolTypeHint: string, retry: () => Promise<void>, failMessage: string): Promise<void> {
        if (poolId === LINEAGE_CARD_POOL_ENTRY_ID) {
            // 池未定：不扣費、不抽、不計保底
            this._options.onShowError(this._options.translate?.(LINEAGE_CARD_POOL_UNDECIDED_KEY) ?? '池未定');
            return;
        }
        try {
            await this._ensurePools();
            const outcome = await this._pull(poolId, drawCount, generals, poolTypeHint);
            // 畫面載入失敗也要放行，否則重複卡不會入帳
            let markShown: () => void = () => undefined;
            const shown = new Promise<void>((resolve) => { markShown = resolve; });
            this._notice = '';
            this._noticeHasStarUp = false;
            this._showcaseBinder = null; // 新結果畫出來前，不寫進上一輪的畫面
            const newIds = this._options.newIdsOf?.(outcome.results) ?? null;
            try {
                this._notifyPullSuccess(outcome.results, shown);
                await this._behindAmiBag({ poolId: outcome.poolId, isDestiny: false, drawCount: outcome.drawCount }, outcome.results,
                    markShown, () => this._presentOutcome(outcome, retry, newIds));
            } finally {
                markShown();
            }
        } catch (error) {
            if (isInstructorPullCancelled(error)) return; // 使用者取消或餘額不足（已提示）：不是錯誤
            this._emitError(error, failMessage);
        }
    }

    /** 結果頁上的一行告知（第一年重複武將自動升星）；畫面還沒出來時先記著，出來時一起顯示 */
    private _notice = '';
    /** 這次有人升星：告知列帶「看升星」 */
    private _noticeHasStarUp = false;
    private readonly _onNoticeTap = (): void => { this._options.onViewStarUp?.(); };
    private _showRealStars = false;

    public setResultNotice(text: string, hasStarUp = false): void {
        this._notice = text;
        this._noticeHasStarUp = hasStarUp;
        if (this._drawPage?.node.isValid) {
            this._drawPage.update((input) => {
                Object.assign(input, this._drawNotice());
                input.cards.forEach((card) => { card.stars = this._realStars(card.id) ?? card.stars; });
            });
        }
        if (this._tenPull && this._tenPullView) {
            const cards = this._tenPullView.cards.map((card) => ({ ...card, stars: this._realStars(card.id) ?? card.stars }));
            this._tenPullView = { ...this._tenPullView, ...this._drawNotice(), cards };
            this._tenPull.update(this._tenPullView);
        }
        const binder = this._showcaseBinder;
        if (binder) this._applyNotice(binder);
    }

    private _drawNotice(): { notice: string; noticeButton: string } {
        const canView = this._notice !== '' && this._noticeHasStarUp && this._options.onViewStarUp !== undefined;
        return { notice: this._notice, noticeButton: canView ? this._text('ui.gacha.result.view_star_up') : '' };
    }

    private _applyNotice(binder: any): void {
        const canView = this._notice !== '' && this._noticeHasStarUp && this._options.onViewStarUp !== undefined;
        binder.setActives({ GachaPullResult_notice: this._notice !== '', GachaPullResult_view_star_up: canView });
        // 字比較小，整條告知列都能點
        const strip: Node | null = binder.getNode ? binder.getNode('GachaPullResult_notice') : null;
        strip?.off(Node.EventType.TOUCH_END, this._onNoticeTap);
        if (canView) strip?.on(Node.EventType.TOUCH_END, this._onNoticeTap);
        if (this._notice) binder.setTexts({ GachaPullResult_notice_text: this._notice });
        this._applyRealStars(binder);
    }

    /** 招募池的星列寫名冊上的真實星級（剛加入 1 星），升星告知的數字才和卡片一致；其他池維持稀有度星列 */
    private _applyRealStars(binder: any): void {
        if (!this._showRealStars) return;
        const texts: Record<string, string> = {};
        this._showcaseResults.slice(0, GACHA_PULL_RESULT_CARD_NODE_MAP.length).forEach((entry, index) => {
            texts[GACHA_PULL_RESULT_CARD_NODE_MAP[index].starsId] = '★'.repeat(this._realStars(entry.general.id) ?? 1);
        });
        binder.setTexts(texts);
    }

    /** 名冊上的真實星級；不標新／重複的池回 null（維持稀有度星列） */
    private _realStars(id: string): number | null {
        if (!this._showRealStars) return null;
        const session = services().session;
        // 查不到升星進度：在名冊上＝已滿 5 星，不在名冊＝還沒加入，當 1 星
        return session.starUpProgress(id)?.stars ?? (session.roster.some((general) => general.id === id) ? 5 : 1);
    }

    /** 「再抽」鈕的花費與剩餘；價格讀卡池設定，讀不到就不寫 */
    private async _repullCostText(poolId: string, count: number): Promise<string> {
        const fromPort = portCostText(this._options.rewardPull?.() ?? null, poolId, count);
        if (fromPort !== null) return fromPort;
        const wallet = this._options.gachaService.getWalletSnapshot();
        let pool: Pick<GachaMainPoolConfig, 'currencies' | 'singleCost' | 'tenCost'> | undefined;
        if (poolId === GOLD_SUMMON_POOL_ID) pool = { currencies: ['gold'], singleCost: GACHA_GOLD_SUMMON_COST, tenCost: GACHA_GOLD_SUMMON_COST * 10 };
        else if (poolId === TICKET_SUMMON_POOL_ID) pool = { currencies: ['tickets'], singleCost: 1, tenCost: 10 };
        else {
            const resource = services().resource;
            const [pools, configs] = await Promise.all([resource.loadJson('data/gacha-main-pools'), resource.loadJson('data/gacha-config')]);
            pool = syncMainPoolCosts(parseGachaMainPools(pools), configs as GachaConfig[]).find((entry) => entry.poolId === poolId);
        }
        if (!pool) return '';
        const spend = repullSpend(pool, count, wallet);
        return this._text('ui.gacha.result.repull_cost', spend.cost, spend.left);
    }

    private _text(key: GachaResultTextKey, ...args: string[]): string {
        return gachaResultText(this._options.translate, key, ...args);
    }

    /** 抽取：該池走共通 API 就 reward.roll，否則走轉蛋系統的舊規則；兩條回給畫面的結果型別相同 */
    private async _pull(poolId: string, drawCount: number, generals: GeneralConfig[], poolTypeHint: string): Promise<GachaPullOutcome> {
        const port = this._options.rewardPull?.() ?? null;
        const quote = this._options.rewardQuote;
        if (!port || !quote || !port.handles(poolId)) return this._system.pull({ poolId, drawCount, generals, poolTypeHint });
        const price = await quote(poolId, drawCount);
        const out = await pullByQuote(port, { poolId, count: drawCount }, price);
        this._options.onRewardPulled?.(out);
        return { poolId, drawCount, results: out.results, presentation: this._system.presentation(poolId) };
    }

    private async _presentOutcome(outcome: GachaPullOutcome, retry: () => Promise<void>, newIds: ReadonlySet<string> | null): Promise<void> {
        const p = outcome.presentation;
        const title = gachaPoolTitle(p, outcome.drawCount);
        const repull = p.repull === 'none' ? null : retry;
        const host = this._options.getHost();
        if (!host) {
            await showGachaResults(title, outcome.results, () => { void retry(); });
            return;
        }
        const costText = repull ? await awaitWithTimeout(this._repullCostText(outcome.poolId, outcome.drawCount).catch(() => ''),
            GACHA_LOAD_MAX_MS, '', { label: 'gacha:repull-cost' }) : '';
        await this._renderPullResult(host, outcome.drawCount, outcome.results, title, {
            costText,
            hero: pickTopGachaResult(outcome.results),
            onBack: this._options.onBackToLobby ?? this._options.onBackToGacha,
            onClose: this._options.onBackToGacha,
            badges: gachaResultBadges(outcome.results.map((entry) => entry.general.id), newIds),
            repull,
            hideHeroAfterReveal: p.heroReveal === 'hide',
            labels: p.labels ? { header: p.labels.header, heroSub: p.labels.heroSub, heroDesc: '', back: p.labels.back, repull: p.labels.repull } : undefined,
        });
    }

    public async showHistory(limit = 30): Promise<void> {
        try {
            const data = await this._options.gachaService.getRecentPullHistory(limit);
            showGachaHistory(data);
        } catch (error) {
            this._emitError(error, '讀取紀錄失敗');
        }
    }

    /** 黃金召喚、召喚券也是轉蛋系統的一池（PROG-2-9021） */
    public async runGoldSummon(): Promise<void> {
        await this._runPool(GOLD_SUMMON_POOL_ID, 1, this._options.getGenerals(), 'gold', () => this.runGoldSummon(), '黃金召喚失敗');
    }

    public async runTicketSummon(): Promise<void> {
        await this._runPool(TICKET_SUMMON_POOL_ID, 1, this._options.getGenerals(), 'tickets', () => this.runTicketSummon(), '召喚券失敗');
    }

    /** 紅顏池召喚（PROG-2-1086）：扣 1 張召喚券抽 1 位女性武將，入名冊後可去結緣 */
    public async runBeautySummon(poolId: string, generals: GeneralConfig[], drawCount = 1): Promise<void> {
        await this._runPool(poolId, drawCount, generals, 'heroine', () => this.runBeautySummon(poolId, generals, drawCount), '紅顏池召喚失敗');
    }

    /**
     * 支援卡池召喚（PROG-2-1085）：扣支援券、抽支援卡目錄裡的武將；抽到的只變成教官卡，不入名冊。
     * generals 由呼叫端先篩成本池候選且有支援卡資料的武將。
     */
    public async runSupportSummon(poolId: string, generals: GeneralConfig[], drawCount = 1): Promise<void> {
        await this._runPool(poolId, drawCount, generals, 'mentor', () => this.runSupportSummon(poolId, generals, drawCount), '支援卡召喚失敗');
    }

    /** 限定池召喚（PROG-2-9024）：只收靈玉，本期焦點武將由排程帶入並提高機率 */
    public async runLimitedSummon(poolId: string, generals: GeneralConfig[], drawCount = 1): Promise<void> {
        await this._runPool(poolId, drawCount, generals, 'limited', () => this.runLimitedSummon(poolId, generals, drawCount), '限定池召喚失敗');
    }

    public async runLocalGacha(drawCount: number): Promise<void> {
        const resolvedCount = Math.max(1, Math.floor(Number.isFinite(drawCount) ? drawCount : 1));
        const poolId = this._options.poolId ?? DEFAULT_POOL_ID;
        const retry = resolvedCount === 10 && this._options.onRepullTen
            ? async () => { await this._options.onRepullTen!(); }
            : () => this.runLocalGacha(resolvedCount);
        await this._runPool(poolId, resolvedCount, this._options.getGenerals(), 'hero', retry, '單機轉蛋失敗');
    }

    /**
     * 宿命池（PROG-2-2243）：轉蛋系統的一池，免費。用同一個十連結果畫面顯示本輪，
     * 「再抽」改成免費「重轉」，「返回」改成「確定」（十位全收）；大立繪是本輪的宿命名將。
     */
    public async presentDestinyPool(
        host: UIScreenPreviewHost, results: LocalGachaResultEntry[],
        pool: { heroId: string | null; quote: string; message: string; resets: number; onReroll: () => void; onConfirm: () => void },
    ): Promise<void> {
        const hero = results.find(entry => entry.general.id === pool.heroId) ?? pickTopGachaResult(results);
        // 文案、再抽方式、展示後收起武將都讀池設定（PROG-2-9020）
        await this._ensurePools();
        const p = this._system.presentation(DESTINY_POOL_ID);
        const labels = p.labels;
        const render = (): Promise<void> => this._renderPullResult(host, results.length, results, gachaPoolTitle(p, results.length), {
            hero, onBack: pool.onConfirm, repull: p.repull === 'none' ? null : pool.onReroll,
            hideHeroAfterReveal: p.heroReveal === 'hide',
            labels: labels ? {
                header: gachaPoolHeader(p, pool.resets),
                heroSub: labels.heroSub,
                // 有訊息先顯示訊息；否則用台詞表，台詞表沒有才用池內引言
                heroDesc: pool.message,
                heroDescFallback: pool.quote ? `「${pool.quote}」` : '',
                back: labels.back,
                repull: labels.repull,
            } : undefined,
        });
        // 第一次的跌倒只演一次；之後重轉直接看結果
        if (pool.resets > 0 || this._amiFirstShown) { await render(); return; }
        await this._behindAmiBag({ poolId: DESTINY_POOL_ID, isDestiny: true, drawCount: results.length }, results, () => undefined, render, host);
    }

    private _amiFirstShown = false;

    /** 阿米名帖：開關沒開就直接 present。只蓋在結果前面，不碰抽到誰與順序 */
    private async _behindAmiBag(
        ctx: AmiBagContext, results: readonly LocalGachaResultEntry[], settle: () => void, present: () => Promise<void>, shownOn?: UIScreenPreviewHost,
    ): Promise<void> {
        const mode = amiBagModeFor(ctx);
        const host = shownOn ?? this._options.getHost();
        if (!mode || !host) { await present(); return; }
        if (mode === 'first') this._amiFirstShown = true;
        const later = amiBagLaterFor(mode, this._options.onBackToGacha ? () => { void this._options.onBackToGacha?.(); } : null);
        const letters = results.map((entry) => ({ id: entry.general.id, name: entry.general.name, rarity: this._toPullResultRarityLabel(commercialDisplayTier(entry)) }));
        await runAmiBag({
            settle, present,
            show: () => { host.node.active = true; return showAmiLetterBag(host.node, mode, letters, later !== null); },
            later: () => later?.(),
            failed: (error) => UCUFLogger.warn(LogCategory.DATA, '[GachaFlowCoordinator] ami letter bag failed', error),
        });
    }

    private async _renderPullResult(
        host: UIScreenPreviewHost, drawCount: number, results: LocalGachaResultEntry[], title: string,
        flow: {
            hero: LocalGachaResultEntry | undefined; onBack: () => void | Promise<void>; repull: (() => void | Promise<void>) | null;
            /** 右上 ✕；沒給時和主按鈕相同 */
            onClose?: () => void | Promise<void>;
            /** 每張卡的新／重複標記；null 不標 */
            badges?: GachaResultBadge[] | null;
            /** 池別文案（宿命池等）；沒給時用一般轉蛋文案 */
            labels?: { header: string; heroSub: string; heroDesc: string; heroDescFallback?: string; back: string; repull: string };
            /** 點掉全螢幕展示後收起武將（只留結果面板）；預設移到面板左側 */
            hideHeroAfterReveal?: boolean;
            /** 再抽鈕第二行：花費與剩餘；免費池（宿命池）不給 */
            costText?: string;
        },
    ): Promise<void> {
        if (results.length > 1) { await this._openTenPull(host, drawCount, results, title, flow); return; }
        this._closeTenPull();
        if (DRAW_RESULT_SWITCH.enabled) { await this._openDrawPage(host, drawCount, results, title, flow); return; }
        const topResult = flow.hero;
        const repull = flow.repull;
        const topLabel = topResult ? this._toPullResultRarityLabel(commercialDisplayTier(topResult)) : '';
        const cardTexts: Record<string, string> = {};

        for (let index = 0; index < GACHA_PULL_RESULT_CARD_NODE_MAP.length; index += 1) {
            const nodeMap = GACHA_PULL_RESULT_CARD_NODE_MAP[index];
            const entry = results[index];
            cardTexts[nodeMap.rarityId] = entry ? this._toPullResultRarityLabel(commercialDisplayTier(entry)) : '-';
            cardTexts[nodeMap.nameId] = entry ? entry.general.name : '未召喚';
            cardTexts[nodeMap.starsId] = entry ? gachaCardStars(toGachaCardTier(commercialDisplayTier(entry))) : '';
        }

        // 統計列依這一輪實際稀有度動態排列（含 N），固定三格放不下時最後一格收容剩下的
        const raritySlots = raritySummarySlots(
            countPullResultRarities(results.map((entry) => commercialDisplayTier(entry))).map(({ label, count }) => `${label} ${count}`), 3);
        // 本次主角登場台詞（PROG-2-2244）：所有池共用；沒有台詞退回原本描述
        const lineTable = await awaitWithTimeout<GachaLineTable>(loadGachaLines(), GACHA_LOAD_MAX_MS, {}, { label: 'gacha:load-lines' });
        const heroLine = topResult ? formatGachaLine(lineTable, topResult.general.id) : null;

        const screenShown = await awaitWithTimeout(host.showScreen(GACHA_PULL_RESULT_SCREEN_ID).then(() => true, () => false),
            GACHA_LOAD_MAX_MS * 2, false, { label: 'gacha:show-result-screen' });
        if (!screenShown) throw new Error('召喚已完成並入冊，但結果畫面載入失敗。');
        const binder = host.binder;
        if (!binder) {
            throw new Error('召喚已完成並入冊，但結果畫面 binder 缺失。');
        }

        const cards = GACHA_PULL_RESULT_CARDS;
        const cardActives: Record<string, boolean> = {};
        cards.forEach((name, index) => { cardActives[name] = index < results.length; });
        cardActives.GachaPullResult_repull = repull !== null;
        // 統計列沒用到的格整格隱藏（否則綠點會留著）
        Object.assign(cardActives, raritySummaryCellActives(raritySlots, GACHA_PULL_RESULT_SUMMARY_CELLS));
        const badges = flow.badges ?? null;
        cards.forEach((name, index) => {
            const badge = badges?.[index];
            cardActives[`${name}_badge`] = badge !== undefined;
            if (badge) cardTexts[`${name}_badge_text`] = this._text(badge === 'new' ? 'ui.gacha.result.badge_new' : 'ui.gacha.result.badge_dup');
        });
        cardActives.GachaPullResult_tap_hint = results.length > 1 && !!badges?.includes('new');
        cardActives.GachaPullResult_hero_osbox = false;
        // Only the portrait layout has the subtitle node; the landscape page is untouched
        const portrait = !!binder.getNode?.('GachaPullResult_subtitle');
        this._portraitPage = portrait;
        // A pool message (start or save failure) still has to be read
        const portraitDesc = flow.labels?.heroDesc || heroLine || '';
        if (portrait) {
            cardActives.GachaPullResult_tap_hint = false;
            cardActives.GachaPullResult_hero_rarity_icon = false;
            cardActives.GachaPullResult_line_box = portraitDesc !== '';
            GACHA_PULL_RESULT_CARD_NODE_MAP.forEach(({ starsId }) => { cardTexts[starsId] = ''; });
        }
        binder.setActives(cardActives);

        const opening = repull === null;
        const labels = flow.labels;
        const backText = labels?.back ?? (opening ? '進入大廳' : this._text('ui.gacha.result.back_lobby'));
        const repullText = labels?.repull ?? (drawCount === 10 ? this._text('ui.gacha.result.repull_ten') : `再${title}一次`);
        binder.setTexts({
            ...cardTexts,
            GachaPullResult_title: `${badges ? gachaResultTitle(this._options.translate, badges) : `${labels?.header ?? title}結果 (${results.length}/${drawCount})${topResult ? ` · 最高 ${this._toPullResultRarityLabel(commercialDisplayTier(topResult))} ${topResult.general.name}` : ''}`}`,
            GachaPullResult_repull_cost: flow.costText ?? '',
            GachaPullResult_tap_hint: this._text('ui.gacha.result.tap_hint'),
            GachaPullResult_view_star_up: this._text('ui.gacha.result.view_star_up'),
            GachaPullResult_back: backText,
            GachaPullResult_span_1: backText,
            GachaPullResult_repull: repullText,
            GachaPullResult_span_2: repullText,
            GachaPullResult_sum_high: raritySlots[0],
            GachaPullResult_sum_mid: raritySlots[1],
            GachaPullResult_sum_low: raritySlots[2],
            GachaPullResult_hero_rarity: topResult ? heroRarityText(commercialDisplayTier(topResult)) : '絕世名將',
            GachaPullResult_hero_name: topResult ? `${topResult.general.name}${topResult.general.courtesyName ? ` · ${topResult.general.courtesyName}` : ''}` : '絕世名將',
            GachaPullResult_hero_desc: heroLine ?? (topResult ? (topResult.general.description || '義薄雲天 · 威震華夏 · 萬世流芳') : '名揚四海 · 天下歸心'),
            // 宿命池等有專屬文案時覆蓋
            ...(labels ? { GachaPullResult_hero_desc: labels.heroDesc || heroLine || labels.heroDescFallback || '' } : {}),
        });
        if (portrait) {
            binder.setTexts({
                GachaPullResult_title: labels?.header ?? title,
                GachaPullResult_subtitle: badges ? gachaResultTitle(this._options.translate, badges) : gachaTenSubtitle(this._options.translate, results.length, topLabel),
                // Only lines from the dialogue library; no line, no box
                GachaPullResult_hero_desc: portraitDesc,
                ...(topResult ? { GachaPullResult_hero_name: topResult.general.name, GachaPullResult_hero_rarity: portraitRarityText(topResult) } : {}),
            });
        }

        await awaitWithTimeout(this._restyleCardsByRarity(host, cards, results, topResult, badges), GACHA_LOAD_MAX_MS, undefined, { label: 'gacha:restyle-cards' });
        // 逐字快取（CHAR）配英文 TTF 時中文畫不出來，換字後也會疊字；結果畫面整片改不快取
        disableCharCache(host.node);
        this._updateCardPortraits(binder, cards, results);

        if (topResult) {
            this._updateHeroPortrait(binder, topResult.general.id);
        }
        const hideHero = flow.hideHeroAfterReveal === true && !portrait;
        this._stageHeroReveal(binder, topResult !== null, hideHero);
        this._styleRepullButton(binder, repull !== null);
        if (!flow.costText) this._centerRepullLabel(binder);
        // 展示區跟著「目前顯示的武將」走：初始是主角，點結果卡換人；提示橫幅與台詞此時才出現（PROG-2-9143）
        this._showcaseId = topResult ? topResult.general.id : null;
        this._showcaseResults = results;
        this._showcaseBinder = binder;
        this._showcaseLines = lineTable;
        this._showcaseIntros.clear();
        this._showRealStars = badges !== null;
        this._applyNotice(binder);
        if (!portrait) this._showBackdrop(binder);
        this._bindCardTaps(binder, results.length, hideHero);
        this._markSpeaking(binder, topResult && !hideHero ? results.indexOf(topResult) : -1);
        if (topResult) this._announceShowcase(binder, topResult.general.id, false);

        this._resultBackAction = flow.onBack;
        this._resultCloseAction = flow.onClose ?? flow.onBack;
        this._resultRepullAction = repull;
        if (this._confirmDialog?.isValid) this._confirmDialog.destroy();
        if (portrait) {
            this._portraitBatch = {
                count: results.length, topLabel, topName: topResult?.general.name ?? '', topId: topResult?.general.id ?? '',
                freeReroll: repull !== null && !flow.costText,
            };
            this._revealPortrait(binder, isPlainBatch(topLabel));
        }

        const backNode = binder.getNode('GachaPullResult_back');
        if (backNode) {
            backNode.getComponent(Button) ?? backNode.addComponent(Button);
            backNode.off(Button.EventType.CLICK, this._onResultBack, this);
            backNode.on(Button.EventType.CLICK, this._onResultBack, this);
        }

        const closeNode = binder.getNode('GachaPullResult_close');
        if (closeNode) {
            closeNode.getComponent(Button) ?? closeNode.addComponent(Button);
            closeNode.off(Button.EventType.CLICK, this._onResultClose, this);
            closeNode.on(Button.EventType.CLICK, this._onResultClose, this);
        }

        const repullNode = repull ? binder.getNode('GachaPullResult_repull') : null;
        if (repullNode) {
            repullNode.getComponent(Button) ?? repullNode.addComponent(Button);
            repullNode.off(Button.EventType.CLICK, this._onResultRepullTen, this);
            repullNode.on(Button.EventType.CLICK, this._onResultRepullTen, this);
        }
        // Portrait buttons wear the shared premium plates: gold for keeping, royal blue for repulling
        if (portrait) {
            if (backNode) dressLayoutButton(backNode, 'primary', backText, null);
            if (repullNode) dressLayoutButton(repullNode, 'secondary', repullText, flow.costText ? binder.getNode('GachaPullResult_repull_cost') : null);
        }
    }

    private _drawPage: DrawResultPage | null = null;

    private _tenPull: TenPullHandle | null = null;
    private _tenPullView: TenPullView | null = null;
    /** The ten on show; the same ten redrawn after a rebuild do not replay */
    private _tenPullKey = '';

    private _closeTenPull(): void {
        this._tenPull?.destroy();
        this._tenPull = null;
        this._tenPullView = null;
        this._tenPullKey = '';
    }

    /** Two or more results: the reveal show, then all of them with the buttons (upright and sideways alike) */
    private async _openTenPull(
        host: UIScreenPreviewHost, drawCount: number, results: LocalGachaResultEntry[], title: string,
        flow: {
            hero: LocalGachaResultEntry | undefined;
            onBack: () => void | Promise<void>; onClose?: () => void | Promise<void>; repull: (() => void | Promise<void>) | null;
            badges?: GachaResultBadge[] | null; costText?: string;
            labels?: { header: string; heroDesc: string; back: string; repull: string };
        },
    ): Promise<void> {
        const lines = await awaitWithTimeout<GachaLineTable>(loadGachaLines(), GACHA_LOAD_MAX_MS, {}, { label: 'gacha:load-lines' });
        const t = drawResultText(this._options.translate);
        const { labels, hero } = flow;
        const badges = flow.badges ?? null;
        const isDestiny = !flow.onClose;
        const rarity = (entry: LocalGachaResultEntry): string => this._toPullResultRarityLabel(commercialDisplayTier(entry));
        const topLabel = hero ? rarity(hero) : '';
        this._showRealStars = badges !== null;
        this._showcaseResults = results;
        this._showcaseIntros.clear();
        this._resultBackAction = flow.onBack;
        this._resultCloseAction = flow.onClose ?? flow.onBack;
        this._resultRepullAction = flow.repull;
        this._portraitBatch = {
            count: results.length, topLabel, topName: hero?.general.name ?? '', topId: hero?.general.id ?? '',
            freeReroll: flow.repull !== null && !flow.costText,
        };
        if (this._confirmDialog?.isValid) this._confirmDialog.destroy();
        const key = results.map((entry) => entry.general.id).join('|');
        const replay = key !== this._tenPullKey;
        this._closeTenPull();
        this._tenPullKey = key;
        const heading = badges ? gachaResultTitle(this._options.translate, badges).split('　') : [labels?.header ?? title];
        const view: TenPullView = this._tenPullView = {
            title: heading[0],
            // A pool message (start or save failure) comes first
            sub: labels?.heroDesc || heading.slice(1).join('　') || gachaTenSubtitle(this._options.translate, results.length, topLabel),
            cards: results.map((entry, index) => {
                const badge = badges?.[index] ?? null;
                const { id, name } = entry.general;
                const heroTitle = tenPullHeroTitle(entry.general.title ?? '', name);
                return {
                    id, name, title: heroTitle && services().i18n.tr(getTitleI18nKey(id, heroTitle), heroTitle),
                    rarity: rarity(entry), stars: this._realStars(id) ?? gachaCardStars(toGachaCardTier(commercialDisplayTier(entry))).length,
                    badge, badgeLabel: badge ? this._text(badge === 'new' ? 'ui.gacha.result.badge_new' : 'ui.gacha.result.badge_dup') : '',
                    line: formatGachaLine(lines, id) ?? '', os: '',
                };
            }),
            back: isDestiny ? null : this._text('ui.gacha.result.back_lobby'),
            keep: labels?.back ?? t('ui.drawres.keep'),
            again: flow.repull ? {
                label: labels?.repull ?? (drawCount === 10 ? this._text('ui.gacha.result.repull_ten') : t('ui.drawres.again')),
                cost: flow.costText ?? '',
            } : null,
            ...this._drawNotice(),
        };
        host.node.active = true;
        // The destiny page stays until its host is closed: a failed start has to be readable here
        const leave = (run: () => void): void => {
            if (this._resultRepullPending) return;
            if (!isDestiny) this._closeTenPull();
            run();
        };
        this._tenPull = mountTenPull(host.node, view, {
            onLobby: () => leave(() => this._onResultBack()),
            onKeep: () => leave(() => this._runResultAction(this._resultCloseAction)),
            onAgain: () => this._onResultRepullTen(),
            onStarUp: () => this._options.onViewStarUp?.(),
            // Destiny heroes are not in the roster yet, so their first words stay unsaid
            onHero: (index, picked) => { if (!isDestiny) void this._tenPullIntro(results[index].general.id, picked); },
            onSettled: () => { if (!isDestiny && hero) void this._tenPullBanners(hero.general.id); },
        }, replay);
    }

    /** First words of a new hero replace the stock line while the hero is on stage */
    private async _tenPullIntro(id: string, picked: boolean): Promise<void> {
        const page = this._tenPull;
        if (!this._showcaseIntros.has(id)) this._showcaseIntros.set(id, this._options.introOf?.(id).catch(() => null) ?? Promise.resolve(null));
        const intro = await this._showcaseIntros.get(id);
        if (this._tenPull !== page || !page || !this._tenPullView) return;
        if (intro) {
            const cards = this._tenPullView.cards.map((card) => (card.id === id ? { ...card, line: intro.text, os: intro.os } : card));
            this._tenPullView = { ...this._tenPullView, cards };
            page.update(this._tenPullView);
        }
        if (picked) await this._tenPullBanners(id);
    }

    private async _tenPullBanners(id: string): Promise<void> {
        const page = this._tenPull;
        this._options.onClearBanner?.();
        const lines = await this._options.bannerLinesOf?.(id) ?? [];
        if (this._tenPull === page) for (const message of lines) this._options.onShowBanner?.(message);
    }

    /** 新版抽將結果（DRAW_RESULT_SWITCH）：掛在結果宿主底下，宿主收起或換回轉蛋頁時跟著消失 */
    private async _openDrawPage(
        host: UIScreenPreviewHost, drawCount: number, results: LocalGachaResultEntry[], title: string,
        flow: {
            onBack: () => void | Promise<void>; onClose?: () => void | Promise<void>; repull: (() => void | Promise<void>) | null;
            badges?: GachaResultBadge[] | null; costText?: string;
            labels?: { header: string; heroDesc: string; back: string; repull: string };
        },
    ): Promise<void> {
        const lines = await awaitWithTimeout<GachaLineTable>(loadGachaLines(), GACHA_LOAD_MAX_MS, {}, { label: 'gacha:load-lines' });
        const t = drawResultText(this._options.translate);
        const badges = flow.badges ?? null;
        const labels = flow.labels;
        this._showRealStars = badges !== null;
        this._showcaseResults = results;
        this._showcaseIntros.clear();
        this._resultBackAction = flow.onBack;
        this._resultCloseAction = flow.onClose ?? flow.onBack;
        this._resultRepullAction = flow.repull;
        const heading = badges ? gachaResultTitle(this._options.translate, badges).split('　') : [labels?.header || title];
        if (!this._drawPage?.node.isValid) this._drawPage = new DrawResultPage(host.node, this._options.translate);
        const page = this._drawPage;
        const close = (): void => { if (!this._resultRepullPending) page.close(); };
        const isDestiny = !flow.onClose;
        page.open({
            title: heading[0],
            sub: heading.slice(1).join('　') || labels?.heroDesc || t('ui.drawres.hint'),
            cards: results.map((entry, index) => {
                const tier = commercialDisplayTier(entry);
                const badge = badges?.[index] ?? null;
                return {
                    id: entry.general.id, name: entry.general.name, courtesy: entry.general.courtesyName ?? '',
                    rarity: this._toPullResultRarityLabel(tier),
                    stars: this._realStars(entry.general.id) ?? gachaCardStars(toGachaCardTier(tier)).length,
                    badge, badgeLabel: badge ? this._text(badge === 'new' ? 'ui.gacha.result.badge_new' : 'ui.gacha.result.badge_dup') : '',
                    line: showcaseDesc(entry.general, lines), os: '',
                };
            }),
            back: isDestiny ? null : this._text('ui.gacha.result.back_lobby'),
            keep: isDestiny && labels ? labels.back : t('ui.drawres.keep'),
            again: flow.repull ? {
                label: labels?.repull ?? (drawCount === 10 ? this._text('ui.gacha.result.repull_ten') : t('ui.drawres.again')),
                cost: flow.costText ?? '',
            } : null,
            ...this._drawNotice(),
        }, {
            onLobby: () => { close(); this._onResultBack(); },
            onKeep: () => { close(); this._onResultClose(); },
            onAgain: () => this._onResultRepullTen(),
            onStarUp: () => this._options.onViewStarUp?.(),
            onDetail: (index) => { if (!isDestiny) void this._drawDetail(page, results[index].general.id); },
        });
    }

    /** 看某位武將的詳情時才補他的自我介紹與提示；宿命池還沒收下，不算說過 */
    private async _drawDetail(page: DrawResultPage, generalId: string): Promise<void> {
        this._options.onClearBanner?.();
        if (!this._showcaseIntros.has(generalId)) {
            this._showcaseIntros.set(generalId, this._options.introOf?.(generalId).catch(() => null) ?? Promise.resolve(null));
        }
        const results = this._showcaseResults;
        const isShown = (): boolean => page.node.isValid && page.node.active && this._showcaseResults === results
            && page.detail !== null && results[page.detail]?.general.id === generalId;
        const intro = await this._showcaseIntros.get(generalId)!;
        if (intro && this._showcaseResults === results && page.node.isValid) {
            page.update((input) => {
                for (const card of input.cards) if (card.id === generalId) { card.line = intro.text; card.os = intro.os; }
            });
        }
        const lines = await this._options.bannerLinesOf?.(generalId) ?? [];
        if (isShown()) for (const message of lines) this._options.onShowBanner?.(message);
    }

    /** 展示這位武將時才跳他的提示橫幅，下方台詞同時淡入（不是整批一次丟出） */
    private _announceShowcase(binder: any, generalId: string, refreshTexts: boolean): void {
        void this._showcaseTexts(binder, generalId, refreshTexts);
    }

    private async _showcaseTexts(binder: any, generalId: string, refreshTexts: boolean): Promise<void> {
        const entry = this._showcaseResults.find((item) => item.general.id === generalId);
        if (!entry) return;
        if (refreshTexts) {
            binder.setTexts({
                GachaPullResult_hero_rarity: heroRarityText(commercialDisplayTier(entry)),
                GachaPullResult_hero_name: `${entry.general.name}${entry.general.courtesyName ? ` · ${entry.general.courtesyName}` : ''}`,
                GachaPullResult_hero_desc: showcaseDesc(entry.general, this._showcaseLines),
            });
            if (this._portraitPage) {
                const line = formatGachaLine(this._showcaseLines, entry.general.id) ?? '';
                binder.setTexts({ GachaPullResult_hero_name: entry.general.name, GachaPullResult_hero_rarity: portraitRarityText(entry), GachaPullResult_hero_desc: line });
                binder.setActives({ GachaPullResult_line_box: line !== '' });
            }
            this._updateHeroPortrait(binder, entry.general.id);
            // 展示區的稀有度標籤與底框跟著這位武將的稀有度換色
            void this._resultHost?.restyleWithSlots({ ...this._resultCardAliases, ...buildHeroSlotAliases(toGachaCardTier(commercialDisplayTier(entry))) });
        }
        // 初次加入的自我介紹與主角心想直接在這頁說完；同一輪點回來看得到同一句
        if (!this._showcaseIntros.has(generalId)) {
            this._showcaseIntros.set(generalId, this._options.introOf?.(generalId).catch(() => null) ?? Promise.resolve(null));
        }
        const intro = await this._showcaseIntros.get(generalId)!;
        if (this._showcaseId !== generalId || this._showcaseBinder !== binder) return;
        if (intro) binder.setTexts({ GachaPullResult_hero_desc: intro.text, GachaPullResult_hero_os: intro.os });
        binder.setActives({ GachaPullResult_hero_osbox: !!intro?.os && !this._portraitPage });
        if (intro && this._portraitPage) binder.setActives({ GachaPullResult_line_box: true });
        // 台詞淡入：重用同一個 UIOpacity，不每次新建節點
        const descNode: Node | null = binder.getNode ? binder.getNode('GachaPullResult_hero_desc') : null;
        if (descNode) {
            const opacity = descNode.getComponent(UIOpacity) ?? descNode.addComponent(UIOpacity);
            opacity.opacity = 0;
            tween(opacity).to(0.45, { opacity: 255 }).start();
        }
        const lines = await this._options.bannerLinesOf?.(generalId) ?? [];
        // 等資料的空檔玩家可能已點去看別人：不是目前展示的這位就不跳（提示只跟著畫面上的人）
        if (this._showcaseId !== generalId) return;
        for (const message of lines) this._options.onShowBanner?.(message);
    }

    /** 點結果卡 → 展示區換成那位武將（提示與台詞跟著換）；展示區會收起的池（宿命池等）沒有人在展示，不綁 */
    private _bindCardTaps(binder: any, count: number, showcaseHides: boolean): void {
        for (let index = 0; index < GACHA_PULL_RESULT_CARDS.length; index += 1) {
            const card: Node | null = binder.getNode ? binder.getNode(GACHA_PULL_RESULT_CARDS[index]) : null;
            if (!card) continue;
            this._cardTapHandlers[index] ??= () => this._onCardTap(index);
            card.off(Node.EventType.TOUCH_END, this._cardTapHandlers[index], this);
            if (!showcaseHides && index < count) card.on(Node.EventType.TOUCH_END, this._cardTapHandlers[index], this);
        }
    }

    private _onCardTap(index: number): void {
        const entry = this._showcaseResults[index];
        const binder = this._showcaseBinder;
        if (!entry || !binder || !shouldSwitchShowcase(this._showcaseId, entry.general.id)) return;
        this._showcaseId = entry.general.id;
        this._markSpeaking(binder, index);
        this._options.onClearBanner?.();
        this._announceShowcase(binder, entry.general.id, true);
    }

    /** 正在說話的那張卡加一圈亮框；index 為 -1 時收起來 */
    private _markSpeaking(binder: any, index: number): void {
        const card: Node | null = index >= 0 && binder.getNode ? binder.getNode(GACHA_PULL_RESULT_CARDS[index]) : null;
        const box = card?.getComponent(UITransform);
        if (!card || !box) {
            if (this._selectedFrame?.isValid) this._selectedFrame.node.active = false;
            return;
        }
        let frame = this._selectedFrame;
        if (!frame?.isValid) {
            const node = new Node(SELECTED_FRAME_NODE);
            node.layer = card.layer;
            node.addComponent(UITransform);
            frame = this._selectedFrame = node.addComponent(Graphics);
        }
        frame.node.active = true;
        frame.node.parent = card;
        frame.node.setSiblingIndex(card.children.length - 1);
        frame.node.setPosition((0.5 - box.anchorX) * box.width, (0.5 - box.anchorY) * box.height, 0);
        frame.clear();
        // 外圈淡、內圈亮，十張裡一眼看得到
        for (const [grow, width, alpha] of [[5, 12, 110], [2, 6, 255]]) {
            frame.lineWidth = width;
            frame.strokeColor = new Color(255, 232, 150, alpha);
            frame.roundRect(-box.width / 2 - grow, -box.height / 2 - grow, box.width + grow * 2, box.height + grow * 2, 14);
            frame.stroke();
        }
        // Portrait: a white pointer above the chosen avatar
        if (this._portraitPage) {
            const top = box.height / 2 + 6;
            frame.fillColor = Color.WHITE;
            frame.moveTo(-20, top + 20);
            frame.lineTo(20, top + 20);
            frame.lineTo(0, top - 2);
            frame.close();
            frame.fill();
        }
    }

    /** 室內底圖：墊在立繪和面板後面，畫面收起時放開大圖 */
    private _showBackdrop(binder: any): void {
        const stage: Node | null = binder.getNode ? binder.getNode('GachaPullResult_stage') : null;
        const first: Node | null = binder.getNode ? binder.getNode('GachaPullResult_hero_showcase') : null;
        const box = stage?.getComponent(UITransform);
        if (!stage || !first || !box) return;
        if (this._backdrop?.node.isValid && this._backdrop.node.parent === stage) return;
        this._backdrop?.release();
        const art = this._backdrop = new MissionSceneArt(stage, 'Backdrop');
        art.node.setSiblingIndex(first.getSiblingIndex());
        art.node.setPosition((0.5 - box.anchorX) * box.width, (0.5 - box.anchorY) * box.height, 0);
        const draw = (): void => {
            if (!stage.activeInHierarchy) {
                art.release();
                return;
            }
            // 螢幕比設計寬時，底圖也要蓋到兩側
            const screen = stage.parent?.getComponent(UITransform);
            art.render(RESULT_BACKDROP_SCENE, Math.max(box.width, screen?.width ?? 0), Math.max(box.height, screen?.height ?? 0), 0, 0, RESULT_BACKDROP_DIM);
        };
        // 去看升星再回來，會重新畫一次
        stage.on(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, draw);
        stage.once(Node.EventType.NODE_DESTROYED, () => art.release());
        draw();
    }

    private _notifyPullSuccess(results: LocalGachaResultEntry[], shown: Promise<void>): void {
        // 出貨音效依本輪最高稀有度播一次（一次十連不逐張播）；音效表留空時靜默
        try {
            services().audio.playUiSfx(bestGachaRevealSfxKey(results.map((entry) => entry.rarityTier)));
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[GachaFlowCoordinator] reveal sfx failed', error);
        }

        if (this._options.onAfterPullSuccess) {
            try {
                this._options.onAfterPullSuccess(results, shown);
            } catch (error) {
                UCUFLogger.warn(LogCategory.DATA, '[GachaFlowCoordinator] onAfterPullSuccess failed', error);
            }
        }

        if (this._options.onWalletChanged) {
            try {
                this._options.onWalletChanged();
            } catch (error) {
                UCUFLogger.warn(LogCategory.DATA, '[GachaFlowCoordinator] onWalletChanged failed', error);
            }
        }
    }

    /**
     * 結果卡配色照實際稀有度（PROG-2-9810）：每張卡的外框、角標、底圖、名牌、星列，以及右側展示區的標籤與底框，
     * 全部由該卡自己的 rarityTier 查 skin 的 `gacha.card.<稀有度>.<部位>` 色票，同稀有度必同色。
     * 舊作法是「找原稿同稀有度那張示意卡當樣板」，示意卡順序一變、或樣板沒套上，就會顯示原稿的固定配色（SR 變綠、R 變藍）。
     */
    private async _restyleCardsByRarity(host: UIScreenPreviewHost, cards: readonly string[], results: LocalGachaResultEntry[], hero: LocalGachaResultEntry | undefined, badges: readonly GachaResultBadge[] | null): Promise<void> {
        const rarityTiers = results.map((entry) => commercialDisplayTier(entry));
        this._resultHost = host;
        this._resultCardAliases = buildResultSlotAliases(cards, rarityTiers, undefined);
        badges?.forEach((badge, index) => { this._resultCardAliases[gachaLayoutNodeSlotId(`${cards[index]}_badge`)] = `gacha.badge.${badge}`; });
        await host.restyleWithSlots({ ...this._resultCardAliases, ...(hero ? buildHeroSlotAliases(toGachaCardTier(commercialDisplayTier(hero))) : {}) });
    }

    private _toPullResultRarityLabel(rarityTier: string | null | undefined): string {
        return pullResultRarityLabel(rarityTier);
    }

    private _onResultBack(): void { this._runResultAction(this._resultBackAction); }

    private _onResultClose(): void {
        const run = (): void => this._runResultAction(this._resultCloseAction);
        if (!this._portraitPage) { run(); return; }
        // Leaving never accepts silently on portrait
        const batch = this._portraitBatch;
        this._askOnPortrait(leaveConfirm(this._options.translate, batch.count, batch.freeReroll), run);
    }

    private _runResultAction(action: (() => void | Promise<void>) | null): void {
        if (!action || this._resultRepullPending) {
            return;
        }

        Promise.resolve(action()).catch((error) => {
            UCUFLogger.warn(LogCategory.LIFECYCLE, '[GachaFlowCoordinator] back action failed', error);
        });
    }

    private _onResultRepullTen(): void {
        const batch = this._portraitBatch;
        // Paid repulls keep their own cost confirmation
        if ((!this._portraitPage && !this._tenPull) || !batch.freeReroll) { this._repull(); return; }
        this._askOnPortrait(rerollConfirm(this._options.translate, batch.count, batch.topLabel, batch.topName), () => this._repull());
    }

    private _askOnPortrait(model: ReturnType<typeof leaveConfirm>, onYes: () => void): void {
        const stage: Node | null = this._tenPull?.node ?? this._showcaseBinder?.getNode?.('GachaPullResult_stage') ?? null;
        if (!stage?.parent || this._confirmDialog?.isValid || this._resultRepullPending) return;
        const id = this._portraitBatch.topId;
        this._confirmDialog = openTenConfirm(stage.parent, {
            model, onYes,
            face: resolveGachaArtId(id).then((artId) => loadGeneralAvatar(artId)),
        });
    }

    private _revealPortrait(binder: any, plain: boolean): void {
        const stage: Node | null = binder.getNode('GachaPullResult_stage');
        const showcase: Node | null = binder.getNode('GachaPullResult_hero_showcase');
        const hero: Node | null = binder.getNode('GachaPullResult_hero_portrait');
        if (!stage?.parent || !showcase || !hero) return;
        drawRoyalBackdrop(stage, showcase);
        playReveal(stage.parent, drawHeroRays(showcase, hero, plain), plain);
    }

    private _repull(): void {
        const action = this._resultRepullAction;
        if (!action || this._resultRepullPending) {
            return;
        }
        this._resultRepullPending = true;
        tapGuard.runExclusive(action).catch((error) => {
            UCUFLogger.warn(LogCategory.LIFECYCLE, '[GachaFlowCoordinator] repull action failed', error);
        }).then(() => { this._resultRepullPending = false; });
    }

    /** 沒有花費那行字（宿命池免費重轉）時，鈕名放大並移到鈕的正中，不貼著上緣 */
    private _centerRepullLabel(binder: any): void {
        const span: Node | null = binder.getNode ? binder.getNode('GachaPullResult_span_2') : null;
        const label = span?.getComponent(Label);
        const widget = span?.getComponent(Widget);
        const own = span?.getComponent(UITransform);
        const button = span?.parent?.getComponent(UITransform);
        if (!label || !widget || !own || !button) return;
        label.fontSize = Math.max(label.fontSize, 28);
        label.lineHeight = Math.max(label.lineHeight, 36);
        widget.top = centeredTop(button.height, own.height);
        widget.updateAlignment();
    }

    /** 可按的再抽／免費重轉用亮金字；skin 的深墨字配上沒有底圖的按鈕看起來像停用（#2107） */
    private _styleRepullButton(binder: any, enabled: boolean): void {
        if (!enabled) return;
        const node: Node | null = binder.getNode ? binder.getNode('GachaPullResult_repull') : null;
        const label = node?.getComponent(Label);
        if (label) label.color = REPULL_ENABLED_COLOR;
        const spanNode: Node | null = binder.getNode ? binder.getNode('GachaPullResult_span_2') : null;
        const spanLabel = spanNode?.getComponent(Label) ?? (binder.getLabel ? binder.getLabel('GachaPullResult_span_2') : null);
        if (spanLabel) spanLabel.color = REPULL_ENABLED_COLOR;
    }

    /** 一頁看完：主角半身像、台詞與結果卡同時出現，不再多一層「點擊畫面繼續」；heroReveal='hide' 的池只留滿版結果面板 */
    private _stageHeroReveal(binder: any, hasHero: boolean, hideHero = false): void {
        const showcase: Node | null = binder.getNode ? binder.getNode('GachaPullResult_hero_showcase') : null;
        const panel: Node | null = binder.getNode ? binder.getNode('GachaPullResult_panel') : null;
        const stage: Node | null = binder.getNode ? binder.getNode('GachaPullResult_stage') : null;
        if (!showcase || !panel || !stage) return;
        showcase.active = hasHero && !hideHero;
        panel.active = true;
        panel.setScale(1, 1, 1);
        if (!hideHero) return;
        const panelWidget = panel.getComponent(Widget);
        if (panelWidget) {
            panelWidget.isAlignHorizontalCenter = true; panelWidget.horizontalCenter = 0;
            panelWidget.isAlignVerticalCenter = true; panelWidget.verticalCenter = 0;
            panelWidget.updateAlignment();
        } else panel.setPosition(0, 0, 0);
        const scale = fullScreenPanelScale(stage.getComponent(UITransform), panel.getComponent(UITransform));
        panel.setScale(scale, scale, 1);
    }

    /**
     * 十張卡片各掛武將頭像（PROG-2-2247）：掛在卡片第一層底框裡，放在名稱上方；
     * 載完才顯示，換輪時先藏起來，不讓上一輪的頭像冒充。
     */
    private _updateCardPortraits(binder: any, cardIds: readonly string[], results: LocalGachaResultEntry[]): void {
        const seq = ++this._cardPortraitSeq;
        cardIds.forEach((id, index) => {
            const card: Node | null = binder.getNode ? binder.getNode(id) : null;
            const frameHost = card;
            const cardBox = card?.getComponent(UITransform);
            if (!card || !frameHost || !cardBox) return;
            let portraitNode = frameHost.getChildByName(CARD_PORTRAIT_NODE);
            if (!portraitNode) {
                portraitNode = new Node(CARD_PORTRAIT_NODE);
                portraitNode.layer = frameHost.layer;
                // 插在卡面底圖層之上、框線／角標／名牌之下
                const art = frameHost.getChildByName(`skinLayer_${id}_art`);
                frameHost.insertChild(portraitNode, art ? art.getSiblingIndex() + 1 : 0);
                portraitNode.addComponent(UITransform);
                portraitNode.addComponent(Sprite);
            }
            const sprite = portraitNode.getComponent(Sprite)!;
            sprite.enabled = false;
            const entry = results[index];
            if (!entry) return;
            // 頭像填滿名牌以上的卡面（名牌高度直式橫式不同，讀節點）：寬度扣掉外框，高度到名牌上緣；圖是方的，載入後置中裁成同比例，不拉伸
            const width = cardBox.width - 12;
            const height = cardBox.height - (frameHost.getChildByName(`${id}_plate`)?.getComponent(UITransform)?.height ?? 64) - 6;
            portraitNode.getComponent(UITransform)!.setContentSize(width, height);
            portraitNode.setPosition(0, cardBox.height * 0.5 - height * 0.5 - 6, 0);
            void resolveGachaArtId(entry.general.id).then((artId) => (artId === entry.general.id ? loadGeneralAvatar(entry.general.id) : loadGeneralAvatar(artId))).then((frame) => {
                if (seq !== this._cardPortraitSeq || !sprite.isValid || !frame) return;
                sprite.sizeMode = Sprite.SizeMode.CUSTOM;
                sprite.trim = false;
                // 裁切比例用節點的世界縮放算，父層非等比縮放時立繪才不會被壓扁
            const worldScale = portraitNode.getWorldScale();
            sprite.spriteFrame = cropFrameToAspect(frame, renderedBoxAspect(width, height, worldScale.x, worldScale.y));
                sprite.enabled = true;
            }).catch((error) => {
                UCUFLogger.warn(LogCategory.LIFECYCLE, '[GachaFlowCoordinator] card portrait load failed', error);
            });
        });
    }

    private _updateHeroPortrait(binder: any, generalId: string): void {
        const portraitNode: Node | null = binder.getNode ? binder.getNode('GachaPullResult_hero_portrait') : null;
        if (!portraitNode) return;
        bindAvatarTalk(portraitNode, generalId);
        // 版面 objectFit 非 fill 時，圖畫在 <id>_ImageContent 子節點（已按 contain 置中）；換圖要換在那裡並重算大小，
        // 不能在外框另掛 Sprite，否則版面烘進去的示意立繪（關羽）會疊在後面（issue #2086）。
        const content = portraitNode.getChildByName(`${portraitNode.name}_ImageContent`);
        const sprite = (content ?? portraitNode).getComponent(Sprite) ?? (content ?? portraitNode).addComponent(Sprite);
        // 新立繪載完前先藏起來：不讓版面預設圖或上一位冒充這次的主角
        const seq = ++this._heroPortraitSeq;
        sprite.enabled = false;
        void resolveGachaArtId(generalId).then((artId) => loadGeneralPortrait(artId).then((frame) => frame ?? loadGeneralAvatar(artId))).then((frame) => {
            if (seq !== this._heroPortraitSeq || !sprite.isValid || !frame) return;
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.trim = false;
            const box = portraitNode.getComponent(UITransform);
            const target = sprite.node.getComponent(UITransform);
            // 裁成半身再放大，臉看得清楚，腳也不會壓到說話框
            // Portrait has a tall box: show the whole figure, never a horizontal cut
            const cropped = box && !this._portraitPage ? cropFrameToAspect(frame, box.width / Math.max(1, box.height), heroBustCropRect) : frame;
            sprite.spriteFrame = cropped;
            if (box && target) {
                const fit = fitContain(box.width, box.height, cropped.rect.width, cropped.rect.height);
                target.setContentSize(fit.width, fit.height);
            }
            sprite.enabled = true;
        }).catch((error) => {
            UCUFLogger.warn(LogCategory.LIFECYCLE, '[GachaFlowCoordinator] hero portrait load failed', error);
        });
    }

    private _emitError(error: unknown, fallbackMessage: string): void {
        const message = this._options.formatError
            ? this._options.formatError(error, fallbackMessage)
            : (error instanceof Error ? error.message : fallbackMessage);
        this._options.onShowError(message);
    }
}

