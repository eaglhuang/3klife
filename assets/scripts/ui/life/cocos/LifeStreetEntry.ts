// @spec-source → QSOC-01 第 9.5.1 節（大廳「出去逛逛」入口）；PROG-2-10256
/**
 * LifeStreetEntry — 大廳右下角的「出去逛逛」圖示按鈕，點了進市井大街生活層
 *
 *  - 位置：Canvas 右下、推進一季鈕正上方（拇指點得到）；Widget 用百分比錨點，不寫死座標；
 *  - 外觀：深褐底金邊，左邊街門圖示、右邊金字（與大廳底欄同色系）；上鎖時圖示換成鎖頭、整顆變暗；
 *  - 開放時機：照 StreetEntry.streetEntryState（StreetOpenGate）；上鎖點下去跳提示字講開放時機；
 *  - 進入：生活層疊在大廳上（回大廳就銷毀疊層，大廳不動）；帶真實家臣名冊與性別，接首訪任務；
 *  - 只在幕府大廳顯示：跟著 LobbyHallHost 的顯示與層級走，別的全螢幕面板蓋上來就一起被蓋住。
 */
import { isAbducted } from '../../../core/systems/OpeningStory';
import { outsiderIds } from './LifeCityAbsent';
import { _decorator, Color, Component, director, Layers, Node, resources, Texture2D, UITransform, Vec3, Widget, Sprite } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { withTapSfx } from '../../core/UiTapSfx';
import { FriendshipService } from '../../../core/services/FriendshipService';
import { TASK_LABEL } from '../../../core/systems/DomesticPresenter';
import type { GeneralConfig } from '../../../core/models/GeneralUnit';
import rosterJson from '../../../../resources/data/life-roster.json';
import budgetJson from '../../../../resources/data/q-anim-budget.json';
import streetJson from '../../../../resources/data/life-proto-street.json';
import streetVisitorPoolJson from '../../../../resources/data/life-street-visitor-pool.json';
import { ownedLivingGenerals } from '../../core/OwnedRosterSource';
import {
    buildStreetRoster, claimStreetFirstVisitReward, markStreetRewardClaimed, openStreetFirstVisit, streetEntryState, toLifeId,
} from '../StreetEntry';
import type { RealGeneral } from '../StreetEntry';
import { chibiPathOf } from '../LifeVenueFigureArt';
import { pickStreetVisitorIds, streetActorCap } from '../StreetVisitorPool';
import { LifeProtoScene } from './LifeProtoScene';
import { playStreetYouthMeet } from '../../coreux/FirstYearMeetPage';
import { openBondCeremonyQaOnce } from './BondCeremonyView';
import { getHallStreetBottom, getHallStreetInset, getHallStreetScale, streetEntryPlacement } from '../../../core/systems/HallLandscapeChrome';
import { peekOrientation } from '../../core/OrientationManager';
import { streetEntryGate } from '../../core/LobbyOverlayRules';
import { dressLobbyNode } from '../../core/LobbyMaterialSkin';
import { hexToColor, makeBox, makeLabel, newUiNode, placeBox, setBoxColor } from './LifeUiKit';

const { ccclass } = _decorator;

const ENTRY_NODE = 'StreetEntryButton';
export const LAYER_NODE = 'StreetLayer';
const HALL_NODE = 'LobbyHallHost';
/** 按鈕大小（設計解析度 px；整個 Canvas 會隨螢幕縮放） */
/** 直屏：與「推進一季」同一排、同高（總 PM 12/16 稿），橫屏維持原尺寸 */
const isPortrait = (): boolean => peekOrientation() === 'portrait';
const btnW = (): number => (isPortrait() ? 430 : 264);
const btnH = (): number => (isPortrait() ? 120 : 84);
const POLL_SEC = 0.4;
/** 直屏上鎖說明：深色字（白瓷停用底上要看得清），字級在 375 寬手機上約 12.5px */
const LOCK_CAPTION_INK = new Color(58, 40, 24, 255);
const PORTRAIT_CAPTION_FONT = 36;
const PORTRAIT_CAPTION_H = 46;
/** 文字區起點（圖示在左側 0~LABEL_X，文字不可進入這一帶） */
const LABEL_X = 84;
const ICON = 76;

