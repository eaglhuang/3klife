// @spec-source → 戰場細節特效與整體 UX 優化清單 12/07 第 3 項（敵方大招預警 telegraph）
/**
 * EnemyUltTelegraphFx — 敵方奧義施放前的預告圈（View 層）。
 *
 * 零貼圖：一個 Graphics 畫紅色預告圈＋橘色光暈，整場只用一個節點、重複播放時重用（不每次配置新節點）。
 * 播放用 tween 改節點的 scale 與 UIOpacity，不逐幀重畫；時長與影格由 battle/shared/EnemyUltTelegraph.ts 決定。
 * 減少動態效果（3klife.reduceMotion）時改成靜態圈＋淡出。
 *
 * 預告不改奧義結算：由 BattleUIBridge 在敵方奧義的佇列最前面播，播完才接分鏡或招式演出。
 *
 * Unity 對照：一個 Telegraph 預製體（Graphics 圈＋Animator 曲線），由 Director 按需啟用、用完停用。
 */
import { Color, Graphics, Node, Tween, tween, UIOpacity, UITransform, Vec3 } from 'cc';
import {
  createSettleSlot, enemyUltTelegraphSteps, resolveEnemyUltTelegraphConfig, resolveTelegraphCenter, type EnemyUltTelegraphConfig,
} from '../shared/EnemyUltTelegraph';
import telegraphJson from '../../../resources/data/enemy-ult-telegraph.json';

export const ENEMY_ULT_TELEGRAPH_CONFIG: EnemyUltTelegraphConfig = resolveEnemyUltTelegraphConfig(telegraphJson);

export class EnemyUltTelegraphFx {
  private node: Node | null = null;
  private g: Graphics | null = null;
  private opacity: UIOpacity | null = null;
  private readonly settle = createSettleSlot();
  private readonly fill = new Color();
  private readonly stroke = new Color();
  private readonly centerPos = new Vec3();

  /**
   * 在 parent 覆蓋層上播一次預告圈，回傳播完（或被 stop 中斷）才 resolve 的 Promise。
   * anchorNode 為敵將頭像節點：圈會對準它的真實位置；沒有才用設定檔的頂列比例。
   * parent 無效時直接 resolve，不擋佇列；重播或 stop 時，上一次還在等的 Promise 會先 resolve。
   */
  public play(parent: Node | null, reduceMotion: boolean, anchorNode: Node | null = null, cfg: EnemyUltTelegraphConfig = ENEMY_ULT_TELEGRAPH_CONFIG): Promise<void> {
    if (!parent?.isValid) return Promise.resolve();
    this.settle.settle();
    const node = this.ensureNode(parent);
    const tf = parent.getComponent(UITransform);
    const w = tf?.width ?? 0;
    const h = tf?.height ?? 0;
    if (w <= 0 || h <= 0) return Promise.resolve();

    const diameter = Math.min(w, h) * cfg.sizeRatio;
    const radius = diameter / 2;
    let portrait: { x: number; y: number } | null = null;
    if (anchorNode?.isValid && tf) {
      tf.convertToNodeSpaceAR((anchorNode as unknown as { worldPosition: Vec3 }).worldPosition, this.centerPos);
      portrait = { x: this.centerPos.x, y: this.centerPos.y };
    }
    const c = resolveTelegraphCenter(cfg, w, h, tf?.anchorX ?? 0.5, tf?.anchorY ?? 0.5, portrait);
    node.setPosition(c.x, c.y, 0);
    node.setScale(cfg.ringScaleFrom, cfg.ringScaleFrom, 1);
    node.active = true;
    node.setSiblingIndex(parent.children.length - 1);

    const g = this.g!;
    g.clear();
    g.fillColor = this.fill.set(cfg.glowColor[0], cfg.glowColor[1], cfg.glowColor[2], cfg.glowAlpha);
    g.circle(0, 0, radius * 1.15);
    g.fill();
    g.lineWidth = Math.max(1, diameter * cfg.ringWidthRatio);
    g.strokeColor = this.stroke.set(cfg.color[0], cfg.color[1], cfg.color[2], 255);
    g.circle(0, 0, radius * 0.9);
    g.stroke();

    const op = this.opacity!;
    op.opacity = 0;
    const steps = enemyUltTelegraphSteps(cfg, reduceMotion);

    Tween.stopAllByTarget(node);
    Tween.stopAllByTarget(op);
    const scaleChain = tween(node);
    const alphaChain = tween(op);
    for (const s of steps) {
      scaleChain
        .call(() => node.setScale(s.scaleFrom, s.scaleFrom, 1))
        .to(s.sec, { scale: new Vec3(s.scaleTo, s.scaleTo, 1) });
      alphaChain.to(s.sec, { opacity: s.alpha });
    }
    return new Promise<void>(resolve => {
      this.settle.arm(resolve);
      scaleChain
        .call(() => { node.active = false; this.settle.settle(); })
        .start();
      alphaChain.start();
    });
  }

  /** 立即停止並隱藏（例如戰鬥結束或場景切換）；等待中的 Promise 會 resolve，不讓動畫佇列卡到逾時 */
  public stop(): void {
    if (this.node?.isValid) {
      Tween.stopAllByTarget(this.node);
      if (this.opacity) Tween.stopAllByTarget(this.opacity);
      this.node.active = false;
    }
    this.settle.settle();
  }

  private ensureNode(parent: Node): Node {
    if (this.node?.isValid && this.node.parent === parent) return this.node;
    if (this.node?.isValid) this.node.destroy();
    const node = new Node('EnemyUltTelegraph');
    node.layer = parent.layer;
    node.addComponent(UITransform);
    this.opacity = node.addComponent(UIOpacity);
    this.g = node.addComponent(Graphics);
    parent.addChild(node);
    node.active = false;
    this.node = node;
    return node;
  }
}
