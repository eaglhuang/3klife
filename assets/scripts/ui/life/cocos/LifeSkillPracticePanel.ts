// @spec-source → 生活技能最小練習小遊戲細則（包 5）；PROG-2-10555 練習面板原型
/**
 * LifeSkillPracticePanel — 生活技能 30 秒練習面板（鍛造、釣魚）的 Cocos 畫面端
 *
 * 狀態與時間推進全在 ui/life/LifeSkillPracticePanelModel.ts（純邏輯）；判定走 core/life 的
 * LifeSkillPracticeEngine，經驗寫回走 GameSession.applyLifeSkillPractice。這裡只負責：
 *  - 三個頁面：選項（pick）、練習中（playing）、結算（result）；節點一次建好，切頁只改 active；
 *  - 版面以父節點比例（0～1）定位，不寫死像素，保留日後直式／橫式覆寫的空間；
 *  - 文字全走 i18n key（t 由外部注入）；
 *  - 武將台詞泡泡（PROG-2-11199）：開始說 start、結果好說 good、失敗或閒置說 fail_or_idle；
 *    台詞檔只在這項練習開始時載入、面板關閉時釋放（core/dialogue/LifeSkillLineService）。
 *  - 通用按時機練習（game='timing'）：沒有專屬小遊戲的生活技能共用，由 skillId 指定技能；
 *    節奏與成敗門檻由 life-skill-practice-mini.json 的 timing 區塊提供，台詞與存檔都以 skillId 為鍵。
 */
import { tapGuard } from '../../../core/systems/TapGuardCore';
import { withPlayFallback } from '../../../core/life/skillplay/SkillPlayZhFallback';
import { _decorator, Color, Component, EventTouch, Graphics, Label, LabelOutline, Node, Sprite, SpriteFrame, Texture2D, UITransform, resources } from 'cc';
import { LIGHT_REWARD_SEC, lightCountUp, practiceRewardGoods, practiceRewardTier } from '../../../core/life/skillplay/SkillPlayRewardTier';
import { rewardNotice } from '../../../core/reward/RewardScreenLogic';
import { RewardScreen } from '../../core/RewardScreen';
import { HOWTO_KEYS, howToLines, markHowToSeen, shouldAutoShowHowTo } from '../LifeHowTo';
import type { HintStorage } from '../LifeFirstVisitHint';
import { howToTr, makeHowToHelpButton, openHowToCard } from './LifeHowToCard';
import { hasSkillPopupArt, skillPopupArtTexturePath } from '../../../core/life/LifeSkillArtPaths';
import practiceJson from '../../../../resources/data/life-skill-practice-mini.json';
import practiceGamesJson from '../../../../resources/data/life-practice-games.json';
import shopGamesJson from '../../../../resources/data/life-shop-games.json';
import { computePracticeExp, parseLifeSkillPracticeConfig, resolvePractice } from '../../../core/life/LifeSkillPracticeEngine';
import type { LifeSkillPracticeConfig, PracticeGameId, PracticeResult } from '../../../core/life/LifeSkillPracticeEngine';
import { findSkillPlay } from '../../../core/life/skillplay/SkillPlayRegistry';
import { endCardKeyOf, RESULT_LEFT_COL_WIDTH, RESULT_QUIP_BOX, toNextExpText } from '../../../core/life/skillplay/EndCard';
import { isBrewBarred, isLineBlockedFor, mentionsBrew } from '../../../core/systems/AdultGate';
import { playWorkOutput } from '../../../core/life/skillplay/PlayWorkOutput';
import type { PlayResult, SkillPlayEntry } from '../../../core/life/skillplay/SkillPlayTypes';
import { LifeSkillPlayView } from './LifeSkillPlayView';
import type { ApplyPracticeWithGrant } from '../../../core/managers/GameSession';
import { services } from '../../../core/managers/ServiceLoader';
import { goodOfSkill, grantPracticeProductViaApi, practiceProductName, productItemIdOf } from '../../../core/economy/LifeProductStock';
import { itemNameKey } from '../../components/VictoryResultPresenter';
import {
    heatAt, HeatTune, isHot, isStrikeGame, newPracticeRound, packCommitRound, packToggleRound, pickHerbPracticeRound, pourPracticeRound,
    practicePerformanceOf, remainingSec, setPracticeHolding, SMITH_HOT_MAX, SMITH_HOT_MIN, settlementProgress, practiceSkillIdOf,
    startPracticeRound, stopPourPracticeRound, tapPracticeRound, tickPracticeRound,
} from '../LifeSkillPracticePanelModel';
import type {
    HerbKind, PackPracticeCfg, PourPracticeCfg, PracticeLimits, PracticeRoundState, PracticeSetup,
} from '../LifeSkillPracticePanelModel';
import { packSum, pourAmount } from '../LifeShopGameLogic';
import { PRACTICE_QUOTA_CFG, practiceLimitOf } from '../../../core/life/LifeSkillPracticeQuota';
import { DEFAULT_LIFE_SKILLS, findLifeSkillDef } from '../../../core/life/LifeSkills';
import { buildHighPerkRows } from '../LifeSkillPresenter';
import { drawShape } from './SkillPlayShapes';
import { fitLabel, makeBox, makeLabel, newUiNode, placeBox, setBoxColor, dropUnusedTexture } from './LifeUiKit';
import { centeredPanel } from '../LifePortraitLayout';
import type { Translate } from './LifePanelView';
import type { LifeSkillLineKind } from '../../../core/dialogue/LifeSkillLineService';
import {
    PRACTICE_CLOSE_START_MIN_W_CSS, PRACTICE_TEXT_MIN_CSS, PRACTICE_TOUCH_MIN_CSS,
    practiceChromeRects, practiceCssToDesign, practiceExpand, practicePlayRect, practicePlayShrink, practiceRowAboveFits, practiceStageFit, practiceUnit,
} from '../LifeSkillPracticeFit';
import type { PracticeChrome, PracticeRect } from '../LifeSkillPracticeFit';
import { uxFitText } from '../../coreux/UxDraw';

