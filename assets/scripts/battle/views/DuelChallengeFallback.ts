/**
 * DuelChallengeFallback — 單挑叫陣／單挑邀請彈窗（純程式建節點，不依賴場景綁定與 ui-spec）
 *
 * 為什麼需要：
 *   BattleScene.duelChallengePanel 在場景檔中是 null（沒有可用的單挑面板元件）。
 *   若直接略過，玩家會被自動接受單挑、完全沒有選擇權。因此在執行期用程式建面板，讓玩家實際選擇。
 *
 * 版面與文字來源：單挑叫陣樣稿（純函式在 DuelCallMath.ts）。
 *   - initiator='player'：直接出面板（要不要與敵將單挑）。
 *   - initiator='enemy'：先播約 2.2 秒敵將叫陣演出（不可點），再出面板（拒絕扣士氣／應戰）。
 *
 * 介面與 IDuelChallengeLike 相同：node / show(...) / waitUntilReady(...)，
 * 按鈕結果以 node.emit('duelAccepted' | 'duelRejected') 回傳。
 */
import { BlockInputEvents, Color, Graphics, js, Label, Node, Tween, tween, UIOpacity, UITransform, view, Widget } from 'cc';
import type { IDuelChallengeLike } from '../../shared/interfaces/IBattleUIComponents';
import { battleTr } from '../../core/managers/BattleTr';
import { services } from '../../core/managers/ServiceLoader';
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { AvatarFrame } from '../../ui/components/AvatarFrame';
import { GeneralArtView } from '../../ui/components/GeneralArtView';
import { MaterialPlate } from '../../ui/components/MaterialPlate';
import { uiHostInsets, uiHostSize, uiLabel, uiNode, uiPress } from '../../ui/kit/UiKitNodes';
import { DUEL_TAUNTS_JSON, pickDuelLine, type DuelLineBook } from '../shared/DuelStaging';
import {
  duelCallLayout, formatDuelChallengeTitle, formatDuelHint, formatDuelWinRateText,
  type DuelCallLayout, type DuelInitiatorKind,
} from './DuelCallMath';

export { duelCardLayout } from './DuelCallMath';

const DEFAULT_HOST_W = 1920;
const DEFAULT_HOST_H = 1080;
/** 敵將叫陣演出秒數 */
const CALL_SECONDS = 2.2;
const WARM_BG = new Color(96, 64, 40, 236);
const PANEL_DIM = new Color(0, 0, 0, 110);
const GOLD_EDGE = new Color(214, 186, 120, 255);
const CREAM = new Color(255, 236, 176, 255);
const WHITE = new Color(255, 255, 255, 255);
const NAME_OUTLINE = new Color(16, 12, 8, 255);
const COST_RED = new Color(255, 96, 84, 255);
const HINT_GREY = new Color(230, 220, 200, 255);

/** 面板的設計尺寸與字級（樣稿 duel2.py panel()，直拿／橫拿各一套） */
interface PanelDims {
  pw: number; ph: number;
  avd: number; avcy: number; fsT: number; fsN: number; fsB: number;
  btnh: number; btnfs: number; ty: number; pad: number; gap: number; gb: number; barh: number; ls: number; fsU: number;
}
const PANEL_LAND: PanelDims = {
  pw: 544, ph: 580, avd: 96, avcy: 118, fsT: 40, fsN: 30, fsB: 28, btnh: 192, btnfs: 52, ty: 40, pad: 40, gap: 24, gb: 26, barh: 30, ls: 42, fsU: 28,
};
const PANEL_PORT: PanelDims = {
  pw: 690, ph: 660, avd: 130, avcy: 150, fsT: 50, fsN: 36, fsB: 34, btnh: 192, btnfs: 60, ty: 46, pad: 50, gap: 30, gb: 34, barh: 34, ls: 50, fsU: 30,
};

