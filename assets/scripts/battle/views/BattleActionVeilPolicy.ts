// @spec-source → issue 5456（戰場行動演出時藏操作介面）
/**
 * BattleActionVeilPolicy — 行動演出期間「藏哪些、何時藏／還原」的純邏輯（不依賴 cc，可單元測試）。
 *
 * 行動中 = 回合推進中（isAdvancingTurn）或戰鬥動畫佇列在播／排隊（isDrainingCombatVisual 或佇列非空）。
 * 兩者都結束才還原；中間空檔不還原，連續行動之間不閃。
 *
 * 藏的方式：只列名字（清單如下），命中才 active=false；清單外的節點一律不碰。
 * 承載流程或 schedule 的節點（BattleScene、TurnBanner、toast、天候、技能名橫幅、Popup、確認框、
 * 結算、教學、單挑邀請、跳過鈕、奧義演出、單位層）都不在清單內。
 */

/** 行動中的旗標快照（由 BattleUIBridge 每次同步時組出） */
export interface ActionVeilFlags {
  /** 回合推進中 */
  advancing: boolean;
  /** 戰鬥動畫佇列在播或還有排隊 */
  draining: boolean;
  /** 單挑邀請等玩家決定（尚未進入單挑演出） */
  duelInvitePending: boolean;
  /** 首戰教學卡開著 */
  tutorialOpen: boolean;
  /** 戰鬥已結束（結算畫面） */
  battleEnded: boolean;
}

/** 畫布節點的最小形狀（Cocos Node 與測試假節點都符合） */
export interface VeilNode {
  readonly name: string;
  active: boolean;
  readonly isValid: boolean;
  readonly children: readonly VeilNode[];
}

/**
 * 畫布第一層（Canvas 直屬子節點）要藏的節點。
 * - ActionCommandPanel：行動指令面板（結束回合、奧義、兵法、單挑鈕）— ActionCommandComposite；顯示值由 BattleScenePanel 依階段決定
 * - BattleLogPanel：戰報（內含加速、代打等戰報鈕）— BattleLogComposite
 * - DeployPanelHost：兵卡列（部署卡）— DeployComposite
 * - BattlePhoneOverlay：手機版面板層（選單、戰況、將領等面板）— BattlePhoneHud._root('BattlePhoneOverlay')
 */
export const CANVAS_HIDE_NAMES: readonly string[] = [
  'ActionCommandPanel',
  'BattleLogPanel',
  'DeployPanelHost',
  'BattlePhoneOverlay',
  // 以下由 BattleUIInitializer.ts:128-167、BattleScene.scene 與 BattleScene.ts:494-498 核對：
  'StrategistHud',        // 智謀條＋軍師摘要條（ensureStrategistHud，BattleUIInitializer.ts:130）
  'SupportRow',           // 底排輔助將領排＝武將選擇（ensureSupportRow，BattleUIInitializer.ts:146）
  'GeneralQuickView',     // 主將快覽小窗，點 HUD 頭像叫出（ensureGeneralQuickView，:160）
  'TigerTallyPanel',      // 虎符（兵卡）列，BattleScene.scene 直屬（TigerTallyComposite 檔不改，只藏節點）
  'TigerTallyDetailPanel',// 虎符詳情，由虎符列開（BattleScene.scene 直屬）
  'UnitInfoPanel',        // 點單位叫出的武將資訊（BattleScene.scene 直屬）
];
// 不藏、理由：BattleScene（承載流程與 schedule）、BattleScenePanel（內含首戰教學 FirstBattleOperationGuide 與教學導引，整包藏會擋教學；
// 其內操作子節點未逐一核對，故整包不碰）、VideoTest、gridDebugLabel（測試用，預設關）、EventSystem、Camera、Popup（結算／確認）、
// BattleSettings（設定頁，玩家自己開）、TurnBanner、ComboDeployHint（只顯示）、EnemyIntentView（敵方預告）、BattleActionVeilSync（無版面）。

/** 手機版常駐層（Canvas 直屬 BattlePhoneBase，BattlePhoneHud.ts:272）要藏的子節點；Bars（我方血條格）、Officer（主將頭像）、BattlePhonePlates 不在此列 */
export const CANVAS_PHONE_BASE_NODE_NAME = 'BattlePhoneBase';
export const PHONE_BASE_HIDE_NAMES: readonly string[] = [
  'Status',   // 回合牌（回合、天候）— BattlePhoneHud.ts:276
  'Menu',     // 選單鈕 — :281
  'SpBar',    // 軍師智謀條 — :274
  'Home',     // 回到我方 — :288
  'TimeLimit',// 時限快到展開 — :398-415（行動中由 BattlePhoneHud 讀旗標一併壓住）
  'LogShade', // 戰報遮罩 — :661/:674
];

