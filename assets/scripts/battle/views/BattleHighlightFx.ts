// @spec-source → 戰場策略相剋與即時將階晉升功能規格書 (doc_spec_0309) §3、§4.2；PROG-2-11159
/**
 * BattleHighlightFx — 高光時刻的獨立監聽元件：升階、史實合攻、兵種剋制。
 *
 * 自己訂閱事件，演出＝中央短橫幅（借招式名橫幅的佇列）＋單位跳字＋收尖光跡；
 * 音效由事件音效表（data/battle-event-sfx.json）負責，這裡不播聲音。
 * 光跡節點最多 POOL_MAX 個、播完回收；減少動態時不位移、不旋轉、不縮放，只淡入淡出。
 *
 * Unity 對照：像一個掛在戰場上的 MonoBehaviour，OnEnable 訂事件、OnDisable 退訂，內含一個小型 VFX 物件池。
 */
import { Color, Graphics, Node, Tween, UIOpacity, UITransform, Vec3, isValid, tween } from 'cc';
import { EVENT_NAMES, Faction } from '../../core/config/Constants';
import { generalRankTitle } from '../../core/systems/GeneralRankProgress';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import type { BattleAscendedEvent } from '../runtime/BattleAscensionRuntime';
import {
  HIGHLIGHT_KIND_BY_MECHANIC, HIGHLIGHT_STYLES, HighlightBannerOnce, highlightStrokes, taperOutline,
  type HighlightKind, type HighlightPoint, type TroopCounterTriggeredEvent,
} from '../shared/BattleHighlightMoment';
import { COUNTER_MECHANIC_NAMES } from '../shared/TroopCounterTactics';
import type { SkillBannerItem } from '../shared/SkillCastPresentation';

const POOL_MAX = 6;
/** 光跡原點相對單位腳點的高度（像素）：對準身體中心 */
const BODY_OFFSET_Y = 42;

/** QA 用累計次數（不影響畫面） */
export const battleHighlightStats = { ascend: 0, combo: 0, pikeWall: 0, deepRaid: 0, highGround: 0, forestRaid: 0, pikeIntercept: 0, banners: 0, strokes: 0 };

export interface HighlightUnit { id: string; name: string; faction: Faction; lane: number; depth: number }

export interface BattleHighlightDeps {
  unitOf(unitId: string): HighlightUnit | null;
  /** 光跡掛點與座標：單位腳點／主將（含場邊立繪）腳點 */
  root(): Node | null;
  footOfUnit(unitId: string): HighlightPoint | null;
  footOfGeneral(faction: Faction): HighlightPoint | null;
  /** 主將在棋盤上的格子（跳字用）；不在場回 null */
  generalCell(faction: Faction): { lane: number; depth: number } | null;
  floatAt(lane: number, depth: number, text: string): void;
  banner(item: SkillBannerItem): void;
  /** 排進戰鬥演出佇列，跟傷害演出照順序 */
  enqueue(label: string, run: () => void): void;
  /** zh＝翻譯表還沒有這個鍵時顯示的繁中 */
  t(key: string, zh: string, ...args: string[]): string;
}

export interface HighlightEventBus {
  on(eventName: string, handler: (data?: any) => void): () => void;
}

export class BattleHighlightFx {
  private readonly free: Node[] = [];
  private readonly live = new Set<Node>();
  private readonly once = new HighlightBannerOnce();

  constructor(private readonly deps: BattleHighlightDeps) {
    if (typeof window !== 'undefined' && /[?&]qa=1(&|$)/.test(window.location?.search ?? '')) {
      (window as unknown as { __qaHighlight?: unknown }).__qaHighlight = battleHighlightStats;
    }
  }

  /** 訂閱三種事件；回傳解除函式（離開戰場或重開時呼叫，節點一併清掉） */
  bind(bus: HighlightEventBus): () => void {
    const unsubs = [
      bus.on(EVENT_NAMES.GeneralAscended, (e?: BattleAscendedEvent) => { if (e) this.onAscended(e); }),
      bus.on(EVENT_NAMES.KinComboAttack, (e?: { attackerId: string; helperId: string; targetId: string }) => { if (e) this.onCombo(e); }),
      bus.on(EVENT_NAMES.TroopCounterTriggered, (e?: TroopCounterTriggeredEvent) => { if (e) this.onCounter(e); }),
    ];
    return () => {
      for (const unsub of unsubs) unsub();
      this.destroy();
    };
  }

  destroy(): void {
    for (const node of [...Array.from(this.live), ...this.free]) {
      if (!isValid(node)) continue;
      Tween.stopAllByTarget(node);
      const opacity = node.getComponent(UIOpacity);
      if (opacity) Tween.stopAllByTarget(opacity);
      node.destroy();
    }
    this.live.clear();
    this.free.length = 0;
    this.once.reset();
  }

  private onAscended(e: BattleAscendedEvent): void {
    const d = this.deps;
    d.enqueue(`highlight-ascend:${e.faction}`, () => {
      this.banner(e.faction, e.generalName, d.t('ui.battle.highlight.ascend.banner', '加封「{1}」', String(e.newRank), generalRankTitle(e.newRank, (key) => d.t(key, key))));
      const cell = d.generalCell(e.faction);
      if (cell) d.floatAt(cell.lane, cell.depth, d.t('ui.battle.highlight.ascend.float', '晉升！'));
      this.play('ascend', d.footOfGeneral(e.faction));
    });
  }

