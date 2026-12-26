/**
 * LifeStoryLetterE2E.test.ts — 武將自己過日子 → 讀信 端到端（正式流程，不用 debug 捷徑、不手塞存檔）
 *
 * 真的 LifeStoryHost（排程器 LifeStoryDirector → 規則引擎 → 演出 → commit → recordStory），
 * 結算寫進一份記憶體存檔（同 recordLifeStory），再用 buildThreads 讀信串。
 * cc 由測試用 stub 提供，節點只到「能演」的程度。
 */
import { asAdults } from './AdultFixture';
import { TestSuite, assert } from './TestRunner';
import { LifeStoryHost } from '../assets/scripts/ui/life/cocos/LifeStoryHost';
import type { StoryHostActor } from '../assets/scripts/ui/life/cocos/LifeStoryHost';
import { LIFE_STORY_LINES_ZH } from '../assets/scripts/ui/life/cocos/LifeStoryLinesZh';
import { LIFE_WHY_FALLBACK_ZH } from '../assets/scripts/ui/life/cocos/LifeWhyFallbackZh';
import { buildThreads, LifeChatReadMemory, type LifeChatLines, type LifeChatSource, type LifeChatThread } from '../assets/scripts/ui/life/LifeChatModel';
import { emptyLifeStory, recordLifeStory, type LifeStoryState } from '../assets/scripts/core/life/LifeStorySave';
import type { LifeHappening } from '../assets/scripts/core/life/LifeHappening';
import { Graphics, Label, Node, Sprite, UITransform } from 'cc';

/**
 * stub 沒有的 cc 方法：只補成 no-op（版面不在這次測試範圍）。
 * 回傳還原函式：只刪掉這次新補的方法，避免汙染共用的 cc 替身（其他測試會因此失敗）。
 */
function patchStubNoops(): () => void {
    const added: Array<[Record<string, unknown>, string]> = [];
    const fill = (proto: unknown, name: string, fn: unknown): void => {
        const p = proto as Record<string, unknown>;
        if (typeof p[name] !== 'function') { p[name] = fn; added.push([p, name]); }
    };
    fill(UITransform.prototype, 'setAnchorPoint', function (): void { /* no-op */ });
    fill(Node.prototype, 'addChild', function (this: Node, c: Node): void {
        const self = this as unknown as { children: Node[] };
        self.children.push(c);
        (c as unknown as { parent: Node }).parent = this;
    });
    fill(Node.prototype, 'setPosition', function (): void { /* no-op */ });
    fill(Node.prototype, 'destroy', function (): boolean { return true; });
    ['clear', 'moveTo', 'lineTo', 'close', 'stroke', 'circle', 'roundRect', 'ellipse', 'arc', 'fill', 'rect'].forEach((m) => {
        fill(Graphics.prototype, m, function (): void { /* no-op */ });
    });
    fill(Label.prototype, 'updateRenderData', function (): void { /* no-op */ });
    if (Sprite.prototype) fill(Sprite.prototype, 'setSpriteFrame', function (): void { /* no-op */ });
    return (): void => { for (const [p, n] of added) delete p[n]; };
}

const DT = 0.1;
const MAX_SEC = 3600;
const SEEDS = 40;

