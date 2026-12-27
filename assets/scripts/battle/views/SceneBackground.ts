
// @spec-source → 見 docs/cross-reference-index.md
import { zoomTiling, type ScreenZoom } from '../shared/DuelStaging';
import { UCUFLogger, LogCategory } from "../../core/utils/UCUFLogger";
import {
    _decorator, Component, Node, Camera, Color,
    MeshRenderer, Material, ImageAsset, Texture2D, JsonAsset, resources, gfx, Vec4
} from "cc";
import { utils, primitives, view } from "cc";
import { services } from "../../core/managers/ServiceLoader";
import type { Lease, ResourceScope } from "../../core/systems/ResourceScope";
import {
    type BoardViewTransform,
    backgroundNeedsMirror,
    backgroundSideShadeAlpha,
    computeBackgroundMeshScale,
    computeBackgroundTilingOffset,
    computeBackgroundWideFactor,
} from "../../core/systems/BattleBoardView";

const { ccclass } = _decorator;

/** 暗漸層貼圖寬度（像素） */
const SHADE_TEX_W = 256;

/** scene-backgrounds.json 中單條背景設定 */
interface BackgroundEntry {
    id: string;
    path: string;
    timeOfDay: string;
    label: string;
}

/**
 * SceneBackground — 場景背景底圖管理員
 *
 * ■ 對照 Unity：
 *   Unity 多相機疊加 → Cocos Camera.priority（數字越小越先渲染）。
 *   Background Camera (depth=-1, ClearFlags=Solid Color) + Unlit Quad Mesh
 *   等同建立一個「永遠在最底層」的背景相機。
 *
 * ■ 層級架構（渲染順序）：
 *   priority= -1 │ BGCamera (正交) → 渲染 BACKGROUND_LAYER → 背景底圖 Quad
 *   priority=  0 │ Main 3D Camera  → 渲染 DEFAULT layer   → 棋盤、棋子
 *   priority=  1 │ UI Camera       → 渲染 UI_2D layer     → HUD、面板
 *
 * ■ 為何用獨立 Camera + Layer 而非把圖放在 Canvas？
 *   Canvas 的 Sprite 是 UI_2D layer，由 UI Camera (priority=1) 渲染，
 *   永遠覆蓋在 3D 內容上方（即使 siblingIndex=0 也只是 UI 最底部）。
 *   獨立的 BGCamera (priority=-1) 才能讓背景真正「在 3D 物件之下」。
 *
 * ■ 天氣特效擴充可行性分析：
 *   ✅ 雨滴／雪花：掛 ParticleSystem 在 weatherRoot（BACKGROUND_LAYER），
 *                  由 BGCamera 渲染，不影響 3D 棋盤。
 *   ✅ 水窪／倒影：weatherRoot 下加 MeshRenderer Quad + 透明材質即可。
 *   ⚠️  動態陰影：需 Shadow Map 或 Projector，Cocos 3.x 支援但設定較複雜，
 *                  建議未來版本再實作。
 */
@ccclass("SceneBackground")
export class SceneBackground extends Component {
    /**
     * 背景專屬 Layer（User Layer bit 8 = 256）。
     * 對照 Unity：Layer 8 命名為 "Background"。
     * 只有 BGCamera.visibility 包含此 bit；
     * Main 3D Camera 與 UI Camera 均不包含，三者完全隔離不互擾。
     */
    private static readonly BG_LAYER = 1 << 8;

    /** 背景正交相機 */
    private bgCamera: Camera | null = null;

    /** 背景底圖的 MeshRenderer（3D Quad，不受光照影響） */
    private bgMeshRenderer: MeshRenderer | null = null;

    /** 背景底圖材質（builtin-unlit） */
    private bgMaterial: Material | null = null;

    /** 底圖貼圖（換背景時重新套用棋盤上移變換用） */
    private bgTexture: Texture2D | null = null;

    /** 棋盤上移讓位的相似變換（PROG-2-10567）；恆等或尚未設定時為 null */
    private boardView: BoardViewTransform | null = null;

