// @spec-source → 手機戰場版面規格-1222（使用者 2026-12-22 核可示意圖）
/**
 * BattlePhoneHud — 手機戰場的介面總管。
 *
 * 只在畫面短邊小於 600 px 時作用；直拿另有 PhonePortraitBoard 管戰場鏡頭：
 *   1. 既有按鈕（加速、自動、計謀、出陣、奧義、結束回合）沿用，只搬位置與放大，行為不變。
 *   2. 桌機的頂欄、資源列、軍師摘要、輔助將領排收起，改畫戰況鈕、血條格、鼓舞條、主將頭像。
 *   3. 選單、戰況、副將三個面板同時只開一個；開著時擋住戰場，點空白處關閉。
 * 收起一律用縮放 0：舊程式會自己切換 active，用 active 收會被打開；縮放 0 的節點引擎不會點到。
 *
 * Unity 對照：依螢幕尺寸啟用的另一組 HUD Presenter，既有按鈕只改 RectTransform。
 */
import { _decorator, BlockInputEvents, Button, Color, Component, Graphics, Label, Node, ScrollView, Sprite, UIOpacity, UITransform, Vec2, Vec3, view, Widget } from 'cc';
import { setCacheModeDeferred } from '../core/LabelLayoutDeferral';
import { services } from '../../core/managers/ServiceLoader';
import { battleTr } from '../../core/managers/BattleTr';
import { PHONE_MIN_GAP, PHONE_OFFICER_CELL, PHONE_OFFICER_CELL_GAP, PHONE_PORTRAIT_SWITCH, phoneLogFit, ultPlateRects, type PhoneRect } from '../../core/systems/BattlePhoneLayout';
import { timeLimitNoticeOf, type TimeLimitNotice } from '../../core/systems/TimeLimitNotice';
import type { SupportSlotView } from '../../core/systems/BattleSupportRow';
import { findNodeDeep } from '../core/BattleTouchEnlargeApplier';
import {
    activeBattlePhoneFrame, fitToPhoneRect, measureBattlePhoneFrame, moveToPhoneRect, notifyBattlePhoneFrame, phoneRectToCanvas,
    resetBattlePhoneFrame, restorePhoneFits, setActiveBattlePhoneFrame, setBattlePhoneOverlayOpen, type BattlePhoneFrame,
} from '../core/BattlePhoneFrame';
import { AvatarFrame } from './AvatarFrame';
import { BattleButtonStyle, type BattleButtonOptions } from './BattleButtonStyle';
import { BattleHUDComposite } from './BattleHUDComposite';
import { BattleLogComposite } from './BattleLogComposite';
import { BattleResourceBar } from './BattleResourceBar';
import { BattleScenePanel } from './BattleScenePanel';
import { BattleSupportRowComposite } from './BattleSupportRowComposite';
import { isGuideCardOpen, setNeedDeployHintTimeLimitBottom } from './NeedDeployHintComposite';
import { PremiumGlassPanel } from './PremiumGlassPanel';
import { MaterialPlate } from './MaterialPlate';
import { drawBattleStatusPanel, type BattleStatusView } from './BattlePhoneStatusPanel';
import type { BattleStatusGoal } from '../../core/systems/BattleStatusModel';
import { StrategistHudComposite } from './StrategistHudComposite';
import { UnitInfoComposite } from './UnitInfoComposite';
import { isBattleActionVeiled } from '../../battle/views/BattleActionVeilPolicy';

const { ccclass } = _decorator;

/** 只有戰場橋接層才有的資料 */
export interface BattlePhoneHudHost {
    featGoals(): readonly BattleStatusGoal[];
    /** 場上有敵營格（回合結束站上去也贏） */
    campCapture(): boolean;
    /** 出陣時指派的軍師；沒指派回 null */
    strategist(): { generalId: string; name: string; int: number } | null;
    intel(): number;
    intent(): { short: string; full: string; compact: string; signer?: { generalId: string; name: string; int: number } };
    /** 直拿：戰場是否停在我方這一側、移回我方 */
    atHome(): boolean;
    goHome(): void;
    /** 長按奧義鈕時的說明 */
    ultimateHelp(): Promise<{ title: string; body: string } | null>;
    /** 部將列第一格 */
    commander(): { generalId: string; name: string } | null;
    /** 敵將頭像與剩餘血量比例；戰場還沒有敵將資料時回 null */
    /** 頭像框要的稀有度、將階、性別；查不到回 null（框用銅色） */
    generalLook?(id: string): { rarityTier?: string | null; rank: number; gender?: string | null } | null;
    enemyCommander(): { generalId: string; name: string; hpRatio: number } | null;
}

type PhoneSummary = NonNullable<ReturnType<BattleHUDComposite['phoneSummary']>>;
type ResourceNow = BattleResourceBar['current'];

type PanelId = 'none' | 'menu' | 'help' | 'status' | 'officer' | 'log' | 'skill';

const TICK_SEC = 0.25;
/** 時限展開框停留時間；演出藏介面或別的面板開著時不倒數 */
const TIME_LIMIT_OPEN_SEC = 2.5;
/** 桌機才顯示、手機改由本元件畫的節點 */
const LEGACY = ['BattleResourceBar', 'BattleFeatsChip', 'BattleFeatsPanel', 'EnemyIntentChip', 'SummaryBand', 'WisdomColumn', 'BtnLogToggle', 'Divider',
    'BtnSkip', 'BtnCollapse', 'BtnSetting', 'Slot_strategist', 'Slot_staff', 'Slot_logistics', 'Slot_reserve'];
/** 沿用的按鈕 → 版面格位 */
const REUSED = [['BtnSpeed', 'speed'], ['BtnAuto', 'auto'], ['TacticsBtn', 'tactics'], ['DuelBtn', 'duel'], ['UltimateBtn', 'ultimate'], ['EndTurnBtn', 'endTurn']] as const;

const IVORY = new Color(244, 236, 218, 255);
const GOLD = new Color(244, 206, 96, 255);
/** 奧義鈕上的頭像：直徑佔圓徑的比例（置中）；圓徑與名牌幾何見 ultPlateRects */
const ULT_FACE_SCALE = 0.8;
/** 奧義鈕上要擺進名牌的文字節點（招名、SP） */
const ULT_TEXT_NODES = ['UltLabel', 'SpPctLabel'] as const;
const GREEN = new Color(150, 230, 150, 255);
const GRAIN = new Color(250, 214, 104, 255);
const ORANGE = new Color(255, 176, 120, 255);
const MUTED = new Color(180, 170, 155, 255);
/** 金牌上的深色字 */
const INK = new Color(74, 46, 6, 255);
const WINE = new Color(108, 30, 56, 255);
const PLATE_EDGE = new Color(150, 116, 60, 255);
const OWN_BAR = new Color(52, 122, 214, 255);
const ENEMY_BAR = new Color(178, 48, 78, 255);
const SP_BAR = new Color(214, 174, 82, 255);
const BAR_TRACK = new Color(16, 32, 66, 220);

/** 血條格的兵：帶出來的兵派完時寫明白，免得「兵 0」被當成壞掉；本來就沒兵（總量 0）照舊顯示 0 */
export function phoneTroopsText(troops: { cur: number; max: number } | undefined): string {
    if (!troops) return '';
    if (troops.max > 0 && troops.cur <= 0) return battleTr('battle.hud.reserve_spent', '援軍已派完');
    return battleTr('battle.deploy.cost.troops', '兵 {0}', troops.cur);
}

@ccclass('BattlePhoneHud')
export class BattlePhoneHud extends Component {
    private _host: BattlePhoneHudHost | null = null;
    private _canvas!: Node;
    private _base: Node | null = null;
    private _overlay: Node | null = null;
    private _officerBtn: Node | null = null;
    private _homeBtn: Node | null = null;
    private _plates: Node | null = null;
    private _panel: PanelId = 'none';
    private _panelSig = '';
    private _drawSig = '';
    /** 時限展開框：哪個回合開的、還要停多久 */
    private _limitTurn = 0;
    private _limitLeftSec = 0;
    private readonly _hiddenScales = new Map<Node, Vec3>();
    private readonly _hiddenOpacity = new Map<Node, number>();
    private readonly _frames = new WeakMap<Node, AvatarFrame>();
    private _logBase: { node: Node; scale: Vec3 } | null = null;
    private _skill: { title: string; body: string } | null = null;
    /** 戰況面板停在「更多」頁 */
    private _more = false;
    private _unsubHelp: (() => void) | null = null;

