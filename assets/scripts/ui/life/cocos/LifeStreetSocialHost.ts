/**
 * LifeStreetSocialHost.ts — 正式大街（LifeProtoScene）的「人際＋需求」小控制器（PROG-2-12680）。
 *
 * 持有並重用開發預覽（StreetQHeadProto）已有的零件：StreetPairMenuView、LifeBondsPanel、LifeBondsStreetLink、StreetNeedPanelView。
 * LifeProtoScene 只呼叫：建立、layout、planSlot（換時段）、showNeeds（點武將）、openPairMenu（丟到人旁）、tick、dispose。
 *
 * id：街上是生活 id（liu_bei），名冊／好感／結親是連字號（liu-bei）。對 session 一律先經 opts.realIdOf；
 * 標記與泡泡反查時用 LifeStreetSocialModel 的 lifeIdOfGeneral（兩種寫法都通）。
 * 功能旗標 isLifeBondsEnabled() 為 false：不出結親鈕、頭上標記、生子泡泡；人際選單與需求照常。
 */
import { Color, Label, Node, UITransform } from 'cc';
import { GAME_SESSION_EVENTS } from '../../../core/managers/GameSession';
import { services } from '../../../core/managers/ServiceLoader';
import { isLifeBondsEnabled } from '../../../core/life/LifeBonds';
import type { FriendshipActionSkipReason } from '../../../core/systems/FriendshipActionEngine';
import { STREET_LINE_BUBBLE_EVENT } from '../StreetBubbleEvents';
import type { StreetLineBubblePayload } from '../StreetBubbleEvents';
import { NO_PAIR_OFFERS, PAIR_ACTION_FRIENDSHIP_ID, PAIR_ACTION_ICON, menuActions, pairPickFriendshipId, relationKindOf } from '../StreetPairMenuModel';
import type { PairAction, PairOffers } from '../StreetPairMenuModel';
import { DEFAULT_STREET_NEED, StreetNeedBook } from '../StreetNeedBook';
import {
    birthBubbleTarget, bondButtonIcon, lifeIdOfGeneral, lowestNeedOf, needsSatisfiedAt, normalizeGeneralId, planNeedVenues, visibleBondBadge,
} from '../LifeStreetSocialModel';
import type { NeedVenueScene } from '../LifeStreetSocialModel';
import { LifeBondsStreetLink } from './LifeBondsStreetLink';
import { lifeBondOffersOf, openLifeBondsPanel } from './LifeBondsPanel';
import { StreetNeedPanelView } from './StreetNeedPanelView';
import { StreetPairMenuView } from './StreetPairMenuView';
import { makeBox, makeLabel, placeBox } from './LifeUiKit';
import type { Translate } from './LifePanelView';

const PAIR_BLOCKED_DEFAULT: [string, string] = ['life.street.pair.unavailable', '現在沒辦法這樣做'];
const PAIR_BLOCKED_ZH: Partial<Record<FriendshipActionSkipReason, [string, string]>> = {
    'season-cap': ['life.street.pair.seasonCap', '這季已經做過很多次了'],
    cooldown: ['life.street.pair.cooldown', '過陣子再說吧'],
    'no-change': ['life.street.pair.noChange', '關係沒有變化'],
};
const BADGE_NODE = 'LifeBondBadge';
const BUBBLE_NODE = 'LifeSocialBubble';
const BUBBLE_SHOW_SEC = 3;
const NEEDS_SHOW_SEC = 3.5;

