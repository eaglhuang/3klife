/**
 * BattleUIInitializer.ts — 戰鬥 UI 元件自動建立輔助函式
 *
 * [Phase-2] 從 BattleScene.ts 抽取的 ensure* 方法群。
 * 每個函式接受「現有值 + 場景/節點參數」，回傳建立後的元件（或 null）。
 * 呼叫端負責把回傳值寫回對應的 @property 欄位。
 *
 * Unity 對照：LevelUIBootstrap / UIAutoBinder（自動根據命名慣例找 Inspector 未綁定的元件）
 */

import { UCUFLogger, LogCategory } from "../../core/utils/UCUFLogger";
import { Node, Camera, UITransform, Widget } from 'cc';
import type { IStrategistHudLike, ISupportRowLike } from '../../shared/interfaces/IBattleUIComponents';
import { BoardRenderer } from './BoardRenderer';
import { UnitRenderer } from './UnitRenderer';
import { GAME_CONFIG } from '../../core/config/Constants';


// ─────────────────────────────────────────────────────────────────────────────

/**
 * 統一 Deploy runtime：BattleScene 必須掛到新版 DeployComposite，缺失時直接 fail-fast。
 */
export async function ensureDeployPanelRuntime(
  deployHost: Node | null,
): Promise<any> {
  if (!deployHost) {
    throw new Error('[BattleScene] ensureDeployPanelRuntime: BattleScene.deployHost 未綁定；必須指向掛有 DeployComposite 的 DeployPanelHost 節點');
  }

  const composite = deployHost.getComponent('DeployComposite') as any;
  if (!composite) {
    throw new Error(`[BattleScene] ensureDeployPanelRuntime: ${deployHost.name} 缺少 DeployComposite；這是場景配置錯誤，不允許退回 legacy DeployPanel`);
  }

  await (composite as any).mount();
  UCUFLogger.info(LogCategory.LIFECYCLE, '[BattleScene] ensureDeployPanelRuntime: 採用 DeployComposite');
  return composite;
}

/**
 * Inspector 未綁定時，驗證 HUD 和 ResultPopup host 是否存在且已掛好必要 composite。
 *
 * HUD / Popup 視為乾淨 host：執行期只要求容器節點存在，
 * 其底下內容由 IBattleHUDLike / IResultPopupLike 自行建構。
 */
export function ensureHUD(
  existingHUD: any | null,
  existingResultPopup: any | null,
  canvas: Node | null,
): { hud: any | null; resultPopup: any | null } {
  let hud = existingHUD;
  let resultPopup = existingResultPopup;

  if (!hud) {
    const hudNode = canvas?.getChildByName("HUD");
    if (!hudNode) {
      throw new Error('[BattleScene] ensureHUD: 找不到 Canvas/HUD 節點；BattleScene.scene 必須提供靜態 HUD host');
    }

    const legacyHUD = hudNode.getComponent('BattleHUD');
    if (legacyHUD) {
      throw new Error('[BattleScene] ensureHUD: Canvas/HUD 仍掛 legacy BattleHUD；請改為 IBattleHUDLike');
    }

    hud = hudNode.getComponent('BattleHUDComposite') as any;
    if (!hud) {
      throw new Error('[BattleScene] ensureHUD: Canvas/HUD 缺少 IBattleHUDLike；不允許執行期自動補件');
    }

    UCUFLogger.info(LogCategory.LIFECYCLE, '[BattleScene] ensureHUD: 採用既有 IBattleHUDLike');
  }

  if (!resultPopup) {
    const popupNode = canvas?.getChildByName("Popup");
    if (!popupNode) {
      throw new Error('[BattleScene] ensureHUD: 找不到 Canvas/Popup 節點；BattleScene.scene 必須提供靜態 Popup host');
    }

    const legacyPopup = popupNode.getComponent('ResultPopup');
    if (legacyPopup) {
      throw new Error('[BattleScene] ensureHUD: Canvas/Popup 仍掛 legacy ResultPopup；請改為 IResultPopupLike');
    }

    resultPopup = popupNode.getComponent('ResultPopupComposite') as any;
    if (!resultPopup) {
      throw new Error('[BattleScene] ensureHUD: Canvas/Popup 缺少 IResultPopupLike；不允許執行期自動補件');
    }

    UCUFLogger.info(LogCategory.LIFECYCLE, '[BattleScene] ensureHUD: 採用既有 IResultPopupLike');
  }

  return { hud, resultPopup };
}