const GOLD = hexToColor('E8C879');
const GOLD_DIM = hexToColor('8A7B58');
const BODY = new Color(44, 30, 22, 235);
const BODY_DIM = new Color(34, 28, 26, 225);

function qaStreetOpen(): boolean {
    try {
        return typeof location !== 'undefined' && new URLSearchParams(location.search).get('streetQa') === '1';
    } catch {
        return false;
    }
}

/** 大街目前是否開放（「出去逛逛」鈕與「生活」鈕共用同一判斷） */
export function currentStreetEntryState(): ReturnType<typeof streetEntryState> {
    return streetEntryState(streetOpenFacts());
}

/** 開放判斷的輸入。第一年新流程存檔一開始就開放（春夏沒有仗可打）；?streetQa=1 只放寬判斷、不動存檔 */
function streetOpenFacts(): { firstBattleDone: boolean; seasonIndex: number } {
    const session = services().session;
    return {
        firstBattleDone: session.firstBattleCleared || session.isReworkSave() || qaStreetOpen(),
        seasonIndex: session.gameTime.totalSeasonsElapsed + 1,
    };
}

/**
 * 大廳其他頁面的公開入口：走「出去逛逛」同一套流程進大街，場景好了就開找人頁（大街已開著就直接開）。
 * 大街未開放會跳上鎖提示並回 false；進場失敗、首訪帶路等不能找人時也回 false。
 * 呼叫端若自己開著彈窗，請先關掉，免得蓋在大街上面。
 */
export async function openStreetFindPerson(canvas: Node): Promise<boolean> {
    LifeStreetEntryButton.install(canvas);
    const button = canvas.getChildByName(ENTRY_NODE)?.getComponent(LifeStreetEntryButton);
    return button ? button.enterAndFind() : false;
}

/**
 * 別組（關係頁、大地圖等）用的公開入口：進大街（或沿用已開的大街）後開某人的人生檔案。
 * generalId 是正式武將 id（如 'zhang-fei'）。大街未開放、進場失敗或正在進行流程時回 false。
 * 用法：closeMyPopup(); const ok = await openStreetLifeProfile(canvas, 'guan-yu');
 */
export async function openStreetLifeProfile(canvas: Node, generalId: string): Promise<boolean> {
    LifeStreetEntryButton.install(canvas);
    const button = canvas.getChildByName(ENTRY_NODE)?.getComponent(LifeStreetEntryButton);
    return button ? button.enterAndShowProfile(generalId) : false;
}

/** 別的畫面要「去生活圈」：走和大廳鈕完全相同的進街流程（真名冊、城外的人不上街） */
export function openStreetEntry(canvas: Node): void {
    LifeStreetEntryButton.install(canvas);
    canvas.getChildByName(ENTRY_NODE)?.getComponent(LifeStreetEntryButton)?.enter();
}

function toReal(g: GeneralConfig): RealGeneral {
    return { id: g.id, name: g.name, gender: g.gender, faction: g.faction as unknown as string };
}

@ccclass('LifeStreetEntryButton')
export class LifeStreetEntryButton extends Component {
    private canvas!: Node;
    private frame!: Node;
    private body!: Node;
    private gateIcon!: Node;
    private lockIcon!: Node;
    private label!: ReturnType<typeof makeLabel>;
    private caption!: ReturnType<typeof makeLabel>;
    private acc = 0;
    private opened = false;
    private lastOpen: boolean | null = null;
    private builtPortrait = false;

    /**
     * 大廳就緒後呼叫一次：放入口鈕（已存在就不重放）。
     * 安裝時大廳殿（LobbyHallHost）常還沒掛好，build 會把鈕設為 inactive；inactive 的組件不跑 update，
     * 所以由排程器在 Canvas 上常駐輪詢，殿內掛好後把鈕叫醒（PROG-2-10815）。
     */
    public static install(canvas: Node): void {
        if (!canvas.getChildByName(ENTRY_NODE)) {
            const n = newUiNode(ENTRY_NODE, canvas);
            n.addComponent(LifeStreetEntryButton).build(canvas);
        }
        startEntryKeeper(canvas);
    }

