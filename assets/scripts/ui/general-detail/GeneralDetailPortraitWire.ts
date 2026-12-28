// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；武將詳情直屏新畫面接點（PROG-2-12473）
/**
 * GeneralDetailPortraitWire — 把武將詳情新畫面蓋在舊的 GeneralDetailComposite 上面，直拿、橫拿都一樣。
 *
 * 舊畫面仍負責載入武將與 DS3 版面；這裡只管新畫面的資料組裝、按鈕要去哪、裝備頁接舊內容。
 *
 * Unity 對照：一個 Presenter 把新 View 接到舊 Controller 上，舊 Controller 的公開方法當 API 用。
 */
import { Canvas, director, Node } from 'cc';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { UIID } from '../../core/config/UIConfig';
import { DEFAULT_LIFE_SKILLS } from '../../core/life/LifeSkills';
import { services } from '../../core/managers/ServiceLoader';
import { FriendshipService } from '../../core/services/FriendshipService';
import { starUpAutoOpens } from '../../core/systems/StarUpBatch';
import { pvpSeasonIdOf } from '../../core/systems/BattleSeasonStats';
import { loyaltyGaugeOf } from '../../core/systems/LoyaltyGauge';
import type { LobbyLeaderboardOpenPayload } from '../components/LobbyLeaderboardComposite';
import type { UITemplateBinder } from '../core/UITemplateBinder';
import { ownedLivingGenerals } from '../core/OwnedRosterSource';
import { openLifeGiftWindow, type LifeGiftWindow } from '../life/cocos/LifeGiftWindow';
import { resolveStat } from '../components/general-detail/GeneralDetailFormatters';
import { loadTacticDefinitionMap, loadUltimateDefinitionMap } from '../components/general-detail/SkillDefinitionCache';
import { brewlessRows, buildSkillRows, type LifeSkillRow } from '../life/LifeSkillPresenter';
import { GeneralDetailScreen, type GeneralDetailHandlers } from './GeneralDetailScreen';
import { openGeneralRelationPage } from '../life/cocos/LifeRelationPage';
import { openStreetEntry, openStreetLifeProfile } from '../life/cocos/LifeStreetEntry';
import { generalDetailText } from './GeneralDetailUxText';
import { relationTypeLabelOf } from './GeneralRelationText';
import { SKIN } from './GeneralDetailSkin';
import type { GeneralDetailContext } from './GeneralDetailModel';
import type { CanonicalTacticDefinition, CanonicalUltimateDefinition } from '../../shared/SkillRuntimeContract';

/** 舊畫面（GeneralDetailComposite）提供給新畫面用的公開介面 */
export interface GeneralDetailPortraitHost {
    readonly node: Node;
    readonly ds3Binder: UITemplateBinder | null;
    onRequestCycle: ((step: number) => void) | null;
    /** 回傳 true 代表攔下來了（新畫面要接回來），不關舊畫面 */
    onRequestCloseIntercept: (() => boolean) | null;
    requestClose(): void;
    show(config: GeneralConfig): Promise<void>;
    /** 切到裝備分頁，回傳裝著裝備內容的舊節點（ContentSlot） */
    showEquipSlotForPortrait(): Promise<Node | null>;
    /** 舊畫面收回總覽分頁 */
    resetLegacyTab(): Promise<void>;
}

interface Open {
    screen: GeneralDetailScreen;
    host: GeneralDetailPortraitHost;
    config: GeneralConfig;
    tactics: ReadonlyMap<string, CanonicalTacticDefinition>;
    ultimates: ReadonlyMap<string, CanonicalUltimateDefinition>;
}

let current: Open | null = null;
/** 關掉的畫面留著下次用；每次重建會多一棵節點、一個尺寸監聽與一批貼圖引用 */
let idle: { screen: GeneralDetailScreen; parent: Node } | null = null;

function takeScreen(parent: Node): GeneralDetailScreen {
    const spare = idle;
    idle = null;
    if (spare) {
        if (spare.parent === parent && spare.screen.node.isValid !== false) return spare.screen;
        spare.screen.destroy();
    }
    return new GeneralDetailScreen(parent);
}
let generation = 0;
let giftWindow: LifeGiftWindow | null = null;
/** 切語言時當場重畫 */
let unsubLocale: (() => void) | null = null;

/** 在舊畫面的 Canvas 上開新畫面；沒有父節點就回 false */
export async function openGeneralDetailPortraitScreen(host: GeneralDetailPortraitHost, config: GeneralConfig): Promise<boolean> {
    const parent = host.node.parent;
    if (!parent) return false;
    const mine = ++generation;
    const [tactics, ultimates] = await Promise.all([loadTacticDefinitionMap(), loadUltimateDefinitionMap()]);
    let table = services().historicalPairTable();
    if (!table) {
        await services().loadHistoricalPairs();
        table = services().historicalPairTable();
    }
    // 等資料載入的時間內又開了別的人，就不蓋這次的
    if (mine !== generation) return false;

    const screen = current?.screen ?? takeScreen(parent);
    // 換人或重開前先把裝備頁接的舊節點還回去，免得舊畫面重切分頁時找不到
    screen.detachEmbed();
    current = { screen, host, config, tactics, ultimates };
    host.onRequestCloseIntercept = null;
    screen.show(() => contextOf(), handlersOf(), 'stats');
    unsubLocale?.();
    unsubLocale = services().i18n.onLocaleChanged(() => { current?.screen.refresh(); });
    return true;
}