export interface LifeStreetSocialHostOpts {
    /** 場景根節點（原點在畫面中心） */
    parent: Node;
    t: Translate;
    /** 生活 id → 顯示名 */
    nameOf: (lifeId: string) => string;
    /** 生活 id → 名冊 id（連字號） */
    realIdOf: (lifeId: string) => string;
    /** 目前在街上的武將生活 id */
    presentLifeIds: () => string[];
    /** 武將頭像根節點（掛標記與泡泡）；沒有回 null */
    actorRoot: (lifeId: string) => Node | null;
    headH: () => number;
    /** 說話頁、其他面板、首訪、抓取操作開著時為 true：人際選單不開 */
    isBlocked: () => boolean;
    /** 同上，但不把說話頁算進去（點武將時需求條要和說話頁一起出現） */
    isBlockedForNeeds: () => boolean;
    /** 圓形選單開著：需求條先收起，關掉再顯示 */
    menuOpen?: () => boolean;
    /** 需求條要避開的鈕與事件列（畫面中心為原點、左下角座標） */
    corner?: () => Array<{ x: number; y: number; w: number; h: number }>;
    /** 丟到人旁的選單能不能送禮／提親（呼叫端依既有條件判斷）；沒給就都不給 */
    pairOffers?: (aLifeId: string, bLifeId: string) => PairOffers;
    /** 選單選了送禮：傳生活 id 與名冊 id（呼叫端開既有送禮列） */
    onPairGift?: (lifeId: string, realId: string) => void;
    /** 選單選了提親：傳生活 id 與名冊 id（呼叫端開既有提親頁） */
    onPairPropose?: (lifeId: string, realId: string) => void;
}

interface HeadBubble { node: Node; left: number }

function hash01(s: string): number {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return ((h >>> 0) % 100000) / 100000;
}

export class LifeStreetSocialHost {
    private readonly link = new LifeBondsStreetLink();
    private readonly needCfg = DEFAULT_STREET_NEED;
    private readonly needBook = new StreetNeedBook(this.needCfg);
    private readonly pairMenu: StreetPairMenuView;
    private readonly needPanel: StreetNeedPanelView;
    private pair: [string, string] | null = null;
    private bondPanel: Node | null = null;
    private needsLeft = 0;
    private dockKey = '';
    private overrides: Record<string, string> = {};
    private bubbles = new Map<string, HeadBubble>();
    private unsubSeason: (() => void) | null = null;
    private viewW = 1080;
    private viewH = 1920;
    private disposed = false;

    public constructor(private readonly o: LifeStreetSocialHostOpts) {
        this.pairMenu = new StreetPairMenuView(o.parent, (act) => this.pairPick(act), () => this.closePairMenu(), () => this.openBondPanel());
        this.needPanel = new StreetNeedPanelView(o.parent, this.needCfg, (k) => o.t(k));
        this.needPanel.node.active = false;
        this.unsubSeason = services().event.on(GAME_SESSION_EVENTS.SeasonAdvanced, () => this.onSeasonAdvanced());
        this.refreshBadges();
    }

    // ───────────────────────────── 版面 ─────────────────────────────

    public layout(w: number, h: number): void {
        this.viewW = w;
        this.viewH = h;
        this.pairMenu.layout(w, h, this.bottomReserve());
        if (this.needPanel.node.active) this.placeNeedPanel();
    }

    private bottomReserve(): number {
        return Math.round(this.viewH * 0.16);
    }

    // ───────────────────────────── 每幀 ─────────────────────────────

    public tick(dt: number): void {
        if (this.o.menuOpen?.()) this.needPanel.node.active = false;
        else if (this.needsLeft > 0) {
            this.needsLeft -= dt;
            if (this.needsLeft <= 0) this.needPanel.node.active = false;
            else if (!this.needPanel.node.active || this.cornerKey() !== this.dockKey) this.placeNeedPanel();
        }
        this.bubbles.forEach((b, id) => {
            b.left -= dt;
            if (b.left <= 0) { if (b.node.isValid) b.node.destroy(); this.bubbles.delete(id); }
        });
    }

    /** 選單或結親面板開著：呼叫端據此擋住抓取與其他點擊 */
    public isPanelOpen(): boolean {
        return this.pairMenu.isOpen || !!(this.bondPanel && this.bondPanel.isValid);
    }

    /** 只收需求條（劇情畫面關閉時用，不動選單） */
    public hideNeeds(): void {
        this.needPanel.node.active = false;
        this.needsLeft = 0;
    }

