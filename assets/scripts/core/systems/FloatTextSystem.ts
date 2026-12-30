// @spec-source → 見 docs/cross-reference-index.md
import { Camera, Color, Font, Label, Node, Tween, tween, UIOpacity, UITransform, Vec3 } from "cc";
import { floatAnchorEvictFadeSec, floatAnchorSlotCap, floatCritTiltDeg, floatEvictFadeSec, floatPopMul, floatSpreadTuning } from "../../battle/shared/BattleJuice";
import { currentRealPerDesign, readableScaleFor } from "../../ui/core/BattleReadableScale";
import {
    FLOAT_MISS_TEXT, FLOAT_REPEAT_WINDOW_MS, FLOAT_TEXT_STYLES, FloatBurstMerger, FloatRepeatMerger, FloatStaggerTracker, floatBurstKey, floatBurstText, floatLayerInsertIndex, floatLayerWeight, floatMotionFor, floatRepeatText, isFloatBurstType, isFloatRepeatType, parseFloatBurstValue, floatAnchorEvictIndex, floatAvoidShift, floatEffectiveHeight, floatFitFontSize, floatHalfWidth, floatPositionAnchorKey, floatRealLifeMs, floatSpreadShift, FLOAT_READABLE_TARGET,
    type FloatAvoidRect, type FloatSpreadRect, type FloatTextStyle, type FloatTextType,
} from "./FloatTextStyle";
import { loadReduceMotionPref } from "./BattleSettingsView";

export type { FloatTextType } from './FloatTextStyle';

interface PoolEntry {
    node: Node;
    label: Label;
    opacity: UIOpacity;
    /** 目前這個字的半寬／半高（UI 像素），跨單位錯開比對用（PROG-2-10588） */
    halfW: number;
    halfH: number;
    /** 起點 y 與往上飄的總距離，用來換算已完成的比例（跨單位錯開預測路徑用） */
    startY: number;
    rise: number;
    /** 錨點（單位 id 或座標錨點）與本次出現時間；同錨點超額時據以挑出最舊的字（PROG-2-10643） */
    anchor: string;
    startMs: number;
    /** 層級權重（暴擊最高、提示最低），新字依此插在較重的字下面 */
    layer: number;
}

/** 低於這個不透明度視為已淡出，不再擋後來的字 */
const SPREAD_MIN_OPACITY = 60;

/**
 * 動態飄字系統 — 統一管理所有浮動文字
 *
 * 設計特性：
 *   1. 型別驅動：外觀設定（顏色/大小/動畫）集中在 FLOAT_TEXT_STYLES（FloatTextStyle.ts），一目了然
 *   2. 物件池：每種類型維護獨立閒置池，避免 GC 卡頓
 *   3. maxConcurrent 硬上限：連擊時同類型超量則強制回收最舊節點，不讓飄字爆炸
 *   4. BMFont 支援：registerFont() 可替換系統字型（Phase 3 使用）
 *   5. 語系相容：registerFont() 可傳入 I18nSystem.getFont()，讓飄字跟隨語系字型切換
 *
 * Unity 對照：
 *   - 相當於 ObjectPool<TextMeshProUGUI> + AnimationCurve 驅動的浮動傷害數字系統
 *   - maxConcurrent ≈ 物件池的 maxSize + 強制回收最舊物件的 LRU 策略
 *   - registerFont  ≈ TMP_FontAsset 動態替換
 *
 * 使用方式：
 *   // 在 UnitRenderer.initialize() 後 setup
 *   services().floatText.setup(uiRoot, worldCamera, canvasNode);
 *
 *   // 顯示受傷飄字
 *   services().floatText.show('dmg_player', '-50', worldPos);
 *   services().floatText.showDamage(50, worldPos, isCrit);
 *
 *   // 顯示狀態效果
 *   services().floatText.showStatus('中毒', worldPos);
 *   services().floatText.showStatus(services().i18n.t('status.poison'), worldPos);
 */
export class FloatTextSystem {
    private uiRoot: Node | null = null;
    private worldCamera: Camera | null = null;
    private canvasNode: Node | null = null;

