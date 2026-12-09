// @spec-source → 見 docs/cross-reference-index.md
import { UCUFLogger, LogCategory } from "../../core/utils/UCUFLogger";
import { _decorator, Component, Node, Vec3, Vec4, MeshRenderer, primitives, utils, Material, Color, Layers, gfx, tween, Tween, resources, EffectAsset, assetManager, AssetManager, Texture2D, ImageAsset } from 'cc';
import { loadReduceMotionPref, onReduceMotionChanged } from '../../core/systems/BattleSettingsView';
import { reduceMotionPulseParams } from '../shared/ReduceMotionGate';
import { BattleTactic, Faction, GAME_CONFIG } from '../../core/config/Constants';
import { BattleState } from '../models/BattleState';

import { FLOOD_ATTACK_PUSH_DEPTH_DELTA, FLOOD_ATTACK_PUSH_LANE_DELTA } from '../shared/BattleTacticBehavior';
import { deployCellHint, deployCellStyle } from "../shared/DeployCellHint";
import { DEPLOY_CELL_SINK } from '../shared/DeployLanding';
import { DEPLOY_PULSE_HALF_PERIOD_SEC, deployPulseLit } from '../../core/systems/DeployModeHintRules';
import { zocOverlayCells, type ZocOverlayCell } from '../shared/ZoneOfControl';
import { resolveBattleSceneDisplayRule, type BattleSceneBaseStyle } from '../shared/BattleSceneMode';
const { ccclass, property } = _decorator;

/** 地形循環材質的基礎脈動參數（x, amp, z, w）；amp 會依「減少動態」偏好歸 0。 */
const TERRAIN_PULSE_BASE = {
    lightning: [1.8, 0.4, 0.45, 0.68],
    poison: [0.58, 0.38, 0.24, 0.68],
    wind: [0.9, 0.35, 0.42, 0.7],
    ice: [0.86, 0.42, 0.34, 0.74],
} as const;

interface TileBuffFxView {
    node: Node;
    material: Material;
    frameNode: Node | null;
    frameMaterial: Material | null;
    rarity: "normal" | "rare";
    anim: {
        alpha: number;
        scale: number;
        frameAlpha: number;
        frameScale: number;
    };
}

interface CellView {
    root: Node;
    fillRenderer: MeshRenderer | null;
    overlayRenderer: MeshRenderer | null;
    overlayAccentRenderer: MeshRenderer | null;
    borderEdgeRenderers: MeshRenderer[];
    borderMidRenderers: MeshRenderer[];
    borderInnerRenderers: MeshRenderer[];
}

interface ImpactFxView {
    id: string;
    lane: number;
    depth: number;
    boardRevision: number;
    node: Node;
    material: Material;
    tween: Tween<{ alpha: number; scale: number }>;
}


type SceneEffectMaterialSet = {
    primary: Material | null;
    accent: Material | null;
};

@ccclass('BoardRenderer')
export class BoardRenderer extends Component {
    @property
    public cols: number = 5;

    @property
    public rows: number = 8;

    @property({ tooltip: '格子大小' })
    public cellSize: number = 1.0;

    @property({ tooltip: '格子間距' })
    public cellGap: number = 0.1;

    @property({ tooltip: '棋盤根節點 Y 軸旋轉（度）' })
    public boardYaw: number = 0;

    @property({ tooltip: '棋盤世界位置偏移 X' })
    public boardOffsetX: number = 0;

    @property({ tooltip: '棋盤世界位置偏移 Z' })
    public boardOffsetZ: number = 0;

    private boardRoot: Node | null = null;
    private cellNodes: Map<string, CellView> = new Map();
    /** PROG-2-10875：格根節點的原始位置（格面下沉回彈時用，棋盤重建後舊節點自動丟棄） */
    private readonly cellSinkHome = new WeakMap<Node, Vec3>();
    private flashQuadMesh: any = null;  // 戰鬥擊中閃光用的 quad，在 onLoad 建立一次再充用
    private defaultFillMaterial: Material | null = null;
    private floodBaseFillMaterial: Material | null = null;
    private defaultBorderMaterial: Material | null = null;
    private defaultBorderMidMaterial: Material | null = null;
    private defaultBorderInnerMaterial: Material | null = null;
    private playerOccupiedFillMaterial: Material | null = null;
    private playerOccupiedBorderMaterial: Material | null = null;
    private playerOccupiedBorderMidMaterial: Material | null = null;
    private playerOccupiedBorderInnerMaterial: Material | null = null;
    private enemyOccupiedFillMaterial: Material | null = null;
    private enemyOccupiedBorderMaterial: Material | null = null;
    private enemyOccupiedBorderMidMaterial: Material | null = null;
    private enemyOccupiedBorderInnerMaterial: Material | null = null;
    private playerDeployHintFillMaterial: Material | null = null;
    private playerDeployHintBorderMaterial: Material | null = null;
    private playerDeployHintBorderMidMaterial: Material | null = null;
    private playerDeployHintBorderInnerMaterial: Material | null = null;
    private enemyDeployHintFillMaterial: Material | null = null;
    private enemyDeployHintBorderMaterial: Material | null = null;
    private enemyDeployHintBorderMidMaterial: Material | null = null;
    private enemyDeployHintBorderInnerMaterial: Material | null = null;
    private skillPreviewFillMaterial: Material | null = null;
    private deployHoverFillMaterial: Material | null = null;
    /** 拖曳部署時手指所在格（`lane,depth`），PROG-2-1880 */
    private deployHoverKey: string | null = null;
    private readonly skillPreviewKeys = new Set<string>();
    /** ZOC 區域標示（PROG-2-2135）；未設定判斷函式時不標示 */
    private zocGeneralResolver: ((unitId: string) => boolean) | null = null;
    private zocPlayerHighCostMaterial: Material | null = null;
    private zocPlayerImpassableMaterial: Material | null = null;
    private zocEnemyHighCostMaterial: Material | null = null;
    private zocEnemyImpassableMaterial: Material | null = null;
    private sceneEffectFireFillMaterial: Material | null = null;
    private sceneEffectWaterFillMaterial: Material | null = null;
    private floodRippleFillMaterial: Material | null = null;
    private floodRippleAccentFillMaterial: Material | null = null;
    private lightningArcFillMaterial: Material | null = null;
    private poisonFogFillMaterial: Material | null = null;
    private windVortexFillMaterial: Material | null = null;
    private iceCrystalFillMaterial: Material | null = null;
    private sceneEffectRockFillMaterial: Material | null = null;
    private sceneEffectCampFillMaterial: Material | null = null;
    private sceneEffectForestFillMaterial: Material | null = null;
    private boardEffectAsset: EffectAsset | null = null;
    private isBoardEffectLoading: boolean = false;
    private isFloodRippleLoading: boolean = false;
    private floodRippleLoadRequested: boolean = false;
    private isLightningArcLoading: boolean = false;
    private lightningArcLoadRequested: boolean = false;
    private isPoisonFogLoading: boolean = false;
    private poisonFogLoadRequested: boolean = false;
    private isWindVortexLoading: boolean = false;
    private windVortexLoadRequested: boolean = false;
    private isIceCrystalLoading: boolean = false;
    private iceCrystalLoadRequested: boolean = false;
    private deployHintFaction: Faction | null = Faction.Player;
    /** 出陣放置模式綠格脈動狀態（PROG-2-10777） */
    private deployPulseOn = false;
    private deployPulseTick = 0;
    private readonly deployPulseKeys: string[] = [];
    private readonly tileBuffFxViews: Map<string, TileBuffFxView> = new Map();
    private readonly activeImpactFxViews: Map<string, ImpactFxView> = new Map();
    private boardRevision: number = 0;
    private impactFxSerial: number = 0;
    private lastRenderedState: BattleState | null = null;
    private floodDebugVectorRoot: Node | null = null;
    private hasLoggedFloodRenderStateDebug: boolean = false;
    /** 「減少動態」偏好變更的取消訂閱函式（onDestroy 時呼叫） */
    private unsubReduceMotion: (() => void) | null = null;

    onLoad() {
        // 確保此節點本身也在 DEFAULT layer，Camera 才照得到
        this.node.layer = Layers.Enum.DEFAULT;
        this.flashQuadMesh = utils.MeshUtils.createMesh(primitives.quad()); // 建立一次後重用
        this.loadBoardEffect();
        this.initMaterials();
        this.createBoard('initial-load');
        // 戰鬥中途切換「減少動態」時，已快取的地形材質脈動即時重設
        this.unsubReduceMotion = onReduceMotionChanged((enabled) => this.refreshTerrainPulse(enabled));
    }

