/**
 * AcademyHiddenEvent.test.ts — 隱藏事件判定（旗標預設關閉、資料驅動、純函式）測試。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    HIDDEN_EVENT_CONFIG,
    findHiddenEvents,
    isHiddenEventEnabled,
    listHiddenEventHints,
    matchesConditions,
    parseHiddenEventConfig,
    type HiddenEventConfig,
    type HiddenEventContext,
} from '../assets/scripts/core/systems/nurture/AcademyHiddenEvent';

const ON: HiddenEventConfig = { ...HIDDEN_EVENT_CONFIG, enabled: true };
const base = (o: Partial<HiddenEventContext> = {}): HiddenEventContext => ({
    origin: 'biological', stats: { str: 50, lea: 50, int: 50, pol: 50, cha: 50 }, round: 1, rivalLosses: 0, outingCount: 5, ...o,
});
const ids = (c: HiddenEventContext, seen: string[] = []): string[] => findHiddenEvents(c, seen, ON).map((e) => e.id);
const resDir = path.join(__dirname, '..', 'assets', 'resources');

export function createAcademyHiddenEventSuite(): TestSuite {
    const suite = new TestSuite('AcademyHiddenEvent (隱藏事件)');

    suite.test('預設旗標關閉：即使條件成立也回空', () => {
        assert.isTrue(!isHiddenEventEnabled());
        const ctx = base({ rivalLosses: 3, round: 20 });
        assert.equals(0, findHiddenEvents(ctx).length);
        assert.equals(0, listHiddenEventHints().length);
    });

    suite.test('資料檔有 5 則事件，語系四檔都有對應文案', () => {
        assert.equals(5, HIDDEN_EVENT_CONFIG.events.length);
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const part = JSON.parse(fs.readFileSync(path.join(resDir, 'i18n', 'parts', `ACADHIDDEN.${loc}.json`), 'utf8')) as Record<string, string>;
            for (const e of HIDDEN_EVENT_CONFIG.events) {
                for (const k of [e.nameKey, e.textKey, e.hintKey]) {
                    assert.isTrue(typeof part[k] === 'string' && part[k].length > 0, `${loc} 缺 ${k}`);
                    assert.isTrue(!/\bAI\b|系統|システム|\bsystem\b/i.test(part[k]), `${loc} ${k} 不得出現 AI／系統`);
                }
            }
        }
    });

    suite.test('孤兒＋魅力門檻＋回合：全部成立才觸發', () => {
        const stats = { str: 50, lea: 50, int: 50, pol: 50, cha: 80 };
        assert.isTrue(ids(base({ origin: 'orphan', stats, round: 8 })).includes('hid_orphan_street_smart'));
        assert.isTrue(!ids(base({ origin: 'orphan', stats, round: 7 })).includes('hid_orphan_street_smart'), '回合不足');
        assert.isTrue(!ids(base({ origin: 'orphan', stats: { ...stats, cha: 79 }, round: 8 })).includes('hid_orphan_street_smart'), '屬性差 1');
        assert.isTrue(!ids(base({ origin: 'reborn', stats, round: 8 })).includes('hid_orphan_street_smart'), '出身不符');
        assert.isTrue(!ids(base({ origin: undefined, stats, round: 8 })).includes('hid_orphan_street_smart'), '缺出身');
    });

    suite.test('轉世＋智力：門檻剛好觸發', () => {
        const stats = { str: 50, lea: 50, int: 90, pol: 50, cha: 50 };
        assert.isTrue(ids(base({ origin: 'reborn', stats, round: 12 })).includes('hid_reborn_old_soul'));
        assert.isTrue(!ids(base({ origin: 'reborn', stats, round: 11 })).includes('hid_reborn_old_soul'));
    });

    suite.test('勁敵連輸兩次', () => {
        assert.isTrue(ids(base({ rivalLosses: 2, round: 14 })).includes('hid_rival_triple_loss'));
        assert.isTrue(!ids(base({ rivalLosses: 1, round: 14 })).includes('hid_rival_triple_loss'));
    });

    suite.test('偏科：最高減最低達 60', () => {
        assert.isTrue(ids(base({ stats: { str: 90, lea: 50, int: 30, pol: 50, cha: 50 }, round: 10 })).includes('hid_lopsided_genius'));
        assert.isTrue(!ids(base({ stats: { str: 89, lea: 50, int: 30, pol: 50, cha: 50 }, round: 10 })).includes('hid_lopsided_genius'));
    });

    suite.test('從不外出：外出 0 次才算', () => {
        const stats = { str: 50, lea: 50, int: 70, pol: 50, cha: 50 };
        assert.isTrue(ids(base({ stats, round: 16, outingCount: 0 })).includes('hid_homebody_scholar'));
        assert.isTrue(!ids(base({ stats, round: 16, outingCount: 1 })).includes('hid_homebody_scholar'));
    });

    suite.test('已見過不再觸發；多則同時成立依 priority 排序', () => {
        const ctx = base({ rivalLosses: 2, round: 16, outingCount: 0, stats: { str: 90, lea: 50, int: 70, pol: 50, cha: 20 } });
        const all = ids(ctx);
        assert.equals(3, all.length);
        assert.equals('hid_rival_triple_loss', all[0]);
        assert.isTrue(!ids(ctx, ['hid_rival_triple_loss']).includes('hid_rival_triple_loss'));
        assert.equals(5, listHiddenEventHints([], ON).length);
        assert.equals(4, listHiddenEventHints(['hid_lopsided_genius'], ON).length);
    });

    suite.test('壞資料不炸：NaN、缺欄位直接不觸發', () => {
        assert.isTrue(!matchesConditions({ roundMin: 1 }, undefined as unknown as HiddenEventContext));
        assert.isTrue(!matchesConditions({ statMin: { int: 1 } }, base({ stats: { str: 1, lea: 1, int: NaN, pol: 1, cha: 1 } })));
        assert.isTrue(!matchesConditions({ rivalLossMin: 1 }, base({ rivalLosses: NaN })));
    });

    suite.test('設定驗證：重複 id、空條件、加成超限、未知屬性都丟錯', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(resDir, 'data', 'academy-hidden-events.json'), 'utf8')) as Record<string, unknown>;
        const clone = (): { events: Array<Record<string, unknown>> } => JSON.parse(JSON.stringify(raw));
        const throws = (f: () => void): boolean => { try { f(); return false; } catch { return true; } };
        const a = clone(); a.events[1].id = a.events[0].id;
        assert.isTrue(throws(() => parseHiddenEventConfig(a)), '重複 id');
        const b = clone(); b.events[0].conditions = {};
        assert.isTrue(throws(() => parseHiddenEventConfig(b)), '空條件');
        const c = clone(); c.events[0].statDelta = { str: 5 };
        assert.isTrue(throws(() => parseHiddenEventConfig(c)), '加成超限');
        const d = clone(); d.events[0].conditions = { statMin: { luck: 1 } };
        assert.isTrue(throws(() => parseHiddenEventConfig(d)), '未知屬性');
        assert.isTrue(!throws(() => parseHiddenEventConfig(clone())), '原檔合法');
    });

    return suite;
}