    /** 類型 → 閒置節點池 */
    private idlePool = new Map<FloatTextType, PoolEntry[]>();
    /** 類型 → 活躍中節點列表（用於 maxConcurrent 強制回收） */
    private activeList = new Map<FloatTextType, PoolEntry[]>();
    /** 類型 → 自訂字型（BMFont 或語系字型），未設定則使用系統字型 */
    private customFonts = new Map<FloatTextType, Font>();
    /** 同一單位連續跳字的錯開序號記錄 */
    private readonly stagger = new FloatStaggerTracker();
    /** 同單位 150ms 內第 5 個起的傷害數字併入第 4 個（顯示總和），不新增節點 */
    private readonly burst = new FloatBurstMerger<PoolEntry>();
    /** 同單位同文字的狀態字短時間內再跳，改成「文字 ×N」更新同一個節點 */
    private readonly repeat = new FloatRepeatMerger<PoolEntry>();
    private readonly heavierBuf: number[] = [];
    /** 設定 Label 顏色時共用的暫存色，避免每次跳字 new Color */
    private readonly tmpColor = new Color();
    private readonly tmpUiPos = new Vec3();
    private readonly tmpScreenPos = new Vec3();
    private readonly tmpUiWorldPos = new Vec3();
    /** 跨單位錯開：畫面上仍可見的字的矩形（重用物件，不每次跳字配置）與挪動結果 */
    private readonly spreadRects: FloatSpreadRect[] = [];
    private readonly spreadOut = { x: 0, y: 0 };
    private uiCameraCache: (Camera & { isValid: boolean }) | null = null;
    /** 跳字要避開的標記（例如棋盤 buff 格圖示）；由戰場註冊，離開戰場時清掉（PROG-2-9415） */
    /** 目前正在快速淡出的被擠掉的字數（上限同 maxConcurrent） */
    private evicting = 0;
    /** 正在快速淡出的被擠掉的字（已不在 activeList，但淡出前仍佔畫面，跨單位錯開要算進去） */
    private readonly evictingEntries: PoolEntry[] = [];
    private timeScaleProvider: (() => number) | null = null;
    private avoidProvider: (() => readonly FloatAvoidRect[]) | null = null;

    // ─────────────────────────────────────────
    //  初始化
    // ─────────────────────────────────────────

    /**
     * 由 UnitRenderer.initialize() 呼叫，提供 3D→UI 座標轉換所需的節點參照。
     * Unity 對照：相當於在 Canvas 上掛 FloatTextManager component 並拖拉 Camera 參照
     */
    setup(uiRoot: Node, worldCamera: Camera, canvasNode: Node): void {
        this.uiRoot = uiRoot;
        this.worldCamera = worldCamera;
        this.canvasNode = canvasNode;
        this.uiCameraCache = null;
    }

    /**
     * 為指定類型設定自訂字型（選配）。
     * 未呼叫則使用系統預設字型。
     *
     * 典型使用場景：
     *   Phase 3 - BMFont：services().floatText.registerFont('dmg_crit', critBmFont);
     *   語系字型：services().floatText.registerFont('status', services().i18n.getFont('body'));
     */
    registerFont(type: FloatTextType, font: Font): void {
        this.customFonts.set(type, font);
    }

    /**
     * 註冊跳字要避開的標記（UI 座標，與 setup 的 uiRoot 同一層）。傳 null 取消。
     * 每次跳字只呼叫一次 provider；provider 應回傳重用的陣列，不要每次配置。
     */
    /** 戰場倍率來源（x2／敵方回合 x1.5 等）；錯開佔位要換算成真實時間。離開戰場傳 null。 */
    setTimeScaleProvider(provider: (() => number) | null): void {
        this.timeScaleProvider = provider;
    }

    setAvoidProvider(provider: (() => readonly FloatAvoidRect[]) | null): void {
        this.avoidProvider = provider;
    }

    // ─────────────────────────────────────────
    //  主要入口
    // ─────────────────────────────────────────

