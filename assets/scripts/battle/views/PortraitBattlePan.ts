// 直屏戰場攝影機平移（只動橫向、邊界夾限、放手無慣性）。
// 規則純計算在 shared/PortraitBattleCamera.ts；這裡只負責接觸控與套用到 Main Camera。
import { BlockInputEvents, Button, Camera, Color, EventMouse, EventTouch, Input, Label, Node, UITransform, Vec3, geometry, input, view } from 'cc';
import { SolidBackground } from '../../ui/components/SolidBackground';
import { beginPortraitPan, endPortraitPan, stepPortraitPan, portraitPanLimit, clampPortraitPan, PORTRAIT_PAN_IDLE, PortraitPanGesture } from '../shared/PortraitBattleCamera';

export interface PortraitPanHost {
  canvas: Node;
  camNode: Node;
  getCamera: () => Camera | null;
  /** 棋盤世界寬度（含格距） */
  boardWorldWidth: number;
  /** 額外不可平移起點（手牌列、部署區等）；回傳 true 表示該點不是空白棋盤 */
  isOccupiedAt: (x: number, y: number) => boolean;
}

export class PortraitBattlePan {
  private _gesture: PortraitPanGesture = PORTRAIT_PAN_IDLE;
  private _limit = 0;
  private _prevX = 0;
  private _prevY = 0;
  private _attached = false;

  constructor(private readonly host: PortraitPanHost) {}

  public attach(): void {
    if (this._attached) return;
    this._attached = true;
    this._recomputeLimit();
    input.on(Input.EventType.TOUCH_START, this._onStart, this);
    input.on(Input.EventType.TOUCH_MOVE, this._onMove, this);
    input.on(Input.EventType.TOUCH_END, this._onEnd, this);
    input.on(Input.EventType.TOUCH_CANCEL, this._onEnd, this);
    // 桌機瀏覽器的滑鼠拖曳也走同一套規則（手機用觸控）
    input.on(Input.EventType.MOUSE_DOWN, this._onStart, this);
    input.on(Input.EventType.MOUSE_MOVE, this._onMove, this);
    input.on(Input.EventType.MOUSE_UP, this._onEnd, this);
  }

  public detach(): void {
    if (!this._attached) return;
    this._attached = false;
    input.off(Input.EventType.TOUCH_START, this._onStart, this);
    input.off(Input.EventType.TOUCH_MOVE, this._onMove, this);
    input.off(Input.EventType.TOUCH_END, this._onEnd, this);
    input.off(Input.EventType.TOUCH_CANCEL, this._onEnd, this);
    input.off(Input.EventType.MOUSE_DOWN, this._onStart, this);
    input.off(Input.EventType.MOUSE_MOVE, this._onMove, this);
    input.off(Input.EventType.MOUSE_UP, this._onEnd, this);
  }

  /** 「回到我方」：攝影機移到我方部署區那一側的邊界（綠色可部署格在這一側） */
  public recenterToOwnSide(): void {
    this._recomputeLimit();
    this._setCameraX(this._limit);
  }

  private _onStart(ev: EventTouch | EventMouse): void {
    const loc = ev.getLocation();
    const blank = !this.host.isOccupiedAt(loc.x, loc.y);
    this._gesture = beginPortraitPan(loc.x, loc.y, blank, false);
    this._prevX = loc.x;
    this._prevY = loc.y;
  }

  private _onMove(ev: EventTouch | EventMouse): void {
    if (this._gesture.phase === 'idle') return;
    const loc = ev.getLocation();
    const r = stepPortraitPan(this._gesture, loc.x, loc.y);
    this._gesture = r.gesture;
    if (r.gesture.phase !== 'panning' || r.deltaX === 0) return;
    const cam = this.host.getCamera();
    if (!cam) return;
    // 以地面交點換算：手指右移 → 攝影機左移（世界跟著手指走）
    const before = this._groundX(cam, this._prevX, this._prevY);
    const after = this._groundX(cam, loc.x, loc.y);
    this._prevX = loc.x;
    this._prevY = loc.y;
    if (before === null || after === null) return;
    this._recomputeLimit();
    this._setCameraX(this.host.camNode.position.x - (after - before));
  }

