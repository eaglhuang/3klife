/**
 * LifeScheduleTipoffData.test.ts — 作息表與打聽資料一致性（QLIFE-04，PROG-2-10348）
 * 只驗資料檔；程式實作留給後續卡。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');
const read = (n: string) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, n), 'utf8'));

export function createLifeScheduleTipoffDataSuite(): TestSuite {
    const suite = new TestSuite('LifeScheduleTipoffData (PROG-2-10348)');
    const sched = read('life-schedule-config.json');
    const tip = read('life-tipoff-config.json');
    const sceneIds: string[] = read('life-scenes.json').scenes.map((s: { id: string }) => s.id);
    const profiles = read('life-profile.json').generals as Record<string, unknown>;
    const has = (id: string) => sceneIds.indexOf(id) >= 0;

    suite.test('四個時段桶剛好蓋滿 1～7 且不重疊', () => {
        const seen: number[] = [];
        for (const b of sched.buckets) for (const s of b.slots) seen.push(s);
        seen.sort((a, b) => a - b);
        assert.equals('1,2,3,4,5,6,7', seen.join(','));
    });

    suite.test('作息型、季節層、節慶、名將覆寫引用的場景都存在', () => {
        const check = (m: Record<string, number>, where: string) => {
            for (const k of Object.keys(m)) assert.isTrue(has(k), `${where} 不存在的場景 ${k}`);
        };
        for (const [name, a] of Object.entries<Record<string, Record<string, number>>>(sched.archetypes)) {
            for (const b of sched.buckets) check(a[b.id] || {}, `${name}.${b.id}`);
        }
        for (const s of Object.keys(sched.seasonLayer)) {
            if (s.charAt(0) !== '_') check(sched.seasonLayer[s], `season.${s}`);
        }
        for (const f of sched.festivals) assert.isTrue(has(f.scene), `節慶 ${f.id} 場景 ${f.scene}`);
        for (const [gid, g] of Object.entries<Record<string, unknown>>(sched.generals)) {
            assert.isTrue(!!sched.archetypes[g.archetype as string], `${gid} 作息型不存在`);
            for (const b of sched.buckets) if (g[b.id]) check(g[b.id] as Record<string, number>, `${gid}.${b.id}`);
            for (const an of (g.anchors as { bucket: string; scene: string; chance: number }[]) || []) {
                assert.isTrue(has(an.scene) && !!sched.buckets.find((b: { id: string }) => b.id === an.bucket), `${gid} 錨點`);
                assert.isTrue(an.chance > 0 && an.chance <= 1);
            }
        }
    });

    suite.test('乘數都在 mulRange 內；mix 合計 1', () => {
        const [lo, hi] = sched.mulRange as number[];
        const walk = (m: Record<string, number>) => { for (const v of Object.values(m)) assert.isTrue(v >= lo && v <= hi, `乘數 ${v} 超出範圍`); };
        for (const a of Object.values<Record<string, Record<string, number>>>(sched.archetypes)) for (const b of sched.buckets) walk(a[b.id] || {});
        for (const g of Object.values<Record<string, Record<string, number>>>(sched.generals)) for (const b of sched.buckets) if (g[b.id]) walk(g[b.id]);
        const mix = sched.mix.template + sched.mix.affinity + sched.mix.skill;
        assert.isTrue(Math.abs(mix - 1) < 1e-9, `mix 合計 ${mix}`);
    });

    suite.test('名將覆寫的 id 都在 life-profile；推導規則與 fallback 指向有效作息型', () => {
        for (const gid of Object.keys(sched.generals)) assert.isTrue(!!profiles[gid], `life-profile 無 ${gid}`);
        for (const r of sched.deriveRules) assert.isTrue(!!sched.archetypes[r.archetype], `推導規則 ${r.archetype}`);
        assert.isTrue(!!sched.archetypes[sched.fallbackArchetype]);
    });

    suite.test('占用地點對照的場景存在；優先序占用在最前', () => {
        for (const [k, v] of Object.entries(sched.occupancyLocation)) {
            if (k.charAt(0) === '_' || v === null) continue;
            assert.isTrue(has(v as string), `占用 ${k} 場景 ${v}`);
        }
        assert.equals('occupancy', sched.priority[0]);
    });

    suite.test('打聽場所存在、場所時段桶有效、失準分配合計 1', () => {
        const bucketIds = sched.buckets.map((b: { id: string }) => b.id);
        for (const [pid, p] of Object.entries<{ openBuckets: string[]; kinds: string[]; baseAccuracy: Record<string, number> }>(tip.places)) {
            assert.isTrue(has(pid), `打聽場所 ${pid}`);
            for (const b of p.openBuckets) assert.isTrue(bucketIds.indexOf(b) >= 0);
            for (const k of p.kinds) assert.isTrue(!!tip.kinds[k] && p.baseAccuracy[k] > 0 && p.baseAccuracy[k] < 1);
        }
        assert.isTrue(Math.abs(tip.missSplit.areaOnly + tip.missSplit.decoy - 1) < 1e-9);
        assert.isTrue(tip.accuracy.min < tip.accuracy.max && tip.accuracy.max < 1);
    });

    suite.test('找到後互動：只有真互動算每季 6 次；結緣／私塾走自己的流程', () => {
        for (const a of tip.encounterActions) {
            if (a.id === 'bond' || a.id === 'tutor') assert.isTrue(a.countsQuota === false && !!a.needsGate);
            else assert.isTrue(a.countsQuota === true);
        }
    });

    suite.test('接觸簿有上限、文案不含禁用字', () => {
        assert.isTrue(tip.contactBook.maxNonRetainerContacts > 0);
        const text = JSON.stringify(sched) + JSON.stringify(tip);
        for (const w of ['AI', '系統', '血統', '遺傳']) assert.isTrue(text.indexOf(w) < 0, `含禁用字 ${w}`);
    });

    return suite;
}
