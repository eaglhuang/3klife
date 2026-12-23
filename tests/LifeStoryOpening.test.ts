/**
 * LifeStoryOpening.test.ts — 進大街保底：60 秒內必有雙人互動、180 秒內必有一齣劇情（真的 LifeStoryHost，時間與隨機注入）
 */
import * as fs from 'fs';
import { TestSuite, assert } from './TestRunner';
import { LifeStoryHost } from '../assets/scripts/ui/life/cocos/LifeStoryHost';
import type { StoryHostActor } from '../assets/scripts/ui/life/cocos/LifeStoryHost';
import { isShowableLine } from '../assets/scripts/ui/life/LifeStoryFlow';
import { emptyLifeStory } from '../assets/scripts/core/life/LifeStorySave';
import { Graphics, Label, Node, Sprite, UITransform } from 'cc';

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
    ['clear', 'moveTo', 'lineTo', 'close', 'stroke', 'circle', 'roundRect', 'ellipse', 'arc', 'fill', 'rect'].forEach((m) => {
        fill(Graphics.prototype, m, function (): void { /* no-op */ });
    });
    fill(Label.prototype, 'updateRenderData', function (): void { /* no-op */ });
    if (Sprite.prototype) fill(Sprite.prototype, 'setSpriteFrame', function (): void { /* no-op */ });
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

const DT = 0.1;
const SLOT_SEC = 90;

interface Opts { seed: number; visit: boolean; onStageAtStart: number; locale: string }
interface Result { duoSec: number | null; dramaSec: number | null; says: string[]; escortDrama: boolean }

function simulate(o: Opts): Result {
    const restoreStub = patchStubNoops();
    try {
        return simulateBody(o);
    } finally {
        restoreStub();
    }
}

function simulateBody(o: Opts): Result {
    const table = JSON.parse(fs.readFileSync(`assets/resources/i18n/${o.locale}.json`, 'utf8')) as Record<string, string>;
    const ids = ['L1', 'L2', 'L3', 'L4'];
    const nodes: Record<string, Node> = {};
    ids.forEach((id) => { const n = new Node(id); Object.defineProperty(n, 'isValid', { value: true }); nodes[id] = n; });
    // 走進場的人要 3 秒才看得到
    const enterAt: Record<string, number> = {};
    ids.forEach((id, i) => { if (i < o.onStageAtStart) enterAt[id] = 0; });
    let sec = 0;
    let slot = 1;
    // 首訪：帶路 25 秒，接著尋找（沒有時限）
    const escorting = (): boolean => o.visit && sec < 25;
    const res: Result = { duoSec: null, dramaSec: null, says: [], escortDrama: false };
    let gathered = false;
    const actors = (): StoryHostActor[] => ids.map((id, i) => {
        const on = enterAt[id] !== undefined && sec >= enterAt[id];
        return {
            lifeId: id, realId: `G${i + 1}`, sceneId: 'mkt_street', root: nodes[id], busy: !on, arrived: on, onStage: on,
            rawPersonality: 'Loyal', mood: 0, needs: { hunger: 80, sleep: 80, fun: 80, social: 80 },
        };
    });
    const host = new LifeStoryHost({
        tr: (key, fb) => table[key] || fb,
        actors,
        openScenes: () => ['mkt_street', 'mkt_teahouse'],
        watching: () => !o.visit,
        openingState: () => ({ clear: true, escorting: escorting() }),
        bringOnStage: (count) => {
            ids.filter((id) => enterAt[id] === undefined).slice(0, count).forEach((id) => { enterAt[id] = sec + 3; });
        },
        interrupted: () => false,
        season: () => 1,
        slotSeq: () => slot,
        affinityOf: () => 0,
        applyFriendship: () => { /* 不需要 */ },
        addMood: () => { /* 不需要 */ },
        walkTo: () => true,
        bodyH: () => 100,
        headH: () => 40,
        rnd: mulberry32(o.seed),
        readStory: () => emptyLifeStory(),
        stage: {
            begin: (_a, _b, zoom) => {
                gathered = true;
                if (zoom !== false) {
                    if (res.dramaSec === null) res.dramaSec = sec;
                    if (escorting()) res.escortDrama = true;
                }
                return { x: 0, y: 0, w: 100, h: 100 };
            },
            react: (id) => {
                if (gathered && res.duoSec === null && id !== '') res.duoSec = sec;
                const bubbles = nodes[id].children.filter((c) => c.name === 'LifeStoryBubble');
                const last = bubbles[bubbles.length - 1];
                const label = last?.children[0]?.getComponent(Label);
                res.says.push(label ? label.string : '');
            },
            end: () => { gathered = false; },
        },
    });
    for (let i = 1; i <= 2000; i++) {
        sec = i * DT;
        slot = 1 + Math.floor(sec / SLOT_SEC);
        host.tickStory(DT);
    }
    host.dispose();
    return res;
}

export function createLifeStoryOpeningSuite(): TestSuite {
    const suite = new TestSuite('LifeStoryOpening (進大街保底互動與劇情)');

    const check = (visit: boolean, onStageAtStart: number, locale: string, seeds: number): void => {
        for (let seed = 1; seed <= seeds; seed++) {
            const r = simulate({ seed, visit, onStageAtStart, locale });
            const tag = `seed=${seed} visit=${visit} on=${onStageAtStart} ${locale}`;
            assert.isTrue(r.duoSec !== null && r.duoSec <= 60, `${tag} 雙人互動 ${r.duoSec}`);
            assert.isTrue(r.dramaSec !== null && r.dramaSec <= 180, `${tag} 劇情 ${r.dramaSec}`);
            assert.isTrue(!r.escortDrama, `${tag} 帶路中不帶近鏡頭`);
            assert.isTrue(r.says.length > 0, `${tag} 沒有泡泡`);
            r.says.forEach((t) => assert.isTrue(isShowableLine(t.replace(/\n/g, ''), ''), `${tag} 泡泡「${t}」`));
        }
    };

    suite.test('新存檔、一般進場：多組種子', () => check(false, 4, 'zh-TW', 20));
    suite.test('首訪帶路＋尋找中（一般排程凍結）照樣有', () => check(true, 4, 'zh-TW', 20));
    suite.test('大街沒人或只有一人：走進場', () => { check(true, 0, 'zh-TW', 6); check(false, 1, 'zh-TW', 6); });
    suite.test('四語泡泡都有字、不是 key', () => ['en', 'ja', 'zh-CN'].forEach((l) => check(true, 2, l, 4)));
    suite.test('空白與 key 樣子的字不顯示', () => {
        assert.isTrue(!isShowableLine('', 'a.b') && !isShowableLine('  ', 'a.b') && !isShowableLine('life.street.chat.0', 'x'));
        assert.isTrue(isShowableLine('Heard any news lately?', 'life.street.chat.2'));
    });

    return suite;
}
