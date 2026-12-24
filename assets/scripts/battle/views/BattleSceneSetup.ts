import { UCUFLogger, LogCategory } from "../../core/utils/UCUFLogger";
import { IDeployRuntimeLike } from '../../shared/interfaces/IBattleUIComponents';
// @spec-source → 見 docs/cross-reference-index.md
// [UCUF M9] 從 BattleScene.ts 提取的場景設置函數。
// 所有函數僅依賴傳入的 Cocos Node 參數，不持有 BattleScene 實例引用。
// Unity 對照：BattleCameraSetup + BattleSceneInitializer 靜態工具類別

import { Camera, Layers, Node, UITransform, Sprite, Button, Label, Color, JsonAsset, Rect, Vec3, resources, view } from "cc";
import { supportsPortraitBattle } from '../../core/systems/BattlePhoneLayout';
import { battleCameraFovForAspect } from "../shared/PortraitBattleCamera";

import { BattleTactic, TroopType } from "../../core/config/Constants";
import { SceneBackground } from "./SceneBackground";
import { battleTr } from "../../core/managers/BattleTr";

import { resolveBattleSceneBackgroundId } from "../shared/BattleSceneMode";
import {
  BATTLE_BOARD_VIEW_PATH, DEFAULT_BATTLE_BOARD_VIEW, computeBoardViewTransform, parseBattleBoardViewConfig,
  type BattleBoardViewConfig, type BoardViewTransform,
} from "../../core/systems/BattleBoardView";
import type { BoardRenderer } from "./BoardRenderer";

// ─── 兵種名稱 ───────────────────────────────────────────────────────────────

/**
 * 將 TroopType enum 轉換為繁體中文兵種名稱。
 * Unity 對照：TroopNameResolver.Resolve(type)
 */
export function troopName(type: TroopType): string {
  if (type === TroopType.Cavalry)  return battleTr("battle.troop.cavalry", "騎兵");
  if (type === TroopType.Infantry) return battleTr("battle.troop.infantry", "步兵");
  if (type === TroopType.Shield)   return battleTr("battle.troop.shield", "盾兵");
  if (type === TroopType.Archer)   return battleTr("battle.troop.archer", "弓兵");
  if (type === TroopType.Pikeman)  return battleTr("battle.troop.pikeman", "長槍兵");
  if (type === TroopType.Engineer) return battleTr("battle.troop.engineer", "工兵");
  if (type === TroopType.Medic)    return battleTr("battle.troop.medic", "醫護兵");
  return battleTr("battle.troop.navy", "水軍");
}

// ─── 相機設置 ───────────────────────────────────────────────────────────────

/**
 * 為 3D 棋盤尋找或建立 Main Camera，並配置為 DEPTH_ONLY + PERSPECTIVE。
 * 同時將 Canvas 下的 UI Camera 設為 DEPTH_ONLY，讓 3D 底層正常透出。
 *
 * Unity 對照：BattleCameraSetup.ConfigureMainCamera()
 *
 * @param sceneRoot  `this.node.scene!` — 場景根節點
 * @param canvas     `this.getCanvasNode()` — Canvas 節點（可為 null）
 */
const BATTLE_BASE_FOV_DEG = 30;

/** 直式視窗加大垂直 FOV（橫式不變），見 battleCameraFovForAspect */
function applyPortraitAwareFov(cam: Camera): void {
  const vis = view.getVisibleSize();
  if (!(vis.width > 0) || !(vis.height > 0)) return;
  // 手機直拿由 PhonePortraitBoard 縮放並左右拖曳，視角要和橫拿相同，底圖磚線才對得上
  const frame = view.getFrameSize();
  cam.fov = supportsPortraitBattle(frame.width, frame.height) ? BATTLE_BASE_FOV_DEG : battleCameraFovForAspect(BATTLE_BASE_FOV_DEG, vis.width / vis.height);
}