    onDestroy(): void {
        this.unsubReduceMotion?.();
        this.unsubReduceMotion = null;
        this.unschedule(this._tickDeployPulse);
        this.clearActiveImpactFx('component-destroy');
        this.tileBuffFxViews.forEach((view) => {
            if (view.node?.isValid) {
                view.node.destroy();
            }
        });
        this.tileBuffFxViews.clear();
        this.cellNodes.clear();
        this.boardRoot = null;
        if (this.floodDebugVectorRoot?.isValid) {
            this.floodDebugVectorRoot.destroy();
        }
        this.floodDebugVectorRoot = null;
    }

    public rebuildBoard(): void {
        if (!this.defaultFillMaterial) {
            this.initMaterials();
        }
        this.createBoard('manual-rebuild');
    }

    private loadBoardEffect(): void {
        if (this.boardEffectAsset || this.isBoardEffectLoading) {
            return;
        }

        this.isBoardEffectLoading = true;
        resources.load('effects/board-jelly', EffectAsset, (err, effectAsset) => {
            this.isBoardEffectLoading = false;
            if (!this.node?.isValid) {
                return;
            }
            if (err || !effectAsset) {
                UCUFLogger.warn(LogCategory.LIFECYCLE, '[BoardRenderer] 棋盤玻璃 Shader 載入失敗，暫用 fallback 材質', err?.message || err);
                return;
            }

            this.boardEffectAsset = effectAsset;
            this.initMaterials();
            this.createBoard('effect-asset-ready');
            UCUFLogger.info(LogCategory.LIFECYCLE, '[BoardRenderer] 棋盤玻璃 Shader 載入成功 style=shader-jelly-v4');
        });
    }

    private tryEnsureFloodRippleMaterial(battleTactic: BattleTactic): void {
        if (battleTactic !== BattleTactic.FloodAttack) {
            return;
        }
        if (this.floodRippleFillMaterial || this.isFloodRippleLoading || this.floodRippleLoadRequested) {
            return;
        }

        this.floodRippleLoadRequested = true;
        this.isFloodRippleLoading = true;
        this.loadFloodRippleMaterial()
            .then((materials) => {
                if (!this.node?.isValid || !materials) {
                    this.floodRippleLoadRequested = false;
                    return;
                }
                this.floodRippleFillMaterial = materials.base;
                this.floodRippleAccentFillMaterial = materials.accent;
                UCUFLogger.info(LogCategory.LIFECYCLE, '[BoardRenderer] Flood ripple materials loaded (water-ripple.effect dual-layer)');
                if (this.lastRenderedState) {
                    this.renderState(this.lastRenderedState);
                }
            })
            .catch((error) => {
                this.floodRippleLoadRequested = false;
                UCUFLogger.warn(LogCategory.LIFECYCLE, '[BoardRenderer] Flood ripple material load failed, fallback to static fill.', error);
            })
            .finally(() => {
                this.isFloodRippleLoading = false;
            });
    }

    private async loadFloodRippleMaterial(): Promise<{ base: Material; accent: Material } | null> {
        const vfxBundle = await this.ensureVfxCoreBundle();
        if (!vfxBundle) {
            return null;
        }

        const [effectAsset, mainTex, noiseTex, lineTex] = await Promise.all([
            this.loadBundleEffect(vfxBundle, 'shaders/water-ripple'),
            this.loadResourceTexture('textures/bg_water'),
            this.loadBundleTexture(vfxBundle, 'shaders/tex_noise_perlin'),
            this.loadBundleTexture(vfxBundle, 'shaders/tex_shader_line'),
        ]);
        if (!effectAsset) {
            return null;
        }

        const resolvedMain = mainTex || lineTex || noiseTex;
        if (!resolvedMain) {
            return null;
        }

        const resolvedNoise = noiseTex || resolvedMain;
        const resolvedFlow = noiseTex || lineTex || resolvedMain;
        const resolvedFoam = lineTex || noiseTex || resolvedMain;
        const floodRiverDir = this.getFloodRiverDirectionVector() ?? new Vec3(1, 0, 1).normalize();
        const floodFoamDir = this.getFloodFoamDirectionVector() ?? new Vec3(-1, 0, 0);
        const baseMaterial = this.createFloodRippleLayerMaterial(
            effectAsset,
            0,
            resolvedMain,
            resolvedNoise,
            resolvedFlow,
            resolvedFoam,
            new Vec4(0.36, 0.60, 0.82, 0.26),
            new Vec4(0.84, 0.84, 0.0, 0.0),
            new Vec4(0.28, 0.050, 2.35, 0.07),
            new Vec4(0.96, 0.44, 0.22, 0.0),
            new Vec4(0.14, 0.14, 0.62, 0.24),
            new Vec4(0.0, 0.0, 0.0, 0.0),
            new Vec4(floodRiverDir.x, floodRiverDir.z, 1.28, 0.16),
            new Vec4(floodFoamDir.x, floodFoamDir.z, 1.0, 1.0),
            new Vec4(0.46, 0.16, 1.0, 0.18),
            new Vec4(0.88, 0.34, 0.10, 0.84)
        );

        const accentMaterial = this.createFloodRippleLayerMaterial(
            effectAsset,
            1,
            resolvedMain,
            resolvedNoise,
            resolvedFlow,
            resolvedFoam,
            new Vec4(0.34, 0.58, 0.82, 0.22),
            new Vec4(1.18, 1.18, 0.0, 0.0),
            new Vec4(0.40, 0.095, 2.75, 0.28),
            new Vec4(0.72, 0.58, 0.52, 0.0),
            new Vec4(0.14, 0.14, 0.96, 0.32),
            new Vec4(1.0, 0.0, 0.0, 0.0),
            new Vec4(floodRiverDir.x, floodRiverDir.z, 1.78, 0.88),
            new Vec4(floodFoamDir.x, floodFoamDir.z, 1.60, 1.0),
            new Vec4(0.48, 0.14, 0.98, 0.36),
            new Vec4(0.50, 0.80, 0.56, 0.88)
        );

        return {
            base: baseMaterial,
            accent: accentMaterial,
        };
    }

    public getFloodRiverDirectionVector(): Vec3 | null {
        if (this.cols < 1 || this.rows < 1) {
            return null;
        }

        return this.getFloodDirectionVector(0, 0, this.cols - 1, this.rows - 1);
    }

    public getFloodFoamDirectionVector(): Vec3 | null {
        const fromLane = Math.min(Math.max(0, -FLOOD_ATTACK_PUSH_LANE_DELTA), this.cols - 1);
        const fromDepth = Math.min(Math.max(0, -FLOOD_ATTACK_PUSH_DEPTH_DELTA), this.rows - 1);
        const toLane = fromLane + FLOOD_ATTACK_PUSH_LANE_DELTA;
        const toDepth = fromDepth + FLOOD_ATTACK_PUSH_DEPTH_DELTA;

        if (toLane < 0 || toLane >= this.cols || toDepth < 0 || toDepth >= this.rows) {
            return null;
        }

        return this.getFloodDirectionVector(fromLane, fromDepth, toLane, toDepth);
    }

    private getFloodEnemyPushDirectionVector(state: BattleState): Vec3 | null {
        const pushedEnemy = Array.from(state.units.values()).find((unit) => {
            if (unit.faction !== Faction.Enemy || unit.isDead()) {
                return false;
            }
            const effect = state.getTileEffect(unit.lane, unit.depth);
            return effect?.state === 'river-current';
        });

        if (!pushedEnemy) {
            return this.getFloodFoamDirectionVector();
        }

        const toLane = pushedEnemy.lane + FLOOD_ATTACK_PUSH_LANE_DELTA;
        const toDepth = pushedEnemy.depth + FLOOD_ATTACK_PUSH_DEPTH_DELTA;
        if (toLane < 0 || toLane >= this.cols || toDepth < 0 || toDepth >= this.rows) {
            return this.getFloodFoamDirectionVector();
        }

        return this.getFloodDirectionVector(pushedEnemy.lane, pushedEnemy.depth, toLane, toDepth);
    }

    private getFloodDirectionVector(fromLane: number, fromDepth: number, toLane: number, toDepth: number): Vec3 | null {
        const from = this.getCellWorldPosition(fromLane, fromDepth, 0);
        const to = this.getCellWorldPosition(toLane, toDepth, 0);
        const direction = to.subtract(from);
        direction.y = 0;
        if (direction.lengthSqr() <= 0.0001) {
            return null;
        }

        direction.normalize();
        return direction;
    }

