/** Graphics 小緩衝區：用照引擎 3.8.8 流程寫的替身驗建立、放大、重畫、重複安裝與不安裝條件 */
import { assert, TestSuite } from './TestRunner';
import { installSmallGraphicsBuffers } from '../assets/scripts/core/utils/GraphicsSmallBuffer';

const STRIDE = 32;

/** resize 會清掉內容（同 WebGL bufferData） */
class FakeBuffer {
    data: number[] = [];
    resizes = 0;
    constructor(public size: number, public readonly bytesPerElement: number) {}
    resize(size: number): void { this.size = size; this.data = []; this.resizes++; }
    update(view: Float32Array | Uint16Array): void {
        if (view.byteLength > this.size) throw new Error(`overflow ${view.byteLength} > ${this.size}`);
        this.data = Array.from(view);
    }
}

function makeEngine(isNative = false) {
    class Graphics {
        model = {
            subModels: [] as any[],
            initSubModel(idx: number, mesh: any): void {
                this.subModels[idx] = { inputAssembler: { vertexBuffers: mesh.vertexBuffers, indexBuffer: mesh.indexBuffer, vertexCount: 0, indexCount: 0 } };
            },
        };
        list: any[] = [];
        impl = { getRenderDataList: () => this.list };
        _graphicsUseSubMeshes: any[] = [];
        originalActivations = 0;
        getMaterialInstance(): object { return {}; }
        activeSubModel(_idx: number): void { this.originalActivations++; }
        _uploadData(): void {
            for (let i = 0; i < this.list.length; i++) {
                const d = this.list[i];
                const ia = this.model.subModels[i].inputAssembler;
                if (d.lastFilledVertex === d.vertexStart) continue;
                ia.vertexBuffers[0].update(new Float32Array(d.vData.buffer, 0, d.vertexStart * 8));
                ia.vertexCount = d.vertexStart;
                ia.indexBuffer.update(new Uint16Array(d.iData.buffer, 0, d.indexStart));
                ia.indexCount = d.indexStart;
                d.lastFilledVertex = d.vertexStart;
            }
        }
        render(): void {
            for (let i = this.model.subModels.length; i < this.list.length; i++) this.activeSubModel(i);
            this._uploadData();
        }
    }
    const device = { createBuffer: (info: any) => new FakeBuffer(info.size, info.stride) };
    const gfx = {
        deviceManager: { gfxDevice: device },
        BufferInfo: class { constructor(public usage: number, public mem: number, public size: number, public stride: number) {} },
        Attribute: class { constructor(public name: string, public format: number) {} },
        Format: { RGB32F: 1, RGBA32F: 2, R32F: 3 },
        BufferUsageBit: { VERTEX: 1, INDEX: 2, TRANSFER_DST: 4 },
        MemoryUsageBit: { DEVICE: 1 },
        PrimitiveMode: { TRIANGLE_LIST: 7 },
    };
    class RenderingSubMesh {
        subMeshIdx = -1;
        constructor(public vertexBuffers: FakeBuffer[], public attributes: unknown[], public mode: number, public indexBuffer: FakeBuffer) {}
    }
    const sys = { isNative };
    return { Graphics, gfx, RenderingSubMesh, sys };
}

/** 有 vertices 個點、indices 個索引的一筆畫面資料（內容是序號，方便比對） */
function renderData(vertices: number, indices: number) {
    const v = new Float32Array(65535 * 8);
    for (let i = 0; i < vertices * 8; i++) v[i] = i % 1000;
    const ix = new Uint16Array(65535 * 2);
    for (let i = 0; i < indices; i++) ix[i] = i % 1000;
    return { vData: v, iData: ix, vertexStart: vertices, indexStart: indices, lastFilledVertex: 0 };
}

const state = (g: any, i = 0) => {
    const ia = g.model.subModels[i].inputAssembler;
    return { vb: ia.vertexBuffers[0] as FakeBuffer, ib: ia.indexBuffer as FakeBuffer, ia };
};

function assertUploaded(g: any, i: number, vertices: number, indices: number): void {
    const { vb, ib, ia } = state(g, i);
    assert.equals(vertices, ia.vertexCount);
    assert.equals(indices, ia.indexCount);
    assert.equals(vertices * 8, vb.data.length);
    assert.equals(indices, ib.data.length);
    assert.equals((vertices * 8 - 1) % 1000, vb.data[vb.data.length - 1]);
    assert.equals((indices - 1) % 1000, ib.data[ib.data.length - 1]);
}

