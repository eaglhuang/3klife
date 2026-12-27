// @spec-source → mailbox/specs/規格-記憶體與貼圖-1227.md 規則 5、6
/** 分類上限、最近使用保留、換畫面釋放、誰借多少。引擎是假的，不等於真 Cocos。 */
import { assert, TestSuite } from './TestRunner';
import { createFinalHub, formatUsage, registerExternalPool } from '../assets/scripts/core/systems/ResourceHubFinal';
import { MEMORY_BUDGETS, textureBytes } from '../assets/scripts/core/systems/ResourceIdleCache';
import type { ResKind, ResourceBackend } from '../assets/scripts/core/systems/ResourceScope';
import type { FinalResourceHub } from '../assets/scripts/core/systems/ResourceHubFinal';

/** 每張 100×100＝40,000 bytes */
function setup(categoryBytes: Partial<Record<'texture' | 'image' | 'audio', number>>) {
    const disposed: string[] = [];
    const backend: ResourceBackend = {
        load: async (req) => ({ asset: { width: 100, height: 100, isValid: true }, dispose: () => { disposed.push(req.path); } }),
        has: () => true,
        instantiate: () => null as never,
    };
    const hub = createFinalHub(backend, { budget: { totalBytes: 1e9, idleBytes: 1e9, idleEntries: 100, idleMs: 1e9, categoryBytes } });
    return { hub, disposed };
}

async function useOnce(hub: FinalResourceHub, kind: ResKind, ...paths: string[]): Promise<void> {
    for (const path of paths) {
        const s = hub.scope('Page');
        await s.load(path, kind);
        s.dispose();
    }
}

export function createResourceBudget1228Suite(): TestSuite {
    const suite = new TestSuite('資源預算（分類上限、誰借多少）');

    suite.test('貼圖超過上限：只擠掉最久沒用的閒置貼圖，原圖類不受影響', async () => {
        const { hub, disposed } = setup({ texture: 100_000 });
        await useOnce(hub, 'image', 'raw');
        await useOnce(hub, 'texture', 'a', 'b', 'c');
        assert.equals('a', disposed.join());
        assert.equals(80_000, hub.totals().texture);
        assert.equals(40_000, hub.totals().image);
    });

    suite.test('使用中的不清；放手後超額才清', async () => {
        const { hub, disposed } = setup({ texture: 50_000 });
        const page = hub.scope('Big');
        await page.load('a', 'texture');
        await page.load('b', 'texture');
        assert.equals('', disposed.join());
        page.dispose();
        assert.equals(40_000, hub.totals().texture);
    });

    suite.test('誰借多少：依範圍加總，大的在前', async () => {
        const { hub } = setup({});
        const small = hub.scope('Small');
        const big = hub.scope('Big');
        await small.load('a', 'texture');
        await big.load('a', 'texture');
        await big.load('b', 'image');
        const rows = hub.usage();
        assert.equals('Big:80000:2,Small:40000:1', rows.map((r) => `${r.scope.split('#')[0]}:${r.bytes}:${r.borrows}`).join());
        assert.equals(40_000, rows[0].byCategory.image);
        assert.isTrue(formatUsage(rows, hub.totals()).includes('Big'));
    });

    suite.test('換畫面：外部快取放掉，閒置資產照最近使用留著；外部用量算進上限', async () => {
        const { hub, disposed } = setup({ texture: 100_000 });
        let outside = 0;
        let trims = 0;
        const off = hub.external({ name: 'big', category: 'texture', bytes: () => outside, trim: () => { trims++; } });
        await useOnce(hub, 'texture', 'a', 'b');
        await useOnce(hub, 'image', 'raw');
        hub.screenChanged();
        assert.equals('', disposed.join());
        assert.equals(1, trims);
        outside = 30_000;
        hub.sweep();
        assert.equals('a', disposed.join());
        off();
        assert.equals(40_000, hub.totals().texture);
    });

    suite.test('模組層級登記的快取，新裝的管理器也算得到', async () => {
        const off = registerExternalPool({ name: 'shared', category: 'audio', bytes: () => 123 });
        const { hub } = setup({});
        assert.equals(123, hub.totals().audio);
        off();
        assert.equals(0, hub.totals().audio);
    });

    suite.test('ASTC 依區塊估大小；認不得的格式當 RGBA', async () => {
        const formats = { RGBA_ASTC_6x6: 7, RGBA8888: 35 };
        assert.equals(Math.ceil(1024 / 6) ** 2 * 16, textureBytes({ width: 1024, height: 1024, format: 7 }, formats));
        assert.equals(1024 * 1024 * 4, textureBytes({ width: 1024, height: 1024, format: 35 }, formats));
    });

    suite.test('手機預算照規格：貼圖 120、快取 40、原圖 15、音訊 20（MB）', async () => {
        const m = MEMORY_BUDGETS.mobile;
        const MB = 1024 * 1024;
        assert.equals('120,40,15,20', [m.categoryBytes!.texture!, m.idleBytes, m.categoryBytes!.image!, m.categoryBytes!.audio!].map((v) => v / MB).join());
    });

    return suite;
}