    private build(canvas: Node): void {
        this.canvas = canvas;
        this.builtPortrait = isPortrait();
        const root = this.node;
        root.layer = Layers.Enum.UI_2D;
        root.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        root.getComponent(UITransform)!.setContentSize(btnW(), btnH());
        // 右下角、推進一季鈕正上方：右緣 2%、下緣 11%（百分比，隨畫面伸縮）
        const w = root.addComponent(Widget);
        // 直屏在左下（右下留給推進一季）；橫屏仍在右下、推進一季上方
        w.isAlignLeft = isPortrait();
        w.isAlignRight = !isPortrait();
        w.isAlignBottom = true;
        w.isAbsoluteLeft = isPortrait();
        w.isAbsoluteRight = isPortrait();
        w.isAbsoluteBottom = isPortrait();
        // 橫屏：右緣 2%、下緣 11.5%；直屏：左緣 20px、與推進一季（下緣 166px、高 120）同一排
        // 直屏可視高度隨手機長寬比變動（不是固定 1920），要用與版面「推進一季」相同的絕對距離才會同高同底線
        if (isPortrait()) w.left = 20; else w.right = 0.02;
        w.bottom = isPortrait() ? 166 : 0.115;
        w.alignMode = Widget.AlignMode.ALWAYS;
        w.updateAlignment();

        this.frame = makeBox(root, 'Frame', GOLD);
        placeBox(this.frame, 0, 0, btnW(), btnH());
        this.body = makeBox(root, 'Body', BODY);
        placeBox(this.body, 3, 3, btnW() - 6, btnH() - 6);
        this.gateIcon = this.buildGateIcon(root);
        this.lockIcon = this.buildLockIcon(root);
        this.label = makeLabel(root, 'Label', 34, GOLD);
        placeBox(this.label.node, LABEL_X, 0, btnW() - LABEL_X - 8, btnH());
        this.label.string = services().i18n.t('life.street_entry.label');
        // 上鎖時鎖頭在字的左邊，字下方再加一行小字說明開放時機（不蓋住「出去逛逛」）
        const tall = isPortrait();
        this.caption = makeLabel(root, 'Caption', tall ? PORTRAIT_CAPTION_FONT : 24, tall ? LOCK_CAPTION_INK : GOLD_DIM);
        if (tall) this.caption.isBold = true;
        placeBox(this.caption.node, LABEL_X, tall ? 8 : 2, btnW() - LABEL_X - 8, tall ? PORTRAIT_CAPTION_H : 34);
        this.caption.node.active = false;
        // 整顆鈕以左下為原點排版，位置交給 Widget；內容偏移半個尺寸讓中心對齊
        for (const c of root.children) c.setPosition(c.position.x - btnW() / 2, c.position.y - btnH() / 2, 0);
        root.on(Node.EventType.TOUCH_END, withTapSfx(() => this.onTap()));
        this.applyLandscapeChrome();
        this.refresh(true);
    }

    /**
     * 橫屏：依資料檔的 CSS 像素下限放大整顆鈕（node scale），並讓右緣不小於左右安全區；直屏不動。
     * 數值由 LobbyHallScreenBinder 依視窗算好放進 HallLandscapeChrome，這裡只讀。
     */
    private applyLandscapeChrome(): void {
        const placement = streetEntryPlacement(isPortrait(), this.builtPortrait);
        if (placement === 'portrait') this.restorePortraitPlacement();
        if (placement !== 'landscape') return;
        const s = getHallStreetScale();
        if (this.node.scale.x !== s) this.node.setScale(s, s, 1);
        const w = this.node.getComponent(Widget);
        if (!w) return;
        // 矮螢幕：逛逛鈕抬高到推進一季上方（絕對距離）；寬螢幕沿用百分比 11.5%
        const lift = getHallStreetBottom();
        const absBottom = lift > 0;
        if (w.isAbsoluteBottom !== absBottom || w.bottom !== (absBottom ? lift : 0.115)) {
            w.isAbsoluteBottom = absBottom;
            w.bottom = absBottom ? lift : 0.115;
            w.updateAlignment();
        }
        const inset = getHallStreetInset();
        // 預設右緣 2%（百分比）；安全區比它大時改用絕對距離
        if (inset > 0) {
            const frac = 0.02 * this.canvas.getComponent(UITransform)!.width;
            const right = Math.max(frac, inset);
            if (w.isAbsoluteRight && w.right === right) return;
            w.isAbsoluteRight = true;
            w.right = right;
            w.updateAlignment();
        }
    }