export function createGraphicsSmallBufferSuite(): TestSuite {
    const suite = new TestSuite('GraphicsSmallBuffer（Graphics 小緩衝區）');
    const installed = () => {
        const engine = makeEngine();
        assert.isTrue(installSmallGraphicsBuffers(engine, '3.8.8'));
        return engine;
    };

    suite.test('小圖形只開 1024 點／1536 索引；剛好滿不放大', () => {
        const g = new (installed().Graphics)();
        g.list = [renderData(4, 6)];
        g.render();
        assert.equals(1024 * STRIDE, state(g).vb.size);
        assert.equals(1536 * 2, state(g).ib.size);
        assertUploaded(g, 0, 4, 6);
        g.list[0] = renderData(1024, 1536);
        g.render();
        assert.equals(0, state(g).vb.resizes + state(g).ib.resizes);
        assertUploaded(g, 0, 1024, 1536);
        assert.equals(0, g.originalActivations);
        assert.equals(1, g._graphicsUseSubMeshes.length);
    });

    suite.test('超過就加倍、連續放大、clear 後重畫不縮，上限 65535 點', () => {
        const g = new (installed().Graphics)();
        const draw = (v: number, i: number) => { g.list[0] = renderData(v, i); g.render(); assertUploaded(g, 0, v, i); };
        draw(1025, 1537);
        assert.equals(2048 * STRIDE, state(g).vb.size);
        assert.equals(3072 * 2, state(g).ib.size);
        draw(9000, 20000);
        assert.equals(16384 * STRIDE, state(g).vb.size);
        draw(3, 3);
        assert.equals(16384 * STRIDE, state(g).vb.size, '不縮');
        draw(65535, 65535 * 2);
        assert.equals(65535 * STRIDE, state(g).vb.size);
        assert.equals(65535 * 2 * 2, state(g).ib.size);
    });

    suite.test('只有索引超量、點數和上次一樣時，放大後仍整段重傳', () => {
        const g = new (installed().Graphics)();
        g.list = [renderData(100, 150)];
        g.render();
        g.list[0] = { ...renderData(100, 3000), lastFilledVertex: 100 };
        g.render();
        assertUploaded(g, 0, 100, 3000);
    });

    suite.test('多個 subModel 各自放大', () => {
        const g = new (installed().Graphics)();
        g.list = [renderData(10, 12), renderData(5000, 6000)];
        g.render();
        assert.equals(1024 * STRIDE, state(g, 0).vb.size);
        assert.equals(8192 * STRIDE, state(g, 1).vb.size);
        assertUploaded(g, 0, 10, 12);
        assertUploaded(g, 1, 5000, 6000);
    });

    // 遮罩、圓角底、文字框在引擎裡都是 Graphics 的頂點資料；差別只在點數
    suite.test('進出場十次：每次新元件都從小緩衝開始，大圖形放大、清掉重畫、銷毀名單正確', () => {
        const engine = installed();
        for (let round = 0; round < 10; round++) {
            const shapes: Array<[string, number, number]> = [['遮罩', 4, 6], ['圓角底', 120, 354], ['文字框', 260, 768], ['大圖形', 36866, 55296]];
            for (const [name, v, i] of shapes) {
                const g = new engine.Graphics();
                g.list = [renderData(v, i)];
                g.render();
                assertUploaded(g, 0, v, i);
                assert.isTrue(v > 1024 || state(g).vb.size === 1024 * STRIDE, name);
                g.list[0] = renderData(3, 3); // clear 後重畫
                g.render();
                assertUploaded(g, 0, 3, 3);
                assert.equals(1, g._graphicsUseSubMeshes.length, name);
            }
        }
    });

    suite.test('重複安裝只包一次', () => {
        const engine = installed();
        const upload = engine.Graphics.prototype._uploadData;
        assert.isTrue(installSmallGraphicsBuffers(engine, '3.8.8'));
        assert.isTrue(upload === engine.Graphics.prototype._uploadData);
    });

    suite.test('版本不符、原生、缺方法、開關關：不裝、原型不動', () => {
        const cases: Array<[string, ReturnType<typeof makeEngine>, string, string]> = [
            ['版本', makeEngine(), '3.8.9', ''],
            ['原生', makeEngine(true), '3.8.8', ''],
            ['開關', makeEngine(), '3.8.8', '?a=1&gfxSmallBuffer=0'],
        ];
        for (const [name, engine, version, search] of cases) {
            const before = engine.Graphics.prototype.activeSubModel;
            assert.equals(false, installSmallGraphicsBuffers(engine, version, search), name);
            assert.isTrue(before === engine.Graphics.prototype.activeSubModel, name);
        }
        const missing = makeEngine();
        (missing.Graphics.prototype as any)._uploadData = undefined;
        assert.equals(false, installSmallGraphicsBuffers(missing, '3.8.8'));
    });

    return suite;
}