/** 叫陣演出的設計座標（duel2.py build() 第 2 格，PIL 左上原點） */
interface SceneCfg {
  refW: number; refH: number;
  glow: { x: number; y: number; r: number };
  enemy: { x: number; y: number; h: number };
  ally: { x: number; y: number; h: number };
  banner: { x: number; y: number };
  bubble: { x: number; y: number; w: number; h: number; av: number; fs: number; tail: [Pt, Pt, Pt] };
}
const SCENE_LAND: SceneCfg = {
  refW: 1624, refH: 750,
  glow: { x: 1200, y: 420, r: 380 },
  enemy: { x: 1200, y: 745, h: 640 },
  ally: { x: 230, y: 745, h: 300 },
  banner: { x: 560, y: 320 },
  bubble: { x: 480, y: 60, w: 520, h: 150, av: 100, fs: 40, tail: [{ x: 1000, y: 120 }, { x: 1000, y: 175 }, { x: 1130, y: 190 }] },
};
const SCENE_PORT: SceneCfg = {
  refW: 750, refH: 1624,
  glow: { x: 460, y: 1000, r: 420 },
  enemy: { x: 460, y: 1420, h: 780 },
  ally: { x: 120, y: 1600, h: 360 },
  banner: { x: 375, y: 250 },
  bubble: { x: 40, y: 400, w: 670, h: 170, av: 110, fs: 52, tail: [{ x: 410, y: 568 }, { x: 470, y: 568 }, { x: 455, y: 668 }] },
};

/** 玩家與敵將的武將樣板 id（頭像用；null 表示不畫頭像） */
export interface DuelChallengeIds { player: string | null; enemy: string | null }

/** screenPerDesign：真實螢幕像素／設計像素（DuelSkipButton 用） */
export function screenPerDesign(): number {
  const frame = view?.getFrameSize?.();
  const design = view?.getDesignResolutionSize?.();
  if (!frame || !design || !(design.width > 0) || !(design.height > 0)) return 0;
  return Math.min(frame.width / design.width, frame.height / design.height);
}

/**
 * 替節點鋪純色底。底色元件屬於 ui 模組，battle 模組依邊界規則不可直接引用，
 * 所以用註冊名稱向引擎取類別（戰場 UI 一定已載入它）；萬一取不到就不鋪底。
 */
function paintSolid(node: Node, color: Color): void {
  const SolidBackgroundClass = js.getClassByName('SolidBackground') as (new () => { color: Color }) | null;
  if (!SolidBackgroundClass) return;
  (node.addComponent(SolidBackgroundClass as never) as unknown as { color: Color }).color = color;
}

function fillParent(node: Node): void {
  const widget = node.getComponent(Widget) ?? node.addComponent(Widget);
  widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
  widget.top = widget.bottom = widget.left = widget.right = 0;
}

interface Pt { x: number; y: number }

/** 文字節點：中心點與框大小都是螢幕像素（已乘過 s）。 */
function textNode(
  parent: Node, name: string, at: Pt, w: number, h: number, text: string, fontPx: number, color: Color,
  align: number = Label.HorizontalAlign.CENTER, outline: { color: Color; width: number } | null = null,
): Label {
  const label = uiLabel(parent, name);
  label.node.getComponent(UITransform)?.setContentSize(w, h);
  label.node.setPosition(at.x, at.y, 0);
  label.string = text;
  label.fontSize = Math.max(1, Math.round(fontPx));
  label.lineHeight = Math.round(fontPx * 1.25) + 2;
  label.color = color;
  label.isBold = true;
  label.horizontalAlign = align;
  label.overflow = Label.Overflow.SHRINK;
  if (outline) {
    label.enableOutline = true;
    label.outlineColor = outline.color;
    label.outlineWidth = outline.width;
  }
  return label;
}

/** 台詞：優先繁中，沒有就取第一個語系 */
function lineText(text: Partial<Record<string, string>>): string {
  return text['zh-TW'] ?? text['zhTW'] ?? Object.values(text)[0] ?? '';
}