    /**
     * 顯示飄字（統一入口）
     *
     * @param type     文字類型，決定顏色/大小/動畫
     * @param text     顯示內容（傷害數字、狀態名稱、提示文字…）
     * @param worldPos 3D 世界座標，自動轉換為 Canvas UI 座標
     * @param anchorKey 錨點（通常是單位 id）；同一錨點短時間連續跳字會依序錯開位置，不傳則只有隨機水平偏移
     */
    show(type: FloatTextType, text: string, worldPos: Vec3, anchorKey?: string, offset?: { x: number; y: number }): void {
        if (!this.uiRoot || !this.worldCamera || !this.canvasNode) return;

        const config = FLOAT_TEXT_STYLES[type];
        // 手機橫式等小螢幕：依實際像素放大（1920x1080 倍率為 1，畫面不變）
        const k = readableScaleFor(currentRealPerDesign(), FLOAT_READABLE_TARGET);
        const uiPos = this.toUiPosition(worldPos);
        const nowMs = Date.now();
        const anchor = anchorKey ?? floatPositionAnchorKey(worldPos);
        // 連打合併：同單位短時間內超過 4 個傷害字，後面的併入最後一個字（重用既有節點，不新增）
        const burstValue = isFloatBurstType(type) ? parseFloatBurstValue(text) : null;
        const burstKey = floatBurstKey(anchor, type);
        if (burstValue !== null) {
            const d = this.burst.check(burstKey, nowMs, burstValue);
            if (d.merge && d.target && d.target.node.parent) {
                const merged = floatBurstText(type, d.total);
                d.target.label.string = merged;
                d.target.label.fontSize = floatFitFontSize(merged, config.fontSize);
                d.target.halfW = floatHalfWidth(merged, { fontSize: d.target.label.fontSize }) * k;
                return;
            }
        }
        // 狀態字同文字連跳：併入既有節點顯示「文字 ×N」，不新增節點
        const repeatKey = isFloatRepeatType(type) ? `${anchor}|${type}|${text}` : '';
        if (repeatKey) {
            const r = this.repeat.hit(repeatKey, nowMs, Math.min(FLOAT_REPEAT_WINDOW_MS, config.durationMs * 0.5), (e) => !!e.node.parent && e.anchor === anchor);
            if (r) {
                const t = floatRepeatText(text, r.count);
                r.ref.label.string = t;
                r.ref.label.fontSize = floatFitFontSize(t, config.fontSize);
                r.ref.halfW = floatHalfWidth(t, { fontSize: r.ref.label.fontSize }) * k;
                return;
            }
        }
        this.evictAnchorOverflow(anchor);
        const entry = this.acquireEntry(type, config);
        entry.anchor = anchor;
        entry.startMs = nowMs;
        entry.layer = floatLayerWeight(type);
        if (burstValue !== null) this.burst.register(burstKey, nowMs, burstValue, entry);
        if (repeatKey) this.repeat.register(repeatKey, entry);

        // ── 設定外觀（重用 tmpColor，避免每次跳字配置 Color） ──
        const font = this.customFonts.get(type) ?? null;
        if (font) entry.label.font = font;
        const fontSize = floatFitFontSize(text, config.fontSize);
        entry.label.fontSize = fontSize;
        entry.label.isBold = config.isBold;
        entry.label.string = text;
        // alpha = 255 固定在 label.color，整體淡出由 UIOpacity 控制（避免相互干擾）
        this.tmpColor.set(config.color.r, config.color.g, config.color.b, 255);
        entry.label.color = this.tmpColor;
        // 描邊：讓數字在亂糟糟的戰場上看得清楚（BMFont 的描邊已烘進貼圖，這段只對系統字型生效）
        entry.label.enableOutline = config.outlineWidth > 0;
        if (config.outlineWidth > 0) {
            this.tmpColor.set(config.outlineColor.r, config.outlineColor.g, config.outlineColor.b, config.outlineColor.a);
            entry.label.outlineColor = this.tmpColor;
            entry.label.outlineWidth = config.outlineWidth;
        }
        entry.opacity.opacity = 255;

        // ── 加入場景，設定初始位置與縮放 ──
        entry.node.parent = this.uiRoot;
        // PROG-2-9701：物件池重用（含超過上限回收最舊的）時節點留在舊的層級，會被之後才建立的部隊框蓋住；每次跳字都移到最上層
        // 層級：比它重的字（暴擊、傷害）留在上面，後到的狀態字／提示字插在它們下面
        entry.node.setSiblingIndex(this.layerInsertIndex(entry));
        entry.node.layer = this.canvasNode.layer;

        // 錯開：同一錨點連續跳字依序往旁邊、往上排開；再加一點隨機，避免不同單位的字完全重疊
        // PROG-2-9402：依前一個字的存活時間與大小錯開，爆擊大字還在畫面上時後面的字不會疊上去
        // PROG-2-10588：沒傳錨點的呼叫端（showStatus／showHint 等）改用座標量化當錨點，一樣會依序錯開
        const stagger = this.stagger.place(anchor, nowMs,floatRealLifeMs(config.durationMs, this.timeScaleProvider?.() ?? 1), floatEffectiveHeight(config) * k);
        const offsetX = ((Math.random() - 0.5) * 2 * config.randomOffsetX + stagger.x) * k + (offset?.x ?? 0);
        let startX = uiPos.x + offsetX;
        let startY = uiPos.y + stagger.y + (offset?.y ?? 0);
        // PROG-2-9415：往上飄的路徑會蓋到棋盤 buff 格的圖示與倍數時，水平挪到旁邊，兩邊都看得清楚
        const avoid = this.avoidProvider?.();
        if (avoid && avoid.length > 0) {
            startX += floatAvoidShift(startX, startY, floatHalfWidth(text, { fontSize }) * k, floatEffectiveHeight(config) * k / 2, config.risePixels * k, avoid);
        }
        // PROG-2-10588：範圍招同幀多單位各跳一字時，與畫面上還看得到的字重疊就往下／左右挪開（只看實際節點位置，不依時鐘）
        const effH = floatEffectiveHeight(config) * k;
        entry.halfW = floatHalfWidth(text, { fontSize }) * k;
        entry.halfH = effH / 2;
        entry.rise = config.risePixels * k;
        const spread = floatSpreadTuning();
        if (spread.enabled) {
            const count = this.collectSpreadRects(entry);
            if (floatSpreadShift(startX, startY, entry.halfW, entry.halfH, config.risePixels, this.spreadRects, count, spread, this.spreadOut)) {
                startX += this.spreadOut.x;
                startY += this.spreadOut.y;
            }
        }
        entry.startY = startY;
        entry.node.setPosition(startX, startY, 0);
        entry.node.setScale(config.startScale * k, config.startScale * k, 1);
        // PROG-2-10317：暴擊字先歪一個角度（隨機左右），隨彈出回正時帶回彈，像蓋印章；其他字不歪
        // 減少動態：不歪斜、峰值壓低、回彈改平順；每次跳字讀一次偏好（事件頻率，非每幀）
        const calm = loadReduceMotionPref();
        const tilt = calm ? 0 : (type === 'dmg_crit' ? floatCritTiltDeg() : 0);
        entry.node.setRotationFromEuler(0, 0, tilt > 0 ? (Math.random() < 0.5 ? -tilt : tilt) : 0);

        const duration = config.durationMs / 1000;

        // ── Tween 1：向上飄動（只動 position，結束時回收節點） ──
        tween(entry.node)
            .to(duration, { position: new Vec3(startX, startY + config.risePixels * k, 0) }, { easing: 'quadOut' })
            .call(() => this.releaseEntry(type, entry))
            .start();

        // ── Tween 2（獨立）：彈出 → 回彈（只動 scale）。爆擊放大到峰值後用 backOut 回彈到 1 ──
        const scaleTween = tween(entry.node);
        const mot = floatMotionFor(calm, tilt, config.peakScale);
        if (config.popInSec > 0) {
            // PROG-2-10239：打擊感倍率（data/battle-juice.json floatPop；關閉時為 1，維持樣式表原值）
            const pop = floatPopMul(type === 'dmg_crit' ? 'crit' : type === 'dmg_heavy' ? 'heavy' : 'normal');
            const peakBase = type === 'dmg_player' || type === 'dmg_enemy' || type === 'dmg_crit' || type === 'dmg_heavy' ? config.peakScale * pop.peak : config.peakScale;
            Object.assign(mot, floatMotionFor(calm, tilt, peakBase));
            const peak = mot.peakBase * k;
            scaleTween.to(config.popInSec * (peakBase === config.peakScale ? 1 : pop.popIn), { scale: new Vec3(peak, peak, 1) }, { easing: 'quadOut' });
        }
        scaleTween.to(config.settleSec, { scale: new Vec3(k, k, 1) }, { easing: config.popInSec > 0 ? mot.settleEasing : 'linear' }).start();
        if (tilt > 0) tween(entry.node).to(Math.max(0.12, config.popInSec + config.settleSec), { eulerAngles: new Vec3(0, 0, 0) }, { easing: 'backOut' }).start();

        // ── Tween 3（獨立）：前半段不透明，後半段淡出 ──
        tween(entry.opacity)
            .delay(duration * 0.5)
            .to(duration * 0.5, { opacity: 0 })
            .start();
    }