    /** 目前握著的底圖租約（資源管理器 scope；換圖時 release 舊的，離場 dispose 全部還掉） */
    private heldLease: Lease<ImageAsset> | null = null;
    private resScope: ResourceScope | null = null;

    /** 鏡射補邊的暗漸層（與底圖同一個 Quad 大小，疊在底圖前） */
    private shadeNode: Node | null = null;
    private shadeTexture: Texture2D | null = null;
    private shadeMaterial: Material | null = null;

    /** 寬視窗係數 k = max(1, 視窗長寬比/16:9)；窄於 16:9 時為 1（見 computeBackgroundWideFactor） */
    private wideK = 1;

    /** 天氣特效根節點（預留給未來雨、雪、陰影等效果） */
    private weatherRoot: Node | null = null;

    onLoad(): void {
        this.setupBGCamera();
        this.setupBGMesh();
        this.setupWeatherRoot();
        // 視窗比例變了（轉向、縮放）就重算底圖，寬螢幕不留黑邊
        view.on("canvas-resize", this.applyBGMeshCover, this);
    }

    onDestroy(): void {
        view.off("canvas-resize", this.applyBGMeshCover, this);
        // 自己 new 出來的貼圖與材質：不銷毀會每場戰鬥多留約 4 MB（ImageAsset 仍由 resources 快取持有，不受影響）
        // 延到下一個 tick：同一幀還沒收完的渲染不要讀到已銷毀的貼圖
        const tex = this.bgTexture;
        const mat = this.bgMaterial;
        const shadeTex = this.shadeTexture;
        const shadeMat = this.shadeMaterial;
        // 離開戰場：範圍關閉時一併還掉底圖租約，之後回大廳可再載
        this.heldLease = null;
        this.resScope?.dispose();
        this.resScope = null;
        this.bgTexture = null;
        this.bgMaterial = null;
        this.shadeTexture = null;
        this.shadeMaterial = null;
        setTimeout(() => {
            if (tex?.isValid) tex.destroy();
            if (mat?.isValid) mat.destroy();
            if (shadeTex?.isValid) shadeTex.destroy();
            if (shadeMat?.isValid) shadeMat.destroy();
        }, 0);
    }

    // ─── 公開 API ──────────────────────────────────────────────────────────────

    /**
     * 根據 backgroundId 從 scene-backgrounds.json 讀取設定並載入底圖。
     * 在 BattleScene.start() 中呼叫；replay 時可再次呼叫以切換背景。
     */
    async loadBackground(id: string): Promise<void> {
        const entry = await this.fetchEntry(id);
        if (!entry) return;
        await this.applyTexture(entry.path, entry.label);
    }

    /**
     * 套用棋盤上移讓位的相似變換：底圖與棋盤（Main Camera 視口）同縮放同平移，格線才貼得上磚線。
     * 用材質 tilingOffset 做、不動 BGCamera 與天氣粒子；露出的邊用鏡射重複貼圖填滿。
     * 恆等變換（且視窗不寬於 16:9）時還原成 tiling(1,1)/offset(0,0)，貼圖回到一般重複模式。
     */
    private zoom: ScreenZoom | null = null;

    /** 單挑推鏡：底圖跟棋盤套同一個畫面縮放；null＝還原 */
    setZoom(zoom: ScreenZoom | null): void {
        this.zoom = zoom;
        this.syncBoardView();
    }

    applyBoardView(t: BoardViewTransform): void {
        this.boardView = t.identity ? null : t;
        this.syncBoardView();
    }

    /**
     * 目前棋盤變換的底圖 tilingOffset（不含寬視窗補償 k；量測與測試用）。
     * 實際送進材質的值見 computeBackgroundTilingOffset(棋盤變換, k)。
     */
    get tilingOffset(): readonly number[] {
        return this.boardView ? this.boardView.tilingOffset : [1, 1, 0, 0];
    }