interface ShowCtx {
  stage: Node;
  hostW: number;
  hostH: number;
  inset: number;
  layout: DuelCallLayout;
  enemyName: string;
  playerName: string;
  playerScore: number;
  initiator: DuelInitiatorKind;
  declineCost: number;
  ids: DuelChallengeIds;
}

export class DuelChallengeFallback implements IDuelChallengeLike {
  public readonly node: Node;
  private _stage: Node | null = null;
  private _avatars: AvatarFrame[] = [];
  /** 本次 show 是否已決定；每次 show 歸零，同幀連點只發一次 */
  private _decided = false;

  constructor(host: Node) {
    this.node = new Node('DuelChallengeFallback');
    this.node.layer = host.layer;
    this.node.parent = host;

    const hostTf = host.getComponent(UITransform);
    const root = this.node.addComponent(UITransform);
    root.setContentSize(hostTf?.width || DEFAULT_HOST_W, hostTf?.height || DEFAULT_HOST_H);
    fillParent(this.node);
    // 彈窗開啟時擋住底下棋盤與按鈕的點擊
    this.node.addComponent(BlockInputEvents);
    this.node.active = false;
  }

  /** 顯示；每次都重建一個 stage 子節點，置於最上層，淡入 */
  public show(
    enemyName: string, playerName: string, playerScore: number,
    initiator: DuelInitiatorKind = 'enemy', declineCost = 0, ids?: DuelChallengeIds,
  ): void {
    const host = this.node.parent;
    const size = host ? uiHostSize(host) : { width: 0, height: 0 };
    const hostW = size.width > 0 ? size.width : DEFAULT_HOST_W;
    const hostH = size.height > 0 ? size.height : DEFAULT_HOST_H;
    const inset = host ? uiHostInsets(host).bottom : 0;
    const layout = duelCallLayout(hostW, hostH, inset);

    this._teardown();
    this._decided = false;
    if (this.node.parent) this.node.setSiblingIndex(this.node.parent.children.length - 1);

    const stage = uiNode(this.node, 'Stage');
    stage.getComponent(UITransform)?.setContentSize(hostW, hostH);
    this._stage = stage;
    const ctx: ShowCtx = {
      stage, hostW, hostH, inset, layout, enemyName, playerName, playerScore, initiator, declineCost,
      ids: ids ?? { player: null, enemy: null },
    };
    if (initiator === 'enemy') {
      this._buildCall(ctx);
      tween(stage).delay(CALL_SECONDS).call(() => {
        if (this._stage !== stage) return;
        try {
          this._openPanel(ctx);
        } catch (error) {
          // 面板建不起來也不能卡住回合；絕不替玩家接受，走避戰
          UCUFLogger.warn(LogCategory.BATTLE, '[DuelChallengeFallback] 叫陣面板建立失敗，當作避戰', error);
          this._decide(false);
        }
      }).start();
    } else {
      this._openPanel(ctx);
    }

    this.node.active = true;
    const opacity = this.node.getComponent(UIOpacity) ?? this.node.addComponent(UIOpacity);
    opacity.opacity = 0;
    tween(opacity).to(0.15, { opacity: 255 }).start();
  }

  public hide(): void {
    this._teardown();
    this.node.active = false;
  }

  /** 純程式建立，建構完成即可用 */
  public waitUntilReady(_timeoutMs?: number): Promise<boolean> {
    return Promise.resolve(true);
  }

  /** 收起：停動畫、放開頭像、銷毀 stage */
  private _teardown(): void {
    const stage = this._stage;
    this._stage = null;
    this._clearAvatars();
    if (stage) Tween.stopAllByTarget(stage);
    if (stage?.isValid) stage.destroy();
  }

  private _clearAvatars(): void {
    for (const avatar of this._avatars) avatar.clear();
    this._avatars = [];
  }

  private _decide(accepted: boolean): void {
    // 同一次 show 只決定一次（同幀連點、演出失敗改避戰都走這裡）
    if (this._decided) return;
    this._decided = true;
    // 先收起再發事件，避免連點重複觸發
    this.hide();
    this.node.emit(accepted ? 'duelAccepted' : 'duelRejected');
  }

