import { UCUFLogger, LogCategory } from '../utils/UCUFLogger';
// @spec-source → 見 docs/cross-reference-index.md
import { Animation, Camera, Color, Director, Layers, MeshRenderer, Node, ParticleSystem, Sprite, Vec3, director, tween, v3 } from "cc";
import { LEGACY_SHAKE, getBattleJuice, sampleShake, shakeParamsFor, shakeRemainingStrength, shouldReplaceShake, type ShakeOffset, type ShakeTier, type ShakeTierName } from "../../battle/shared/BattleJuice";
import { VfxBlockEntry, VfxEffectDef } from "../config/VfxEffectConfig";
import { PoolSystem } from "./PoolSystem";
import { floatPositionAnchorKey } from "./FloatTextStyle";
import { services } from "../managers/ServiceLoader";
import { ParticleOverride, applyParticleOverride, applyParticleSizeScale } from "../utils/ParticleUtils";
import { VFX_BLOCK_REGISTRY } from '../config/vfx-block-registry';
import { sfxClipVolume } from '../config/SfxVolumeTable';
import { loadReduceMotionPref } from './BattleSettingsView';
import { cameraShakeAllowed, calmBlockOverride } from '../../battle/shared/ReduceMotionGate';

/**
 * 視覺特效系統
 *
 * 統一管理特效 Prefab 的播放、定時自動回收。
 * 底層依賴 PoolSystem 做節點複用，避免 GC 壓力。
 *
 * Unity 對照：
 *   playEffect  ≈ Instantiate(prefab) + ParticleSystem.Play() + 定時 Destroy/Return to Pool
 *   recycleEffect ≈ 手動 ReturnToPool
 *   showDamageText ≈ 產生 World Space Canvas 文字飄字
 *
 * 使用方式：
 *   services().effect.playEffect("Boom", targetPos, 1.5, parentNode);
 *   services().effect.recycleEffect("FireAura", auraNode);
 */
/** 攝影機元件（含 Component 的 node／isValid；測試用的 cc 型別宣告較精簡）。 */
type CameraLike = Camera & { node: Node; isValid: boolean };

export class EffectSystem {
    private poolSystem: PoolSystem | null = null;
    /** vfx-effects.json 的快取表（key = 效果 key，如 'battle_hit_default'）*/
    private effectTable = new Map<string, VfxEffectDef>();

    public setup(poolSystem: PoolSystem): void {
        this.poolSystem = poolSystem;
    }

    // ─────────────────────────────────────────
    //  主要 API
    // ─────────────────────────────────────────

    /**
     * PROG-2-9358：池節點取出時沒有父節點（NodePool.get 會把它從場景拔掉），
     * 呼叫端沒指定 parent 就得掛回場景根，否則粒子照播但不在場景裡、永遠看不到。
     */
    private attachVfxNode(node: Node, parent?: Node): void {
        if (parent && parent.isValid) { node.parent = parent; return; }
        if (node.parent) return;
        const scene = director.getScene();
        if (scene) node.parent = scene;
    }

    /**
     * 播放指定特效 Prefab，duration 秒後自動停止粒子並回收節點。
     * duration=0 表示不自動回收，需呼叫方手動 recycleEffect()。
     *
     * Unity 對照：
     *   Instantiate(prefab, position, rotation)
     *   + GetComponentsInChildren<ParticleSystem>().Play()
     *   + Destroy(go, duration)
     *
     * @param key      PoolSystem 中的 Prefab key
     * @param position 世界座標
     * @param duration 自動回收的秒數（0 = 不自動回收）
     * @param parent   掛載的父節點（可選）
     * @returns        取出的節點，null 表示 key 未在 PoolSystem 中註冊
     */
    public playEffect(key: string, position: Vec3, duration: number, parent?: Node): Node | null {
        const node = this.poolSystem?.acquire(key);
        if (!node) {
            UCUFLogger.warn(LogCategory.DATA, `[EffectSystem] key 未在 PoolSystem 中註冊: ${key}`);
            return null;
        }

        node.active = true;
        this.attachVfxNode(node, parent);
        node.setWorldPosition(position);

        this.playAllParticles(node);
        this.playAllAnimations(node);

        if (duration > 0) {
            // 使用 setTimeout 而非 scheduleOnce，因為 EffectSystem 不是 Component
            setTimeout(() => {
                this.stopAllParticles(node);
                this.stopAllAnimations(node);
                this.poolSystem?.release(key, node);
            }, duration * 1000);
        }

        return node;
    }