    private createFloodRippleLayerMaterial(
        effectAsset: EffectAsset,
        technique: number,
        mainTexture: Texture2D | null,
        noiseTexture: Texture2D,
        flowMap: Texture2D,
        foamMap: Texture2D,
        mainColor: Vec4,
        uvTiling: Vec4,
        flowParams: Vec4,
        rippleParams: Vec4,
        worldFlowParams: Vec4,
        layerParams: Vec4,
        riverDir: Vec4,
        foamDir: Vec4,
        foamParams: Vec4,
        accentParams: Vec4,
    ): Material {
        const material = new Material();
        material.initialize({ effectAsset, technique });
        if (mainTexture) {
            material.setProperty('mainTexture', mainTexture);
        }
        material.setProperty('noiseTexture', noiseTexture);
        material.setProperty('flowMap', flowMap);
        material.setProperty('foamMap', foamMap);
        material.setProperty('mainColor', mainColor);
        material.setProperty('uvTiling', uvTiling);
        material.setProperty('flowParams', flowParams);
        material.setProperty('rippleParams', rippleParams);
        material.setProperty('worldFlowParams', worldFlowParams);
        material.setProperty('layerParams', layerParams);
        material.setProperty('riverDir', riverDir);
        material.setProperty('foamDir', foamDir);
        material.setProperty('foamParams', foamParams);
        material.setProperty('accentParams', accentParams);
        return material;
    }

    /** 依減少動態偏好組出地形材質的 pulseParams（振幅歸 0 時即靜態）。 */
    private terrainPulseVec(base: readonly [number, number, number, number], reduceMotion: boolean): Vec4 {
        const p = reduceMotionPulseParams(base, reduceMotion);
        return new Vec4(p[0], p[1], p[2], p[3]);
    }

    /** 偏好變更時重設已快取的四組地形材質脈動（未建立的材質略過，建立時會以當下偏好讀取）。 */
    private refreshTerrainPulse(reduceMotion: boolean): void {
        const targets: Array<[Material | null, readonly [number, number, number, number]]> = [
            [this.lightningArcFillMaterial, TERRAIN_PULSE_BASE.lightning],
            [this.poisonFogFillMaterial, TERRAIN_PULSE_BASE.poison],
            [this.windVortexFillMaterial, TERRAIN_PULSE_BASE.wind],
            [this.iceCrystalFillMaterial, TERRAIN_PULSE_BASE.ice],
        ];
        for (const [material, base] of targets) {
            if (material) {
                material.setProperty('pulseParams', this.terrainPulseVec(base, reduceMotion));
            }
        }
    }

    private tryEnsureLightningArcMaterial(battleTactic: BattleTactic): void {
        if (battleTactic !== BattleTactic.NightRaid) {
            return;
        }
        if (this.lightningArcFillMaterial || this.isLightningArcLoading || this.lightningArcLoadRequested) {
            return;
        }

        this.lightningArcLoadRequested = true;
        this.isLightningArcLoading = true;
        this.loadLightningArcMaterial()
            .then((material) => {
                if (!this.node?.isValid || !material) {
                    this.lightningArcLoadRequested = false;
                    return;
                }
                this.lightningArcFillMaterial = material;
                UCUFLogger.info(LogCategory.LIFECYCLE, '[BoardRenderer] Lightning arc material loaded (lightning-arc.effect)');
            })
            .catch((error) => {
                this.lightningArcLoadRequested = false;
                UCUFLogger.warn(LogCategory.LIFECYCLE, '[BoardRenderer] Lightning arc material load failed, fallback to camp fill.', error);
            })
            .finally(() => {
                this.isLightningArcLoading = false;
            });
    }

    private async loadLightningArcMaterial(): Promise<Material | null> {
        const vfxBundle = await this.ensureVfxCoreBundle();
        if (!vfxBundle) {
            return null;
        }

        const [effectAsset, lineTex, noiseTex] = await Promise.all([
            this.loadBundleEffect(vfxBundle, 'shaders/lightning-arc'),
            this.loadBundleTexture(vfxBundle, 'shaders/tex_shader_line'),
            this.loadBundleTexture(vfxBundle, 'shaders/tex_noise_perlin'),
        ]);
        if (!effectAsset || !lineTex) {
            return null;
        }

        const resolvedNoise = noiseTex || lineTex;
        const material = new Material();
        material.initialize({ effectAsset, technique: 0 });
        material.setProperty('mainTexture', lineTex);
        material.setProperty('noiseTexture', resolvedNoise);
        material.setProperty('arcColor', new Vec4(0.62, 0.86, 1.0, 0.9));
        material.setProperty('uvTiling', new Vec4(1.35, 1.35, 0.0, 0.0));
        material.setProperty('arcParams', new Vec4(0.26, 9.0, 0.1, 1.0));
        material.setProperty('pulseParams', this.terrainPulseVec(TERRAIN_PULSE_BASE.lightning, loadReduceMotionPref()));
        material.setProperty('worldParams', new Vec4(0.14, 0.14, 0.9, 0.75));
        return material;
    }

    private tryEnsurePoisonFogMaterial(battleTactic: BattleTactic): void {
        if (battleTactic !== BattleTactic.AmbushAttack) {
            return;
        }
        if (this.poisonFogFillMaterial || this.isPoisonFogLoading || this.poisonFogLoadRequested) {
            return;
        }

        this.poisonFogLoadRequested = true;
        this.isPoisonFogLoading = true;
        this.loadPoisonFogMaterial()
            .then((material) => {
                if (!this.node?.isValid || !material) {
                    this.poisonFogLoadRequested = false;
                    return;
                }
                this.poisonFogFillMaterial = material;
                UCUFLogger.info(LogCategory.LIFECYCLE, '[BoardRenderer] Poison fog material loaded (poison-fog.effect)');
            })
            .catch((error) => {
                this.poisonFogLoadRequested = false;
                UCUFLogger.warn(LogCategory.LIFECYCLE, '[BoardRenderer] Poison fog material load failed, fallback to forest fill.', error);
            })
            .finally(() => {
                this.isPoisonFogLoading = false;
            });
    }

    private async loadPoisonFogMaterial(): Promise<Material | null> {
        const vfxBundle = await this.ensureVfxCoreBundle();
        if (!vfxBundle) {
            return null;
        }

        const [effectAsset, smokeTex, noiseTex, smokeCloudTex] = await Promise.all([
            this.loadBundleEffect(vfxBundle, 'shaders/poison-fog'),
            this.loadBundleTexture(vfxBundle, 'textures/smoke/tex_smoke_aura'),
            this.loadBundleTexture(vfxBundle, 'shaders/tex_noise_perlin'),
            this.loadBundleTexture(vfxBundle, 'textures/smoke/mep_smoke_cloud'),
        ]);
        if (!effectAsset) {
            return null;
        }

        const resolvedMain = smokeTex || smokeCloudTex || noiseTex;
        if (!resolvedMain) {
            return null;
        }

        const resolvedNoise = noiseTex || smokeCloudTex || resolvedMain;
        const material = new Material();
        material.initialize({ effectAsset, technique: 0 });
        material.setProperty('mainTexture', resolvedMain);
        material.setProperty('noiseTexture', resolvedNoise);
        material.setProperty('fogColor', new Vec4(0.44, 0.82, 0.54, 0.86));
        material.setProperty('uvTiling', new Vec4(1.18, 1.18, 0.0, 0.0));
        material.setProperty('flowParams', new Vec4(0.085, 0.035, 2.6, 0.72));
        material.setProperty('densityParams', new Vec4(0.4, 0.8, 0.56, 0.18));
        material.setProperty('pulseParams', this.terrainPulseVec(TERRAIN_PULSE_BASE.poison, loadReduceMotionPref()));
        material.setProperty('worldParams', new Vec4(0.12, 0.12, 0.9, 0.82));
        return material;
    }

    private tryEnsureWindVortexMaterial(battleTactic: BattleTactic): void {
        if (battleTactic !== BattleTactic.RockSlide) {
            return;
        }
        if (this.windVortexFillMaterial || this.isWindVortexLoading || this.windVortexLoadRequested) {
            return;
        }

        this.windVortexLoadRequested = true;
        this.isWindVortexLoading = true;
        this.loadWindVortexMaterial()
            .then((material) => {
                if (!this.node?.isValid || !material) {
                    this.windVortexLoadRequested = false;
                    return;
                }
                this.windVortexFillMaterial = material;
                UCUFLogger.info(LogCategory.LIFECYCLE, '[BoardRenderer] Wind vortex material loaded (wind-vortex.effect)');
            })
            .catch((error) => {
                this.windVortexLoadRequested = false;
                UCUFLogger.warn(LogCategory.LIFECYCLE, '[BoardRenderer] Wind vortex material load failed, fallback to rock fill.', error);
            })
            .finally(() => {
                this.isWindVortexLoading = false;
            });
    }