  // ─── 敵將叫陣演出（只有 enemy） ───

  private _buildCall(ctx: ShowCtx): void {
    const { stage, hostW, hostH, layout: L } = ctx;
    const cfg = L.portrait ? SCENE_PORT : SCENE_LAND;
    const local = (px: number, py: number): Pt => ({ x: (px - cfg.refW / 2) * L.s, y: (cfg.refH / 2 - py) * L.s });

    const call = uiNode(stage, 'Call');
    call.getComponent(UITransform)?.setContentSize(hostW, hostH);
    paintSolid(call, WARM_BG);

    // 放射速度線（半透明楔形）
    const c = local(cfg.glow.x, cfg.glow.y);
    const rays = uiNode(call, 'Rays');
    const rg = rays.addComponent(Graphics);
    rg.fillColor = new Color(255, 230, 190, 46);
    const reach = Math.hypot(hostW, hostH);
    const wedges = 12;
    for (let i = 0; i < wedges; i++) {
      const a1 = (Math.PI * 2 * i) / wedges;
      const a2 = a1 + (Math.PI * 2) / wedges * 0.5;
      rg.moveTo(c.x, c.y);
      rg.lineTo(c.x + reach * Math.cos(a1), c.y + reach * Math.sin(a1));
      rg.lineTo(c.x + reach * Math.cos(a2), c.y + reach * Math.sin(a2));
      rg.close();
      rg.fill();
    }

    // 紅色光暈：幾層由外到內的半透明圓
    const glow = uiNode(call, 'Glow');
    const gg = glow.addComponent(Graphics);
    gg.fillColor = new Color(200, 30, 30, 40);
    const glowR = cfg.glow.r * L.s;
    for (let k = 5; k >= 1; k--) {
      gg.circle(c.x, c.y, (glowR * k) / 5);
      gg.fill();
    }

    const enemyFeet = local(cfg.enemy.x, cfg.enemy.y);
    const allyFeet = local(cfg.ally.x, cfg.ally.y);
    void this._placeChibi(call, ctx, ctx.ids.enemy, enemyFeet, cfg.enemy.h * L.s, false, 'EnemyChibi');
    void this._placeChibi(call, ctx, ctx.ids.player, allyFeet, cfg.ally.h * L.s, L.portrait === false, 'AllyChibi');

    const banner = local(cfg.banner.x, cfg.banner.y);
    textNode(
      call, 'Banner', banner, hostW * 0.9, 200 * L.s,
      battleTr('battle.duel.call.banner', '{0}叫陣！', ctx.enemyName), 120 * L.s, new Color(255, 236, 200, 255),
      Label.HorizontalAlign.CENTER, { color: new Color(120, 12, 10, 255), width: 12 * L.s },
    );

    // 台詞泡：沒有台詞就不顯示
    void this._loadTaunt(call, ctx, cfg);
  }

  private async _loadTaunt(call: Node, ctx: ShowCtx, cfg: SceneCfg): Promise<void> {
    if (!ctx.ids.enemy) return;
    let book: DuelLineBook | null = null;
    try {
      book = await services().resource.loadJson<DuelLineBook>(DUEL_TAUNTS_JSON, { tags: ['battle'] });
    } catch {
      return;
    }
    if (!book || !call.isValid || this._stage !== ctx.stage) return;
    const line = pickDuelLine(book, ctx.ids.enemy, undefined, undefined, 'challenge', 0);
    const text = line ? lineText(line.text) : '';
    if (!text) return;
    this._buildBubble(call, ctx, cfg, text);
  }

