// @spec-source → docs/agent-briefs/tasks/PROG/PROG-2-9410.md（放招手感：中央招式名橫幅）
/**
 * SkillNameBanner — 武將放招時畫面正中央的招式名短橫幅（PROG-2-9410；PROG-2-10459 由貼頂空帶改為中央）。
 *
 * 位置：由 BattleBannerLayoutData 的錨點＋比例規則決定（center＝正中央），不蓋 HUD 保留區。
 * 排隊／合併規則在 SkillBannerQueue（純邏輯）；這裡只負責畫與淡入淡出。
 * 全程只用一個節點（重複使用，不每次 new），淡入淡出走 tween，跟著戰場時間（x2 加速、QA 慢動作）一起變。
 */
import { Color, Graphics, Label, Node, Tween, UIOpacity, UITransform, tween, view } from 'cc';
import { BATTLE_BANNER_LAYOUT } from '../../core/data/BattleBannerLayoutData';
import { bannerCenterOffset } from '../../core/systems/BannerPlacement';
import { battleOverlayArbiter, FULLSCREEN_STORY_LAYER } from '../../core/systems/BattleOverlayPriority';
import { SKILL_CAST_TIMING, SkillBannerItem, SkillBannerQueue, skillBannerText } from '../shared/SkillCastPresentation';
import { services } from '../../core/managers/ServiceLoader';
import type { LineTranslate } from '../../core/systems/LineTranslate';

const BANNER_NODE = 'SkillNameBanner';
/** 優先序層級 id（battle-overlay-priority.json）：招式名橫幅在播時，回合橫幅以下的提示讓路（PROG-2-10331） */
const OVERLAY_LAYER = 'skillBanner';
const BANNER_WIDTH = 560; // PROG-2-10459：中央短橫幅（原 760 為貼頂全寬）
const BANNER_HEIGHT = 96;
const PORTRAIT_WIDTH_RATIO = 0.8;
const SIDE_COLORS: Record<SkillBannerItem['side'], { text: Color; edge: Color }> = {
  player: { text: new Color(255, 226, 140, 255), edge: new Color(90, 160, 255, 255) },
  enemy: { text: new Color(255, 170, 150, 255), edge: new Color(230, 70, 60, 255) },
};

/** 直拿時畫面很窄，照設計寬度畫字只剩 9px 左右：放大到佔畫面寬的 PORTRAIT_WIDTH_RATIO；橫拿維持原寸 */
export function skillBannerScale(visibleW: number, visibleH: number): number {
  return visibleH > visibleW ? Math.max(1, (visibleW * PORTRAIT_WIDTH_RATIO) / BANNER_WIDTH) : 1;
}

/** 招式名橫幅的翻譯器：走 i18n.tr，缺譯時回繁中原文 */
const bannerTr: LineTranslate = (key, zh, ...args) => services().i18n.tr(key, zh, ...args.map(String));

export class SkillNameBanner {
  private node: Node | null = null;
  private label: Label | null = null;
  private bg: Graphics | null = null;
  private fade: UIOpacity | null = null;
  private readonly queue = new SkillBannerQueue();
  private offOverlay: (() => void) | null = null;
  /** 勝敗橫幅出現過：整場戰鬥已結算，之後的招式名都是過期的，一律丟棄（destroy 時歸零） */
  private resultSeen = false;

  constructor(private readonly getParent: () => Node | null) {
    // PROG-2-10459：僅 QA 查詢參數 qa=1 時掛到 window，供瀏覽器截圖探針直接呼叫 push；預設不掛、不影響遊戲
    if (typeof window !== 'undefined' && /[?&]qa=1(&|$)/.test(window.location?.search ?? '')) {
      (window as unknown as { __qaSkillBanner?: SkillNameBanner }).__qaSkillBanner = this;
    }
  }

  /** 要求顯示一條招式名；正在顯示同一方的就合併，否則排隊。 */
  public push(item: SkillBannerItem): void {
    this.ensureSubscription();
    // 勝敗結算後、或勝敗橫幅正在場上：招式名直接丟棄，不排隊、不在結算後才冒出來
    if (!battleOverlayArbiter().admitsSkillName(Date.now(), this.resultSeen)) return;
    const result = this.queue.push(item, this.now());
    if (result === 'queued') return;
    const showing = this.queue.showing;
    if (!showing || !this.ensureNode()) { this.queue.clear(); return; }
    this.render(showing);
    this.play(result === 'show');
  }

  /** 訂閱登記簿：勝敗橫幅開播 → 立刻收掉招式名並清空排隊；回合橫幅開播 → 只清排隊（正在播的播完，回合橫幅等它）。 */
  private ensureSubscription(): void {
    if (this.offOverlay) return;
    this.offOverlay = battleOverlayArbiter().subscribe((e) => {
      const arb = battleOverlayArbiter();
      // 全屏劇情演出：招式名收掉並清排隊，但不是整場結算，不能設 resultSeen（演出後的招式名照常可播）
      if (e.layer === FULLSCREEN_STORY_LAYER) { this.hideNow(); }
      else if (arb.rankOf(e.layer) > arb.rankOf(OVERLAY_LAYER)) { this.resultSeen = true; this.hideNow(); }
      else if (e.layer === 'turnBanner') this.dropPending();
    });
  }

