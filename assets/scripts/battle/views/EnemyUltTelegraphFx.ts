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
import { Graphics, Node, Tween, tween, UIOpacity, UITransform, Vec3 } from 'cc';
import {
  enemyUltTelegraphSteps, resolveEnemyUltTelegraphConfig, type EnemyUltTelegraphConfig,
} from '../shared/EnemyUltTelegraph';
import telegraphJson from '../../../resources/data/enemy-ult-telegraph.json';

export const ENEMY_ULT_TELEGRAPH_CONFIG: EnemyUltTelegraphConfig = resolveEnemyUltTelegraphConfig(telegraphJson);

export class EnemyUltTelegraphFx {
  private node: Node | null = null;
  private g: Graphics | null = null;
  private opacity: UIOpacity | null = null;

  /**
   * 在 parent 覆蓋層上播一次預告圈，回傳播完（或被 stop 中斷）才 resolve 的 Promise。
   * parent 無效時直接 resolve，不擋佇列。
   */
  public play(parent: Node | null, reduceMotion: boolean, cfg: EnemyUltTelegraphConfig = ENEMY_ULT_TELEGRAPH_CONFIG): Promise<void> {
    if (!parent?.isValid) return Promise.resolve();
    const node = this.ensureNode(parent);
    const tf = parent.getComponent(UITransform);
    const w = tf?.width ?? 0;
    const h = tf?.height ?? 0;
    if (w <= 0 || h <= 0) return Promise.resolve();

    const diameter = Math.min(w, h) * cfg.sizeRatio;
    const radius = diameter / 2;
    const x = (cfg.anchor[0] - (tf?.anchorX ?? 0.5)) * w;
    const y = (cfg.anchor[1] - (tf?.anchorY ?? 0.5)) * h;
    node.setPosition(x, y, 0);
    node.setScale(new Vec3(cfg.ringScaleFrom, cfg.ringScaleFrom, 1));
    node.active = true;
    node.setSiblingIndex(parent.children.length - 1);

    const g = this.g!;
    g.clear();
    g.fillColor.set(cfg.glowColor[0], cfg.glowColor[1], cfg.glowColor[2], cfg.glowAlpha);
    g.circle(0, 0, radius * 1.15);
    g.fill();
    g.lineWidth = Math.max(1, diameter * cfg.ringWidthRatio);
    g.strokeColor.set(cfg.color[0], cfg.color[1], cfg.color[2], 255);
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
      scaleChain
        .call(() => { node.active = false; resolve(); })
        .start();
      alphaChain.start();
    });
  }

  /** 立即停止並隱藏（例如戰鬥結束或場景切換） */
  public stop(): void {
    if (this.node?.isValid) {
      Tween.stopAllByTarget(this.node);
      if (this.opacity) Tween.stopAllByTarget(this.opacity);
      this.node.active = false;
    }
  }

  private ensureNode(parent: Node): Node {
    if (this.node?.isValid && this.node.parent === parent) return this.node;
    if (this.node?.isValid) this.node.destroy();
    const node = new Node('EnemyUltTelegraph');
    node.addComponent(UITransform);
    this.opacity = node.addComponent(UIOpacity);
    this.g = node.addComponent(Graphics);
    parent.addChild(node);
    node.active = false;
    this.node = node;
    return node;
  }
}
