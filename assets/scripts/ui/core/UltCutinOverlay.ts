// @spec-source → Issue #2139（奧義漫畫分鏡 cut-in）；PROG-2-2250
/**
 * UltCutinOverlay — 奧義漫畫分鏡 cut-in 的 Cocos 畫面層（cutinCore 的取樣結果 → 節點）。
 *
 * 核心（cutinCore）只回答「現在這一刻畫面該長怎樣」；這裡只負責把取樣結果畫出來：
 *   dim → 黑色暗幕、letterbox → 上下黑邊、imageKey / prev* → 分鏡圖與淡入前一格、
 *   scale / shake → 圖的縮放與震動、flash → 閃白、收尾 → 刀光與立繪衝出（UltOutroTimeline）、文字 → 底部武將名與奧義名。
 * 疊層是獨立的全螢幕節點，蓋在戰場最上層、攔截點擊（點一下直接結束特寫），播完自毀。
 * 時間用真實時鐘，不吃 dt：戰場暫停時 director 的 dt 被壓到幾乎為 0，疊層仍要照常播。
 *
 * Unity 對照：像一個 Timeline Director 掛在全螢幕 Canvas 上，Time.unscaledDeltaTime 驅動。
 */
import { BlockInputEvents, Color, Component, Graphics, Label, Node, Sprite, SpriteFrame, Texture2D, UIOpacity, UITransform, Vec3, _decorator, sys, view } from 'cc';
import { buildRadialFlashPixels, createCutinPlayer, flashAreaRatio, flashTint, FLASH_RADIAL_TEX_SIZE, type CutinConfig, type CutinPlayer, type CutinSample, type PlaybackMode, type Rgb } from '../../shared/cutin/cutinCore';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import { slideEnterProgress } from '../../battle/shared/ReduceMotionGate';
import { battleSkillSourceLabel } from '../../shared/BattleSkillPresentation';
import { SkillSourceType } from '../../shared/SkillRuntimeContract';
import { PLACEHOLDER_CUTIN_IMAGE_KEY, collectFlashColors, computeSafeInsets, fitCutinTitle, flashColorKey, layoutBustSlot, layoutCutinText } from '../../shared/cutin/cutinSupport';
import { sampleOutro } from './UltOutroTimeline';
import { makeFxSprite, ultFxFrame, type FxSprite } from './UltFxFrames';

const { ccclass } = _decorator;

export const ULT_CUTIN_NODE = 'UltCutinOverlay';

/** 取得靜態分鏡圖；沒有就跳過那一格（hasImage 的依據） */
export type CutinFrameLookup = (imageKey: string) => SpriteFrame | null | undefined;
/** 音效／語音播放：缺檔只記一行 log，不影響畫面 */
export type CutinCuePlayer = (kind: 'sfx' | 'voice', key: string) => void;

export interface UltCutinPlayArgs {
  /** 疊層掛在這個節點的最上層（通常是 Canvas 底下的 HUD 父節點） */
  parent: Node;
  config: CutinConfig;
  frames: CutinFrameLookup;
  mode: PlaybackMode;
  playCue?: CutinCuePlayer;
  /** 播放開始時要求暫停戰場 */
  onPauseRequest?: () => void;
  /** 播放結束（含跳過、被銷毀）時要求恢復戰場 */
  onResumeRequest?: () => void;
  /** 這是暫代圖演出（該武將還沒有專屬分鏡圖）：畫面中央疊招式名大字，下方小字標「暫代圖 待替換」 */
  placeholder?: boolean;
  /** 暫代圖的字級與顏色（PROG-2-9731，來源 data/battle-ui-feedback.json）；不給用內建值 */
  placeholderStyle?: PlaceholderStyle;
}

/** 暫代圖中央大字（招式名）與下方小字（暫代標記）的樣式；字級以畫面高度的比例表示 */
export interface PlaceholderStyle {
  skillFontRatio: number;
  skillColor: readonly [number, number, number, number];
  skillOutlineColor: readonly [number, number, number, number];
  tagFontRatio: number;
  tagColor: readonly [number, number, number, number];
}
const DEFAULT_PLACEHOLDER_STYLE: PlaceholderStyle = {
  skillFontRatio: 0.17, skillColor: [255, 244, 214, 255], skillOutlineColor: [128, 20, 10, 255],
  tagFontRatio: 0.035, tagColor: [214, 200, 240, 255],
};

export type UltCutinOutcome = 'played' | 'skipped' | 'unplayable';

/** 目前是否有 cut-in 在播；戰場的全域點擊（落子、選目標）要先看這個，避免點穿 */
let activeCount = 0;
export function isUltCutinPlaying(): boolean {
  return activeCount > 0;
}

/** 正在播的驅動元件；逾時保底時由 abortAllUltCutins 一次收掉 */
const activeDrivers = new Set<UltCutinDriver>();

/** 強制結束所有正在播的 cut-in（疊層銷毀、戰場恢復、Promise 解決為 'skipped'）；逾時保底與換場用 */
export function abortAllUltCutins(): void {
  for (const driver of Array.from(activeDrivers)) driver.forceFinish();
}