let fovResizeHandler: (() => void) | null = null;
function bindFovToCanvasResize(cam: Camera): void {
  if (fovResizeHandler) view.off('canvas-resize', fovResizeHandler);
  const handler = (): void => {
    if (!cam.isValid) { view.off('canvas-resize', handler); if (fovResizeHandler === handler) fovResizeHandler = null; return; }
    applyPortraitAwareFov(cam);
  };
  fovResizeHandler = handler;
  view.on('canvas-resize', handler);
}

export function setupCameraForBoard(sceneRoot: Node, canvas: Node | null): void {
  // ── 尋找場景中預設的 Main Camera 來作為 3D 棋盤攝影機 ──────────────
  // 對照 Unity：直接調整預設的 Main Camera，不要再額外建新的 Camera 避免重複。
  let cam3dNode = sceneRoot.getChildByName("Main Camera");
  if (!cam3dNode) {
    UCUFLogger.warn(LogCategory.LIFECYCLE, '[BattleSceneSetup] 找不到 Main Camera，將回退建立新的 Camera');
    cam3dNode = new Node("Main Camera");
    sceneRoot.addChild(cam3dNode);
  }

  // 確保它在 DEFAULT layer
  cam3dNode.layer = Layers.Enum.DEFAULT;

  const cam = cam3dNode.getComponent(Camera) ?? cam3dNode.addComponent(Camera);

  // 透視投影，固定使用對齊示意圖後的相機參數
  cam.projection = Camera.ProjectionType.PERSPECTIVE;
  cam.fov        = BATTLE_BASE_FOV_DEG;
  applyPortraitAwareFov(cam);
  bindFovToCanvasResize(cam);
  cam.near       = 0.5;
  cam.far        = 500;

  // 只渲染 DEFAULT layer 的節點（包含場景與棋盤 MeshRenderer）；
  // UI 會由 Canvas 下的 UI Camera 負責。
  cam.visibility     = Layers.Enum.DEFAULT;
  cam.targetTexture  = null;

  // DEPTH_ONLY：只清深度緩衝，讓 BGCamera（priority=-1）所畫的背景底圖透出來。
  // 對照 Unity：Main Camera ClearFlags = Depth only（背景已由 Background Camera 負責）。
  cam.clearFlags = Camera.ClearFlag.DEPTH_ONLY;

  // ── Canvas 相機不清色，3D 底層才透得出來 ──────────────────────────
  if (canvas) {
    const uiCamNode = canvas.getChildByName("Camera");
    const uiCam = uiCamNode
      ? uiCamNode.getComponent(Camera)
      : canvas.getComponentInChildren(Camera);
    if (uiCam) {
      // 不用 DEPTH_ONLY：實測 DEPTH_ONLY 的 UI 相機會沿用棋盤主相機的視口（縮過的 rect），
      // 造成底排與右側按鈕被整體上推、可見位置與命中框錯開。DONT_CLEAR 不清色也不清深度，
      // UI 仍疊在 BGCamera 與棋盤之上，且視口維持整個螢幕。
      uiCam.clearFlags     = Camera.ClearFlag.DONT_CLEAR;
      uiCam.targetTexture  = null;
      // Canvas 預設相機的可見層含 DEFAULT，3D 棋盤／陣營環／陰影會被 Main Camera 與 UI 相機各畫一次（PROG-2-10338 實測 3D draw 全部加倍）。
      // 戰場的 2D 節點一律在 UI_2D 層，所以 UI 相機拿掉 DEFAULT 只少畫重複的 3D，畫面不變。
      uiCam.visibility &= ~Layers.Enum.DEFAULT;
    }
  }

  UCUFLogger.debug(LogCategory.LIFECYCLE,
    `[BattleSceneSetup] Main Camera 目前參數` +
    ` pos=(${cam3dNode.position.x.toFixed(3)}, ${cam3dNode.position.y.toFixed(3)}, ${cam3dNode.position.z.toFixed(3)})` +
    ` rot=(${cam3dNode.eulerAngles.x.toFixed(3)}, ${cam3dNode.eulerAngles.y.toFixed(3)}, ${cam3dNode.eulerAngles.z.toFixed(3)})` +
    ` fov=${cam.fov}°`,
  );
}

