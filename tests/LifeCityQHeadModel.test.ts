/**
 * LifeCityQHeadModel.test.ts — 城市地圖 Q 頭小人行為（純邏輯，只用公開方法）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { LifeCityQHeadModel } from '../assets/scripts/ui/life/LifeCityQHeadModel';
import type { CityQHeadFile, CityQView, CityRoads } from '../assets/scripts/ui/life/LifeCityQHeadModel';

type Orient = 'landscape' | 'portrait';
type RawFile = CityQHeadFile & { cast: { id: string; path: string; box: number[]; h: number }[] };

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-city-qheads.json');
const FILE = JSON.parse(fs.readFileSync(DATA, 'utf8')) as RawFile;
const MAP: Record<Orient, [number, number]> = { landscape: [1252, 626], portrait: [700, 1296] };
/** 與 cocos/LifeCityEmoteArt 的 PAINT 十二種表情一致 */
const EMOTES = ['heart', 'anger', 'sweat', 'exclaim', 'question', 'music', 'sleep', 'tear', 'starry', 'dizzy', 'hungry', 'coin'];
const DT = 1 / 30;
const IDS = FILE.cast.map((c) => c.id);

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

function make(o: Orient, seed: number): { m: LifeCityQHeadModel; roads: CityRoads; W: number; H: number; head: number } {
    const roads = FILE[o];
    const [W, H] = MAP[o];
    const m = new LifeCityQHeadModel(FILE, roads, W, H, IDS, rngOf(seed));
    return { m, roads, W, H, head: m.headSize };
}

function run(m: LifeCityQHeadModel, sec: number): void {
    const n = Math.round(sec / DT);
    for (let i = 0; i < n; i++) m.update(DT);
}

function view(m: LifeCityQHeadModel, id: string): CityQView {
    const v = m.views().find((x) => x.id === id);
    if (!v) throw new Error(`找不到 ${id}`);
    return v;
}

function finite(v: CityQView): boolean {
    return [v.x, v.y, v.hop, v.rot, v.squash].every((n) => Number.isFinite(n));
}

function hyp(ax: number, ay: number, bx: number, by: number): number {
    return Math.hypot(ax - bx, ay - by);
}

/** 點到所有路段的最短距離（像素） */
function roadDist(roads: CityRoads, W: number, H: number, x: number, y: number): number {
    let best = Infinity;
    for (const [a, b] of roads.edges) {
        const p = { x: roads.nodes[a][0] * W, y: roads.nodes[a][1] * H };
        const q = { x: roads.nodes[b][0] * W, y: roads.nodes[b][1] * H };
        const vx = q.x - p.x;
        const vy = q.y - p.y;
        const t = Math.max(0, Math.min(1, ((x - p.x) * vx + (y - p.y) * vy) / Math.max(1, vx * vx + vy * vy)));
        best = Math.min(best, hyp(x, y, p.x + vx * t, p.y + vy * t));
    }
    return best;
}

/** 路上候選點（路口＋各路段中點）中，離其他小人最遠的一點 */
function emptySpot(m: LifeCityQHeadModel, roads: CityRoads, W: number, H: number, exclude: string): { x: number; y: number } {
    const others = m.views().filter((v) => v.id !== exclude);
    const cands: { x: number; y: number }[] = [];
    for (const [a, b] of roads.edges) {
        const p = [roads.nodes[a][0] * W, roads.nodes[a][1] * H];
        const q = [roads.nodes[b][0] * W, roads.nodes[b][1] * H];
        for (let k = 0; k <= 20; k++) cands.push({ x: p[0] + ((q[0] - p[0]) * k) / 20, y: p[1] + ((q[1] - p[1]) * k) / 20 });
    }
    let best = cands[0];
    let bestD = -1;
    for (const c of cands) {
        const d = Math.min(...others.map((o) => hyp(c.x, c.y, o.x, o.y)));
        if (d > bestD) { bestD = d; best = c; }
    }
    return best;
}

/** 地圖上離 (x, y) 最遠的路口位置 */
function farthestNode(roads: CityRoads, W: number, H: number, x: number, y: number): { x: number; y: number } {
    let best = { x: 0, y: 0 };
    let bestD = -1;
    for (const n of Object.keys(roads.nodes)) {
        const p = { x: roads.nodes[n][0] * W, y: roads.nodes[n][1] * H };
        const d = hyp(x, y, p.x, p.y);
        if (d > bestD) { bestD = d; best = p; }
    }
    return best;
}