/** 設計用的參考高度（cutinCore 的震動幅度、黑邊以 720p 為準） */
const REFERENCE_HEIGHT = 720;
const NAME_FONT = 0.075;
const SKILL_FONT = 0.052;
/** 黑邊往畫面外多畫的比例：安全區讓畫布比螢幕小時，邊緣不漏圖 */
const BAR_BLEED = 1;
const TEXT_MARGIN = 24;
/** 收尾刀光的傾角（度）與粗細（佔畫面短邊） */
const BLADE_ANGLE = 20;
const BLADE_THICKNESS = 0.09;
/** 開場這段時間內的點擊不算跳過：避免按奧義鈕那一下順手跳掉 */
const SKIP_GUARD_SECONDS = 0.15;
/** 暫代演出的速度線在入場後淡出所需秒數 */
const SPEED_FADE_SECONDS = 0.8;
/** 暫代演出的斜向色帶（學戰棋版大招）：傾角、直拿／橫拿的高度比例 */
const BAND_ANGLE = 14;
const BAND_HEIGHT_PORTRAIT = 0.46;
const BAND_HEIGHT_LANDSCAPE = 0.64;
/** 招名逐字砸下：第一個字的時間、字距（總共不超過 SLAM_SPAN）、單字砸下秒數、起始倍率、落地後抖動秒數 */
const SLAM_START = 0.2;
const SLAM_STAGGER = 0.11;
const SLAM_SPAN = 0.4;
const SLAM_SECONDS = 0.12;
const SLAM_FROM_SCALE = 2.6;
const SLAM_SHAKE_SECONDS = 0.1;
/** 半身像放大倍率（直拿／橫拿） */
const BUST_BOOST_PORTRAIT = 1.3;
const BUST_BOOST_LANDSCAPE = 1.18;

function nowSeconds(): number {
  const perf = (globalThis as { performance?: { now(): number } }).performance;
  return (perf ? perf.now() : Date.now()) / 1000;
}

function toColor(rgb: Rgb, alpha01 = 1): Color {
  return new Color(Math.round(rgb[0] * 255), Math.round(rgb[1] * 255), Math.round(rgb[2] * 255), Math.round(Math.max(0, Math.min(1, alpha01)) * 255));
}

function makeNode(name: string, layer: number, width: number, height: number): Node {
  const node = new Node(name);
  node.layer = layer;
  node.addComponent(UITransform).setContentSize(width, height);
  return node;
}

function makeImage(name: string, layer: number): { node: Node; sprite: Sprite; opacity: UIOpacity } {
  const node = makeNode(name, layer, 100, 100);
  const sprite = node.addComponent(Sprite);
  sprite.sizeMode = Sprite.SizeMode.CUSTOM;
  const opacity = node.addComponent(UIOpacity);
  opacity.opacity = 0;
  return { node, sprite, opacity };
}

/** 純色節點（暗幕、閃白、黑邊）。用 Sprite 不用 Graphics：Graphics 實機吃不到 UIOpacity，暗幕 0.68 會變成全黑 */
interface Solid {
  node: Node;
  opacity: UIOpacity;
  /** 換色 */
  paint(color: Color): void;
}

function makeSolid(name: string, layer: number, width: number, height: number, anchorY: number): Solid {
  const fx = makeFxSprite(name, layer, width, height, ultFxFrame('flat'), new Color(255, 255, 255, 255));
  fx.node.getComponent(UITransform)!.setAnchorPoint(0.5, anchorY);
  return { node: fx.node, opacity: fx.opacity, paint: (color) => { fx.sprite.color = new Color(color.r, color.g, color.b, 255); } };
}

/** 放射漸層貼圖：執行期只生成一次並快取（64x64，小尺寸拉伸；不佔 CHAR 圖集） */
let radialFlashFrame: SpriteFrame | null = null;
function getRadialFlashFrame(): SpriteFrame | null {
  if (radialFlashFrame) return radialFlashFrame;
  try {
    const texture = new Texture2D();
    texture.reset({ width: FLASH_RADIAL_TEX_SIZE, height: FLASH_RADIAL_TEX_SIZE, format: Texture2D.PixelFormat.RGBA8888 });
    texture.uploadData(buildRadialFlashPixels());
    const frame = new SpriteFrame();
    frame.texture = texture;
    radialFlashFrame = frame;
  } catch {
    radialFlashFrame = null;
  }
  return radialFlashFrame;
}

/**
 * 閃光節點（PROG-2-11034）：中央放射漸層，中心最亮、邊緣羽化到 0，不是硬邊矩形。
 * 單一 Sprite 重用預烘貼圖；色調走 Sprite.color（近白換暖白），峰值走 UIOpacity。貼圖建不起來才退回極淡平塗。
 */
function makeRadialFlash(name: string, layer: number, width: number, height: number): Solid {
  const node = makeNode(name, layer, width, height);
  const sprite = node.addComponent(Sprite);
  sprite.sizeMode = Sprite.SizeMode.CUSTOM;
  const frame = getRadialFlashFrame();
  if (frame) sprite.spriteFrame = frame;
  const opacity = node.addComponent(UIOpacity);
  opacity.opacity = 0;
  const paint = (color: Color): void => {
    sprite.color = new Color(color.r, color.g, color.b, frame ? 255 : 80);
  };
  paint(new Color(255, 255, 255, 255));
  return { node, opacity, paint };
}