// ─── 棋盤上移讓位（PROG-2-10567） ────────────────────────────────────────────

function loadBoardViewConfig(): Promise<BattleBoardViewConfig> {
  return new Promise((resolve) => {
    resources.load(BATTLE_BOARD_VIEW_PATH, JsonAsset, (err, asset) => {
      resolve(err || !asset ? DEFAULT_BATTLE_BOARD_VIEW : parseBattleBoardViewConfig(asset.json));
    });
  });
}

/**
 * 量棋盤四個外角在「未變換」主相機下的垂直範圍（畫面高度比例、由上算）。
 * 先把視口還原成整個畫面再投影；Main Camera 是垂直 FOV，這個比例與長寬比、解析度無關。
 */
function measureBoardExtent(cam: Camera, board: BoardRenderer): { top: number; bottom: number } | null {
  cam.rect = new Rect(0, 0, 1, 1);
  const camera = cam.camera;
  camera.update(true);
  const height = camera.height;
  if (!(height > 0)) return null;
  const half = board.cellSize / 2;
  const corners: Vec3[] = [];
  const lanes = [0, board.cols - 1];
  const depths = [0, board.rows - 1];
  for (const lane of lanes) {
    for (const depth of depths) {
      const c = board.getCellWorldPosition(lane, depth);
      for (const dx of [-half, half]) for (const dz of [-half, half]) corners.push(new Vec3(c.x + dx, c.y, c.z + dz));
    }
  }
  let top = Infinity;
  let bottom = -Infinity;
  const out = new Vec3();
  for (const p of corners) {
    cam.worldToScreen(p, out);
    const ny = 1 - out.y / height;
    if (ny < top) top = ny;
    if (ny > bottom) bottom = ny;
  }
  return Number.isFinite(top) && Number.isFinite(bottom) ? { top, bottom } : null;
}

/**
 * 棋盤上移讓位：棋盤（Main Camera 視口）與地板底圖（BGMesh 材質 tilingOffset）套用同一個相似變換，
 * 最下排綠格完整露在底排之上、最遠端頂點不頂到 HUD，格線仍貼在底圖磚線上。
 * 參數在 data/battle-board-view.json；棋盤已在比例帶內或功能關閉時不動。
 */
export async function applyBoardViewLayout(
  sceneRoot: Node,
  board: BoardRenderer | null,
  bg: SceneBackground | null,
): Promise<BoardViewTransform | null> {
  const camNode = sceneRoot.getChildByName("Main Camera");
  const cam = camNode?.getComponent(Camera);
  if (!cam || !board) return null;
  const cfg = await loadBoardViewConfig();
  const extent = measureBoardExtent(cam, board);
  if (!extent) return null;
  const t = computeBoardViewTransform(extent, cfg);
  cam.rect = new Rect(t.viewport.x, t.viewport.y, t.viewport.width, t.viewport.height);
  cam.camera.update(true);
  bg?.applyBoardView(t);
  UCUFLogger.info(LogCategory.BATTLE,
    `[BattleSceneSetup] 棋盤上移 extent=(${extent.top.toFixed(4)}, ${extent.bottom.toFixed(4)}) identity=${t.identity} scale=${t.scale.toFixed(4)} offsetY=${t.offsetY.toFixed(4)}`);
  return t;
}

// ─── 場景背景 ───────────────────────────────────────────────────────────────

/**
 * 在場景根節點下建立或取得 SceneBackground 元件，並載入指定背景。
 * 回傳建立的元件，由呼叫端存入 `this.sceneBackground`。
 *
 * Unity 對照：SceneBackgroundManager.Initialize(backgroundId)
 *
 * @param sceneRoot    `this.node.scene!` — 場景根節點
 * @param backgroundId 來自 encounters.json 或 fallback 值
 */
