/**
 * AcademyEventChain.test.ts — 學府跨季連鎖事件：JSON 結構與數值範圍、四語系文案齊全、
 * 依已觸發鏈段與季序回傳下一段。
 */
import { assert, TestSuite } from './TestRunner';
import chains from '../assets/resources/data/academy-event-chains.json';
import growthRules from '../assets/resources/data/academy-growth-rules.json';
import zhTW from '../assets/resources/i18n/parts/EVTCHAIN.zh-TW.json';
import zhCN from '../assets/resources/i18n/parts/EVTCHAIN.zh-CN.json';
import en from '../assets/resources/i18n/parts/EVTCHAIN.en.json';
import ja from '../assets/resources/i18n/parts/EVTCHAIN.ja.json';
import {
    availableAcademyChainEvents,
    nextAcademyChainEvent,
    type AcademyEventChainDef,
} from '../assets/scripts/core/systems/nurture/AcademyEventChain';

const CHAINS = chains.chains as unknown as readonly AcademyEventChainDef[];
const SEASONS_PER_YEAR = 4;
const LOCALES: Readonly<Record<string, Record<string, string>>> = { zhTW, zhCN, en, ja };

export function createAcademyEventChainSuite(): TestSuite {
    const suite = new TestSuite('AcademyEventChain (跨季連鎖事件)');

    suite.test('JSON 結構：9 條連鎖、每條 2～3 段，段 id 不重複，step 連號', () => {
        assert.equals(9, CHAINS.length);
        const ids = new Set<string>();
        for (const c of CHAINS) {
            assert.inRange(c.segments.length, 2, 3, `${c.id} 段數`);
            c.segments.forEach((s, i) => {
                assert.equals(i + 1, s.step, `${s.id} step`);
                assert.inRange(s.season, 0, 3, `${s.id} season`);
                assert.isTrue(i === 0 || (s.minSeasonGap ?? 0) >= 1, `${s.id} 需有 minSeasonGap`);
                assert.isTrue(!ids.has(s.id), `${s.id} 重複`);
                ids.add(s.id);
            });
        }
    });

    suite.test('新增三條連鎖（HERB／INK／LANTERN）各 3 段，段序與季序符合規則', () => {
        for (const id of ['HERB', 'INK', 'LANTERN']) {
            const c = CHAINS.find((x) => x.id === id);
            assert.isTrue(!!c, `${id} 要存在`);
            assert.equals(3, c!.segments.length, `${id} 段數`);
            assert.isTrue(c!.segments[0].minSeasonGap === undefined, `${id} 第 1 段無隔季`);
            for (let i = 1; i < 3; i++) assert.isTrue((c!.segments[i].minSeasonGap ?? 0) >= 1, `${c!.segments[i].id} 需隔季`);
        }
    });

    suite.test('連鎖前置條件只引用既有事件 id（季事件池 SE_* 或既有連鎖段）', () => {
        const pool = new Set((growthRules.seasonEvent.pool as { id: string }[]).map((e) => e.id));
        const segs = new Set(CHAINS.flatMap((c) => c.segments.map((s) => s.id)));
        for (const c of CHAINS) {
            for (const ref of c.prerequisiteEventIds ?? []) {
                assert.isTrue(pool.has(ref) || segs.has(ref), `${c.id} 前置 ${ref} 不存在`);
            }
        }
        const withPrereq = CHAINS.filter((c) => (c.prerequisiteEventIds ?? []).length > 0).map((c) => c.id);
        assert.equals('HERB,INK,LANTERN', ['HERB', 'INK', 'LANTERN'].filter((id) => withPrereq.indexOf(id) >= 0).join(','));
    });

    suite.test('數值範圍沿用季事件：五維加成 1～5 整數、心情 -6～8', () => {
        for (const c of CHAINS) for (const s of c.segments) {
            assert.equals(2, s.options.length, `${s.id} 選項數`);
            for (const o of s.options) {
                assert.inRange(o.moodDelta, -6, 8, `${s.id}.${o.id} mood`);
                for (const v of Object.values(o.statDelta)) {
                    assert.isTrue(Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5, `${s.id}.${o.id} stat`);
                }
            }
        }
    });

    suite.test('四語系文案 key 齊全且非空；en 不含中文佔位', () => {
        for (const c of CHAINS) for (const s of c.segments) {
            const keys = [s.titleKey, s.lineKey, ...s.options.map((o) => o.labelKey)];
            for (const [name, loc] of Object.entries(LOCALES)) {
                for (const k of keys) assert.isTrue(typeof loc[k] === 'string' && loc[k].length > 0, `${name} 缺 ${k}`);
            }
            for (const k of keys) assert.isFalse(/[\u3400-\u9fff]/.test(en[k as keyof typeof en]), `en 仍含中文 ${k}`);
        }
    });

    suite.test('沒有存檔記錄時只出現各連鎖第 1 段，且季節要符合（前置事件都已發生）', () => {
        const allPrereqs = CHAINS.flatMap((c) => c.prerequisiteEventIds ?? []);
        const firstSeasons = CHAINS.map((c) => c.segments[0].season);
        for (let s = 0; s < 4; s++) {
            const got = availableAcademyChainEvents([], s, allPrereqs).map((e) => e.chainId);
            const want = CHAINS.filter((c, i) => firstSeasons[i] === s).map((c) => c.id);
            assert.equals(want.join(','), got.join(','));
        }
    });

    suite.test('有前置事件的連鎖：前置未發生前整條不開頭，發生後同季才出現', () => {
        for (const chain of CHAINS.filter((c) => (c.prerequisiteEventIds ?? []).length > 0)) {
            const first = chain.segments[0];
            const sameSeason = first.season;
            assert.isTrue(!availableAcademyChainEvents([], sameSeason, []).some((e) => e.chainId === chain.id), `${chain.id} 前置未發生不該出`);
            assert.isTrue(!availableAcademyChainEvents([], sameSeason, ['SE_NOT_HAPPENED']).some((e) => e.chainId === chain.id), `${chain.id} 無關事件不該出`);
            const met = availableAcademyChainEvents([], sameSeason, chain.prerequisiteEventIds);
            assert.equals(first.id, met.find((e) => e.chainId === chain.id)!.id, `${chain.id} 前置發生後應開頭`);
        }
    });
    suite.test('續段不重查前置：前置條件只擋第 1 段，第 1 段已觸發後不論歷史傳什麼都能接下一段', () => {
        for (const chain of CHAINS.filter((c) => (c.prerequisiteEventIds ?? []).length > 0 && c.segments.length >= 2)) {
            const [seg0, seg1] = chain.segments;
            const gap = seg1.minSeasonGap ?? 1;
            let at = gap;
            while (at % SEASONS_PER_YEAR !== seg1.season) at++;
            const done = [{ segmentId: seg0.id, seasonIndex: 0 }];
            for (const history of [undefined, [], ['SE_NOT_HAPPENED']]) {
                const got = availableAcademyChainEvents(done, at, history).find((e) => e.chainId === chain.id);
                assert.equals(seg1.id, got?.id ?? '', `${chain.id} 續段應出現（歷史=${JSON.stringify(history)}）`);
            }
        }
    });

    suite.test('舊存檔沒有季事件歷史（undefined）：前置視為已滿足，連鎖第 1 段照常開頭', () => {
        for (const chain of CHAINS.filter((c) => (c.prerequisiteEventIds ?? []).length > 0)) {
            const first = chain.segments[0];
            const got = availableAcademyChainEvents([], first.season).find((e) => e.chainId === chain.id);
            assert.equals(first.id, got?.id ?? '', `${chain.id} 舊檔應能開頭`);
        }
    });

    suite.test('新局（歷史為空陣列）前置仍生效：沒發生就不開頭', () => {
        for (const chain of CHAINS.filter((c) => (c.prerequisiteEventIds ?? []).length > 0)) {
            const first = chain.segments[0];
            assert.isTrue(!availableAcademyChainEvents([], first.season, []).some((e) => e.chainId === chain.id), `${chain.id} 新局不該出`);
        }
    });

    suite.test('春天救貓、秋天貓帶同伴回來：第 2 段要等到秋季且隔足季數', () => {
        const done = [{ segmentId: 'CAT_1', seasonIndex: 0 }];
        assert.isTrue(!availableAcademyChainEvents(done, 1).some((e) => e.id === 'CAT_2'), '夏季不該出');
        assert.equals('CAT_2', availableAcademyChainEvents(done, 2).find((e) => e.chainId === 'CAT')!.id);
        // 次年秋季（季序 6）也能出
        assert.equals('CAT_2', availableAcademyChainEvents(done, 6).find((e) => e.chainId === 'CAT')!.id);
    });

    suite.test('隔不夠季數就不出：CAT_1 在季序 2 觸發，季序 2 不出 CAT_3，下一個冬季才出', () => {
        const done = [
            { segmentId: 'CAT_1', seasonIndex: 0 },
            { segmentId: 'CAT_2', seasonIndex: 2 },
        ];
        assert.isTrue(!availableAcademyChainEvents(done, 2).some((e) => e.id === 'CAT_3'));
        assert.equals('CAT_3', availableAcademyChainEvents(done, 3).find((e) => e.chainId === 'CAT')!.id);
    });

    suite.test('已觸發的段不重複、整條完成後不再出現；沒有前段就不出後段', () => {
        const all = CHAINS.find((c) => c.id === 'CAT')!.segments.map((s, i) => ({ segmentId: s.id, seasonIndex: i * 4 }));
        for (let s = 0; s < 12; s++) assert.isTrue(!availableAcademyChainEvents(all, s).some((e) => e.chainId === 'CAT'));
        for (let s = 0; s < 12; s++) assert.isTrue(!availableAcademyChainEvents([], s).some((e) => e.step > 1));
    });

    suite.test('nextAcademyChainEvent：無可出回 null；多條時取 JSON 順序第一條；未知 id 與壞季序不報錯', () => {
        assert.equals(null, nextAcademyChainEvent([], -1));
        assert.equals(null, nextAcademyChainEvent([], NaN));
        const spring = availableAcademyChainEvents([], 0);
        assert.isTrue(spring.length >= 2);
        assert.equals(spring[0].id, nextAcademyChainEvent([], 0)!.id);
        assert.equals(spring[0].id, nextAcademyChainEvent([{ segmentId: 'NOPE_9', seasonIndex: 0 }], 0)!.id);
    });

    return suite;
}