/**
 * 速度線（PROG-2-10880）：一張 Graphics 一次畫好，之後只調位置與 UIOpacity。
 * 線條位置用黃金分割排開（不用亂數，畫面可重現、好測）；線粗與透明度依序微調。
 */
function makeSpeedLines(name: string, layer: number, width: number, height: number): { node: Node; opacity: UIOpacity } {
  const node = makeNode(name, layer, width, height);
  const g = node.addComponent(Graphics);
  const opacity = node.addComponent(UIOpacity);
  opacity.opacity = 0;
  const count = 18;
  for (let i = 0; i < count; i++) {
    const f = (i * 0.618) % 1;
    const y = -height / 2 + f * height;
    const x0 = -width * 0.5 + ((i * 0.37) % 1) * width * 0.35;
    const len = width * (0.18 + ((i * 0.53) % 1) * 0.22);
    g.lineWidth = Math.max(2, Math.round(height * 0.003 * (1 + f)));
    g.strokeColor = new Color(255, 214, 150, 90 + Math.round(f * 120));
    g.moveTo(x0, y);
    g.lineTo(x0 + len, y + len * 0.2);
    g.stroke();
  }
  return { node, opacity };
}

/** 斜向色帶：深紅底、中段暖光、上下兩條金線 */
function makeBand(layer: number, viewW: number, viewH: number): { node: Node; opacity: UIOpacity } {
  const length = Math.sqrt(viewW * viewW + viewH * viewH) * 1.25;
  const height = viewH * (viewH > viewW ? BAND_HEIGHT_PORTRAIT : BAND_HEIGHT_LANDSCAPE);
  const node = makeNode(`${ULT_CUTIN_NODE}Band`, layer, length, height);
  const add = (name: string, h: number, y: number, color: Color, frame: SpriteFrame | null, alpha = 255): void => {
    const fx = makeFxSprite(`${ULT_CUTIN_NODE}${name}`, layer, length, h, frame, color);
    fx.node.setPosition(0, y, 0);
    fx.opacity.opacity = alpha; // 特效圖預設全透明，整條的淡入淡出由外層控制
    node.addChild(fx.node);
  };
  const flat = ultFxFrame('flat');
  add('BandBody', height, 0, new Color(132, 22, 16, 255), flat);
  add('BandGlow', height * 1.5, 0, new Color(255, 120, 44, 255), getRadialFlashFrame(), 170);
  const edge = Math.max(3, height * 0.018);
  add('BandTop', edge, height / 2, new Color(255, 214, 132, 255), flat);
  add('BandBottom', edge, -height / 2, new Color(255, 214, 132, 255), flat);
  const opacity = node.addComponent(UIOpacity);
  opacity.opacity = 0;
  node.angle = BAND_ANGLE;
  return { node, opacity };
}

interface OverlayParts {
  root: Node;
  imageCur: { node: Node; sprite: Sprite; opacity: UIOpacity };
  imagePrev: { node: Node; sprite: Sprite; opacity: UIOpacity };
  dim: Solid;
  /** 每種閃光色一個節點（建立時畫一次，之後只調透明度）；key = flashColorKey */
  flash: Map<string, Solid>;
  /** 收尾刀光：外層暖光、內層白芯 */
  blade: { node: Node; glow: FxSprite; core: FxSprite };
  /** 立繪衝出時的殘影 */
  ghost: { node: Node; sprite: Sprite; opacity: UIOpacity };
  /** 收尾秒數（未縮放） */
  outroSeconds: number;
  barTop: Node;
  barBottom: Node;
  textRoot: Node;
  textOpacity: UIOpacity;
  nameLabel: Label;
  skillLabel: Label;
  textStrip: Solid;
  /** 暫代演出的奧義名大字（非暫代圖演出為 null） */
  placeholder: { node: Node; opacity: UIOpacity } | null;
  /** 暫代演出的斜向色帶 */
  band: { node: Node; opacity: UIOpacity } | null;
  /** 暫代演出逐一砸下的字（非中日文招名以整行為單位）；at＝開始時間，big＝最後那個字 */
  units: Array<{ node: Node; opacity: UIOpacity; at: number; big: boolean }>;
  /** 暫代演出的速度線（非暫代圖演出為 null） */
  speed: { node: Node; opacity: UIOpacity } | null;
  /** 入場秒數（半身像斜切入場的時間基準） */
  introSeconds: number;
  /** 減少動態：半身像與速度線不滑入，直接定位（PROG-2-12105） */
  reduceMotion: boolean;
  viewW: number;
  viewH: number;
  barMax: number;
  textHeight: number;
}

/** 驅動元件：每幀向核心取樣並套到節點；被銷毀（換場、被取代）時一定要結束播放，戰場才能恢復 */
@ccclass('UltCutinDriver')
export class UltCutinDriver extends Component {
  private _player: CutinPlayer | null = null;
  private _parts: OverlayParts | null = null;
  private _frames: CutinFrameLookup = () => null;
  private _playCue: CutinCuePlayer | undefined;
  private _startedAt = 0;
  private _finished = false;
  private _skipped = false;
  private _resolve: ((outcome: UltCutinOutcome) => void) | null = null;
  private _countedActive = false;
  private _outroAt: number | null = null;
  private _outroFrom: { x: number; y: number; hero: number; title: number; big: number } | null = null;