  private onCombo(e: { attackerId: string; helperId: string; targetId: string }): void {
    const d = this.deps;
    const attacker = d.unitOf(e.attackerId);
    const helper = d.unitOf(e.helperId);
    const target = d.unitOf(e.targetId);
    if (!attacker || !helper || !target) return;
    const { lane, depth } = target;
    const fallback = d.footOfUnit(target.id);
    d.enqueue(`highlight-combo:${e.helperId}`, () => {
      if (this.once.take(`combo:${attacker.id}:${helper.id}`)) {
        this.banner(helper.faction, `${attacker.name}＋${helper.name}`, d.t('ui.battle.highlight.combo.banner', '史實合攻'));
      }
      d.floatAt(lane, depth, d.t('ui.battle.highlight.combo.float', '合攻！'));
      this.play('combo', d.footOfUnit(e.targetId) ?? fallback);
    });
  }

  private onCounter(e: TroopCounterTriggeredEvent): void {
    const d = this.deps;
    const attacker = d.unitOf(e.attackerId);
    const defender = d.unitOf(e.defenderId);
    if (!attacker || !defender) return;
    const kind = HIGHLIGHT_KIND_BY_MECHANIC[e.mechanic];
    // 拒馬、攔截是守方得利（光立在槍陣上、字寫在槍陣）；其餘是攻方得利（打在守方身上）
    const winner = kind === 'pikeWall' || kind === 'pikeIntercept' ? defender : attacker;
    const { lane, depth } = defender;
    const attackerFoot = d.footOfUnit(attacker.id);
    const fallback = d.footOfUnit(defender.id);
    d.enqueue(`highlight-counter:${e.attackerId}`, () => {
      const name = d.t(`ui.battle.highlight.${kind}`, COUNTER_MECHANIC_NAMES[e.mechanic]);
      if (this.once.take(`${kind}:${winner.faction}`)) this.banner(winner.faction, winner.name, name);
      d.floatAt(lane, depth, name);
      const foot = d.footOfUnit(e.defenderId) ?? fallback;
      this.play(kind, foot, attackerFoot && foot && attackerFoot.x > foot.x ? -1 : 1);
    });
  }

  private banner(faction: Faction, caster: string, name: string): void {
    battleHighlightStats.banners += 1;
    this.deps.banner({ side: faction === Faction.Player ? 'player' : 'enemy', caster, names: [name], standalone: true });
  }

  private play(kind: HighlightKind, foot: HighlightPoint | null, dir: 1 | -1 = 1): void {
    battleHighlightStats[kind] += 1;
    const root = this.deps.root();
    if (!foot || !root || !isValid(root) || this.live.size >= POOL_MAX) return;
    const node = this.acquire(root);
    const style = HIGHLIGHT_STYLES[kind];
    this.draw(node.getComponent(Graphics)!, kind, dir);
    battleHighlightStats.strokes += 1;

    const opacity = node.getComponent(UIOpacity)!;
    const still = loadReduceMotionPref();
    const x = foot.x;
    const y = foot.y + BODY_OFFSET_Y;
    Tween.stopAllByTarget(node);
    Tween.stopAllByTarget(opacity);
    node.setPosition(x, y, 0);
    node.setScale(still ? 1 : 0.7, still ? 1 : 0.7, 1);
    node.angle = still ? 0 : style.sweepDeg * dir;
    node.active = true;
    node.setSiblingIndex(root.children.length - 1);
    opacity.opacity = 0;
    if (!still) {
      tween(node).to(style.sec * 0.45, { scale: new Vec3(1.1, 1.1, 1), angle: 0 }, { easing: 'quadOut' })
        .to(style.sec * 0.55, { position: new Vec3(x, y + style.rise, 0) }).start();
    }
    tween(opacity)
      .to(style.sec * 0.15, { opacity: 255 })
      .delay(style.sec * 0.45)
      .to(style.sec * 0.4, { opacity: 0 })
      .call(() => this.release(node))
      .start();
  }

  private draw(g: Graphics, kind: HighlightKind, dir: 1 | -1): void {
    const style = HIGHLIGHT_STYLES[kind];
    const strokes = highlightStrokes(kind, dir);
    g.clear();
    // 兩層：外層陣色、內層較細的亮芯
    for (const [rgb, scale] of [[style.color, 1], [style.core, 0.4]] as const) {
      g.fillColor = new Color(rgb[0], rgb[1], rgb[2], 255);
      for (const stroke of strokes) {
        const outline = taperOutline(stroke, scale);
        g.moveTo(outline[0].x, outline[0].y);
        for (let i = 1; i < outline.length; i += 1) g.lineTo(outline[i].x, outline[i].y);
        g.close();
      }
      g.fill();
    }
  }

  private acquire(root: Node): Node {
    let node = this.free.pop();
    if (!node || !isValid(node)) {
      node = new Node('BattleHighlightFx');
      node.addComponent(UITransform).setContentSize(200, 220);
      node.addComponent(Graphics);
      node.addComponent(UIOpacity);
    }
    node.layer = root.layer;
    if (node.parent !== root) root.addChild(node);
    this.live.add(node);
    return node;
  }

  private release(node: Node): void {
    if (!this.live.delete(node) || !isValid(node)) return;
    node.active = false;
    this.free.push(node);
  }
}