    /** 就地轉回直拿：收掉橫拿套上的縮放與百分比邊距，回到建鈕時的位置 */
    private restorePortraitPlacement(): void {
        if (this.node.scale.x !== 1) this.node.setScale(1, 1, 1);
        const w = this.node.getComponent(Widget);
        if (!w || (w.isAlignLeft && !w.isAlignRight && w.left === 20 && w.isAbsoluteBottom && w.bottom === 166)) return;
        w.isAlignRight = false;
        w.isAlignLeft = true;
        w.isAbsoluteLeft = true;
        w.isAbsoluteBottom = true;
        w.left = 20;
        w.bottom = 166;
        w.updateAlignment();
    }

    /** 街門：兩根柱子＋橫梁＋屋簷＋門洞 */
    /** 街上的客棧門面（現成素材）：字的左邊、上下置中 */
    private buildGateIcon(parent: Node): Node {
        const icon = newUiNode('GateIcon', parent);
        const art = newUiNode('Art', icon);
        const sprite = art.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        placeBox(art, 6, (btnH() - ICON) / 2, ICON, ICON);
        void services().resource.loadSpriteFrame('life/market_map/inn', { preferTextureFallback: true })
            .then((frame) => { if (frame && sprite.isValid) sprite.spriteFrame = frame; })
            .catch(() => undefined);
        return icon;
    }

    /** 鎖頭：鎖身＋鎖環 */
    private buildLockIcon(parent: Node): Node {
        const icon = newUiNode('LockIcon', parent);
        const c = GOLD_DIM;
        const part = (name: string, x: number, y: number, w: number, h: number, color: Color): void => {
            // 座標以 84 高畫的，較高的鈕整組往上置中
            placeBox(makeBox(icon, name, color), x, y + (btnH() - 84) / 2, w, h);
        };
        part('ShackleL', 25, 38, 7, 24, c);
        part('ShackleR', 44, 38, 7, 24, c);
        part('ShackleTop', 25, 58, 26, 7, c);
        part('LockBody', 18, 14, 40, 30, c);
        part('Keyhole', 35, 24, 6, 12, BODY_DIM);
        icon.active = false;
        return icon;
    }

    public refresh(force = false): void {
        const hall = this.canvas.getChildByName(HALL_NODE);
        // 商城子選單展開時鈕要讓開（第 12 版修錯 1：鈕疊在子選單上，點倉庫、背包正中央會進大街）
        const visible = !!hall && hall.active && !this.opened && !streetEntryGate.suppressed;
        if (this.node.active !== visible) this.node.active = visible;
        if (!visible) return;
        // 跟著大廳層級：別的面板被拉到前面時，鈕就被蓋在下面
        const want = Math.min(this.canvas.children.length - 1, hall!.getSiblingIndex() + 1);
        if (this.node.getSiblingIndex() !== want) this.node.setSiblingIndex(want);
        const open = currentStreetEntryState().open;
        if (!force && open === this.lastOpen) return;
        this.lastOpen = open;
        this.gateIcon.active = open;
        this.lockIcon.active = !open;
        this.label.color = open ? GOLD : GOLD_DIM;
        this.applyLockedText(open);
        setBoxColor(this.body, open ? BODY : BODY_DIM);
        setBoxColor(this.frame, open ? GOLD : GOLD_DIM);
        // Locked wears the disabled plate; the tap still explains when it opens.
        // Portrait keeps its own dark caption; the disabled ink would wash it out.
        dressLobbyNode(this.node, { kind: 'sub', ink: ['LockIcon'], keep: isPortrait() ? ['Caption'] : [], disabled: !open });
    }