    private async loadWindVortexMaterial(): Promise<Material | null> {
        const vfxBundle = await this.ensureVfxCoreBundle();
        if (!vfxBundle) {
            return null;
        }

        const [effectAsset, smokeTex, splitTex, noiseTex] = await Promise.all([
            this.loadBundleEffect(vfxBundle, 'shaders/wind-vortex'),
            this.loadBundleTexture(vfxBundle, 'textures/smoke/tex_smoke_stretched'),
            this.loadBundleTexture(vfxBundle, 'textures/trails/tex_trail_split'),
            this.loadBundleTexture(vfxBundle, 'shaders/tex_noise_perlin'),
        ]);
        if (!effectAsset) {
            return null;
        }

        const resolvedMain = smokeTex || splitTex || noiseTex;
        if (!resolvedMain) {
            return null;
        }

        const resolvedNoise = noiseTex || splitTex || resolvedMain;
        const material = new Material();
        material.initialize({ effectAsset, technique: 0 });
        material.setProperty('mainTexture', resolvedMain);
        material.setProperty('noiseTexture', resolvedNoise);
        material.setProperty('windColor', new Vec4(0.82, 0.9, 0.96, 0.84));
        material.setProperty('uvTiling', new Vec4(1.36, 1.36, 0.0, 0.0));
        material.setProperty('swirlParams', new Vec4(0.16, 0.72, 2.4, 0.28));
        material.setProperty('streakParams', new Vec4(3.8, 0.44, 0.24, 0.66));
        material.setProperty('pulseParams', this.terrainPulseVec(TERRAIN_PULSE_BASE.wind, loadReduceMotionPref()));
        material.setProperty('worldParams', new Vec4(0.11, 0.11, 0.9, 0.82));
        return material;
    }

    private tryEnsureIceCrystalMaterial(battleTactic: BattleTactic): void {
        if (battleTactic !== BattleTactic.FloodAttack) {
            return;
        }
        if (this.iceCrystalFillMaterial || this.isIceCrystalLoading || this.iceCrystalLoadRequested) {
            return;
        }

        this.iceCrystalLoadRequested = true;
        this.isIceCrystalLoading = true;
        this.loadIceCrystalMaterial()
            .then((material) => {
                if (!this.node?.isValid || !material) {
                    this.iceCrystalLoadRequested = false;
                    return;
                }
                this.iceCrystalFillMaterial = material;
                UCUFLogger.info(LogCategory.LIFECYCLE, '[BoardRenderer] Ice crystal material loaded (ice-crystal.effect)');
            })
            .catch((error) => {
                this.iceCrystalLoadRequested = false;
                UCUFLogger.warn(LogCategory.LIFECYCLE, '[BoardRenderer] Ice crystal material load failed, fallback to water fill.', error);
            })
            .finally(() => {
                this.isIceCrystalLoading = false;
            });
    }

    private async loadIceCrystalMaterial(): Promise<Material | null> {
        const vfxBundle = await this.ensureVfxCoreBundle();
        if (!vfxBundle) {
            return null;
        }

        const [effectAsset, crystalTex, circleTex, noiseTex] = await Promise.all([
            this.loadBundleEffect(vfxBundle, 'shaders/ice-crystal'),
            this.loadBundleTexture(vfxBundle, 'textures/shapes/mep_shape_crystal'),
            this.loadBundleTexture(vfxBundle, 'shaders/tex_shader_circle'),
            this.loadBundleTexture(vfxBundle, 'shaders/tex_noise_perlin'),
        ]);
        if (!effectAsset) {
            return null;
        }

        const resolvedMain = crystalTex || circleTex || noiseTex;
        if (!resolvedMain) {
            return null;
        }

        const resolvedNoise = noiseTex || circleTex || resolvedMain;
        const material = new Material();
        material.initialize({ effectAsset, technique: 0 });
        material.setProperty('mainTexture', resolvedMain);
        material.setProperty('noiseTexture', resolvedNoise);
        material.setProperty('crystalColor', new Vec4(0.78, 0.92, 1.0, 0.9));
        material.setProperty('uvTiling', new Vec4(1.18, 1.18, 0.0, 0.0));
        material.setProperty('flowParams', new Vec4(0.06, 0.028, 2.1, 0.64));
        material.setProperty('facetParams', new Vec4(1.55, 0.32, 0.18, 0.72));
        material.setProperty('pulseParams', this.terrainPulseVec(TERRAIN_PULSE_BASE.ice, loadReduceMotionPref()));
        material.setProperty('worldParams', new Vec4(0.12, 0.12, 0.9, 0.82));
        return material;
    }

    private ensureVfxCoreBundle(): Promise<AssetManager.Bundle | null> {
        const existing = assetManager.getBundle('vfx_core');
        if (existing) {
            return Promise.resolve(existing);
        }

        return new Promise((resolve) => {
            assetManager.loadBundle('vfx_core', (err, bundle) => {
                if (err || !bundle) {
                    resolve(null);
                    return;
                }
                resolve(bundle);
            });
        });
    }

    private loadBundleEffect(bundle: AssetManager.Bundle, effectPath: string): Promise<EffectAsset | null> {
        return new Promise((resolve) => {
            bundle.load(effectPath, EffectAsset, (err, effectAsset) => {
                if (err || !effectAsset) {
                    resolve(null);
                    return;
                }
                resolve(effectAsset);
            });
        });
    }

    private loadBundleTexture(bundle: AssetManager.Bundle, texturePath: string): Promise<Texture2D | null> {
        return new Promise((resolve) => {
            bundle.load(`${texturePath}/texture`, Texture2D, (err, texture) => {
                if (!err && texture) {
                    resolve(texture);
                    return;
                }
                bundle.load(texturePath, ImageAsset, (fallbackErr, imageAsset) => {
                    if (fallbackErr || !imageAsset) {
                        resolve(null);
                        return;
                    }
                    const fallbackTexture = new Texture2D();
                    fallbackTexture.image = imageAsset;
                    resolve(fallbackTexture);
                });
            });
        });
    }

    private loadResourceTexture(texturePath: string): Promise<Texture2D | null> {
        return new Promise((resolve) => {
            resources.load(`${texturePath}/texture`, Texture2D, (err, texture) => {
                if (!err && texture) {
                    resolve(texture);
                    return;
                }
                resources.load(texturePath, ImageAsset, (fallbackErr, imageAsset) => {
                    if (fallbackErr || !imageAsset) {
                        resolve(null);
                        return;
                    }
                    const fallbackTexture = new Texture2D();
                    fallbackTexture.image = imageAsset;
                    resolve(fallbackTexture);
                });
            });
        });
    }

