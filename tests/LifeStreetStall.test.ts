/**
 * LifeStreetStall — 大街互動不可卡死：劇場自己不凍住自己、任何互動 15 秒內收尾、大街至少 5 人。
 * 用場景實際使用的類別／純函式長時間模擬。
 */
import * as fs from 'fs';
import { Node } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { canSkipSlot, canWatchStory, type SlotSkipState } from '../assets/scripts/ui/life/LifeSlotSkip';
import { LifeStoryHost } from '../assets/scripts/ui/life/cocos/LifeStoryHost';
import type { StoryHostActor } from '../assets/scripts/ui/life/cocos/LifeStoryHost';
import { emptyLifeStory } from '../assets/scripts/core/life/LifeStorySave';
import {
    INTERACTION_MAX_SEC, createMotionState, planStrolls, tickChat,
    type MotionField, type MotionPerson,
} from '../assets/scripts/ui/life/LifeStreetMotion';
import { createHabitState, tickHabit } from '../assets/scripts/ui/life/LifeStreetHabits';
import { createWalker, setWalkTarget, stepWalker } from '../assets/scripts/ui/life/LifeStreetModel';
import { canLeaveStreet, streetFillIds, STREET_FILL_PORTRAIT_TARGET } from '../assets/scripts/ui/life/StreetVisitorPool';

function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const TABLE = JSON.parse(fs.readFileSync('assets/resources/i18n/zh-TW.json', 'utf8')) as Record<string, string>;

const calm: SlotSkipState = {
    ready: true, storyOpen: false, shopGameOpen: false, practiceOpen: false, panelOpen: false,
    grabbing: false, encounterBusy: false, firstVisitActive: false, confirmOpen: false,
};

/** 模擬一條大街：劇場＋聊天＋生活感，和 LifeProtoScene.stepStreetMotion 同樣的呼叫順序 */
function run(seed: number, seconds: number, watch: (sec: number) => boolean) {
    const rnd = mulberry32(seed);
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const field: MotionField = { x0: 0, x1: 900, y0: 0, y1: 200, bodyW: () => 80, doors: [100, 450, 800], viewL: 0, viewR: 900 };
    const walkers = ids.map((_, i) => createWalker(60 + i * 180, 90));
    const motion = createMotionState();
    const habits = createHabitState();
    let sec = 0;
    let host!: LifeStoryHost;
    const state = (): SlotSkipState => ({ ...calm, panelOpen: !watch(sec), performing: host.isPerforming() });
    host = new LifeStoryHost({
        tr: (key: string, fallback: string) => TABLE[key] || fallback,
        actors: () => ids.map((id): StoryHostActor => ({
            lifeId: id, realId: id, sceneId: 'mkt_street', root: { isValid: true, getChildByName: () => null } as never,
            busy: false, onStage: true, arrived: true, rawPersonality: 'Loyal', mood: 0,
            needs: { hunger: 80, sleep: 80, fun: 80, social: 80 },
        })),
        openScenes: () => ['mkt_street'],
        watching: () => canWatchStory(state()),
        openingState: () => ({ clear: canWatchStory(state()), escorting: false }),
        interrupted: () => false,
        season: () => 1, slotSeq: () => Math.floor(sec / 90), affinityOf: () => 0,
        applyFriendship: () => undefined, addMood: () => undefined, walkTo: () => true,
        bodyH: () => 100, headH: () => 40, rnd, readStory: () => emptyLifeStory(),
        stage: { begin: () => ({ x: 0, y: 0, w: 100, h: 100 }), react: () => undefined, end: () => undefined },
    });
    // 劇場的圖示與泡泡不需要畫
    (host as unknown as { showIcon: () => void; say: () => void }).showIcon = () => undefined;
    (host as unknown as { say: () => void }).say = () => undefined;
    (host as unknown as { showAnger: () => void }).showAnger = () => undefined;
    (host as unknown as { floatAffinity: () => void }).floatAffinity = () => undefined;
    const res = { longestPerf: 0, longestChat: 0, longestStand: 0, performs: 0, quarrels: 0 };
    let perfFor = 0;
    let chatFor = 0;
    let lastKind = '';
    const stand = ids.map(() => 0);
    const dt = 0.1;
    for (let i = 0; i < seconds * 10; i++) {
        sec = i * dt;
        const people: MotionPerson[] = ids.map((id, k) => ({ id, walker: walkers[k], held: false }));
        const habit = tickHabit(habits, field, people, dt, { blocked: host.isPerforming(), rnd });
        void habit;
        const busy = habits.active?.id;
        const free = people.map((p) => (p.id === busy ? { ...p, held: true } : p));
        const step = tickChat(motion, field, free, dt, { blocked: host.isPerforming(), walkSpeed: 90, rnd });
        planStrolls(motion, field, free, dt, rnd);
        walkers.forEach((w, k) => {
            stepWalker(w, dt, {
                speed: step.speeds[ids[k]] ?? 90, idleMinSec: 1, idleMaxSec: 3, stationary: true,
                yard: { x: 0, y: 0, w: 900, h: 200 }, headH: 40, wanderPx: 0, seed: ids[k],
            });
            const resting = habits.active?.id === ids[k] && habits.active.kind !== 'browse';
            stand[k] = w.phase === 'idle' && !resting ? stand[k] + dt : 0;
            res.longestStand = Math.max(res.longestStand, stand[k]);
        });
        host.tickStory(dt);
        const perf = (host as unknown as { perf: { plan: { input: { kind: string } } } | null }).perf;
        if (host.isPerforming()) { if (perfFor === 0) res.performs++; perfFor += dt; } else perfFor = 0;
        const kind = perf ? perf.plan.input.kind : '';
        if (kind === 'quarrel' && lastKind !== 'quarrel') res.quarrels++;
        lastKind = kind;
        chatFor = motion.chat ? chatFor + dt : 0;
        res.longestPerf = Math.max(res.longestPerf, perfFor);
        res.longestChat = Math.max(res.longestChat, chatFor);
    }
    host.dispose();
    return res;
}

