/**
 * LifeGrabTargets.test.ts — 抓放丟到店／物品旁的反應表（派工 12/18：互動表補齊）
 *
 * 鎖住：每個大街店（life-proto-street.venues）與每個物品（item-config.items）都有一筆；
 * 台詞只放 ID（life.grab.venue.* / life.grab.item.*），沒有寫死中文；
 * 目前標記為 wiredInScene=false 的物品要明確列出，不能默默漏掉。
 */
import { assert, TestSuite } from './TestRunner';

function loadJson(rel: string): any {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    return JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'assets', 'resources', 'data', rel), 'utf-8'));
}

function grabdropSituations(): Set<string> {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    const dir = path.resolve(__dirname, '..', 'assets', 'resources', 'data', 'grabdrop');
    const out = new Set<string>();
    for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith('.json')) continue;
        const lines = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')).lines ?? {};
        for (const [k, v] of Object.entries(lines)) if (Array.isArray(v) && v.length > 0) out.add(k);
    }
    return out;
}

export function createLifeGrabTargetsSuite(): TestSuite {
    const suite = new TestSuite('LifeGrabTargets（丟到店／物品旁的反應表）');

    suite.test('每個大街店都有一筆，且台詞只用 ID', () => {
        const table = loadJson('life-grab-targets.json');
        const street = loadJson('life-proto-street.json');
        for (const v of street.venues as string[]) {
            const row = table.venues[v];
            assert.isTrue(!!row, `缺店：${v}`);
            for (const [kind, id] of Object.entries(row.lineIds as Record<string, string>)) {
                assert.isTrue(id.startsWith(`life.grab.venue.${v}.`), `台詞 ID 格式錯：${kind}=${id}`);
                assert.isTrue(/^[\x00-\x7f]+$/.test(id), `台詞 ID 含非 ASCII：${id}`);
            }
        }
        assert.equals(Object.keys(table.venues).length, (street.venues as string[]).length, '表內多出不存在的店');
    });

    suite.test('每個物品都有一筆，類別與 item-config 一致，台詞只用 ID', () => {
        const table = loadJson('life-grab-targets.json');
        const items = loadJson('item-config.json').items as Array<{ id: string; kind: string }>;
        for (const it of items) {
            const row = table.items[it.id];
            assert.isTrue(!!row, `缺物品：${it.id}`);
            assert.equals(row.category, it.kind, `類別不符：${it.id}`);
            for (const id of Object.values(row.lineIds as Record<string, string>)) {
                assert.isTrue(/^[\x00-\x7f]+$/.test(id), `台詞 ID 含非 ASCII：${id}`);
            }
        }
        assert.equals(Object.keys(table.items).length, items.length, '表內多出不存在的物品');
    });

    suite.test('hasLine 由 grabdrop 台詞檔算出：有該情境句子才為 true；街與客棧目前沒有句子', () => {
        const table = loadJson('life-grab-targets.json');
        const sit = grabdropSituations();
        for (const [v, row] of Object.entries(table.venues) as Array<[string, { hasLine: Record<string, boolean> }]>) {
            const s = v.startsWith('mkt_') ? v.slice(4) : v;
            assert.equals(row.hasLine.enter, sit.has(`place_like.${s}`), `enter 與台詞檔不符：${v}`);
            assert.equals(row.hasLine.refuse, sit.has(`place_dislike.${s}`), `refuse 與台詞檔不符：${v}`);
            assert.equals(row.hasLine.meet, false, `meet 目前沒有台詞來源：${v}`);
        }
        assert.equals(table.venues.mkt_street.hasLine.enter, false, '街目前沒有進店句');
        assert.equals(table.venues.mkt_inn.hasLine.enter, false, '客棧目前沒有進店句');
    });

    suite.test('未接線的物品明確標 wiredInScene=false；物品類別沒有對應台詞檔時 hasLine 為 false', () => {
        const table = loadJson('life-grab-targets.json');
        const sit = grabdropSituations();
        for (const row of Object.values(table.items) as Array<{ category: string; wiredInScene: boolean; hasLine: Record<string, boolean> }>) {
            assert.equals(row.wiredInScene, false, '物品目前未接進場景候選');
            for (const has of Object.values(row.hasLine)) assert.equals(has, sit.has(`item_${row.category}`), `物品 hasLine 與台詞檔不符：${row.category}`);
        }
    });

    return suite;
}