    /** 掛在 Canvas 上；battle 端在 HUD 與橋接層都建好後呼叫一次 */
    public static mount(canvas: Node, host: BattlePhoneHudHost): BattlePhoneHud {
        const hud = canvas.getComponent(BattlePhoneHud) ?? canvas.addComponent(BattlePhoneHud);
        hud._canvas = canvas;
        hud._host = host;
        view.off('canvas-resize', hud._onResize, hud);
        view.on('canvas-resize', hud._onResize, hud);
        hud._unsubHelp?.();
        hud._unsubHelp = services().event.on('battle-ultimate-help', () => hud._showUltimateHelp());
        hud.unschedule(hud._tick);
        hud.schedule(hud._tick, TICK_SEC);
        hud._tick();
        return hud;
    }

    public dispose(): void {
        this.unscheduleAllCallbacks();
        view.off('canvas-resize', this._onResize, this);
        this._unsubHelp?.();
        this._unsubHelp = null;
        this._host = null;
        setNeedDeployHintTimeLimitBottom(null);
        resetBattlePhoneFrame();
    }

    protected onDestroy(): void { this.dispose(); }

    // ── 版面切換 ─────────────────────────────────────────────

    /** 視窗尺寸變動當下可視區還是舊值，下一拍再量 */
    private _onResize(): void { this._later(this._tick); }

    private _later(fn: () => void): void {
        setTimeout(() => { if (this.isValid && this._host) fn(); }, 0);
    }

    private readonly _tick = (): void => {
        if (!this._host || !this._canvas?.isValid) return;
        const measured = measureBattlePhoneFrame();
        const next = measured?.layout.orientation === 'landscape' || PHONE_PORTRAIT_SWITCH.enabled ? measured : null;
        const changed = (next?.key ?? '') !== (activeBattlePhoneFrame()?.key ?? '');
        if (changed) this._switch(next);
        const frame = activeBattlePhoneFrame();
        if (frame) this._apply(frame);
        notifyBattlePhoneFrame(changed);
    };

    private _switch(next: BattlePhoneFrame | null): void {
        // 轉向時戰況維持開著、停在同一頁
        const keep = next && this._panel === 'status' ? { more: this._more } : null;
        this._openPanel('none');
        setNeedDeployHintTimeLimitBottom(null);
        // destroy() 要到影格結束才生效，先移出父節點，重建時 _child 才不會撿回這批快銷毀的節點
        this._drop(this._base);
        this._drop(this._overlay);
        this._drop(this._plates);
        this._base = this._overlay = this._officerBtn = this._homeBtn = this._plates = null;
        this._drawSig = '';
        // 奧義鈕上的主將頭像是手機版才加的子節點，離開手機版時一起拿掉
        const ult = findNodeDeep(this._canvas, 'UltimateBtn');
        this._drop(ult?.getChildByName('UltFace') ?? null);
        for (const name of ULT_TEXT_NODES) {
            const widget = ult?.getChildByName(name)?.getComponent(Widget);
            if (widget) { widget.enabled = true; widget.updateAlignment(); }
        }
        restorePhoneFits();
        for (const [name] of REUSED) findNodeDeep(this._canvas, name)?.getComponent(BattleButtonStyle)?.setPremiumSkin(null);
        setActiveBattlePhoneFrame(next);
        if (next) {
            this._build(next);
            if (keep) { this._more = keep.more; this._openPanel('status'); }
            return;
        }
        this._unhide();
    }

    private _apply(frame: BattlePhoneFrame): void {
        const hud = this._find(BattleHUDComposite);
        if (hud) this._hide(hud.node);
        for (const name of LEGACY) {
            const node = findNodeDeep(this._canvas, name);
            if (node) this._hide(node);
        }
        for (const [name, slot] of REUSED) {
            const node = findNodeDeep(this._canvas, name);
            const rect = frame.layout.buttons[slot];
            if (!node || !rect) continue;
            fitToPhoneRect(node, frame, rect, this._canvas);
            // 奧義鈕沿用自己的圓形美術
            const style = node.getComponent(BattleButtonStyle);
            style?.setPremiumSkin(name === 'EndTurnBtn' ? 'primary' : 'glass');
            // 轉向後引擎重算文字時可能把說明字框寫成別的尺寸（字跟著縮小），每拍擺回
            style?.syncParts();
        }
        this._ultFace(frame); // 定案：主將頭像併進奧義鈕，直橫都要
        this._orderPlates();
        if (this._homeBtn) {
            // 將領面板貼著戰場底邊，會壓到這顆鈕
            this._homeBtn.active = this._panel !== 'officer';
            this._homeBtn.getComponent(BattleButtonStyle)?.setDisabled(this._host!.atHome());
        }
        this._refresh(frame);
        this._tickTimeLimit(frame);
        if (this._panel === 'log') this._placeLog(frame);
        else this._find(BattleLogComposite)?.setLogOpen(false);
        if (this._panel !== 'none' && this._panel !== 'log') this._drawPanel(frame);
    }

    private _drop(node: Node | null): void {
        if (!node?.isValid) return;
        node.removeFromParent();
        node.destroy();
    }

    private _hide(node: Node): void {
        // 縮放 0 的節點仍會送出繪製，透明度 0 才不送；每拍都寫，演出收場把透明度放回也蓋得住
        const op = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
        if (!this._hiddenOpacity.has(node)) this._hiddenOpacity.set(node, op.opacity || 255); // 0＝剛好被演出藏著，原值是不透明
        op.opacity = 0;
        if (node.scale.x === 0) return;
        this._hiddenScales.set(node, node.scale.clone());
        node.setScale(0, 0, 1);
    }

    /** 回桌機版：縮放與透明度放回去；透明度只收回自己寫的 0 */
    private _unhide(): void {
        for (const [node, scale] of Array.from(this._hiddenScales.entries())) if (node.isValid) node.setScale(scale);
        this._hiddenScales.clear();
        for (const [node, value] of Array.from(this._hiddenOpacity.entries())) {
            const op = node.isValid ? node.getComponent(UIOpacity) : null;
            if (op && op.opacity === 0) op.opacity = value;
        }
        this._hiddenOpacity.clear();
    }

    private _find<T extends Component>(type: new () => T): T | null {
        return this._canvas.getComponentInChildren(type);
    }

    // ── 常駐元件 ─────────────────────────────────────────────