  public setup(player: CutinPlayer, parts: OverlayParts, frames: CutinFrameLookup, playCue: CutinCuePlayer | undefined, resolve: (outcome: UltCutinOutcome) => void): void {
    this._player = player;
    this._parts = parts;
    this._frames = frames;
    this._playCue = playCue;
    this._resolve = resolve;
    this._startedAt = nowSeconds();
    activeCount++;
    this._countedActive = true;
    activeDrivers.add(this);
  }

  /** 逾時保底：不等播完，立刻收掉疊層並恢復戰場 */
  public forceFinish(): void {
    this._skipped = true;
    this._finish();
  }

  /** 點一下：直接收掉特寫，回戰場看傷害結算 */
  public requestSkip(): void {
    if (!this._player || this._finished || nowSeconds() - this._startedAt < SKIP_GUARD_SECONDS) return;
    this.forceFinish();
  }

  protected update(): void {
    if (!this._player || !this._parts || this._finished) return;
    const t = nowSeconds() - this._startedAt;
    const sample = this._player.sample(t);
    this._apply(sample, this._parts);
    for (const cue of sample.cues) this._playCue?.(cue.kind, cue.key);
    if (sample.skipped) this._skipped = true;
    if (sample.ended) this._finish();
  }

  protected onDestroy(): void {
    // 換場或被取代：照樣結束播放並恢復戰場
    this._finish();
  }

  private _finish(): void {
    if (this._finished) return;
    this._finished = true;
    activeDrivers.delete(this);
    this._player?.stop();
    if (this._countedActive) {
      this._countedActive = false;
      activeCount = Math.max(0, activeCount - 1);
    }
    const resolve = this._resolve;
    this._resolve = null;
    if (this.node.isValid) this.node.destroy();
    resolve?.(this._skipped ? 'skipped' : 'played');
  }

  private _applyImage(slot: OverlayParts['imageCur'], key: string | null, alpha: number, scale: number, ox: number, oy: number, p: OverlayParts): void {
    const frame = key ? this._frames(key) ?? null : null;
    if (!frame || alpha <= 0) {
      slot.opacity.opacity = 0;
      return;
    }
    if (slot.sprite.spriteFrame !== frame) {
      slot.sprite.spriteFrame = frame;
      const rect = frame.rect;
      const fw = rect.width > 0 ? rect.width : p.viewW;
      const fh = rect.height > 0 ? rect.height : p.viewH;
      // 滿版（cover）：取較大的縮放，圖片不留邊；超出的部分被裁掉
      const cover = Math.max(p.viewW / fw, p.viewH / fh);
      slot.node.getComponent(UITransform)!.setContentSize(fw * cover, fh * cover);
    }
    slot.node.setScale(scale, scale, 1);
    slot.node.setPosition(ox, oy, 0);
    slot.opacity.opacity = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
  }

  /**
   * 暫代演出的半身像（PROG-2-10880）：入場段從畫面右側斜切滑入（進度＝取樣時間／入場秒數），
   * 定位後傾角固定；沒有半身像時 resources 會給剪影底板，同一套版面。
   */
  private _applyBust(p: OverlayParts, s: CutinSample, ox: number, oy: number): void {
    const slot = p.imageCur;
    const frame = this._frames(PLACEHOLDER_CUTIN_IMAGE_KEY) ?? null;
    const enter = slideEnterProgress(p.introSeconds > 0 ? Math.max(0, Math.min(1, s.t / p.introSeconds)) : 1, p.reduceMotion);
    let alpha = 0;
    if (s.phase === 'intro') alpha = enter;
    else if (s.phase === 'panel' && s.imageKey === PLACEHOLDER_CUTIN_IMAGE_KEY) alpha = s.panelAlpha;
    if (!frame || alpha <= 0) {
      slot.opacity.opacity = 0;
      return;
    }
    if (slot.sprite.spriteFrame !== frame) slot.sprite.spriteFrame = frame;
    const rect = frame.rect;
    const bust = layoutBustSlot({ width: p.viewW, height: p.viewH }, { width: rect.width, height: rect.height }, enter);
    slot.node.getComponent(UITransform)!.setContentSize(bust.width, bust.height);
    slot.node.angle = bust.rotation;
    const tall = p.viewH > p.viewW;
    const boost = tall ? BUST_BOOST_PORTRAIT : BUST_BOOST_LANDSCAPE;
    slot.node.setScale(s.scale * boost, s.scale * boost, 1);
    // 直拿：人物往上、往中間，下緣讓給招名
    slot.node.setPosition((tall ? bust.x * 0.45 : bust.x) + ox, (tall ? bust.y + p.viewH * 0.09 : bust.y - p.viewH * 0.04) + oy, 0);
    slot.opacity.opacity = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
  }

  /** 斜向色帶：入場段從一條線張開，之後跟著分鏡圖 */
  private _applyBand(p: OverlayParts, s: CutinSample, on: boolean, ox: number, oy: number): void {
    if (!p.band) return;
    const enter = slideEnterProgress(p.introSeconds > 0 ? Math.max(0, Math.min(1, s.t / p.introSeconds)) : 1, p.reduceMotion);
    const alpha = s.phase === 'intro' ? enter : on ? s.panelAlpha : 0;
    p.band.opacity.opacity = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
    p.band.node.setScale(1, Math.max(0.02, enter), 1);
    p.band.node.setPosition(ox, oy, 0);
  }

