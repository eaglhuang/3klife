/**
 * LifeCityQHeadModel.test.ts — 市井區分區地圖上的 Q 頭小人行為（純邏輯，只用公開方法）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { LifeCityQHeadModel, cityFillerOrder } from '../assets/scripts/ui/life/LifeCityQHeadModel';
import type { CityQHeadFile, CityQView, CityRoads } from '../assets/scripts/ui/life/LifeCityQHeadModel';
import { signBox } from '../assets/scripts/ui/life/LifeMarketMapModel';
import type { MarketMapFile } from '../assets/scripts/ui/life/LifeMarketMapModel';
import { isPreparing } from '../assets/scripts/core/life/citymap/LifeCityMap';
import type { CityMapData } from '../assets/scripts/core/life/citymap/LifeCityMap';


const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');
const FILE = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'life-city-qheads.json'), 'utf8')) as CityQHeadFile;
const MARKET = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'life-market-map.json'), 'utf8')) as MarketMapFile;
const W = MARKET.width;
const H = MARKET.height;
const SPOTS = (JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'life-city-map.luoyang.json'), 'utf8')) as CityMapData).spots;
/** 和畫面一樣把店名牌交給小人避開 */
const SIGNS = MARKET.shops.filter((s) => s.spot !== null).map((s) => {
    const spot = SPOTS.find((v) => v.id === s.spot)!;
    const b = signBox(s, isPreparing(spot) ? `${spot.name}・籌備中` : spot.name, { w: W, h: H });
    return [b.x / W, b.y / H, (b.x + b.w) / W, (b.y + b.h) / H] as const;
});
const ROADS: CityRoads = { ...MARKET.roads, signs: SIGNS };
/** 與 cocos/LifeCityEmoteArt 的 PAINT 十二種表情一致 */
const EMOTES = ['heart', 'anger', 'sweat', 'exclaim', 'question', 'music', 'sleep', 'tear', 'starry', 'dizzy', 'hungry', 'coin'];
const DT = 1 / 30;
/** 上場的人：cast 前 ROADS.count 位 */
const IDS = FILE.cast.slice(0, ROADS.count).map((c) => c.id);

/** 找一對 IDS 裡沒有專屬對話的人 */
function freePair(): [string, string] {
    for (const a of IDS) {
        for (const b of IDS) {
            if (a !== b && !FILE.pairs.some((p) => p.ids.includes(a) && p.ids.includes(b))) return [a, b];
        }
    }
    throw new Error('找不到沒有 pairs 的兩人');
}

/** 固定種子的亂數（mulberry32） */
/** lib 沒有 flatMap，自己攤平一層 */
function flat<T>(xs: readonly (readonly T[])[]): T[] {
    return ([] as T[]).concat(...xs.map((x) => [...x]));
}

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

