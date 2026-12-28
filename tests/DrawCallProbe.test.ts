/**
 * DrawCallProbe 純邏輯測試（繪製次數量測工具）
 *
 * 驗證：網址開關只認 qaDrawProbe=1／true、門檻嚴格大於、假節點樹走訪（停用元件不算、
 * 圖層歸屬、無貼圖名）、快照的圖層與貼圖排序、只在超標時才走節點樹、環狀上限、JSON 匯出與清空。
 */
import { assert, TestSuite } from './TestRunner';
import {
    DRAW_PROBE_THRESHOLD,
    DrawCallProbeStore,
    ProbeNodeLike,
    buildSnapshot,
    capTail,
    collectRows,
    drawProbeEnabled,
    isOverThreshold,
} from '../assets/scripts/core/dev/DrawCallProbeFormat';

function fakeNode(name: string, renderables: ProbeNodeLike['renderables'] = [], children: ProbeNodeLike[] = []): ProbeNodeLike {
    return { name, renderables, children };
}

export function createDrawCallProbeSuite(): TestSuite {
const suite = new TestSuite('DrawCallProbe (繪製次數量測純邏輯)');

suite.test('網址開關：只有 qaDrawProbe=1 或 true 才啟用', () => {
    assert.isTrue(drawProbeEnabled('?qaBattle=1&qaDrawProbe=1') === true, '1 應啟用');
    assert.isTrue(drawProbeEnabled('?qaDrawProbe=true') === true, 'true 應啟用');
    assert.isTrue(drawProbeEnabled('qaDrawProbe=1') === true, '沒有問號也應啟用');
    assert.isTrue(drawProbeEnabled('?qaDrawProbe=0') === false, '0 應關');
    assert.isTrue(drawProbeEnabled('?qaDrawProbe=') === false, '空值應關');
    assert.isTrue(drawProbeEnabled('?qaBattle=1') === false, '沒帶參數應關（預設關）');
    assert.isTrue(drawProbeEnabled('?xqaDrawProbe=1') === false, '前綴相似不算');
    assert.isTrue(drawProbeEnabled('') === false && drawProbeEnabled(null) === false, '空字串與 null 應關');
});

suite.test('門檻：嚴格大於，NaN 不算超標', () => {
    assert.isTrue(DRAW_PROBE_THRESHOLD === 500, '預設門檻應為 500');
    assert.isTrue(isOverThreshold(501, 500) === true, '501 超過 500');
    assert.isTrue(isOverThreshold(500, 500) === false, '等於門檻不算超標');
    assert.isTrue(isOverThreshold(NaN, 500) === false, 'NaN 不算超標');
});

suite.test('假節點走訪：停用元件不計、歸到頂層圖層、無貼圖名給佔位', () => {
    const top = [
        fakeNode('UILayer', [], [
            fakeNode('HUD', [
                { kind: 'ui', enabled: true, texture: 'icon_atk' },
                { kind: 'ui', enabled: false, texture: 'icon_hidden' },
            ], [
                fakeNode('deep', [{ kind: 'ui', enabled: true, texture: '' }]),
            ]),
        ]),
        fakeNode('Units', [{ kind: 'mesh', enabled: true, texture: 'horse' }]),
    ];
    const rows = collectRows(top);
    assert.isTrue(rows.length === 3, `應有 3 列，實際 ${rows.length}`);
    assert.isTrue(rows.filter((r) => r.layer === 'UILayer').length === 2, 'UILayer 底下應有 2 列（停用的不算）');
    assert.isTrue(rows.some((r) => r.layer === 'UILayer' && r.texture === '(無貼圖名)'), '空貼圖名應給佔位');
    assert.isTrue(rows.some((r) => r.layer === 'Units' && r.kind === 'mesh'), 'mesh 應歸到 Units');
    assert.isTrue(!rows.some((r) => r.texture === 'icon_hidden'), '停用元件不應出現');
});

suite.test('快照：圖層與貼圖依推估次數由大到小，註明推估', () => {
    const rows = [
        { layer: 'A', kind: 'ui' as const, texture: 'x' },
        { layer: 'B', kind: 'ui' as const, texture: 'y' },
        { layer: 'B', kind: 'ui' as const, texture: 'y' },
        { layer: 'B', kind: 'ui' as const, texture: 'z' },
    ];
    const snap = buildSnapshot(1000, 600, rows, 500);
    assert.isTrue(snap.byLayer[0].layer === 'B' && snap.byLayer[0].estDraws === 3, '圖層 B 應排第一且推估 3 次');
    assert.isTrue(snap.byTexture[0].texture === 'y' && snap.byTexture[0].count === 2, '貼圖 y 應排第一');
    assert.isTrue(snap.totalRenderables === 4, '總數應為 4');
    assert.isTrue(snap.note.indexOf('推估') >= 0, '快照應註明推估');
    assert.isTrue(snap.threshold === 500 && snap.draw === 600, '門檻與 draw 應寫入快照');
});

suite.test('只在超標時才走節點樹；未超標不呼叫 rowsFactory', () => {
    const store = new DrawCallProbeStore(500);
    let calls = 0;
    const factory = () => { calls += 1; return [{ layer: 'L', kind: 'ui' as const, texture: 't' }]; };
    assert.isTrue(store.sample(1, 499, factory) === false, '499 不超標');
    assert.isTrue(store.sample(2, 500, factory) === false, '500 不超標');
    assert.isTrue(calls === 0, '未超標時不應走節點樹');
    assert.isTrue(store.sample(3, 501, factory) === true, '501 超標');
    assert.isTrue(calls === 1 && store.records.length === 1, '超標時應產生一筆快照');
    assert.isTrue(store.series.length === 3, '每秒序列應全部保留（含未超標）');
    assert.isTrue(store.samples === 3 && store.overCount === 1, '計數正確');
    assert.isTrue(store.sample(4, NaN, factory) === false && store.samples === 3, 'NaN 不計入取樣');
});

suite.test('環狀上限：序列與快照超過上限丟最舊的', () => {
    assert.isTrue(capTail([1, 2, 3, 4], 2).join(',') === '3,4', 'capTail 應保留最後 2 筆');
    assert.isTrue(capTail([1], 5).join(',') === '1', '未超過上限原樣保留');
    const store = new DrawCallProbeStore(10, 3, 2);
    const factory = () => [];
    for (let i = 0; i < 5; i++) store.sample(i, 100, factory);
    assert.isTrue(store.series.length === 3 && store.series[0].t === 2, '序列應只留最後 3 筆');
    assert.isTrue(store.records.length === 2 && store.records[0].t === 3, '快照應只留最後 2 筆');
    assert.isTrue(store.overCount === 5, '超標總計數不因丟棄而減少');
});

suite.test('JSON 匯出可解析，clear 後清空', () => {
    const store = new DrawCallProbeStore(500);
    store.sample(10, 700, () => [{ layer: 'L', kind: 'mesh' as const, texture: 'm' }]);
    const parsed = JSON.parse(store.toJson(99));
    assert.isTrue(parsed.exportedAt === 99 && parsed.threshold === 500, '匯出應含時間與門檻');
    assert.isTrue(parsed.records.length === 1 && parsed.records[0].byLayer[0].layer === 'L', '匯出應含快照圖層');
    assert.isTrue(parsed.sampleMs === 1000, '匯出應含取樣間隔');
    store.clear();
    assert.isTrue(store.series.length === 0 && store.records.length === 0 && store.samples === 0 && store.overCount === 0, 'clear 後應全部歸零');
});

return suite;
}