    private initMaterials() {
        // 預設格子：可見但低對比的基底；狀態效果由 overlay 材質另行疊加。
        this.defaultFillMaterial = this.createCellMaterial(
            new Color(62, 74, 86, 28),
            new Color(112, 130, 144, 92),
            new Color(188, 214, 226, 54),
            new Vec4(0.08, 0.14, 0.18, 0.56),
            true
        );
        this.defaultBorderMaterial = this.defaultFillMaterial;
        this.defaultBorderMidMaterial = this.defaultFillMaterial;
        this.defaultBorderInnerMaterial = this.defaultFillMaterial;

        this.floodBaseFillMaterial = this.createCellMaterial(
            new Color(70, 108, 148, 8),
            new Color(132, 190, 238, 12),
            new Color(216, 242, 255, 8),
            new Vec4(0.09, 0.14, 0.2, 0.08),
            true
        );

        this.playerOccupiedFillMaterial = this.createCellMaterial(
            new Color(132, 242, 180, 60),
            new Color(150, 248, 190, 120),
            new Color(210, 255, 226, 80),
            new Vec4(0.08, 0.145, 0.17, 0.62)
        );
        this.playerOccupiedBorderMaterial = this.playerOccupiedFillMaterial;
        this.playerOccupiedBorderMidMaterial = this.playerOccupiedFillMaterial;
        this.playerOccupiedBorderInnerMaterial = this.playerOccupiedFillMaterial;

        this.enemyOccupiedFillMaterial = this.createCellMaterial(
            new Color(242, 180, 180, 60),
            new Color(248, 188, 188, 120),
            new Color(255, 230, 230, 80),
            new Vec4(0.08, 0.145, 0.17, 0.62)
        );
        this.enemyOccupiedBorderMaterial = this.enemyOccupiedFillMaterial;
        this.enemyOccupiedBorderMidMaterial = this.enemyOccupiedFillMaterial;
        this.enemyOccupiedBorderInnerMaterial = this.enemyOccupiedFillMaterial;

        this.playerDeployHintFillMaterial = this.createCellMaterial(
            new Color(140, 246, 170, 14),
            new Color(160, 252, 184, 110),
            new Color(210, 255, 222, 78),
            new Vec4(0.095, 0.16, 0.19, 0.62)
        );
        this.playerDeployHintBorderMaterial = this.playerDeployHintFillMaterial;
        this.playerDeployHintBorderMidMaterial = this.playerDeployHintFillMaterial;
        this.playerDeployHintBorderInnerMaterial = this.playerDeployHintFillMaterial;

        this.enemyDeployHintFillMaterial = this.createCellMaterial(
            new Color(244, 154, 154, 7),
            new Color(252, 166, 166, 58),
            new Color(255, 228, 228, 46),
            new Vec4(0.085, 0.15, 0.175, 0.62)
        );
        this.enemyDeployHintBorderMaterial = this.enemyDeployHintFillMaterial;
        this.enemyDeployHintBorderMidMaterial = this.enemyDeployHintFillMaterial;
        this.enemyDeployHintBorderInnerMaterial = this.enemyDeployHintFillMaterial;

        this.deployHoverFillMaterial = this.createCellMaterial(
            new Color(140, 246, 170, 64),
            new Color(190, 255, 205, 235),
            new Color(232, 255, 238, 170),
            new Vec4(0.11, 0.18, 0.22, 0.7)
        );

        this.skillPreviewFillMaterial = this.createCellMaterial(
            new Color(245, 212, 98, 36),
            new Color(255, 225, 135, 140),
            new Color(255, 246, 202, 110),
            new Vec4(0.11, 0.18, 0.22, 0.68)
        );

        this.zocPlayerHighCostMaterial = this.createCellMaterial(
            new Color(92, 190, 235, 18),
            new Color(128, 212, 245, 96),
            new Color(214, 242, 255, 60),
            new Vec4(0.09, 0.16, 0.2, 0.6)
        );
        this.zocPlayerImpassableMaterial = this.createCellMaterial(
            new Color(72, 170, 235, 46),
            new Color(116, 204, 250, 190),
            new Color(214, 242, 255, 120),
            new Vec4(0.11, 0.18, 0.22, 0.68)
        );
        this.zocEnemyHighCostMaterial = this.createCellMaterial(
            new Color(235, 120, 92, 18),
            new Color(245, 150, 120, 96),
            new Color(255, 224, 212, 60),
            new Vec4(0.09, 0.16, 0.2, 0.6)
        );
        this.zocEnemyImpassableMaterial = this.createCellMaterial(
            new Color(235, 92, 72, 46),
            new Color(250, 128, 104, 190),
            new Color(255, 224, 212, 120),
            new Vec4(0.11, 0.18, 0.22, 0.68)
        );

        this.sceneEffectFireFillMaterial = this.createCellMaterial(
            new Color(255, 112, 72, 42),
            new Color(255, 144, 88, 150),
            new Color(255, 214, 182, 110),
            new Vec4(0.09, 0.16, 0.2, 0.66)
        );
        this.sceneEffectWaterFillMaterial = this.createCellMaterial(
            new Color(72, 168, 255, 12),
            new Color(112, 196, 255, 16),
            new Color(212, 238, 255, 10),
            new Vec4(0.1, 0.16, 0.22, 0.24)
        );
        this.sceneEffectRockFillMaterial = this.createCellMaterial(
            new Color(150, 140, 126, 36),
            new Color(188, 176, 160, 120),
            new Color(232, 224, 214, 82),
            new Vec4(0.08, 0.14, 0.17, 0.6)
        );
        this.sceneEffectCampFillMaterial = this.createCellMaterial(
            new Color(220, 168, 84, 34),
            new Color(255, 208, 128, 118),
            new Color(255, 236, 186, 90),
            new Vec4(0.08, 0.14, 0.17, 0.58)
        );
        this.sceneEffectForestFillMaterial = this.createCellMaterial(
            new Color(68, 126, 82, 38),
            new Color(112, 176, 118, 124),
            new Color(188, 238, 198, 74),
            new Vec4(0.08, 0.14, 0.17, 0.6)
        );
    }

    /**
     * instanced：底色材質（40 格共用同一顆 quad＋同一材質）開 GPU instancing，整片棋盤 1 個 draw call（PROG-2-9713）。
     * 疊加層（高亮、ZOC、場景效果）不開：它們走透明佇列，畫在 instanced 底色之後，疊加順序不變。
     */
    private createCellMaterial(fillColor: Color, edgeColor: Color, highlightColor: Color, jellyParams: Vec4, instanced = false): Material {
        const material = new Material();

        if (this.boardEffectAsset) {
            material.initialize({
                effectAsset: this.boardEffectAsset,
                defines: instanced ? { USE_INSTANCING: true } : undefined,
                states: {
                    depthStencilState: { depthTest: true, depthWrite: false },
                    rasterizerState: { cullMode: gfx.CullMode.NONE }
                }
            });
            material.setProperty('fillColor', fillColor);
            material.setProperty('edgeColor', edgeColor);
            material.setProperty('highlightColor', highlightColor);
            material.setProperty('jellyParams', jellyParams);
            return material;
        }

        material.initialize({
            effectName: 'builtin-unlit',
            states: {
                blendState: { targets: [{ blend: true }] },
                depthStencilState: { depthTest: true, depthWrite: false },
                rasterizerState: { cullMode: gfx.CullMode.NONE }
            }
        });
        material.setProperty('mainColor', edgeColor);
        return material;
    }

    private applyCellStyle(cellView: CellView, fillMaterial: Material | null, borderMaterial: Material | null): void {
        if (cellView.fillRenderer) {
            cellView.fillRenderer.enabled = true;
            const activeMaterial = fillMaterial || borderMaterial || this.defaultFillMaterial;
            if (activeMaterial) {
                cellView.fillRenderer.setSharedMaterial(activeMaterial, 0);
            }
        }
    }

    private applyCellOverlayStyle(cellView: CellView, overlayMaterial: Material | null, accentMaterial: Material | null = null): void {
        if (cellView.overlayRenderer) {
            if (!overlayMaterial) {
                cellView.overlayRenderer.enabled = false;
            } else {
                cellView.overlayRenderer.enabled = true;
                cellView.overlayRenderer.setSharedMaterial(overlayMaterial, 0);
            }
        }

        if (cellView.overlayAccentRenderer) {
            if (!accentMaterial) {
                cellView.overlayAccentRenderer.enabled = false;
            } else {
                cellView.overlayAccentRenderer.enabled = true;
                cellView.overlayAccentRenderer.setSharedMaterial(accentMaterial, 0);
            }
        }
    }

    /**
     * 出陣放置模式的綠格脈動（PROG-2-10777）：開啟時定時切換可部署綠格的亮暗；關閉時還原亮起。
     * 只動既有格子覆蓋層的 enabled，不重建材質，記憶體不增加。
     */
    public setDeployPulse(on: boolean): void {
        if (on === this.deployPulseOn) return;
        this.deployPulseOn = on;
        this.unschedule(this._tickDeployPulse);
        if (on) {
            this.deployPulseTick = 0;
            this.schedule(this._tickDeployPulse, DEPLOY_PULSE_HALF_PERIOD_SEC);
            this._applyDeployPulse(true);
            return;
        }
        this._applyDeployPulse(true);
        this.deployPulseKeys.length = 0;
    }

    private _tickDeployPulse = (): void => {
        this.deployPulseTick++;
        this._applyDeployPulse(deployPulseLit(this.deployPulseTick));
    };

    private _applyDeployPulse(lit: boolean): void {
        for (const key of this.deployPulseKeys) {
            const overlay = this.cellNodes.get(key)?.overlayRenderer;
            if (overlay) overlay.enabled = lit;
        }
    }

    public setDeployHintFaction(faction: Faction | null): void {
        this.deployHintFaction = faction;
        if (this.lastRenderedState) {
            this.renderState(this.lastRenderedState);
        }
    }

    public clearDeployHint(): void {
        this.deployHintFaction = null;
        if (this.lastRenderedState) {
            this.renderState(this.lastRenderedState);
        }
    }

    /** 拖曳部署懸停格；傳 null 清除。只在格子變動時重繪 */
    public setDeployHoverCell(cell: { lane: number; depth: number } | null): void {
        const key = cell ? `${cell.lane},${cell.depth}` : null;
        if (key === this.deployHoverKey) return;
        this.deployHoverKey = key;
        if (this.lastRenderedState) {
            this.renderState(this.lastRenderedState);
        }
    }

    /** 設定主將單位判斷；棋盤據此標示 ZOC 區域（PROG-2-2135） */
    public setZocGeneralResolver(resolver: ((unitId: string) => boolean) | null): void {
        this.zocGeneralResolver = resolver;
    }

    private zocMaterialOf(cell: ZocOverlayCell): Material | null {
        if (cell.presser === Faction.Player) {
            return cell.level === 'impassable' ? this.zocPlayerImpassableMaterial : this.zocPlayerHighCostMaterial;
        }
        return cell.level === 'impassable' ? this.zocEnemyImpassableMaterial : this.zocEnemyHighCostMaterial;
    }