    // ─────────────────────────────────────────
    //  便捷方法
    // ─────────────────────────────────────────

    /** 顯示傷害數字（isCrit 為 true 時使用暴擊外觀） */
    showDamage(value: number, worldPos: Vec3, isCrit = false, anchorKey?: string): void {
        this.show(isCrit ? 'dmg_crit' : 'dmg_player', `${value}`, worldPos, anchorKey);
    }

    /** 顯示閃避（灰字「閃避」） */
    showMiss(worldPos: Vec3, anchorKey?: string): void {
        this.show('dmg_miss', FLOAT_MISS_TEXT, worldPos, anchorKey);
    }

    /**
     * 顯示狀態效果文字（中毒、暈眩、詛咒…）
     * 建議搭配 I18nSystem：showStatus(services().i18n.t('status.poison'), worldPos)
     */
    showStatus(text: string, worldPos: Vec3): void {
        this.show('status', text, worldPos);
    }

    /** 顯示場景提示文字（Debug 用，半透明） */
    showHint(text: string, worldPos: Vec3): void {
        this.show('hint', text, worldPos);
    }

    // ─────────────────────────────────────────
    //  私有：物件池管理
    // ─────────────────────────────────────────

    private acquireEntry(type: FloatTextType, config: FloatTextStyle): PoolEntry {
        // 優先取閒置節點（動畫已結束的）
        const idle = this.getIdle(type);
        if (idle.length > 0) {
            const entry = idle.pop()!;
            Tween.stopAllByTarget(entry.node);
            Tween.stopAllByTarget(entry.opacity);
            this.getActive(type).push(entry);
            return entry;
        }

        const active = this.getActive(type);

        // 未達上限：建立新節點
        if (active.length < config.maxConcurrent) {
            const entry = this.createEntry();
            active.push(entry);
            return entry;
        }

        // 超過上限：強制回收最舊的活躍節點（LRU 策略）
        // 避免大量連擊時讓節點數量無限增長
        const oldest = active.shift()!;
        Tween.stopAllByTarget(oldest.node);
        Tween.stopAllByTarget(oldest.opacity);
        // PROG-2-10363：最舊的字原地快速淡出再回收，新字另取節點；淡出中的字數也設上限，爆量時退回直接重用
        const fadeSec = floatEvictFadeSec();
        if (fadeSec > 0 && this.evicting < config.maxConcurrent) {
            this.fadeOutEvicted(type, oldest, fadeSec);
            const entry = this.createEntry();
            active.push(entry);
            return entry;
        }
        active.push(oldest);
        return oldest;
    }

