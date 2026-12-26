/**
 * LifeStoryTheater.test.ts — 四種小劇場由正式排程觸發（真的 LifeStoryHost，不用 debug 捷徑）
 */
import { asAdults } from './AdultFixture';
import { TestSuite, assert } from './TestRunner';
import { LifeStoryHost } from '../assets/scripts/ui/life/cocos/LifeStoryHost';
import type { StoryHostActor } from '../assets/scripts/ui/life/cocos/LifeStoryHost';
import { isShortOfMoney, localizedLine, StoryPerformance, theaterOf } from '../assets/scripts/ui/life/LifeStoryFlow';
import type { StoryTheater } from '../assets/scripts/ui/life/LifeStoryFlow';
import { emptyLifeStory, recordLifeStory, type LifeStoryState } from '../assets/scripts/core/life/LifeStorySave';
import type { LifeHappening } from '../assets/scripts/core/life/LifeHappening';
import type { StoryPlan } from '../assets/scripts/core/life/LifeStoryPlanner';
import { Graphics, Label, Node, UITransform } from 'cc';

/**
 * stub 沒有的 cc 方法：只補成 no-op。回傳還原函式，只刪掉這次新補的方法，
 * 避免汙染共用的 cc 替身（其他測試會因此失敗）。
 */
function patchStubNoops(): () => void {
    const added: Array<[Record<string, unknown>, string]> = [];
    const fill = (proto: unknown, name: string, fn: unknown): void => {
        const p = proto as Record<string, unknown>;
        if (typeof p[name] !== 'function') { p[name] = fn; added.push([p, name]); }
    };
    fill(UITransform.prototype, 'setAnchorPoint', function (): void { /* no-op */ });
    fill(Node.prototype, 'addChild', function (this: Node, c: Node): void {
        (this as unknown as { children: Node[] }).children.push(c);
        (c as unknown as { parent: Node }).parent = this;
    });
    fill(Node.prototype, 'setPosition', function (): void { /* no-op */ });
    fill(Node.prototype, 'destroy', function (): boolean { return true; });
    ['moveTo', 'lineTo', 'close', 'stroke', 'fill', 'circle', 'ellipse', 'rect', 'roundRect', 'arc', 'bezierCurveTo', 'quadraticCurveTo', 'clear'].forEach((m) => {
        fill(Graphics.prototype, m, function (): void { /* no-op */ });
    });
    fill(Label.prototype, 'updateRenderData', function (): void { /* no-op */ });
    return (): void => { for (const [p, n] of added) delete p[n]; };
}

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

interface Hit {
    state: LifeStoryState;
    event: LifeHappening;
    /** 這場小劇場從站定開始到收場的秒數 */
    sec: number;
    friendship: string[];
    host: LifeStoryHost;
    ended: boolean;
}

const IDS = ['1', '2', '3', '4'];
const DT = 0.25;

/** 跑正式排程直到演出指定的小劇場；skip＝一開演就按跳過（'skit'＝30 齣短劇） */
function runUntil(want: StoryTheater | 'skit', skip = false): Hit | null {
    const restoreStub = patchStubNoops();
    try {
        return runUntilBody(want, skip);
    } finally {
        restoreStub();
    }
}