    /** 地格效果優先：有火、毒等效果的格子不蓋掉 */
    private renderZocOverlay(state: BattleState): void {
        if (!this.zocGeneralResolver) return;
        zocOverlayCells(state, this.zocGeneralResolver, GAME_CONFIG.GRID_LANES, GAME_CONFIG.GRID_DEPTH).forEach((cell) => {
            if (state.tileEffects.has(`${cell.lane},${cell.depth}`)) return;
            const cellNode = this.cellNodes.get(`${cell.lane},${cell.depth}`);
            if (cellNode) this.applyCellOverlayStyle(cellNode, this.zocMaterialOf(cell));
        });
    }

    public setSkillPreviewCells(cells: Array<{ lane: number; depth: number }>): void {
        this.skillPreviewKeys.clear();
        cells.forEach((cell) => {
            this.skillPreviewKeys.add(`${cell.lane},${cell.depth}`);
        });
    }

    public clearSkillPreview(): void {
        this.skillPreviewKeys.clear();
    }

    private resolveCellBaseMaterial(baseStyle: BattleSceneBaseStyle): Material | null {
        if (baseStyle === 'flood-river') {
            return this.floodBaseFillMaterial || this.defaultFillMaterial;
        }

        return this.defaultFillMaterial;
    }

    private createBoard(reason: string) {
        this.boardRevision += 1;
        this.clearActiveImpactFx(`rebuild:${reason}:r${this.boardRevision}`);
        this.tileBuffFxViews.forEach((view) => {
            if (view.node?.isValid) {
                view.node.destroy();
            }
        });
        this.tileBuffFxViews.clear();
        this.cellNodes.clear(); // 清除舊引用，避免記錄已錄destroy的節點

        if (this.boardRoot?.isValid) {
            this.boardRoot.destroy();
        }
        this.boardRoot = null;

        this.boardRoot = new Node("BoardRoot");
        this.boardRoot.layer = Layers.Enum.DEFAULT;
        this.node.addChild(this.boardRoot);
        this.boardRoot.setPosition(new Vec3(this.boardOffsetX, 0, this.boardOffsetZ));
        this.boardRoot.setRotationFromEuler(new Vec3(0, this.boardYaw, 0));

        // 中心點偏移計算，讓整個棋盤置中
        const offsetX = (this.cols - 1) * (this.cellSize + this.cellGap) / 2;
        const offsetZ = (this.rows - 1) * (this.cellSize + this.cellGap) / 2;

        const quadMesh = utils.MeshUtils.createMesh(primitives.quad());
        const fillScale = Math.max(0.01, this.cellSize * 0.98);

        for (let x = 0; x < this.cols; x++) {
            for (let z = 0; z < this.rows; z++) {
            const cellNode = new Node(`Cell_${x}_${z}`);
                
                // 設定 3D 位置：X 為路徑 (lanes)，Z 為深度 (rows)。Y 保持 0 為地面
                const posX = x * (this.cellSize + this.cellGap) - offsetX;
                const posZ = z * (this.cellSize + this.cellGap) - offsetZ;
                cellNode.setPosition(new Vec3(posX, 0, posZ));
                
                // 網格平面的 quad 預設是朝上 (XY平面), 要在 3D 地面上需要旋轉向 X 軸 -90 度
                // 注意：縮放後再旋轉可以保持比例
                cellNode.setRotationFromEuler(new Vec3(-90, 0, 0));

                // DEFAULT layer 必須明確設定：UI Camera 照不到 DEFAULT，3D Camera 照得到
                cellNode.layer = Layers.Enum.DEFAULT;

                const fillNode = new Node('Fill');
                fillNode.layer = Layers.Enum.DEFAULT;
                fillNode.setPosition(new Vec3(0, 0, 0.001));
                fillNode.setScale(new Vec3(fillScale, fillScale, 1));
                const fillRenderer = fillNode.addComponent(MeshRenderer);
                fillRenderer.mesh = quadMesh;
                if (this.defaultFillMaterial) {
                    fillRenderer.setSharedMaterial(this.defaultFillMaterial, 0);
                }
                fillRenderer.enabled = true;
                cellNode.addChild(fillNode);

                const overlayNode = new Node('Overlay');
                overlayNode.layer = Layers.Enum.DEFAULT;
                overlayNode.setPosition(new Vec3(0, 0, 0.002));
                overlayNode.setScale(new Vec3(fillScale, fillScale, 1));
                const overlayRenderer = overlayNode.addComponent(MeshRenderer);
                overlayRenderer.mesh = quadMesh;
                overlayRenderer.enabled = false;
                cellNode.addChild(overlayNode);

                const overlayAccentNode = new Node('OverlayAccent');
                overlayAccentNode.layer = Layers.Enum.DEFAULT;
                overlayAccentNode.setPosition(new Vec3(0, 0, 0.003));
                overlayAccentNode.setScale(new Vec3(fillScale, fillScale, 1));
                const overlayAccentRenderer = overlayAccentNode.addComponent(MeshRenderer);
                overlayAccentRenderer.mesh = quadMesh;
                overlayAccentRenderer.enabled = false;
                cellNode.addChild(overlayAccentNode);

                this.boardRoot.addChild(cellNode);
                const key = `${x},${z}`;
                this.cellNodes.set(key, {
                    root: cellNode,
                    fillRenderer,
                    overlayRenderer,
                    overlayAccentRenderer,
                    borderEdgeRenderers: [],
                    borderMidRenderers: [],
                    borderInnerRenderers: [],
                });
            }
        }

        UCUFLogger.info(
            LogCategory.LIFECYCLE,
            `[BoardRenderer] 棋盤建立完成 size=${this.cols}x${this.rows} cell=${this.cellSize.toFixed(2)} style=shader-jelly-v4 effectLoaded=${this.boardEffectAsset ? 1 : 0} reason=${reason} revision=${this.boardRevision}`,
        );
    }

    private clearActiveImpactFx(reason: string): void {
        if (this.activeImpactFxViews.size > 0) {
            UCUFLogger.debug(
                LogCategory.LIFECYCLE,
                `[BoardRenderer] clearActiveImpactFx reason=${reason} count=${this.activeImpactFxViews.size} revision=${this.boardRevision}`,
            );
        }

        this.activeImpactFxViews.forEach((view) => {
            try {
                view.tween.stop();
            } catch {
                // Tween 在停止或完成邊界再 stop 可能拋例外；此處只需確保 cleanup 繼續。
            }
            if (view.node?.isValid) {
                view.node.destroy();
            }
        });
        this.activeImpactFxViews.clear();
    }

    private finishImpactFx(id: string): void {
        const view = this.activeImpactFxViews.get(id);
        if (!view) {
            return;
        }

        this.activeImpactFxViews.delete(id);
        if (view.node?.isValid) {
            view.node.destroy();
        }
    }

    private failImpactFx(id: string, reason: string, error?: unknown): void {
        const view = this.activeImpactFxViews.get(id);
        if (!view) {
            return;
        }

        UCUFLogger.error(
            LogCategory.LIFECYCLE,
            `[BoardRenderer] Impact FX lifecycle 異常 id=${id} lane=${view.lane} depth=${view.depth} fxRevision=${view.boardRevision} currentRevision=${this.boardRevision} reason=${reason}`,
            error || '',
        );

        try {
            view.tween.stop();
        } catch {
            // cleanup path
        }
        this.finishImpactFx(id);
    }

    public getBoardMetrics(): { width: number; depth: number; center: Vec3 } {
        const width = this.cols * this.cellSize + Math.max(0, this.cols - 1) * this.cellGap;
        const depth = this.rows * this.cellSize + Math.max(0, this.rows - 1) * this.cellGap;
        const center = (this.boardRoot?.worldPosition || this.node.worldPosition).clone();
        return { width, depth, center };
    }

    public async waitForFloodRippleReady(timeoutMs = 5000): Promise<boolean> {
        const startedAt = Date.now();
        while (Date.now() - startedAt < timeoutMs) {
            if (this.floodRippleFillMaterial && this.floodRippleAccentFillMaterial) {
                return true;
            }
            await new Promise<void>((resolve) => {
                this.scheduleOnce(() => resolve(), 0);
            });
        }

        return !!(this.floodRippleFillMaterial && this.floodRippleAccentFillMaterial);
    }

    public getCellWorldPosition(lane: number, depth: number, yOffset = 0): Vec3 {
        const cellNode = this.cellNodes.get(`${lane},${depth}`);
        // 雙重 null guard：cellNode 可能未找到，root 節點可能已被銷毀
        if (!cellNode || !cellNode.root || !cellNode.root.isValid) {
            if (cellNode && (!cellNode.root || !cellNode.root.isValid)) {
                UCUFLogger.warn(LogCategory.LIFECYCLE, `[BoardRenderer] getCellWorldPosition: 格 (${lane},${depth}) 的 root 節點無效或已銷毀`);
            }
            return new Vec3(this.node.worldPosition.x, this.node.worldPosition.y + yOffset, this.node.worldPosition.z);
        }
        const base = cellNode.root.worldPosition;
        return new Vec3(base.x, base.y + yOffset, base.z);
    }