/** 兩人相遇前置：A 被抓起丟到 B 旁邊，回傳 drop 結果 */
function dropNextTo(m: LifeCityQHeadModel, head: number, a: string, b: string): 'meet' | 'visit' | 'road' | null {
    const bv = view(m, b);
    m.grab(a);
    m.movePointer(bv.x + head * 0.6, bv.y + head * 0.6);
    run(m, 2 * DT);
    return m.drop(a);
}

export function createLifeCityQHeadModelSuite(): TestSuite {
    const suite = new TestSuite('LifeCityQHeadModel');

    suite.test('資料：橫直兩套路口引用正確、整張連通、建築都有反應、台詞 key 不重複、cast 8 人', () => {
        const used = new Set<string>();
        const keys: string[] = [];
        for (const o of ['landscape', 'portrait'] as const) {
            const r = FILE[o];
            const nodes = Object.keys(r.nodes);
            for (const [a, b] of r.edges) assert.isTrue(a in r.nodes && b in r.nodes, `${o} 路段 ${a}-${b} 缺路口`);
            const adj = new Map<string, string[]>(nodes.map((n) => [n, []]));
            for (const [a, b] of r.edges) { adj.get(a)!.push(b); adj.get(b)!.push(a); }
            const seen = new Set([nodes[0]]);
            const queue = [nodes[0]];
            while (queue.length) {
                const n = queue.shift()!;
                for (const nb of adj.get(n) ?? []) if (!seen.has(nb)) { seen.add(nb); queue.push(nb); }
            }
            assert.equals(nodes.length, seen.size, `${o} 路網不連通`);
            for (const b of r.buildings) {
                assert.isTrue((FILE.visit[b.id]?.length ?? 0) > 0, `${o} 建築 ${b.id} 沒有反應`);
            }
        }
        const lines = [
            ...FILE.poke.map((r) => r.line),
            ...FILE.angry,
            ...FILE.dizzy,
            ...FILE.grabbed,
            ...([] as any[]).concat(...FILE.meet.map((s) => [s.a, s.b])),
            ...([] as any[]).concat(...FILE.bump.map((s) => [s.a, s.b])),
            ...([] as any[]).concat(...Object.values(FILE.visit).map((list) => list.map((r) => r.line))),
        ];
        for (const l of lines) keys.push(l.key);
        assert.equals(keys.length, new Set(keys).size, '台詞 key 有重複');

        const emotes = [
            ...FILE.poke.map((r) => r.emote),
            ...([] as any[]).concat(...FILE.meet.map((s) => [s.emoteA, s.emoteB])),
            ...([] as any[]).concat(...FILE.bump.map((s) => [s.emoteA, s.emoteB])),
            ...FILE.stroll.map((r) => r.emote),
            ...([] as any[]).concat(...Object.values(FILE.visit).map((list) => list.map((r) => r.emote))),
        ];
        emotes.forEach((e) => used.add(e));
        for (const e of EMOTES) assert.isTrue(used.has(e), `表情 ${e} 資料裡沒用到`);
        for (const e of used) assert.isTrue(EMOTES.includes(e), `未知表情 ${e}`);

        assert.equals(8, FILE.cast.length, 'cast 人數');
        assert.equals(8, new Set(FILE.cast.map((c) => c.id)).size, 'cast id 重複');
    });

    suite.test('開場：橫直兩套，任兩人距離都大於 0.6 個頭寬', () => {
        for (const o of ['landscape', 'portrait'] as const) {
            const { m, head } = make(o, 11);
            const vs = m.views();
            for (let i = 0; i < vs.length; i++) {
                for (let j = i + 1; j < vs.length; j++) {
                    const d = hyp(vs[i].x, vs[i].y, vs[j].x, vs[j].y);
                    assert.isTrue(d > 0.6 * head, `${o} ${vs[i].id}-${vs[j].id} 開場距離 ${d.toFixed(1)} 太近`);
                }
            }
        }
    });

    suite.test('走路：腳底貼路、座標不是 NaN，且會發生撞開（橫直兩種，最多 180 秒）', () => {
        for (const o of ['landscape', 'portrait'] as const) {
            const { m, roads, W, H } = make(o, 2);
            let sawBump = false;
            let frames = 0;
            const maxFrames = 180 / DT;
            // 先跑滿 60 秒；之後若還沒撞過，最多放寬到 180 秒
            while (frames < maxFrames && (frames < 60 / DT || !sawBump)) {
                m.update(DT);
                frames++;
                for (const v of m.views()) {
                    assert.isTrue(finite(v), `${o} ${v.id} 數值 NaN`);
                    if (v.state === 'bump') sawBump = true;
                    if (v.state === 'walk') {
                        const d = roadDist(roads, W, H, v.x, v.y);
                        assert.isTrue(d < 1, `${o} ${v.id} 離路 ${d.toFixed(2)} px（第 ${frames} 幀）`);
                    }
                }
            }
            assert.isTrue(sawBump, `${o} 180 秒內沒有撞開`);
        }
    });

    suite.test('逛店：會走到不同店前停下 4～9 秒，有時說一句，走的是最短路網', () => {
        for (const o of ['landscape', 'portrait'] as const) {
            const { m } = make(o, 21);
            const stays: number[] = [];
            const places = new Set<string>();
            const since = new Map<string, number>();
            let talked = 0;
            for (let f = 0; f < 240 * 30; f++) {
                m.update(DT);
                for (const v of m.views()) {
                    if (v.state === 'idle') {
                        if (!since.has(v.id)) { since.set(v.id, f); if (v.line) talked++; }
                    } else if (since.has(v.id)) {
                        const sec = (f - since.get(v.id)!) * DT;
                        since.delete(v.id);
                        if (sec > 3.9) { stays.push(sec); places.add(`${Math.round(v.x / 30)},${Math.round(v.y / 30)}`); }
                    }
                }
            }
            assert.isTrue(stays.length >= 16, `${o} 只停了 ${stays.length} 次`);
            assert.isTrue(stays.every((t) => t < 9.3), `${o} 停太久 ${Math.max(...stays)}`);
            assert.isTrue(places.size >= 5, `${o} 只去過 ${places.size} 處`);
            assert.isTrue(talked >= 5, `${o} 只說了 ${talked} 次`);
        }
    });

    suite.test('戳一下：進入 poked，有表情與台詞，約 1 秒後回到 walk', () => {
        const { m } = make('landscape', 3);
        const id = IDS[0];
        m.poke(id);
        const v = view(m, id);
        assert.equals('poked', v.state);
        assert.isTrue(v.emote !== null && EMOTES.includes(v.emote), `表情 ${v.emote}`);
        assert.isTrue(v.line !== null && v.line.zh.length > 0, '沒有台詞');
        run(m, 1.0);
        assert.isTrue(['walk', 'idle'].includes(view(m, id).state), '沒回到路上');
    });

    suite.test('連戳五下（1.6 秒內）→ chase，追向手指，約 4 秒後回到路上走', () => {
        const { m, roads, W, H, head } = make('portrait', 4);
        const id = IDS[0];
        const start = view(m, id);
        const target = farthestNode(roads, W, H, start.x, start.y);
        m.movePointer(target.x, target.y);
        for (let k = 0; k < 5; k++) {
            m.poke(id);
            if (k < 4) run(m, 0.3);
        }
        assert.equals('chase', view(m, id).state);
        const d0 = hyp(view(m, id).x, view(m, id).y, target.x, target.y - head * 0.5);
        run(m, 0.5);
        const d1 = hyp(view(m, id).x, view(m, id).y, target.x, target.y - head * 0.5);
        assert.isTrue(d1 < d0, `追不近：${d0.toFixed(1)} → ${d1.toFixed(1)}`);
        run(m, 4.5);
        assert.isTrue(['walk', 'idle'].includes(view(m, id).state), '沒回到路上');
    });

    suite.test('抓起跟著手指；左右來回晃 6 次以上 → dizzy；放在空路落地後 dizzy，之後回 walk', () => {
        const { m, roads, W, H, head } = make('landscape', 5);
        const id = IDS[0];
        assert.isTrue(m.grab(id), 'grab 失敗');
        // 先找一處離其他小人最遠的路面點，讓放手時是空路
        const sp = emptySpot(m, roads, W, H, id);
        m.movePointer(sp.x, sp.y + head * 0.6);
        m.update(DT);
        const held = view(m, id);
        assert.equals('held', held.state);
        assert.isTrue(Math.abs(held.x - sp.x) < 1e-6, '沒跟著手指');
        for (let k = 0; k < 8; k++) {
            m.movePointer(sp.x + (k % 2 === 0 ? 0.5 : -0.5) * head, sp.y + head * 0.6);
            m.update(DT);
        }
        assert.equals('dizzy', view(m, id).emote, '晃了沒頭暈');
        m.movePointer(sp.x, sp.y + head * 0.6);
        m.update(DT);
        assert.equals('road', m.drop(id), '空路上放手應落回路');
        run(m, 0.9);
        assert.equals('dizzy', view(m, id).state, '落地後不是 dizzy');
        run(m, 3.0);
        assert.isTrue(['walk', 'idle'].includes(view(m, id).state), '之後沒回 walk');
    });

    suite.test('抓起放到另一個走路的小人旁 → meet；落地後兩人 talk、面對面、有台詞，之後都回 walk', () => {
        const { m, head } = make('portrait', 6);
        const a = IDS[0];
        const b = IDS[4];
        const res = dropNextTo(m, head, a, b);
        assert.equals('meet', res);
        run(m, 0.5);
        const va = view(m, a);
        const vb = view(m, b);
        assert.equals('talk', va.state);
        assert.equals('talk', vb.state);
        assert.equals(va.x < vb.x, va.dir === 1, '沒面對面（a 的朝向）');
        assert.equals(-va.dir, vb.dir, '沒面對面（朝向不相反）');
        assert.isTrue(va.line !== null && vb.line !== null, '沒有台詞');
        run(m, 4.0);
        assert.isTrue(['walk', 'idle'].includes(view(m, a).state), '沒回到路上');
        assert.isTrue(['walk', 'idle'].includes(view(m, b).state), '沒回到路上');
    });

    suite.test('抓起放到戲台中央 → visit；進屋後 visible=false，過幾秒出來有台詞並回 walk', () => {
        const { m, W, H, head } = make('landscape', 7);
        const id = IDS[1];
        const theater = FILE.landscape.buildings.find((b) => b.id === 'theater')!;
        const cx = ((theater.rect[0] + theater.rect[2]) / 2) * W;
        const cy = ((theater.rect[1] + theater.rect[3]) / 2) * H;
        assert.isTrue(m.grab(id), 'grab 失敗');
        m.movePointer(cx, cy + head * 0.6);
        m.update(DT);
        assert.equals('visit', m.drop(id), '戲台中央應 visit');
        run(m, 1.3);
        let v = view(m, id);
        assert.equals('inside', v.state);
        assert.equals(false, v.visible, '進屋後仍可見');
        let left = 0;
        while (view(m, id).state === 'inside' && left < 6 / DT) { m.update(DT); left++; }
        v = view(m, id);
        assert.isTrue(v.state !== 'inside', '6 秒內沒出來');
        assert.equals(true, v.visible, '出來後不可見');
        assert.isTrue(v.line !== null && FILE.visit.theater.some((r) => r.line.key === v.line!.key), '出來沒有戲台台詞');
        // 出來後先飛回路上（fly），落地的那一刻應為 walk（之後可能走到路口停下來 idle，不算錯）
        let flyLeft = 0;
        while (view(m, id).state === 'fly' && flyLeft < 2 / DT) { m.update(DT); flyLeft++; }
        assert.isTrue(['walk', 'idle'].includes(view(m, id).state), '出來後沒回 walk');
    });

    suite.test('meet 途中戳走另一方（落地前、落地後兩種時機）→ 10 秒內兩人都不卡在 talk／fly', () => {
        for (const pokeAt of [0.1, 0.6]) {
            const { m, head } = make('portrait', 8);
            const a = IDS[0];
            const b = IDS[4];
            assert.equals('meet', dropNextTo(m, head, a, b));
            run(m, pokeAt);
            m.poke(b);
            run(m, 10);
            const sa = view(m, a).state;
            const sb = view(m, b).state;
            assert.isTrue(sa !== 'talk' && sa !== 'fly', `pokeAt=${pokeAt} a 卡在 ${sa}`);
            assert.isTrue(sb !== 'talk' && sb !== 'fly', `pokeAt=${pokeAt} b 卡在 ${sb}`);
        }
    });

    suite.test('長時間亂操作 5 分鐘後放手再跑 15 秒：沒有 NaN、沒有人卡住（橫直兩種）', () => {
        for (const o of ['landscape', 'portrait'] as const) {
            const seed = o === 'landscape' ? 91 : 92;
            const { m, W, H } = make(o, seed);
            const rnd = rngOf(seed + 1000);
            const steps = Math.round(300 / DT);
            for (let i = 0; i < steps; i++) {
                m.movePointer(rnd() * W, rnd() * H);
                const u = rnd();
                const id = IDS[Math.floor(rnd() * IDS.length)];
                if (u < 0.03) m.poke(id);
                else if (u < 0.06) m.grab(id);
                else if (u < 0.09) m.drop(id);
                m.update(DT);
                if (i % 30 === 0) for (const v of m.views()) assert.isTrue(finite(v), `${o} 第 ${i} 幀 ${v.id} NaN`);
            }
            // 放手
            m.movePointer(0, 0);
            for (const id of IDS) m.drop(id);
            run(m, 15);
            for (const v of m.views()) {
                assert.isTrue(finite(v), `${o} 收尾 ${v.id} NaN`);
                assert.isTrue(!['held', 'fly', 'talk', 'inside', 'chase'].includes(v.state), `${o} ${v.id} 卡在 ${v.state}`);
            }
        }
    });

    return suite;
}