    /**
     * 同一錨點（單位）同時存活的字數達上限（PROG-2-10643）：最舊的那個快速淡出，新字沿用它的格子。
     * 錯開格數只有 FLOAT_STAGGER_CYCLE 格，不先讓出就會第 6 字回到第 0 格，疊在仍可見的第 1 字上。
     */
    private evictAnchorOverflow(anchor: string): void {
        const owners: { type: FloatTextType; entry: PoolEntry }[] = [];
        for (const [type, list] of this.activeList) {
            for (const entry of list) if (entry.anchor === anchor) owners.push({ type, entry });
        }
        const at = floatAnchorEvictIndex(owners.map((o) => o.entry.startMs), floatAnchorSlotCap());
        if (at < 0) return;
        const { type, entry } = owners[at];
        const list = this.activeList.get(type)!;
        const idx = list.indexOf(entry);
        if (idx >= 0) list.splice(idx, 1);
        Tween.stopAllByTarget(entry.node);
        Tween.stopAllByTarget(entry.opacity);
        const fadeSec = floatAnchorEvictFadeSec();
        if (fadeSec > 0) this.fadeOutEvicted(type, entry, fadeSec);
        else this.releaseEntry(type, entry);
    }

    /** 被擠掉的字原地淡出（已不在 activeList，但淡出前仍佔畫面）；淡完才歸還閒置池，計入 evicting 上限。 */
    private fadeOutEvicted(type: FloatTextType, entry: PoolEntry, fadeSec: number): void {
        this.evicting++;
        this.evictingEntries.push(entry);
        tween(entry.opacity)
            .to(fadeSec, { opacity: 0 })
            .call(() => {
                this.evicting--;
                const at = this.evictingEntries.indexOf(entry);
                if (at >= 0) this.evictingEntries.splice(at, 1);
                this.releaseEntry(type, entry);
            })
            .start();
    }