  private _onEnd(): void {
    this._gesture = endPortraitPan(this._gesture);
  }

  private _setCameraX(x: number): void {
    const p = this.host.camNode.position;
    this.host.camNode.setPosition(clampPortraitPan(x, this._limit), p.y, p.z);
  }

  /** 視口寬（地面）＝ 右緣交點 − 左緣交點；超出棋盤寬的部分才能滑 */
  private _recomputeLimit(): void {
    const cam = this.host.getCamera();
    if (!cam) return;
    // screenPointToRay 吃的是實體像素（frame），不是設計座標
    const frame = view.getFrameSize();
    const l = this._groundX(cam, 0, frame.height / 2);
    const r = this._groundX(cam, frame.width, frame.height / 2);
    if (l === null || r === null) return;
    this._limit = portraitPanLimit(this.host.boardWorldWidth, Math.abs(r - l));
  }

  private _groundX(cam: Camera, sx: number, sy: number): number | null {
    const ray = new geometry.Ray();
    cam.screenPointToRay(sx, sy, ray);
    if (Math.abs(ray.d.y) < 0.0001) return null;
    const t = -ray.o.y / ray.d.y;
    if (t < 0) return null;
    const hit = new Vec3();
    Vec3.scaleAndAdd(hit, ray.o, ray.d, t);
    return hit.x;
  }
}

/** 判斷點是否落在可互動 UI（active 的 Button／BlockInputEvents）或指定區塊內 */
export function isPointOnUi(canvas: Node, x: number, y: number, extra: Node[]): boolean {
  const stack: Node[] = [canvas];
  while (stack.length > 0) {
    const n = stack.pop()!;
    if (!n.activeInHierarchy) continue;
    if (n.getComponent(Button) || n.getComponent(BlockInputEvents)) {
      const box = n.getComponent(UITransform)?.getBoundingBoxToWorld();
      if (box && x >= box.xMin && x <= box.xMax && y >= box.yMin && y <= box.yMax) return true;
    }
    for (const c of n.children) stack.push(c);
  }
  for (const n of extra) {
    if (!n?.activeInHierarchy) continue;
    const box = n.getComponent(UITransform)?.getBoundingBoxToWorld();
    if (box && x >= box.xMin && x <= box.xMax && y >= box.yMin && y <= box.yMax) return true;
  }
  return false;
}

/** 右下「回到我方」小鈕（不遮部署格；位置是設計座標的右下角） */
export function buildRecenterButton(canvas: Node, label: string, onClick: () => void): Node {
  const vis = view.getVisibleSize();
  const btn = new Node('PortraitRecenterBtn');
  btn.layer = canvas.layer;
  canvas.addChild(btn);
  // 放在鼓舞列正上方、靠右，不壓鼓舞列、出陣與結束回合
  btn.setPosition(vis.width / 2 - 130, -vis.height / 2 + 455, 0);
  const tf = btn.addComponent(UITransform);
  tf.setContentSize(170, 56);
  // 有底板的實體小鈕（SolidBackground 會畫出實色矩形，Sprite 沒有貼圖時不會顯示）
  btn.addComponent(SolidBackground).color = new Color(58, 44, 24, 235);
  const labelNode = new Node('Label');
  labelNode.layer = canvas.layer;
  btn.addChild(labelNode);
  const lbl = labelNode.addComponent(Label);
  lbl.string = label;
  lbl.fontSize = 22;
  lbl.color = new Color(255, 224, 136, 255);
  btn.addComponent(Button).node.on(Button.EventType.CLICK, onClick);
  return btn;
}