    /**
     * 把「棋盤變換 + 寬視窗係數 k」換算成材質 tilingOffset，並依需要切換貼圖 wrap 模式。
     * 每次畫布尺寸改變（canvas-resize）、套用棋盤變換、換貼圖時都要呼叫，才能在變回窄視窗時正確還原。
     */
    private syncBoardView(): void {
        const t = this.boardView;
        const base = computeBackgroundTilingOffset(t, this.wideK);
        const [tx, ty, ox, oy] = this.zoom ? zoomTiling(base as [number, number, number, number], this.zoom) : base;
        this.bgMaterial?.setProperty("tilingOffset", new Vec4(tx, ty, ox, oy));
        this.paintSideShade(tx, ox);
        if (this.bgTexture) {
            const mode = backgroundNeedsMirror(t, this.wideK)
                ? Texture2D.WrapMode.MIRRORED_REPEAT
                : Texture2D.WrapMode.REPEAT;
            this.bgTexture.setWrapMode(mode, mode);
            // 材質綁定的是舊取樣器：只改貼圖的 wrap 不會生效，必須重新綁定貼圖
            this.bgMaterial?.setProperty("mainTexture", this.bgTexture);
        }
    }

    /** 取得天氣特效根節點（供外部掛載粒子系統、雨滴 Quad 等效果節點） */
    getWeatherRoot(): Node | null {
        return this.weatherRoot;
    }

    // ─── 私有：初始化 ──────────────────────────────────────────────────────────

    /**
     * 建立背景正交相機。
     * 對照 Unity：新增一個 Orthographic Camera，depth設為 -1，
     * ClearFlags=Solid Color，Culling Mask 只含 Background layer。
     */
    private setupBGCamera(): void {
        let camNode = this.node.getChildByName("BGCamera");
        if (!camNode) {
            camNode = new Node("BGCamera");
            this.node.addChild(camNode);
        }
        // 正交相機放在 +Z=10，預設 local forward 為 -Z → 朝向 z=0 的 BGMesh
        camNode.setPosition(0, 0, 10);

        const cam = camNode.getComponent(Camera) ?? camNode.addComponent(Camera);
        cam.projection  = Camera.ProjectionType.ORTHO;
        // SOLID_COLOR：優先清黑色，再由底圖 Quad 覆蓋（接手原本 Main Camera 的職責）
        cam.clearFlags  = Camera.ClearFlag.SOLID_COLOR;
        cam.clearColor  = new Color(0, 0, 0, 255);
        // orthoHeight=1 → 相機垂直可見範圍為 2 世界單位；BGMesh 縮放對應匹配
        cam.orthoHeight = 1;
        cam.near        = 0.1;
        cam.far         = 20;
        // 只渲染 BACKGROUND_LAYER：3D 棋盤（DEFAULT）與 UI（UI_2D）均不可見
        cam.visibility  = SceneBackground.BG_LAYER;
        // priority=-1 → 最先渲染（最底層）
        cam.priority    = -1;

        this.bgCamera = cam;
    }

    /**
     * 建立底圖 Quad Mesh。
     * 對照 Unity：建立一個 Plane GameObject 掛 MeshRenderer，
     * 材質使用 Unlit/Texture Shader，置於相機正前方使其填滿畫面。
     */
    private bgMeshNode: Node | null = null;