    /** 關掉選單與需求條（點空白處、離開街道時） */
    public dismiss(): void {
        this.closePairMenu();
        this.needPanel.node.active = false;
        this.needsLeft = 0;
    }

    // ───────────────────────────── 人際選單 ─────────────────────────────

    private session(): ReturnType<typeof services>['session'] | null {
        try { return services().session; } catch { return null; }
    }

    /** 玩家把武將丟到另一位旁邊：開人際選單；被擋、沒有工作階段或沒有可做項目時回 false */
    public openPairMenu(aLifeId: string, bLifeId: string): boolean {
        const s = this.session();
        if (!s || aLifeId === bLifeId || this.o.isBlocked() || this.isPanelOpen()) return false;
        const aReal = this.o.realIdOf(aLifeId);
        const bReal = this.o.realIdOf(bLifeId);
        const kind = relationKindOf(s.pairAffinity(aReal, bReal));
        const actions = menuActions(kind, this.o.pairOffers?.(aLifeId, bLifeId) ?? NO_PAIR_OFFERS);
        const bondOffer = lifeBondOffersOf(s, aReal, bReal)[0];
        const bondIcon = bondButtonIcon(isLifeBondsEnabled(), bondOffer?.icon);
        if (actions.length === 0 && !bondIcon) return false;
        this.needPanel.node.active = false;
        this.needsLeft = 0;
        this.pair = [aLifeId, bLifeId];
        this.pairMenu.open(this.o.nameOf(aLifeId), this.o.nameOf(bLifeId), kind, actions, bondIcon);
        this.pairMenu.node.setSiblingIndex(this.o.parent.children.length - 1);
        return true;
    }

    private closePairMenu(): void {
        this.pairMenu.close();
        this.pair = null;
    }

    /** 選項效果只走既有好感 API（友誼行為表），數值與每季上限由表決定 */
    private pairPick(act: PairAction): void {
        const pair = this.pair;
        const s = this.session();
        this.closePairMenu();
        // 送禮／提親走既有頁面，不經好感行為表；對象是選單的第一位（被丟過去的那位）
        if (pair && act === 'gift') { this.o.onPairGift?.(pair[0], this.o.realIdOf(pair[0])); return; }
        if (pair && act === 'propose') { this.o.onPairPropose?.(pair[0], this.o.realIdOf(pair[0])); return; }
        if (!pair || !s || !PAIR_ACTION_FRIENDSHIP_ID[act]) return;
        const aReal = this.o.realIdOf(pair[0]);
        const bReal = this.o.realIdOf(pair[1]);
        const id = pairPickFriendshipId(act, relationKindOf(s.pairAffinity(aReal, bReal)));
        // 不套用好感（宿敵鬥嘴）：只給演出圖示，不顯示數值
        if (!id) { this.showHeadBubble(pair[0], PAIR_ACTION_ICON[act]); return; }
        const r = s.applyFriendshipAction(id, aReal, bReal);
        if (!r.applied) { this.showHeadBubble(pair[0], this.blockedText(r.reason)); return; }
        if (s.hasSaveService) void s.save().catch(() => undefined);
        const sign = r.delta > 0 ? '+' : '';
        this.showHeadBubble(pair[0], `${PAIR_ACTION_ICON[act]} ${sign}${r.delta}`);
    }

    /** 好感行為沒生效的原因（缺譯時用中文後備） */
    private blockedText(reason: FriendshipActionSkipReason | undefined): string {
        const row = (reason && PAIR_BLOCKED_ZH[reason]) || PAIR_BLOCKED_DEFAULT;
        const s = this.o.t(row[0]);
        return !s || s === row[0] ? row[1] : s;
    }