  /** 招名逐字從超大砸下，落地抖一下（最後一字抖最大）；減少動態時直接出現、不抖 */
  private _applySlam(p: OverlayParts, s: CutinSample, ox: number, oy: number): void {
    let shake = 0;
    for (const u of p.units) {
      const since = s.t - u.at;
      const k = p.reduceMotion ? 1 : Math.max(0, Math.min(1, since / SLAM_SECONDS));
      u.opacity.opacity = since >= 0 || p.reduceMotion ? 255 : 0;
      const rest = u.big ? 1.18 : 1;
      const scale = rest + (SLAM_FROM_SCALE - rest) * (1 - k) * (1 - k);
      u.node.setScale(scale, scale, 1);
      const after = since - SLAM_SECONDS;
      if (!p.reduceMotion && after >= 0 && after < SLAM_SHAKE_SECONDS) {
        shake = Math.max(shake, (u.big ? 0.016 : 0.008) * p.viewH * (1 - after / SLAM_SHAKE_SECONDS));
      }
    }
    const jitter = shake * Math.sin(s.t * 120);
    p.placeholder!.node.setPosition(ox + jitter, oy - jitter * 0.6, 0);
  }

  /** 速度線（PROG-2-10880）：入場段隨半身像一起從右往左收進來，之後淡出；只調位置與 UIOpacity，不重畫 */
  private _applySpeed(p: OverlayParts, s: CutinSample, ox: number, oy: number): void {
    const speed = p.speed!;
    const enter = slideEnterProgress(p.introSeconds > 0 ? Math.max(0, Math.min(1, s.t / p.introSeconds)) : 1, p.reduceMotion);
    let alpha = 0;
    if (s.phase === 'intro') alpha = enter;
    else if (s.phase === 'panel') alpha = Math.max(0, 1 - (s.t - p.introSeconds) / SPEED_FADE_SECONDS);
    speed.opacity.opacity = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
    speed.node.setPosition(ox + (1 - enter) * p.viewW * 0.25, oy, 0);
  }

  /** 收尾：刀光掃過 → 招名淡出 → 立繪帶殘影衝出，暗幕退掉回到戰場。位置都從進收尾前的最後一格接著走 */
  private _applyOutro(s: CutinSample, p: OverlayParts): void {
    const now = nowSeconds();
    this._outroAt ??= now;
    if (!this._outroFrom) {
      const cur = p.imageCur;
      this._outroFrom = { x: cur.node.position.x, y: cur.node.position.y, hero: cur.opacity.opacity, title: p.textOpacity.opacity, big: p.placeholder?.opacity.opacity ?? 0 };
      if (p.placeholder && cur.sprite.spriteFrame) {
        const from = cur.node.getComponent(UITransform)!;
        p.ghost.sprite.spriteFrame = cur.sprite.spriteFrame;
        p.ghost.node.getComponent(UITransform)!.setContentSize(from.width, from.height);
        p.ghost.node.angle = cur.node.angle;
        p.ghost.node.setScale(cur.node.scale);
      }
    }
    const from = this._outroFrom;
    const o = sampleOutro(now - this._outroAt, p.outroSeconds, p.reduceMotion);
    // 專屬分鏡是滿版圖，衝出去會露邊，只淡出；半身像才帶殘影衝出
    const dash = p.placeholder ? o.dash * p.viewW : 0;
    const slope = Math.tan(BLADE_ANGLE * Math.PI / 180);
    p.imageCur.node.setPosition(from.x + dash, from.y + dash * slope, 0);
    p.imageCur.opacity.opacity = Math.round(from.hero * o.heroAlpha);
    const lag = dash * 0.6;
    p.ghost.node.setPosition(from.x + lag, from.y + lag * slope, 0);
    p.ghost.opacity.opacity = dash > 0 ? Math.round(from.hero * o.heroAlpha * 0.4) : 0;
    p.imagePrev.opacity.opacity = 0;
    p.textOpacity.opacity = Math.round(from.title * o.titleAlpha);
    if (p.placeholder) p.placeholder.opacity.opacity = Math.round(from.big * o.titleAlpha);
    if (p.speed) p.speed.opacity.opacity = 0;
    if (p.band) p.band.opacity.opacity = Math.round(from.big * o.titleAlpha);
    p.dim.opacity.opacity = Math.round(Math.max(0, Math.min(1, s.dim)) * 255);
    for (const layer of p.flash.values()) layer.opacity.opacity = 0;
    const bars = Math.max(0, Math.min(1, s.letterbox));
    const barY = (bars + (bars > 0 ? BAR_BLEED : 0)) / (1 + BAR_BLEED);
    p.barTop.setScale(1, barY, 1);
    p.barBottom.setScale(1, barY, 1);
    p.blade.node.setScale(Math.max(0.001, o.bladeSweep), 1, 1);
    p.blade.glow.opacity.opacity = Math.round(o.bladeAlpha * 200);
    p.blade.core.opacity.opacity = Math.round(o.bladeAlpha * 255);
  }