/** 關掉新畫面（舊畫面 hide 或銷毀時呼叫） */
export function closeGeneralDetailPortraitScreen(): void {
    generation++; // 資料還在載入時也要作廢，免得關掉後新畫面才跳出來
    unsubLocale?.();
    unsubLocale = null;
    giftWindow?.close();
    giftWindow = null;
    const open = current;
    if (!open) return;
    current = null;
    // 停在「更多」時畫面是藏著的，先打開才收得乾淨（close 對沒開的畫面不做事）
    if (open.screen.node.isValid !== false) open.screen.node.active = true;
    open.screen.close();
    const parent = open.screen.node.parent;
    if (parent) idle = { screen: open.screen, parent };
    if (open.host.onRequestCloseIntercept) open.host.onRequestCloseIntercept = null;
}

/** 目前開著的人，名冊上有就用最新的資料 */
function currentGeneral(): GeneralConfig {
    const open = current!;
    return services().session.roster.find((g) => g.id === open.config.id) ?? open.config;
}

function contextOf(): GeneralDetailContext | null {
    const open = current;
    if (!open) return null;
    const session = services().session;
    const general = currentGeneral();
    const roster = ownedLivingGenerals(session.roster);
    const at = roster.findIndex((g) => g.id === general.id);
    return {
        general: session.withHeirArt?.(general) ?? general,
        // 不在名冊（看別人）時沒有第幾位，也不能換人
        index: Math.max(0, at),
        total: at >= 0 ? roster.length : 0,
        lookup: (key, ...args) => services().i18n.t(key, ...args.map(String)),
        currentSeasonId: pvpSeasonIdOf(session.gameTime.totalSeasonsElapsed),
        loyalty: at >= 0 ? loyaltyGaugeOf(session.tallyLoyalty[general.id]) : undefined,
        nameOf: (id) => session.roster.find((g) => g.id === id)?.name ?? session.adultTemplateOf(id)?.name ?? String(id),
        inRoster: (id) => roster.some((g) => g.id === id),
        table: services().historicalPairTable(),
        relations: session.dynamicRelations.snapshot(),
        friendship: FriendshipService.getInstance().get(general.id),
        seasonFullText: session.seasonFriendshipRoom?.(general.id) === 0 ? services().i18n.tr('ui.friendship.season_full_badge', '本季已滿') : undefined,
        // 第一年抽到重複的會自動升星（不開頁）；之後由玩家自己選，StarUpBatch 的規則取反
        autoStarUp: !starUpAutoOpens(session.currentYear),
        lifeRows: lifeRowsOf(general),
        tactics: open.tactics,
        ultimates: open.ultimates,
    };
}

function handlersOf(): GeneralDetailHandlers {
    const open = current!;
    const screen = open.screen;
    return {
        onBack: () => open.host.requestClose(),
        onDwell: (id, sec) => { try { services().session.lordBondVisit(id, sec); } catch { /* 記錄失敗不影響畫面 */ } },
        // 換人交給舊畫面的 onRequestCycle（它會再呼叫 show），新畫面由 show 重開
        onCycle: (step) => open.host.onRequestCycle?.(step),
        onLookAt: (id) => {
            const next = services().session.roster.find((g) => g.id === id);
            if (next) void open.host.show(next);
        },
        onPageChange: (page) => {
            if (page === 'gear') void attachEquip(open);
        },
        onMore: () => {
            // 藏起新畫面露出舊畫面；舊畫面的返回鈕再叫回來。裝備頁借走的內容要先還回去
            screen.detachEmbed();
            screen.node.active = false;
            screen.setDwellVisible(false);
            open.host.onRequestCloseIntercept = () => {
                open.host.onRequestCloseIntercept = null;
                screen.node.active = true;
                screen.setDwellVisible(true);
                screen.refresh();
                // 裝備頁借的是舊畫面內容：在舊畫面換過分頁就要重接；其他頁把舊畫面收回總覽
                if (screen.page === 'gear') void attachEquip(open);
                else void open.host.resetLegacyTab();
                return true;
            };
        },
        // 沒有任何關係時的鈕：開大街（同大廳「生活」鈕的入口），找不到畫布就不動作
        onGoLife: () => {
            const canvas = director.getScene()?.getChildByName('Canvas');
            if (canvas) openStreetEntry(canvas);
        },
        onOpenRelations: () => {
            const lookup = (key: string, ...args: Array<string | number>) => services().i18n.t(key, ...args.map(String));
            const t = (id: Parameters<typeof generalDetailText>[1], ...args: Array<string | number>) => generalDetailText(lookup, id, ...args);
            openGeneralRelationPage({
                // 掛在新畫面自己身上；掛舊畫面會被新畫面整個蓋住
                host: open.screen.node,
                uid: open.config.id,
                title: t('rel_title'),
                sub: open.config.name ?? '',
                nameOf: (uid) => services().session.roster.find((g) => g.id === uid)?.name ?? uid,
                labelOf: (type) => relationTypeLabelOf(type, (id) => t(id as Parameters<typeof generalDetailText>[1])),
                format: (label, n) => t('rel_format', label, n),
                empty: t('rel_empty'),
                more: (n) => t('rel_more', n),
                back: t('rel_back'),
                onBack: () => undefined,
                // 和武將大畫面同一套寶藍琉璃金
                theme: {
                    cover: { fill: SKIN.color.skyMid, line: 0, radius: 0 },
                    header: { fill: SKIN.color.cardDeep, edge: SKIN.color.edge, line: 3, radius: 0 },
                    panel: { fill: SKIN.color.panel, edge: SKIN.color.edge, line: 4, radius: 22 },
                    row: { fill: SKIN.color.card, edge: SKIN.color.dim, line: 3, radius: 16 },
                    button: { fill: SKIN.color.picked, edge: '#ffffff', line: 4, radius: 28, text: SKIN.color.ink },
                },
            });
        },
        // 排行榜開啟時會自己排到最上層，不必先收詳情
        onLeaderboard: () => {
            const payload: LobbyLeaderboardOpenPayload = { roster: services().session.roster, metric: 'damage' };
            void services().ui.open(UIID.LobbyLeaderboard, payload);
        },
        onLifeProfile: (id) => openLifeProfileFromDetail(open, id),
        onGift: (id) => openGiftPanel(open, id),
        onGacha: () => {
            closeGeneralDetailPortraitScreen();
            void services().ui.open(UIID.GachaMain);
            // 轉蛋開好後，提示訊息要抬到最上面
            raiseToast(open.host.node.parent);
        },
        onAwaken: (id) => services().session.awakenBloodlineUltimate(id),
    };
}