/**
 * Inspector 未綁定時，在 Canvas 下尋找或建立 BattleLogPanel 節點。
 *
 * [UI-2-0023] host 必須在 addComponent 前設定正確 Canvas 尺寸，且 Widget 拉滿 Canvas，
 * 避免子面板 Widget.updateAlignment() 以錯誤父尺寸計算導致節點跑出螢幕外。
 */
export function ensureBattleLogPanel(
  existing: any | null,
  canvas: Node | null,
): any | null {
  if (existing) return existing;
  if (!canvas) {
    throw new Error('[BattleScene] ensureBattleLogPanel: 找不到 Canvas 節點；BattleScene.scene 必須提供靜態 BattleLogPanel host');
  }

  const node = canvas.getChildByName('BattleLogPanel');
  if (!node) {
    throw new Error('[BattleScene] ensureBattleLogPanel: 找不到 Canvas/BattleLogPanel 節點；BattleScene.scene 必須提供靜態 BattleLogPanel host');
  }

  const panel = node.getComponent('BattleLogComposite') as any;
  if (!panel) {
    throw new Error('[BattleScene] ensureBattleLogPanel: Canvas/BattleLogPanel 缺少 IBattleLogLike；不允許執行期自動補件');
  }

  return panel;
}

/**
 * 建立戰場的智謀條與軍師摘要條（PROG-2-1851）。
 * 排在 HUD 之後、其他面板之前，結算等彈窗仍蓋在它上面。
 */
export function ensureStrategistHud(canvas: Node | null, hudNode: Node | null): IStrategistHudLike | null {
  if (!canvas) return null;
  const node = ensureFullCanvasChild(canvas, 'StrategistHud');
  if (hudNode?.parent === canvas) node.setSiblingIndex(hudNode.getSiblingIndex() + 1);
  // 依元件名稱掛載（battle 不直接引用 ui 層），類別由 ui/components/StrategistHudComposite 註冊
  const panel = (node.getComponent('StrategistHudComposite') ?? node.addComponent('StrategistHudComposite')) as unknown as IStrategistHudLike | null;
  if (!panel) return null;
  void panel.ensureMounted();
  return panel;
}

/**
 * 建立戰場最下方的輔助將領排（主戰場UI規格書 §2.6，PROG-2-10391）。
 * 層級：指揮層，疊在智謀條之上、其他提示層（Toast、教學面板、彈窗）之下；容器不撐滿 Canvas，
 * 只占底排那一條，所以其餘區域的觸控直接穿透到棋盤。
 */
export function ensureSupportRow(canvas: Node | null, belowNode: Node | null): ISupportRowLike | null {
  if (!canvas) return null;
  const node = canvas.getChildByName('SupportRow') ?? new Node('SupportRow');
  node.layer = canvas.layer;
  if (!node.parent) node.parent = canvas;
  if (belowNode?.parent === canvas) node.setSiblingIndex(belowNode.getSiblingIndex() + 1);
  // 依元件名稱掛載（battle 不直接引用 ui 層），類別由 ui/components/BattleSupportRowComposite 註冊
  return (node.getComponent('BattleSupportRowComposite') ?? node.addComponent('BattleSupportRowComposite')) as unknown as ISupportRowLike | null;
}

/**
 * 建立主將屬性戰法快覽小窗（主戰場UI規格補充 v3-5，PROG-2-1864）。
 * 放在 Canvas 最上層；平常不顯示，點 HUD 頭像時由 ShowGeneralQuickView 事件叫出。
 */
export function ensureGeneralQuickView(canvas: Node | null): Node | null {
  if (!canvas) return null;
  const node = ensureFullCanvasChild(canvas, 'GeneralQuickView');
  node.setSiblingIndex(canvas.children.length - 1);
  // 依元件名稱掛載（battle 不直接引用 ui 層），類別由 ui/components/GeneralQuickViewComposite 註冊
  const panel = (node.getComponent('GeneralQuickViewComposite') ?? node.addComponent('GeneralQuickViewComposite')) as unknown as { ensureMounted(): Promise<void> } | null;
  if (!panel) return null;
  void panel.ensureMounted();
  return node;
}