function mulberry32(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** 正式句庫（同 LifeProtoScene.letterLines 的中文後備；work 句不在這次測試範圍） */
const LINES: LifeChatLines = {
    has: (key) => !!(LIFE_STORY_LINES_ZH[key] ?? LIFE_WHY_FALLBACK_ZH[key]),
    line: (key) => LIFE_STORY_LINES_ZH[key] ?? LIFE_WHY_FALLBACK_ZH[key] ?? '',
};

interface SimResult {
    seed: number;
    firstLetterSec: number | null;
    kinds: string[];
    state: LifeStoryState;
    host: LifeStoryHost;
    pairFound: { a: string; b: string } | null;
    quarrelSec: number | null;
    reconcileSec: number | null;
    simSec: number;
}

/** 四位武將：生活 id（L*）與正式 id（G*）不同，順便檢查 id 對照 */
const ACTOR_IDS = [
    { lifeId: 'L1', realId: 'G1' },
    { lifeId: 'L2', realId: 'G2' },
    { lifeId: 'L3', realId: 'G3' },
    { lifeId: 'L4', realId: 'G4' },
];

function simulate(seed: number, stopWhenBoth: boolean): SimResult {
    const restoreStub = patchStubNoops();
    try {
        return simulateBody(seed, stopWhenBoth);
    } finally {
        restoreStub();
    }
}

function simulateBody(seed: number, stopWhenBoth: boolean): SimResult {
    const rnd = mulberry32(seed);
    let state: LifeStoryState = emptyLifeStory();
    const kinds: string[] = [];
    let quarrelSec: number | null = null;
    let reconcileSec: number | null = null;
    let simSec = 0;
    const pairKey = (a: string, b: string): string => (a < b ? a + '|' + b : b + '|' + a);
    // 開局既有的知己（好感 ≥ 70）：吵架鏈「吃醋」要第三人是當事人的知己，好感從 0 慢慢累積接不上
    const affinity: Record<string, number> = Object.create(null);
    affinity[pairKey('G1', 'G3')] = 80;
    affinity[pairKey('G2', 'G4')] = 80;
    const nodes: Record<string, Node> = {};
    // stub 的 Node 沒有 isValid；補上 true（真的 cc Node 本來就有）
    ACTOR_IDS.forEach((x) => {
        const n = new Node(x.lifeId);
        Object.defineProperty(n, 'isValid', { value: true });
        nodes[x.lifeId] = n;
    });
    const scenes: Record<string, string> = { L1: 'mkt_street', L2: 'mkt_teahouse', L3: 'mkt_street', L4: 'mkt_teahouse' };
    const actorsOf = (): StoryHostActor[] => ACTOR_IDS.map((x) => ({
        lifeId: x.lifeId, realId: x.realId, sceneId: scenes[x.lifeId], root: nodes[x.lifeId], busy: false, arrived: true,
        rawPersonality: 'Loyal', mood: 0, needs: { hunger: 80, sleep: 80, fun: 80, social: 80 },
    }));
    const host = new LifeStoryHost({
        tr: (_k, fb) => fb,
        actors: actorsOf,
        openScenes: () => ['mkt_street', 'mkt_teahouse', 'mkt_tavern', 'mkt_grocery', 'mkt_inn'],
        watching: () => true,
        interrupted: () => false,
        season: () => 1,
        slotSeq: () => 1,
        affinityOf: (a, b) => affinity[pairKey(a, b)] ?? 0,
        applyFriendship: (action, a, b) => {
            // 好感增減照 friendship-action-weights.json：life_auto_quarrel -2、life_auto_reconcile +2
            const d = action === 'life_auto_quarrel' ? -2 : action === 'life_auto_reconcile' ? 2 : 0;
            affinity[pairKey(a, b)] = (affinity[pairKey(a, b)] ?? 0) + d;
        },
        addMood: () => { /* 心情不在這次測試範圍 */ },
        walkTo: () => true,
        bodyH: () => 100,
        headH: () => 20,
        rnd,
        readStory: () => JSON.parse(JSON.stringify(state)) as LifeStoryState,
        recordStory: (h: LifeHappening) => {
            state = recordLifeStory(state, h);
            kinds.push(h.kind);
            if (h.kind === 'quarrel' && quarrelSec === null) quarrelSec = simSec;
            if (h.kind === 'reconcile' && reconcileSec === null) reconcileSec = simSec;
        },
    });
    let firstLetterSec: number | null = null;
    const source = (): LifeChatSource => ({
        story: () => JSON.parse(JSON.stringify(state)) as LifeStoryState,
        live: () => host.soloEvents(),
        requests: () => [],
    });
    while (simSec < MAX_SEC) {
        host.tickStory(DT);
        simSec += DT;
        if (firstLetterSec === null && buildThreads(source(), LINES).length > 0) firstLetterSec = simSec;
        if (stopWhenBoth && quarrelSec !== null && reconcileSec !== null) break;
    }
    // 找第一對吵過又和好的人（正式 id）
    let pairFound: { a: string; b: string } | null = null;
    Object.keys(state.pairs).forEach((k) => {
        if (pairFound) return;
        const evs = state.pairs[k];
        if (evs.some((e) => e.kind === 'quarrel') && evs.some((e) => e.kind === 'reconcile')) {
            const ids = k.split('|');
            pairFound = { a: ids[0], b: ids[1] };
        }
    });
    return { seed, firstLetterSec, kinds, state, host, pairFound, quarrelSec, reconcileSec, simSec };
}

export function createLifeStoryLetterE2ESuite(): TestSuite {
    const suite = new TestSuite('LifeStoryLetterE2E (武將過日子 → 讀信 端到端)');

    suite.test('正式排程跑出吵架與和好：讀信串非空、雙方有句子、紅點亮', () => {
        let hit: SimResult | null = null;
        for (let s = 1; s <= SEEDS && !hit; s++) {
            const r = simulate(s, true);
            if (r.quarrelSec !== null && r.reconcileSec !== null && r.pairFound) hit = r;
        }
        assert.isTrue(hit !== null, '1 小時內用 40 個種子都沒跑出吵架再和好');
        const r = hit as unknown as SimResult;
        const threads: LifeChatThread[] = buildThreads({
            story: () => r.state, live: () => r.host.soloEvents(), requests: () => [],
        }, LINES);
        assert.isTrue(threads.length > 0, '讀信串是空的');
        const total = threads.reduce((n, t) => n + t.bubbles.length, 0);
        assert.greaterOrEqual(1, total, '泡泡數量');
        const pair = r.pairFound;
        assert.isTrue(pair !== null, '存檔裡沒有同一對「吵架＋和好」');
        const p = pair as unknown as { a: string; b: string };
        const pt = threads.find((t) => t.generalId === p.a);
        assert.isTrue(!!pt, '吵架的一方沒有讀信串');
        const sp = new Set((pt as LifeChatThread).bubbles.filter((b) => b.otherId === p.b).map((b) => b.speakerId));
        assert.isTrue(sp.has(p.a) && sp.has(p.b), '對話裡雙方都要有句子');
        assert.isTrue((pt as LifeChatThread).bubbles.every((b) => b.text.length > 0), '泡泡文字不可空');
        const memory = new LifeChatReadMemory();
        const dotLit = threads.some((t) => memory.unread(t) > 0);
        assert.isTrue(dotLit, '紅點應亮');
        memory.markRead(pt as LifeChatThread);
        assert.isTrue(memory.unread(pt as LifeChatThread) === 0, '讀過後該串未讀歸零');
    });

    suite.test('新存檔：第一封（讀信串有內容）出現在幾秒（模擬 10 個種子）', () => {
        const times: number[] = [];
        for (let s = 1; s <= 10; s++) {
            const r = simulate(s, false);
            assert.isTrue(r.firstLetterSec !== null, `種子 ${s} 一小時內沒有任何讀信內容`);
            times.push(r.firstLetterSec as number);
        }
        times.sort((a, b) => a - b);
        assert.isTrue(times[0] > 0, '第一封時間異常');
        // 樣本數字只印出來看，不設死門檻
        console.log(`[LetterE2E] 第一封秒數 ${times.map((t) => t.toFixed(1)).join(', ')}`);
    });

    return asAdults(suite);
}