  private _apply(s: CutinSample, p: OverlayParts): void {
    const shakeScale = p.viewH / REFERENCE_HEIGHT;
    const ox = s.shakeX * shakeScale;
    const oy = s.shakeY * shakeScale;
    if (s.phase === 'outro' || s.phase === 'ended') { this._applyOutro(s, p); return; }
    // 前一格先畫在下面，當作淡入的底
    this._applyImage(p.imagePrev, s.prevImageKey, s.prevPanelAlpha, s.scale, ox, oy, p);
    if (p.placeholder) this._applyBust(p, s, ox, oy);
    else this._applyImage(p.imageCur, s.imageKey, s.panelAlpha, s.scale, ox, oy, p);

    p.dim.opacity.opacity = Math.round(Math.max(0, Math.min(1, s.dim)) * 255);

    // 暫代演出：速度線與奧義名大字跟著分鏡圖淡入淡出，同樣吃震動
    if (p.placeholder) {
      const on = s.imageKey === PLACEHOLDER_CUTIN_IMAGE_KEY;
      p.placeholder.opacity.opacity = on ? Math.round(Math.max(0, Math.min(1, s.panelAlpha)) * 255) : 0;
      this._applySlam(p, s, ox, oy);
      this._applyBand(p, s, on, ox, oy);
    }
    if (p.speed) this._applySpeed(p, s, ox, oy);

    // 閃光：只有目前這個顏色的節點亮，其餘歸零；不重畫 Graphics（重畫會讓頂點 alpha 變 1，PROG-2-10829）
    const flashKey = flashColorKey(s.flashColor);
    const flashAlpha = Math.round(Math.max(0, Math.min(1, s.flashAlpha)) * 255);
    for (const [key, layer] of p.flash) layer.opacity.opacity = key === flashKey ? flashAlpha : 0;

    // 黑邊：以邊緣為錨點，縮放 Y 即高度變化
    const barScale = Math.max(0, Math.min(1, s.letterbox));
    const barY = (barScale + (barScale > 0 ? BAR_BLEED : 0)) / (1 + BAR_BLEED);
    p.barTop.setScale(1, barY, 1);
    p.barBottom.setScale(1, barY, 1);

    p.textOpacity.opacity = Math.round(Math.max(0, Math.min(1, s.textAlpha)) * 255);
    if (s.textAlpha > 0) {
      if (p.nameLabel.string !== s.generalName) p.nameLabel.string = s.generalName;
      if (p.skillLabel.string !== s.skillName) p.skillLabel.string = s.skillName;
      const insets = computeSafeInsets({ width: p.viewW, height: p.viewH }, sys.getSafeAreaRect?.() ?? null);
      const layout = layoutCutinText({
        view: { width: p.viewW, height: p.viewH },
        insets,
        letterboxHeight: barScale * p.barMax,
        textHeight: p.textHeight,
        margin: TEXT_MARGIN,
      });
      p.textRoot.setPosition(layout.centerX, layout.centerY, 0);
      p.textRoot.getComponent(UITransform)!.setContentSize(layout.width, p.textHeight);
    }
  }
}

