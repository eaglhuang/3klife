/**
 * AcademyRainbowGuarantee2000 — 彩圈保底與上限的 2000 局模擬（PROG-2-11600，審計 B2）
 *
 * 規格（12/09 裁決 3）：彩圈第 6 回合前至少出現 1 次，整局 6～10 次。
 * 引擎規則：第 6 回合前還沒亮過就強制亮 1 次；整局達 rainbowMaxPerRun 次後不再亮；
 * 計數存在快照 rainbowTotalCount，存檔再讀檔後必須一致。
 * 純邏輯，不依賴 cc。
 */
import { assert, TestSuite } from './TestRunner';
import { runSim36, type Sim36Strategy } from './AcademyFullRunSim36.test';
import { normalizeAcademySnapshotP2 } from '../assets/scripts/core/services/GameAcademySaveStore';
import type { AcademyStateSnapshot, AcademyStatKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const GAMES_PER_BOND = 1000;
const BONDS: readonly number[] = [0, 40];
const STRATEGIES: readonly Sim36Strategy[] = ['specialty', 'rainbow', 'rest-often', 'random'];

function lcg(seed: number): () => number {
    let st = seed;
    return () => { st = (st * 1103515245 + 12345) & 0x7fffffff; return st / 0x80000000; };
}

function startFor(rnd: () => number): Record<AcademyStatKey, number> {
    const pick = (): number => 30 + Math.floor(rnd() * 51);
    return { str: pick(), lea: pick(), int: pick(), pol: pick(), cha: pick() };
}

interface Row { count: number; first: number | null; total: number | undefined; json: string; strategy: Sim36Strategy; id: string }

let cache: Row[] | null = null;
function allRows(): Row[] {
    if (cache) return cache;
    const rows: Row[] = [];
    const rnd = lcg(20261211);
    for (const bond of BONDS) {
        for (let i = 0; i < GAMES_PER_BOND; i++) {
            const start = startFor(rnd);
            const r = runSim36(`rb2k-${bond}-${i}`, bond, 'specialty', start);
            const snap = JSON.parse(r.finalSnapshotJson) as AcademyStateSnapshot;
            rows.push({ count: r.rainbowTrains, first: r.firstRainbowTurn, total: snap.rainbowTotalCount, json: r.finalSnapshotJson, strategy: 'specialty', id: `${bond}/${i}` });
        }
    }
    cache = rows;
    return rows;
}

export function createAcademyRainbowGuarantee2000Suite(): TestSuite {
    const suite = new TestSuite('AcademyRainbowGuarantee2000 (彩圈保底與上限 2000 局)');

    suite.test('2000 局（練專長）：每局彩圈次數都落在 6～10', () => {
        const rows = allRows();
        assert.equals(2000, rows.length);
        for (const r of rows) assert.isTrue(r.count >= 6 && r.count <= 10, `局 ${r.id} 彩圈 ${r.count} 次`);
    });

    suite.test('2000 局（練專長）：每局第 6 回合前至少 1 次彩圈', () => {
        for (const r of allRows()) assert.isTrue(r.first !== null && r.first <= 5, `局 ${r.id} 首次彩圈在第 ${r.first} 回合`);
    });

    suite.test('存檔計數：快照的 rainbowTotalCount 等於實際彩圈次數，讀檔後一致', () => {
        for (const r of allRows().slice(0, 200)) {
            assert.equals(r.count, r.total, `局 ${r.id} 計數欄位 ${r.total} 與實際 ${r.count} 不符`);
            const loaded = normalizeAcademySnapshotP2(JSON.parse(r.json) as AcademyStateSnapshot);
            assert.equals(r.count, loaded.rainbowTotalCount, `局 ${r.id} 讀檔後計數不一致`);
        }
    });

    suite.test('上限：其他玩法（只練彩圈、常休息、隨便練）每局也不超過 10 次', () => {
        const rnd = lcg(77);
        for (const strategy of STRATEGIES.filter((s) => s !== 'specialty')) {
            for (let i = 0; i < 40; i++) {
                const r = runSim36(`rb2k-cap-${strategy}-${i}`, i % 2 === 0 ? 0 : 40, strategy, startFor(rnd));
                assert.isTrue(r.rainbowTrains <= 10, `${strategy}/${i} 彩圈 ${r.rainbowTrains} 次`);
            }
        }
    });

    return suite;
}