    /** 上鎖時：主字上移、下方顯示開放時機小字；開放時還原置中 */
    private applyLockedText(open: boolean): void {
        const state = currentStreetEntryState();
        const key = 'life.street_entry.locked_caption';
        const text = open || state.lockedReason !== 'first-battle' ? '' : services().i18n.t(key);
        const caption = text === key ? '' : text; // 缺譯時不顯示鍵名，點下去仍有提示字
        this.caption.string = caption;
        this.caption.node.active = caption.length > 0;
        const off = new Vec3(-btnW() / 2, -btnH() / 2, 0);
        const w = btnW() - LABEL_X - 8;
        const top = isPortrait() ? PORTRAIT_CAPTION_H + 8 : 34;
        const y = caption ? top : 0;
        const h = caption ? btnH() - top - 6 : btnH();
        this.label.node.setPosition(LABEL_X + off.x, y + off.y, 0);
        this.label.node.getComponent(UITransform)!.setContentSize(w, h);
    }

    public update(dt: number): void {
        this.acc += dt;
        if (this.acc < POLL_SEC) return;
        this.acc = 0;
        this.applyLandscapeChrome();
        this.refresh();
        if (this.node.active) openBondCeremonyQaOnce(this.canvas);
    }

    /** openStreetFindPerson 用：進大街（或沿用已開的大街）後開找人頁 */
    public async enterAndFind(): Promise<boolean> {
        const state = currentStreetEntryState();
        if (!state.open) { this.onTap(); return false; }
        await this.openStreet();
        const scene = this.canvas.getChildByName(LAYER_NODE)?.getComponent(LifeProtoScene);
        return scene ? scene.openFindPerson() : false;
    }

    /** openStreetLifeProfile 用 */
    public async enterAndShowProfile(generalId: string): Promise<boolean> {
        if (!currentStreetEntryState().open) { this.onTap(); return false; }
        await this.openStreet();
        const scene = this.canvas.getChildByName(LAYER_NODE)?.getComponent(LifeProtoScene);
        return scene ? scene.openLifeProfile(generalId) : false;
    }

    public enter(): void {
        this.onTap();
    }

    private onTap(): void {
        const state = currentStreetEntryState();
        const s = services();
        if (!state.open) {
            if (state.lockedHintKey) s.event.emit('SHOW_TOAST', { message: s.i18n.t(state.lockedHintKey, ...state.lockedHintArgs), duration: 3 });
            return;
        }
        void this.openStreet();
    }