/** 在 Canvas 下找或建一個撐滿 Canvas 的節點 */
function ensureFullCanvasChild(canvas: Node, name: string): Node {
  const node = canvas.getChildByName(name) ?? new Node(name);
  node.layer = canvas.layer;
  if (!node.parent) node.parent = canvas;
  const canvasSize = canvas.getComponent(UITransform);
  const size = node.getComponent(UITransform) ?? node.addComponent(UITransform);
  if (canvasSize) size.setContentSize(canvasSize.contentSize);
  const widget = node.getComponent(Widget) ?? node.addComponent(Widget);
  widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
  widget.top = widget.bottom = widget.left = widget.right = 0;
  return node;
}

/**
 * Inspector 未綁定時，在 Canvas 根節點下尋找或新建 IBattleScenePanelLike 節點。
 * IBattleScenePanelLike 是新版 UI 總調度器，串聯 TigerTallyPanel、ActionCommandPanel、UnitInfoPanel。
 */
export function ensureBattleScenePanel(
  existing: any | null,
  canvas: Node | null,
): any | null {
  if (existing) return existing;
  if (!canvas) {
    throw new Error('[BattleScene] ensureBattleScenePanel: 找不到 Canvas 節點；BattleScene.scene 必須提供靜態 IBattleScenePanelLike host');
  }

  const node = canvas.getChildByName('BattleScenePanel');
  if (!node) {
    throw new Error('[BattleScene] ensureBattleScenePanel: 找不到 Canvas/IBattleScenePanelLike 節點；BattleScene.scene 必須提供靜態 IBattleScenePanelLike host');
  }

  const panel = node.getComponent('BattleScenePanel') as any;
  if (!panel) {
    throw new Error('[BattleScene] ensureBattleScenePanel: Canvas/IBattleScenePanelLike 缺少 IBattleScenePanelLike component；不允許執行期自動補件');
  }

  UCUFLogger.info(LogCategory.LIFECYCLE, '[BattleScene] ensureBattleScenePanel: IBattleScenePanelLike 已就緒');
  return panel;
}

/** 將棋盤放在場景最外層，與邏輯棋盤同步格數與間距。 */
export function ensureBoardRenderer(
  existing: BoardRenderer | null,
  scene: any,
  boardGapRatio: number,
  boardTargetDepth: number,
): BoardRenderer | null {
  let br = existing;
  if (!br) {
    let node: Node | null = scene?.getChildByName("BoardRenderer") ?? null;
    if (!node) {
      node = new Node("BoardRenderer");
      scene?.addChild(node);
    }
    br = node!.getComponent(BoardRenderer) ?? node!.addComponent(BoardRenderer);
  }

  if (br) {
    br.cols = GAME_CONFIG.GRID_LANES;
    br.rows = GAME_CONFIG.GRID_DEPTH;
    const totalCellFactor = br.rows + Math.max(0, br.rows - 1) * boardGapRatio;
    br.cellSize = boardTargetDepth / totalCellFactor;
    br.cellGap = br.cellSize * boardGapRatio;
    br.rebuildBoard();
  }

  return br;
}

/** 建立或初始化 UnitRenderer，注入 boardRenderer / camera / canvas 依賴。 */
export function ensureUnitRenderer(
  existing: UnitRenderer | null,
  scene: any,
  boardRenderer: BoardRenderer | null,
  camera: Camera | null,
  canvas: Node | null,
): UnitRenderer | null {
  let ur = existing;
  if (!ur) {
    let node: Node | null = scene?.getChildByName("UnitRenderer") ?? null;
    if (!node) {
      node = new Node("UnitRenderer");
      scene?.addChild(node);
    }
    ur = node!.getComponent(UnitRenderer) ?? node!.addComponent(UnitRenderer);
  }

  ur?.initialize(boardRenderer, camera, canvas);
  return ur;
}