const C_SCRIM = new Color(0, 0, 0, 150);
const C_PANEL = new Color(28, 32, 44, 250);
const C_BTN = new Color(70, 110, 170, 255);
const C_BTN_ACT = new Color(214, 160, 60, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
// 軌道與紅熱區對比（WCAG 約 5.6:1）：非紅熱狀態下紅區要一眼看得清楚
const C_TRACK = new Color(24, 28, 40, 255);
const C_HOT = new Color(255, 96, 48, 255);
const C_MARK = new Color(255, 240, 190, 255);
const C_FILL = new Color(90, 190, 230, 255);
const C_TENSION = new Color(230, 110, 90, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);
const C_BUBBLE = new Color(255, 244, 214, 255);
const C_BUBBLE_TEXT = new Color(40, 30, 24, 255);

const PRACTICE_CFG: LifeSkillPracticeConfig = parseLifeSkillPracticeConfig(practiceJson as unknown);
/** 通用按時機練習的節奏（資料檔 timing 區塊） */
const TIMING_TUNE: HeatTune = {
    taps: PRACTICE_CFG.games.timing.taps,
    periodSec: PRACTICE_CFG.games.timing.periodSec,
    hotMin: PRACTICE_CFG.games.timing.hotMin,
    hotMax: PRACTICE_CFG.games.timing.hotMax,
};

/** 煮食／藥石／書法／斟茶的數值與接入（life-practice-games.json）；技能 id 對應熟練度寫入的生活技能 */
interface PracticeGamesData {
    readonly skillIds: {
        readonly cooking: string; readonly medicine: string; readonly calligraphy: string; readonly tea: string; readonly pack: string;
    };
    readonly limits: PracticeLimits & { readonly teaPours: number };
    readonly herbs: readonly { readonly id: string; readonly nameKey: string; readonly kind: HerbKind }[];
}
const PRACTICE_GAMES = practiceGamesJson as unknown as PracticeGamesData;
const SKILL_OF: Record<Exclude<PracticeGameId, 'timing'>, string> = {
    smithing: 'smithing',
    fishing: 'fishing',
    cooking: PRACTICE_GAMES.skillIds.cooking,
    medicine: PRACTICE_GAMES.skillIds.medicine,
    calligraphy: PRACTICE_GAMES.skillIds.calligraphy,
    tea: PRACTICE_GAMES.skillIds.tea,
    pack: PRACTICE_GAMES.skillIds.pack,
};
/** 採買裝籃：品項、容量與門檻直接取商店市井大街（life-shop-games.json shops.mkt_grocery），與商店同一套數值 */
const GROCERY_SHOP = (shopGamesJson as unknown as {
    shops: { mkt_grocery: { cap: number; ratio: { good: number; ok: number }; items: { nameKey: string; w: number; v: number }[] } };
}).shops.mkt_grocery;
/** 採買的品項格數（2 欄 × 4 列）；超出格數的品項不列入本局 */
const PACK_SLOTS: [number, number][] = [[0.05, 0.66], [0.52, 0.66], [0.05, 0.52], [0.52, 0.52], [0.05, 0.38], [0.52, 0.38], [0.05, 0.24], [0.52, 0.24]];
const PACK_ITEMS = GROCERY_SHOP.items.slice(0, PACK_SLOTS.length);
const PACK_PRACTICE: PackPracticeCfg = {
    items: PACK_ITEMS.map((i) => ({ w: i.w, v: i.v })),
    cap: GROCERY_SHOP.cap,
    ratio: GROCERY_SHOP.ratio,
};
/** 斟茶：水位分級與加水量直接取商店茶館（life-shop-games.json shops.mkt_teahouse），與商店同一套數值 */
const TEA_SHOP = (shopGamesJson as unknown as {
    shops: { mkt_teahouse: { cap: number; good: [number, number]; ok: [number, number]; amount: [number, number] } };
}).shops.mkt_teahouse;
const TEA_PRACTICE: PourPracticeCfg = {
    cap: TEA_SHOP.cap,
    good: TEA_SHOP.good,
    ok: TEA_SHOP.ok,
    amount: TEA_SHOP.amount,
    maxPours: PRACTICE_GAMES.limits.teaPours,
};
/** 開始一局所需的設定；鍛造與釣魚不需要 */
function setupOf(game: PracticeGameId): PracticeSetup | undefined {
    if (game === 'cooking' || game === 'calligraphy') return { limits: PRACTICE_GAMES.limits };
    if (game === 'medicine') return { limits: PRACTICE_GAMES.limits, herbs: PRACTICE_GAMES.herbs.map((h) => h.kind) };
    if (game === 'tea') return { pour: TEA_PRACTICE };
    if (game === 'pack') return { pack: PACK_PRACTICE };
    if (game === 'timing') return { tune: TIMING_TUNE };
    return undefined;
}
/** 點擊紅熱條判定的玩法（鍛造、通用按時機、煮食、書法） */
function isHeatGame(game: PracticeGameId | null): boolean {
    return isStrikeGame(game) || game === 'cooking' || game === 'calligraphy';
}

/** 結算頁高等級好處列數上限（個性、額外怪癖、內政、戰場、傳承） */
const PERK_ROWS = 5;

/** 練習成品的領獎列：鍵用實際入庫品項（ITEM_GOOD_*）的道具名鍵；中文名給翻譯缺鍵時退回用。查不到成品就用作品名鍵。 */
function productRewardName(skillId: string, count: number, fallbackKey: string): { nameKey: string; nameZh: string; count: number } {
    const good = goodOfSkill(skillId);
    const nameKey = good ? itemNameKey(productItemIdOf(good.id)) : fallbackKey;
    return { nameKey, nameZh: practiceProductName(skillId), count };
}

type Page = 'pick' | 'playing' | 'result';

/** 開啟面板的參數：武將必填；game 有值則略過選項頁直接開始（場景熱區入口）。 */
export interface PracticeOpenOptions {
    readonly generalId: string;
    readonly game?: PracticeGameId;
    /** 生活技能 id（存檔與台詞用）；game 為 timing（通用練習）時必填，其餘未填則以 game 為技能 id */
    readonly skillId?: string;
    /** 說明卡「已看過」的本機偏好（由場景傳入）；不給＝無法記住，說明卡仍可顯示 */
    readonly storage?: HintStorage | null;
}

const { ccclass } = _decorator;

@ccclass('LifeSkillPracticePanel')
export class LifeSkillPracticePanel extends Component {
    private t: Translate = (k) => k;
    private onClose: () => void = () => undefined;
    /** 這次開啟有沒有真的練成一次（有入帳） */
    private practiced = false;
    /** 練習的武將（場景裡點到的那位，PROG-2-10555）；結算與次數都記在他身上 */
    private generalId = '';
    /** 本次練習的生活技能 id（存檔與台詞檔的鍵） */
    private skillKey = '';
    private quotaLb!: Label;
    private state: PracticeRoundState = newPracticeRound();
    private settled = false;
    /** 結算輕量跳字（只演出，不發獎）；開著時吃掉點擊 */
    private rewardFx: { node: Node; label: Label; total: number; elapsed: number } | null = null;
    /** 統一領獎畫面（升級或成品）；開著時不可重開局、不可重複領 */
    private rewardScreen: RewardScreen | null = null;
    private leaving = false;
    /** 本局是不是「純玩玩」：本季次數用完後照樣能玩，但不加熟練度、不出材料 */
    private casual = false;
    /** 本局專屬玩法的結果（結算時換算成品入我的作品；舊機制為 null） */
    private lastPlayResult: PlayResult | null = null;
    private page: Page = 'pick';
    private readonly pages: Partial<Record<Page, Node>> = {};

    private titleLb!: Label;
    private timerLb!: Label;
    private builtPlayRect: [number, number, number, number] | null = null;
    private hintLb!: Label;
    private heatTrack!: Node;
    private heatHot!: Node;
    private heatMark!: Node;
    private strikeBtn!: Node;
    private strikeLb!: Label;
    private holdBtn!: Node;
    private holdLb!: Label;
    private progressBox!: Node;
    private progressFill!: Node;
    private progressLb!: Label;
    private tensionBox!: Node;
    private tensionFill!: Node;
    private resultTitle!: Label;
    private resultExp!: Label;
    private resultLevel!: Label;
    private resultNote!: Label;
    /** 結束小卡的一句評語（右欄，成品插圖下方） */
    private resultQuip!: Label;
    private resultProductLb!: Label;
    private againBtn!: Node;
    private againLb!: Label;
    private lastPlayEntry: SkillPlayEntry | null = null;
    private resultProgressLb!: Label;
    private resultBarBox!: Node;
    private resultBarFill!: Node;
    private resultToNextLb!: Label;
    /** 結算頁的高等級好處列（最多 PERK_ROWS 列，重用節點） */
    private readonly perkLbs: Label[] = [];
    private pickSmithLb!: Label;
    private pickFishLb!: Label;
    private pickCookLb!: Label;
    private pickMedLb!: Label;
    private pickCalliLb!: Label;
    private pickTeaLb!: Label;
    private pickPackLb!: Label;
    private stopBtn!: Node;
    private stopLb!: Label;
    /** 藥石：四味藥材的按鈕（藥石頁才顯示） */
    private readonly herbBtns: Node[] = [];
    private readonly herbLbs: Label[] = [];
    /** 採買：品項按鈕（採買頁才顯示，最多 PACK_SLOTS 格） */
    private readonly packBtns: Node[] = [];
    private readonly packLbs: Label[] = [];
    private bubbleBox!: Node;
    private bubbleLb!: Label;
    /** 目前已載入台詞檔的技能（面板關閉時要離開）；loadSeq 用來丟掉過期的非同步載入 */
    private lineSkill: string | null = null;
    private loadSeq = 0;
    /** 專屬玩法（有登錄的技能）：畫面與已玩秒數；沒登錄的技能沿用上面的舊機制 */
    private playView: LifeSkillPlayView | null = null;
    private playEntry: SkillPlayEntry | null = null;
    private playElapsed = 0;
    /** 「關閉」鈕的文字（選項頁與結算頁各一個） */
    private readonly closeLbs: Label[] = [];
    /** 結算頁的技能彈出插圖：有圖顯示 Sprite，缺圖顯示文字徽章（預設底圖） */
    private artSprite!: Sprite;
    private artBadgeBox!: Node;
    private artFrame: SpriteFrame | null = null;
    private artBadgeLb!: Label;
    /** 目前持有的插圖資源路徑（關閉或換圖時 release） */
    private artTex: Texture2D | null = null;
    /** 載入序號：換圖或關閉後，舊的非同步回呼直接丟棄 */
    private artSeq = 0;
    /** 設計尺寸＝開啟時父節點的尺寸；尺寸變了只縮放舞台（stage），不重建節點、不重開局 */
    private designW = 0;
    private designH = 0;
    private stage!: Node;
    private scrimNode!: Node;
    private panelW = 0;
    private panelH = 0;
    private panelY = 0;
    /** 每 CSS px 的畫布單位數（畫布短邊 ÷ 390） */
    private unit = 1;
    /** 上方一排最近一次的排版（字級重算用） */
    private chrome: PracticeChrome | null = null;
    private fit = { scale: 1, x: 0, y: 0 };
    private resizeParent: Node | null = null;
    /** 開局前的關閉鈕（點一下開始之前可離開；覆蓋在 StartTap 之上） */
    private closeStartBox!: Node;
    /** 有獨立觸控範圍的鈕：畫面不變，觸控範圍補到至少 44 CSS px */
    private readonly touchHits: { box: Node; hit: Node }[] = [];

    /**
     * 開啟練習面板：掛在 parent 底下、覆蓋整個 parent；關閉即銷毀根節點。
     * opts.game 有值＝從場景熱區進來，直接開始該項練習；無值＝停在選項頁。
     */
    public static open(parent: Node, t: Translate, onClose: (practiced: boolean) => void, opts: PracticeOpenOptions): LifeSkillPracticePanel {
        const root = newUiNode('LifeSkillPractice', parent);
        const pui = parent.getComponent(UITransform);
        const w = pui ? pui.width : 1280;
        const h = pui ? pui.height : 720;
        root.getComponent(UITransform)!.setContentSize(w, h);
        // 根節點錨點為左下角；父節點錨點若在中心（場景慣例），需位移到覆蓋父節點，否則面板會錯位
        root.setPosition(-w * (pui ? pui.anchorX : 0), -h * (pui ? pui.anchorY : 0), 0);
        const panel = root.addComponent(LifeSkillPracticePanel);
        panel.init(t, () => { if (root.isValid) root.destroy(); onClose(panel.practiced); }, opts);
        return panel;
    }

    public init(t: Translate, onClose: () => void, opts: PracticeOpenOptions): void {
        tapGuard.markRapid(this.node); // practice mini-games need fast repeated taps
        this.t = withPlayFallback(t);
        this.onClose = onClose;
        this.howToStore = opts.storage ?? null;
        this.generalId = opts.generalId;
        const rootUi = this.node.getComponent(UITransform)!;
        this.designW = rootUi.width;
        this.designH = rootUi.height;
        this.fit = practiceStageFit(this.designW, this.designH, this.designW, this.designH);
        this.unit = practiceUnit(this.designW, this.designH);
        this.build();
        this.layoutChrome();
        const parent = this.node.parent;
        if (parent) {
            this.resizeParent = parent;
            parent.on(Node.EventType.SIZE_CHANGED, this.onParentResize, this);
        }
        this.showPage('pick');
        if (opts.game) this.startGame(opts.game, opts.skillId);
    }

    /** 以父節點尺寸的比例定位：fx/fy 為左下角、fw/fh 為寬高（0～1）。 */
    private place(n: Node, fx: number, fy: number, fw: number, fh: number): void {
        const pw = n.parent!.getComponent(UITransform)!;
        placeBox(n, fx * pw.width, fy * pw.height, fw * pw.width, fh * pw.height);
    }

    private text(parent: Node, name: string, fx: number, fy: number, fw: number, fh: number, size: number, color: Color): Label {
        const box = newUiNode(name, parent);
        this.place(box, fx, fy, fw, fh);
        const lb = makeLabel(box, 'Text', size, color, 'center');
        const ui = box.getComponent(UITransform)!;
        fitLabel(lb, ui.width, ui.height);
        return lb;
    }

    private button(parent: Node, name: string, fx: number, fy: number, fw: number, fh: number, color: Color, onTap: () => void): Node {
        const box = makeBox(parent, name, color);
        this.place(box, fx, fy, fw, fh);
        const lb = makeLabel(box, 'Text', 28, C_TEXT);
        const ui = box.getComponent(UITransform)!;
        fitLabel(lb, ui.width, ui.height);
        box.on(Node.EventType.TOUCH_END, onTap);
        return box;
    }

    private makePage(panel: Node, p: Page): Node {
        const n = newUiNode(p, panel);
        this.place(n, 0, 0, 1, 1);
        this.pages[p] = n;
        return n;
    }

    private build(): void {
        const scrim = makeBox(this.node, 'Scrim', C_SCRIM);
        this.scrimNode = scrim;
        this.place(scrim, 0, 0, 1, 1);
        // 遮罩永遠蓋滿並攔住觸控（開始與結束都攔）
        scrim.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
        scrim.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; });
        this.stage = newUiNode('Stage', this.node);
        placeBox(this.stage, 0, 0, this.designW, this.designH);
        this.stage.setScale(this.fit.scale, this.fit.scale, 1);
        this.stage.setPosition(this.fit.x, this.fit.y, 0);
        const panel = makeBox(this.stage, 'Panel', C_PANEL);
        // 直式面板改成接近正方的比例（原 1.45 是橫式比例，直式放不下 44 px 的觸控鈕）
        const pr = centeredPanel(this.designW, this.designH, 0.6, 0.64, this.designH > this.designW ? 0.8 : 1.45);
        this.panelW = pr.w;
        this.panelH = pr.h;
        this.panelY = pr.y;
        placeBox(panel, pr.x, pr.y, pr.w, pr.h);

        this.bubbleBox = makeBox(panel, 'LineBubble', C_BUBBLE);
        this.bubbleLb = makeLabel(this.bubbleBox, 'Text', 24, C_BUBBLE_TEXT);
        this.bubbleBox.active = false;
        this.titleLb = this.text(panel, 'Title', 0.03, 0.86, 0.66, 0.1, 34, C_GOLD);
        this.timerLb = this.text(panel, 'Timer', 0.72, 0.9, 0.24, 0.06, 26, C_SUB);

        const pick = this.makePage(panel, 'pick');
        this.pickSmithLb = this.button(pick, 'PickSmithing', 0.05, 0.6, 0.42, 0.12, C_BTN, () => this.startGame('smithing')).getChildByName('Text')!.getComponent(Label)!;
        this.pickFishLb = this.button(pick, 'PickFishing', 0.53, 0.6, 0.42, 0.12, C_BTN, () => this.startGame('fishing')).getChildByName('Text')!.getComponent(Label)!;
        this.pickCookLb = this.button(pick, 'PickCooking', 0.05, 0.44, 0.42, 0.12, C_BTN, () => this.startGame('cooking')).getChildByName('Text')!.getComponent(Label)!;
        this.pickMedLb = this.button(pick, 'PickMedicine', 0.53, 0.44, 0.42, 0.12, C_BTN, () => this.startGame('medicine')).getChildByName('Text')!.getComponent(Label)!;
        this.pickCalliLb = this.button(pick, 'PickCalligraphy', 0.05, 0.28, 0.42, 0.12, C_BTN, () => this.startGame('calligraphy')).getChildByName('Text')!.getComponent(Label)!;
        this.pickTeaLb = this.button(pick, 'PickTea', 0.53, 0.28, 0.42, 0.12, C_BTN, () => this.startGame('tea')).getChildByName('Text')!.getComponent(Label)!;
        // 採買放在第 5 列左側；關閉鈕與配額字移到下方讓出位置（版面未實機驗）
        this.pickPackLb = this.button(pick, 'PickPack', 0.05, 0.08, 0.42, 0.09, C_BTN, () => this.startGame('pack')).getChildByName('Text')!.getComponent(Label)!;
        this.quotaLb = this.text(pick, 'Quota', 0.1, 0.19, 0.8, 0.06, 24, C_SUB);
        this.closeLbs.push(this.touchButton(pick, 'CloseA', 0.53, 0.08, 0.42, 0.09, C_CLOSE, () => this.leave()));

        const play = this.makePage(panel, 'playing');
        this.hintLb = this.text(play, 'Hint', 0.05, 0.76, 0.9, 0.08, 24, C_SUB);
        // 「？」鈕：重看這個玩法的說明（PROG-2-12535）
        this.howToBtn = makeHowToHelpButton(play, 0, 0, howToTr((k, fb) => this.tf(k, fb))(HOWTO_KEYS.help), () => this.showHowTo(false), 56);
        this.place(this.howToBtn, 0.86, 0.82, 0.1, 0.09);
        const helpUi = this.howToBtn.getComponent(UITransform)!;
        fitLabel(this.howToBtn.getChildByName('Text')!.getComponent(Label)!, helpUi.width, helpUi.height);
        // 開局前的關閉鈕：放在玩法區外（上方一排），點一下開始之前可直接離開
        this.closeStartBox = makeBox(play, 'CloseStart', C_CLOSE);
        const csLb = makeLabel(this.closeStartBox, 'Text', 28, C_TEXT);
        this.closeLbs.push(csLb);
        this.closeStartBox.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
        this.closeStartBox.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; this.leave(); });
        this.closeStartBox.active = false;
        this.heatTrack = makeBox(play, 'HeatTrack', C_TRACK);
        this.place(this.heatTrack, 0.1, 0.5, 0.8, 0.07);
        this.heatHot = makeBox(this.heatTrack, 'HeatHot', C_HOT);
        this.place(this.heatHot, SMITH_HOT_MIN, 0, SMITH_HOT_MAX - SMITH_HOT_MIN, 1);
        this.heatMark = makeBox(this.heatTrack, 'HeatMark', C_MARK);
        this.strikeBtn = this.button(play, 'Strike', 0.1, 0.22, 0.8, 0.18, C_BTN_ACT, () => this.onStrike());
        this.strikeLb = this.strikeBtn.getChildByName('Text')!.getComponent(Label)!;

        this.stopBtn = this.button(play, 'Stop', 0.52, 0.22, 0.38, 0.18, C_BTN, () => this.onStop());
        this.stopLb = this.stopBtn.getChildByName('Text')!.getComponent(Label)!;
        this.holdBtn = this.button(play, 'Hold', 0.1, 0.22, 0.8, 0.18, C_BTN_ACT, () => undefined);
        this.holdLb = this.holdBtn.getChildByName('Text')!.getComponent(Label)!;
        this.holdBtn.on(Node.EventType.TOUCH_START, () => this.setHolding(true));
        this.holdBtn.on(Node.EventType.TOUCH_END, () => this.setHolding(false));
        this.holdBtn.on(Node.EventType.TOUCH_CANCEL, () => this.setHolding(false));
        this.progressBox = makeBox(play, 'ProgressTrack', C_TRACK);
        this.place(this.progressBox, 0.1, 0.5, 0.8, 0.06);
        this.progressFill = makeBox(this.progressBox, 'ProgressFill', C_FILL);
        this.progressLb = this.text(play, 'ProgressText', 0.1, 0.44, 0.8, 0.05, 22, C_SUB);
        this.tensionBox = makeBox(play, 'TensionTrack', C_TRACK);
        this.place(this.tensionBox, 0.1, 0.6, 0.8, 0.05);
        this.tensionFill = makeBox(this.tensionBox, 'TensionFill', C_TENSION);
        // 藥石：四味藥材以 2×2 排列，依資料檔的藥材數建立（最多四味）
        const herbSlots: [number, number][] = [[0.1, 0.5], [0.52, 0.5], [0.1, 0.27], [0.52, 0.27]];
        PRACTICE_GAMES.herbs.slice(0, herbSlots.length).forEach((_, i) => {
            const [fx, fy] = herbSlots[i];
            const btn = this.button(play, 'Herb' + i, fx, fy, 0.38, 0.17, C_BTN, () => this.pickHerb(i));
            this.herbBtns.push(btn);
            this.herbLbs.push(btn.getChildByName('Text')!.getComponent(Label)!);
        });
        // 採買：品項以 2×4 排列，依商店資料的品項數建立（最多 PACK_SLOTS 格）
        PACK_ITEMS.forEach((_, i) => {
            const [fx, fy] = PACK_SLOTS[i];
            const btn = this.button(play, 'PackItem' + i, fx, fy, 0.43, 0.11, C_BTN, () => this.packToggle(i));
            this.packBtns.push(btn);
            this.packLbs.push(btn.getChildByName('Text')!.getComponent(Label)!);
        });

        const result = this.makePage(panel, 'result');
        // 右上角留給技能彈出插圖（0.74～0.98 × 0.58～0.84），文字列寬度讓出該區
        this.resultTitle = this.text(result, 'ResultTitle', 0.05, 0.85, 0.9, 0.1, 40, C_TEXT);
        this.resultExp = this.text(result, 'ResultExp', 0.05, 0.76, 0.68, 0.08, 28, C_GOLD);
        this.resultLevel = this.text(result, 'ResultLevel', 0.05, 0.69, 0.68, 0.06, 26, C_TEXT);
        this.resultProgressLb = this.text(result, 'ResultProgress', 0.05, 0.62, 0.68, 0.05, 22, C_SUB);
        this.resultBarBox = makeBox(result, 'ResultBarTrack', C_TRACK);
        this.place(this.resultBarBox, 0.1, 0.57, 0.6, 0.04);
        this.resultBarFill = makeBox(this.resultBarBox, 'ResultBarFill', C_FILL);
        this.resultToNextLb = this.text(result, 'ResultToNext', 0.05, 0.51, 0.68, 0.05, 22, C_SUB);
        this.resultNote = this.text(result, 'ResultNote', 0.05, 0.45, RESULT_LEFT_COL_WIDTH, 0.05, 22, C_GOLD);
        this.resultQuip = this.text(result, 'ResultQuip', RESULT_QUIP_BOX.fx, RESULT_QUIP_BOX.fy, RESULT_QUIP_BOX.fw, RESULT_QUIP_BOX.fh, 22, C_GOLD);
        this.resultProductLb = this.text(result, 'ResultProduct', 0.05, 0.395, RESULT_LEFT_COL_WIDTH, 0.05, 22, C_TEXT);
        this.buildArt(result);
        for (let i = 0; i < PERK_ROWS; i++) {
            this.perkLbs.push(this.text(result, `Perk${i}`, 0.04, 0.335 - i * 0.052, 0.92, 0.05, 20, C_SUB));
        }
        this.againBtn = this.button(result, 'Again', 0.05, 0.02, 0.4, 0.1, C_BTN, () => this.playAgain());
        this.againLb = this.againBtn.getChildByName('Text')!.getComponent(Label)!;
        this.againBtn.active = false;
        this.closeLbs.push(this.touchButton(result, 'CloseB', 0.55, 0.02, 0.4, 0.1, C_CLOSE, () => this.leave()));
    }

    /** 關閉鈕（有獨立觸控範圍）：畫面尺寸不變，透明觸控節點補到至少 44 CSS px；回傳文字 Label */
    private touchButton(parent: Node, name: string, fx: number, fy: number, fw: number, fh: number, color: Color, onTap: () => void): Label {
        const box = makeBox(parent, name, color);
        this.place(box, fx, fy, fw, fh);
        const lb = makeLabel(box, 'Text', 28, C_TEXT);
        const ui = box.getComponent(UITransform)!;
        fitLabel(lb, ui.width, ui.height);
        const hit = newUiNode(`${name}Hit`, parent);
        hit.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
        hit.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; onTap(); });
        this.touchHits.push({ box, hit });
        return lb;
    }

    /**
     * 面板上方一排與開局前大關閉鈕的位置。換算：CSS px → 設計單位 = css × unit ÷ 舞台縮放。
     * 觸控至少 44 CSS px；開局前關閉鈕寬至少 96 CSS px、字至少 14 CSS px。
     * 一排預設在面板內最上緣；會蓋到玩法區且上方放得下時，改放到面板外的上方空白處。
     */
    private layoutChrome(): void {
        const u = this.unit;
        const sc = this.fit.scale;
        const touch = practiceCssToDesign(PRACTICE_TOUCH_MIN_CSS, u, sc);
        const closeW = practiceCssToDesign(PRACTICE_CLOSE_START_MIN_W_CSS, u, sc);
        const rootH = this.node.getComponent(UITransform)!.height;
        const allowAbove = practiceRowAboveFits(this.fit, this.panelY + this.panelH, touch, rootH);
        const r = practiceChromeRects(this.panelW, this.panelH, touch, closeW, allowAbove);
        this.chrome = r;
        const put = (n: Node, rc: PracticeRect, lb?: Label): void => {
            placeBox(n, rc.x, rc.y, rc.w, rc.h);
            if (lb) fitLabel(lb, rc.w, rc.h);
        };
        // 標題與計時的文字節點包在外框裡：要搬的是外框，搬文字節點會疊上外框原位（計時被關閉鈕蓋住）
        put(this.titleLb.node.parent!, r.title);
        put(this.timerLb.node.parent!, r.timer);
        fitLabel(this.titleLb, r.title.w, r.title.h);
        fitLabel(this.timerLb, r.timer.w, r.timer.h);
        if (this.playView && this.builtPlayRect) {
            this.playView.shrinkTo(practicePlayShrink(this.builtPlayRect, practicePlayRect(this.panelH, r)));
        }
        put(this.howToBtn, r.help);
        put(this.closeStartBox, r.close);
        // 開局前關閉鈕的字至少 14 CSS px
        this.closeStartBox.getChildByName('Text')!.getComponent(Label)!.fontSize = practiceCssToDesign(PRACTICE_TEXT_MIN_CSS, u, sc);
        for (const t of this.touchHits) {
            const ui = t.box.getComponent(UITransform)!;
            const rc = practiceExpand({ x: t.box.position.x, y: t.box.position.y, w: ui.width, h: ui.height }, touch, touch);
            placeBox(t.hit, rc.x, rc.y, rc.w, rc.h);
        }
    }

    /** 父節點尺寸變了（例如直拿轉橫拿）：遮罩蓋滿新畫面，舞台等比縮放置中；局面、計時、次數都不動 */
    private onParentResize(): void {
        const parent = this.resizeParent;
        if (!parent || !this.node.isValid) return;
        const pui = parent.getComponent(UITransform);
        if (!pui) return;
        const w = pui.width;
        const h = pui.height;
        this.node.getComponent(UITransform)!.setContentSize(w, h);
        this.node.setPosition(-w * pui.anchorX, -h * pui.anchorY, 0);
        this.fit = practiceStageFit(w, h, this.designW, this.designH);
        this.unit = practiceUnit(w, h);
        this.stage.setPosition(this.fit.x, this.fit.y, 0);
        this.stage.setScale(this.fit.scale, this.fit.scale, 1);
        this.place(this.scrimNode, 0, 0, 1, 1);
        this.layoutChrome();
    }

    /** 結算頁右上角的技能彈出插圖框（圖與文字徽章共用同一區） */
    private buildArt(result: Node): void {
        const frame = makeBox(result, 'SkillArt', C_TRACK);
        this.place(frame, 0.74, 0.58, 0.24, 0.26);
        const imgNode = newUiNode('Image', frame);
        this.place(imgNode, 0, 0, 1, 1);
        this.artSprite = imgNode.addComponent(Sprite);
        this.artSprite.sizeMode = Sprite.SizeMode.CUSTOM;
        imgNode.active = false;
        this.artBadgeBox = makeBox(frame, 'ArtBadge', C_BTN);
        this.place(this.artBadgeBox, 0, 0, 1, 1);
        this.artBadgeLb = makeLabel(this.artBadgeBox, 'Text', 64, C_TEXT, 'center');
        const ui = this.artBadgeBox.getComponent(UITransform)!;
        fitLabel(this.artBadgeLb, ui.width, ui.height);
    }

    /**
     * 顯示技能彈出插圖：先顯示文字徽章，有圖檔再動態載入換上；缺圖或載入失敗就留徽章，不報錯。
     * 換圖前會先 release 舊圖，避免記憶體累積。
     */
    private showArt(skillId: string): void {
        this.releaseArt();
        const seq = this.artSeq;
        this.artBadgeBox.active = false; // 沒有插圖就不顯示色塊；插圖載入成功才露出
        this.artSprite.node.active = false;
        const path = skillPopupArtTexturePath(skillId);
        if (!path || !hasSkillPopupArt(skillId)) return;
        // 插圖 png 的 meta 是 texture 型別：載 Texture2D 再包成 SpriteFrame
        resources.load(path, Texture2D, (err, tex) => {
            if (err || !tex) { console.warn(`[LifeSkillPractice] 技能插圖載入失敗 ${skillId}: ${err?.message ?? 'no texture'}`); return; }
            if (seq !== this.artSeq || !this.artSprite?.isValid) {
                dropUnusedTexture(tex);
                return;
            }
            const sf = new SpriteFrame();
            sf.texture = tex;
            tex.addRef();
            this.artTex = tex;
            this.artFrame = sf;
            this.artSprite.spriteFrame = sf;
            this.artSprite.node.active = true;
        });
    }

    /** 放掉目前持有的插圖並讓未完成的載入失效。 */
    private releaseArt(): void {
        this.artSeq++;
        if (this.artSprite?.isValid) this.artSprite.spriteFrame = null;
        if (this.artFrame) { this.artFrame.destroy(); this.artFrame = null; }
        this.artTex?.decRef();
        this.artTex = null;
    }

    private showPage(p: Page): void {
        this.page = p;
        // 結算頁有自己的大標題，頂端的技能名標題會與它重疊，所以結算頁先隱藏
        this.titleLb.node.active = p !== 'result';
        for (const k of ['pick', 'playing', 'result'] as Page[]) {
            const n = this.pages[k];
            if (n) n.active = k === p;
        }
        if (p !== 'playing') this.timerLb.string = '';
        if (p === 'pick') {
            this.bubbleBox.active = false;
            this.titleLb.string = this.t('life.practice.title');
            this.pickSmithLb.string = this.pickName('smithing');
            this.pickFishLb.string = this.pickName('fishing');
            this.pickCookLb.string = this.pickName('cooking');
            this.pickMedLb.string = this.pickName('medicine');
            this.pickCalliLb.string = this.pickName('calligraphy');
            this.pickTeaLb.string = this.pickName('tea');
            this.pickPackLb.string = this.pickName('pack');
            this.refreshQuota();
        }
        for (const lb of this.closeLbs) lb.string = this.t('life.practice.close');
    }

    /** 台詞來源（掛在共用台詞系統底下） */
    private lineSource() {
        return services().dialogue.lifeSkillLineSource(() => services().i18n.currentLocale);
    }

    /** 開始練習：載入該技能台詞檔，載入完說 start 句（期間若換技能或面板已關，丟掉結果） */
    private enterLines(skillId: string): void {
        this.leaveLines();
        const seq = ++this.loadSeq;
        const src = this.lineSource();
        void src.enter(skillId).then(() => {
            if (seq !== this.loadSeq || !this.node.isValid) { src.leave(skillId); return; }
            this.lineSkill = skillId;
            this.sayLine('start');
        });
    }

    private leaveLines(): void {
        this.loadSeq += 1;
        if (this.lineSkill) this.lineSource().leave(this.lineSkill);
        this.lineSkill = null;
    }

    /** 說一句台詞：結算頁泡泡放在關閉鈕上方，其餘頁放在提示文字下方 */
    private sayLine(kind: LifeSkillLineKind, outcome?: string): void {
        const game = this.lineSkill;
        if (!game) return;
        // 專屬玩法自帶的開始／成功／失敗台詞（life.play.<技能>.line.*）優先；沒有才用武將台詞檔
        const playKey = findSkillPlay(this.skillKey) ? `life.play.${this.skillKey}.line.${kind === 'good' ? 'success' : kind === 'start' ? 'start' : 'fail'}` : '';
        const drawKey = playKey && outcome === 'draw' ? `life.play.${this.skillKey}.line.draw` : '';
        const drawText = drawKey ? this.t(drawKey) : '';
        let playText = drawText && drawText !== drawKey ? drawText : (playKey ? this.t(playKey) : '');
        if ((isBrewBarred(this.generalId, this.skillKey) && mentionsBrew(playText)) || isLineBlockedFor(this.generalId, playText)) playText = '';
        const text = playText && playText !== playKey ? playText : this.lineSource().lineFor(this.generalId, game, kind);
        if (!text || (this.state.game === 'pack' && this.page !== 'result')) { this.bubbleBox.active = false; return; }
        if (this.page === 'result') this.place(this.bubbleBox, 0.05, 0.175, 0.9, 0.07);
        // 專屬玩法：狀態列在玩法區上緣，台詞改放最底，不蓋住杯數與爐火狀態
        else if (this.playEntry) this.place(this.bubbleBox, 0.03, 0.003, 0.94, 0.088);
        else this.place(this.bubbleBox, 0.05, 0.66, 0.9, 0.08);
        const ui = this.bubbleBox.getComponent(UITransform)!;
        const lbUi = this.bubbleLb.node.getComponent(UITransform)!;
        placeBox(this.bubbleLb.node, 0, 0, ui.width, ui.height);
        fitLabel(this.bubbleLb, lbUi.width, lbUi.height, 12);
        // 台詞字級以 CSS px 定（14），長句換行，放不下才縮
        const fs = Math.round(practiceCssToDesign(PRACTICE_TEXT_MIN_CSS, this.unit, this.fit.scale));
        this.bubbleLb.fontSize = fs;
        this.bubbleLb.lineHeight = Math.round(fs * 1.15);
        this.bubbleLb.enableWrapText = true;
        this.bubbleLb.string = text;
        this.bubbleBox.active = true;
    }

    protected onDestroy(): void {
        this.resizeParent?.off(Node.EventType.SIZE_CHANGED, this.onParentResize, this);
        this.resizeParent = null;
        this.endPlay();
        this.dismissExpGain();
        this.rewardScreen?.destroy();
        this.rewardScreen = null;
        this.releaseArt();
        this.leaveLines();
    }

    /** 本季剩餘次數顯示（換季即自動歸零，見 LifeSkillPracticeQuota）；用完改提示可以純玩玩 */
    private refreshQuota(): void {
        const session = services().session;
        const left = session.practiceRemaining(this.generalId);
        // 圖示化：☆ 剩餘/上限；用完加 × 表示純玩玩（說明文字收進「？」卡）
        const limit = practiceLimitOf(PRACTICE_QUOTA_CFG, this.generalId);
        this.quotaLb.string = left > 0 ? `☆ ${left}/${limit}` : `☆ 0/${limit} —`;
    }

    /** 本季次數是否已用完（用完就是純玩玩） */
    private isCasual(): boolean {
        return services().session.practiceRemaining(this.generalId) <= 0;
    }

    /** 選單按鈕文字：次數用完時改成「純玩玩・技能名」 */
    private pickName(game: string): string {
        const name = this.t(`life.practice.${game}.name`);
        return this.isCasual() ? this.tf('life.practice.casual.pick', '純玩玩・{0}', name) : name;
    }

    /** 技能名稱：有該技能的四語系名稱就用；沒有（通用練習的缺名技能）退回通用標題。 */
    private skillTitle(skillId: string): string {
        if (isBrewBarred(this.generalId, skillId)) return this.tf('life.skill.cooking_kitchen', '做菜');
        const k = `life.skill.${skillId}`;
        const name = this.t(k);
        const missing = !name || name === k || name.includes('undefined');
        return missing ? this.t('life.practice.timing.name') : name;
    }

    /** 不可叫 start：引擎會在第一幀自動呼叫同名函式 */
    private startGame(game: PracticeGameId, skillId?: string): void {
        // 解析不到技能 id（例如通用按時機沒給 skillId）就不開練習，絕不組出含 undefined 的鍵
        const key = practiceSkillIdOf(game, skillId) ?? (game === 'timing' ? null : SKILL_OF[game]);
        if (!key) return;
        this.casual = this.isCasual();
        const playEntry = findSkillPlay(key);
        if (playEntry) { this.startPlay(playEntry, key); return; }
        const started = startPracticeRound(newPracticeRound(), game, setupOf(game));
        if (started.phase !== 'playing') return;
        this.state = started;
        this.skillKey = key;
        this.enterLines(key);
        this.settled = false;
        this.titleLb.string = game === 'timing' ? this.skillTitle(key) : this.t(`life.practice.${game}.name`);
        this.hintLb.string = this.t(`life.practice.${game}.hint`);
        // 長句提示不常駐，改由「？」說明卡呈現（hintLb 字串仍保留供 howToLines 使用）
        this.hintLb.node.active = false;
        this.armHowTo(`practice:${game}:${key}`);
        this.holdLb.string = `▲ ${this.t('life.practice.fishing.hold')}`;
        const isHeat = isHeatGame(game);
        const isTea = game === 'tea';
        const isPack = game === 'pack';
        this.heatTrack.active = isHeat;
        // 斟茶只用「加水」「收壺」兩顆鈕與水位條；加水鈕縮成左半、收壺鈕在右半
        this.strikeBtn.active = isHeat || isTea;
        this.place(this.strikeBtn, 0.1, 0.22, isTea ? 0.38 : 0.8, 0.18);
        // 採買沒有主按鈕：收尾鈕改為「裝好了」，置於品項列下方；斟茶收尾鈕維持原位
        this.stopBtn.active = isTea || isPack;
        const stopRect: [number, number, number, number] = isPack ? [0.1, 0.06, 0.8, 0.12] : [0.52, 0.22, 0.38, 0.18];
        this.place(this.stopBtn, ...stopRect);
        this.strikeLb.string = isPack ? '' : `${isTea ? '▼' : '■'} ${this.t(`life.practice.${game === 'timing' ? 'smithing' : game}.strike`)}`;
        this.stopLb.string = isPack ? `★ ${this.t('life.practice.pack.confirm')}` : `■ ${this.t('life.practice.tea.stop')}`;
        this.holdBtn.active = game === 'fishing';
        this.progressBox.active = game === 'fishing' || isTea || isPack;
        this.progressLb.node.active = game === 'fishing' || isTea || isPack;
        this.tensionBox.active = game === 'fishing';
        this.packBtns.forEach((b, i) => {
            b.active = isPack;
            if (isPack) this.packLbs[i].string = this.t('life.practice.pack.item', this.t(PACK_ITEMS[i].nameKey), String(PACK_ITEMS[i].w));
        });
        this.herbBtns.forEach((b, i) => {
            b.active = game === 'medicine';
            if (game === 'medicine') this.herbLbs[i].string = this.t(PRACTICE_GAMES.herbs[i].nameKey);
        });
        if (isHeat) {
            const t = this.state.tune;
            this.place(this.heatHot, t.hotMin, 0, t.hotMax - t.hotMin, 1);
        }
        this.showPage('playing');
        this.refresh();
    }

    /** 專屬玩法：隱藏舊機制的控件，把玩法畫面掛在練習頁上；結束後走同一套結算 */
    private startPlay(entry: SkillPlayEntry, key: string): void {
        this.endPlay();
        this.casual = this.isCasual();
        this.state = { ...newPracticeRound(), phase: 'playing', game: entry.def.expGame };
        this.skillKey = key;
        this.enterLines(key);
        this.settled = false;
        this.playEntry = entry;
        this.lastPlayEntry = entry;
        this.playElapsed = 0;
        this.titleLb.string = isBrewBarred(this.generalId, this.skillKey) ? this.skillTitle(this.skillKey) : this.t(entry.def.nameKey);
        this.hintLb.string = this.t(entry.def.hintKey);
        // 長句提示不常駐，改由「？」說明卡呈現
        this.hintLb.node.active = false;
        this.armHowTo(`skill:${entry.def.skillId}`);
        for (const n of [this.heatTrack, this.strikeBtn, this.stopBtn, this.holdBtn, this.progressBox, this.progressLb.node, this.tensionBox, ...this.packBtns, ...this.herbBtns]) n.active = false;
        this.showPage('playing');
        this.playView = new LifeSkillPlayView(this.pages.playing!, this.builtPlayRect = practicePlayRect(this.panelH, this.chrome!), entry, this.t, Math.random, (r) => this.settlePlay(entry, r));
        // 關閉鈕要蓋在「點一下開始」覆蓋層（StartTap）之上
        this.closeStartBox.setSiblingIndex(this.closeStartBox.parent!.children.length - 1);
        this.closeStartBox.active = true;
    }

    /** 結算頁「再來一局」：同一個專屬玩法重開（每日配額用完時結算會顯示額度已滿，不會無限刷） */
    private playAgain(): void {
        // 跳字還在演出就不能重開（防連點重複結算）
        if (this.rewardFx || this.rewardScreen) return;
        if (this.lastPlayEntry) this.startPlay(this.lastPlayEntry, this.skillKey);
    }

    private endPlay(): void {
        if (this.playView) this.playView.destroy();
        this.playView = null;
        this.playEntry = null;
    }

    /** 離開（開局前、玩法中、結算頁都可按）：只生效一次；玩法中離開＝不結算（不扣次數、不寫熟練度） */
    /** 返回鈕用：同面板自己的關閉鈕（leave） */
    public close(): void {
        this.leave();
    }

    private leave(): void {
        if (this.leaving) return;
        this.leaving = true;
        this.settled = true;
        this.endPlay();
        this.onClose();
    }

    /** 專屬玩法結束：依玩法回報的成敗與加成，沿用該玩法指定的舊機制經驗結算 */
    private settlePlay(entry: SkillPlayEntry, r: PlayResult): void {
        if (this.settled) return;
        const game = entry.def.expGame;
        this.lastPlayResult = r;
        const result: PracticeResult = { game, outcome: r.outcome, bonusRatio: r.bonusRatio, exp: computePracticeExp(PRACTICE_CFG, game, r.outcome, r.bonusRatio) };
        this.endPlay();
        const out = this.settleWith(result);
        if (!out) return;
        const tier = practiceRewardTier({ ok: out.ok, casual: false, gained: out.gained, leveledUp: out.leveledUp, productGrant: out.productGrant });
        if (tier === 'light') this.showExpGain(out.gained);
        else if (tier === 'full') this.showPracticeReward(out, r);
    }

    /** 升級或成品：走統一領獎畫面（只顯示，發放已在 settleWith 完成）；畫面開著時不再開第二個 */
    private showPracticeReward(out: ApplyPracticeWithGrant, r: PlayResult): void {
        if (this.rewardScreen) return;
        const prod = out.productGrant ? playWorkOutput(this.skillKey, r, out.levelAfter, this.generalId) : null;
        const goods = practiceRewardGoods({
            leveledUp: out.leveledUp,
            levelBefore: out.levelBefore,
            levelAfter: out.levelAfter,
            ...(isBrewBarred(this.generalId, this.skillKey)
                ? { skillNameKey: 'life.skill.cooking_kitchen', skillNameZh: '做菜' }
                : { skillNameKey: findLifeSkillDef(DEFAULT_LIFE_SKILLS, this.skillKey)?.nameKey ?? '' }),
            // 顯示名以實際入庫的品項為準（item.grant 的 goodId）：鍵用品項 id 的道具名鍵，翻譯缺鍵時退回成品表中文名；查不到成品才退回作品名
            product: out.productGrant ? productRewardName(this.skillKey, out.productGrant.count, prod?.nameKey ?? '') : null,
        });
        const notice = rewardNotice('practice', {}, [], 'town', [], undefined, goods);
        if (!notice) return;
        const i18n = services().i18n;
        const screen = new RewardScreen(this.node, {
            tr: (key, zhTW, ...args) => i18n.tr(key, zhTW, ...args),
            onLocaleChanged: (handler) => i18n.onLocaleChanged(handler),
        });
        this.rewardScreen = screen;
        void screen.show(notice).then(() => {
            screen.destroy();
            if (this.rewardScreen === screen) this.rewardScreen = null;
        });
    }

    /** 輕量領獎：結算頁上方跳字約 1 秒，點任何地方跳過；畫面開著時會吃掉所有點擊，所以不能重開局或重複領 */
    private showExpGain(total: number): void {
        this.dismissExpGain();
        const parent = this.pages.result;
        if (!parent) return;
        const ov = makeBox(parent, 'ExpGainOverlay', C_SCRIM);
        this.place(ov, 0, 0, 1, 1);
        ov.setSiblingIndex(ov.parent!.children.length - 1);
        const label = this.text(ov, 'Gain', 0.1, 0.42, 0.8, 0.1, 44, C_FILL);
        const ol = label.node.addComponent(LabelOutline);
        ol.color = new Color(20, 24, 32, 255);
        ol.width = 4;
        const skip = this.text(ov, 'Skip', 0.1, 0.34, 0.8, 0.06, 24, C_SUB);
        label.string = this.tf('life.practice.reward.exp', '熟練度 +{0}', '0');
        skip.string = this.tf('life.practice.reward.skip', '點畫面任何地方跳過');
        ov.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; this.dismissExpGain(); });
        this.rewardFx = { node: ov, label, total, elapsed: 0 };
    }

    private dismissExpGain(): void {
        if (this.rewardFx) this.rewardFx.node.destroy();
        this.rewardFx = null;
    }

    private tickExpGain(dt: number): void {
        const fx = this.rewardFx;
        if (!fx) return;
        fx.elapsed += dt;
        const p = fx.elapsed / LIGHT_REWARD_SEC;
        fx.label.string = this.tf('life.practice.reward.exp', '熟練度 +{0}', String(lightCountUp(fx.total, p)));
        if (p >= 1) this.dismissExpGain();
    }

    /** 主按鈕：斟茶為加水，其餘為點擊紅熱條。 */
    private onStrike(): void {
        if (this.state.game === 'tea') { this.pour(); return; }
        this.tap();
    }

    private tap(): void {
        this.state = tapPracticeRound(this.state);
        this.refresh();
        // 第 5 下敲完會直接進入 result，update() 只處理 playing，這裡要自行結算（否則卡在 5/5 無法離開）
        if (this.state.phase === 'result' && !this.settled) this.settle();
    }

    /** 斟茶：加一段水量（數值來自商店茶館）；溢出或加滿即結算。 */
    private pour(): void {
        const cfg = this.state.pourCfg;
        if (!cfg) return;
        this.state = pourPracticeRound(this.state, pourAmount(cfg.amount, Math.random));
        this.refresh();
        if (this.state.phase === 'result' && !this.settled) this.settle();
    }

    /** 斟茶收壺：以目前水位結算。 */
    private stopPour(): void {
        this.state = stopPourPracticeRound(this.state);
        this.refresh();
        if (this.state.phase === 'result' && !this.settled) this.settle();
    }

    /** 採買：點品項放進或拿出籃子；放進後超重即結算失敗。 */
    private packToggle(index: number): void {
        const before = this.state;
        this.state = packToggleRound(this.state, index);
        if (this.state === before) return;
        this.refresh();
        if (this.state.phase === 'result' && !this.settled) this.settle();
    }

    /** 收尾鈕：採買為「裝好了」以目前籃子結算，斟茶為「收壺」。 */
    private onStop(): void {
        if (this.state.game !== 'pack') { this.stopPour(); return; }
        this.state = packCommitRound(this.state);
        this.refresh();
        if (this.state.phase === 'result' && !this.settled) this.settle();
    }

    /** 藥石：挑選一味；挑滿即進入結算 */
    private pickHerb(index: number): void {
        const before = this.state;
        this.state = pickHerbPracticeRound(this.state, index);
        if (this.state === before) return;
        this.refresh();
        if (this.state.phase === 'result' && !this.settled) this.settle();
    }

    private setHolding(on: boolean): void {
        this.state = setPracticeHolding(this.state, on);
    }

    /** 標題與計時：字不小於 12 CSS px，放不下才縮到 12 為止；字串每幀都可能變（計時），所以每幀重算 */
    private fitChromeText(): void {
        const r = this.chrome;
        if (!r) return;
        const min = practiceCssToDesign(12, this.unit, this.fit.scale);
        const apply = (lb: Label, rc: PracticeRect, max: number): void => {
            const f = uxFitText(lb.string, rc.w, rc.h, max, min);
            const size = Math.round(f.size);
            if (lb.fontSize !== size) lb.fontSize = size;
            lb.lineHeight = Math.round(size * 1.2);
        };
        apply(this.titleLb, r.title, Math.max(34, min));
        apply(this.timerLb, r.timer, Math.max(26, min));
    }

    public update(dt: number): void {
        this.fitChromeText();
        this.tickExpGain(dt);
        // 玩法中（開局前與進行中）都看得到關閉鈕；結算後由結算頁的關閉鈕離開
        this.closeStartBox.active = this.page === 'playing' && !this.settled;
        if (this.playView && this.playEntry) {
            if (this.page !== 'playing' || this.settled) return;
            // 玩家第一次操作前倒數不走（派工-1217-1500 #1）
            if (this.playView.clockRunning) this.playElapsed += dt;
            this.timerLb.string = `▶ ${Math.max(0, Math.ceil(this.playEntry.def.durationSec - this.playElapsed))}s`;
            this.playView.tick(dt);
            return;
        }
        if (this.page !== 'playing' || this.state.phase !== 'playing') return;
        this.state = tickPracticeRound(this.state, dt);
        this.refresh();
        if (this.state.phase === 'result' && !this.settled) this.settle();
    }

    private refresh(): void {
        const s = this.state;
        this.timerLb.string = `▶ ${Math.ceil(remainingSec(s))}s`;
        if (isHeatGame(s.game)) {
            const t = s.tune;
            this.place(this.heatMark, Math.min(0.98, heatAt(s.elapsedSec, t.periodSec)), 0, 0.02, 1);
            setBoxColor(this.heatTrack, isHot(s.elapsedSec, t.hotMin, t.hotMax, t.periodSec) ? C_HOT : C_TRACK);
        }
        if (isStrikeGame(s.game)) {
            this.strikeLb.string = `■ ${this.t('life.practice.smithing.strike')} ${s.strikes}/${s.tune.taps}`;
        } else if (s.game === 'cooking' && s.limits) {
            this.strikeLb.string = `■ ${this.t('life.practice.cooking.strike')} ${s.hotHits}/${s.limits.cookRounds}`;
        } else if (s.game === 'calligraphy' && s.limits) {
            this.strikeLb.string = `■ ${this.t('life.practice.calligraphy.strike')} ${s.strikes}/${s.limits.strokes}`;
        } else if (s.game === 'tea' && s.pourCfg) {
            this.strikeLb.string = `▼ ${this.t('life.practice.tea.strike')} ${s.strikes}/${s.pourCfg.maxPours}`;
            this.progressLb.string = `${Math.round(s.pour)}/${s.pourCfg.cap}`;
            this.place(this.progressFill, 0, 0, Math.min(1, s.pour / s.pourCfg.cap), 1);
        } else if (s.game === 'pack' && s.packCfg) {
            const sum = packSum(s.basket, s.packCfg.items, s.packCfg.cap);
            this.progressLb.string = `${sum.weight}/${s.packCfg.cap}`;
            this.place(this.progressFill, 0, 0, Math.min(1, sum.weight / s.packCfg.cap), 1);
            this.packBtns.forEach((b, i) => setBoxColor(b, s.basket.includes(i) ? C_BTN_ACT : C_BTN));
        } else if (s.game === 'fishing') {
            this.progressLb.string = `${Math.floor(s.progress)}%`;
            this.place(this.progressFill, 0, 0, s.progress / 100, 1);
            this.place(this.tensionFill, 0, 0, s.tension, 1);
        } else if (s.game === 'medicine') {
            this.herbBtns.forEach((b, i) => setBoxColor(b, s.picked.includes(i) ? C_BTN_ACT : C_BTN));
        }
    }

    /** 練習結束：判定、寫回存檔、切到結算頁（只做一次）。 */
    private settle(): void {
        this.settled = true;
        const perf = practicePerformanceOf(this.state);
        if (!perf) return;
        this.settleWith(resolvePractice(PRACTICE_CFG, perf, Math.random));
    }

    /** 寫回存檔並顯示結算（舊機制與專屬玩法共用） */
    private settleWith(result: PracticeResult): ApplyPracticeWithGrant | null {
        this.settled = true;
        const session = services().session;
        const skillId = this.skillKey;
        if (this.casual) {
            // 純玩玩：不寫熟練度、不入庫、不收進我的作品，只顯示結算說明
            this.lastPlayResult = null;
            this.showCasualResult(result.outcome);
            this.sayLine(result.outcome === 'success' ? 'good' : 'fail_or_idle', result.outcome);
            return null;
        }
        const out = session.applyLifeSkillPractice(this.generalId, skillId, result);
        if (out.ok) this.practiced = true;
        // 成品入庫走共用 API（item.grant），GameSession 只給入庫意圖
        if (out.ok) void grantPracticeProductViaApi(services().api, out.productGrant, skillId);
        const workNote = out.ok ? this.collectPlayWork(skillId, out.levelAfter) : '';
        this.lastPlayResult = null;
        this.showResult(result.outcome, out);
        if (workNote) this.resultNote.string = workNote;
        this.sayLine(out.ok && result.outcome === 'success' ? 'good' : 'fail_or_idle', result.outcome);
        return out;
    }

    /** 結束小卡評語：依技能與成敗挑一句（沒有專屬句的技能用通用句） */
    private setQuip(outcome: string): void {
        this.resultQuip.string = this.t(endCardKeyOf(this.skillKey, outcome));
    }

    /** 純玩玩的結算頁：講清楚這局沒有熟練度與材料 */
    private showCasualResult(outcome: string): void {
        this.showPage('result');
        this.showArt(this.skillKey);
        this.setQuip(outcome);
        this.resultProductLb.string = '';
        this.againBtn.active = !!this.lastPlayEntry && this.skillKey === this.lastPlayEntry.def.skillId;
        this.againLb.string = this.tf('life.practice.result.again', '再來一局');
        this.resultTitle.string = this.t(`life.practice.result.${outcome}`);
        // 純玩玩：只顯示 × 符號；長句說明不常駐（資料鍵保留）
        this.resultExp.string = `× ${this.tf('life.practice.casual.short', '純玩玩')}`;
        this.resultLevel.string = '';
        this.resultProgressLb.string = '';
        this.resultToNextLb.string = '';
        this.resultBarFill.active = false;
        this.showPerks('', 0);
        this.resultNote.string = this.tf('life.practice.casual.result', '純玩玩：沒有獲得熟練度與材料');
    }

    /** 專屬玩法成品：入「我的作品」帳本，回結算頁一行說明（沒有成品回空字串） */
    private collectPlayWork(skillId: string, level: number): string {
        const r = this.lastPlayResult;
        if (!r) return '';
        const prod = playWorkOutput(skillId, r, level, this.generalId);
        if (!prod) return '';
        const session = services().session;
        const gt = session.gameTime;
        const tr = this.t(prod.nameKey);
        const name = tr && tr !== prod.nameKey ? tr : prod.name;
        session.addPracticeWork({
            recipeId: prod.workId, name, score: prod.score, generalId: this.generalId, skillId, lv: level,
            familyName: '', year: gt.currentYear, season: gt.currentSeason,
        });
        const msg = this.t('life.practice.result.workMade', name);
        // 翻譯還沒入檔時讀取端退回中文，不顯示鍵名
        return !msg || msg.includes('life.practice.result.workMade') ? `成品「${name}」已收進我的作品` : msg;
    }

    /**
     * 結算頁：一定顯示「本次獲得熟練度」與目前進度（條＋數字＋距下一級還差多少）；
     * 只有真的升級才改用「等級 A → B」並以金字強調，未升級不顯示 A → A。
     */
    private showResult(outcome: string, out: ApplyPracticeWithGrant): void {
        this.showPage('result');
        this.showArt(this.skillKey);
        this.setQuip(outcome);
        this.resultProductLb.string = '';
        this.againBtn.active = !!this.lastPlayEntry && this.skillKey === this.lastPlayEntry.def.skillId;
        this.againLb.string = this.tf('life.practice.result.again', '再來一局');
        this.resultTitle.string = this.t(`life.practice.result.${outcome}`);
        if (!out.ok) {
            this.resultExp.string = '';
            this.resultLevel.string = '';
            this.resultProgressLb.string = '';
            this.resultToNextLb.string = '';
            this.resultBarFill.active = false;
            this.showPerks('', 0);
            this.resultNote.string = this.t(out.reason === 'quotaExhausted' ? 'life.practice.quota.exhausted' : 'life.practice.result.noSave');
            return;
        }
        // 第二批技能自帶等級門檻（levelExp），進度要用該技能自己的曲線，不可沿用全域表
        const curve = findLifeSkillDef(DEFAULT_LIFE_SKILLS, out.skillId)?.levelExp;
        const p = settlementProgress(DEFAULT_LIFE_SKILLS, out.expAfter, curve);
        this.showPerks(this.skillKey, p.level);
        this.resultProductLb.string = this.productText(out.productGrant);
        // 圖示＋數字：▲ 經驗、Lv 等級、進度條（既有 ResultBarFill）、數字進度
        this.resultExp.string = `▲ ${out.gained}`;
        if (out.leveledUp) {
            this.resultLevel.string = `Lv ${out.levelBefore} → ${out.levelAfter}`;
            this.resultLevel.color = C_GOLD;
        } else {
            this.resultLevel.string = `Lv ${p.level}`;
            this.resultLevel.color = C_TEXT;
        }
        this.resultBarFill.active = true;
        this.place(this.resultBarFill, 0, 0, p.fraction, 1);
        this.resultProgressLb.string = p.maxed
            ? '★ MAX'
            : `${p.intoLevel}/${p.bandSize}`;
        this.resultToNextLb.string = p.maxed
            ? this.t('life.practice.result.capped')
            : toNextExpText(p.level + 1, p.toNext, (k, fb, ...a) => this.tf(k, fb, ...a));
        this.resultNote.string = out.leveledUp
            ? this.t('life.practice.result.levelUp')
            : (out.capped ? this.t('life.practice.result.capped') : '');
    }

    /** 翻譯；四語系尚未補入的新鍵（翻譯管理員補譯前）讀取端顯示中文原文 */
    // ── 怎麼玩說明卡（PROG-2-12535）：每個玩法第一次進入自動彈出，之後點「？」重看；已看過只存本機偏好 ──
    private howToBtn!: Node;
    private howToId = '';
    private howToStore: HintStorage | null = null;

    private armHowTo(gameId: string): void {
        this.howToId = gameId;
        this.showHowTo(true);
    }

    private showHowTo(auto: boolean): void {
        if (!this.howToId) return;
        const storage = this.howToStore;
        if (auto && !shouldAutoShowHowTo(storage, this.howToId)) return;
        const ui = this.node.getComponent(UITransform)!;
        const ht = howToTr((k, fb) => this.tf(k, fb));
        const lines = howToLines(this.hintLb.string, ht);
        const id = this.howToId;
        openHowToCard(this.node, ui.width, ui.height, { lines, okText: ht(HOWTO_KEYS.ok), onClose: () => { markHowToSeen(storage, id); }, centered: false });
    }

    private tf(key: string, zhTW: string, ...args: string[]): string {
        const r = this.t(key, ...args);
        if (r !== key && r !== '') return r;
        return zhTW.replace(/\{(\d+)\}/g, (_m, i: string) => args[Number(i)] ?? '');
    }

    /** 成品入庫的結算文字：「成品：名稱 ×數量」；沒有成品回空字串 */
    private productText(grant: { itemId: string; count: number } | null): string {
        if (!grant) return '';
        const good = goodOfSkill(this.skillKey);
        if (!good) return '';
        const locale = services().i18n.currentLocale as string;
        const names = good.name as unknown as Record<string, string> | undefined;
        const name = names?.[locale] ?? names?.['zh-TW'] ?? good.id;
        return this.tf('life.practice.result.product', '成品：{0} ×{1}', name, String(grant.count));
    }

    /** 結算頁底部列出該技能目前等級的高等級好處（未達門檻只顯示解鎖提示；skillId 空字串＝全清）。 */
    private showPerks(skillId: string, level: number): void {
        // 未成年做菜不顯示傳承因子（因子叫「豪飲」）
        const rows = (skillId ? buildHighPerkRows(skillId, level) : []).filter((r) => !(r.kind === 'inherit' && isBrewBarred(this.generalId, skillId)));
        for (let i = 0; i < this.perkLbs.length; i++) {
            const r = rows[i];
            this.perkLbs[i].string = r ? this.t(r.key, ...r.argKeys.map((k) => this.t(k)), ...r.args) : '';
        }
    }
}