    /** ☆／♥ 鈕：關選單，開知己／結親面板；成功後刷新頭上標記 */
    private openBondPanel(): void {
        const pair = this.pair;
        const s = this.session();
        this.closePairMenu();
        if (!pair || !s || !isLifeBondsEnabled()) return;
        const present = this.o.presentLifeIds();
        this.bondPanel = openLifeBondsPanel(this.o.parent, {
            t: this.o.t,
            aId: this.o.realIdOf(pair[0]),
            bId: this.o.realIdOf(pair[1]),
            host: s,
            nameOf: (realId) => { const life = lifeIdOfGeneral(realId, present); return life ? this.o.nameOf(life) : realId; },
            onDone: () => this.refreshBadges(),
        });
    }

    // ───────────────────────────── 頭上標記與泡泡 ─────────────────────────────

    /** 重掃頭上 ☆／♥（旗標關閉時全部清掉） */
    public refreshBadges(): void {
        const enabled = isLifeBondsEnabled();
        const s = this.session();
        if (enabled && s) this.link.refreshBadges(s.lifeBonds);
        const h = this.o.headH();
        this.o.presentLifeIds().forEach((lifeId) => {
            const root = this.o.actorRoot(lifeId);
            if (!root) return;
            const real = this.o.realIdOf(lifeId);
            const icon = visibleBondBadge(enabled, this.link.badgeOf(real) ?? this.link.badgeOf(normalizeGeneralId(real)) ?? this.link.badgeOf(lifeId));
            let n = root.getChildByName(BADGE_NODE);
            if (!icon) { if (n) n.active = false; return; }
            if (!n) {
                const lb = makeLabel(root, BADGE_NODE, Math.round(h * 0.4), new Color(255, 120, 150, 255));
                n = lb.node;
                n.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
            }
            n.active = true;
            n.getComponent(UITransform)!.setContentSize(h * 0.5, h * 0.5);
            n.setPosition(-h * 0.55, h * 0.95, 0);
            n.getComponent(Label)!.string = icon;
        });
    }

    /** 頭上短泡泡（約 3 秒）；找不到那位武將時什麼都不做 */
    public showHeadBubble(lifeId: string, text: string): void {
        const root = this.o.actorRoot(lifeId);
        if (!root || !text) return;
        this.bubbles.get(lifeId)?.node.destroy();
        const h = this.o.headH();
        const font = Math.max(14, Math.round(h * 0.3));
        const w = Math.max(h * 1.2, text.length * font + font);
        const box = makeBox(root, BUBBLE_NODE, new Color(20, 20, 28, 220));
        box.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        placeBox(box, 0, h * 1.5, w, font * 1.8);
        const lb = makeLabel(box, 'Text', font, new Color(255, 255, 255, 255));
        lb.node.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        lb.node.setPosition(0, 0, 0);
        lb.node.getComponent(UITransform)!.setContentSize(w, font * 1.8);
        lb.string = text;
        this.bubbles.set(lifeId, { node: box, left: BUBBLE_SHOW_SEC });
    }

    /** 季節推進：結親夫妻生子。父方在街上冒頭上，不在街上改 SHOW_TOAST；旗標關閉整段略過 */
    private onSeasonAdvanced(): void {
        if (this.disposed || !isLifeBondsEnabled()) return;
        const caught: StreetLineBubblePayload[] = [];
        const un = services().event.on<StreetLineBubblePayload>(STREET_LINE_BUBBLE_EVENT, (p) => { caught.push(p); });
        try { this.link.onSeasonAdvanced((k) => this.o.t(k)); } finally { un(); }
        const present = this.o.presentLifeIds();
        caught.forEach((p) => {
            const target = birthBubbleTarget(true, p.actorId, present);
            if (!target || !p.text) return;
            if (target.kind === 'head') this.showHeadBubble(target.lifeId, p.text);
            else services().event.emit('SHOW_TOAST', { message: p.text, duration: 3 });
        });
        this.refreshBadges();
    }

    // ───────────────────────────── 需求 ─────────────────────────────

