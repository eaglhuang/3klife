// @spec-source → 手機戰場版面規格-1222「直拿鏡頭與拖曳」
/**
 * PhonePortraitBoard — 手機直拿時的戰場鏡頭：把戰場限制在中間一塊、左右拖曳、自動看向行動位置。
 *
 * 只在 activeBattlePhoneFrame() 是直拿版面時作用；轉回橫拿就把鏡頭與底圖還原成原本的版面。
 * 換算全在 core/systems/BattlePhoneBoardView，這裡只接輸入與套用到 Main Camera、SceneBackground。
 * 移動用真實時鐘算，倍率只取玩家選的加速，不受戰場暫停影響。
 *
 * Unity 對照：掛在 Canvas 的鏡頭控制器，改 Camera.rect 而不移動相機本體。
 */
import { _decorator, Camera, Component, EventMouse, EventTouch, input, Input, Node, Rect, Vec3 } from 'cc';
import { battleTimeScale, isEnemyTurnPlaybackActive } from '../../core/systems/BattleTimeScale';
import {
  clampPhonePan, PHONE_CAMERA_MOVE_SEC, PHONE_EDGE_DELAY_SEC, PhoneCameraFollow, phoneBoardGeometry, phoneBoardTransform,
  findClashCells, phoneCameraEase, phoneEdgeScrollSpeed, phonePanToShow, phonePanToShowAll, type ClashUnit, type PhoneBoardExtent, type PhoneBoardGeometry,
} from '../../core/systems/BattlePhoneBoardView';
import { activeBattlePhoneFrame, isBattlePhoneOverlayOpen, watchBattlePhoneFrame, type BattlePhoneFrame } from '../../ui/core/BattlePhoneFrame';
import { setBoardFocusSink, setBoardPanning } from '../shared/BattleBoardFocus';
import { beginPortraitPan, endPortraitPan, PORTRAIT_PAN_IDLE, stepPortraitPan, type PortraitPanGesture } from '../shared/PortraitBattleCamera';
import { services } from '../../core/managers/ServiceLoader';
import { UI_EVENTS } from '../../ui/core/UIEvents';
import type { BoardRenderer } from './BoardRenderer';
import { isPointOnUi } from './PortraitBattlePan';
import type { SceneBackground } from './SceneBackground';

const { ccclass } = _decorator;

/** 完整戰場畫面的長寬比；底圖就是照這個比例畫的 */
const IMAGE_ASPECT = 16 / 9;
/** 自動移動後至少停這麼久才會再移，避免來回晃 */
const HOLD_SEC = 0.35;

export interface PhonePortraitBoardHost {
  camera(): Camera | null;
  board(): BoardRenderer | null;
  background(): SceneBackground | null;
  /** 雙方行動結算、演出中 */
  acting(): boolean;
  dragging(): boolean;
  /** 目前回合數與場上部隊：回合結束後把鏡頭帶到交戰處用 */
  field(): { turn: number; units: ClashUnit[] } | null;
  /** 版面換了：取消手上的兵卡 */
  cancelDrag(): void;
  /** 鏡頭移動後重算手指底下的格子（螢幕座標） */
  hover(x: number, y: number): void;
  /** 離開直拿：還原橫拿的棋盤與底圖 */
  restore(): Promise<unknown>;
}

@ccclass('PhonePortraitBoard')
export class PhonePortraitBoard extends Component {
  private host: PhonePortraitBoardHost | null = null;
  private frame: BattlePhoneFrame | null = null;
  private geo: PhoneBoardGeometry | null = null;
  private pan = 0;
  private unwatch: (() => void) | null = null;
  private unselect: (() => void) | null = null;
  private gesture: PortraitPanGesture = PORTRAIT_PAN_IDLE;
  private readonly follow = new PhoneCameraFollow();
  private move: { from: number; to: number; at: number; sec: number } | null = null;
  private holdUntil = 0;
  private enemySegment = false;
  /** 上次把鏡頭帶到交戰處時的回合；同一回合內部署的演出結束不再帶走鏡頭 */
  private settledTurn = 0;
  private wasDragging = false;
  private drag: { x: number; y: number; px: number; py: number; edgeSince: number } | null = null;
  private lastAt = 0;
  private readonly screenPoint = new Vec3();