    private _build(frame: BattlePhoneFrame): void {
        const { buttons } = frame.layout;
        // 常駐層放在頂欄原本的層級；面板層要蓋過兵卡與操作列，但仍在各種彈窗之下
        const base = this._base = this._root('BattlePhoneBase', this._find(BattleHUDComposite)?.node ?? null);
        this._node('Bars', base, frame, frame.layout.bars);
        this._node('SpBar', base, frame, frame.layout.spBar);
        const sr = buttons.status!;
        const status = this._button('Status', base, frame, sr, { variant: 'secondary' }, () => this._toggle('status'));
        this._text(status, 'Turn', frame, { x: 6, y: 5, w: sr.w - 24, h: 20 }, sr, 15, IVORY);
        this._text(status, 'Env', frame, { x: 6, y: 26, w: sr.w - 24, h: 17 }, sr, 12, GREEN);
        const arrow = this._node('Arrow', status, frame, { x: sr.x + sr.w - 18, y: sr.y + 19, w: 12, h: 10 }, sr);
        this._arrow(arrow, frame, GOLD);
        this._button('Menu', base, frame, buttons.menu!, { variant: 'secondary', icon: 'menu', iconLayout: 'top', captionKey: 'battle.phone.menu' },
            () => this._toggle('menu'), battleTr('battle.phone.menu', '選單'));
        const officer = this._officerBtn = this._node('Officer', base, frame, buttons.officer!);
        officer.addComponent(Button).transition = Button.Transition.NONE;
        // 行動演出中（回合推進或動畫在播）不開將領面板（issue 5456）
        officer.on(Button.EventType.CLICK, () => this._later(() => { if (this._officers().length > 0 && !isBattleActionVeiled()) this._toggle('officer'); }), this);

        if (buttons.home) {
            this._homeBtn = this._button('Home', base, frame, buttons.home, { variant: 'secondary', captionKey: 'battle.phone.home' },
                () => { this._host?.goHome(); this._homeBtn?.getComponent(BattleButtonStyle)?.setDisabled(true); }, battleTr('battle.phone.home', '回到我方'));
        }
        if (frame.layout.orientation === 'portrait') this._buildPlates(frame);

        const action = this._canvas.getChildByName('ActionCommandPanel');
        // 主將彈卡掛在輔助排底下；原本層級低於兵卡，手機上要疊在上面才看得到
        const row = this._find(BattleSupportRowComposite)?.node;
        if (row && action && row.parent === action.parent && row.getSiblingIndex() < action.getSiblingIndex()) row.setSiblingIndex(action.getSiblingIndex());
        this._overlay = this._root('BattlePhoneOverlay', action);
        this._overlay.active = false;
    }

    /** 直拿：戰場上下用底板蓋住，人物與特效不會跑進操作區 */
    private _buildPlates(frame: BattlePhoneFrame): void {
        const b = frame.layout.board;
        const w = frame.width / frame.unitsPerPx;
        const h = frame.height / frame.unitsPerPx;
        const root = this._plates = this._root('BattlePhonePlates', null);
        for (const [name, r] of [['Top', { x: 0, y: 0, w, h: b.y }], ['Bottom', { x: 0, y: b.y + b.h, w, h: h - b.y - b.h }]] as const) {
            const node = this._node(name, root, frame, r);
            node.addComponent(BlockInputEvents);
            // 輕透底板：戰場底圖透得出來；往螢幕外多畫 20，圓角不露在邊上
            const top = name === 'Top';
            this._glass(node, frame, { x: -20, y: top ? -20 : 0, w: r.w + 40, h: r.h + 20 }, r);
        }
        this._orderPlates();
    }

    /** 底板要在單位疊層之上、所有介面之下；單位疊層可能比底板晚建 */
    private _orderPlates(): void {
        const plates = this._plates;
        if (!plates?.isValid) return;
        const below = this._canvas.getChildByName('DeployLaneHint') ?? this._canvas.getChildByName('UnitOverlayRoot');
        const at = below ? below.getSiblingIndex() : -1;
        const now = plates.getSiblingIndex();
        if (now === at + 1) return;
        plates.setSiblingIndex(now < at ? at : at + 1);
    }

    /** 每 0.25 秒把目前數值寫回常駐元件；內容沒變就不重畫 */
    private _refresh(frame: BattlePhoneFrame): void {
        const base = this._base;
        const hud = this._find(BattleHUDComposite);
        if (!base || !hud) return;
        const s = hud.phoneSummary();
        const res = this._find(BattleResourceBar)?.current ?? null;
        const sp = this._find(StrategistHudComposite)?.wisdom ?? { ratio: 0, text: '' };
        const said = this._host!.intent();
        const intent = frame.layout.topBlocks ? said.compact : said.short;
        const officers = this._officers();
        const own = battleTr('battle.phone.own_hp', '我城 {0}/{1}', Math.round(s.player.hp), s.player.max);
        const foe = battleTr('battle.phone.enemy_hp', '敵城 {0}/{1}', Math.round(s.enemy.hp), s.enemy.max);
        const limit = this._limitNotice();
        const sig = JSON.stringify([limit, s, res, sp, intent, officers.map((v) => [v.generalId, v.title, v.name, v.ready && !!v.activeSkillName]), this._host!.commander(), this._host!.enemyCommander(), own]);
        if (sig === this._drawSig) return;
        this._drawSig = sig;

        const status = base.getChildByName('Status')!;
        this._drawTurnBadge(frame, status, limit, s);

        if (frame.layout.topBlocks) this._drawTopBlocks(frame, s, res, intent, own, foe);
        else this._drawBars(frame, s, res, intent, own, foe);

        const sr = frame.layout.spBar;
        const spNode = base.getChildByName('SpBar')!;
        const sg = this._pen(spNode);
        this._bar(sg, frame, sr, { x: 0, y: 0, w: sr.w, h: sr.h }, sp.ratio, SP_BAR, false);
        this._text(spNode, 'Name', frame, { x: 6, y: 0, w: 32, h: sr.h }, sr, 11, IVORY, 'left').string = battleTr('battle.hud.morale_meter', '鼓舞');
        this._text(spNode, 'Value', frame, { x: 40, y: 0, w: sr.w - 46, h: sr.h }, sr, 11, IVORY, 'right').string = sp.text;

        this._drawOfficerRow(frame, officers);
    }

    // ── 時限快到 ─────────────────────────────────────────────

    private _limitNotice(): TimeLimitNotice | null {
        const battle = services().battle;
        return timeLimitNoticeOf(battle.getSnapshot().turn, battle.getTurnLimit(), battle.getTurnLimitOutcome());
    }

    /** 回合牌：平常藍底寫回合與天候；剩五回合換金牌、最後一回合換暗紅牌。點擊仍是原本的戰況面板 */
    private _drawTurnBadge(frame: BattlePhoneFrame, status: Node, limit: TimeLimitNotice | null, s: PhoneSummary): void {
        const style = status.getComponent(BattleButtonStyle);
        style?.setVariant(limit?.last ? 'danger' : 'secondary');
        style?.setPremiumSkin(limit?.last ? null : limit ? 'primary' : 'glass');
        const sr = frame.layout.buttons.status!;
        const onGold = !!limit && !limit.last;
        const turn = this._text(status, 'Turn', frame, { x: 6, y: 5, w: sr.w - 24, h: 20 }, sr, limit ? 17 : 15, onGold ? INK : IVORY);
        const env = this._text(status, 'Env', frame, { x: 6, y: 26, w: sr.w - 24, h: 17 }, sr, limit ? 13 : 12, onGold ? WINE : limit ? IVORY : GREEN);
        turn.enableOutline = env.enableOutline = !onGold;
        turn.string = !limit ? s.turn : limit.last ? battleTr('battle.timelimit.last', '最後一回合') : battleTr('battle.timelimit.left', '剩 {0} 回合', limit.left);
        // 撐得住就算贏的關卡：第二行換成這句（天候仍在戰況面板看得到）
        env.string = limit ? battleTr('battle.timelimit.lose', '時間到就算輸') : s.hold || s.env;
        const arrow = status.getChildByName('Arrow');
        if (arrow) this._arrow(arrow, frame, onGold ? INK : GOLD);
    }

    private _arrow(node: Node, frame: BattlePhoneFrame, color: Color): void {
        const g = this._pen(node);
        const a = 5 * frame.unitsPerPx;
        g.fillColor = color;
        g.moveTo(-a, a * 0.7);
        g.lineTo(a, a * 0.7);
        g.lineTo(0, -a * 0.7);
        g.close();
        g.fill();
    }