  private _buildBubble(call: Node, ctx: ShowCtx, cfg: SceneCfg, text: string): void {
    const L = ctx.layout;
    const b = cfg.bubble;
    const center: Pt = {
      x: (b.x + b.w / 2 - cfg.refW / 2) * L.s,
      y: (cfg.refH / 2 - (b.y + b.h / 2)) * L.s,
    };
    const bubble = uiNode(call, 'Bubble');
    bubble.getComponent(UITransform)?.setContentSize(b.w * L.s, b.h * L.s);
    bubble.setPosition(center.x, center.y, 0);
    // 框由 MaterialPlate 畫（瓷白）；頭像與文字保留，不被 skin 清掉
    MaterialPlate.attach(bubble, { kind: 'bubble', material: 'porcelain', keep: ['AvatarFrame', 'BubbleName', 'BubbleLine', 'BubbleTail'] });

    // 尾巴：與泡底同色的三角形，座標換成泡中心為原點，跟泡一起顯示與收起
    const tail = uiNode(bubble, 'BubbleTail');
    const tg = tail.addComponent(Graphics);
    tg.fillColor = new Color(250, 247, 240, 255);
    const toBubble = (p: Pt): Pt => ({
      x: (p.x - cfg.refW / 2) * L.s - center.x,
      y: (cfg.refH / 2 - p.y) * L.s - center.y,
    });
    const [t0, t1, t2] = b.tail.map(toBubble);
    tg.moveTo(t0.x, t0.y);
    tg.lineTo(t1.x, t1.y);
    tg.lineTo(t2.x, t2.y);
    tg.close();
    tg.fill();

    const avd = b.av * L.s;
    const avatar = new AvatarFrame(bubble, avd);
    avatar.node.setPosition((-b.w / 2 + 20 + b.av / 2) * L.s, 0, 0);
    avatar.render({ generalId: ctx.ids.enemy, nameOverlay: false });
    this._avatars.push(avatar);

    const textLeft = (-b.w / 2 + b.av + 40) * L.s;
    const textW = (b.w - b.av - 60) * L.s;
    textNode(
      bubble, 'BubbleName', { x: textLeft + textW / 2, y: (b.h / 2 - 26 - 14) * L.s }, textW, 36 * L.s,
      ctx.enemyName, 28 * L.s, new Color(150, 30, 24, 255), Label.HorizontalAlign.LEFT,
    );
    textNode(
      bubble, 'BubbleLine', { x: textLeft + textW / 2, y: (b.h / 2 - b.h * 0.66) * L.s }, textW, b.fs * L.s * 1.4,
      text, b.fs * L.s, new Color(44, 38, 34, 255), Label.HorizontalAlign.LEFT,
    );
  }

  /** 武將 Q 版：腳底對齊稿的座標，底部不低於安全區；橫拿時我方（左）水平翻面，兩人面對面 */
  private async _placeChibi(
    parent: Node, ctx: ShowCtx, id: string | null, feet: Pt, heightPx: number, flip: boolean, name: string,
  ): Promise<void> {
    if (!id) return;
    const node = uiNode(parent, name);
    const tf = node.getComponent(UITransform);
    tf?.setContentSize(heightPx * 0.8, heightPx);
    tf?.setAnchorPoint(0.5, 0);
    node.setPosition(feet.x, Math.max(feet.y, -ctx.hostH / 2 + ctx.inset), 0);
    const art = node.addComponent(GeneralArtView);
    try {
      await art.show(id, 'chibi');
    } catch {
      return;
    }
    if (!node.isValid) return;
    const source = art.sourceSize;
    if (source && source.height > 0) tf?.setContentSize(heightPx * (source.width / source.height), heightPx);
    art.refit();
    if (flip) node.getChildByName('GeneralArtClip')?.setScale(-1, 1, 1);
  }

  // ─── 選擇面板 ───