    public getCellFromWorldPos(pos: Vec3): { lane: number; depth: number } | null {
        // 使用 totalSize（格子+縫隙）作為判定寬度，避免落在縫隙漏偵測
        const totalSize = this.cellSize + this.cellGap;
        let best: { key: string; dist: number } | null = null;
        for (const [key, cellView] of this.cellNodes.entries()) {
            // null guard：根節點可能在場景切換時被銷毀
            if (!cellView?.root || !cellView.root.isValid) {
                UCUFLogger.warn(LogCategory.LIFECYCLE, `[BoardRenderer] getCellFromWorldPos: 格 ${key} 的 root 節點無效，跳過`);
                continue;
            }
            const dx = Math.abs(cellView.root.worldPosition.x - pos.x);
            const dz = Math.abs(cellView.root.worldPosition.z - pos.z);
            if (dx <= totalSize * 0.55 && dz <= totalSize * 0.55) {
                const dist = dx + dz;
                if (!best || dist < best.dist) best = { key, dist };
            }
        }
        if (!best) {
            return null;
        }
        const parts = best.key.split(',');
        return { lane: parseInt(parts[0], 10), depth: parseInt(parts[1], 10) };
    }

    /**
     * 部署落地（PROG-2-10875）：落點格面短暫下沉再回彈，只移動格根節點位置、不動材質；連續落地會先停掉前一段再下沉。
     */
    public playCellSink(lane: number, depth: number): void {
        const root = this.cellNodes.get(`${lane},${depth}`)?.root;
        if (!root?.isValid) return;
        Tween.stopAllByTarget(root);
        let home = this.cellSinkHome.get(root);
        if (!home) {
            home = root.position.clone();
            this.cellSinkHome.set(root, home);
        }
        root.setPosition(home);
        const dip = this.cellSize * DEPLOY_CELL_SINK.depthRatio;
        const down = new Vec3(home.x, home.y - dip, home.z);
        tween(root).to(DEPLOY_CELL_SINK.downSec, { position: down }).to(DEPLOY_CELL_SINK.upSec, { position: home }).start();
    }

    public playCellImpact(lane: number, depth: number, tint = new Color(255, 220, 140, 200)): void {
        if (!this.boardRoot?.isValid) {
            UCUFLogger.error(LogCategory.LIFECYCLE, `[BoardRenderer] playCellImpact: boardRoot 無效 lane=${lane} depth=${depth} revision=${this.boardRevision}`);
            return;
        }

        const cellNode = this.cellNodes.get(`${lane},${depth}`);
        if (!cellNode) {
            UCUFLogger.error(LogCategory.LIFECYCLE, `[BoardRenderer] playCellImpact: 找不到格資料 lane=${lane} depth=${depth} revision=${this.boardRevision}`);
            return;
        }
        // null guard：root 節點可能已被銷毀（例如棋盤重建時）
        if (!cellNode.root || !cellNode.root.isValid) {
            UCUFLogger.error(LogCategory.LIFECYCLE, `[BoardRenderer] playCellImpact: 格 (${lane},${depth}) 的 root 節點無效，revision=${this.boardRevision}`);
            return;
        }

        const flashNode = new Node(`Impact_${lane}_${depth}`);
        flashNode.layer = Layers.Enum.DEFAULT;
        flashNode.setPosition(new Vec3(cellNode.root.position.x, 0.035, cellNode.root.position.z));
        flashNode.setRotationFromEuler(new Vec3(-90, 0, 0));
        this.boardRoot.addChild(flashNode);

        const flashMaterial = new Material();
        flashMaterial.initialize({
            effectName: 'builtin-unlit',
            states: {
                blendState: { targets: [{ blend: true }] },
                depthStencilState: { depthTest: true, depthWrite: false },
                rasterizerState: { cullMode: gfx.CullMode.NONE }
            }
        });

        const mr = flashNode.addComponent(MeshRenderer);
        mr.mesh = this.flashQuadMesh;  // 重用已建立的 quad mesh
        mr.setSharedMaterial(flashMaterial, 0);
        const impactId = `${lane},${depth}#${++this.impactFxSerial}`;
        const anim = { alpha: tint.a, scale: 0.72 };
        flashNode.setScale(new Vec3(this.cellSize * anim.scale, this.cellSize * anim.scale, 1));

        const impactTween = tween(anim)
            .to(0.22, { alpha: 0, scale: 1.35 }, {
                onUpdate: () => {
                    try {
                        const view = this.activeImpactFxViews.get(impactId);
                        if (!view) {
                            return;
                        }
                        if (view.boardRevision !== this.boardRevision) {
                            this.failImpactFx(impactId, 'board revision changed during onUpdate');
                            return;
                        }
                        if (!flashNode.isValid || !this.boardRoot?.isValid) {
                            this.failImpactFx(impactId, 'flash node invalid during onUpdate');
                            return;
                        }
                        flashMaterial.setProperty('mainColor', new Color(tint.r, tint.g, tint.b, anim.alpha));
                        flashNode.setScale(new Vec3(this.cellSize * anim.scale, this.cellSize * anim.scale, 1));
                    } catch (error) {
                        this.failImpactFx(impactId, 'onUpdate threw', error);
                        return;
                    }
                }
            })
            .call(() => {
                this.finishImpactFx(impactId);
            })
            .start();

        this.activeImpactFxViews.set(impactId, {
            id: impactId,
            lane,
            depth,
            boardRevision: this.boardRevision,
            node: flashNode,
            material: flashMaterial,
            tween: impactTween,
        });
    }

    /** 吃到 buff 格時格子閃一下：增益綠、減益紫（PROG-2-9411，與頭頂光環同色系） */
    public playBuffConsumeBurst(lane: number, depth: number, isDebuff = false): void {
        this.playCellImpact(lane, depth, isDebuff ? new Color(176, 80, 230, 220) : new Color(110, 255, 140, 220));
    }

    public playSceneGambitPulse(state: BattleState, battleTactic: BattleTactic): void {
        const sceneRule = resolveBattleSceneDisplayRule(battleTactic);
        const pulseColor = sceneRule.resolvePulseColor();
        const targetCells = sceneRule.resolvePulseCells(state);

        for (const cell of targetCells) {
            this.playCellImpact(cell.lane, cell.depth, pulseColor);
        }
    }

    /**
     * 接收 BattleState 快照並更新畫面
     * 不負責邏輯判定，僅作為 View 層負責渲染。
     */
    public renderState(state: BattleState) {
        this.lastRenderedState = state;

        this.tryEnsureFloodRippleMaterial(state.battleTactic);
        this.tryEnsureLightningArcMaterial(state.battleTactic);
        this.tryEnsurePoisonFogMaterial(state.battleTactic);
        this.tryEnsureWindVortexMaterial(state.battleTactic);
        this.tryEnsureIceCrystalMaterial(state.battleTactic);
        const floodAmbientMaterial = this.resolveFloodAmbientOverlayMaterial(state.battleTactic);

        // 先將所有格子重置為預設基底與空 overlay；狀態只疊在 overlay，不改變格子是否存在。
        const sceneRule = resolveBattleSceneDisplayRule(state.battleTactic);
        state.cells.forEach((cell) => {
            const cellView = this.cellNodes.get(`${cell.lane},${cell.depth}`);
            if (!cellView) {
                return;
            }

            const baseMaterial = this.resolveCellBaseMaterial(sceneRule.resolveCellBaseStyle(cell.terrain));
            this.applyCellStyle(cellView, baseMaterial, baseMaterial);
            this.applyCellOverlayStyle(cellView, null, null);
        });

        if (floodAmbientMaterial) {
            state.cells.forEach((cell) => {
                const cellView = this.cellNodes.get(`${cell.lane},${cell.depth}`);
                if (!cellView) {
                    return;
                }

                this.applyCellOverlayStyle(cellView, floodAmbientMaterial, null);
            });
        }

        // 取出棋盤上有單位的格子並設置為高亮
        // state 的小兵
        state.units.forEach(unit => {
            if (unit.currentHp > 0) {
                const key = `${unit.lane},${unit.depth}`;
                const cellNode = this.cellNodes.get(key);
                if (cellNode) {
                    if (unit.faction === Faction.Player) {
                        // this.applyCellStyle(cellNode, this.playerOccupiedFillMaterial, this.playerOccupiedBorderMaterial);
                    } else {
                        // this.applyCellStyle(cellNode, this.enemyOccupiedFillMaterial, this.enemyOccupiedBorderMaterial);
                    }
                }
            }
        });

        state.tileEffects.forEach((effect) => {
            const cell = state.getCell(effect.lane, effect.depth);
            const cellNode = this.cellNodes.get(`${effect.lane},${effect.depth}`);
            if (!cellNode) return;
            const overlayState = sceneRule.resolveOverlayState(effect.state);
            if (!overlayState) return;
            const overlayMaterials = this.resolveSceneEffectMaterial(overlayState);
            const isFloodCurrent = state.battleTactic === BattleTactic.FloodAttack && overlayState === 'river-current';
            const primaryMaterial = isFloodCurrent
                ? (this.floodRippleFillMaterial || floodAmbientMaterial || overlayMaterials.primary)
                : overlayMaterials.primary;
            const accentMaterial = isFloodCurrent
                ? (this.floodRippleAccentFillMaterial || overlayMaterials.accent)
                : (cell?.occupantId ? null : overlayMaterials.accent);
            if (!primaryMaterial && !accentMaterial) return;
            this.applyCellOverlayStyle(cellNode, primaryMaterial, accentMaterial);
        });

        this.renderZocOverlay(state);

        // 玩家部署提示 (只在玩家回合顯示)：可部署亮綠、被占或被擋覆蓋紅色（主戰場UI規格書 §3.3，PROG-2-1876）
        this.deployPulseKeys.length = 0;
        if (this.deployHintFaction === Faction.Player) {
            const deployDepth = 0;
            for (let lane = 0; lane < GAME_CONFIG.GRID_LANES; lane++) {
                const hint = deployCellHint(state, lane, deployDepth);
                if (!hint) continue;

                const cellNode = this.cellNodes.get(`${lane},${deployDepth}`);
                if (!cellNode) continue;
                const style = deployCellStyle(hint, this.deployHoverKey === `${lane},${deployDepth}`);
                if (style === 'open') this.deployPulseKeys.push(`${lane},${deployDepth}`);
                this.applyCellOverlayStyle(cellNode, style === 'selected'
                    ? this.deployHoverFillMaterial
                    : style === 'open' ? this.playerDeployHintFillMaterial : this.enemyDeployHintFillMaterial);
            }
        }

        this.skillPreviewKeys.forEach((key) => {
            const cellNode = this.cellNodes.get(key);
            if (!cellNode) return;
            this.applyCellOverlayStyle(cellNode, this.skillPreviewFillMaterial);
        });

        this.syncFloodDebugVectors(state);
        this.syncTileBuffFx(state);
    }