    /** 剩五回合與最後一回合，回合開始時展開一次敵城、敵將剩餘；只顯示、不擋點擊 */
    private _tickTimeLimit(frame: BattlePhoneFrame): void {
        const base = this._base;
        if (!base?.isValid) return;
        const limit = this._limitNotice();
        const turn = services().battle.getSnapshot().turn;
        if (!limit?.expand) this._limitLeftSec = 0;
        else if (this._limitTurn !== turn) this._limitLeftSec = TIME_LIMIT_OPEN_SEC;
        this._limitTurn = turn;
        // 奧義演出藏起介面、說明卡或面板開著：先不展開，等看得到再開始倒數
        const covered = this._panel !== 'none' || isBattleActionVeiled() || (base.getComponent(UIOpacity)?.opacity ?? 255) < 255 || this._find(UnitInfoComposite)?.isVisible === true
            || (frame.layout.orientation === 'landscape' && isGuideCardOpen());
        const open = !!limit && this._limitLeftSec > 0 && !covered;
        const old = base.getChildByName('TimeLimit');
        if (old) old.active = open;
        if (!open) { setNeedDeployHintTimeLimitBottom(null); return; }
        this._limitLeftSec -= TICK_SEC;
        this._drawTimeLimit(frame, limit!);
    }

    private _drawTimeLimit(frame: BattlePhoneFrame, limit: TimeLimitNotice): void {
        const s = this._find(BattleHUDComposite)?.phoneSummary();
        const foe = this._host!.enemyCommander();
        if (!s || !foe) return;
        const sr = frame.layout.buttons.status!;
        const portrait = frame.layout.orientation === 'portrait';
        const bars = frame.layout.bars;
        const h = 78;
        const r: PhoneRect = portrait ? { x: bars.x, y: bars.y + bars.h + 8, w: bars.w, h } : { x: sr.x + sr.w / 2 - 118, y: sr.y + sr.h + 8, w: 236, h };
        setNeedDeployHintTimeLimitBottom(r.y + r.h);
        const box = this._node('TimeLimit', this._base!, frame, r);
        const local: PhoneRect = { x: 0, y: 0, w: r.w, h };
        this._glass(box, frame, local, local);
        const g = this._pen(this._child(box, 'Bars'));
        this._text(box, 'Goal', frame, { x: 8, y: 5, w: r.w - 16, h: 19 }, local, 15, GOLD).string = this._limitGoal(limit);
        const rows = [
            ['City', battleTr('battle.timelimit.foe_city', '敵城'), s.enemy.hp / Math.max(1, s.enemy.max), `${Math.round(s.enemy.hp)}/${s.enemy.max}`],
            ['Lord', battleTr('battle.timelimit.foe_general', '敵將'), foe.hpRatio, `${this._pct(foe.hpRatio)}%`],
        ] as const;
        rows.forEach(([name, title, ratio, value], i) => {
            const y = 28 + i * 23;
            this._text(box, name, frame, { x: 10, y, w: 54, h: 18 }, local, 14, IVORY, 'left').string = title;
            const bar: PhoneRect = { x: 68, y, w: r.w - 78, h: 18 };
            this._bar(g, frame, local, bar, ratio, ENEMY_BAR, false);
            this._text(box, `${name}Value`, frame, bar, local, 13, IVORY).string = value;
        });
    }

    /** 還活著就至少 1% */
    private _pct(ratio: number): number { return ratio > 0 ? Math.max(1, Math.round(ratio * 100)) : 0; }

    private _limitGoal(limit: TimeLimitNotice): string {
        return limit.last ? battleTr('battle.timelimit.goal_last', '這回合打下任一個才贏') : battleTr('battle.timelimit.goal', '打下任一個就贏');
    }

    /** 直拿：血條格，第一行雙方城防，第二行左邊兵與糧、右邊敵情 */
    private _drawBars(frame: BattlePhoneFrame, s: PhoneSummary, res: ResourceNow | null, intent: string, own: string, foe: string): void {
        const base = this._base!;
        const r = frame.layout.bars;
        const bars = base.getChildByName('Bars')!;
        const g = this._pen(bars);
        this._glass(bars, frame, { x: 0, y: 24, w: r.w, h: r.h - 24 }, r);
        const vsW = 24;
        const half = (r.w - 16 - vsW) / 2;
        const ownBox: PhoneRect = { x: 8, y: 5, w: half, h: 17 };
        const foeBox: PhoneRect = { x: 8 + half + vsW, y: 5, w: half, h: 17 };
        this._bar(g, frame, r, ownBox, s.player.hp / Math.max(1, s.player.max), OWN_BAR, false);
        this._bar(g, frame, r, foeBox, s.enemy.hp / Math.max(1, s.enemy.max), ENEMY_BAR, true);
        this._text(bars, 'Own', frame, ownBox, r, 14, IVORY).string = own;
        this._text(bars, 'Enemy', frame, foeBox, r, 14, IVORY).string = foe;
        this._text(bars, 'Vs', frame, { x: 8 + half, y: 5, w: vsW, h: 17 }, r, 11, GOLD).string = 'VS';
        const troopW = res?.troops ? Math.min(72, r.w * 0.2) : 1;
        const foodW = Math.min(66, r.w * 0.18);
        this._text(bars, 'Troops', frame, { x: 8, y: 26, w: troopW, h: 18 }, r, 14, GREEN, 'left').string = phoneTroopsText(res?.troops);
        this._text(bars, 'Food', frame, { x: 12 + troopW, y: 26, w: foodW, h: 18 }, r, 14, GRAIN, 'left').string = res ? battleTr('battle.deploy.cost.food', '糧 {0}', res.food.cur) : '';
        const intentX = 16 + troopW + foodW;
        this._text(bars, 'Intent', frame, { x: intentX, y: 26, w: r.w - 8 - intentX, h: 18 }, r, 12, ORANGE, 'right').string = intent;
    }

    /**
     * 橫拿：左上我方塊（主將頭像在 officer 鈕上）、右上敵方塊（敵將頭像＋敵城血條＋敵情）。
     * 敵情只在 intent 有字時顯示；沒有資料就不畫這一行。
     */
    private _drawTopBlocks(frame: BattlePhoneFrame, s: PhoneSummary, res: ResourceNow | null, intent: string, own: string, foe: string): void {
        const base = this._base!;
        const top = frame.layout.topBlocks!;
        const ob = { x: 0, y: 0, w: top.own.w, h: top.own.h };
        const bars = base.getChildByName('Bars')!;
        this._glass(bars, frame, ob, ob);
        const og = this._pen(bars);
        const ownBar: PhoneRect = { x: 62, y: 6, w: ob.w - 70, h: 22 };
        this._bar(og, frame, ob, ownBar, s.player.hp / Math.max(1, s.player.max), OWN_BAR, false);
        this._text(bars, 'Own', frame, ownBar, ob, 14, IVORY).string = own;
        const rowW = ob.w - 70;
        const troopW = Math.round(rowW * 0.55);
        const troopRow: PhoneRect = { x: 62, y: 32, w: troopW, h: 22 };
        this._text(bars, 'Troops', frame, troopRow, ob, 14, GREEN, 'left').string = phoneTroopsText(res?.troops);
        this._text(bars, 'Food', frame, { x: 62 + troopW, y: 32, w: rowW - troopW, h: 22 }, ob, 14, GRAIN, 'left').string = res ? battleTr('battle.deploy.cost.food', '糧 {0}', res.food.cur) : '';

        const fb = { x: 0, y: 0, w: top.foe.w, h: top.foe.h };
        const foeNode = this._node('Foe', base, frame, top.foe);
        this._glass(foeNode, frame, fb, fb);
        const fg = this._pen(foeNode);
        const foeBar: PhoneRect = { x: 8, y: 6, w: fb.w - 70, h: 22 };
        this._bar(fg, frame, fb, foeBar, s.enemy.hp / Math.max(1, s.enemy.max), ENEMY_BAR, true);
        this._text(foeNode, 'FoeHp', frame, foeBar, fb, 14, IVORY, 'right').string = foe;
        const intentRow: PhoneRect = { x: 8, y: 32, w: fb.w - 70, h: 22 };
        this._text(foeNode, 'Intent', frame, intentRow, fb, 13, IVORY, 'left').string = intent;

        const cmd = this._host!.enemyCommander();
        const ff = this._node('FoeFace', base, frame, top.foeFace);
        ff.active = cmd !== null;
        if (cmd) this._face(ff, frame, top.foeFace.w, cmd.generalId, false);
    }