    /**
     * 手動停止特效並回收到物件池。
     * 用於 duration=0 的持續性特效（如 Buff 光環）。
     */
    public recycleEffect(key: string, node: Node): void {
        if (!this.poolSystem) {
            node.destroy();
            return;
        }
        this.stopAllParticles(node);
        this.stopAllAnimations(node);
        this.poolSystem.release(key, node);
    }

    /**
     * 傷害飄字入口（此版本將邏輯委託給 FloatTextSystem）
     * Unity 對照：在 World Space Canvas 上 Instantiate 飄字 Prefab
     */
    public showDamageText(position: Vec3, value: number, isCrit = false, anchorKey?: string): void {
        services().floatText.showDamage(value, position, isCrit, anchorKey ?? floatPositionAnchorKey(position));
    }

    // ─────────────────────────────────────────
    //  內部工具：遞迴控制粒子與動畫
    // ─────────────────────────────────────────

    /** 播放節點樹下所有 ParticleSystem */
    public playAllParticles(node: Node): void {
        node.getComponentsInChildren(ParticleSystem).forEach(p => p.play());
    }

    /** 停止並清除節點樹下所有 ParticleSystem */
    public stopAllParticles(node: Node): void {
        node.getComponentsInChildren(ParticleSystem).forEach(p => { p.stop(); p.clear(); });
    }

    /** 播放節點樹下所有 Animation */
    public playAllAnimations(node: Node): void {
        node.getComponentsInChildren(Animation).forEach(a => a.play());
    }

    /** 停止節點樹下所有 Animation */
    public stopAllAnimations(node: Node): void {
        node.getComponentsInChildren(Animation).forEach(a => a.stop());
    }

    // ─────────────────────────────────────────
    //  FxGroup：批次粒子群組控制（S-2）
    //  Unity 對照：GetComponentsInChildren<ParticleSystem>().ForEach(ps => ps.Play())
    // ─────────────────────────────────────────

    /**
     * 播放節點樹下所有 ParticleSystem 與 Animation。
     * 適用於由多個子粒子系統組成的技能特效 Prefab（例如：主爆炸 + 碎片 + 光環三個子系統）。
     *
     * @param node  特效根節點
     * @param loop  若填入值，強制覆寫每個 ParticleSystem 的 loop 屬性後再播放
     */
    public playGroup(node: Node, loop?: boolean): void {
        try {
            this.sanitizeVfxNode(node);

            const systems = node.getComponentsInChildren(ParticleSystem);
            if (loop !== undefined) systems.forEach(ps => ps.loop = loop);
            systems.forEach(ps => {
                try {
                    ps.play();
                } catch (e) {
                    UCUFLogger.error(LogCategory.DATA, `[EffectSystem] ParticleSystem播放失敗 (${node.name}):`, e);
                }
            });

            node.getComponentsInChildren(Animation).forEach(a => {
                try {
                    a.play();
                } catch (e) {
                    UCUFLogger.error(LogCategory.DATA, `[EffectSystem] Animation播放失敗 (${node.name}):`, e);
                }
            });
        } catch (e) {
            // [QA/Vibe] 捕捉頂層崩潰，確保不中斷遊戲循環
            UCUFLogger.error(LogCategory.DATA, `[EffectSystem] playGroup 發生嚴重錯誤 (${node.name}):`, e);
        }
    }