function buildParts(parent: Node, config: CutinConfig, viewW: number, viewH: number, placeholder: boolean, style: PlaceholderStyle = DEFAULT_PLACEHOLDER_STYLE, reduceMotion = false): OverlayParts {
  const layer = parent.layer;
  const root = makeNode(ULT_CUTIN_NODE, layer, viewW, viewH);
  // 全螢幕攔截：底下的戰場與按鈕收不到這次點擊
  root.addComponent(BlockInputEvents);

  const imagePrev = makeImage(`${ULT_CUTIN_NODE}Prev`, layer);
  const imageCur = makeImage(`${ULT_CUTIN_NODE}Cur`, layer);
  const dim = makeSolid(`${ULT_CUTIN_NODE}Dim`, layer, viewW, viewH, 0.5);
  dim.paint(new Color(0, 0, 0, 255));
  // 收尾刀光：放射漸層拉成細長條，兩頭自然收尖；從左下往右上掃，所以縮放以左端為準
  const bladeLen = Math.sqrt(viewW * viewW + viewH * viewH) * 1.1;
  const bladeThick = Math.min(viewW, viewH) * BLADE_THICKNESS;
  const bladeNode = makeNode(`${ULT_CUTIN_NODE}Blade`, layer, 0, 0);
  const bladePart = (name: string, thick: number, color: Color): FxSprite => {
    const fx = makeFxSprite(`${ULT_CUTIN_NODE}${name}`, layer, bladeLen, thick, getRadialFlashFrame(), color);
    fx.node.setPosition(bladeLen / 2, 0, 0);
    bladeNode.addChild(fx.node);
    return fx;
  };
  const bladeGlow = bladePart('BladeGlow', bladeThick, new Color(255, 180, 92, 255));
  const bladeCore = bladePart('BladeCore', bladeThick * 0.3, new Color(255, 250, 232, 255));
  const bladeRad = BLADE_ANGLE * Math.PI / 180;
  bladeNode.angle = BLADE_ANGLE;
  bladeNode.setPosition(-Math.cos(bladeRad) * bladeLen / 2, -Math.sin(bladeRad) * bladeLen / 2, 0);
  const ghost = makeImage(`${ULT_CUTIN_NODE}Ghost`, layer);
  const flash = new Map<string, Solid>();
  // 閃光層一律是中央放射漸層（PROG-2-10912 收尾、PROG-2-11034 入場分鏡），邊緣羽化、不整屏
  const panelKeys = new Set(config.panels.map((p) => flashColorKey(p.flashColor ?? [1, 1, 1])));
  for (const color of collectFlashColors(config)) {
    const ratio = flashAreaRatio(panelKeys.has(flashColorKey(color)));
    const solid = makeRadialFlash(`${ULT_CUTIN_NODE}Flash`, layer, viewW * ratio, viewH * ratio);
    solid.paint(toColor(flashTint(color)));
    flash.set(flashColorKey(color), solid);
  }

  const barMax = (config.letterboxMax ?? 44 / REFERENCE_HEIGHT) * viewH;
  const barTop = makeSolid(`${ULT_CUTIN_NODE}BarTop`, layer, viewW, barMax * (1 + BAR_BLEED), 1);
  const barBottom = makeSolid(`${ULT_CUTIN_NODE}BarBottom`, layer, viewW, barMax * (1 + BAR_BLEED), 0);
  for (const bar of [barTop, barBottom]) {
    bar.paint(new Color(0, 0, 0, 255));
    bar.opacity.opacity = 255;
    bar.node.setScale(1, 0, 1);
  }
  barTop.node.setPosition(0, viewH / 2 + barMax * BAR_BLEED, 0);
  barBottom.node.setPosition(0, -viewH / 2 - barMax * BAR_BLEED, 0);

  const nameSize = Math.round(viewH * NAME_FONT);
  const skillSize = Math.round(viewH * SKILL_FONT);
  const textHeight = Math.round((nameSize + skillSize) * 1.5);
  const textRoot = makeNode(`${ULT_CUTIN_NODE}Text`, layer, viewW, textHeight);
  const textOpacity = textRoot.addComponent(UIOpacity);
  textOpacity.opacity = 0;

  const makeLabel = (name: string, size: number, y: number, color: Color): Label => {
    const node = makeNode(name, layer, viewW, Math.round(size * 1.4));
    const label = node.addComponent(Label);
    label.fontSize = size;
    label.lineHeight = Math.round(size * 1.3);
    label.isBold = true;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.overflow = Label.Overflow.SHRINK;
    label.color = color;
    node.setPosition(0, y, 0);
    textRoot.addChild(node);
    return label;
  };
  const nameLabel = makeLabel(`${ULT_CUTIN_NODE}Name`, nameSize, textHeight / 2 - nameSize * 0.7, new Color(255, 240, 200, 255));
  const skillLabel = makeLabel(`${ULT_CUTIN_NODE}Skill`, skillSize, -textHeight / 2 + skillSize * 0.7, new Color(255, 255, 255, 255));
  const textStrip = makeSolid(`${ULT_CUTIN_NODE}Strip`, layer, viewW, textHeight, 0.5);
  textStrip.paint(new Color(0, 0, 0, 255));
  textStrip.opacity.opacity = 120;
  textRoot.insertChild(textStrip.node, 0);

  // 暫代演出（PROG-2-10880）：半身像斜切入場（imageCur）＋速度線＋奧義名大字；不再畫「暫代圖 待替換」
  let placeholderParts: OverlayParts['placeholder'] = null;
  let speedParts: OverlayParts['speed'] = null;
  let bandParts: OverlayParts['band'] = null;
  const units: OverlayParts['units'] = [];
  if (placeholder) {
    // 大字已經是奧義名：下方只留武將名，不重複也不用底條壓住人物；橫拿時名字跟大字同在左半邊
    textStrip.node.active = false;
    skillLabel.node.active = false;
    if (viewW > viewH) {
      nameLabel.node.getComponent(UITransform)!.setContentSize(Math.round(viewW * 0.44), Math.round(nameSize * 1.4));
      nameLabel.node.setPosition(-Math.round(viewW * 0.26), 0, 0);
      nameLabel.horizontalAlign = Label.HorizontalAlign.LEFT;
    }
    // 學戰棋版大招：直拿招名放下半部、橫拿放左半邊，逐字砸下
    const tall = viewH > viewW;
    const boxW = Math.round(viewW * (tall ? 0.9 : 0.5));
    const maxSize = Math.round(viewH * style.skillFontRatio * (tall ? 0.85 : 1.6));
    const title = fitCutinTitle(config.skillName || battleSkillSourceLabel(SkillSourceType.Ultimate), boxW, maxSize, true); // 直橫都分兩行，字才夠大
    const size = title.size;
    const node = makeNode(`${ULT_CUTIN_NODE}Placeholder`, layer, viewW, viewH);
    const skillNode = makeNode(`${ULT_CUTIN_NODE}PlaceholderSkill`, layer, boxW, size * 3);
    node.addChild(skillNode);
    skillNode.setPosition(tall ? 0 : -Math.round(viewW * 0.23), tall ? -Math.round(viewH * 0.09) : Math.round(viewH * 0.04), 0);
    const lines = title.text.split('\n');
    // 中日文一字一字砸；其他文字拆字母會散掉，整行一起砸
    const perChar = !/[A-Za-z]/.test(title.text);
    const count = perChar ? lines.reduce((n, line) => n + Array.from(line).length, 0) : lines.length;
    const stagger = Math.min(SLAM_STAGGER, SLAM_SPAN / Math.max(1, count - 1));
    let order = 0;
    lines.forEach((line, row) => {
      const parts = perChar ? Array.from(line) : [line];
      // 兩行時左右錯開，跟色帶同一個斜向
      const lean = lines.length > 1 ? (row - (lines.length - 1) / 2) * size * 0.45 : 0;
      parts.forEach((text, col) => {
        const unit = makeNode(`${ULT_CUTIN_NODE}Slam${order}`, layer, perChar ? Math.round(size * 1.35) : boxW, Math.round(size * 1.35));
        const label = unit.addComponent(Label);
        label.string = text;
        label.fontSize = size;
        label.lineHeight = Math.round(size * 1.2);
        label.isBold = true;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        label.color = new Color(style.skillColor[0], style.skillColor[1], style.skillColor[2], style.skillColor[3]);
        label.enableOutline = true;
        label.outlineColor = new Color(style.skillOutlineColor[0], style.skillOutlineColor[1], style.skillOutlineColor[2], style.skillOutlineColor[3]);
        label.outlineWidth = Math.max(4, Math.round(size * 0.09));
        unit.setPosition(lean + (col - (parts.length - 1) / 2) * size * 1.04, ((lines.length - 1) / 2 - row) * size * 1.14, 0);
        const unitOpacity = unit.addComponent(UIOpacity);
        unitOpacity.opacity = 0;
        skillNode.addChild(unit);
        units.push({ node: unit, opacity: unitOpacity, at: SLAM_START + order * stagger, big: order === count - 1 });
        order++;
      });
    });
    const opacity = node.addComponent(UIOpacity);
    opacity.opacity = 0;
    placeholderParts = { node, opacity };
    bandParts = makeBand(layer, viewW, viewH);
    speedParts = makeSpeedLines(`${ULT_CUTIN_NODE}SpeedLines`, layer, viewW, viewH);
  }

  if (speedParts) speedParts.node.angle = BAND_ANGLE;

  // 由下往上：暗幕（蓋在戰場上）→ 色帶 → 前一格 → 目前這格（暫代時為半身像）→ 速度線 → 奧義名 → 刀光 → 閃白 → 黑邊 → 文字
  root.addChild(dim.node);
  if (bandParts) root.addChild(bandParts.node);
  root.addChild(imagePrev.node);
  root.addChild(ghost.node);
  root.addChild(imageCur.node);
  if (speedParts) root.addChild(speedParts.node);
  if (placeholderParts) root.addChild(placeholderParts.node);
  root.addChild(bladeNode);
  for (const solid of flash.values()) root.addChild(solid.node);
  root.addChild(barTop.node);
  root.addChild(barBottom.node);
  root.addChild(textRoot);

  return {
    root, imageCur, imagePrev, dim,
    flash,
    blade: { node: bladeNode, glow: bladeGlow, core: bladeCore },
    ghost,
    outroSeconds: 0,
    barTop: barTop.node, barBottom: barBottom.node,
    textRoot, textOpacity, nameLabel, skillLabel, textStrip,
    placeholder: placeholderParts,
    band: bandParts,
    units,
    speed: speedParts,
    introSeconds: config.intro.duration,
    reduceMotion,
    viewW, viewH, barMax, textHeight,
  };
}