  public static mount(canvas: Node, host: PhonePortraitBoardHost): PhonePortraitBoard {
    const view = canvas.getComponent(PhonePortraitBoard) ?? canvas.addComponent(PhonePortraitBoard);
    view.dispose();
    view.host = host;
    view.unwatch = watchBattlePhoneFrame((changed) => { if (changed) view.onFrameChanged(); });
    setBoardFocusSink((lane, depth) => view.focus(lane, depth));
    // 點選兵卡就是要部署：鏡頭回到我方部署格
    view.unselect = services().event.on(UI_EVENTS.CardSelected, () => { if (!view.atHome) view.goHome(); });
    for (const [type, fn] of view.listeners) input.on(type as typeof Input.EventType.TOUCH_START, fn, view);
    view.enter();
    return view;
  }

  public dispose(): void {
    this.unwatch?.();
    this.unwatch = null;
    this.unselect?.();
    this.unselect = null;
    if (this.host) {
      setBoardFocusSink(null);
      setBoardPanning(false);
      for (const [type, fn] of this.listeners) input.off(type as typeof Input.EventType.TOUCH_START, fn, this);
    }
    this.host = null;
    this.frame = this.geo = this.move = this.drag = null;
  }

  protected onDestroy(): void { this.dispose(); }

  /** 已停在開局位置（或不在直拿）：「回到我方」鈕要變暗 */
  public get atHome(): boolean {
    if (!this.geo) return true;
    return Math.abs((this.move?.to ?? this.pan) - this.geo.home) < 1;
  }

  public goHome(): void {
    if (!this.geo) return;
    this.follow.userMoved();
    this.moveTo(this.geo.home, 1);
  }

  /** 兵卡拖曳中的手指位置（螢幕座標）；結束拖曳時給 null */
  public onDragPoint(point: { x: number; y: number } | null): void {
    const camera = this.host?.camera()?.camera;
    if (!point || !this.geo || !camera) { this.drag = null; return; }
    const px = (point.x / camera.window.width) * this.geo.screenW;
    const py = (1 - point.y / camera.window.height) * this.geo.screenH;
    this.drag = { x: point.x, y: point.y, px, py, edgeSince: this.drag?.edgeSince ?? 0 };
  }

  // ── 版面 ─────────────────────────────────────────────

  private onFrameChanged(): void {
    this.host?.cancelDrag();
    this.stopGesture();
    this.enter();
  }

  /** 依目前版面進入或離開直拿鏡頭 */
  private enter(): void {
    const host = this.host;
    if (!host) return;
    const frame = activeBattlePhoneFrame();
    const was = this.geo !== null;
    this.move = null;
    this.drag = null;
    if (frame?.layout.orientation !== 'portrait') {
      this.frame = this.geo = null;
      if (!was) return;
      // 還原要等資料檔；等的時候又轉回直拿，就以直拿為準
      void host.restore().then(() => { if (this.isValid && this.geo) this.apply(); });
      return;
    }
    const w = frame.width / frame.unitsPerPx;
    const h = frame.height / frame.unitsPerPx;
    const extent = this.measure(w, h);
    this.frame = frame;
    this.geo = extent ? phoneBoardGeometry(extent, w, h, frame.layout.board) : null;
    if (!this.geo) return;
    this.pan = this.geo.home;
    this.apply();
  }