    /** 奧義鈕：底圖是主將頭像；滿了外圈發光，未滿變暗（沿用原按鈕的點擊） */
    private _ultFace(frame: BattlePhoneFrame): void {
        const ult = findNodeDeep(this._canvas, 'UltimateBtn');
        if (!ult) return;
        const cmd = this._host!.commander();
        const face = this._child(ult, 'UltFace');
        face.active = cmd !== null;
        if (!cmd) return;
        const k = ult.scale.x || 1;
        face.setScale(1 / k, 1 / k, 1);
        face.setPosition(0, 0, 0);
        face.setSiblingIndex(ult.children.length - 1);
        // 招名、精力、換招箭頭與圓點都要在頭像上面
        for (const name of ['UltLabel', 'SpPctLabel', 'UltDots', 'UltPrev', 'UltNext']) ult.getChildByName(name)?.setSiblingIndex(ult.children.length - 1);
        const lead = this._officers().find((v) => v.generalId === cmd.generalId);
        const ready = !!lead && lead.ready && !!lead.activeSkillName;
        const rect = frame.layout.buttons.ultimate;
        if (!rect) return;
        face.setPosition(0, 0, 0);
        this._face(face, frame, Math.min(rect.w, rect.h) * ULT_FACE_SCALE, cmd.generalId, ready);
        const op = face.getComponent(UIOpacity) ?? face.addComponent(UIOpacity);
        op.opacity = ready ? 255 : 200;
        this._ultText(ult, face, rect, frame.unitsPerPx);
    }

    /**
     * 招名與 SP 放在圈外下方的深色名牌裡，幾何由 ultPlateRects 算（css，左上為原點）。
     * 換成 cocos 座標（y 向上、原點＝圓心）再乘 u。名牌畫在頭像節點（縮放 1/k，單位即畫布單位）；
     * 文字是奧義鈕的子節點（縮放 k），位置要除以 k。圈內只留主將的臉。
     */
    private _ultText(ult: Node, face: Node, rect: PhoneRect, u: number): void {
        const k = ult.scale.x || 1;
        const p = ultPlateRects(rect);
        const cx = rect.x + rect.w / 2;
        const cy = rect.y + rect.h / 2;
        const sx = (x: number): number => (x - cx) * u;
        const sy = (y: number): number => -(y - cy) * u;
        const place = (name: string, r: PhoneRect): void => {
            const node = ult.getChildByName(name);
            if (!node) return;
            const widget = node.getComponent(Widget);
            if (widget) widget.enabled = false;
            node.setPosition((sx(r.x + r.w / 2)) / k, sy(r.y + r.h / 2) / k, 0);
        };
        place(ULT_TEXT_NODES[0], p.name);
        place(ULT_TEXT_NODES[1], p.sp);
        // 名牌底改用共用資訊板（MaterialPlate，同 _backing）：節點尺寸 = 名牌，中心對齊名牌中心
        const plate = this._child(face, 'TextShade');
        plate.setSiblingIndex(face.children.length - 1);
        const pw = p.plate.w * u;
        const ph = p.plate.h * u;
        (plate.getComponent(UITransform) ?? plate.addComponent(UITransform)).setContentSize(pw, ph);
        plate.setPosition(sx(p.plate.x) + pw / 2, sy(p.plate.y + p.plate.h) + ph / 2, 0);
        MaterialPlate.attach(plate, { kind: 'info', material: 'titan' });
    }

    /** 橫拿左上只留主將一張頭像（點了開副將面板）；其餘副將收在面板裡 */
    private _drawLeadFace(frame: BattlePhoneFrame, v: { generalId: string; ready: boolean; commander: boolean }): void {
        const rect = frame.layout.buttons.officer!;
        const node = this._node('Officer', this._base!, frame, rect);
        const face = this._child(node, 'Face');
        face.getComponent(UITransform)!.setContentSize(rect.w * frame.unitsPerPx, rect.h * frame.unitsPerPx);
        face.setPosition(0, 0, 0);
        this._face(face, frame, rect.w, v.generalId, v.ready);
        this._readyTag(node, frame, 0, (-rect.h / 2 + 7) * frame.unitsPerPx, v.ready);
    }

    /** 部將整列（無底框）：主將排第一、框加粗；整列是同一顆鈕，點了開副將面板 */
    private _drawOfficerRow(frame: BattlePhoneFrame, officers: SupportSlotView[]): void {
        const node = this._officerBtn!;
        const rect = frame.layout.buttons.officer!;
        const u = frame.unitsPerPx;
        const lead = this._host!.commander();
        // 軍師槽就是主將本人：併進主將那一格（可發動標記跟著帶過來），不再列第二次
        const own = lead ? officers.find((v) => v.generalId === lead.generalId) : undefined;
        const shown = [
            ...(lead ? [{ generalId: lead.generalId, name: lead.name, title: battleTr('prebattle.role.commander', '主將'), ready: !!own && own.ready && !!own.activeSkillName, commander: true }] : []),
            ...officers.filter((v) => v !== own).map((v) => ({ generalId: v.generalId!, name: v.name, title: v.title, ready: v.ready && !!v.activeSkillName, commander: false })),
        ].slice(0, 5);
        node.active = shown.length > 0;
        if (shown.length === 0) return;
        if (frame.layout.orientation === 'landscape') { this._drawLeadFace(frame, shown[0]); return; }
        // 直拿撐滿整列；橫拿只佔用得到的寬度，少擋戰場
        const portrait = frame.layout.orientation === 'portrait';
        const gap = portrait ? PHONE_MIN_GAP : PHONE_OFFICER_CELL_GAP;
        const slots = portrait ? Math.max(4, shown.length) : shown.length;
        const cellW = portrait ? (rect.w - gap * (slots - 1)) / slots : Math.min(PHONE_OFFICER_CELL, (rect.w - gap * (slots - 1)) / slots);
        const rowW = portrait ? rect.w : cellW * slots + gap * (slots - 1);
        this._node('Officer', this._base!, frame, { x: rect.x, y: rect.y, w: rowW, h: rect.h });
        PremiumGlassPanel.attach(node, { width: rowW * u, height: rect.h * u, bare: true });
        // 格子夠寬：頭像左、職稱姓名右；否則頭像上、姓名下
        const beside = cellW >= 80;
        const size = beside ? 44 : 40;
        for (let i = 0; i < 5; i++) {
            const cell = this._child(node, `Officer${i}`);
            const v = shown[i];
            cell.active = v !== undefined;
            if (!v) continue;
            const box = { x: 0, y: 0, w: cellW, h: rect.h };
            cell.getComponent(UITransform)!.setContentSize(box.w * u, box.h * u);
            cell.setPosition((-rowW / 2 + i * (cellW + gap) + cellW / 2) * u, 0, 0);
            const face = this._child(cell, 'Face');
            face.getComponent(UITransform)!.setContentSize(size * u, size * u);
            face.setPosition(beside ? (-cellW / 2 + size / 2) * u : 0, beside ? 3 * u : ((rect.h - size) / 2) * u, 0);
            this._face(face, frame, size, v.generalId, v.ready);
            const role = this._child(cell, 'Role');
            role.active = beside;
            if (beside) {
                const textW = cellW - size - 2;
                this._text(cell, 'Role', frame, { x: size + 2, y: 8, w: textW, h: 17 }, box, 11, v.commander ? GOLD : MUTED, 'left').string = v.title;
                this._text(cell, 'Name', frame, { x: size + 2, y: 27, w: textW, h: 20 }, box, 14, IVORY, 'left').string = v.name;
            } else {
                this._text(cell, 'Name', frame, { x: 0, y: rect.h - 16, w: cellW, h: 16 }, box, 12, v.commander ? GOLD : IVORY).string = v.name;
            }
            this._readyTag(cell, frame, face.position.x, beside ? (-rect.h / 2 + 7) * u : face.position.y - (size / 2 - 7) * u, v.ready);
        }
    }