    private syncFloodDebugVectors(state: BattleState): void {
        this.clearFloodDebugVectors();
        if (state.battleTactic !== BattleTactic.FloodAttack) {
            this.hasLoggedFloodRenderStateDebug = false;
            return;
        }

        const riverDir = this.getFloodRiverDirectionVector();
        const foamDir = this.getFloodFoamDirectionVector();
        const pushDir = this.getFloodEnemyPushDirectionVector(state);
        if (!riverDir || !foamDir || !pushDir) {
            return;
        }

        const pushFoamDot = pushDir.x * foamDir.x + pushDir.z * foamDir.z;
        const pushRiverDot = pushDir.x * riverDir.x + pushDir.z * riverDir.z;
        UCUFLogger.info(
            LogCategory.LIFECYCLE,
            `[BoardRenderer] Flood debug vectors river=(${riverDir.x.toFixed(3)}, ${riverDir.z.toFixed(3)}) foam=(${foamDir.x.toFixed(3)}, ${foamDir.z.toFixed(3)}) push=(${pushDir.x.toFixed(3)}, ${pushDir.z.toFixed(3)}) pushDelta=(${FLOOD_ATTACK_PUSH_LANE_DELTA}, ${FLOOD_ATTACK_PUSH_DEPTH_DELTA}) dot(push,foam)=${pushFoamDot.toFixed(3)} dot(push,river)=${pushRiverDot.toFixed(3)} colors={river:gold,push:red,foam:cyan}`,
        );
        if (pushFoamDot < 0.98) {
            UCUFLogger.warn(
                LogCategory.LIFECYCLE,
                `[BoardRenderer] Flood debug mismatch push and foam diverged dot=${pushFoamDot.toFixed(3)} push=(${pushDir.x.toFixed(3)}, ${pushDir.z.toFixed(3)}) foam=(${foamDir.x.toFixed(3)}, ${foamDir.z.toFixed(3)})`,
            );
        }
        this.hasLoggedFloodRenderStateDebug = true;
    }

    private ensureFloodDebugVectorRoot(): Node {
        if (this.floodDebugVectorRoot?.isValid) {
            return this.floodDebugVectorRoot;
        }

        const root = new Node('FloodDebugVectors');
        root.layer = Layers.Enum.DEFAULT;
        this.node.addChild(root);
        this.floodDebugVectorRoot = root;
        return root;
    }

    private clearFloodDebugVectors(): void {
        if (this.floodDebugVectorRoot?.isValid) {
            this.floodDebugVectorRoot.destroy();
        }
        this.floodDebugVectorRoot = null;
    }

    private createFloodDebugArrow(parent: Node, label: string, origin: Vec3, direction: Vec3, length: number, color: Color): void {
        const normalizedDirection = this.normalizeFloodDebugDirection(direction);
        if (!normalizedDirection) {
            return;
        }

        const yawDeg = Math.atan2(normalizedDirection.x, normalizedDirection.z) * 180 / Math.PI;
        const shaft = new Node(`FloodDebug_${label}_Shaft`);
        shaft.layer = Layers.Enum.DEFAULT;
        const shaftRenderer = shaft.addComponent(MeshRenderer);
        shaftRenderer.mesh = this.flashQuadMesh;
        shaftRenderer.setSharedMaterial(this.createFloodDebugVectorMaterial(color), 0);
        shaft.setRotationFromEuler(-90, yawDeg, 0);
        shaft.setScale(new Vec3(Math.max(this.cellSize * 0.10, 0.08), length * 0.72, 1));
        shaft.setWorldPosition(
            origin.x + normalizedDirection.x * length * 0.34,
            origin.y,
            origin.z + normalizedDirection.z * length * 0.34,
        );
        parent.addChild(shaft);

        const head = new Node(`FloodDebug_${label}_Head`);
        head.layer = Layers.Enum.DEFAULT;
        const headRenderer = head.addComponent(MeshRenderer);
        headRenderer.mesh = this.flashQuadMesh;
        headRenderer.setSharedMaterial(this.createFloodDebugVectorMaterial(color), 0);
        head.setRotationFromEuler(-90, yawDeg, 45);
        const headSize = Math.max(this.cellSize * 0.22, 0.14);
        head.setScale(new Vec3(headSize, headSize, 1));
        head.setWorldPosition(
            origin.x + normalizedDirection.x * length * 0.78,
            origin.y,
            origin.z + normalizedDirection.z * length * 0.78,
        );
        parent.addChild(head);
    }

    private createFloodDebugVectorMaterial(color: Color): Material {
        const material = new Material();
        material.initialize({
            effectName: 'builtin-unlit',
            states: {
                blendState: { targets: [{ blend: true }] },
                depthStencilState: { depthTest: true, depthWrite: false },
                rasterizerState: { cullMode: gfx.CullMode.NONE },
            },
        });
        material.setProperty('mainColor', color);
        return material;
    }

    private normalizeFloodDebugDirection(direction: Vec3 | null): Vec3 | null {
        if (!direction) {
            return null;
        }

        const normalized = new Vec3(direction.x, 0, direction.z);
        if (normalized.lengthSqr() <= 0.0001) {
            return null;
        }

        normalized.normalize();
        return normalized;
    }

    private resolveSceneEffectMaterial(state: string): SceneEffectMaterialSet {
        switch (state) {
            case 'hazard-fire':
                return { primary: this.sceneEffectFireFillMaterial, accent: null };
            case 'river-current':
                return {
                    primary: this.floodRippleFillMaterial || this.iceCrystalFillMaterial || this.sceneEffectWaterFillMaterial,
                    accent: this.floodRippleAccentFillMaterial,
                };
            case 'hazard-rock':
                return { primary: this.windVortexFillMaterial || this.sceneEffectRockFillMaterial, accent: null };
            case 'night-raid':
                return { primary: this.lightningArcFillMaterial || this.sceneEffectCampFillMaterial, accent: null };
            case 'ambush-field':
                return { primary: this.poisonFogFillMaterial || this.sceneEffectForestFillMaterial, accent: null };
            case 'scene-floodgate':
                return { primary: this.sceneEffectCampFillMaterial, accent: null };
            default:
                return { primary: null, accent: null };
        }
    }

    private resolveFloodAmbientOverlayMaterial(battleTactic: BattleTactic): Material | null {
        if (battleTactic !== BattleTactic.FloodAttack) {
            return null;
        }

        return this.floodRippleFillMaterial || this.sceneEffectWaterFillMaterial;
    }

    private syncTileBuffFx(_state: BattleState): void {
        // 因需求變更，移除地板光暈特效，改由 UnitRenderer 的文字伸縮替代
        // 為了相容性保留空方法，確保呼叫正常
        return;
    }
}