    /**
     * [DEFENSIVE] 清理/校正 VFX 節點狀態。
     * 防止如 Simple.updateUVs 等底層渲染崩潰。
     * 也確保 Layer 設定正確（非 UI 特效不應處於 UI Layer）。
     */
    private sanitizeVfxNode(node: Node): void {
        // 1. 強制 Layer 校正：3D 特效用 DEFAULT layer 才能被 3D Camera 渲染
        // PROG-2-9361：引擎的 DEFAULT 是 1 << 30（Layers.Enum.DEFAULT），不是 1 << 0。
        // 原本寫成 1 << 0，會把本來正確的 prefab 改到沒有任何攝影機會畫的層，特效全部看不到。
        const DEFAULT_LAYER = Layers.Enum.DEFAULT;
        const UI_3D_LAYER = 1 << 23;  // Layers.Enum.UI_3D
        const UI_2D_LAYER = 1 << 25;  // Layers.Enum.UI_2D
        const needsLayerFix = node.layer === UI_2D_LAYER || node.layer === UI_3D_LAYER;

        if (needsLayerFix) {
            UCUFLogger.warn(LogCategory.DATA, `[EffectSystem:Sanitize] "${node.name}" Layer=${node.layer} 在 UI 層級，強制修正為 DEFAULT`);
        }

        // 對整棵節點樹設定 layer（即使當前正確也統一設定，防止子節點不一致）
        node.layer = DEFAULT_LAYER;
        node.walk((child: Node) => {
            child.layer = DEFAULT_LAYER;
        });

        // 2. 診斷 ParticleSystem 狀態
        const allPS = node.getComponentsInChildren(ParticleSystem);
        let enabledCount = 0;
        allPS.forEach(ps => {
            if (!ps.enabled) {
                // [TEMP-QA] 若 PS 被 BuffEffectPrefabController 停用，嘗試重新啟用
                // 除非是根節點上的「遺留」PS（通常被 disableLegacyRootParticle 明確停用）
                const isRootPS = ps.node === node;
                if (!isRootPS) {
                    UCUFLogger.warn(LogCategory.DATA, `[EffectSystem:Sanitize] 重新啟用被停用的 PS: "${ps.node.name}"`);
                    ps.enabled = true;
                    ps.playOnAwake = true;
                }
            }
            if (ps.enabled) enabledCount++;
        });

        if (enabledCount === 0 && allPS.length > 0) {
            UCUFLogger.error(LogCategory.DATA, `[EffectSystem:Sanitize] "${node.name}" 所有 ${allPS.length} 個 ParticleSystem 都被停用！特效將不可見。`);
        }

        // 3. 深度檢查渲染組件：防止底層內核在 updateUVs 或 render 階段崩潰
        node.walk((target: Node) => {
            // 檢查 Sprite
            const sprite = target.getComponent(Sprite);
            if (sprite && sprite.enabled && !sprite.spriteFrame) {
                UCUFLogger.error(LogCategory.DATA, `[EffectSystem:Sanitize] 節點 "${target.name}" 缺少 SpriteFrame，已強制停用以防止 Simple.updateUVs 崩潰`);
                sprite.enabled = false;
            }

            // 檢查 MeshRenderer (防止 Mesh 為空或材質無效)
            const mr = target.getComponent(MeshRenderer);
            if (mr && mr.enabled) {
                if (!mr.mesh) {
                    UCUFLogger.error(LogCategory.DATA, `[EffectSystem:Sanitize] 節點 "${target.name}" 缺少 Mesh，已強制停用 MeshRenderer`);
                    mr.enabled = false;
                }
                const mat = mr.getSharedMaterial(0);
                if (!mat) {
                    UCUFLogger.error(LogCategory.DATA, `[EffectSystem:Sanitize] 節點 "${target.name}" 缺少 Material，已強制停用 MeshRenderer`);
                    mr.enabled = false;
                }
            }
        });
    }