/**
 * 橫屏（電腦／平板，畫布 HUD 節點，BattleHUDComposite；layout 見 assets/resources/ui-spec/layouts/battle-hud-main.json）要藏的節點名。
 * 以名字在 HUD 子樹內找。
 * 保留（我方）：PlayerInfoPlate 底板、PlayerSide 容器內的 PlayerPortrait（主將頭像）與 PlayerFortressLabel（血條數字）、
 *   PlayerFortressTitle／PlayerFortressBar（血條格）、PlayerVitalityBar（氣力條）、DefenseFortressBar、FortressBarsPlate、天候三件。
 * 藏（敵方與回合列）：PlayerName（我方名字，同在 PlayerSide 內，只藏名字不藏頭像）、CenterInfoPlate、EnemyInfoPlate、EnemySide、
 *   PlayerTallySetLabel、TurnLabel、EnemyFortressBar、EnemyFortressTitle、VsLabel、StrategistSummaryBand、BattleEnemyStrategistChip（BattleHUDComposite.ts:811）。
 */
export const HUD_NODE_NAME = 'HUD';
export const HUD_HIDE_NAMES: readonly string[] = [
  'PlayerName',
  'PlayerTallySetLabel',
  'CenterInfoPlate',
  'EnemyInfoPlate',
  'EnemySide',
  'TurnLabel',
  'EnemyFortressBar',
  'EnemyFortressTitle',
  'VsLabel',
  'StrategistSummaryBand',
  'BattleEnemyStrategistChip',
];

/** 行動中的藏起狀態，供其他程式（如手機版時限展開、將領面板）讀取：行動中不開面板、不展開時限 */
let actionVeiled = false;
export function setBattleActionVeiled(value: boolean): void { actionVeiled = value; }
export function isBattleActionVeiled(): boolean { return actionVeiled; }

/** 行動演出要不要藏（在 flags 的基礎上扣掉要保留玩家操作的情況） */
export function actionVeilWanted(flags: ActionVeilFlags): boolean {
  if (flags.duelInvitePending || flags.tutorialOpen || flags.battleEnded) return false;
  return flags.advancing || flags.draining;
}

/**
 * 找出這次要藏的節點（只回傳有效節點；名字不在清單就不碰）。
 * 每幀呼叫一次：藏著的節點若被別人打開，下一幀會再收回。
 */
export function collectVeilTargets<N extends VeilNode>(canvas: N): N[] {
  const out: N[] = [];
  for (const name of CANVAS_HIDE_NAMES) {
    const n = childNamed(canvas, name);
    if (n) out.push(n);
  }
  const hud = childNamed(canvas, HUD_NODE_NAME);
  if (hud) allNamedDeep(hud, HUD_HIDE_SET, out);
  const phone = childNamed(canvas, CANVAS_PHONE_BASE_NODE_NAME);
  if (phone) for (const name of PHONE_BASE_HIDE_NAMES) {
    const n = childNamed(phone, name);
    if (n) out.push(n);
  }
  return out;
}

const HUD_HIDE_SET: ReadonlySet<string> = new Set(HUD_HIDE_NAMES);

function childNamed<N extends VeilNode>(parent: N, name: string): N | null {
  for (const c of (parent.children ?? []) as readonly N[]) {
    if (c.name === name && c.isValid) return c;
  }
  return null;
}

function allNamedDeep<N extends VeilNode>(root: N, names: ReadonlySet<string>, out: N[]): void {
  for (const c of (root.children ?? []) as readonly N[]) {
    if (names.has(c.name) && c.isValid) out.push(c);
    allNamedDeep(c, names, out);
  }
}

/** 最小的藏／顯示介面（BattleActiveVeil 滿足它；測試用假物件） */
export interface ActionVeilTarget<N> {
  hide(canvas: N): void;
  /** 寫回攔過的節點，並請擁有者重畫（見 runVeilOwnerSettles） */
  show(): void;
}

/**
 * 還原後請各擁有者依目前狀態重畫（停掉半途的 tween、設終值）。
 * 每一項各自 try／catch：一項丟錯不擋其他項。回傳成功執行的項數（測試用）。
 */
export function runVeilOwnerSettles(settles: ReadonlyArray<() => void>): number {
  let ok = 0;
  for (const settle of settles) {
    try {
      settle();
      ok++;
    } catch {
      // 單一擁有者失敗不擋其他人重畫
    }
  }
  return ok;
}

/**
 * 驅動器：每次同步依 flags 決定藏或還原。
 * - 要藏：每次都呼叫 hide（新冒出來的節點、別人打開的節點都會再收）。
 * - 不要藏且之前藏著：呼叫一次 show 還原（含擁有者重畫）。
 * - reset：立刻還原（重打、離場）。
 */
export class ActionVeilDriver<N> {
  private _hidden = false;

  constructor(private readonly veil: ActionVeilTarget<N>) {}

  get hidden(): boolean { return this._hidden; }

  sync(canvas: N | null, flags: ActionVeilFlags): void {
    if (actionVeilWanted(flags)) {
      if (canvas == null) return;
      setBattleActionVeiled(true);
      // 先記為藏著：hide 中途丟例外時，之後的還原仍會被呼叫（節點不會永遠關著）
      this._hidden = true;
      this.veil.hide(canvas);
      return;
    }
    setBattleActionVeiled(false);
    if (!this._hidden) return;
    this._hidden = false;
    this.veil.show();
  }

  reset(): void {
    setBattleActionVeiled(false);
    this._hidden = false;
    this.veil.show();
  }
}
