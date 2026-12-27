/**
 * GraphicsSmallBuffer — cc.Graphics 的緩衝區先開小、不夠再加倍放大（手機省記憶體）
 *
 * 引擎 3.8.8 的 Graphics.activeSubModel 固定配 65535 點（約 2.25MB／個），畫一個小圓角底也一樣。
 * 這裡改寫原型上的 activeSubModel（建立流程照抄引擎，只改大小）與 _uploadData（上傳前不夠就 resize）。
 * 只在網頁、引擎版本 3.8.8、方法都在時安裝；其他情況走引擎原樣。放大後不縮，上限仍是 65535 點。
 * 關閉：網址帶 ?gfxSmallBuffer=0（臨時比對用），或把 GRAPHICS_SMALL_BUFFER_ENABLED 改 false。
 *
 * Unity 對照：像把每個 Mesh 預先配滿的 vertex buffer 改成依實際用量成長。
 */
import * as cc from 'cc';

export const GRAPHICS_SMALL_BUFFER_ENABLED = true;
export const GRAPHICS_SMALL_BUFFER_ENGINE = '3.8.8';

const INITIAL_VERTICES = 1024;
const INITIAL_INDICES = 1536;
const MAX_VERTICES = 65535;
const MAX_INDICES = 65535 * 2;
/** a_position(RGB32F) + a_color(RGBA32F) + a_dist(R32F)，同引擎 */
const COMPONENTS = 8;
const STRIDE = COMPONENTS * 4;
const INDEX_BYTES = 2;
const INSTALLED = '__smallBufferInstalled';

/** 從需要量往上加倍，封頂在 max */
function grown(current: number, needed: number, max: number): number {
    let size = Math.max(current, 1);
    while (size < needed && size < max) size *= 2;
    return Math.min(size, max);
}

/**
 * 安裝一次；回傳目前是否已裝上。參數只有測試會傳。
 */
export function installSmallGraphicsBuffers(
    engine: any = cc,
    version: unknown = (globalThis as any).CocosEngine,
    search: string = (globalThis as any).location?.search ?? '',
): boolean {
    const proto = engine?.Graphics?.prototype;
    if (!proto) return false;
    if (proto[INSTALLED]) return true;
    if (!GRAPHICS_SMALL_BUFFER_ENABLED || /[?&]gfxSmallBuffer=0(&|$)/.test(search)) return false;
    if (version !== GRAPHICS_SMALL_BUFFER_ENGINE || engine.sys?.isNative !== false) return false;
    const originalActivate = proto.activeSubModel;
    const originalUpload = proto._uploadData;
    const gfx = engine.gfx;
    if (typeof originalActivate !== 'function' || typeof originalUpload !== 'function'
        || !gfx?.BufferInfo || !gfx.Attribute || !gfx.Format || !gfx.BufferUsageBit || !gfx.MemoryUsageBit
        || !gfx.PrimitiveMode || !engine.RenderingSubMesh) return false;

    let attributes: unknown[] | null = null;

    proto.activeSubModel = function (this: any, idx: number): void {
        const device = gfx.deviceManager?.gfxDevice ?? engine.director?.root?.device;
        // 環境和預期不同（沒 model、拿不到裝置）就交回引擎
        // getRenderDataList 被改名（引擎屬性混淆）時放不大緩衝，大圖會整段消失：也走引擎原版
        if (!this.model || !device || !Array.isArray(this._graphicsUseSubMeshes)
            || typeof this.impl?.getRenderDataList !== 'function') {
            originalActivate.call(this, idx);
            return;
        }
        if (this.model.subModels.length > idx) return;
        attributes ??= [
            new gfx.Attribute('a_position', gfx.Format.RGB32F),
            new gfx.Attribute('a_color', gfx.Format.RGBA32F),
            new gfx.Attribute('a_dist', gfx.Format.R32F),
        ];
        const vertexBuffer = device.createBuffer(new gfx.BufferInfo(
            gfx.BufferUsageBit.VERTEX | gfx.BufferUsageBit.TRANSFER_DST,
            gfx.MemoryUsageBit.DEVICE,
            INITIAL_VERTICES * STRIDE,
            STRIDE,
        ));
        const indexBuffer = device.createBuffer(new gfx.BufferInfo(
            gfx.BufferUsageBit.INDEX | gfx.BufferUsageBit.TRANSFER_DST,
            gfx.MemoryUsageBit.DEVICE,
            INITIAL_INDICES * INDEX_BYTES,
            INDEX_BYTES,
        ));
        const renderMesh = new engine.RenderingSubMesh([vertexBuffer], attributes, gfx.PrimitiveMode.TRIANGLE_LIST, indexBuffer);
        renderMesh.subMeshIdx = 0;
        const owner: any = this;
        owner.model.initSubModel(idx, renderMesh, owner.getMaterialInstance(0));
        this._graphicsUseSubMeshes.push(renderMesh);
    };

    proto._uploadData = function (this: any): void {
        const list = this.impl?.getRenderDataList?.();
        const subModels = this.model?.subModels;
        if (list && subModels) {
            for (let i = 0; i < list.length && i < subModels.length; i++) {
                const data = list[i];
                const ia = subModels[i].inputAssembler;
                const vb = ia.vertexBuffers[0];
                const ib = ia.indexBuffer;
                let resized = false;
                const vertices = vb.size / STRIDE;
                if (data.vertexStart > vertices) {
                    vb.resize(grown(vertices, data.vertexStart, MAX_VERTICES) * STRIDE);
                    resized = true;
                }
                const indices = ib.size / INDEX_BYTES;
                if (data.indexStart > indices) {
                    ib.resize(grown(indices, data.indexStart, MAX_INDICES) * INDEX_BYTES);
                    resized = true;
                }
                // resize 會丟掉緩衝區內容：讓引擎這次一定整段重傳
                if (resized) data.lastFilledVertex = -1;
            }
        }
        originalUpload.call(this);
    };

    proto[INSTALLED] = true;
    return true;
}
