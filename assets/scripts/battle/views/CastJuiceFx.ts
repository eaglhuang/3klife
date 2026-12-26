// @spec-source → 主戰場UI規格書.md (doc_ui_0001)；PROG-2-10317 放招與奧義張力（暗幕、命中大字）
/**
 * CastJuiceFx — 奧義暗幕與命中大字（View 層，純表現）。
 *
 * 只有兩個節點、整場各建一次、重複使用：
 *   - 暗幕：黑色矩形放在疊層最底（單位、血條、特效都在它上面），只壓暗背景與棋盤，角色保持明亮；用 UIOpacity 淡入淡出。
 *   - 大字：招式名「砰」地縮小定位後淡出；一個 Label 節點。
 * 閒置時兩個節點都 inactive，不佔繪製批次、不跑每幀邏輯。外觀與秒數都在 data/battle-juice.json 的 cast.ult。
 * 播放順序：奧義的立繪／漫畫分鏡（UltCutinDirector，戰場暫停）一定先播完才呼叫 playUlt，所以不會與立繪特寫互相蓋住。
 *
 * Unity 對照：像全螢幕 Volume 的 Vignette 權重曲線＋一個 TextMeshPro 的 Punch Scale 動畫。
 */
import { Color, Graphics, Label, Node, UIOpacity, UITransform, isValid, view } from 'cc';
import { getBattleJuice, sampleSlam, ultDimAlpha, ultDimTotalSec, type SlamSample } from '../shared/BattleJuice';
import { ultFlashAlphaAt } from '../shared/UltReleaseBeat';
import { decorativeFxEnabled, slamSampleTime } from '../shared/ReduceMotionGate';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';

const DIM_NODE = 'CastJuiceDim';
const SLAM_NODE = 'CastJuiceSlam';
const FLASH_NODE = 'CastJuiceFlash';

/** 播放統計（QA 與單元測試用，不影響畫面）。 */
export const castJuiceStats = { dim: 0, slam: 0, flash: 0 };
(globalThis as { __CAST_JUICE_FX__?: unknown }).__CAST_JUICE_FX__ = castJuiceStats;

export class CastJuiceFx {
  private dimNode: Node | null = null;
  private dimG: Graphics | null = null;
  private dimW = 0;
  private dimH = 0;
  private dimT = -1;
  private slamNode: Node | null = null;
  private slamLabel: Label | null = null;
  private slamOpacity: UIOpacity | null = null;
  private slamT = -1;
  private readonly slamSample: SlamSample = { scale: 1, alpha: 0, active: false };
  private flashNode: Node | null = null;
  private flashG: Graphics | null = null;
  private flashT = -1;
  private flashSec = 0;
  private flashW = 0;
  private flashH = 0;
  private flashAlpha = 0;
  private readonly color = new Color();

  constructor(private readonly getParent: () => Node | null, private readonly layer: () => number) {}

  /** 奧義放出的瞬間：暗幕＋大字（衝擊波與速度線由 BattleJuiceFx 畫）。已經有暗幕在播就重新起算。 */
  public playUlt(text: string, x: number, y: number): void {
    const cfg = getBattleJuice();
    if (!cfg.cast.enabled) return;
    this.playDim();
    if (text) this.playSlam(text, x, y + cfg.cast.ult.slam.offsetYPx);
  }

  /** 下一招特寫要開始：上一招的大字與壓暗立刻收掉，不透在特寫後面 */
  public clearUlt(): void {
    this.stopSlam();
    this.stopDim();
  }

  /**
   * 奧義 cut-in 結束的出手白閃（UltReleaseBeat）：全場白色矩形，第一幀拉到 alpha 再淡出；sec<=0 不做事。
   * 只用一個節點重複使用；疊層在最上，但透明度低且很短，不擋點擊（Graphics 不接收事件）。
   */
  public playReleaseFlash(sec: number, alpha: number): void {
    if (!(sec > 0) || !(alpha > 0)) return;
    const parent = this.getParent();
    if (!parent || !isValid(parent)) return;
    if (!this.flashNode || !isValid(this.flashNode)) {
      const n = new Node(FLASH_NODE);
      n.layer = this.layer();
      n.addComponent(UITransform);
      this.flashG = n.addComponent(Graphics);
      this.flashNode = n;
    }
    const n = this.flashNode;
    if (n.parent !== parent) parent.addChild(n);
    n.setSiblingIndex(parent.children.length - 1);
    const tf = parent.getComponent(UITransform);
    const vs = view.getVisibleSize();
    this.flashW = (tf?.width || vs.width) * 1.3;
    this.flashH = (tf?.height || vs.height) * 1.3;
    this.flashSec = sec;
    this.flashAlpha = alpha;
    this.flashT = 0;
    this.drawFlash(0);
    n.active = true;
    castJuiceStats.flash++;
  }

  public get active(): boolean { return this.dimT >= 0 || this.slamT >= 0 || this.flashT >= 0; }