/** 收尾實際秒數：重播與組合奧義會把整段壓短，收尾等比縮 */
function outroSecondsOf(config: CutinConfig, played: number): number {
  const full = config.intro.duration + config.panels.reduce((sum, p) => sum + p.hold, 0) + config.outro.duration;
  return config.outro.duration * Math.min(1, full > 0 ? played / full : 1);
}

/**
 * 在 parent 最上層播一次 cut-in。回傳的 Promise 在整段播完（含跳過與被銷毀）後解決；
 * 沒有可播的分鏡圖時不建任何節點、直接以 'unplayable' 解決，呼叫端照常接奧義特效。
 */
export function playUltCutin(args: UltCutinPlayArgs): Promise<UltCutinOutcome> {
  if (!args.parent.isValid) return Promise.resolve('unplayable');
  return new Promise<UltCutinOutcome>((resolve) => {
    const reduce = loadReduceMotionPref();
    let player: CutinPlayer;
    try {
      player = createCutinPlayer(args.config, {
        mode: args.mode,
        reduceMotion: reduce,
        hasImage: (key) => !!args.frames(key),
        onPauseRequest: args.onPauseRequest,
        onResumeRequest: args.onResumeRequest,
      });
    } catch {
      // 設定檔有誤：當作沒有 cut-in，不擋住奧義
      resolve('unplayable');
      return;
    }
    if (!player.playable) {
      resolve('unplayable');
      return;
    }

    const host = args.parent.getComponent(UITransform);
    const visible = view.getVisibleSize();
    const viewW = host?.width || visible.width || 1920;
    const viewH = host?.height || visible.height || 1080;
    const parts = buildParts(args.parent, args.config, viewW, viewH, !!args.placeholder, args.placeholderStyle, reduce);
    parts.outroSeconds = outroSecondsOf(args.config, player.duration);
    args.parent.addChild(parts.root);
    parts.root.setPosition(new Vec3(0, 0, 0));

    const driver = parts.root.addComponent(UltCutinDriver);
    driver.setup(player, parts, args.frames, args.playCue, resolve);
    parts.root.on(Node.EventType.TOUCH_END, () => driver.requestSkip());
    parts.root.on(Node.EventType.MOUSE_UP, () => driver.requestSkip());

    player.start();
  });
}
