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
import { _decorator, Camera, Component, EventMouse, EventTouch, input, Input, Node, Rect, UITransform, Vec3, view } from 'cc';
import { battleTimeScale, isEnemyTurnPlaybackActive } from '../../core/systems/BattleTimeScale';
import { NO_ZOOM, zoomNode, zoomRect, type ScreenZoom } from '../shared/DuelStaging';
import { PINCH_ZOOM_ENABLED, atPinchZoomMin, centeredZoom, clampZoomToBoard, isNoZoom, midpointFraction, pinchScaleFor, pinchZoomAt, pinchZoomMin } from '../shared/BattlePinchZoom';
import { loadBattleControlPrefs, onWholeBoardChanged } from '../../core/systems/BattleSettingsView';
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

/** 兩指距離（螢幕座標）；開方放在 views 層，戰鬥邏輯（battle/ 去掉 views/）不准用 Math.sqrt */
export function touchDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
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
  /** 雙指縮放：相對於直拿鏡頭的螢幕比例變換（NO_ZOOM＝預設大小） */
  private zoom: ScreenZoom = NO_ZOOM;
  /** 全棋盤外框的左右、中心高度（底圖比例座標，量測時記下）：整盤下限與置中用 */
  private fullL = 0;
  private fullR = 0;
  private midNy = 0;
  private unwhole: (() => void) | null = null;
  private readonly touches = new Map<number, { x: number; y: number }>();
  private pinch: { dist: number; scale: number } | null = null;
  /** 覆蓋層（單位血條、飄字）的預設位置與倍率，縮放時以此為底 */
  private overlayBase: { x: number; y: number; scale: number } | null = null;

  public static mount(canvas: Node, host: PhonePortraitBoardHost): PhonePortraitBoard {
    const view = canvas.getComponent(PhonePortraitBoard) ?? canvas.addComponent(PhonePortraitBoard);
    view.dispose();
    view.host = host;
    view.unwatch = watchBattlePhoneFrame((changed) => { if (changed) view.onFrameChanged(); });
    setBoardFocusSink((lane, depth) => view.focus(lane, depth));
    // 點選兵卡就是要部署：鏡頭回到我方部署格
    view.unselect = services().event.on(UI_EVENTS.CardSelected, () => { if (!view.atHome) view.goHome(); });
    view.unwhole = onWholeBoardChanged((on) => view.setWholeBoard(on));
    for (const [type, fn] of view.listeners) input.on(type as typeof Input.EventType.TOUCH_START, fn, view);
    view.enter();
    return view;
  }

  public dispose(): void {
    this.unwatch?.();
    this.unwatch = null;
    this.unselect?.();
    this.unselect = null;
    this.unwhole?.();
    this.unwhole = null;
    if (this.host) {
      setBoardFocusSink(null);
      setBoardPanning(false);
      for (const [type, fn] of this.listeners) input.off(type as typeof Input.EventType.TOUCH_START, fn, this);
    }
    this.host = null;
    this.frame = this.geo = this.move = this.drag = null;
    this.pinch = null;
    this.touches.clear();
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
    // 縮放中要先還原成未縮放的螢幕比例（y 向上），邊緣捲動才會對到正確的格子
    const z = this.zoom;
    const px = ((point.x / camera.window.width - z.tx) / z.s) * this.geo.screenW;
    const py = (1 - (point.y / camera.window.height - z.ty) / z.s) * this.geo.screenH;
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
    // 版面換了（或重進）就回到預設大小；手指表另外清掉，免得漏掉的抬起事件留下假的雙指
    this.zoom = NO_ZOOM;
    this.pinch = null;
    this.touches.clear();
    if (frame?.layout.orientation !== 'portrait') {
      this.frame = this.geo = null;
      host.background()?.setZoom(null);
      this.applyOverlay();
      if (!was) return;
      // 還原要等資料檔；等的時候又轉回直拿，就以直拿為準
      void host.restore().then(() => { if (this.isValid && this.geo) this.apply(); });
      return;
    }
    const w = frame.width / frame.unitsPerPx;
    const h = frame.height / frame.unitsPerPx;
    const extent = this.measure(w, h);
    this.frame = frame;
    this.midNy = extent ? (extent.top + extent.bottom) / 2 : 0;
    this.geo = extent ? phoneBoardGeometry(extent, w, h, frame.layout.board) : null;
    if (!this.geo) return;
    this.pan = this.geo.home;
    // 看整盤開著：一進來就縮到整盤下限
    if (PINCH_ZOOM_ENABLED && loadBattleControlPrefs().wholeBoard) this.zoom = { s: pinchZoomMin(this.boardFrac()), tx: 0, ty: 0 };
    this.apply();
  }

  /** 看整盤開關：開＝縮到下限；關＝回到預設大小 */
  private setWholeBoard(on: boolean): void {
    if (!PINCH_ZOOM_ENABLED || !this.geo) return;
    this.zoom = on ? { s: pinchZoomMin(this.boardFrac()), tx: 0, ty: 0 } : NO_ZOOM;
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
    let fullL = Infinity;
    let fullR = -Infinity;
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
            fullL = Math.min(fullL, nx);
            fullR = Math.max(fullR, nx);
            if (depth !== 0) continue;
            e.deployLeft = Math.min(e.deployLeft, nx);
            e.deployRight = Math.max(e.deployRight, nx);
          }
        }
      }
    }
    this.fullL = fullL;
    this.fullR = fullR;
    return [e.top, e.bottom, e.deployLeft, e.deployRight, fullL, fullR].every((n) => Number.isFinite(n)) ? e : null;
  }

  private apply(): void {
    const cam = this.host?.camera();
    const geo = this.geo;
    if (!cam || !geo) return;
    const t = phoneBoardTransform(geo, this.pan);
    // 縮到整盤下限：棋盤中心固定在畫面正中，左右與上下不露空白（底圖重複／鏡射補滿）
    if (this.zoom.s < 1 - 1e-6 && atPinchZoomMin(this.zoom.s, this.boardFrac())) {
      const cx = (this.pan + ((this.fullL + this.fullR) / 2) * geo.imageW) / geo.screenW;
      const cy = 1 - (geo.imageTop + this.midNy * geo.imageH) / geo.screenH;
      this.zoom = centeredZoom(this.zoom.s, cx, cy);
    }
    if (!isNoZoom(this.zoom)) {
      this.zoom = clampZoomToBoard(this.zoom, (this.pan + ((this.fullL + this.fullR) / 2) * geo.imageW) / geo.screenW,
        1 - (geo.imageTop + this.midNy * geo.imageH) / geo.screenH);
    }
    const z = this.zoom;
    const zoomed = !isNoZoom(z);
    // 雙指縮放套在直拿視口上：單位、特效、格子都在同一台主相機裡，視口一起縮就一起變大小
    const vp = zoomed ? zoomRect(t.viewport, z) : t.viewport;
    cam.rect = new Rect(vp.x, vp.y, vp.width, vp.height);
    cam.camera.update(true);
    const bg = this.host?.background();
    bg?.setZoom(zoomed ? z : null);
    bg?.applyBoardView(t);
    this.applyOverlay();
  }

  /** 覆蓋層（UnitOverlayRoot：血條、飄字）跟著同一個縮放；HUD 不在這裡，不受影響 */
  private applyOverlay(): void {
    const node = this.node.getChildByName('UnitOverlayRoot');
    if (!node?.isValid) return;
    if (!this.overlayBase) this.overlayBase = { x: node.position.x, y: node.position.y, scale: node.scale.x };
    const base = this.overlayBase;
    const size = view.getVisibleSize();
    if (isNoZoom(this.zoom) || !(size.width > 0)) {
      node.setPosition(base.x, base.y, 0);
      node.setScale(base.scale, base.scale, 1);
      return;
    }
    const at = zoomNode(this.zoom, size.width, size.height);
    node.setPosition(at.x + at.scale * base.x, at.y + at.scale * base.y, 0);
    node.setScale(at.scale * base.scale, at.scale * base.scale, 1);
  }

  /** 全棋盤寬佔螢幕寬的比例（倍率 1 時），算雙指縮放與整盤下限用 */
  private boardFrac(): number {
    const geo = this.geo;
    return geo && geo.screenW > 0 ? (this.fullR - this.fullL) * geo.imageW / geo.screenW : 0;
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
    const z = this.zoom;
    const fx = (this.screenPoint.x / cam.camera.window.width - z.tx) / z.s;
    return (fx * geo.screenW - this.pan) / geo.imageW;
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
    [Input.EventType.TOUCH_START, this.onTouchStart], [Input.EventType.TOUCH_MOVE, this.onTouchMove],
    [Input.EventType.TOUCH_END, this.onTouchEnd], [Input.EventType.TOUCH_CANCEL, this.onTouchEnd],
    [Input.EventType.MOUSE_DOWN, this.onStart], [Input.EventType.MOUSE_MOVE, this.onMove], [Input.EventType.MOUSE_UP, this.onEnd],
  ];

  /** 觸控：第二指按下就改成雙指縮放；單指照舊走拖曳 */
  private onTouchStart(ev: EventTouch): void {
    if (!PINCH_ZOOM_ENABLED) { this.onStart(ev); return; }
    this.touches.set(ev.getID(), this.touchPoint(ev));
    if (this.touches.size >= 2) { this.beginPinch(); return; }
    this.onStart(ev);
  }

  private onTouchMove(ev: EventTouch): void {
    if (!PINCH_ZOOM_ENABLED) { this.onMove(ev); return; }
    const id = ev.getID();
    if (this.touches.has(id)) this.touches.set(id, this.touchPoint(ev));
    if (this.pinch) { this.stepPinch(); return; }
    this.onMove(ev);
  }

  private onTouchEnd(ev: EventTouch): void {
    if (!PINCH_ZOOM_ENABLED) { this.onEnd(); return; }
    this.touches.delete(ev.getID());
    if (this.pinch) {
      // 雙指放開一指後剩下的那指不接續拖曳，要等下一次按下
      if (this.touches.size < 2) this.endPinch();
      return;
    }
    this.onEnd();
  }

  private touchPoint(ev: EventTouch): { x: number; y: number } {
    const ui = ev.getUILocation();
    return { x: ui.x, y: ui.y };
  }

  /** 雙指開始：若正在拖兵卡或面板開著就不縮放（只取消單指拖曳） */
  private beginPinch(): void {
    this.stopGesture();
    const cam = this.host?.camera()?.camera;
    if (!this.geo || !cam || isBattlePhoneOverlayOpen() || this.host?.dragging()) return;
    const [a, b] = Array.from(this.touches.values());
    this.pinch = { dist: touchDistance(a, b), scale: this.zoom.s };
    setBoardPanning(true);
  }

  private stepPinch(): void {
    const p = this.pinch;
    if (!p || !this.geo || this.touches.size < 2) return;
    const [a, b] = Array.from(this.touches.values());
    // 錨點與觸點同用 UI 座標（可見尺寸），不混用實體像素
    const vis = view.getVisibleSize();
    const mid = midpointFraction(a, b, vis.width, vis.height);
    if (!mid) return;
    const next = pinchScaleFor(p.scale, p.dist, touchDistance(a, b), this.boardFrac());
    this.zoom = pinchZoomAt(this.zoom, mid, next);
    this.apply();
    if (this.drag) this.host?.hover(this.drag.x, this.drag.y);
  }

  private endPinch(): void {
    this.pinch = null;
    // 同一次放手還有別的監聽要判斷，旗標晚一點才放開（與單指拖曳相同）
    setTimeout(() => { if (!this.pinch && this.gesture.phase !== 'panning') setBoardPanning(false); }, 60);
  }

  /** 從格子上開始拖也算；按在介面上、面板開著、正在拖兵卡時不動 */
  private onStart(ev: EventTouch | EventMouse): void {
    const frame = this.frame;
    if (!frame || !this.geo || isBattlePhoneOverlayOpen() || this.host?.dragging() || this.pinch) return;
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
    if (panned) setTimeout(() => { if (!this.pinch && this.gesture.phase !== 'panning') setBoardPanning(false); }, 60);
  }
}
