/** 自主生活小互動：資料完整、零台詞、挑人依交情與個性、三拍姿勢 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { createMotionState, tickChat, type MotionField, type MotionPerson } from '../assets/scripts/ui/life/LifeStreetMotion';
import { itemsAt, miniBeats, periodOfSlot, pickMini, dueHabit, habitIdentityOf, habitsOf, pickTimedMini, pickWorkMini, timedItemsAt, poseAt, weatherPoolOf, type MiniBeat, type MiniFile, type MiniItem } from '../assets/scripts/ui/life/LifeMiniModel';

const file = JSON.parse(fs.readFileSync('assets/resources/data/life-mini-interactions.json', 'utf8')) as MiniFile;
const OPS = ['in', 'fwd', 'ret', 'chase', 'leave', 'back', 'face', 'hop', 'hop2', 'squash', 'stretch', 'sway', 'spin', 'still', 'crouch', 'rise'];

export function createLifeMiniModelSuite(): TestSuite {
    const suite = new TestSuite('LifeMiniModel (小互動)');

    suite.test('40 則；動作合法、零台詞', () => {
        assert.equals(40, file.items.length);
        file.items.forEach((i: MiniItem) => {
            assert.isFalse('line' in i, i.id);
            const beats = i.beats.concat([i.reactions.greet, i.reactions.cheer, i.reactions.ignore], i.outcomes ? [i.outcomes.friend, i.outcomes.rival] : []);
            beats.forEach((b: MiniBeat) => b.a.concat(b.b).forEach((op: string) => assert.isTrue(OPS.indexOf(op) >= 0, `${i.id} ${op}`)));
        });
    });

    suite.test('時段對應', () => {
        assert.equals('morning', periodOfSlot(file, 1));
        assert.equals('noon', periodOfSlot(file, 4));
        assert.equals('evening', periodOfSlot(file, 7));
        assert.isTrue(itemsAt(file, 'mkt_street', 1).length > 0);
    });

    suite.test('挑人：個性對上優先；要好友的不給陌生人', () => {
        const items = file.items.filter((i: MiniItem) => i.id === 'mini_01' || i.id === 'mini_21');
        const people = [{ id: 'x', personality: 'Brave' as const }, { id: 'y', personality: 'Loyal' as const }];
        const pick = pickMini(items, people, () => 'stranger', () => 0);
        assert.equals('mini_01', pick!.item.id);
        assert.equals('y', pick!.a);
        assert.equals(null, pickMini(items.slice(1), people, () => 'stranger', () => 0));
    });

    suite.test('交情換結局；彈跳回原位、位移累積', () => {
        const item = file.items.find((i: MiniItem) => i.id === 'mini_03')!;
        assert.equals(item.outcomes!.rival, miniBeats(item, 'rival')[2]);
        assert.equals(item.beats[2], miniBeats(item, 'stranger')[2]);
        const beats = [{ a: ['fwd'], b: ['hop'], ia: '', ib: '' }];
        assert.equals(0.2, poseAt(beats, 'a', 0, 1).dx);
        assert.equals(0, poseAt(beats, 'b', 0, 1).dy);
        assert.isTrue(poseAt(beats, 'b', 0, 0.5).dy > 0.1);
        const held = [{ a: ['crouch'], b: ['still'], ia: '', ib: '' }, { a: ['hop'], b: ['still'], ia: '', ib: '' }];
        assert.equals(0.82, poseAt(held, 'a', 1, 1).sy);
    });

    suite.test('聊天挑人用交情分數取代最近；演小互動時聊天停住', () => {
        const field = { x0: 0, x1: 1000, y0: 0, y1: 100, viewL: 0, viewR: 1000, doors: [], bodyW: () => 50 } as unknown as MotionField;
        const person = (id: string, x: number) => ({ id, held: false, stopped: false, walker: { x, y: 45, tx: x, ty: 45, phase: 'idle', dir: 1 } });
        const people = [person('a', 100), person('b', 150), person('c', 600)] as unknown as MotionPerson[];
        const state = createMotionState();
        state.chatIn = 0;
        tickChat(state, field, people, 0.1, { blocked: false, walkSpeed: 100, rnd: () => 0, scoreOf: (x, y) => (x === 'a' && y === 'c' ? 9 : 0) });
        assert.equals('a|c', `${state.chat!.aId}|${state.chat!.bId}`);
        state.chat!.phase = 'talk';
        state.chat!.t = 0;
        tickChat(state, field, people, 5, { blocked: false, walkSpeed: 100, rnd: () => 0, hold: true });
        assert.equals(0, state.chat!.t);
    });

    const EMOTES = ['heart', 'anger', 'sweat', 'exclaim', 'question', 'music', 'starry', 'dizzy', 'fire', 'snicker', 'scroll'];

    suite.test('打工與天氣轉換完整：id、3 拍、合法動作與既有圖示、單雙人', () => {
        const work = ['tea', 'smi', 'pha', 'tav'].reduce((l: string[], k) => l.concat([1, 2, 3].map((n) => `job_${k}_${n}`)), []);
        assert.equals(work.join(), file.work.map((i) => i.id).join());
        const wx = ['rain', 'snow', 'sakura', 'maple', 'fog', 'thunder'].reduce((l: string[], k) => l.concat([1, 2, 3, 4].map((n) => `wx_${k}_${n}`)), []);
        assert.equals(wx.join(), file.weather.map((i) => i.id).join());
        assert.equals('60,90,120,60,90,60,120,90,90,120,60,90,90,120,60,90,60,90,120,90,45,60,90,60', file.weather.map((i) => i.cooldownSec).join());
        [...file.work, ...file.weather, ...file.daily].forEach((i) => {
            assert.equals(3, i.beats.length, i.id);
            i.beats.forEach((b) => {
                b.a.concat(b.b).forEach((op) => assert.isTrue(OPS.indexOf(op) >= 0, `${i.id} ${op}`));
                assert.isTrue(b.a.length > 0 && EMOTES.indexOf(b.ia) >= 0, i.id);
                if (i.actors === 2) assert.isTrue(b.b.length > 0 && EMOTES.indexOf(b.ib) >= 0, i.id);
                else assert.equals('', b.b.join() + b.ib, i.id);
            });
        });
    });

    suite.test('打工依店與結果挑一則；沒資料的店回 null', () => {
        const jobs = JSON.parse(fs.readFileSync('assets/resources/data/life-work-jobs.json', 'utf8')) as { jobs: Record<string, unknown> };
        file.work.forEach((i) => assert.isTrue(!!jobs.jobs[i.shop], i.id));
        assert.equals('job_smi_2', pickWorkMini(file.work, 'mkt_smithy', 'flop')!.id);
        assert.equals(null, pickWorkMini(file.work, 'mkt_grocery', 'ok'));
    });

    suite.test('天氣：池子跟著畫面粒子；冷卻節流；雙人要夠近且交情符合', () => {
        assert.equals('lightning', weatherPoolOf(['rain', 'lightning']));
        assert.equals('snow', weatherPoolOf(['snow']));
        assert.equals(null, weatherPoolOf([]));
        const people = [{ id: 'x', personality: 'Loyal' as const }, { id: 'y', personality: 'Loyal' as const }];
        const pick = (pool: 'rain' | 'maple', now: number, last: Record<string, number>, near = true, rel: 'stranger' | 'rival' = 'stranger') =>
            pickTimedMini(timedItemsAt(file, 'none', pool), people, () => rel, () => near, now, last, () => 0);
        const last: Record<string, number> = {};
        const seen: string[] = [];
        for (let p = pick('rain', 0, last); p; p = pick('rain', 0, last)) { last[p.item.id] = 0; seen.push(p.item.id); }
        assert.equals(4, seen.length);
        assert.equals(null, pick('rain', 59, last));
        assert.isTrue(['wx_rain_1', 'wx_rain_4'].indexOf(pick('rain', 60, last)!.item.id) >= 0);
        const onlyPair = { wx_maple_1: 0, wx_maple_3: 0, wx_maple_4: 0 };
        assert.equals(null, pick('maple', 1, onlyPair));
        assert.equals(null, pick('maple', 1, onlyPair, false, 'rival'));
        assert.equals('wx_maple_2', pick('maple', 1, onlyPair, true, 'rival')!.item.id);
    });

    suite.test('日常片段：沒接打工的 12 則；依店取、沒人不演、同一套冷卻', () => {
        const ids = ['boo', 'tai', 'inn', 'str'].reduce((l: string[], k) => l.concat([1, 2, 3].map((n) => `job_${k}_${n}`)), []);
        assert.equals(ids.join(), file.daily.map((i) => i.id).join());
        assert.equals('job_boo_1,job_boo_2,job_boo_3', timedItemsAt(file, 'mkt_bookshop', null).map((i) => i.id).join());
        assert.equals(7, timedItemsAt(file, 'mkt_street', 'rain').length);
        assert.equals(0, timedItemsAt(file, 'mkt_smithy', null).length);
        const items = timedItemsAt(file, 'mkt_inn', null);
        const one = [{ id: 'x', personality: 'Loyal' as const }];
        const pick = (people: typeof one, now: number, last: Record<string, number>) =>
            pickTimedMini(items, people, () => 'friend', () => true, now, last, () => 0);
        assert.equals(null, pick([], 0, {}));
        const last: Record<string, number> = { job_inn_1: 0, job_inn_2: 0 };
        assert.equals(null, pick(one, 89, last));
        assert.isTrue(!!pick(one, 90, last));
    });

    suite.test('習慣 30 個：id、間隔、略過狀況、合法動作、零台詞零圖示；四型對得到 20 個性', () => {
        assert.equals(Array.from({ length: 30 }, (_, n) => `hab_${n < 9 ? '0' : ''}${n + 1}`).join(), file.habits.map((h) => h.id).join());
        assert.equals('45,35,40,40,30,40,45,35,40,50,25,35,30,30,45,20,25,35,35,40,35,25,30,40,45,40,35,30,40,25', file.habits.map((h) => h.intervalSec).join());
        const names = Object.values(file.habitTypes).reduce((l: string[], n) => l.concat(n), []);
        assert.equals(20, new Set(names).size);
        names.forEach((n) => assert.isTrue(file.habits.some((h) => h.bind === n), n));
        file.habits.forEach((h) => {
            assert.isTrue(h.skip.length > 0, h.id);
            assert.equals(3, h.beats.length, h.id);
            h.beats.forEach((b) => {
                b.a.forEach((op) => assert.isTrue(OPS.indexOf(op) >= 0, `${h.id} ${op}`));
                assert.equals('', b.b.join() + b.ia + b.ib, h.id);
            });
        });
    });

    suite.test('習慣：身分判定；女性與學生只用五種動作', () => {
        const base = { id: 'x', personality: 'Brave' as const, age: 30 };
        assert.equals('lord', habitIdentityOf({ ...base, id: 'liu-bei' }, file.habitLords));
        assert.equals('elder', habitIdentityOf({ ...base, age: 60 }, file.habitLords));
        assert.equals('healer', habitIdentityOf({ ...base, skills: { decoction: 3 } }, file.habitLords));
        assert.equals('warrior', habitIdentityOf({ ...base, role: 'Combat' }, file.habitLords));
        assert.equals(null, habitIdentityOf(base, file.habitLords));
        ['a', 'b', 'c', 'd', 'e'].forEach((id) => (['Loyal', 'Brave', 'Wise', 'Playful'] as const).forEach((personality) => {
            habitsOf(file, { id, personality, female: true }).forEach((h) => h.beats.forEach((b) =>
                b.a.forEach((op) => assert.isTrue(['still', 'sway', 'squash', 'stretch', 'hop'].indexOf(op) >= 0, `${h.id} ${op}`))));
        }));
    });

    suite.test('習慣：照 intervalSec；略過狀況、旁人與地點不符就不做', () => {
        const of = (id: string) => file.habits.filter((h) => h.id === id);
        const run = (id: string, now: number, due: Record<string, number>, facts: string[] = [], spots: string[] = [], near = false) =>
            dueHabit(of(id), 'p', new Set(facts) as Set<never>, new Set(spots), near, now, due, () => 1);
        const due: Record<string, number> = {};
        assert.equals(null, run('hab_16', 0, due));
        assert.equals(null, run('hab_16', 19, due));
        assert.equals('hab_16', run('hab_16', 20, due)!.id);
        assert.equals(null, run('hab_16', 20, due, ['praying']));
        assert.equals(null, run('hab_19', 100, { 'p|hab_19': 0 }));
        assert.equals('hab_19', run('hab_19', 100, { 'p|hab_19': 0 }, [], [], true)!.id);
        assert.equals(null, run('hab_13', 100, { 'p|hab_13': 0 }));
        assert.equals('hab_13', run('hab_13', 100, { 'p|hab_13': 0 }, [], ['mkt_tavern'])!.id);
    });

    return suite;
}
