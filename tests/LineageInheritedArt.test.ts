import { resolveInheritedFamilyArt } from '../assets/scripts/core/systems/LineageInheritedArt';
import { loadDefaultArtConfig } from '../assets/scripts/core/systems/LineageDefaultArt';
import defaultArtRaw from '../assets/resources/data/family-default-art.json';
import { TestSuite, assert } from './TestRunner';

const suite = new TestSuite('LineageInheritedArt');

const config = loadDefaultArtConfig(defaultArtRaw);
const STATS: Record<string, Record<string, number>> = {
    zhao_yun: { str: 90, int: 40, lea: 30, pol: 10, cha: 20, luk: 10 },
    zhuge: { str: 20, int: 95, lea: 30, pol: 10, cha: 20, luk: 10 },
    cao: { str: 30, int: 50, lea: 99, pol: 10, cha: 20, luk: 10 },
};
const statsOf = (id: string) => STATS[id];

function seq(values: number[]): () => number {
    let i = 0;
    return () => (i < values.length ? values[i++] : 0);
}

suite.test('空池必得一招主屬性對照的基礎奧義（不依賴呼叫端注入補位）', () => {
    const grant = resolveInheritedFamilyArt({
        origin: 'biological',
        fatherId: 'zhao_yun',
        motherId: 'zhuge',
        fatherPool: [],
        motherPool: [],
        defaultArtConfig: config,
        statsOf,
        rng: seq([0]),
    });
    assert.isTrue(grant !== null, '空池不可為 null');
    // 父池空→趙雲主屬性武勇；母池空→諸葛亮主屬性智略；權重皆 1，rng=0 取第一個（父方）
    assert.equals('ult-zhang-fei-1', grant!.artId);
    assert.equals(1, grant!.tier);
    assert.equals('zhao_yun', grant!.fromParentIds[0]);
});

suite.test('同一基礎奧義因雙方皆為空池補位而相同時，合併為單一候選權重 ×2', () => {
    // 父母主屬性皆為武勇→補位同為 ult-zhang-fei-1，應合併為單一候選
    const sameStats = { ...STATS, other: { str: 80, int: 10, lea: 10, pol: 10, cha: 10, luk: 10 } };
    const grant = resolveInheritedFamilyArt({
        origin: 'biological',
        fatherId: 'zhao_yun',
        motherId: 'other',
        fatherPool: [],
        motherPool: [],
        defaultArtConfig: config,
        statsOf: (id) => sameStats[id as keyof typeof sameStats],
        rng: seq([0.99]),
    });
    assert.equals('ult-zhang-fei-1', grant!.artId);
    assert.lengthEquals(2, grant!.fromParentIds);
});

suite.test('父母池有同一奧義時權重 ×2：抽到該奧義的機率高於單方獨有奧義', () => {
    // 父池 [A, S]，母池 [S, B]；S 權重 2，A 與 B 各 1，總權重 4。
    // roll=0.45*4=1.8：A 佔 [0,1)、S 佔 [1,3)、B 佔 [3,4)，應得 S
    const shared = resolveInheritedFamilyArt({
        origin: 'biological',
        fatherId: 'zhao_yun',
        motherId: 'zhuge',
        fatherPool: ['art_a', 'art_s'],
        motherPool: ['art_s', 'art_b'],
        defaultArtConfig: config,
        statsOf,
        rng: seq([0.45]),
    });
    assert.equals('art_s', shared!.artId);
    assert.lengthEquals(2, shared!.fromParentIds);
    // roll=0.9*4=3.6 → 落在 B，證明 B 權重僅 1
    const unique = resolveInheritedFamilyArt({
        origin: 'biological',
        fatherId: 'zhao_yun',
        motherId: 'zhuge',
        fatherPool: ['art_a', 'art_s'],
        motherPool: ['art_s', 'art_b'],
        defaultArtConfig: config,
        statsOf,
        rng: seq([0.9]),
    });
    assert.equals('art_b', unique!.artId);
});

suite.test('一方有池、一方空池時，空池方以主屬性補位參與候選', () => {
    const grant = resolveInheritedFamilyArt({
        origin: 'biological',
        fatherId: 'zhao_yun',
        motherId: 'cao',
        fatherPool: ['art_x'],
        motherPool: [],
        defaultArtConfig: config,
        statsOf,
        rng: seq([0.99]),
    });
    // 父池 art_x 權重 1；母空池補曹操主屬性統率→ult-cao-cao-1 權重 1；rng 0.99 取最後一個
    assert.equals('ult-cao-cao-1', grant!.artId);
});

suite.test('查無統計的武將空池補位退回 attrOrder 首項（確定性，不拋錯）', () => {
    const grant = resolveInheritedFamilyArt({
        origin: 'biological',
        fatherId: 'unknown_general',
        motherId: null,
        fatherPool: [],
        defaultArtConfig: config,
        statsOf,
        rng: seq([0]),
    });
    assert.equals(config.baseArtByPrimaryAttr[config.attrOrder[0]], grant!.artId);
});

suite.test('孤兒與再育體仍回 null，且不消耗亂數', () => {
    let calls = 0;
    const rng = () => {
        calls += 1;
        return 0;
    };
    const orphan = resolveInheritedFamilyArt({
        origin: 'orphan',
        fatherId: 'zhao_yun',
        fatherPool: ['art_x'],
        defaultArtConfig: config,
        statsOf,
        rng,
    });
    const reborn = resolveInheritedFamilyArt({
        origin: 'reborn',
        fatherId: 'zhao_yun',
        fatherPool: [],
        defaultArtConfig: config,
        statsOf,
        rng,
    });
    assert.equals(null, orphan);
    assert.equals(null, reborn);
    assert.equals(0, calls);
});

suite.test('同種子重算結果一致（存讀檔不重抽）', () => {
    const run = () =>
        resolveInheritedFamilyArt({
            origin: 'biological',
            fatherId: 'zhao_yun',
            motherId: 'zhuge',
            fatherPool: ['art_a', 'art_s'],
            motherPool: ['art_s', 'art_b'],
            defaultArtConfig: config,
            statsOf,
            rng: seq([0.37]),
        });
    assert.equals(JSON.stringify(run()), JSON.stringify(run()));
});

export function createLineageInheritedArtSuite(): TestSuite {
    return suite;
}