    private setupBGMesh(): void {
        let meshNode = this.node.getChildByName("BGMesh");
        if (!meshNode) {
            meshNode = new Node("BGMesh");
            this.node.addChild(meshNode);
        }

        // 此節點只有 BGCamera 看得到（同 BG_LAYER）
        meshNode.layer = SceneBackground.BG_LAYER;
        meshNode.setPosition(0, 0, 0);

        // 以 16:9 比例縮放 Quad，使其完整填滿 orthoHeight=1 的正交視野（寬視窗由 applyBGMeshCover 再補）：
        // 垂直可見範圍 = 2 世界單位 → meshScaleY=2（負號翻轉 UV，修正貼圖上下顛倒）
        // 水平可見範圍 = 2*(16/9) ≈ 3.556 → meshScaleX=3.556
        // 對照 Unity：primitives.quad() UV (0,0) 在左下，但引擎座標 Y 朝上，需翻轉
        this.bgMeshNode = meshNode;
        this.setupSideShade();
        this.applyBGMeshCover();

        const mr = meshNode.getComponent(MeshRenderer) ?? meshNode.addComponent(MeshRenderer);
        // primitives.quad()：以原點為中心的單位四邊形，UV (0,0)~(1,1)
        mr.mesh = utils.MeshUtils.createMesh(primitives.quad());

        // builtin-unlit：純貼圖渲染，不受場景光照影響
        // 對照 Unity：Unlit/Texture shader
        // ⚠️ 必須在 defines 中開啟 USE_TEXTURE，否則 shader 忽略 mainTexture，只輸出白色 mainColor
        const mat = new Material();
        mat.initialize({
            effectName: "builtin-unlit",
            defines: { USE_TEXTURE: true },
            states: {
                rasterizerState: { cullMode: gfx.CullMode.NONE },
                depthStencilState: { depthTest: false, depthWrite: false },
            }
        });
        mr.setSharedMaterial(mat, 0);

        this.bgMeshRenderer = mr;
        this.bgMaterial = mat;
    }

    /**
     * 依視窗長寬比設定底圖 Quad 與材質 tiling（canvas-resize 時重算）。
     *
     * 寬於 16:9 的視窗（如 812×375）不再把底圖整張等比放大：棋盤（3D Main Camera）不會跟著放大，
     * 底圖一放大就與格線錯位。改為 Quad 高度維持可視高、寬度 = 2*16/9*k，
     * 水平多出的部分用 tiling 補償 + 鏡射重複補滿，中央 16:9 區域的取樣與窄視窗時完全相同。
     * 窄於或等於 16:9 時 k=1，與原本的縮放結果一致。
     */
    private applyBGMeshCover(): void {
        if (!this.bgMeshNode) return;
        const visible = view.getVisibleSize();
        const screenAspect = visible.width > 0 && visible.height > 0 ? visible.width / visible.height : 16 / 9;
        this.wideK = computeBackgroundWideFactor(screenAspect);
        const [sx, sy, sz] = computeBackgroundMeshScale(this.wideK);
        this.bgMeshNode.setScale(sx, sy, sz);
        this.shadeNode?.setScale(sx, sy, sz);
        // tiling 也依 k 重算（寬視窗補償）；尚未套材質時 syncBoardView 會略過
        this.syncBoardView();
    }

    /** 鏡射補邊的暗漸層 Quad：一列漸層貼圖，alpha 依 tiling 重算；沒有露出補邊時整片隱藏 */
    private setupSideShade(): void {
        const node = new Node("BGSideShade");
        node.layer = SceneBackground.BG_LAYER;
        node.setPosition(0, 0, 0.1); // 比底圖（z=0）靠近相機
        this.node.addChild(node);
        const tex = new Texture2D();
        tex.reset({ width: SHADE_TEX_W, height: 1, format: Texture2D.PixelFormat.RGBA8888 });
        tex.setWrapMode(Texture2D.WrapMode.CLAMP_TO_EDGE, Texture2D.WrapMode.CLAMP_TO_EDGE);
        const mat = new Material();
        mat.initialize({
            effectName: "builtin-unlit",
            technique: 1, // 透明版
            defines: { USE_TEXTURE: true },
            states: {
                rasterizerState: { cullMode: gfx.CullMode.NONE },
                depthStencilState: { depthTest: false, depthWrite: false },
            },
        });
        mat.setProperty("mainTexture", tex);
        const mr = node.addComponent(MeshRenderer);
        mr.mesh = utils.MeshUtils.createMesh(primitives.quad());
        mr.setSharedMaterial(mat, 0);
        node.active = false;
        this.shadeNode = node;
        this.shadeTexture = tex;
        this.shadeMaterial = mat;
    }