    /** 進大街：先把真實名冊與遊歷訪客備好，再疊上生活層 */
    private async openStreet(): Promise<void> {
        if (this.opened || this.canvas.getChildByName(LAYER_NODE)) return;
        this.opened = true;
        this.node.active = false;
        const s = services();
        try {
            const owned = ownedLivingGenerals(s.session.roster).filter((g) => !isAbducted(g.id)).map(toReal);
            // 城裡訪客：原名冊的訪客 ＋ 有全身圖的訪客池（以季為種子挑一批，已擁有者不進）
            // 別國諸侯與麾下、大牢俘虜不在城裡：抽人前先拿掉，名額由在野與本地的人補上
            const outsiders = outsiderIds();
            // 被擄走的那位也不能以訪客身分出現
            const abducted = s.session.openingAbductedId();
            if (abducted) outsiders.add(abducted);
            const seasonPick = pickStreetVisitorIds((streetVisitorPoolJson as unknown as { ids: string[] }).ids,
                owned.map((g) => g.id).concat(Array.from(outsiders)), s.session.gameTime.totalSeasonsElapsed);
            const wanted = new Set((rosterJson as unknown as { generals: Array<{ id: string; kind: string }> }).generals
                .filter((g) => g.kind === 'visitor').map((g) => g.id).concat(seasonPick.map((id) => toLifeId(id))));
            let visitors: RealGeneral[] = [];
            try {
                const all = await s.resource.loadJson<GeneralConfig[]>('data/generals');
                visitors = all.filter((g) => wanted.has(toLifeId(g.id)) && !outsiders.has(g.id)).map(toReal);
            } catch {
                visitors = [];
            }
            if (!this.canvas.isValid) return;
            const friendship = FriendshipService.getInstance();
            const budget = (budgetJson as unknown as { tiers: Record<string, { maxActors: number }> }).tiers[(streetJson as unknown as { tier: string }).tier];
            // 行蹤唯一來源：占用登記＋出征倒數（同一份判斷，街上名單與找人頁共用）
            const whereaboutsNow = (realId: string) => s.session.whereaboutsNowOf(realId);
            const roster = buildStreetRoster({
                retainers: owned,
                visitors,
                intimacyOf: (id) => friendship.get(id),
                maxActors: streetActorCap(budget.maxActors, owned.length, (streetJson as unknown as { tier: string }).tier),
                maxVisitors: 4,
                hasFigure: (id) => resources.getInfoWithPath(`${chibiPathOf(id)}/texture`, Texture2D) !== null,
                isAway: (id) => whereaboutsNow(id).away,
            });
            const visit = openStreetFirstVisit();
            const layer = new Node(LAYER_NODE);
            layer.layer = Layers.Enum.UI_2D;
            this.canvas.addChild(layer);
            // 提示條（ToastContainer）要壓在大街之上：大街疊上來時把它抬到最上層（同 AcademyFestivalPage 做法）
            this.canvas.getChildByName('ToastContainer')?.setSiblingIndex(this.canvas.children.length - 1);
            const scene = layer.addComponent(LifeProtoScene);
            scene.init(
                (k, ...a) => s.i18n.t(k, ...a),
                () => {
                    if (layer.isValid) layer.destroy();
                    this.opened = false;
                },
                {
                    roster,
                    visit,
                    facts: streetOpenFacts(),
                    find: {
                        intel: () => s.session.intel,
                        friendship: (id) => friendship.get(roster.realIdOf[id] ?? id),
                        hasBond: (id) => s.session.spouseIds().indexOf(roster.realIdOf[id] ?? id) >= 0,
                        isVassal: (id) => owned.some((g) => g.id === id),
                        inquired: (id) => s.session.findInquiredIds().indexOf(roster.realIdOf[id] ?? id) >= 0,
                        inquire: (id) => { void s.session.recordFindInquiry(roster.realIdOf[id] ?? id); },
                        whereabouts: (id) => whereaboutsNow(roster.realIdOf[id] ?? id),
                        office: (id) => {
                            const post = s.session.governanceAssignments.find((a) => a.generalUid === (roster.realIdOf[id] ?? id));
                            return post ? TASK_LABEL[post.task as keyof typeof TASK_LABEL] ?? '' : '';
                        },
                    },
                    claimReward: async () => {
                        const r = await claimStreetFirstVisitReward(s.api);
                        if (r.ok) {
                            markStreetRewardClaimed();
                            // 入帳後立即存檔，重開遊戲後不會再領（防重整重複入帳）
                            await s.session.save();
                        }
                        return r;
                    },
                },
            );
            void playStreetYouthMeet(layer);
        } catch (err) {
            this.opened = false;
            // 半成品的大街要拆掉：留著會擋住大廳，入口鈕也會因為「已經開著」而按了沒反應
            this.canvas.getChildByName(LAYER_NODE)?.destroy();
            s.event.emit('SHOW_TOAST', { message: s.i18n.tr('life.street_entry.failed', '大街一時進不去，請再試一次'), duration: 3 });
            console.warn('[LifeStreetEntry] 進入大街失敗', err);
        }
    }
}

/**
 * Canvas 常駐輪詢（PROG-2-10815）：入口鈕被設 inactive 時組件不跑 update，由排程器叫醒 refresh。
 * 不另外宣告 Component：Cocos 規定一個腳本檔只能有一個 @ccclass Component（錯誤 3615），
 * 多一個會讓大廳開機失敗（整合版 night-int-1206 實證）。
 */
const entryKeeper: { canvas: Node | null } = { canvas: null };

function tickEntryKeeper(): void {
    const canvas = entryKeeper.canvas;
    if (!canvas || !canvas.isValid) {
        if (canvas) director.getScheduler().unschedule(tickEntryKeeper, canvas);
        entryKeeper.canvas = null;
        return;
    }
    canvas.getChildByName(ENTRY_NODE)?.getComponent(LifeStreetEntryButton)?.refresh();
}

function startEntryKeeper(canvas: Node): void {
    if (entryKeeper.canvas === canvas) return;
    if (entryKeeper.canvas) director.getScheduler().unschedule(tickEntryKeeper, entryKeeper.canvas);
    entryKeeper.canvas = canvas;
    director.getScheduler().schedule(tickEntryKeeper, canvas, POLL_SEC);
}