  /** 用 16:9 的視口量棋盤四角在完整畫面上的位置 */
  private measure(w: number, h: number): PhoneBoardExtent | null {
    const cam = this.host?.camera();
    const board = this.host?.board();
    if (!cam || !board) return null;
    const vh = w / IMAGE_ASPECT / h;
    cam.rect = new Rect(0, 0, 1, vh);
    cam.camera.update(true);
    const winW = cam.camera.window.width;
    const winH = cam.camera.window.height * vh;
    if (!(winW > 0) || !(winH > 0)) return null;
    const half = board.cellSize / 2;
    const e: PhoneBoardExtent = { top: Infinity, bottom: -Infinity, deployLeft: Infinity, deployRight: -Infinity };
    const corner = new Vec3();
    for (const lane of [0, board.cols - 1]) {
      for (const depth of [0, board.rows - 1]) {
        const c = board.getCellWorldPosition(lane, depth);
        for (const dx of [-half, half]) {
          for (const dz of [-half, half]) {
            corner.set(c.x + dx, c.y, c.z + dz);
            cam.worldToScreen(corner, this.screenPoint);
            const nx = this.screenPoint.x / winW;
            const ny = 1 - this.screenPoint.y / winH;
            e.top = Math.min(e.top, ny);
            e.bottom = Math.max(e.bottom, ny);
            if (depth !== 0) continue;
            e.deployLeft = Math.min(e.deployLeft, nx);
            e.deployRight = Math.max(e.deployRight, nx);
          }
        }
      }
    }
    return [e.top, e.bottom, e.deployLeft, e.deployRight].every((n) => Number.isFinite(n)) ? e : null;
  }

  private apply(): void {
    const cam = this.host?.camera();
    if (!cam || !this.geo) return;
    const t = phoneBoardTransform(this.geo, this.pan);
    cam.rect = new Rect(t.viewport.x, t.viewport.y, t.viewport.width, t.viewport.height);
    cam.camera.update(true);
    this.host?.background()?.applyBoardView(t);
  }

  private setPan(pan: number): boolean {
    if (!this.geo) return false;
    const next = clampPhonePan(this.geo, pan);
    if (Math.abs(next - this.pan) < 0.01) return false;
    this.pan = next;
    this.apply();
    return true;
  }

  // ── 自動移動 ─────────────────────────────────────────

  private moveTo(pan: number, speed: number): void {
    if (!this.geo) return;
    const to = clampPhonePan(this.geo, pan);
    if (Math.abs(to - this.pan) < 1) { this.move = null; return; }
    this.move = { from: this.pan, to, at: Date.now(), sec: PHONE_CAMERA_MOVE_SEC / Math.max(0.5, speed) };
  }

  /** 這一格有行動：在畫面外才移過去 */
  private focus(lane: number, depth: number): void {
    const geo = this.geo;
    const cam = this.host?.camera();
    if (!geo || !cam || this.move || this.gesture.phase !== 'idle' || Date.now() < this.holdUntil) return;
    this.syncPhase();
    const nx = this.cellNx(lane, depth);
    const target = nx === null ? null : phonePanToShow(geo, this.pan, nx);
    if (target === null || !this.follow.take(lane, this.pan)) return;
    const speed = battleTimeScale();
    this.moveTo(target, speed);
    this.holdUntil = Date.now() + ((PHONE_CAMERA_MOVE_SEC + HOLD_SEC) * 1000) / Math.max(0.5, speed);
  }

  private syncPhase(): void {
    const enemy = isEnemyTurnPlaybackActive();
    const ended = this.follow.phase(this.host?.acting() === true, enemy !== this.enemySegment);
    this.enemySegment = enemy;
    if (!ended || this.gesture.phase === 'panning') return;
    const to = this.clashPan() ?? ended.back;
    if (to !== null) this.moveTo(to, battleTimeScale());
  }

  /** 這一格在完整戰場畫面上的水平位置（0～1） */
  private cellNx(lane: number, depth: number): number | null {
    const geo = this.geo;
    const cam = this.host?.camera();
    const world = geo ? this.host?.board()?.getCellWorldPosition(lane, depth) : null;
    if (!geo || !cam || !world) return null;
    cam.worldToScreen(world, this.screenPoint);
    return ((this.screenPoint.x / cam.camera.window.width) * geo.screenW - this.pan) / geo.imageW;
  }

  /** 換回合後停在交戰處，玩家才看得到敵軍；同一回合只帶一次，沒有敵軍時回 null */
  private clashPan(): number | null {
    const field = this.host?.field();
    if (!field || field.turn <= 1 || field.turn === this.settledTurn || !this.geo) return null;
    const cells = findClashCells(field.units);
    if (!cells) return null;
    this.settledTurn = field.turn;
    const nxs: number[] = [];
    for (const c of cells) { const nx = this.cellNx(c.lane, c.depth); if (nx !== null) nxs.push(nx); }
    return phonePanToShowAll(this.geo, this.pan, nxs) ?? this.pan;
  }