  private dropPending(): void {
    const cur = this.queue.showing;
    this.queue.clear();
    if (cur) this.queue.push({ side: cur.side, caster: cur.caster, names: [...cur.names], standalone: cur.standalone }, this.now());
  }

  private hideNow(): void {
    this.queue.clear();
    if (this.fade) { Tween.stopAllByTarget(this.fade); this.fade.opacity = 0; }
    battleOverlayArbiter().release(OVERLAY_LAYER);
  }

  public destroy(): void {
    this.offOverlay?.(); this.offOverlay = null; this.resultSeen = false;
    this.queue.clear();
    battleOverlayArbiter().release(OVERLAY_LAYER);
    if (this.fade) Tween.stopAllByTarget(this.fade);
    if (this.node?.isValid) this.node.destroy();
    this.node = null; this.label = null; this.bg = null; this.fade = null;
  }

  /** 牆上時鐘（秒）；只用來判斷合併時間窗，不影響動畫進度。 */
  private now(): number { return Date.now() / 1000; }

  private ensureNode(): boolean {
    const parent = this.getParent();
    if (!parent?.isValid) return false;
    // 節點仍有效：只在父節點換了時重新掛載，不重建（每次施放都保留同一個節點）
    if (this.node?.isValid) {
      if (this.node.parent !== parent) parent.addChild(this.node);
      return true;
    }
    const node = new Node(BANNER_NODE);
    node.layer = parent.layer;
    node.addComponent(UITransform).setContentSize(BANNER_WIDTH, BANNER_HEIGHT);
    this.fade = node.addComponent(UIOpacity);
    this.fade.opacity = 0;
    const bgNode = new Node(`${BANNER_NODE}Bg`);
    bgNode.layer = parent.layer;
    bgNode.addComponent(UITransform).setContentSize(BANNER_WIDTH, BANNER_HEIGHT);
    this.bg = bgNode.addComponent(Graphics);
    node.addChild(bgNode);
    const textNode = new Node(`${BANNER_NODE}Text`);
    textNode.layer = parent.layer;
    textNode.addComponent(UITransform).setContentSize(BANNER_WIDTH - 60, BANNER_HEIGHT);
    const label = textNode.addComponent(Label);
    label.fontSize = 50;
    label.lineHeight = 60;
    label.isBold = true;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.SHRINK;
    label.enableOutline = true;
    label.outlineColor = new Color(30, 18, 8, 255);
    label.outlineWidth = 3;
    this.label = label;
    node.addChild(textNode);
    parent.addChild(node);
    this.place(node);
    this.node = node;
    return true;
  }

  /** 依規則重算位置（每次顯示都算，畫面尺寸變了也跟著動） */
  private place(node: Node): void {
    const size = view.getVisibleSize();
    const k = skillBannerScale(size.width, size.height);
    node.setScale(k, k, 1);
    const o = bannerCenterOffset(BATTLE_BANNER_LAYOUT.skillBanner, size.width, size.height, BANNER_HEIGHT * k);
    node.setPosition(o.x, o.y, 0);
  }

  private render(item: SkillBannerItem): void {
    const colors = SIDE_COLORS[item.side];
    if (this.label) { this.label.string = skillBannerText(item, undefined, bannerTr); this.label.color = colors.text; }
    const g = this.bg;
    if (!g) return;
    g.clear();
    // 半透明暗帶，左右兩端各一條陣營色邊條
    g.fillColor = new Color(0, 0, 0, 170);
    g.rect(-BANNER_WIDTH / 2, -BANNER_HEIGHT / 2, BANNER_WIDTH, BANNER_HEIGHT);
    g.fill();
    g.fillColor = colors.edge;
    g.rect(-BANNER_WIDTH / 2, -BANNER_HEIGHT / 2, 8, BANNER_HEIGHT);
    g.rect(BANNER_WIDTH / 2 - 8, -BANNER_HEIGHT / 2, 8, BANNER_HEIGHT);
    g.fill();
  }

  /** fresh=true 從透明淡入；合併時直接保持全亮、重新計時停留。 */
  private play(fresh: boolean): void {
    const fade = this.fade;
    const node = this.node;
    if (!fade || !node?.isValid) return;
    Tween.stopAllByTarget(fade);
    this.place(node);
    node.setSiblingIndex(node.parent ? node.parent.children.length - 1 : 0);
    const t = SKILL_CAST_TIMING;
    if (!fresh) fade.opacity = 255;
    battleOverlayArbiter().claim(OVERLAY_LAYER, Date.now(), (t.bannerFadeInSec + t.bannerHoldSec + t.bannerFadeOutSec) * 1000);
    tween(fade)
      .to(fresh ? t.bannerFadeInSec : 0.05, { opacity: 255 })
      .delay(t.bannerHoldSec)
      .to(t.bannerFadeOutSec, { opacity: 0 })
      .call(() => {
        const next = this.queue.finish(this.now());
        if (next && !this.resultSeen) { this.render(next); this.play(true); return; }
        this.queue.clear();
        battleOverlayArbiter().release(OVERLAY_LAYER);
      })
      .start();
  }
}