    /** 蒐集畫面上除了 self 以外仍可見的字，填進重用的矩形陣列並回傳筆數 */
    private collectSpreadRects(self: PoolEntry): number {
        let n = 0;
        const add = (e: PoolEntry, still: boolean): void => {
            if (e === self || e.opacity.opacity < SPREAD_MIN_OPACITY || !e.node.parent) return;
            const p = e.node.position;
            let r = this.spreadRects[n];
            if (!r) { r = { x: 0, y: 0, halfW: 0, halfH: 0, rise: 0, prog: 1 }; this.spreadRects[n] = r; }
            r.x = p.x; r.y = p.y; r.halfW = e.halfW; r.halfH = e.halfH;
            // 被擠掉淡出中的字位置已凍結（rise 0）；其餘的字依實際位置換算已飄完的比例
            r.rise = still ? 0 : e.rise;
            r.prog = still || e.rise <= 0 ? 1 : (p.y - e.startY) / e.rise;
            n++;
        };
        for (const list of this.activeList.values()) for (const e of list) add(e, false);
        for (const e of this.evictingEntries) add(e, true);
        return n;
    }

    /** 新字的兄弟索引：插在權重比它高的字下面，沒有就放最上層 */
    private layerInsertIndex(entry: PoolEntry): number {
        const top = this.uiRoot!.children.length - 1;
        const buf = this.heavierBuf;
        buf.length = 0;
        const add = (e: PoolEntry): void => {
            if (e !== entry && e.layer > entry.layer && e.node.parent === this.uiRoot) buf.push(e.node.getSiblingIndex());
        };
        for (const list of this.activeList.values()) for (const e of list) add(e);
        for (const e of this.evictingEntries) add(e);
        return floatLayerInsertIndex(buf, top);
    }

    private releaseEntry(type: FloatTextType, entry: PoolEntry): void {
        const active = this.activeList.get(type);
        if (active) {
            const idx = active.indexOf(entry);
            if (idx >= 0) active.splice(idx, 1);
        }
        // 脫離場景、重置狀態、歸還閒置池
        entry.node.parent = null;
        entry.node.setScale(1, 1, 1);
        entry.node.setRotationFromEuler(0, 0, 0);
        entry.label.string = '';
        this.getIdle(type).push(entry);
    }

    private createEntry(): PoolEntry {
        const node = new Node('FloatText');
        const tf = node.addComponent(UITransform);
        tf.setContentSize(220, 60);
        const opacity = node.addComponent(UIOpacity);
        const label = node.addComponent(Label);
        label.string = '';   // 明確清空預設字串 "label"，避免設定 BMFont 時觸發 atlas 找不到 ASCII 字元的警告
        label.lineHeight = 60;
        label.overflow = Label.Overflow.NONE;
        return { node, label, opacity, halfW: 0, halfH: 0, startY: 0, rise: 0, anchor: '', startMs: 0, layer: 0 };
    }

    private getActive(type: FloatTextType): PoolEntry[] {
        if (!this.activeList.has(type)) this.activeList.set(type, []);
        return this.activeList.get(type)!;
    }

    private getIdle(type: FloatTextType): PoolEntry[] {
        if (!this.idlePool.has(type)) this.idlePool.set(type, []);
        return this.idlePool.get(type)!;
    }

    // ─────────────────────────────────────────
    //  私有：3D 世界座標 → Canvas UI 座標
    // ─────────────────────────────────────────

    /**
     * 將 3D 世界座標轉換為 Canvas 本地座標。
     * 邏輯與 UnitRenderer.toUiPosition() 完全一致，集中在此，不再分散。
     */
    private toUiPosition(worldPos: Vec3): Vec3 {
        // PROG-2-10239：共用暫存向量，不每次跳字配置；回傳值只在呼叫端立刻取 x、y 使用，不保存參照
        const uiPos = this.tmpUiPos;
        const screenPos = this.tmpScreenPos;
        this.worldCamera!.worldToScreen(worldPos, screenPos);
        const uiCamera = this.uiCameraCache?.isValid ? this.uiCameraCache : (this.uiCameraCache = this.canvasNode!.getComponentInChildren(Camera) as (Camera & { isValid: boolean }) | null);
        if (uiCamera) {
            const uiWorldPos = this.tmpUiWorldPos;
            uiCamera.screenToWorld(screenPos, uiWorldPos);
            const uiTrans = this.uiRoot!.getComponent(UITransform);
            if (uiTrans) {
                uiTrans.convertToNodeSpaceAR(uiWorldPos, uiPos);
            }
        } else {
            this.worldCamera!.convertToUINode(worldPos, this.uiRoot!, uiPos);
        }
        return uiPos;
    }
}