  private _openPanel(ctx: ShowCtx): void {
    const { stage, layout: L } = ctx;
    const dims = L.portrait ? PANEL_PORT : PANEL_LAND;
    const s = L.s;

    // 叫陣演出收掉（頭像一併放開）
    this._clearAvatars();
    stage.getChildByName('Call')?.destroy();

    const dim = uiNode(stage, 'Dim');
    dim.getComponent(UITransform)?.setContentSize(ctx.hostW, ctx.hostH);
    paintSolid(dim, PANEL_DIM);

    const card = uiNode(stage, 'Card');
    card.getComponent(UITransform)?.setContentSize(L.cardW, L.cardH);
    card.setPosition(L.cardX, L.cardY, 0);
    MaterialPlate.attach(card, { kind: 'panel', material: 'titan' });

    // 文字與按鈕放在兄弟節點 content，中心與卡片相同
    const content = uiNode(stage, 'Content');
    content.getComponent(UITransform)?.setContentSize(L.cardW, L.cardH);
    content.setPosition(L.cardX, L.cardY, 0);

    // 設計座標（面板左上原點）→ content 中心為原點的螢幕座標
    const P = (px: number, py: number): Pt => ({ x: (px - dims.pw / 2) * s, y: (dims.ph / 2 - py) * s });
    const { pw, ph, pad, gap } = dims;

    textNode(
      content, 'Title', P(pw / 2, dims.ty), pw * s * 0.95, dims.fsT * s * 1.4,
      formatDuelChallengeTitle(ctx.enemyName, ctx.playerName, ctx.initiator), dims.fsT * s, CREAM,
      Label.HorizontalAlign.CENTER, { color: new Color(20, 12, 6, 255), width: 3 * s },
    );

    const cxl = pw / 2 - pw * 0.26;
    const cxr = pw / 2 + pw * 0.26;
    this._avatarAt(content, P(cxl, dims.avcy), dims.avd * s, ctx.ids.player);
    this._avatarAt(content, P(cxr, dims.avcy), dims.avd * s, ctx.ids.enemy);

    textNode(
      content, 'Versus', P(pw / 2, dims.avcy), 80 * s, (dims.fsT + 8) * s * 1.3,
      battleTr('battle.duel.call.versus', '對'), (dims.fsT + 8) * s, new Color(255, 230, 160, 255),
      Label.HorizontalAlign.CENTER, { color: new Color(20, 12, 6, 255), width: 3 * s },
    );

    const nameY = dims.avcy + dims.avd / 2 + dims.fsN * 0.9;
    const nameBox = 200 * s;
    textNode(content, 'NameL', P(cxl, nameY), nameBox, dims.fsN * s * 1.4, ctx.playerName, dims.fsN * s, WHITE,
      Label.HorizontalAlign.CENTER, { color: NAME_OUTLINE, width: 3 * s });
    textNode(content, 'NameR', P(cxr, nameY), nameBox, dims.fsN * s * 1.4, ctx.enemyName, dims.fsN * s, WHITE,
      Label.HorizontalAlign.CENTER, { color: NAME_OUTLINE, width: 3 * s });

    const rateY = nameY + dims.ls;
    textNode(content, 'Rate', P(pw / 2, rateY), pw * s * 0.9, dims.fsB * s * 1.4,
      formatDuelWinRateText(ctx.playerScore), dims.fsB * s, CREAM);

    this._drawBar(content, dims, s, ctx.playerScore, rateY + dims.ls * 0.5 + 8);

    const btnY = rateY + dims.ls * 0.5 + 8 + dims.barh + dims.gb;
    const bw = (pw - 2 * pad - gap) / 2;
    const leftCenter = P(pad + bw / 2, btnY + dims.btnh / 2);
    const rightCenter = P(pad + bw + gap + bw / 2, btnY + dims.btnh / 2);
    const enemy = ctx.initiator === 'enemy';
    const leftLabel = `✕ ${enemy
      ? battleTr('battle.duel.call.refuse', '拒絕')
      : battleTr('battle.duel.challenge.avoid', '避戰')}`;
    const rightLabel = `✓ ${enemy
      ? battleTr('battle.duel.call.accept', '應戰')
      : battleTr('battle.duel.challenge.fight', '單挑')}`;
    const cost = ctx.declineCost;
    this._button(content, 'BtnLeft', leftCenter, bw * s, dims.btnh * s, 'sub', leftLabel, dims.btnfs * s, cost,
      () => this._decide(false));
    this._button(content, 'BtnRight', rightCenter, bw * s, dims.btnh * s, 'main', rightLabel, dims.btnfs * s, 0,
      () => this._decide(true));

    const hintY = btnY + dims.btnh + 24;
    const hint = formatDuelHint(cost);
    const hintFont = (dims.fsU - (hint.length > 10 ? 4 : 0)) * s;
    textNode(content, 'Hint', P(pad + bw / 2, hintY), bw * s * 1.2, dims.fsU * s * 1.3, hint, hintFont,
      cost > 0 ? COST_RED : HINT_GREY, Label.HorizontalAlign.CENTER, { color: new Color(12, 8, 6, 255), width: 2 * s });
  }