    /**
     * 停止節點樹下所有 ParticleSystem 與 Animation。
     *
     * @param node   特效根節點
     * @param clear  是否同時清除場景中已存在的粒子（預設 false，讓現有粒子自然消亡）
     */
    public stopGroup(node: Node, clear = false): void {
        node.getComponentsInChildren(ParticleSystem).forEach(ps => {
            ps.stop();
            if (clear) ps.clear();
        });
        node.getComponentsInChildren(Animation).forEach(a => a.stop());
    }

    /**
     * 設定節點樹下所有 ParticleSystem 的 loop 屬性。
     * 用於持續特效（Buff 光環）需要動態切換循環/單次播放時。
     *
     * @param node  特效根節點
     * @param loop  true = 持續循環，false = 播放一次後自動停止
     */
    public setGroupLoop(node: Node, loop: boolean): void {
        node.getComponentsInChildren(ParticleSystem).forEach(ps => ps.loop = loop);
    }

    // ─────────────────────────────────────────
    //  playOnce：一次性特效語義明確版（S-4）
    // ─────────────────────────────────────────

    /**
     * 播放一次性特效（播放後自動回收，無需手動 recycleEffect）。
     * 語義等同 playEffect(key, position, duration, parent)，
     * 但名稱更明確地表達「一次性播放後回收」的意圖，適用於：
     *   - UnitDied 觸發的死亡爆炸
     *   - UnitDamaged 觸發的受擊衝擊波
     *   - 技能命中的一次性衝擊環
     *
     * Unity 對照：Object.Instantiate(prefab, pos) + Object.Destroy(go, duration)
     *
     * @param key      PoolSystem 中的 Prefab key
     * @param position 世界座標
     * @param duration 自動回收的秒數（預設 2.0 秒）
     * @param parent   掛載的父節點（可選）
     * @returns        取出的節點，null 表示 key 未在 PoolSystem 中註冊
     */
    public playOnce(key: string, position: Vec3, duration: number = 2.0, parent?: Node): Node | null {
        return this.playEffect(key, position, duration, parent);
    }

    // ─────────────────────────────────────────
    //  playBlock：VFX Block Registry 整合（M-3）
    //  Unity 對照：Addressables.LoadAssetAsync<GameObject>(blockId) + PlayEffect
    // ─────────────────────────────────────────