export async function initSceneBackground(
  sceneRoot: Node,
  backgroundId: string,
): Promise<SceneBackground | null> {
  let bgNode = sceneRoot.getChildByName("SceneBackground");
  if (!bgNode) {
    bgNode = new Node("SceneBackground");
    sceneRoot.addChild(bgNode);
  }

  const bg = bgNode.getComponent(SceneBackground) ?? bgNode.addComponent(SceneBackground);
  await bg.loadBackground(backgroundId);
  return bg;
}

/**
 * 解析戰場背景底圖。
 * - 明確傳入的 backgroundId 優先。
 * - 水淹戰法優先切換為水域底圖。
 * - 夜襲 / 伏兵類戰法沒有指定背景時，預設切換為夜景底圖。
 * - 其餘情況回退為一般白天底圖。
 */
export function resolveSceneBackgroundId(
  explicitBackgroundId: string | null | undefined,
  encounterBackgroundId: string | null | undefined,
  battleTactic: BattleTactic,
): string {
  return resolveBattleSceneBackgroundId(explicitBackgroundId, encounterBackgroundId, battleTactic);
}

// ─── Debug UI：背景切換按鈕 ─────────────────────────────────────────────────

/**
 * 在 Canvas 下動態建立一個 Debug 用的背景切換按鈕（僅於非 Capture 模式下啟用）。
 *
 * Unity 對照：BattleSceneDebugUI.AddBackgroundSwitchButton()
 *
 * @param canvas          `getCanvasNode()` — Canvas 節點（可為 null，無 Canvas 則跳過）
 * @param sceneBackground  目前的 SceneBackground 元件（可為 null）
 * @param deployRuntime    目前的 deploy runtime，用於顯示 toast（可為 null）
 */
export function addBackgroundSwitchUI(
  canvas: Node | null,
  sceneBackground: SceneBackground | null,
  deployRuntime: IDeployRuntimeLike | null,
): void {
  if (!canvas) return;

  let debugRoot = canvas.getChildByName("DebugUI");
  if (!debugRoot) {
    debugRoot = new Node("DebugUI");
    debugRoot.layer = Layers.Enum.UI_2D;
    canvas.addChild(debugRoot);
  }

  const btnNode = new Node("BtnSwitchBG");
  btnNode.layer = Layers.Enum.UI_2D;
  debugRoot.addChild(btnNode);
  // 開發用按鈕放頂列左半的空檔（「展開教學」與戰場名稱之間），不壓在右上角功能鈕列上（PROG-2-10289）
  btnNode.setPosition(-450, 497, 0);

  const tf = btnNode.addComponent(UITransform);
  tf.setContentSize(150, 44);

  const sprite = btnNode.addComponent(Sprite);
  sprite.type = Sprite.Type.SIMPLE;
  sprite.sizeMode = Sprite.SizeMode.CUSTOM;
  sprite.color = new Color(40, 40, 40, 200);

  const labelNode = new Node("Label");
  labelNode.layer = Layers.Enum.UI_2D;
  btnNode.addChild(labelNode);
  const lbl = labelNode.addComponent(Label);
  lbl.string = battleTr("battle.bg.toggle", "切換背景");
  lbl.fontSize = 20;

  const btn = btnNode.addComponent(Button);
  let isNight = false;
  btn.node.on(Button.EventType.CLICK, () => {
    isNight = !isNight;
    const bgId = isNight ? "bg_normal_night" : "bg_normal_day";
    sceneBackground?.loadBackground(bgId).then(() => {
      const modeName = isNight ? battleTr("battle.bg.night", "夜晚") : battleTr("battle.bg.day", "白天");
      deployRuntime?.showToast(battleTr("battle.bg.switched", "背景已切換為：{0}", modeName));
    });
  });
}