    private paintSideShade(tilingX: number, offsetX: number): void {
        if (!this.shadeNode || !this.shadeTexture) return;
        const data = new Uint8Array(SHADE_TEX_W * 4);
        let visible = false;
        for (let i = 0; i < SHADE_TEX_W; i++) {
            const alpha = Math.round(backgroundSideShadeAlpha((i + 0.5) / SHADE_TEX_W, tilingX, offsetX) * 255);
            data[i * 4 + 3] = alpha;
            if (alpha > 0) visible = true;
        }
        this.shadeTexture.uploadData(data);
        this.shadeNode.active = visible;
    }

    /** 建立天氣特效根節點（目前為空，供未來擴充） */
    private setupWeatherRoot(): void {
        let root = this.node.getChildByName("WeatherRoot");
        if (!root) {
            root = new Node("WeatherRoot");
            this.node.addChild(root);
        }
        // 天氣效果與底圖同層，由 BGCamera 渲染
        root.layer = SceneBackground.BG_LAYER;
        this.weatherRoot = root;
    }

    // ─── 私有：資料載入 ────────────────────────────────────────────────────────

    /** 從 scene-backgrounds.json 讀取指定 id 的背景設定 */
    private fetchEntry(id: string): Promise<BackgroundEntry | null> {
        return new Promise(resolve => {
            resources.load("data/scene-backgrounds", JsonAsset, (err, jsonAsset) => {
                if (err || !jsonAsset?.json) {
                    UCUFLogger.warn(LogCategory.BATTLE, "[SceneBackground] 無法讀取 scene-backgrounds.json:", err?.message);
                    resolve(null);
                    return;
                }
                const list = (jsonAsset.json as { backgrounds: BackgroundEntry[] }).backgrounds ?? [];
                const entry = list.find(b => b.id === id) ?? null;
                if (!entry) {
                    UCUFLogger.warn(LogCategory.BATTLE, `[SceneBackground] 找不到背景設定: id="${id}"`);
                }
                resolve(entry);
            });
        });
    }

    /**
     * 載入底圖並套用到材質的 mainTexture 屬性。
     * 對照 Unity：Resources.Load<Texture2D>(path)。
     * Cocos Creator 中 PNG（type=texture）的正確載入路徑：
     *   resources.load(path, ImageAsset) → 包裝成 Texture2D → 套用到材質。
     * 不需要 SpriteFrame（那是 UI/2D 用），純 3D 材質直接用 Texture2D 即可。
     */
    private applyTexture(path: string, label: string): Promise<void> {
        return new Promise(resolve => {
            this.resScope ??= services().resource.scope('SceneBackground');
            this.resScope.load<ImageAsset>(path, 'image').then((lease) => {
                // 範圍已關（元件已銷毀）：代為歸還，什麼都不做
                if (!lease) { resolve(); return; }
                const imageAsset = lease.asset;
                if (!imageAsset) {
                    lease.release();
                    UCUFLogger.warn(LogCategory.BATTLE, `[SceneBackground] 底圖載入失敗 (${path})`);
                    resolve();
                    return;
                }
                // 有借有還：同一張只留一份租約；換圖時還掉舊的
                if (this.heldLease?.asset === imageAsset) {
                    lease.release();
                } else {
                    const prevLease = this.heldLease;
                    this.heldLease = lease;
                    prevLease?.release();
                }
                const tex = new Texture2D();
                tex.image = imageAsset;
                const prev = this.bgTexture;
                this.bgTexture = tex;
                this.bgMaterial?.setProperty("mainTexture", tex);
                // 換背景（replay）時釋放舊 Texture2D，避免 GPU 貼圖逐次累積；ImageAsset 由 resources 快取持有，不受影響
                if (prev && prev !== tex) prev.destroy();
                this.syncBoardView();
                UCUFLogger.info(LogCategory.BATTLE, `[SceneBackground] ✅ 背景底圖載入成功: ${label}`);
                resolve();
            }).catch((err: Error) => {
                UCUFLogger.warn(LogCategory.BATTLE, `[SceneBackground] 底圖載入失敗 (${path}):`, err?.message);
                resolve();
            });
        });
    }
}