    /**
     * 依 VFX Block Registry 中的 blockId 播放特效，並可套用粒子動態覆寫。
     *
     * 這是 S-1~S-4 工作的整合出口：
     *   blockId → 查 VFX_BLOCK_REGISTRY 取得 renderMode / audio
     *         → PoolSystem.acquire(blockId) 取出節點
     *         → applyParticleOverride() 套用覆寫參數（可選）
     *         → playGroup() 啟動粒子群組
     *         → duration 秒後自動 release 回 pool
     *
     * 若 blockId 有對應的 audio 欄位，自動透過 AudioSystem 播放音效。
     *
     * @param blockId   VFX_BLOCK_REGISTRY 中的 id（同時也是 PoolSystem 的 key）
     * @param position  世界座標
     * @param override  可選的粒子動態覆寫參數（顏色、速度、大小等）
     * @param duration  自動回收秒數（預設 2.0），0 = 不自動回收
     * @param parent    掛載父節點（可選）
     * @returns         節點實例，null 表示 blockId 未在 PoolSystem 中註冊
     */
    public playBlock(
        blockId: string,
        position: Vec3,
        override?: ParticleOverride,
        duration: number = 2.0,
        parent?: Node
    ): Node | null {
        // 0. 減少動態：粒子縮小減弱（playFullEffect／playComposite 皆經此處；跳字與命中提示不走這裡，PROG-2-12070）
        override = calmBlockOverride(override, loadReduceMotionPref());
        // 1. 查詢 Block 定義（驗證 blockId 合法性）
        const block = VFX_BLOCK_REGISTRY.find(b => b.id === blockId);
        if (!block) {
            UCUFLogger.warn(LogCategory.DATA, `[EffectSystem] playBlock: blockId "${blockId}" 在 VFX_BLOCK_REGISTRY 中不存在`);
            return null;
        }

        // 2. 從物件池取出節點
        const node = this.poolSystem?.acquire(blockId);
        if (!node) {
            // 輸出 renderMode 協助診斷（例：開發者忘記為 cpu-only 的 Trail 積木建立 Prefab）
            const message = `[EffectSystem] playBlock: "${blockId}" 未在 PoolSystem 中註冊（prefab 載入失敗？）。renderMode=${block.renderMode}, prefabPath=${block.prefabPath ?? '未設定'}`;
            if (this._isPreviewMode()) {
                UCUFLogger.info(LogCategory.DATA, `${message} [preview mode skip]`);
            } else {
                UCUFLogger.error(LogCategory.DATA, message);
            }
            return null;
        }

        // 3. 定位
        node.active = true;
        this.attachVfxNode(node, parent);
        node.setWorldPosition(position);

        // 4. 先執行 sanitize（修正 layer / 重新啟用被停用的 PS）
        this.sanitizeVfxNode(node);

        // 5. 套用粒子動態覆寫（在 sanitize 之後，確保新啟用的 PS 也能接收到覆寫）
        const allPS = node.getComponentsInChildren(ParticleSystem);
        // 大小倍率每次都套（含 1 倍）：物件池重用的節點要還原成 prefab 原本的大小（PROG-2-9374）
        allPS.forEach(ps => applyParticleSizeScale(ps, override?.sizeScale ?? 1));
        if (override) {
            allPS.filter(ps => ps.enabled).forEach(ps => applyParticleOverride(ps, override));
        }

        // 6. [TEMP-QA] 診斷日誌：確認粒子系統狀態
        const enabledPS = allPS.filter(ps => ps.enabled);
        UCUFLogger.info(LogCategory.DATA, `[EffectSystem:playBlock] "${blockId}" PS狀態: 全部=${allPS.length}, 啟用=${enabledPS.length}, Layer=${node.layer}, Pos=${position.toString()}`);
        enabledPS.forEach(ps => {
            const renderer = (ps as any).renderer;
            const hasTexture = renderer?._mainTexture != null;
            const hasMaterial = renderer?._cpuMaterial != null || renderer?._gpuMaterial != null;
            UCUFLogger.info(LogCategory.DATA, `  ↳ PS "${ps.node.name}": size=${ps.startSizeX.constant.toFixed(2)}, speed=${ps.startSpeed.constant.toFixed(2)}, rate=${ps.rateOverTime.constant}, tex=${hasTexture}, mat=${hasMaterial}, loop=${ps.loop}`);
        });

        // 7. 播放粒子群組與動畫（跳過重複 sanitize）
        try {
            allPS.filter(ps => ps.enabled).forEach(ps => {
                try { ps.play(); } catch (e) {
                    UCUFLogger.error(LogCategory.DATA, `[EffectSystem] PS播放失敗 "${ps.node.name}":`, e);
                }
            });
            node.getComponentsInChildren(Animation).forEach(a => {
                try { a.play(); } catch (e) {
                    UCUFLogger.error(LogCategory.DATA, `[EffectSystem] Animation播放失敗:`, e);
                }
            });
        } catch (e) {
            UCUFLogger.error(LogCategory.DATA, `[EffectSystem] playBlock 渲染啟動失敗 "${blockId}":`, e);
        }

        // 8. 定時回收
        if (duration > 0) {
            setTimeout(() => {
                this.stopGroup(node, true);
                this.poolSystem?.release(blockId, node);
            }, duration * 1000);
        }

        return node;
    }