/** 裝備頁：舊畫面切到裝備分頁，把裝著內容的節點接進新畫面 */
async function attachEquip(open: Open): Promise<void> {
    const slot = await open.host.showEquipSlotForPortrait();
    if (!slot) return;
    // 等待期間使用者已經離開裝備頁：就不接，節點留在舊畫面
    if (current?.screen !== open.screen || open.screen.page !== 'gear') return;
    open.screen.attachEmbed(slot);
}

/** 往上找掛 Canvas 的節點（大街入口要用大廳的 Canvas） */
function canvasOf(node: Node): Node | null {
    for (let n: Node | null = node; n; n = n.parent) if (n.getComponent(Canvas)) return n;
    return null;
}

/** 關係小視窗的「人生檔案」：藏起武將詳情進大街；大街開不了就還原武將詳情，不卡住畫面 */
async function openLifeProfileFromDetail(open: Open, generalId: string): Promise<void> {
    const screen = open.screen;
    const canvas = canvasOf(screen.node);
    if (!canvas || !screen.node.isValid) return;
    screen.node.active = false;
    screen.setDwellVisible(false);
    let ok = false;
    try { ok = await openStreetLifeProfile(canvas, generalId); } catch { ok = false; }
    if (ok || !screen.node.isValid) return;
    screen.node.active = true;
    screen.setDwellVisible(true);
    screen.refresh();
}

/** 送禮：共用送禮窗蓋在這個畫面上；送完重畫好感，把那句回應顯示在最上面 */
function openGiftPanel(open: Open, generalId: string): void {
    const root = open.host.node.parent;
    if (!root) return;
    giftWindow?.close();
    giftWindow = openLifeGiftWindow(root, {
        generalId,
        onResult: ({ line }) => {
            services().event.emit('SHOW_TOAST', { message: line });
            if (current?.screen !== open.screen) return;
            open.screen.refresh();
            raiseToast(root);
        },
    });
}

/** 提示訊息抬到最上面，免得被整頁畫面蓋住 */
function raiseToast(parent: Node | null): void {
    const toast = parent?.getChildByName('ToastContainer');
    if (parent && toast) toast.setSiblingIndex(parent.children.length - 1);
}

/** 生活技能列：和舊總覽同一份規則（六項經驗＋愛好） */
function lifeRowsOf(general: GeneralConfig): LifeSkillRow[] {
    const book = services().session.lifeSkills;
    const stats = lifeStatsOf(general);
    const exps: Record<string, number> = {};
    for (const s of DEFAULT_LIFE_SKILLS.skills) exps[s.id] = book.exp(general.id, s.id, stats);
    return brewlessRows(general.id, buildSkillRows(exps, DEFAULT_LIFE_SKILLS.skills.filter((s) => book.isHobby(general.id, s.id, stats)).map((s) => s.id)));
}

function lifeStatsOf(general: GeneralConfig): Record<string, number> {
    const out: Record<string, number> = {};
    for (const k of ['str', 'int', 'lea', 'pol', 'cha'] as const) {
        const v = resolveStat(general, k);
        if (typeof v === 'number') out[k] = v;
    }
    return out;
}