  public update(dt: number): void {
    if (this.flashT >= 0) {
      this.flashT += dt > 0 ? dt : 0;
      if (this.flashT >= this.flashSec || !this.flashG) this.stopFlash();
      else this.drawFlash(ultFlashAlphaAt(this.flashT / this.flashSec, this.flashAlpha));
    }
    if (this.dimT < 0 && this.slamT < 0) return;
    const cfg = getBattleJuice().cast.ult;
    const step = dt > 0 ? dt : 0;
    if (this.dimT >= 0) {
      this.dimT += step;
      const a = ultDimAlpha(this.dimT, cfg.dim);
      if (this.dimT >= ultDimTotalSec(cfg.dim) || !this.dimG) this.stopDim();
      else this.drawDim(a);
    }
    if (this.slamT >= 0) {
      this.slamT += step;
      // 減少動態：大字跳過彈出縮放段，直接以定位大小顯示並淡出
      const s = sampleSlam(slamSampleTime(this.slamT, cfg.slam.popSec, loadReduceMotionPref()), cfg.slam, this.slamSample);
      if (!s.active || !this.slamNode || !this.slamOpacity) this.stopSlam();
      else { this.slamNode.setScale(s.scale, s.scale, 1); this.slamOpacity.opacity = Math.round(255 * s.alpha); }
    }
  }

  public destroy(): void {
    for (const n of [this.dimNode, this.slamNode, this.flashNode]) if (n && isValid(n)) n.destroy();
    this.dimNode = null; this.dimG = null; this.dimT = -1;
    this.flashNode = null; this.flashG = null; this.flashT = -1;
    this.slamNode = null; this.slamLabel = null; this.slamOpacity = null; this.slamT = -1;
  }

  private drawFlash(a: number): void {
    const g = this.flashG;
    if (!g) return;
    this.color.set(255, 255, 255, Math.round(255 * a));
    g.clear(); g.fillColor = this.color; g.rect(-this.flashW / 2, -this.flashH / 2, this.flashW, this.flashH); g.fill();
  }

  private stopFlash(): void {
    this.flashT = -1;
    if (this.flashNode && isValid(this.flashNode)) this.flashNode.active = false;
  }

  private playDim(): void {
    // 減少動態：暗幕是純裝飾，不生成（奧義大字與衝擊仍照播）
    if (!decorativeFxEnabled(loadReduceMotionPref())) return;
    const parent = this.getParent();
    if (!parent || !isValid(parent)) return;
    if (!this.dimNode || !isValid(this.dimNode)) {
      const n = new Node(DIM_NODE);
      n.layer = this.layer();
      n.addComponent(UITransform);
      this.dimG = n.addComponent(Graphics);
      this.dimNode = n;
    }
    const n = this.dimNode;
    if (n.parent !== parent) parent.addChild(n);
    n.setSiblingIndex(0);
    // 疊層大小（取不到就用可視區）；Graphics 不吃 UIOpacity，淡入淡出改由填色 alpha 重畫一個矩形
    const tf = parent.getComponent(UITransform);
    const vs = view.getVisibleSize();
    this.dimW = (tf?.width || vs.width) * 1.3;
    this.dimH = (tf?.height || vs.height) * 1.3;
    this.drawDim(0);
    n.active = true;
    this.dimT = 0;
    castJuiceStats.dim++;
  }

  private drawDim(a: number): void {
    const g = this.dimG;
    if (!g) return;
    const c = getBattleJuice().cast.ult.dim.color;
    this.color.set(c[0], c[1], c[2], Math.round(255 * a));
    g.clear(); g.fillColor = this.color; g.rect(-this.dimW / 2, -this.dimH / 2, this.dimW, this.dimH); g.fill();
  }

  private stopDim(): void {
    this.dimT = -1;
    if (this.dimNode && isValid(this.dimNode)) this.dimNode.active = false;
  }

  private playSlam(text: string, x: number, y: number): void {
    const parent = this.getParent();
    if (!parent || !isValid(parent)) return;
    const s = getBattleJuice().cast.ult.slam;
    if (!this.slamNode || !isValid(this.slamNode)) {
      const n = new Node(SLAM_NODE);
      n.layer = this.layer();
      n.addComponent(UITransform).setContentSize(900, 200);
      this.slamOpacity = n.addComponent(UIOpacity);
      const label = n.addComponent(Label);
      label.isBold = true;
      label.horizontalAlign = Label.HorizontalAlign.CENTER;
      label.verticalAlign = Label.VerticalAlign.CENTER;
      label.overflow = Label.Overflow.SHRINK;
      label.enableOutline = true;
      label.outlineColor = new Color(60, 14, 6, 255);
      label.outlineWidth = 6;
      this.slamLabel = label;
      this.slamNode = n;
    }
    const n = this.slamNode;
    if (n.parent !== parent) parent.addChild(n);
    n.setSiblingIndex(parent.children.length - 1);
    n.setPosition(x, y, 0);
    n.setScale(s.startScale, s.startScale, 1);
    const label = this.slamLabel;
    if (label) {
      label.fontSize = s.fontPx; label.lineHeight = Math.round(s.fontPx * 1.15);
      label.string = text;
      label.color = new Color(s.color[0], s.color[1], s.color[2], 255);
    }
    if (this.slamOpacity) this.slamOpacity.opacity = 0;
    n.active = true;
    this.slamT = 0;
    castJuiceStats.slam++;
  }

  private stopSlam(): void {
    this.slamT = -1;
    if (this.slamNode && isValid(this.slamNode)) this.slamNode.active = false;
  }
}