function runUntilBody(want: StoryTheater | 'skit', skip: boolean): Hit | null {
    for (let seed = 1; seed <= 60; seed++) {
        const nodes: Record<string, Node> = {};
        IDS.forEach((i) => { const n = new Node('L' + i); Object.defineProperty(n, 'isValid', { value: true }); nodes['L' + i] = n; });
        let state = emptyLifeStory();
        const events: LifeHappening[] = [];
        const friendship: string[] = [];
        let sec = 0;
        let beganAt = -1;
        let endedAt = -1;
        const pk = (a: string, b: string): string => (a < b ? a + b : b + a);
        const aff: Record<string, number> = { [pk('G1', 'G3')]: 80, [pk('G2', 'G4')]: 80 };
        const host = new LifeStoryHost({
            tr: (_k, fb) => fb,
            actors: () => IDS.map((i): StoryHostActor => ({
                lifeId: 'L' + i, realId: 'G' + i, sceneId: Number(i) % 2 ? 'mkt_street' : 'mkt_teahouse', root: nodes['L' + i], busy: false, arrived: true,
                rawPersonality: i === '2' ? 'Playful' : 'Loyal', mood: 0, needs: { hunger: 80, sleep: 80, fun: 80, social: 10 },
            })),
            openScenes: () => ['mkt_street', 'mkt_teahouse', 'mkt_tavern', 'mkt_grocery', 'mkt_inn'],
            watching: () => true,
            interrupted: () => false,
            season: () => 1,
            slotSeq: () => 1,
            affinityOf: (a, b) => aff[pk(a, b)] ?? 0,
            applyFriendship: (id) => { friendship.push(id); },
            addMood: () => { /* 不測心情 */ },
            walkTo: () => true,
            bodyH: () => 100,
            headH: () => 20,
            rnd: mulberry32(seed),
            purseOf: () => 0,
            readStory: () => JSON.parse(JSON.stringify(state)) as LifeStoryState,
            recordStory: (h) => { state = recordLifeStory(state, h); events.push(h); },
            stage: {
                begin: () => { beganAt = sec; endedAt = -1; return { x: -100, y: -100, w: 200, h: 200 }; },
                react: () => { /* 畫面 */ },
                end: () => { endedAt = sec; },
            },
        });
        while (sec < 3600) {
            const before = events.length;
            host.tickStory(DT);
            sec += DT;
            if (host.isDrama() && skip) {
                // 短劇走 host.theater，沒有 perf
                const inner = host as unknown as { perf: { plan: StoryPlan } | null; theater: unknown };
                if (want === 'skit' && inner.theater) {
                    const applied = friendship.length;
                    host.skipStory();
                    const closed = !host.isDrama() && !inner.theater && endedAt === sec;
                    const settled = friendship.length;
                    host.skipStory();
                    host.tickStory(DT);
                    const once = settled > applied && friendship.length === settled;
                    return { state, event: events[events.length - 1], sec: sec - beganAt, friendship, host, ended: closed && once };
                }
                if (inner.perf && inner.perf.plan.input.kind === want) {
                    host.skipStory();
                    const ev = events[events.length - 1];
                    return { state, event: ev, sec: sec - beganAt, friendship, host, ended: endedAt >= 0 && !host.isDrama() && events.length === before + 1 };
                }
            }
            if (!skip && endedAt >= 0 && beganAt >= 0) {
                const ev = events[events.length - 1];
                if (ev && theaterOf(ev) === want) return { state, event: ev, sec: endedAt - beganAt, friendship, host, ended: !host.isDrama() };
                beganAt = -1;
                endedAt = -1;
            }
        }
    }
    return null;
}

function assertTheater(want: StoryTheater): Hit {
    const hit = runUntil(want);
    assert.isTrue(hit !== null, `正式排程沒演出 ${want}`);
    const h = hit as Hit;
    assert.isTrue(h.sec >= 9 && h.sec <= 12, `${want} 演出秒數 ${h.sec}`);
    assert.isTrue(h.ended, '演完要收場');
    const pair = [h.event.actorId, h.event.targetId as string].sort().join('|');
    assert.isTrue((h.state.pairs[pair] ?? []).some((e) => e.kind === h.event.kind), '存檔要有這件事');
    return h;
}

export function createLifeStoryTheaterSuite(): TestSuite {
    const suite = new TestSuite('LifeStoryTheater (四種小劇場)');

    suite.test('吵架：正式排程演出約 10 秒並記錄', () => { assertTheater('quarrel'); });
    suite.test('和好：正式排程演出約 10 秒並記錄', () => { assertTheater('reconcile'); });

    suite.test('借錢不還：手頭緊時由正式排程演出，存檔沿用現有台詞的規則 id，不動錢', () => {
        const h = assertTheater('borrow');
        const pair = [h.event.actorId, h.event.targetId as string].sort().join('|');
        assert.isTrue(h.state.pairs[pair].some((e) => e.kind === 'borrow' && e.ruleId === 'grudge_after_quarrel'), '讀信頁靠這個 id 找句子');
        assert.equals(undefined, h.event.effects.gold, '不移動任何錢');
        assert.isTrue(isShortOfMoney(0, []) && !isShortOfMoney(null, []) && !isShortOfMoney(500, []), '荷包條件');
        assert.isTrue(isShortOfMoney(500, [{ kind: 'shop', outcome: 'fail' }]), '剛亂花也算');
    });

    suite.test('一起喝醉：喝酒之後由正式排程演出並記兩人的事', () => {
        const h = assertTheater('drunk');
        assert.isTrue(h.event.causeId !== null, '前因是那次喝酒');
    });

    suite.test('短劇台詞：該語系空字串或缺欄位都顯示繁中', () => {
        const row = { 'zh-TW': '繁', 'zh-CN': '', en: '  ' };
        for (const locale of ['zh-CN', 'en', 'ja']) assert.equals('繁', localizedLine(row, locale));
        assert.equals('Hi', localizedLine({ 'zh-TW': '繁', en: 'Hi' }, 'en'));
    });
    suite.test('短劇按跳過：當下收場，好感只套一次', () => {
        const h = runUntil('skit', true);
        assert.isTrue(h !== null && h.ended, '短劇跳過要立刻收場且只結算一次');
    });
    suite.test('跳過：立刻收場，事情只結算一次', () => {
        const h = runUntil('quarrel', true);
        assert.isTrue(h !== null && h.ended, '跳過後要收場且結算一次');
        const perf = new StoryPerformance('small', { moveTo: null, targetMoveTo: null } as unknown as StoryPlan, 1);
        assert.equals(2, perf.skip().length);
        assert.equals(0, perf.skip().length, '收場後再按沒有動作');
    });

    return asAdults(suite);
}
