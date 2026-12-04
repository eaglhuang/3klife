// @spec-source → 見 docs/cross-reference-index.md；效能：戰場首次著色器編譯卡頓（PROG-2-10590，F3）
/**
 * BattleShaderWarmup — 戰前把「第一次繪製才會編譯」的 GPU 著色器先編譯好。
 *
 * 實測（無頭 Chrome＋SwiftShader，longtask 與 GL 呼叫掛鉤）：戰場中首次部署單位、首次開奧義選單、首次放招，
 * 各有 100～270 ms 的 longtask，來源是 WebGL2 著色器 getShaderParameter 阻塞（引擎在第一次記錄該著色器的繪製時才編譯）：
 * - builtin-unlit（陰影網格；陣營光環的 USE_INSTANCING 變體）
 * - unit-base（單位網格；受擊 rim／死亡溶解的實例屬性）
 * - builtin-clear-stencil（任何 Mask 第一次繪製；奧義選單的捲動清單）
 * - vfx-buff-quad（第一次增減益特效）
 * - builtin-particle（3D 粒子，三種變體：一般、拉伸＋世界座標、RotationOvertime 旋轉模組）
 * 舊的 MaterialSystem.warmupCritical 把暖機節點放在 (99999,99999,99999)，被視錐裁掉、根本不會記錄繪製，所以沒有編譯效果。
 *
 * 做法：載入畫面還蓋著時，依序（每項等 2 個繪製幀，讓編譯卡頓分散在不同幀）於鏡頭前放極小的暖機節點，
 * 真的讓引擎記錄一次繪製，隨即銷毀。編譯結果留在 GPU 程式快取，不增加常駐 JS 記憶體。
 * 另外：我方手牌兵種的 3D 兵模 prefab 在第一次部署時才載入，貼圖上傳（騎兵 2048²）卡 180～260 ms，改在載入畫面時先載。
 * 只載手牌兵種（部署後本來就會常駐）；沒部署的兵種會多佔貼圖記憶體。敵方兵模實測上傳小於 50 ms，不預載。
 * 只預熱實測會卡的變體；沒實測到的特效變體仍可能在首次出現時編譯（報告「未涵蓋」）。
 *
 * Unity 對照：ShaderVariantCollection.WarmUp()。
 */
import { Camera, Color, Director, EffectAsset, Graphics, Layers, Mask, Material, MeshRenderer, Node, RenderRoot2D, UITransform, Vec3, director, gfx, isValid, primitives, resources, utils } from 'cc';
import type { TroopType } from '../../core/config/Constants';
import { GENERAL_SUBFACTION_MAP, SubFaction, TROOP_UNIT_ASSET_CATALOG, getTroopSubFactionPrefabPath } from '../../core/config/UnitAssetCatalog';
import { services } from '../../core/managers/ServiceLoader';
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';

/** 暖機用粒子預製（VFX 池 id）：各自代表一種 builtin-particle 變體 */
export const SHADER_WARM_PARTICLE_IDS: readonly string[] = [
  'p3d_cfxr_hit_yellow', // 一般（受擊火花）
  'p3d_cfxr_slash_ray', // 拉伸＋世界座標
  'p3d_box_hit', // 旋轉模組（RotationOvertime）
];

/** 單項暖機等待的繪製幀數（第 1 幀記錄繪製並編譯，第 2 幀確保完成） */
const WARM_FRAMES = 2;
/** 等不到繪製幀（導演暫停）時的保底毫秒數 */
const FRAME_WAIT_TIMEOUT_MS = 1500;
/** 單一資源載入最多讓載入畫面多等的毫秒數；逾時就放行，部署時照舊現載 */
const ASSET_WAIT_TIMEOUT_MS = 5000;

export interface ShaderWarmReport {
  steps: Array<{ name: string; ms: number; ok: boolean }>;
  totalMs: number;
}

function waitFrames(n: number): Promise<void> {
  return new Promise<void>((resolve) => {
    let left = n;
    let done = false;
    const finish = (): void => { if (!done) { done = true; resolve(); } };
    const timer = setTimeout(finish, FRAME_WAIT_TIMEOUT_MS);
    const tick = (): void => {
      left -= 1;
      if (left <= 0) { clearTimeout(timer); finish(); return; }
      director.once(Director.EVENT_AFTER_DRAW, tick);
    };
    director.once(Director.EVENT_AFTER_DRAW, tick);
  });
}