    private _readyTag(parent: Node, frame: BattlePhoneFrame, x: number, y: number, ready: boolean): void {
        const u = frame.unitsPerPx;
        const tag = this._child(parent, 'Ready');
        tag.active = ready;
        if (!ready) return;
        const g = this._pen(tag);
        g.fillColor = GOLD;
        g.roundRect(-22 * u, -7 * u, 44 * u, 14 * u, 7 * u);
        g.fill();
        tag.setPosition(x, y, 0);
        tag.setSiblingIndex(parent.children.length - 1);
        const box = { x: 0, y: 0, w: 42, h: 14 };
        const label = this._text(tag, 'Text', frame, box, box, 11, new Color(60, 36, 8, 255));
        label.enableOutline = false;
        label.string = battleTr('battle.phone.can_cast', '可發動');
    }

    // ── 面板 ─────────────────────────────────────────────────

    private _officers(): SupportSlotView[] {
        return (this._find(BattleSupportRowComposite)?.views ?? []).filter((v) => v.state !== 'empty' && !!v.generalId);
    }

    /** 行動演出藏起還原後：覆蓋層顯示依 _panel 重算（與 _openPanel 同規則：戰報不走覆蓋層） */
    public settleAfterVeil(): void {
        const overlay = this._overlay;
        if (overlay?.isValid) overlay.active = this._panel !== 'none' && this._panel !== 'log';
    }

    private _toggle(id: PanelId): void { this._openPanel(this._panel === id ? 'none' : id); }

    /** 同時只開一個；開著時教學卡先讓開，關掉後自己回來 */
    private _openPanel(id: PanelId): void {
        this._panel = id;
        this._panelSig = '';
        if (id !== 'status') this._more = false;
        setBattlePhoneOverlayOpen(id !== 'none');
        if (this._base?.isValid) this._drop(this._base.getChildByName('LogShade'));
        const overlay = this._overlay;
        if (overlay?.isValid) {
            overlay.destroyAllChildren();
            overlay.removeAllChildren();
            overlay.active = id !== 'none' && id !== 'log';
        }
        const log = this._find(BattleLogComposite);
        const frame = activeBattlePhoneFrame();
        if (id !== 'log' && frame) { log?.setLogOpen(false); this._restoreLog(); }
        if (id === 'none' || !frame) return;
        if (id === 'log') {
            // 遮罩放在常駐層：戰報節點在它上面，仍可捲動
            if (this._base) this._shade('LogShade', this._base);
            log?.setLogOpen(true);
            this._placeLog(frame);
            return;
        }
        this._shade('Shade', overlay!);
        this._drawPanel(frame);
    }

    /** 棋盤的全域監聽在同一次放手才判斷「有沒有點在介面上」，遮罩要留到下一拍才能拿掉 */
    private _closeSoon(): void { this._later(() => this._openPanel('none')); }

    private _shade(name: string, parent: Node): void {
        const node = this._child(parent, name);
        const size = this._canvas.getComponent(UITransform)!;
        node.getComponent(UITransform)!.setContentSize(size.width, size.height);
        node.addComponent(BlockInputEvents);
        node.on(Node.EventType.TOUCH_END, this._closeSoon, this);
    }

    private _drawPanel(frame: BattlePhoneFrame): void {
        const sig = this._panelSignature();
        if (sig === this._panelSig || !this._overlay) return;
        this._panelSig = sig;
        const old = this._overlay.getChildByName('Panel');
        // 「更多」頁重畫時停在原本捲到的地方
        const offset = this._more ? old?.getChildByName('Clip')?.getComponent(ScrollView)?.getScrollOffset() : undefined;
        this._drop(old);
        if (this._panel === 'menu') this._drawMenu(frame);
        else if (this._panel === 'help') this._drawHelp(frame);
        else if (this._panel === 'status') this._drawStatus(frame);
        else if (this._panel === 'officer') this._drawOfficers(frame);
        else if (this._panel === 'skill') this._drawSkill(frame);
        if (offset) this._overlay.getChildByName('Panel')?.getChildByName('Clip')?.getComponent(ScrollView)?.scrollToOffset(new Vec2(Math.abs(offset.x), Math.abs(offset.y)));
    }

    private _panelSignature(): string {
        if (this._panel === 'status') return `status|${this._more}|${this._statusSignature()}`;
        if (this._panel === 'skill') return `skill|${this._skill?.title}|${this._skill?.body}`;
        if (this._panel === 'officer') return `officer|${JSON.stringify(this._officers().map((v) => [v.generalId, v.name, v.ready, v.cooldownRemaining, v.state, v.activeSkillName]))}`;
        return `${this._panel}|${this._autoOn()}|${this._hasHint()}`;
    }

    private _panelBox(frame: BattlePhoneFrame, rect: PhoneRect): Node {
        const box = this._node('Panel', this._overlay!, frame, rect);
        box.addComponent(BlockInputEvents);
        this._glass(box, frame, { x: 0, y: 0, w: rect.w, h: rect.h }, { x: 0, y: 0, w: rect.w, h: rect.h });
        return box;
    }

    private _hasHint(): boolean { return this._find(BattleScenePanel)?.hasGuideHint() === true; }

    private _autoOn(): boolean {
        return findNodeDeep(this._canvas, 'BtnAuto')?.getComponent(BattleButtonStyle)?.isActive() === true;
    }

    /** 選單鈕沿用原按鈕的點擊，行為完全相同 */
    private _press(name: string): void {
        const node = findNodeDeep(this._canvas, name);
        this._openPanel('none');
        node?.emit(Button.EventType.CLICK, node.getComponent(Button));
    }

    private _drawMenu(frame: BattlePhoneFrame): void {
        const { menuPanel: p, menuItems: m } = frame.layout;
        const box = this._panelBox(frame, p);
        const item = (name: string, rect: PhoneRect, icon: BattleButtonOptions['icon'], key: string, fallback: string, onClick: () => void, variant: BattleButtonOptions['variant'] = 'secondary'): BattleButtonStyle =>
            this._button(name, box, frame, rect, { variant, icon, iconLayout: 'top', captionKey: key, fontSize: 14, iconSize: 24 }, onClick, battleTr(key, fallback), p)
                .getComponent(BattleButtonStyle)!;
        const auto = this._autoOn();
        item('Skip', m.skip, 'speed', 'battle.hud.fn.skip', '跳過演出', () => { if (auto) this._press('BtnSkip'); }).setDisabled(!auto);
        item('Log', m.log, 'log', 'battle.hud.fn.log', '戰報', () => this._openPanel('log'));
        item('Setting', m.setting, 'settings', 'battle.hud.fn.settings', '設定', () => this._press('BtnSetting'));
        const hasHint = this._hasHint();
        item('Help', m.help, 'help', 'battle.phone.help', '說明', () => { if (hasHint) this._openPanel('help'); }).setDisabled(!hasHint);
        item('Exit', m.exit, 'exit', 'battle.hud.fn.exit', '退出', () => { this._openPanel('none'); this._find(BattleHUDComposite)?.requestExit(); }, 'danger');
    }

    /** 教學卡上只放下一則與收起，其餘動作集中在這裡 */
    private _drawHelp(frame: BattlePhoneFrame): void {
        const { menuPanel: p, menuItems: m } = frame.layout;
        const box = this._panelBox(frame, p);
        const item = (name: string, rect: PhoneRect, key: string, fallback: string, onClick: () => void): void => {
            this._button(name, box, frame, rect, { variant: 'secondary', captionKey: key, fontSize: 14 }, () => { this._openPanel('none'); onClick(); }, battleTr(key, fallback), p);
        };
        const guide = this._find(BattleScenePanel);
        item('Show', m.skip, 'battle.phone.help_show', '目前提示', () => guide?.expandGuide());
        item('Prev', m.log, 'battle.guide.prev', '上一則', () => { guide?.expandGuide(); services().event.emit('first-battle-guide-previous', undefined); });
        item('Skip', m.setting, 'battle.guide.skip', '跳過', () => services().event.emit('first-battle-guide-skip', undefined));
    }