  /** 開始拖兵卡就回到部署格，不必先按「回到我方」 */
  private syncDeployDrag(): void {
    const dragging = this.host?.dragging() === true;
    if (dragging && !this.wasDragging && !this.atHome) this.goHome();
    this.wasDragging = dragging;
  }

  protected update(): void {
    const now = Date.now();
    const dt = Math.min(0.1, Math.max(0, (now - this.lastAt) / 1000));
    this.lastAt = now;
    if (!this.geo) return;
    this.syncPhase();
    this.syncDeployDrag();
    const move = this.move;
    if (move) {
      const t = (now - move.at) / 1000 / move.sec;
      this.setPan(move.from + (move.to - move.from) * phoneCameraEase(t));
      if (t >= 1) this.move = null;
      if (this.drag) this.host?.hover(this.drag.x, this.drag.y);
    }
    this.edgeScroll(now, dt);
  }

  private edgeScroll(now: number, dt: number): void {
    const drag = this.drag;
    if (!drag || !this.frame) return;
    if (!this.host?.dragging()) { this.drag = null; return; }
    const speed = phoneEdgeScrollSpeed(this.frame.layout.board, drag.px, drag.py);
    if (speed === 0) { drag.edgeSince = 0; return; }
    if (drag.edgeSince === 0) { drag.edgeSince = now; return; }
    if (now - drag.edgeSince < PHONE_EDGE_DELAY_SEC * 1000) return;
    this.move = null;
    if (!this.setPan(this.pan + speed * dt)) return;
    this.follow.userMoved();
    this.host.hover(drag.x, drag.y);
  }

  // ── 手勢 ─────────────────────────────────────────────

  private readonly listeners: ReadonlyArray<[Input.EventType, (ev: EventTouch) => void]> = [
    [Input.EventType.TOUCH_START, this.onStart], [Input.EventType.TOUCH_MOVE, this.onMove],
    [Input.EventType.TOUCH_END, this.onEnd], [Input.EventType.TOUCH_CANCEL, this.onEnd],
    [Input.EventType.MOUSE_DOWN, this.onStart], [Input.EventType.MOUSE_MOVE, this.onMove], [Input.EventType.MOUSE_UP, this.onEnd],
  ];

  /** 從格子上開始拖也算；按在介面上、面板開著、正在拖兵卡時不動 */
  private onStart(ev: EventTouch | EventMouse): void {
    const frame = this.frame;
    if (!frame || !this.geo || isBattlePhoneOverlayOpen() || this.host?.dragging()) return;
    const ui = ev.getUILocation();
    const x = ui.x / frame.unitsPerPx;
    const y = (frame.height - ui.y) / frame.unitsPerPx;
    const b = frame.layout.board;
    const free = y >= b.y && y <= b.y + b.h && !isPointOnUi(this.node, ui.x, ui.y, []);
    this.gesture = beginPortraitPan(x, y, free, false);
  }

  private onMove(ev: EventTouch | EventMouse): void {
    if (this.gesture.phase === 'idle' || !this.frame) return;
    if (this.host?.dragging()) { this.stopGesture(); return; }
    const ui = ev.getUILocation();
    const r = stepPortraitPan(this.gesture, ui.x / this.frame.unitsPerPx, (this.frame.height - ui.y) / this.frame.unitsPerPx);
    this.gesture = r.gesture;
    if (r.gesture.phase !== 'panning') return;
    setBoardPanning(true);
    this.move = null;
    this.follow.userMoved();
    if (r.deltaX !== 0) this.setPan(this.pan + r.deltaX);
  }

  private onEnd(): void { this.stopGesture(); }

  /** 同一次放手還有別的監聽要判斷「是不是點格子」，旗標晚一點才放開（含觸控後補發的滑鼠事件） */
  private stopGesture(): void {
    const panned = this.gesture.phase === 'panning';
    this.gesture = endPortraitPan(this.gesture);
    if (panned) setTimeout(() => { if (this.gesture.phase !== 'panning') setBoardPanning(false); }, 60);
  }
}