export function createLifeStreetStallSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetStall (大街不卡死)');

    suite.test('點泡泡插手：停住不超時，只換台詞；結算一次、好感動作不多不少', () => {
        const friendships: string[] = [];
        const said: string[] = [];
        const host = new LifeStoryHost({
            tr: (key: string, fallback: string) => TABLE[key] || fallback,
            actors: () => ['a', 'b'].map((id): StoryHostActor => ({
                lifeId: id, realId: id, sceneId: 'mkt_street', root: { isValid: true, getChildByName: () => null } as never,
                busy: false, onStage: true, arrived: true, rawPersonality: 'Loyal', mood: 0,
                needs: { hunger: 80, sleep: 80, fun: 80, social: 80 },
            })),
            openScenes: () => ['mkt_street'], watching: () => true, interrupted: () => false,
            season: () => 1, slotSeq: () => 1, affinityOf: () => 0,
            applyFriendship: (id) => { friendships.push(id); }, addMood: () => undefined, walkTo: () => true,
            bodyH: () => 100, headH: () => 40, rnd: mulberry32(3), readStory: () => emptyLifeStory(),
            lordLayer: () => ({ node: new Node('layer'), w: 390, h: 844, avoid: [] }),
        });
        const h = host as unknown as Record<string, unknown>;
        h.say = (_id: string, key: string) => { said.push(key); };
        h.showIcon = () => undefined;
        h.emote = () => undefined;
        // 整套一起跑時，前面的測試可能動過 Node.prototype；假面板自帶 destroy，這題不依賴別的測試的收尾
        h.buildLordPanel = () => {
            const panel = new Node('panel');
            Object.defineProperty(panel, 'destroy', { value: () => true, configurable: true });
            return panel;
        };
        const step = (sec: number) => { for (let i = 0; i < sec * 10; i++) host.tickStory(0.1); };
        assert.isTrue(host.fireDebugPair('reconcile'));
        step(2);
        host.openPeek();
        assert.isTrue(!!h.peek, '應開出插手三選一');
        step(5);
        assert.equals(0, friendships.length, '選之前停住，不結算');
        said.length = 0;
        host.resolvePeek('cheer');
        assert.equals('life.story.banter_rival.actor.0,life.story.banter_rival.target.0', said.join(','));
        step(7);
        assert.equals(1, friendships.length, '反應看完照原結果結算一次');
        assert.isFalse(host.isPerforming());
        host.dispose();
    });

    suite.test('劇場自己在演：跳過鈕收起，但仍算在看（否則永遠不推進）', () => {
        const s: SlotSkipState = { ...calm, performing: true };
        assert.isFalse(canSkipSlot(s));
        assert.isTrue(canWatchStory(s));
        assert.isFalse(canWatchStory({ ...s, panelOpen: true }));
    });

    suite.test('多種子 360 秒：互動都在 15 秒內、沒人站超過 20 秒、保底吵架仍出現', () => {
        for (let seed = 1; seed <= 12; seed++) {
            const r = run(seed, 360, () => true);
            assert.isTrue(r.longestPerf <= INTERACTION_MAX_SEC + 0.2, `seed ${seed} 劇場 ${r.longestPerf}`);
            assert.isTrue(r.longestChat <= INTERACTION_MAX_SEC + 0.2, `seed ${seed} 聊天 ${r.longestChat}`);
            assert.isTrue(r.longestStand <= 20, `seed ${seed} 站 ${r.longestStand}`);
            assert.isTrue(r.performs >= 2, `seed ${seed} 劇場次數 ${r.performs}`);
            assert.isTrue(r.quarrels >= 1, `seed ${seed} 吵架 ${r.quarrels}`);
        }
    });

    suite.test('演到一半開了別的頁：安全網照樣在 15 秒內收掉', () => {
        for (let seed = 1; seed <= 4; seed++) {
            const r = run(seed, 300, (sec) => sec % 40 < 9);
            assert.isTrue(r.longestPerf <= INTERACTION_MAX_SEC + 0.2, `seed ${seed} 劇場 ${r.longestPerf}`);
        }
    });

    suite.test('聊天走近永遠到不了：15 秒收尾', () => {
        const field: MotionField = { x0: 0, x1: 900, y0: 0, y1: 200, bodyW: () => 80, doors: [], viewL: 0, viewR: 900 };
        const people: MotionPerson[] = [0, 1].map((i) => ({ id: `p${i}`, walker: createWalker(100 + i * 500, 90), held: false }));
        const state = createMotionState();
        let ended = -1;
        for (let i = 0; i < 300 && ended < 0; i++) {
            const step = tickChat(state, field, people, 0.1, { blocked: false, walkSpeed: 90, rnd: mulberry32(1) });
            if (step.events.some((e) => e.kind === 'end')) ended = i * 0.1;
            else if (state.chat) people.forEach((p) => { if (p.walker.phase !== 'walk') setWalkTarget(p.walker, p.walker.x + 50, p.walker.y); });
        }
        assert.isTrue(ended > 0 && ended <= 6 + INTERACTION_MAX_SEC + 0.2, `${ended}`);
    });

    suite.test('大街至少 5 人：沒全身圖的不算人數；劇情不把人帶到不足 5', () => {
        const ids = ['n1', 'n2', 'a', 'b', 'c', 'd', 'e'];
        const add = streetFillIds(ids, (id) => (id[0] === 'n' || id === 'a' || id === 'b' ? 'mkt_street' : 'mkt_grocery'),
            (id) => id[0] !== 'n', 'mkt_street', STREET_FILL_PORTRAIT_TARGET);
        assert.equals('c,d,e', add.join(','));
        assert.isFalse(canLeaveStreet(STREET_FILL_PORTRAIT_TARGET, STREET_FILL_PORTRAIT_TARGET));
        assert.isTrue(canLeaveStreet(STREET_FILL_PORTRAIT_TARGET + 1, STREET_FILL_PORTRAIT_TARGET));
        const scene = fs.readFileSync('assets/scripts/ui/life/cocos/LifeProtoScene.ts', 'utf8');
        assert.contains(scene, 'canLeaveStreet(onStreet, target)');
        assert.contains(scene, 'canWatchStory(this.slotSkipState(true))');
    });

    return suite;
}