  private _avatarAt(parent: Node, at: Pt, size: number, id: string | null): void {
    const avatar = new AvatarFrame(parent, size);
    avatar.node.setPosition(at.x, at.y, 0);
    avatar.render({ generalId: id, nameOverlay: false });
    this._avatars.push(avatar);
  }

  /** 勝算條：粗線＋圓頭（lineCap ROUND） */
  private _drawBar(content: Node, dims: PanelDims, s: number, playerScore: number, top: number): void {
    const pw = dims.pw;
    const barh = dims.barh;
    const left = dims.pad;
    const right = pw - dims.pad;
    const cy = (dims.ph / 2 - (top + barh / 2)) * s;
    const x0 = (left - pw / 2) * s;
    const x1 = (right - pw / 2) * s;
    const safe = Number.isFinite(playerScore) ? Math.min(1, Math.max(0, playerScore)) : 0;
    const fillW = (right - left - 6) * safe;
    const fillStart = left + 3 + (barh - 6) / 2;
    const fillEnd = Math.max(fillStart, left + 3 + fillW - (barh - 6) / 2);
    const markX = (left + 3 + fillW - pw / 2) * s;

    const node = uiNode(content, 'Bar');
    const g = node.addComponent(Graphics);
    g.lineCap = Graphics.LineCap.ROUND;
    g.lineWidth = (barh + 4) * s;
    g.strokeColor = GOLD_EDGE;
    g.moveTo(x0, cy);
    g.lineTo(x1, cy);
    g.stroke();
    g.lineWidth = barh * s;
    g.strokeColor = new Color(10, 14, 24, 255);
    g.moveTo(x0, cy);
    g.lineTo(x1, cy);
    g.stroke();
    g.lineWidth = (barh - 6) * s;
    g.strokeColor = new Color(60, 130, 215, 255);
    g.moveTo((fillStart - pw / 2) * s, cy);
    g.lineTo((fillEnd - pw / 2) * s, cy);
    g.stroke();
    g.lineWidth = 4 * s;
    g.strokeColor = new Color(255, 230, 150, 255);
    g.moveTo(markX, cy + (barh / 2 - 2) * s);
    g.lineTo(markX, cy - (barh / 2 - 2) * s);
    g.stroke();
  }

  private _button(
    parent: Node, name: string, center: Pt, w: number, h: number, kind: 'sub' | 'main', text: string,
    font: number, cost: number, onTap: () => void,
  ): void {
    const node = uiNode(parent, name);
    node.getComponent(UITransform)?.setContentSize(w, h);
    node.setPosition(center.x, center.y, 0);
    // 先掛觸控，再換材質（MaterialPlate 只替已有觸控的節點換皮）
    uiPress(node, { tap: onTap, wantsLongPress: () => false, longPress: () => undefined });
    MaterialPlate.attach(node, { kind, material: 'titan', keep: ['Cost'] });
    const mainY = cost > 0 ? h * 0.12 : 0;
    textNode(node, 'Main', { x: 0, y: mainY }, w * 0.95, font * 1.4, text, font, new Color(255, 241, 200, 255));
    if (cost > 0) {
      textNode(
        node, 'Cost', { x: 0, y: -h * 0.3 }, w * 0.9, font * 0.6 * 1.4,
        battleTr('battle.duel.call.decline_cost', '士氣 -{0}', cost), font * 0.6, COST_RED,
      );
    }
  }
}