function withTimeout<T>(p: Promise<T>): Promise<T | null> {
  return new Promise<T | null>((resolve, reject) => {
    const timer = setTimeout(() => resolve(null), ASSET_WAIT_TIMEOUT_MS);
    p.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

/** 取 3D 鏡頭正前方一點，暖機網格／粒子放這裡才不會被視錐裁掉 */
function worldPointInFrontOfCamera(): Vec3 {
  const scene = director.getScene();
  const cams = scene ? scene.getComponentsInChildren(Camera) : [];
  const cam = cams.find((c) => c.enabled && c.node.activeInHierarchy && (c.visibility & Layers.Enum.DEFAULT) !== 0);
  if (!cam) return new Vec3(0, 0, 0);
  const ortho = cam.projection === Camera.ProjectionType.ORTHO;
  const dist = ortho ? (cam.near + cam.far) / 2 : Math.min(Math.max(cam.near * 3, 4), cam.far * 0.5);
  const fwd = cam.node.forward;
  const p = cam.node.worldPosition;
  return new Vec3(p.x + fwd.x * dist, p.y + fwd.y * dist, p.z + fwd.z * dist);
}

async function warmUnlitAndUnitBase(host: Node, at: Vec3, buffEffect: EffectAsset | null): Promise<void> {
  const mesh = utils.MeshUtils.createMesh(primitives.box({ width: 0.001, height: 0.001, length: 0.001 }));
  const root = new Node('__shaderWarm3D');
  root.layer = Layers.Enum.DEFAULT;
  host.addChild(root);
  root.setWorldPosition(at);
  const mats: Material[] = [];
  try {
    // builtin-unlit 透明、雙面兩個變體：一般（陰影／木筏）與 USE_INSTANCING（陣營光環，與 UnitRenderer 同設定）
    for (const instanced of [false, true]) {
      const unlit = new Material();
      unlit.initialize({
        effectName: 'builtin-unlit',
        technique: 1,
        defines: instanced ? { USE_INSTANCING: true } : undefined,
        states: { rasterizerState: { cullMode: gfx.CullMode.NONE } },
      });
      unlit.setProperty('mainColor', new Color(0, 0, 0, 1));
      mats.push(unlit);
      const a = new Node(instanced ? 'unlitInstanced' : 'unlit');
      a.layer = Layers.Enum.DEFAULT;
      root.addChild(a);
      const mrA = a.addComponent(MeshRenderer);
      mrA.mesh = mesh;
      mrA.setSharedMaterial(unlit, 0);
    }
    // vfx-buff-quad：各 technique 只差混合狀態，著色器程式相同，編一次即可
    if (buffEffect) {
      const buff = new Material();
      buff.initialize({ effectAsset: buffEffect });
      buff.setProperty('mainColor', new Color(0, 0, 0, 1));
      mats.push(buff);
      const v = new Node('buffQuad');
      v.layer = Layers.Enum.DEFAULT;
      root.addChild(v);
      const mrV = v.addComponent(MeshRenderer);
      mrV.mesh = mesh;
      mrV.setSharedMaterial(buff, 0);
    }
    // unit-base：經 MaterialSystem 綁定，與單位網格同一變體
    const b = new Node('unitBase');
    b.layer = Layers.Enum.DEFAULT;
    root.addChild(b);
    const mrB = b.addComponent(MeshRenderer);
    mrB.mesh = mesh;
    services().material.bindUnit('__shaderWarm', 'unit-base', mrB);
    await waitFrames(WARM_FRAMES);
  } finally {
    services().material.releaseUnit('__shaderWarm');
    if (isValid(root)) root.destroy();
    for (const m of mats) m.destroy();
    mesh.destroy();
  }
}

function loadBuffEffect(): Promise<EffectAsset | null> {
  return new Promise((resolve) => resources.load('effects/vfx-buff-quad', EffectAsset, (err, asset) => resolve(err ? null : asset)));
}

/** 與 UnitRenderer.loadTroopPrefab 同順序：子陣營 prefab → 預設 prefab；走 ResourceManager 快取，部署時直接命中 */
async function preloadTroopPrefab(type: TroopType, generalId: string): Promise<void> {
  const entry = TROOP_UNIT_ASSET_CATALOG[type];
  if (!entry) return;
  const path = getTroopSubFactionPrefabPath(type, GENERAL_SUBFACTION_MAP[generalId] ?? SubFaction.Shu);
  try {
    await services().resource.loadPrefab(path);
  } catch (e) {
    if (!entry.prefabPath || entry.prefabPath === path) throw e;
    await services().resource.loadPrefab(entry.prefabPath);
  }
}

/** 任何 Mask 第一次繪製會編譯 builtin-clear-stencil（奧義選單捲動清單等）。放在獨立的 RenderRoot2D 下，不受戰場 Canvas 的 UIOpacity=0 影響。 */
async function warmMask(anchor: Node | null): Promise<void> {
  const scene = director.getScene();
  if (!scene) return;
  const root = new Node('__shaderWarmUI');
  root.layer = Layers.Enum.UI_2D;
  root.addComponent(UITransform).setContentSize(4, 4);
  root.addComponent(RenderRoot2D);
  scene.addChild(root);
  if (anchor && isValid(anchor)) root.setWorldPosition(anchor.worldPosition);
  try {
    const m = new Node('mask');
    m.layer = Layers.Enum.UI_2D;
    m.addComponent(UITransform).setContentSize(2, 2);
    m.addComponent(Mask);
    root.addChild(m);
    const g = new Node('fill');
    g.layer = Layers.Enum.UI_2D;
    g.addComponent(UITransform).setContentSize(2, 2);
    const gr = g.addComponent(Graphics);
    gr.fillColor = new Color(255, 255, 255, 1);
    gr.rect(-1, -1, 2, 2);
    gr.fill();
    m.addChild(g);
    await waitFrames(WARM_FRAMES);
  } finally {
    if (isValid(root)) root.destroy();
  }
}

async function warmParticle(host: Node, at: Vec3, poolId: string): Promise<boolean> {
  const pool = services().pool;
  if (!pool.isRegistered(poolId)) return false;
  const node = pool.acquire(poolId);
  if (!node) return false;
  node.layer = Layers.Enum.DEFAULT;
  host.addChild(node);
  node.setWorldPosition(at);
  node.setScale(0.001, 0.001, 0.001);
  node.active = true;
  try {
    await waitFrames(WARM_FRAMES);
  } finally {
    pool.release(poolId, node);
  }
  return true;
}

/**
 * 依序暖機。任何一步失敗只警告、不擋戰場載入。
 * @param host 戰場根節點（暖機節點掛在其下，結束即銷毀）
 * @param uiAnchor 戰場 Canvas 節點（取世界座標讓 Mask 暖機落在 UI 鏡頭視野中央）
 * @param playerGeneralId 我方主將（決定兵模子陣營）
 * @param handCards 我方手牌虎符（只預載這些兵種的兵模）
 */
export async function warmBattleShaders(host: Node, uiAnchor: Node | null, playerGeneralId: string,
  handCards: ReadonlyArray<{ unitType?: string | null }>): Promise<ShaderWarmReport> {
  const report: ShaderWarmReport = { steps: [], totalMs: 0 };
  const t0 = performance.now();
  const run = async (name: string, fn: () => Promise<unknown>): Promise<void> => {
    const s = performance.now();
    let ok = true;
    try { await fn(); } catch (e) { ok = false; UCUFLogger.warn(LogCategory.BATTLE, `[BattleShaderWarmup] ${name} 暖機失敗`, e); }
    report.steps.push({ name, ms: performance.now() - s, ok });
  };
  const at = worldPointInFrontOfCamera();
  const troops = new Set(handCards.map((c) => c.unitType?.trim().toLowerCase()).filter((t): t is string => !!t));
  // 一次載一種，貼圖上傳分散在不同幀
  for (const t of troops) await run(`troop:${t}`, () => withTimeout(preloadTroopPrefab(t as TroopType, playerGeneralId)));
  await run('unlit+buff+unit-base', async () => warmUnlitAndUnitBase(host, at, await withTimeout(loadBuffEffect())));
  await run('mask', () => warmMask(uiAnchor));
  for (const id of SHADER_WARM_PARTICLE_IDS) await run(id, () => warmParticle(host, at, id));
  report.totalMs = performance.now() - t0;
  UCUFLogger.info(LogCategory.BATTLE, `[BattleShaderWarmup] 完成 ${report.totalMs.toFixed(0)}ms：${report.steps.map((s) => `${s.name}=${s.ms.toFixed(0)}`).join(' ')}`);
  return report;
}
