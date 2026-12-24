/**
 * LifeCityQHeadBumpGate1223.test.ts — 市井區閒話「看路／你才看路」：同時最多一組冒泡、同一句 60 秒內不重複（純邏輯）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { LifeCityQHeadModel } from '../assets/scripts/ui/life/LifeCityQHeadModel';
import type { CityQHeadFile, CityQView } from '../assets/scripts/ui/life/LifeCityQHeadModel';
import type { MarketMapFile } from '../assets/scripts/ui/life/LifeMarketMapModel';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');
const FILE = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'life-city-qheads.json'), 'utf8')) as CityQHeadFile;
const MARKET = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'life-market-map.json'), 'utf8')) as MarketMapFile;
const DT = 1 / 30;
const SIM_SEC = 1500;
const REPEAT_SEC = 60;

/** 固定種子的亂數（mulberry32） */
function rngOf(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** 撞人台詞的所有句子 key */
function bumpKeys(): Set<string> {
    const keys = new Set<string>();
    for (const s of FILE.bump) {
        keys.add(s.a.key);
        keys.add(s.b.key);
    }
    return keys;
}

interface SimResult {
    /** 同一時間看得到的撞人台詞句數，最多是多少 */
    maxAtOnce: number;
    /** 每句撞人台詞開口的時間（模擬秒） */
    saidAt: Map<string, number[]>;
}

function simulate(seed: number): SimResult {
    const roads = MARKET.roads;
    const ids = FILE.cast.map((c) => c.id).slice(0, roads.count);
    const model = new LifeCityQHeadModel(FILE, roads, MARKET.width, MARKET.height, ids, rngOf(seed));
    const keys = bumpKeys();
    const prev = new Map<string, string>();
    const saidAt = new Map<string, number[]>();
    let maxAtOnce = 0;
    const steps = Math.round(SIM_SEC / DT);
    for (let i = 0; i < steps; i++) {
        model.update(DT);
        const t = (i + 1) * DT;
        const views: readonly CityQView[] = model.views();
        let now = 0;
        for (const v of views) {
            const key = v.visible && v.line ? v.line.key : '';
            if (key !== '' && keys.has(key)) now++;
            if (key !== '' && keys.has(key) && prev.get(v.id) !== key) {
                const list = saidAt.get(key) ?? [];
                list.push(t);
                saidAt.set(key, list);
            }
            prev.set(v.id, key);
        }
        maxAtOnce = Math.max(maxAtOnce, now);
    }
    return { maxAtOnce, saidAt };
}

export function createLifeCityQHeadBumpGate1223Suite(): TestSuite {
    const suite = new TestSuite('LifeCityQHeadBumpGate1223');

    suite.test('同時最多只冒一組撞人台詞（兩句，一組＝一對人）：多個人走在一起也一樣', () => {
        for (const seed of [1, 7, 42]) {
            const r = simulate(seed);
            assert.isTrue(r.maxAtOnce <= 2, `seed ${seed}：同時冒了 ${r.maxAtOnce} 句撞人台詞`);
        }
    });

    suite.test('同一句撞人台詞 60 秒內不重複', () => {
        let events = 0;
        for (const seed of [1, 7, 42]) {
            const r = simulate(seed);
            for (const [key, list] of r.saidAt) {
                events += list.length;
                for (let i = 1; i < list.length; i++) {
                    const gap = list[i] - list[i - 1];
                    assert.isTrue(gap >= REPEAT_SEC - DT, `seed ${seed}：${key} 間隔 ${gap.toFixed(2)} 秒，不到 ${REPEAT_SEC} 秒`);
                }
            }
        }
        // 確認模擬真的有撞人（不然上面兩條是空轉）
        assert.isTrue(events >= 4, `撞人台詞只出現 ${events} 次，模擬沒有覆蓋到`);
    });

    return suite;
}