function make(seed: number, ids: readonly string[] = IDS, file: CityQHeadFile = FILE): { m: LifeCityQHeadModel; head: number } {
    const m = new LifeCityQHeadModel(file, ROADS, W, H, ids, rngOf(seed));
    return { m, head: m.headSize };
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
function roadDist(x: number, y: number): number {
    let best = Infinity;
    for (const [a, b] of ROADS.edges) {
        const p = { x: ROADS.nodes[a][0] * W, y: ROADS.nodes[a][1] * H };
        const q = { x: ROADS.nodes[b][0] * W, y: ROADS.nodes[b][1] * H };
        const vx = q.x - p.x;
        const vy = q.y - p.y;
        const t = Math.max(0, Math.min(1, ((x - p.x) * vx + (y - p.y) * vy) / Math.max(1, vx * vx + vy * vy)));
        best = Math.min(best, hyp(x, y, p.x + vx * t, p.y + vy * t));
    }
    return best;
}

/** 路上候選點（路口＋各路段等分點）中，離其他小人最遠的一點 */
function emptySpot(m: LifeCityQHeadModel, exclude: string): { x: number; y: number } {
    const others = m.views().filter((v) => v.id !== exclude);
    const cands: { x: number; y: number }[] = [];
    for (const [a, b] of ROADS.edges) {
        const p = [ROADS.nodes[a][0] * W, ROADS.nodes[a][1] * H];
        const q = [ROADS.nodes[b][0] * W, ROADS.nodes[b][1] * H];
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
function farthestNode(x: number, y: number): { x: number; y: number } {
    let best = { x: 0, y: 0 };
    let bestD = -1;
    for (const n of Object.keys(ROADS.nodes)) {
        const p = { x: ROADS.nodes[n][0] * W, y: ROADS.nodes[n][1] * H };
        const d = hyp(x, y, p.x, p.y);
        if (d > bestD) { bestD = d; best = p; }
    }
    return best;
}

/** 抓起 a 丟到 b 旁邊，回傳 drop 結果 */
function dropNextTo(m: LifeCityQHeadModel, head: number, a: string, b: string): 'meet' | 'visit' | 'road' | null {
    const bv = view(m, b);
    m.grab(a);
    m.movePointer(bv.x + head * 0.6, bv.y + head * 0.6);
    run(m, 2 * DT);
    return m.drop(a);
}

export function createLifeCityQHeadModelSuite(): TestSuite {
    const suite = new TestSuite('LifeCityQHeadModel');

    suite.test('資料：路口引用正確、整張連通、建築有反應、visit 鍵都是店、台詞 key 不重複、表情合法、cast 與上街人數正確', () => {
        assert.equals(1200, W, '地圖寬');
        assert.equals(800, H, '地圖高');
        const nodes = Object.keys(ROADS.nodes);
        for (const [a, b] of ROADS.edges) assert.isTrue(a in ROADS.nodes && b in ROADS.nodes, `路段 ${a}-${b} 缺路口`);
        const adj = new Map<string, string[]>(nodes.map((n) => [n, []]));
        for (const [a, b] of ROADS.edges) { adj.get(a)!.push(b); adj.get(b)!.push(a); }
        const seen = new Set([nodes[0]]);
        const queue = [nodes[0]];
        while (queue.length) {
            const n = queue.shift()!;
            for (const nb of adj.get(n) ?? []) if (!seen.has(nb)) { seen.add(nb); queue.push(nb); }
        }
        assert.equals(nodes.length, seen.size, '路網不連通');

        assert.isTrue(FILE.visitAny.length > 0, 'visitAny 是空的');
        const shopIds = new Set(MARKET.shops.map((s) => s.id));
        for (const b of ROADS.buildings) {
            assert.isTrue(shopIds.has(b.id), `建築 ${b.id} 不是店`);
            assert.isTrue((FILE.visit[b.id]?.length ?? 0) > 0 || FILE.visitAny.length > 0, `建築 ${b.id} 沒有反應`);
        }
        for (const k of Object.keys(FILE.visit)) assert.isTrue(shopIds.has(k), `visit 鍵 ${k} 不是 shops 的 id`);

        const castPoke = flat(FILE.cast.map((c) => c.poke));
        const pairLines = flat(FILE.pairs.map((p) => [p.a, p.b]));
        const lines = [
            ...FILE.poke.map((r) => r.line),
            ...castPoke.map((r) => r.line),
            ...FILE.angry,
            ...FILE.dizzy,
            ...FILE.grabbed,
            ...flat(FILE.meet.map((s) => [s.a, s.b])),
            ...flat(FILE.bump.map((s) => [s.a, s.b])),
            ...FILE.stroll.map((r) => r.line),
            ...pairLines,
            FILE.mediate.a,
            FILE.mediate.b,
            ...FILE.visitAny.map((r) => r.line),
            ...flat(Object.values(FILE.visit).map((list) => list.map((r) => r.line))),
        ];
        const keys = lines.map((l) => l.key);
        assert.equals(keys.length, new Set(keys).size, '台詞 key 有重複');

        const emotes = [
            ...FILE.poke.map((r) => r.emote),
            ...castPoke.map((r) => r.emote),
            ...flat(FILE.meet.map((s) => [s.emoteA, s.emoteB])),
            ...flat(FILE.bump.map((s) => [s.emoteA, s.emoteB])),
            ...FILE.stroll.map((r) => r.emote),
            ...flat(FILE.pairs.map((p) => [p.emoteA, p.emoteB])),
            FILE.mediate.emoteA,
            FILE.mediate.emoteB,
            ...FILE.visitAny.map((r) => r.emote),
            ...flat(Object.values(FILE.visit).map((list) => list.map((r) => r.emote))),
        ];
        const used = new Set<string>(emotes);
        used.add('dizzy'); // 晃暈時由程式直接用
        for (const e of EMOTES) assert.isTrue(used.has(e), `表情 ${e} 資料裡沒用到`);
        for (const e of used) assert.isTrue(EMOTES.includes(e), `未知表情 ${e}`);

        const castIds = FILE.cast.map((c) => c.id);
        assert.equals(castIds.length, new Set(castIds).size, 'cast id 重複');
        assert.equals(12, ROADS.count, '上街人數');
        assert.isTrue(ROADS.count <= FILE.cast.length, '上街人數大於 cast 人數');
        assert.equals(ROADS.count, IDS.length, '上場人數');
        for (const p of FILE.pairs) {
            for (const id of p.ids) assert.isTrue(castIds.includes(id), `pairs 的 ${id} 不在 cast 裡`);
        }
    });

    suite.test('開場：任兩人距離都大於 0.6 個頭寬', () => {
        const { m, head } = make(11);
        const vs = m.views();
        for (let i = 0; i < vs.length; i++) {
            for (let j = i + 1; j < vs.length; j++) {
                const d = hyp(vs[i].x, vs[i].y, vs[j].x, vs[j].y);
                assert.isTrue(d > 0.6 * head, `${vs[i].id}-${vs[j].id} 開場距離 ${d.toFixed(1)} 太近`);
            }
        }
    });

    suite.test('互相讓開：12 人走 3 分鐘，兩人頭像疊住的畫面少於 8%，讓位不會瞬間跳動', () => {
        let frames = 0;
        let bad = 0;
        for (const seed of [3, 17, 29]) {
            const { m, head } = make(seed);
            let old = new Map<string, CityQView>();
            for (let i = 0; i < 180 / DT; i++) {
                m.update(DT);
                const vs = m.views();
                const ground = vs.filter((v) => v.visible && v.state !== 'fly');
                frames++;
                if (ground.some((a, k) => ground.slice(k + 1).some((b) => hyp(a.x, a.y, b.x, b.y) < head * 0.9))) bad++;
                for (const v of vs) {
                    const p = old.get(v.id);
                    if (p && p.state === 'walk' && v.state === 'walk') assert.isTrue(hyp(p.x, p.y, v.x, v.y) < head * 0.15, `${v.id} 一格跳太遠`);
                    assert.isTrue(v.x > 0 && v.x < W && v.y >= 0 && v.y < H, `${v.id} 走出地圖`);
                }
                old = new Map(vs.map((v) => [v.id, v] as [string, CityQView]));
            }
        }
        assert.isTrue(bad / frames < 0.08, `疊住的畫面占 ${((bad / frames) * 100).toFixed(1)}%`);
    });

    suite.test('避開招牌：臉的中心躲在店名牌後面的時間少於 2%', () => {
        let seen = 0;
        let hidden = 0;
        for (const seed of [4, 21]) {
            const { m, head } = make(seed);
            for (let i = 0; i < 180 / DT; i++) {
                m.update(DT);
                for (const v of m.views()) {
                    if (!v.visible || v.state === 'fly') continue;
                    seen++;
                    const x = v.x / W;
                    const y = (v.y + head * 0.5) / H;
                    if (SIGNS.some(([l, b, r, t]) => x > l && x < r && y > b && y < t)) hidden++;
                }
            }
        }
        assert.isTrue(hidden / seen < 0.02, `臉被招牌擋住 ${((hidden / seen) * 100).toFixed(1)}%`);
    });

    suite.test('沒戳準也算戳他：點在旁邊一個頭寬內選到最近的人，遠處選不到，進屋的人選不到', () => {
        const id = IDS[0];
        const { m, head } = make(5, [id]);
        const v = view(m, id);
        const cy = v.y + head * 0.5;
        for (const [dx, dy] of [[0, 0], [head, 0], [-head, 0], [0, head], [0, -head]]) assert.equals(id, m.headNear(v.x + dx, cy + dy), `偏 ${dx},${dy}`);
        assert.equals(null, m.headNear(v.x + head * 1.3, cy), '離太遠不該選到');
        assert.equals(id, m.headNear(v.x + head * 1.3, cy, head * 1.5), 'minReach 要能放寬');
        const opera = ROADS.buildings.find((b) => b.id === 'opera')!;
        m.grab(id);
        m.movePointer(((opera.rect[0] + opera.rect[2]) / 2) * W, ((opera.rect[1] + opera.rect[3]) / 2) * H);
        m.update(DT);
        assert.equals('visit', m.drop(id));
        run(m, 1);
        const inside = view(m, id);
        assert.isFalse(inside.visible, '應該進屋了');
        assert.equals(null, m.headNear(inside.x, inside.y + head * 0.5), '屋裡的人不該選到');
    });

    suite.test('剛戳過 0.5 秒內 justPoked 為真，之後恢復；連戳會重新計時', () => {
        const { m } = make(6);
        assert.isFalse(m.justPoked, '還沒戳');
        m.poke(IDS[0]);
        assert.isTrue(m.justPoked);
        run(m, 0.4);
        assert.isTrue(m.justPoked, '0.4 秒還要擋');
        m.poke(IDS[0]);
        run(m, 0.4);
        assert.isTrue(m.justPoked, '重新計時');
        run(m, 0.2);
        assert.isFalse(m.justPoked, '0.6 秒後放行');
    });

    suite.test('走路：獨自走時腳底貼路；人多時會讓位但離路不超過 2.5 個頭寬、座標不是 NaN，且會發生撞開（最多 180 秒）', () => {
        const alone = new LifeCityQHeadModel(FILE, MARKET.roads, W, H, [IDS[0]], rngOf(2));
        for (let i = 0; i < 60 / DT; i++) {
            alone.update(DT);
            const v = view(alone, IDS[0]);
            if (v.state === 'walk') assert.isTrue(roadDist(v.x, v.y) < 1, `獨自走卻離路 ${roadDist(v.x, v.y).toFixed(2)} px`);
        }
        const { m, head } = make(2);
        let sumOff = 0;
        let walks = 0;
        let sawBump = false;
        let frames = 0;
        const maxFrames = 180 / DT;
        // 先跑滿 60 秒；之後若還沒撞過，最多放寬到 180 秒
        while (frames < maxFrames && (frames < 60 / DT || !sawBump)) {
            m.update(DT);
            frames++;
            for (const v of m.views()) {
                assert.isTrue(finite(v), `${v.id} 數值 NaN`);
                if (v.state === 'bump') sawBump = true;
                if (v.state === 'walk') {
                    const d = roadDist(v.x, v.y);
                    sumOff += d;
                    walks++;
                    assert.isTrue(d < head * 2.5 + 1, `${v.id} 離路 ${d.toFixed(2)} px（第 ${frames} 幀）`);
                }
            }
        }
        assert.isTrue(sawBump, '180 秒內沒有撞開');
        assert.isTrue(sumOff / walks < head, `平均離路 ${(sumOff / walks / head).toFixed(2)} 個頭寬，太遠`);
    });

    suite.test('逛店：會走到不同店前停下 4～9 秒，有時說一句，走的是最短路網', () => {
        const { m } = make(21);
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
        assert.isTrue(stays.length >= 16, `只停了 ${stays.length} 次`);
        assert.isTrue(stays.every((t) => t < 9.3), `停太久 ${Math.max(...stays)}`);
        assert.isTrue(places.size >= 5, `只去過 ${places.size} 處`);
        assert.isTrue(talked >= 5, `只說了 ${talked} 次`);
    });

    suite.test('走路的人平均不會每個路口都停：60 秒內 walk 狀態占比 > 0.25', () => {
        const { m } = make(31);
        let walk = 0;
        let total = 0;
        for (let f = 0; f < 60 / DT; f++) {
            m.update(DT);
            for (const v of m.views()) {
                total++;
                if (v.state === 'walk') walk++;
            }
        }
        const ratio = walk / total;
        assert.isTrue(ratio > 0.25, `walk 占比只有 ${ratio.toFixed(2)}`);
    });

    suite.test('戳一下：進入 poked，有表情與台詞，約 1 秒後回到 walk', () => {
        const { m } = make(3);
        const id = IDS[0];
        m.poke(id);
        const v = view(m, id);
        assert.equals('poked', v.state);
        assert.isTrue(v.emote !== null && EMOTES.includes(v.emote), `表情 ${v.emote}`);
        assert.isTrue(v.line !== null && v.line.zh.length > 0, '沒有台詞');
        run(m, 1.0);
        assert.isTrue(['walk', 'idle'].includes(view(m, id).state), '沒回到路上');
    });

    suite.test('有自己台詞的人被戳，說的是自己 poke 裡的句子', () => {
        for (const id of IDS) {
            const own = FILE.cast.find((c) => c.id === id)!.poke;
            if (own.length === 0) continue;
            const { m } = make(3);
            m.poke(id);
            const line = view(m, id).line;
            assert.isTrue(line !== null && own.some((r) => r.line.key === line.key), `${id} 說的不是自己的 poke：${line?.zh}`);
        }
    });

    suite.test('連戳五下（1.6 秒內）→ chase，追向手指，約 4 秒後回到路上走', () => {
        const { m, head } = make(4);
        const id = IDS[0];
        const start = view(m, id);
        const target = farthestNode(start.x, start.y);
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
        const { m, head } = make(5);
        const id = IDS[0];
        assert.isTrue(m.grab(id), 'grab 失敗');
        // 先找一處離其他小人最遠的路面點，讓放手時是空路
        const sp = emptySpot(m, id);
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

    suite.test('抓起放到沒有專屬對話的人旁 → meet；落地後兩人 talk、面對面、有台詞，之後都回 walk', () => {
        const [a, b] = freePair();
        const { m, head } = make(6);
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

    suite.test('抓起放到 opera（戲台）中央 → visit；進屋後 visible=false，過幾秒出來有台詞並回 walk', () => {
        const { m, head } = make(7);
        const id = IDS[1];
        const opera = ROADS.buildings.find((b) => b.id === 'opera')!;
        const cx = ((opera.rect[0] + opera.rect[2]) / 2) * W;
        const cy = ((opera.rect[1] + opera.rect[3]) / 2) * H;
        assert.isTrue(m.grab(id), 'grab 失敗');
        m.movePointer(cx, cy + head * 0.6);
        m.update(DT);
        assert.equals('visit', m.drop(id), 'opera 中央應 visit');
        run(m, 1.3);
        let v = view(m, id);
        assert.equals('inside', v.state);
        assert.equals(false, v.visible, '進屋後仍可見');
        let left = 0;
        while (view(m, id).state === 'inside' && left < 6 / DT) { m.update(DT); left++; }
        v = view(m, id);
        assert.isTrue(v.state !== 'inside', '6 秒內沒出來');
        assert.equals(true, v.visible, '出來後不可見');
        assert.isTrue(v.line !== null && FILE.visit.opera.some((r) => r.line.key === v.line!.key), '出來沒有戲台台詞');
        // 出來後先飛回路上（fly），落地後應為 walk（之後可能走到路口停下來 idle，不算錯）
        let flyLeft = 0;
        while (view(m, id).state === 'fly' && flyLeft < 2 / DT) { m.update(DT); flyLeft++; }
        assert.isTrue(['walk', 'idle'].includes(view(m, id).state), '出來後沒回 walk');
    });

    suite.test('meet 途中戳走另一方（落地前、落地後兩種時機）→ 10 秒內兩人都不卡在 talk／fly', () => {
        const [a, b] = freePair();
        for (const pokeAt of [0.1, 0.6]) {
            const { m, head } = make(8);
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

    suite.test('專屬對話：把 pairs 某一對（只帶這兩人）丟在一起 → talk；ids[0] 先說 a，約 1.5 秒後 ids[1] 接 b；散場後回 walk/idle', () => {
        const PAIR = FILE.pairs.find((p) => !p.rival)!;
        const [pa, pb] = PAIR.ids;
        const { m, head } = make(51, [pa, pb], { ...FILE, pairs: [PAIR] });
        // 故意讓 ids[1] 被抓起丟到 ids[0] 旁邊，確認開口順序仍是 ids[0] 先
        assert.equals('meet', dropNextTo(m, head, pb, pa));
        run(m, 0.45);
        const va = view(m, pa);
        const vb = view(m, pb);
        assert.equals('talk', va.state);
        assert.equals('talk', vb.state);
        assert.isTrue(va.line !== null && va.line.key === PAIR.a.key, `ids[0] 沒先說 a：${va.line?.zh}`);
        assert.equals(PAIR.emoteA, va.emote, 'ids[0] 表情不對');
        assert.equals(null, vb.line, 'ids[1] 不該太早接話');
        run(m, 1.2);
        assert.equals(null, view(m, pb).line, 'ids[1] 接話太早（不到 1.5 秒）');
        run(m, 0.6);
        const vb2 = view(m, pb);
        assert.isTrue(vb2.line !== null && vb2.line.key === PAIR.b.key, `ids[1] 沒接 b：${vb2.line?.zh}`);
        assert.equals(PAIR.emoteB, vb2.emote, 'ids[1] 表情不對');
        run(m, 4.5);
        assert.isTrue(['walk', 'idle'].includes(view(m, pa).state), 'ids[0] 散場沒回路上');
        assert.isTrue(['walk', 'idle'].includes(view(m, pb).state), 'ids[1] 散場沒回路上');
    });

    suite.test('鬥嘴勸和：rival 對話中 quarrel 是對方 id，mediate 回 true 後兩人說 mediate 的句子且 quarrel 變 null；非 rival 或沒在說話時 mediate 回 false', () => {
        const RIVAL = FILE.pairs.find((p) => p.rival)!;
        const [ra, rb] = RIVAL.ids;
        const { m, head } = make(41, [ra, rb], { ...FILE, pairs: [RIVAL] });
        assert.equals(false, m.mediate(ra), '還沒說話就勸和回了 true');
        assert.equals('meet', dropNextTo(m, head, ra, rb));
        run(m, 0.5);
        assert.equals(rb, view(m, ra).quarrel, 'a 的 quarrel 不是對方');
        assert.equals(ra, view(m, rb).quarrel, 'b 的 quarrel 不是對方');
        assert.equals(true, m.mediate(ra), '鬥嘴中勸和應回 true');
        const va = view(m, ra);
        const vb = view(m, rb);
        assert.equals(FILE.mediate.a.key, va.line?.key, 'a 沒說勸和的句子');
        assert.equals(FILE.mediate.b.key, vb.line?.key, 'b 沒說勸和的句子');
        assert.equals(null, va.quarrel, '勸和後 a 仍在鬥嘴');
        assert.equals(null, vb.quarrel, '勸和後 b 仍在鬥嘴');

        // 非 rival：說話中勸和也回 false
        const NORMAL = FILE.pairs.find((p) => !p.rival)!;
        const [na, nb] = NORMAL.ids;
        const { m: m2, head: h2 } = make(42, [na, nb], { ...FILE, pairs: [NORMAL] });
        assert.equals('meet', dropNextTo(m2, h2, na, nb));
        run(m2, 0.5);
        assert.equals(null, view(m2, na).quarrel, '非 rival 不該有 quarrel');
        assert.equals(false, m2.mediate(na), '非 rival 勸和應回 false');
    });

    suite.test('長時間亂操作 5 分鐘後放手再跑 15 秒：沒有 NaN、沒有人卡住', () => {
        for (const seed of [91, 92]) {
            const { m } = make(seed);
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
                if (i % 30 === 0) for (const v of m.views()) assert.isTrue(finite(v), `seed ${seed} 第 ${i} 幀 ${v.id} NaN`);
            }
            // 放手
            m.movePointer(0, 0);
            for (const id of IDS) m.drop(id);
            run(m, 15);
            // 這時可能剛好有人在相遇聊天，所以看接下來 12 秒內每個人都回到過路上
            const free = new Set<string>();
            for (let i = 0; i < 12 / DT; i++) {
                m.update(DT);
                for (const v of m.views()) if (v.state === 'walk' || v.state === 'idle') free.add(v.id);
            }
            for (const v of m.views()) {
                assert.isTrue(finite(v), `seed ${seed} 收尾 ${v.id} NaN`);
                assert.isTrue(free.has(v.id), `seed ${seed} ${v.id} 卡在 ${v.state}`);
            }
        }
    });

    suite.test('補位人選不靠亂數：同季同時段同區相同，換季／時段／區會換人', () => {
        const ids = FILE.cast.map((c) => ({ id: c.id }));
        const pick = (seed: string, pool = ids): string => cityFillerOrder(pool, seed).slice(0, ROADS.count).map((c) => c.id).join();
        const base = pick('3|2|market');
        assert.equals(base, pick('3|2|market'));
        assert.equals(base, pick('3|2|market', ids.slice().reverse()));
        for (const other of ['4|2|market', '3|3|market', '3|2|temple']) assert.isTrue(pick(other) !== base, other);
        assert.equals(ids.length, new Set(cityFillerOrder(ids, '3|2|market')).size);
        const src = (f: string): string => fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/life/cocos', f), 'utf8');
        const layer = src('LifeCityQHeadLayer.ts');
        const init = layer.slice(layer.indexOf('private init('), layer.indexOf('const crowd ='));
        assert.isTrue(init.includes('cityFillerOrder(pool, this.opts.fillSeed') && !init.includes('Math.random'));
        assert.isTrue(src('LifeCityMapPanel.ts').includes('fillSeed: `${layer.seasonSeq()}|${layer.slot()}|${district.zoneId}`'));
        assert.isTrue(src('LifeProtoScene.ts').includes('seasonSeq: () => this.absSeason(),'));
    });

    return suite;
}