    /** 「更多」頁沒顯示的即時數值不列入比對，打仗中不會一直重畫、把捲到的位置洗掉 */
    private _statusSignature(): string {
        const view = this._statusView();
        return JSON.stringify(this._more ? { ...view, city: null, foe: null, line: '' } : view);
    }

    private _statusView(): BattleStatusView {
        const s = this._find(BattleHUDComposite)?.phoneSummary();
        const battle = services().battle;
        const foe = this._host!.enemyCommander();
        const intent = this._host!.intent();
        return {
            header: [s?.stage, s?.env, s?.turn].filter(Boolean).join('　'),
            rules: {
                turn: battle.getSnapshot().turn, limit: battle.getTurnLimit(), outcome: battle.getTurnLimitOutcome(),
                campCapture: this._host!.campCapture(), hasFoeGeneral: foe !== null,
            },
            city: { hp: Math.round(s?.enemy.hp ?? 0), max: s?.enemy.max ?? 0 },
            foe: foe ? { generalId: foe.generalId, percent: this._pct(foe.hpRatio) } : null,
            goals: this._host!.featGoals(),
            // 一句話是誰推的就放誰的臉（主將智力較高時是主將）；沒派軍師整段不顯示
            strategist: this._advisorOf(intent.signer),
            line: intent.short,
            details: [this._find(StrategistHudComposite)?.summaryText ?? '', intent.full],
            intel: this._host!.intel(),
        };
    }

    private _advisorOf(signer: { generalId: string; name: string; int: number } | undefined): BattleStatusView['strategist'] {
        const staff = this._host!.strategist();
        return staff && signer ? signer : staff;
    }

    private _drawStatus(frame: BattlePhoneFrame): void {
        const from = frame.layout.buttons.status!;
        drawBattleStatusPanel({
            frame,
            top: from.y + from.h + 8,
            left: from.x,
            box: (rect) => {
                const box = this._panelBox(frame, rect);
                this._backing(box, frame, rect);
                return box;
            },
            child: (parent, name) => this._child(parent, name),
            text: (parent, name, r, within, px, color, align) => this._text(parent, name, frame, r, within, px, color, align),
            bar: (node, r, color) => this._bar(this._pen(node), frame, r, { x: 0, y: 0, w: r.w, h: r.h }, 1, color, false),
            button: (name, parent, r, caption, onTap) => this._button(name, parent, frame, r, { variant: 'secondary', fontSize: 15 }, onTap, caption),
            turnPage: (more) => { this._more = more; this._panelSig = ''; this._drawPanel(frame); },
        }, this._statusView(), this._more);
    }

    /** 字多又蓋在血條與按鈕上：玻璃和字之間墊共用深藍資訊板。一層透明度約八成，底下的字仍看得到，所以疊兩層 */
    private _backing(box: Node, frame: BattlePhoneFrame, rect: PhoneRect): void {
        const u = frame.unitsPerPx;
        for (const name of ['Back', 'Back2']) {
            const back = this._child(box, name);
            back.setSiblingIndex(1);
            (back.getComponent(UITransform) ?? back.addComponent(UITransform)).setContentSize(rect.w * u, rect.h * u);
            MaterialPlate.attach(back, { kind: 'info', material: 'titan' });
        }
    }

    private _showUltimateHelp(): void {
        if (!activeBattlePhoneFrame()) return;
        void this._host?.ultimateHelp().then((help) => {
            if (!help || !this.isValid || !this._host || !activeBattlePhoneFrame()) return;
            this._skill = help;
            this._openPanel('skill');
        }).catch(() => undefined);
    }

    private _drawSkill(frame: BattlePhoneFrame): void {
        if (this._skill) this._drawTextPanel(frame, `${this._skill.title}\n${this._skill.body}`);
    }

    /** 奧義說明：戰況鈕下方的文字面板，太長就縮字 */
    private _drawTextPanel(frame: BattlePhoneFrame, content: string): void {
        const from = frame.layout.buttons.status!;
        const u = frame.unitsPerPx;
        const top = from.y + from.h + 8;
        const w = Math.min(320, frame.width / u - from.x * 2);
        const maxText = frame.height / u - top - 12 - 20;
        const box = this._panelBox(frame, { x: from.x, y: top, w, h: 40 });
        const label = this._text(box, 'Body', frame, { x: 12, y: 10, w: w - 24, h: 22 }, { x: 0, y: 0, w, h: 40 }, 16, IVORY, 'left');
        label.enableWrapText = true;
        label.verticalAlign = Label.VerticalAlign.TOP;
        label.lineHeight = Math.round(22 * u);
        label.overflow = Label.Overflow.RESIZE_HEIGHT;
        label.string = content;
        label.updateRenderData(true);
        const tf = label.node.getComponent(UITransform)!;
        let textH = tf.height / u;
        if (textH > maxText) {
            textH = maxText;
            label.overflow = Label.Overflow.SHRINK;
            tf.setContentSize((w - 24) * u, textH * u);
        }
        const rect: PhoneRect = { x: from.x, y: top, w, h: textH + 20 };
        this._node('Panel', this._overlay!, frame, rect);
        label.node.setPosition(0, 0, 0);
        const local = { x: 0, y: 0, w: rect.w, h: rect.h };
        this._glass(box, frame, local, local);
        this._backing(box, frame, rect);
    }

    private _drawOfficers(frame: BattlePhoneFrame): void {
        const l = frame.layout;
        const p = l.officerPanel;
        const box = this._panelBox(frame, p);
        const row = this._find(BattleSupportRowComposite);
        const local = (r: PhoneRect): PhoneRect => ({ x: r.x - p.x, y: r.y - p.y, w: r.w, h: r.h });
        this._officers().slice(0, l.officerFaces.length).forEach((v, i) => {
            const faceRect = l.officerFaces[i];
            const castRect = l.officerCasts[i];
            const canCast = v.ready && !!v.activeSkillName && v.state !== 'disabled';
            const face = this._node(`Face${i}`, box, frame, faceRect, p);
            this._face(face, frame, faceRect.w, v.generalId!, canCast);
            face.addComponent(Button).transition = Button.Transition.NONE;
            face.on(Button.EventType.CLICK, () => this._later(() => { this._openPanel('none'); row?.openCard(v.role); }), this);
            const nameY = faceRect.y + faceRect.h + 1;
            this._text(box, `Name${i}`, frame, local({ x: castRect.x, y: nameY, w: castRect.w, h: Math.max(14, castRect.y - nameY - 1) }), p, 13, IVORY).string = v.name;
            if (canCast) {
                this._button(`Cast${i}`, box, frame, castRect, { variant: 'gold', captionKey: 'battle.support.card.activate', fontSize: 16 },
                    () => { this._openPanel('none'); row?.onActivate?.(v.role); }, battleTr('battle.support.card.activate', '發動'), p);
                return;
            }
            const note = v.state === 'disabled' ? battleTr('battle.support.badge.disabled', '失能')
                : !v.activeSkillName ? battleTr('battle.phone.no_skill', '無主動技')
                    : battleTr('battle.support.cooldownRemain', '還剩 {0} 回合', v.cooldownRemaining ?? 0);
            this._text(box, `Note${i}`, frame, local(castRect), p, 12, MUTED).string = note;
        });
        const close = this._button('Close', box, frame, l.officerClose, { variant: 'secondary' }, () => this._openPanel('none'), undefined, p);
        // 字型沒有叉號字元，直接畫
        const mark = this._pen(this._child(close, 'Mark'));
        const a = 8 * frame.unitsPerPx;
        mark.lineWidth = 2 * frame.unitsPerPx;
        mark.strokeColor = IVORY;
        mark.moveTo(-a, -a);
        mark.lineTo(a, a);
        mark.moveTo(-a, a);
        mark.lineTo(a, -a);
        mark.stroke();
    }

    // ── 戰報 ─────────────────────────────────────────────────