    /** 點武將：顯示四項需求（約 3.5 秒） */
    public showNeeds(lifeId: string): void {
        if (this.o.isBlockedForNeeds() || this.pairMenu.isOpen) return;
        this.needPanel.show(this.needBook.get(this.o.realIdOf(lifeId)));
        this.placeNeedPanel();
        this.needPanel.node.setSiblingIndex(this.o.parent.children.length - 1);
        this.needsLeft = NEEDS_SHOW_SEC;
    }

    private cornerKey(): string {
        return JSON.stringify(this.o.corner?.() ?? []);
    }

    /** 貼在底欄之上，避開右下那一欄鈕與事件列 */
    private placeNeedPanel(): void {
        this.dockKey = this.cornerKey();
        if (!this.needPanel.dock(this.viewW, this.viewH, this.bottomReserve(), Math.round(this.viewW * 0.9), this.o.corner?.() ?? [])) this.needsLeft = 0;
        if (this.o.menuOpen?.()) this.needPanel.node.active = false;
    }

    /**
     * 換時段：每位武將需求衰減一格 → 低需求者改去對應店（沒指令、店營業、沒客滿）→ 到店者回升。
     * actors.baseVenue＝原 snapshot 選擇；ordered＝玩家有指令。回傳會被覆寫的 生活 id → 店。
     */
    public planSlot(
        actors: ReadonlyArray<{ id: string; baseVenue: string; ordered: boolean }>,
        scenes: readonly NeedVenueScene[],
        slot: number,
        seed: string,
    ): Record<string, string> {
        const realOf = (id: string): string => this.o.realIdOf(id);
        actors.forEach((a) => this.needBook.tick(realOf(a.id), 1, this.needCfg));
        this.overrides = planNeedVenues(
            actors.map((a) => ({ id: a.id, ordered: a.ordered, baseVenue: a.baseVenue, lowNeed: lowestNeedOf(this.needBook.get(realOf(a.id)), this.needCfg) })),
            scenes, slot, (id) => hash01(`${realOf(id)}:${seed}`), this.needCfg,
        );
        actors.forEach((a) => {
            const venue = a.ordered ? a.baseVenue : (this.overrides[a.id] ?? a.baseVenue);
            needsSatisfiedAt(venue, this.needCfg).forEach((k) => this.needBook.satisfy(realOf(a.id), k, this.needCfg.satisfyAmount, this.needCfg));
        });
        return this.overrides;
    }

    /** 某人目前四項需求（0..100）；故事排程用 */
    public needsOf(lifeId: string): { hunger: number; sleep: number; fun: number; social: number } {
        return this.needBook.get(this.o.realIdOf(lifeId));
    }

    /** 本時段低需求改去的店（沒有回 undefined）；玩家指令優先由呼叫端處理 */
    public venueOverrideOf(lifeId: string): string | undefined {
        return this.overrides[lifeId];
    }

    // ───────────────────────────── 收尾 ─────────────────────────────

    public dispose(): void {
        this.disposed = true;
        this.unsubSeason?.();
        this.unsubSeason = null;
        this.link.destroy();
        this.bubbles.forEach((b) => { if (b.node.isValid) b.node.destroy(); });
        this.bubbles.clear();
        // 頭像節點會還給池子重用：標記要拆掉
        // 回大廳時頭像根節點可能已先被銷毀（children 為 null）：先確認有效才查子節點，無效就略過
        this.o.presentLifeIds().forEach((id) => {
            const root = this.o.actorRoot(id);
            if (!root || !root.isValid) return;
            const badge = root.getChildByName(BADGE_NODE);
            if (badge && badge.isValid) badge.destroy();
            const bubble = root.getChildByName(BUBBLE_NODE);
            if (bubble && bubble.isValid) bubble.destroy();
        });
        if (this.bondPanel && this.bondPanel.isValid) this.bondPanel.destroy();
        this.bondPanel = null;
        if (this.pairMenu.node.isValid) this.pairMenu.node.destroy();
        if (this.needPanel.node.isValid) this.needPanel.node.destroy();
    }
}
