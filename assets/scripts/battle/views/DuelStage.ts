// @spec-source → 單挑鏡頭與台詞規格（1227-b）
/**
 * DuelStage — 單挑演出期間的畫面：收介面、推鏡、兩將血條、喊話框、招式字樣、加速鈕。
 * 只改畫面；dispose() 可重複呼叫，一次還原介面、鏡頭、底圖與壓暗。
 */
import { _decorator, Color, Component, Graphics, Label, Node, UIOpacity, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { enemyLastWordsText } from '../../core/systems/EnemyLastWords';
import { MaterialPlate } from '../../ui/components/MaterialPlate';
import { GeneralArtView } from '../../ui/components/GeneralArtView';
import { mountUiButton, type UiButtonHandle } from '../../ui/kit/UiButton';
import { uiInk, uiLabel, uiMaterial, uiNode, uiPlace, uiPx, uiWrite } from '../../ui/kit/UiKitNodes';
import { BattleHudVeil } from './BattleHudVeil';
import { DuelZoomRig, type DuelCamera, type DuelZoomBackground } from './DuelZoomRig';
import type { DuelExchange, DuelPhase } from '../shared/DuelPresentationCore';
import {
  DUEL_HP_TRAIL_SECONDS, DUEL_ZOOM_IN_SECONDS, DUEL_ZOOM_OUT_SECONDS, NO_ZOOM, duelImpact, duelZoomAt, duelZoomPlan,
  pickDuelLine, type DuelImpact, type DuelLineBook, type ScreenZoom,
} from '../shared/DuelStaging';

const { ccclass } = _decorator;

export interface DuelStagePorts {
  camera: DuelCamera;
  /** 部隊與將領的 2D 層；跟鏡頭套同一個推鏡 */
  overlayRoot: Node;
  focus: { x: number; y: number };
  dim(side: 0 | 1 | null): void;
  setSpeed(speed: number): void;
  impact(impact: DuelImpact): void;
}

export interface DuelSide { id: string; name: string; personality?: string; gender?: string; hp: number; maxHp: number }

export interface DuelStageOptions {
  canvas: Node;
  ports: DuelStagePorts;
  background: DuelZoomBackground | null;
  /** 0＝我方、1＝敵方 */
  sides: [DuelSide, DuelSide];
  books: Promise<{ taunts: DuelLineBook; results: DuelLineBook } | null>;
  turn: number;
}

/** 揭曉時勝句講多久後換敗句 */
const LOSER_LINE_DELAY = 0.9;
const HP_FILL = [new Color(72, 160, 96, 255), new Color(196, 74, 60, 255)];
const HP_BACK = new Color(20, 20, 24, 200);
const HP_LOST = new Color(240, 210, 70, 255);
const DIM_SPEECH = new Color(20, 24, 32, 232);

@ccclass('DuelStageTicker')
export class DuelStageTicker extends Component {
  public step: ((dt: number) => void) | null = null;
  protected update(dt: number): void { this.step?.(dt); }
}

export class DuelStage {
  public readonly node: Node;
  private readonly veil = new BattleHudVeil();
  private readonly bars: Array<{ g: Graphics; name: Label; hp: number; trail: number; trailAt: number }> = [];
  private readonly word: Label;
  private speech: Node | null = null;
  private speedButton: UiButtonHandle | null = null;
  private speed = 1;
  private books: { taunts: DuelLineBook; results: DuelLineBook } | null = null;
  private pendingSpeech: (() => void) | null = null;
  private plan: ScreenZoom = NO_ZOOM;
  private zoomK = 0;
  private zoomDir: 1 | -1 = 1;
  private readonly rig: DuelZoomRig;
  private wordLeft = 0;
  private loserIn = 0;
  private winner: 0 | 1 | null = null;
  private disposed = false;
  private exchangeIndex = 0;
  private readonly width: number;
  private readonly height: number;
  /** 演出有沒有走到任何階段（沒有＝動畫缺席，呼叫端改走備援喊話） */
  public started = false;

  constructor(private readonly options: DuelStageOptions) {
    const size = options.canvas.getComponent(UITransform)!.contentSize;
    this.width = size.width;
    this.height = size.height;
    this.rig = new DuelZoomRig(options.ports.camera, options.ports.overlayRoot, options.background, this.width, this.height);
    this.node = uiNode(options.canvas, 'DuelStageOverlay');
    this.node.addComponent(UIOpacity);
    this.word = uiLabel(this.node, 'Word');
    for (const side of [0, 1] as const) {
      const bar = uiNode(this.node, `Hp${side}`);
      const g = bar.addComponent(Graphics);
      const name = uiLabel(bar, 'Name');
      const hp = options.sides[side].hp;
      this.bars.push({ g, name, hp, trail: hp, trailAt: 0 });
    }
    try {
      this.plan = duelZoomPlan(options.ports.focus.x, options.ports.focus.y, this.height > this.width);
      this.veil.hide(options.canvas);
      this.drawBars();
      this.mountSpeed();
      this.node.addComponent(DuelStageTicker).step = (dt) => this.tick(dt);
    } catch (error) {
      this.dispose();
      throw error;
    }
    void options.books.then((books) => {
      if (this.disposed) return;
      this.books = books;
      this.pendingSpeech?.();
    }).catch(() => undefined);
  }

  public onPhase(phase: DuelPhase): void {
    if (this.disposed) return;
    this.started = true;
    if (phase === 'challenge') this.say(0, 'challenge');
    else if (phase === 'reply') this.say(1, 'reply');
    else if (phase === 'exchange' || phase === 'return') { this.clearSpeech(); this.options.ports.dim(null); }
    if (phase === 'return') {
      this.zoomDir = -1;
      this.veil.show(DUEL_ZOOM_OUT_SECONDS);
    }
  }

  public exchange(exchange: DuelExchange, final: boolean): void {
    if (this.disposed) return;
    const impact = duelImpact(exchange, final);
    const hit = this.bars[1 - exchange.attacker];
    if (exchange.hp !== undefined && exchange.hp !== hit.hp) {
      hit.trail = hit.hp;
      hit.hp = exchange.hp;
      hit.trailAt = DUEL_HP_TRAIL_SECONDS;
      this.drawBars();
    }
    if (impact.word) {
      const text = impact.word === 'crit' ? services().i18n.tr('POPUP_CRIT', '暴擊！') : services().i18n.tr('battle.duel.stage.dodge', '閃避！');
      this.showWord(text, 0.6);
    }
    this.options.ports.impact(impact);
    this.exchangeIndex += 1;
  }

  /** 揭曉：勝者名＋勝句，接著敗者的敗句 */
  public outcome(winner: 0 | 1 | null, finalHp: readonly [number, number]): void {
    if (this.disposed) return;
    this.started = true;
    this.winner = winner;
    this.bars.forEach((bar, i) => { bar.hp = finalHp[i]; bar.trail = finalHp[i]; });
    this.drawBars();
    if (winner === null) return;
    this.showWord(services().i18n.tr('battle.duel.stage.winner', '{0} 勝', this.options.sides[winner].name), 99);
    this.say(winner, 'victory');
    this.loserIn = LOSER_LINE_DELAY;
  }

  public tick(dt: number): void {
    if (this.disposed) return;
    const seconds = this.zoomDir > 0 ? DUEL_ZOOM_IN_SECONDS : DUEL_ZOOM_OUT_SECONDS;
    this.zoomK = Math.min(1, Math.max(0, this.zoomK + (this.zoomDir * dt) / seconds));
    this.rig.apply(duelZoomAt(this.plan, this.zoomK));
    if (this.zoomDir < 0) {
      const opacity = this.node.getComponent(UIOpacity);
      if (opacity) opacity.opacity = Math.round(255 * this.zoomK);
    }
    for (const bar of this.bars) {
      if (bar.trailAt <= 0) continue;
      bar.trailAt -= dt * this.speed;
      if (bar.trailAt <= 0) { bar.trail = bar.hp; this.drawBars(); }
    }
    if (this.wordLeft > 0 && (this.wordLeft -= dt * this.speed) <= 0) this.word.string = '';
    if (this.loserIn > 0 && (this.loserIn -= dt * this.speed) <= 0 && this.winner !== null) this.say((1 - this.winner) as 0 | 1, 'defeat');
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const { ports } = this.options;
    const steps: Array<() => void> = [
      () => this.rig.apply(NO_ZOOM),
      () => ports.dim(null),
      () => ports.setSpeed(1),
      () => this.veil.show(0),
      () => this.speedButton?.destroy(),
      () => { if (this.node.isValid) { this.node.removeFromParent(); this.node.destroy(); } },
    ];
    // 一項還原失敗不能連累其他項
    for (const step of steps) {
      try { step(); } catch (error) { console.warn('[DuelStage] 還原略過', error); }
    }
  }

  private barWidth(): number { return Math.min(uiPx(220), this.width * 0.4); }

  private drawBars(): void {
    const w = this.barWidth();
    const h = uiPx(14);
    this.bars.forEach((bar, i) => {
      const side = this.options.sides[i];
      const x = (i === 0 ? -1 : 1) * (this.width / 2 - w / 2 - uiPx(16));
      uiPlace(bar.g.node, { x, y: this.height * 0.4, w, h });
      const share = (hp: number): number => w * Math.min(1, Math.max(0, hp / Math.max(1, side.maxHp)));
      bar.g.clear();
      const paint = (width: number, color: Color): void => {
        if (width <= 0) return;
        bar.g.fillColor = color;
        bar.g.rect(-w / 2, -h / 2, width, h);
        bar.g.fill();
      };
      paint(w, HP_BACK);
      paint(share(bar.trail), HP_LOST);
      paint(share(bar.hp), HP_FILL[i]);
      uiWrite(bar.name, `${side.name} ${Math.max(0, Math.round(bar.hp))}`, { x: 0, y: h / 2 + uiPx(12), w, h: uiPx(22) }, 16);
      bar.name.color = Color.WHITE;
      bar.name.enableOutline = true;
    });
  }

  private showWord(text: string, seconds: number): void {
    uiWrite(this.word, text, { x: 0, y: this.height * 0.3, w: this.width * 0.8, h: uiPx(44) }, 30);
    this.word.color = HP_LOST;
    this.word.enableOutline = true;
    this.wordLeft = seconds;
  }

  private mountSpeed(): void {
    const button = mountUiButton(this.node, {
      id: 'duel.speed', role: 'secondary', text: { key: 'battle.hud.fn.speed', zhTW: '加速' },
    } as Parameters<typeof mountUiButton>[1], () => {
      this.speed = this.speed === 1 ? 2 : 1;
      this.options.ports.setSpeed(this.speed);
    });
    this.speedButton = button;
    button.place(-this.width / 2 + uiPx(64), -this.height / 2 + uiPx(64), uiPx(96), uiPx(44));
  }

  private line(side: 0 | 1, kind: 'challenge' | 'reply' | 'victory' | 'defeat'): string {
    const books = this.books;
    if (!books) return '';
    const who = this.options.sides[side];
    const taunt = kind === 'challenge' || kind === 'reply';
    const picked = pickDuelLine(taunt ? books.taunts : books.results, who.id, who.personality, who.gender, kind, this.options.turn);
    if (!picked) return '';
    const i18n = services().i18n;
    return (taunt ? i18n.tr(`battle.duel.taunt.${picked.id}`, picked.text['zh-TW'] ?? '')
      : enemyLastWordsText(picked as Parameters<typeof enemyLastWordsText>[0], i18n.currentLocale)) ?? '';
  }

  private clearSpeech(): void {
    this.pendingSpeech = null;
    this.loserIn = 0;
    this.speech?.removeFromParent();
    this.speech?.destroy();
    this.speech = null;
  }

  /** 一次只有一個框：直拿在血條下方，橫拿我方靠左、敵方靠右；尖角指向說話者 */
  private say(side: 0 | 1, kind: 'challenge' | 'reply' | 'victory' | 'defeat'): void {
    this.clearSpeech();
    this.options.ports.dim((1 - side) as 0 | 1);
    if (!this.books) { this.pendingSpeech = () => this.say(side, kind); return; }
    const text = this.line(side, kind);
    if (!text) return;
    const who = this.options.sides[side];
    const portrait = this.height > this.width;
    const dir = side === 0 ? -1 : 1;
    const w = portrait ? Math.min(this.width - uiPx(24), uiPx(360)) : Math.min(this.width * 0.3, uiPx(300));
    const h = uiPx(96);
    const x = portrait ? 0 : dir * (this.width / 2 - w / 2 - uiPx(12));
    const y = portrait ? this.height * 0.25 : this.height * 0.14;
    const box = uiNode(this.node, 'Speech');
    this.speech = box;
    uiPlace(box, { x, y, w, h });
    const tail = uiNode(box, 'Tail').addComponent(Graphics);
    tail.fillColor = DIM_SPEECH;
    const t = uiPx(12);
    if (portrait) {
      const tx = dir * w * 0.25;
      tail.moveTo(tx - t, -h / 2); tail.lineTo(tx + t, -h / 2); tail.lineTo(tx + dir * t, -h / 2 - t * 1.5);
    } else {
      const ex = -dir * w / 2;
      tail.moveTo(ex, t); tail.lineTo(ex, -t); tail.lineTo(ex - dir * t * 1.5, -t * 1.5);
    }
    tail.close();
    tail.fill();
    MaterialPlate.attach(box, { kind: 'info', material: uiMaterial(this.node) });
    const face = uiPx(56);
    const avatar = uiNode(box, 'Avatar');
    uiPlace(avatar, { x: -w / 2 + uiPx(8) + face / 2, y: 0, w: face, h: face });
    void avatar.addComponent(GeneralArtView).show(who.id, 'avatar').catch(() => undefined);
    const textW = w - face - uiPx(28);
    const textX = w / 2 - uiPx(10) - textW / 2;
    const name = uiLabel(box, 'Name');
    uiWrite(name, who.name, { x: textX, y: h / 2 - uiPx(18), w: textW, h: uiPx(24) }, 16);
    uiInk(name, uiMaterial(this.node));
    const body = uiLabel(box, 'Text');
    uiWrite(body, text, { x: textX, y: -uiPx(12), w: textW, h: h - uiPx(40) }, 18, true);
    uiInk(body, uiMaterial(this.node), false);
  }
}