    /** 戰報面板借用原節點，放大後擺在戰場中間 */
    private _placeLog(frame: BattlePhoneFrame): void {
        const log = this._find(BattleLogComposite);
        const host = log?.node;
        let node: Node | null = null;
        // 掛載節點與面板同名，要從子節點開始找
        for (const child of host?.children ?? []) node ??= findNodeDeep(child, 'BattleLogPanel');
        const tf = node?.getComponent(UITransform);
        if (!node || !tf || !(tf.width > 0) || !(tf.height > 0)) return;
        if (!this._logBase) this._logBase = { node, scale: node.scale.clone() };
        const u = frame.unitsPerPx;
        const b = frame.layout.board;
        const top = Math.max(b.y, frame.layout.bars.y + frame.layout.bars.h + 8);
        const areaH = b.y + b.h - 12 - top;
        const maxWidth = b.w * (frame.layout.orientation === 'portrait' ? 0.9 : 0.6);
        const fit = phoneLogFit(u, maxWidth, areaH, tf.width, log!.logFontSize);
        log!.setPhonePanelHeight(fit.panelHeight);
        const k = fit.scale;
        void PremiumGlassPanel.skinOwnSprite(node);
        const header = node.getChildByName('Header');
        if (header) void PremiumGlassPanel.skinOwnSprite(header);
        node.setScale(k, k, 1);
        const w = (tf.width * k) / u;
        const h = (tf.height * k) / u;
        moveToPhoneRect(node, frame, { x: b.x + (b.w - w) / 2, y: top + (areaH - h) / 2, w, h }, this._canvas);
    }

    private _restoreLog(): void {
        const base = this._logBase;
        this._logBase = null;
        if (!base?.node.isValid) return;
        base.node.setScale(base.scale);
        this._find(BattleLogComposite)?.setPhonePanelHeight(0);
        const widget = base.node.getComponent(Widget);
        if (widget) { widget.enabled = true; widget.updateAlignment(); }
    }

    // ── 建構小工具（矩形單位皆為手機 px）─────────────────────

    private _root(name: string, above: Node | null): Node {
        const node = this._child(this._canvas, name);
        const size = this._canvas.getComponent(UITransform)!;
        node.getComponent(UITransform)!.setContentSize(size.width, size.height);
        node.setPosition(size.width * (0.5 - size.anchorX), size.height * (0.5 - size.anchorY), 0);
        if (above?.parent === this._canvas) node.setSiblingIndex(above.getSiblingIndex() + 1);
        return node;
    }

    /** 同名且還活著的就沿用 */
    private _child(parent: Node, name: string): Node {
        const old = parent.children.find((c) => c.name === name && c.isValid);
        if (old) return old;
        const node = new Node(name);
        node.layer = parent.layer;
        parent.addChild(node);
        node.addComponent(UITransform);
        return node;
    }

    private _node(name: string, parent: Node, frame: BattlePhoneFrame, r: PhoneRect, within?: PhoneRect): Node {
        const node = this._child(parent, name);
        const c = phoneRectToCanvas(frame, r);
        const o = within ? phoneRectToCanvas(frame, within) : { x: 0, y: 0 };
        node.getComponent(UITransform)!.setContentSize(c.w, c.h);
        node.setPosition(c.x - o.x, c.y - o.y, 0);
        return node;
    }

    /** 取得清空過的畫筆 */
    private _pen(node: Node): Graphics {
        const g = node.getComponent(Graphics) ?? node.addComponent(Graphics);
        g.clear();
        return g;
    }

    private _button(name: string, parent: Node, frame: BattlePhoneFrame, r: PhoneRect, opts: BattleButtonOptions, onClick: () => void, caption?: string, within?: PhoneRect): Node {
        const node = this._node(name, parent, frame, r, within);
        const u = frame.unitsPerPx;
        node.addComponent(Button).transition = Button.Transition.NONE;
        const style = BattleButtonStyle.attach(node, { bold: true, ...opts, fontSize: Math.round((opts.fontSize ?? 13) * u), iconSize: Math.round((opts.iconSize ?? 22) * u) });
        // 退出保留警示紅；其餘換元件底板
        if (opts.variant !== 'danger') style.setPremiumSkin(opts.variant === 'gold' ? 'primary' : 'glass');
        // 新字串還沒進語系檔時，樣式元件會寫出鍵名，這裡補上後備文字
        const label = style.getLabel();
        if (label && caption) label.string = caption;
        node.on(Button.EventType.CLICK, () => this._later(onClick), this);
        return node;
    }

    /** 武將頭像一律用共用頭像框（框色看稀有度、角落數字看將階）；可發動時框外多一圈金光 */
    private _face(node: Node, frame: BattlePhoneFrame, sizePx: number, generalId: string, ready: boolean): void {
        const u = frame.unitsPerPx;
        const d = (sizePx - 8) * u;
        let avatar = this._frames.get(node);
        if (!avatar) this._frames.set(node, avatar = new AvatarFrame(node, d));
        avatar.resize(d);
        const look = this._host!.generalLook?.(generalId) ?? null;
        avatar.render({ generalId, rarityTier: look?.rarityTier, level: look?.rank, gender: look?.gender, name: null, nameOverlay: false });
        const ring = this._pen(this._child(node, 'FaceRing'));
        if (!ready) return;
        ring.lineWidth = 3 * u;
        ring.strokeColor = new Color(255, 226, 130, 170);
        ring.circle(0, 0, d / 2 + 4 * u);
        ring.stroke();
    }

    /** r 以 within 左上角為原點 */
    private _text(parent: Node, name: string, frame: BattlePhoneFrame, r: PhoneRect, within: PhoneRect, px: number, color: Color, align: 'left' | 'center' | 'right' = 'center'): Label {
        const node = this._child(parent, name);
        const u = frame.unitsPerPx;
        let label = node.getComponent(Label);
        if (!label) {
            label = node.addComponent(Label);
            const font = services().i18n.getFont('body');
            if (font) label.font = font;
            label.isBold = true;
            label.overflow = Label.Overflow.SHRINK;
            label.enableWrapText = false;
            label.verticalAlign = Label.VerticalAlign.CENTER;
            label.enableOutline = true;
            label.outlineColor = new Color(0, 0, 0, 200);
            label.outlineWidth = 2;
            // 進動態圖集才能和同層文字合批（外框模式已先設好）
            setCacheModeDeferred(label, Label.CacheMode.BITMAP);
        }
        label.horizontalAlign = align === 'left' ? Label.HorizontalAlign.LEFT : align === 'right' ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.CENTER;
        label.fontSize = Math.round(px * u);
        label.lineHeight = Math.round((px + 3) * u);
        label.color = color;
        node.getComponent(UITransform)!.setContentSize(r.w * u, r.h * u);
        node.setPosition((r.x + r.w / 2 - within.w / 2) * u, (within.h / 2 - r.y - r.h / 2) * u, 0);
        return label;
    }

    /** 元件的輕透底板，墊在 parent 所有內容之下；r 以 within 左上角為原點 */
    private _glass(parent: Node, frame: BattlePhoneFrame, r: PhoneRect, within: PhoneRect): void {
        const u = frame.unitsPerPx;
        const node = this._child(parent, 'Glass');
        node.setSiblingIndex(0);
        node.setPosition((r.x + r.w / 2 - within.w / 2) * u, (within.h / 2 - r.y - r.h / 2) * u, 0);
        PremiumGlassPanel.attach(node, { width: r.w * u, height: r.h * u });
    }

    private _bar(g: Graphics, frame: BattlePhoneFrame, box: PhoneRect, r: PhoneRect, ratio: number, color: Color, fromRight: boolean): void {
        const u = frame.unitsPerPx;
        const x = (r.x - box.w / 2) * u;
        const y = (box.h / 2 - r.y - r.h) * u;
        const w = r.w * u;
        const h = r.h * u;
        g.fillColor = BAR_TRACK;
        g.roundRect(x, y, w, h, h / 2);
        g.fill();
        const fill = w * Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
        if (fill < 1) return;
        g.fillColor = color;
        g.roundRect(fromRight ? x + w - fill : x, y, fill, h, Math.min(h / 2, fill / 2));
        g.fill();
    }
}