    private parseTintHex(hex: string): Color | undefined {
        const normalized = hex.trim();
        if (!normalized) {
            return undefined;
        }

        const formatted = normalized.startsWith("#") ? normalized : `#${normalized}`;
        const color = new Color();
        const colorAny = color as unknown as { fromHEX?: (value: string) => void };
        const ctorAny = Color as unknown as { fromHEX?: (out: Color, value: string) => void };

        try {
            if (typeof colorAny.fromHEX === "function") {
                colorAny.fromHEX(formatted);
                return color;
            }
            if (typeof ctorAny.fromHEX === "function") {
                ctorAny.fromHEX(color, formatted);
                return color;
            }
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, `[EffectSystem] invalid tintHex "${hex}"`, error);
        }

        return undefined;
    }

    private _isPreviewMode(): boolean {
        try {
            const globalScope = globalThis as any;
            const search = globalScope?.window?.location?.search as string | undefined;
            const query = new URLSearchParams(search ?? '');
            const queryMode = query.get('previewMode') ?? query.get('PREVIEW_MODE');
            const storedMode = globalScope?.window?.localStorage?.getItem('PREVIEW_MODE') ?? '';
            return queryMode === 'true' || storedMode === 'true';
        } catch {
            return false;
        }
    }

    // ──────────────────────────────────────────────────────────────────────────
    // M-7 三位一體：VFX + 音效 + 浮字通知
    // ──────────────────────────────────────────────────────────────────────────

    /**
     * 批量注冊 VFX 效果定義（從 vfx-effects.json 載入後呼叫）。
     * 建議在 ServiceLoader.loadVfxEffects() 中使用。
     */
    public registerEffects(table: Record<string, VfxEffectDef>): void {
        for (const [key, def] of Object.entries(table)) {
            this.effectTable.set(key, def);
        }
    }

    /**
     * 特效-音效-通知三位一體播放 API。
     *
     * 單一入口觸發「特效 + 音效 + 浮字」，防止視/聽/邏輯不一致。
     * v2 起：若 def.blocks[] 存在且不為空，改用 playComposite() 依序播放多層積木；
     *         否則沿用 v1 的單 blockId 行為，保持完全向下相容。
     *
     * 使用範例：
     *   services().effect.playFullEffect('battle_hit_default', targetWorldPos);
     *   services().effect.playFullEffect('battle_skill_ultimate', casterPos);
     *
     * @param key       vfx-effects.json 中的效果鍵名
     * @param position  世界座標
     * @param override  可選的粒子動態覆寫參數
     */
    public playFullEffect(key: string, position: Vec3, override?: ParticleOverride): void {
        const def = this.effectTable.get(key);
        if (!def) {
            UCUFLogger.warn(LogCategory.DATA, `[EffectSystem] playFullEffect: key "${key}" 未在 effectTable 中找到（已呼叫 loadVfxEffects 嗎？）`);
            return;
        }

        // 1. 播放特效（v2 多層 / v1 單層）
        if (def.blocks && def.blocks.length > 0) {
            this.playComposite(def.blocks, position, def.lifetime ?? 2.0, override);
        } else {
            this.playBlock(def.blockId, position, override, def.lifetime ?? 2.0);
        }

        // 2. 鏡頭震動（v2）
        if (def.cameraShake) {
            this.playCameraShake(def.cameraShake.strength, def.cameraShake.duration);
        }

        // 3. 播放音效
        if (def.audio) {
            services().audio.playSfx(def.audio, sfxClipVolume(def.audio)); // PROG-2-11106：沒帶音量時依 sfx-volume.json 的 clip 表
        }

        // 4. 顯示 floatText 通知
        if (def.notify?.type === 'floatText') {
            services().floatText.show('status', services().i18n.t(def.notify.textKey), position, floatPositionAnchorKey(position));
        }
    }

    // ──────────────────────────────────────────────────────────────────────────
    // Milestone 2：多層積木組合播放（v2）
    // ──────────────────────────────────────────────────────────────────────────

    /**
     * 依照 blocks[] 定義依序播放多個 VFX Block，每個 block 可設定獨立延遲與參數。
     *
     * 設計意圖：讓配方設計師能在 vfx-effects.json 中疊加 3~5 個積木，
     * 形成「蓄氣 → 揮砍 → 衝擊波」等分層動態，而不需要手動建 compound prefab。
     *
     * @param blocks     積木序列（已通過 normalizeBlockEntries 驗證）
     * @param basePos    世界座標（各積木相對此點套用 offset）
     * @param lifetime   父 effect 的存活秒數（作為 block duration 的 fallback）
     * @param override   粒子動態覆寫（套用到所有 block）
     */
    public playComposite(
        blocks: readonly VfxBlockEntry[],
        basePos: Vec3,
        lifetime: number,
        override?: ParticleOverride,
    ): void {
        for (const entry of blocks) {
            const delayMs = Math.max(0, entry.delay) * 1000;
            const duration = entry.duration ?? lifetime;

            // 合併 override：塊級 scale 優先，否則沿用父級 override
            const blockOverride: ParticleOverride | undefined = (() => {
                const tintColor = entry.tintHex ? this.parseTintHex(entry.tintHex) : undefined;
                if (!entry.scale && !tintColor && !override) return undefined;
                return {
                    ...override,
                    ...(entry.scale !== undefined ? { sizeScale: entry.scale } : {}),
                    ...(tintColor ? { startColor: tintColor } : {}),
                };
            })();

            // 計算實際世界座標（套用 offset）
            const pos = entry.offset
                ? new Vec3(
                    basePos.x + entry.offset[0],
                    basePos.y + entry.offset[1],
                    basePos.z + entry.offset[2],
                )
                : basePos;

            if (delayMs <= 0) {
                this.playBlock(entry.blockId, pos, blockOverride, duration);
            } else {
                setTimeout(() => {
                    this.playBlock(entry.blockId, pos, blockOverride, duration);
                }, delayMs);
            }
        }
    }

    /** 目前這段鏡頭震動預計結束的時間（毫秒時戳），用來擋掉重疊的震動。 */
    private cameraShakeEndMs = 0;

    /**
     * 鏡頭震動（v2）。
     *
     * 取得場景主 Camera 節點後，用 tween 做 8 次 180° 交替位移再歸零，
     * 模擬爆炸後的搖晃感。不影響 Camera 的邏輯焦點，只移動節點位置。
     *
     * @param strength  震動振幅（世界單位）
     * @param duration  總持續秒數
     */
    public playCameraShake(strength: number, duration: number): void {
        if (!cameraShakeAllowed(loadReduceMotionPref())) return; // 減少動態：不震（PROG-2-11088）
        const scene = director.getScene();
        if (!scene) return;

        // 尋找主攝影機節點（Camera component）
        const cameraNode = scene.getComponentInChildren(Camera)?.node;
        if (!cameraNode) {
            UCUFLogger.warn(LogCategory.DATA, '[EffectSystem] playCameraShake: 找不到主 Camera 節點，跳過震動');
            return;
        }

        // 重疊保護（PROG-2-9401）：上一段還在震時不再疊新的，否則新一段會把「震到一半的位置」當原點，鏡頭就漂走了
        // PROG-2-10239：打擊感震動器（shaker）進行中時同樣不疊，兩條路徑共用同一個攝影機原點保護
        const nowMs = Date.now();
        if (nowMs < this.cameraShakeEndMs || this.shaker.node) return;
        this.cameraShakeEndMs = nowMs + duration * 1000;

        const origin = cameraNode.position.clone();
        const stepDuration = duration / 8;

        // 建立 8 步交替震動序列後回到原點
        const seq = tween(cameraNode)
            .to(stepDuration, { position: v3(origin.x + strength, origin.y, origin.z) })
            .to(stepDuration, { position: v3(origin.x - strength, origin.y, origin.z) })
            .to(stepDuration, { position: v3(origin.x, origin.y + strength * 0.6, origin.z) })
            .to(stepDuration, { position: v3(origin.x, origin.y - strength * 0.6, origin.z) })
            .to(stepDuration, { position: v3(origin.x + strength * 0.4, origin.y, origin.z) })
            .to(stepDuration, { position: v3(origin.x - strength * 0.4, origin.y, origin.z) })
            .to(stepDuration, { position: v3(origin.x, origin.y + strength * 0.2, origin.z) })
            .to(stepDuration, { position: origin });

        seq.start();
    }

    // ── 打擊感震動器（PROG-2-10239）：輕／中／重三級、含衰減；整個戰場共用這一個，逐幀位移不配置物件 ──
    private readonly shaker = {
        node: null as Node | null,
        ox: 0, oy: 0, oz: 0,
        elapsed: 0,
        tier: LEGACY_SHAKE as ShakeTier,
        decay: 2,
        out: { x: 0, y: 0 } as ShakeOffset,
    };
    private shakeCamera: CameraLike | null = null;

    /**
     * 命中打擊感震動（輕／中／重）。參數在 data/battle-juice.json 的 cameraShake；
     * enabled=false 時退回舊版固定震動（playCameraShake）。已有更強的震動進行中就忽略，不疊加。
     */
    public playHitCameraShake(tierName: ShakeTierName): void {
        if (!cameraShakeAllowed(loadReduceMotionPref())) return; // 減少動態：不震（PROG-2-11088）
        const cfg = getBattleJuice();
        if (!cfg.cameraShake.enabled) { this.playCameraShake(LEGACY_SHAKE.strength, LEGACY_SHAKE.durationSec); return; }
        const tier = shakeParamsFor(tierName, cfg);
        const s = this.shaker;
        if (s.node) {
            // 進行中：只有更強才重新起震，原點沿用（鏡頭不會因為疊震而漂）
            if (!shouldReplaceShake(shakeRemainingStrength(s.elapsed, s.tier, s.decay), tier)) return;
            s.tier = tier; s.decay = cfg.cameraShake.decayPower; s.elapsed = 0;
            return;
        }
        if (Date.now() < this.cameraShakeEndMs) return; // 舊版 tween 震動進行中
        const cam = this.resolveShakeCamera();
        if (!cam) return;
        s.node = cam.node;
        s.ox = cam.node.position.x; s.oy = cam.node.position.y; s.oz = cam.node.position.z;
        s.tier = tier; s.decay = cfg.cameraShake.decayPower; s.elapsed = 0;
        director.on(Director.EVENT_AFTER_UPDATE, this.tickShake, this);
    }

    private resolveShakeCamera(): CameraLike | null {
        const cached = this.shakeCamera;
        if (cached?.isValid && cached.node?.isValid) return cached;
        const scene = director.getScene();
        this.shakeCamera = scene ? (scene.getComponentInChildren(Camera) as CameraLike | null) : null;
        return this.shakeCamera;
    }

    private readonly tickShake = (): void => {
        const s = this.shaker;
        const node = s.node;
        if (!node?.isValid) { this.endShake(false); return; }
        s.elapsed += director.getDeltaTime();
        if (s.elapsed >= s.tier.durationSec) { this.endShake(true); return; }
        sampleShake(s.elapsed, s.tier, s.decay, s.out);
        node.setPosition(s.ox + s.out.x, s.oy + s.out.y, s.oz);
    };

    private endShake(restore: boolean): void {
        const s = this.shaker;
        if (restore && s.node?.isValid) s.node.setPosition(s.ox, s.oy, s.oz);
        s.node = null;
        director.off(Director.EVENT_AFTER_UPDATE, this.tickShake, this);
    }

    /** 查詢已注冊的效果定義（給開發工具或 debug 用）。 */
    public getEffectDef(key: string): VfxEffectDef | undefined {
        return this.effectTable.get(key);
    }

    /** 列出所有已注冊的效果鍵名。 */
    public getAllEffectKeys(): string[] {
        return Array.from(this.effectTable.keys());
    }
}
