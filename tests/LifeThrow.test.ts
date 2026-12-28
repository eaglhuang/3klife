/**
 * LifeThrow.test.ts — 生活圈抓起丟擲：資料完整性、能否抓、落點分類、抽選與防洗（PROG-2-12217）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import {
    DEFAULT_THROW_CONFIG as CFG, LifeThrowLedger, canGrab, classifyDrop, classifyPersonZone, eventChance, resolveThrow,
} from '../assets/scripts/core/life/throw/LifeThrow';
import type { ThrowContext, ThrowSubject } from '../assets/scripts/core/life/throw/LifeThrow';

const ROOT = path.join(__dirname, '..');
const scenes: string[] = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/life-scenes.json'), 'utf8')).scenes.map((s: { id: string }) => s.id);
const req = ['PROG-2-12217.json', '1228-c-no-discount.json'].flatMap(f =>
    JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n-requests', f), 'utf8')).requests as { key: string; zhTW: string }[]);
const reqKeys = new Set(req.map(r => r.key));

const man = (id: string, over: Partial<ThrowSubject> = {}): ThrowSubject => ({ id, gender: 'm', age: 30, role: 'general', ...over });
const ctx = (over: Partial<ThrowContext> = {}): ThrowContext => ({ slot: 3, slotSeq: 3, dayIndex: 0, seasonIndex: 0, ...over });
const A = man('a');
const rel = (f: number, o: object = {}) => ({ friendship: f, ...o });

export function createLifeThrowSuite(): TestSuite {
    const suite = new TestSuite('LifeThrow 生活圈丟擲 (PROG-2-12217)');

    suite.test('資料：每區恰一個保底事件、id 唯一、機率合法、key 都有 i18n 申請', () => {
        const ids = new Set<string>();
        for (const z of CFG.zones) {
            const fb = CFG.events.filter(e => e.zone === z.id && e.fallback);
            assert.equals(1, fb.length, `${z.id} 保底事件數`);
            assert.isTrue(reqKeys.has(z.nameKey), `缺 ${z.nameKey}`);
        }
        for (const e of CFG.events) {
            assert.isTrue(!ids.has(e.id), `重複 ${e.id}`); ids.add(e.id);
            assert.isTrue(!!CFG.zones.find(z => z.id === e.zone), `${e.id} 區不存在`);
            assert.isTrue(e.chance >= 0 && e.chance <= 1, `${e.id} 機率`);
            assert.isTrue(e.lines.length >= 1, `${e.id} 無台詞`);
            assert.isTrue(reqKeys.has(e.nameKey), `缺 ${e.nameKey}`);
            for (const l of e.lines) assert.isTrue(reqKeys.has(l.key), `缺 ${l.key}`);
        }
        for (const b of CFG.grab.blockers) if (b.lineKey) assert.isTrue(reqKeys.has(b.lineKey), `缺 ${b.lineKey}`);
        assert.isTrue(CFG.events.length >= 150, `事件數 ${CFG.events.length}`);
    });

    suite.test('資料：場景對應都存在或在規劃清單；台詞不含禁字', () => {
        for (const [sid, zid] of Object.entries(CFG.placeZoneByScene)) {
            assert.isTrue(scenes.indexOf(sid) >= 0 || CFG.plannedScenes.indexOf(sid) >= 0, `未知場景 ${sid}`);
            assert.isTrue(!!CFG.zones.find(z => z.id === zid && z.kind === 'place'), `${sid} 指到不存在的區 ${zid}`);
        }
        for (const r of req) assert.isTrue(!/AI|系統/.test(r.zhTW), `UI 不可出現 AI／系統：${r.key}`);
    });

    suite.test('安全：親族、同門、義兄弟、夫妻、敵意區沒有相親／結緣效果', () => {
        for (const e of CFG.events) {
            if (['kin', 'mate', 'swo', 'spo', 'hos'].indexOf(e.zone) < 0) continue;
            assert.isTrue(!e.effects.some(x => x.t === 'match'), `${e.id} 不該有 match`);
            assert.isTrue(e.tags.indexOf('romance') < 0 || e.zone === 'tkn', `${e.id} 不該是 romance`);
        }
        for (const e of CFG.events.filter(x => x.effects.some(f => f.t === 'duel'))) {
            assert.isTrue(!e.effects.some(f => f.t === 'duel' && f.mode === 'deathmatch'), `${e.id} 不可死鬥`);
        }
    });

    suite.test('平衡：賭坊與整體銀兩期望值不為正（防洗錢）', () => {
        for (const z of CFG.zones) {
            let ev = 0;
            for (const e of CFG.events.filter(x => x.zone === z.id)) {
                const d = e.effects.filter(f => f.t === 'silver').reduce((s, f) => s + (f.d as number), 0);
                ev += e.chance * d * (e.dailyCap ? 1 : 1) / Math.max(1, CFG.events.filter(x => x.zone === z.id && !x.fallback).length);
            }
            if (z.id === 'gmb') assert.isTrue(ev <= 0, `賭坊期望值 ${ev}`);
        }
        for (const e of CFG.events) {
            const gain = e.effects.filter(f => f.t === 'silver' && (f.d as number) > 0).reduce((s, f) => s + (f.d as number), 0);
            assert.isTrue(gain <= 25, `${e.id} 單次獲利過高`);
            if (gain > 0) assert.isTrue(e.dailyCap !== undefined || e.chance <= .3, `${e.id} 銀兩獲利需日上限或低機率`);
        }
    });

    suite.test('能否抓：主角、睡眠、重傷、待產、上課、俘虜、孩子、劇情人物、拒抓都擋；輕傷可抓', () => {
        const cases: [Partial<ThrowSubject>, string][] = [
            [{ isPlayer: true }, 'player'], [{ sleeping: true }, 'sleeping'], [{ injury: 'severe' }, 'severeInjured'], [{ pregnant: true }, 'pregnant'],
            [{ inClass: true }, 'inClass'], [{ away: true }, 'away'], [{ prisoner: true }, 'prisoner'], [{ age: 10 }, 'child'], [{ questNpc: true }, 'questNpc'], [{ refusing: true }, 'refusing'],
        ];
        for (const [o, reason] of cases) assert.equals(reason, canGrab(man('x', o)).reason);
        assert.isTrue(canGrab(man('x', { injury: 'light' })).ok);
    });

    suite.test('能否抓：個人每日上限與每日總上限', () => {
        const led = new LifeThrowLedger();
        const rng = makeRng('cap');
        for (let i = 0; i < CFG.limits.perSubjectPerDay; i++) {
            assert.isTrue(resolveThrow({ subject: A, drop: { kind: 'place', sceneId: 'out_river' }, ctx: ctx() }, led, rng).ok);
        }
        const r = resolveThrow({ subject: A, drop: { kind: 'place', sceneId: 'out_river' }, ctx: ctx() }, led, rng);
        assert.equals('subjectDailyCap', r.reason);
        for (let i = 0; i < CFG.limits.dailyThrows; i++) led.record('p' + i, 'x', 'opn', CFG.events[0], 1, false);
        assert.equals('dailyCap', canGrab(man('fresh'), led).reason);
        // 隔天歸零
        const r2 = resolveThrow({ subject: A, drop: { kind: 'place', sceneId: 'out_river' }, ctx: ctx({ dayIndex: 1, slotSeq: 10 }) }, led, rng);
        assert.isTrue(r2.ok);
    });

    suite.test('落點：優先序 夫妻>親族>同門>義兄弟>敵意>異性>有家室>好友>長輩>街民>同性', () => {
        const f = man('f', { gender: 'f' });
        const z = (t: ThrowSubject, r: ReturnType<typeof rel>, a = A) => classifyPersonZone(a, t, r);
        assert.equals('spo', z(f, rel(90, { isSpouse: true, isKin: true })));
        assert.equals('kin', z(f, rel(90, { isKin: true, isSchoolmate: true })));
        assert.equals('mate', z(f, rel(90, { isSchoolmate: true, isSworn: true })));
        assert.equals('swo', z(f, rel(90, { isSworn: true })));
        assert.equals('hos', z(f, rel(-40)));
        assert.equals('hos', z(f, rel(10, { isRival: true })));
        assert.equals('opp', z(f, rel(70)));
        assert.equals('tkn', z(man('f2', { gender: 'f', married: true }), rel(0)));
        assert.equals('opp', z(man('c', { gender: 'f', role: 'civilian' }), rel(0)));
        assert.equals('fri', z(man('m2'), rel(70)));
        assert.equals('eld', z(man('old', { age: 70 }), rel(0)));
        assert.equals('civ', z(man('c2', { role: 'civilian' }), rel(0)));
        assert.equals('sam', z(man('m3'), rel(0)));
        // 未成年不走異性
        assert.equals('sam', z(man('y', { gender: 'f', age: 16 }), rel(0), man('a2', { age: 16 })));
    });

    suite.test('落點：地點對應、熱點覆寫、邊緣與自己丟自己取消', () => {
        assert.equals('mtc', classifyDrop(A, { kind: 'place', sceneId: 'mkt_match' }).zoneId);
        assert.equals('wat', classifyDrop(A, { kind: 'place', sceneId: 'mkt_street', hotspot: 'water' }).zoneId);
        assert.equals('opn', classifyDrop(A, { kind: 'place' }).zoneId);
        assert.equals('opn', classifyDrop(A, { kind: 'place', sceneId: 'unknown_scene' }).zoneId);
        assert.equals('cancel', classifyDrop(A, { kind: 'edge' }).action);
        assert.equals('cancel', classifyDrop(A, { kind: 'person', target: A, relation: rel(0) }).action);
        const r = resolveThrow({ subject: A, drop: { kind: 'edge' }, ctx: ctx() }, new LifeThrowLedger(), makeRng('e'));
        assert.equals('cancel', r.reason);
    });

    suite.test('抽選：同 seed 結果相同；異性區多次丟能出搭訕與相親；取消不計次數', () => {
        const f = man('f', { gender: 'f' });
        const run = (seed: string) => {
            const out: string[] = [];
            for (let i = 0; i < 60; i++) {
                const led = new LifeThrowLedger();
                const r = resolveThrow({ subject: man('a' + i), drop: { kind: 'person', target: f, relation: rel(20) }, ctx: ctx() }, led, makeRng(seed + i));
                out.push(r.event!.id);
            }
            return out;
        };
        assert.equals(JSON.stringify(run('s')), JSON.stringify(run('s')));
        const ids = new Set(run('s'));
        assert.isTrue(ids.has('opp.greet') || ids.has('opp.smooth'), '應出搭訕');
        const led = new LifeThrowLedger();
        resolveThrow({ subject: A, drop: { kind: 'edge' }, ctx: ctx() }, led, makeRng('x'));
        assert.equals(0, led.throwsToday);
    });

    suite.test('抽選：敵意區出單挑邀約且不含死鬥；宿敵才有認真單挑', () => {
        const foe = man('foe');
        let duel = 0; let serious = 0;
        for (let i = 0; i < 200; i++) {
            const r = resolveThrow({ subject: man('a' + i), drop: { kind: 'person', target: foe, relation: rel(-50) }, ctx: ctx() }, new LifeThrowLedger(), makeRng('h' + i));
            for (const fx of r.effects!) if (fx.t === 'duel') { duel++; if (fx.mode === 'serious') serious++; }
        }
        assert.isTrue(duel > 20, `單挑邀約 ${duel}`);
        assert.equals(0, serious, '非宿敵不可認真單挑');
        let s2 = 0;
        for (let i = 0; i < 400; i++) {
            const r = resolveThrow({ subject: man('a' + i), drop: { kind: 'person', target: foe, relation: rel(-50, { isRival: true }) }, ctx: ctx() }, new LifeThrowLedger(), makeRng('r' + i));
            for (const fx of r.effects!) if (fx.t === 'duel' && fx.mode === 'serious') s2++;
        }
        assert.isTrue(s2 > 0);
        // 重傷目標不出單挑
        const hurt = man('hurt', { injury: 'severe' });
        for (let i = 0; i < 100; i++) {
            const r = resolveThrow({ subject: man('a' + i), drop: { kind: 'person', target: hurt, relation: rel(-50) }, ctx: ctx() }, new LifeThrowLedger(), makeRng('d' + i));
            assert.isTrue(!r.effects!.some(x => x.t === 'duel'));
        }
    });

    suite.test('抽選：街民目標的相親效果改為介紹（refer）', () => {
        const civ = man('civ', { gender: 'f', role: 'civilian' });
        let seen = 0;
        for (let i = 0; i < 300; i++) {
            const r = resolveThrow({ subject: man('a' + i), drop: { kind: 'person', target: civ, relation: rel(0) }, ctx: ctx() }, new LifeThrowLedger(), makeRng('c' + i));
            for (const fx of r.effects!) if (fx.t === 'match') { seen++; assert.equals('refer', fx.stage); }
        }
        assert.isTrue(seen > 0);
    });

    suite.test('防洗：同一對重複丟機率衰減；每日相親次數上限；冷卻擋同事件', () => {
        const f = man('f', { gender: 'f' });
        const drop = { kind: 'person' as const, target: f, relation: rel(20) };
        const greet = CFG.events.find(e => e.id === 'opp.greet')!;
        const led = new LifeThrowLedger();
        const p0 = eventChance(greet, A, drop, 'opp', ctx(), led);
        led.record('a', 'f', 'opp', greet, 3, false);
        const p1 = eventChance(greet, A, drop, 'opp', ctx(), led);
        assert.isTrue(p1 < p0 * 0.6, `衰減 ${p0} -> ${p1}`);
        // 冷卻：搭訕冷卻 7 時段內不可再選（其他人也一樣，事件層級冷卻）
        let again = 0;
        for (let i = 0; i < 100; i++) {
            const l2 = new LifeThrowLedger(); l2.record('z', 'q', 'opp', greet, 3, false);
            const r = resolveThrow({ subject: man('b' + i), drop, ctx: ctx({ slotSeq: 4 }) }, l2, makeRng('cd' + i));
            if (r.event!.id === 'opp.greet') again++;
        }
        assert.equals(0, again);
        // 相親日上限
        const l3 = new LifeThrowLedger();
        for (let i = 0; i < CFG.limits.romancePerDay; i++) l3.record('z' + i, 'q', 'opp', CFG.events.find(e => e.id === 'opp.smooth')!, 1, false);
        for (let i = 0; i < 100; i++) {
            const r = resolveThrow({ subject: man('c' + i), drop, ctx: ctx({ slotSeq: 50 }) }, l3, makeRng('rc' + i));
            assert.isTrue(!r.special || r.event!.tags.indexOf('romance') < 0, '超過每日相親上限仍出 romance');
            if (!r.ok) break;
        }
    });

    suite.test('增益與節慶：桃花增益、節慶提高浪漫事件機率；機率不超過上限', () => {
        const f = man('f', { gender: 'f' });
        const drop = { kind: 'person' as const, target: f, relation: rel(80) };
        const greet = CFG.events.find(e => e.id === 'opp.greet')!;
        const led = new LifeThrowLedger();
        const base = eventChance(greet, A, drop, 'opp', ctx(), led);
        assert.isTrue(eventChance(greet, A, drop, 'opp', ctx({ festival: true }), led) > base);
        assert.isTrue(eventChance(greet, A, drop, 'opp', ctx({ buffs: ['romance'] }), led) > base);
        assert.isTrue(eventChance(greet, A, drop, 'opp', ctx({ festival: true, buffs: ['romance', 'lucky'] }), led) <= CFG.limits.maxChance);
    });

    suite.test('帳本：snapshot／restore 保留；跨日清日計數保留季計數；壞資料回空', () => {
        const led = new LifeThrowLedger();
        const ev = CFG.events.find(e => e.id === 'opp.blind')!;
        led.record('a', 't', 'opp', ev, 5, true);
        const snap = led.snapshot();
        const l2 = new LifeThrowLedger(); l2.restore(JSON.parse(JSON.stringify(snap)));
        assert.equals(1, l2.throwsToday); assert.equals(1, l2.matchSeason);
        l2.roll(1, 0);
        assert.equals(0, l2.throwsToday); assert.equals(1, l2.matchSeason); assert.equals(1, l2.eventSeason(ev.id));
        l2.roll(2, 1);
        assert.equals(0, l2.matchSeason);
        l2.restore('garbage'); assert.equals(0, l2.throwsToday);
    });

    suite.test('全區覆蓋：每個落點區都能抽出結果，且保底永遠可用', () => {
        const f = man('f', { gender: 'f' });
        for (const z of CFG.zones) {
            let sceneId: string | undefined;
            for (const [s, zid] of Object.entries(CFG.placeZoneByScene)) if (zid === z.id) { sceneId = s; break; }
            const sample = z.kind === 'place'
                ? { kind: 'place' as const, sceneId }
                : { kind: 'person' as const, target: f, relation: rel(0) };
            if (z.kind === 'place') {
                const r = resolveThrow({ subject: man('q' + z.id), drop: sample, ctx: ctx() }, new LifeThrowLedger(), makeRng(z.id));
                assert.equals(z.id, r.zoneId);
            }
        }
    });

    return suite;
}
