/**
 * AcademySeasonEventPool — 學府每季隨機事件池（ACADEMY_GROWTH_RULES.seasonEvent.pool）擴充驗收
 *
 * 驗：池子至少 12 則、每則 2 個選項（打斷彈窗只有 A／B 兩鈕）、每則有取捨（至少一個選項扣心情）、
 * 四語系文字鍵齊全、每則每個選項都能結算、同一入學種子抽出的事件可重現。
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import {
    createAcademySnapshot,
    resolveAcademyAction,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import {
    AcademyId,
    AcademyStateSnapshot,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';

const ADMISSION = {
    worldSeed: 'world-alpha',
    clanUuid: 'clan-001',
    childId: 'child-zhao',
    academyId: AcademyId.YINGCHUAN,
    admissionTurn: 48,
    initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
};

const LANGS: Record<string, Record<string, string>> = {
    'zh-TW': zhTW as Record<string, string>,
    'zh-CN': zhCN as Record<string, string>,
    en: en as Record<string, string>,
    ja: ja as Record<string, string>,
};

const NEW_EVENT_IDS = [
    'SE_RAIN_SCROLLS', 'SE_LOST_HORSE', 'SE_HERB_GARDEN', 'SE_NEW_STUDENT',
    'SE_STORY_HALL', 'SE_BROKEN_BRUSH', 'SE_OVERSLEPT', 'SE_MOON_POEM',
    'SE_BORROWED_ARMOR', 'SE_BLAMED_SEAL', 'SE_KITCHEN_HELP', 'SE_GHOST_STORY',
];

function pool() {
    return ACADEMY_GROWTH_RULES.seasonEvent.pool;
}

/** 造一個正在等季事件選擇的存檔快照（基礎屬性 10、心情 50，避免觸到上限） */
function pendingSnapshot(eventId: string): AcademyStateSnapshot {
    const snap = createAcademySnapshot(ADMISSION);
    snap.stats = { str: 10, lea: 10, int: 10, pol: 10, cha: 10 };
    snap.mood = 50;
    snap.pendingInterrupt = 'SEASON_EVENT';
    snap.interruptOptions = ['A', 'B'];
    snap.seasonEventPending = eventId;
    snap.seasonEventDoneIds = [];
    return snap;
}

export function createAcademySeasonEventPoolSuite(): TestSuite {
    const suite = new TestSuite('AcademySeasonEventPool (學府季事件池擴充)');

    suite.test('池子至少 12 則，id 不重複，權重皆為正數', () => {
        const ids = pool().map((e) => e.id);
        assert.greaterOrEqual(12, pool().length, `池子只有 ${pool().length} 則`);
        assert.equals(ids.length, new Set(ids).size, '季事件 id 重複');
        for (const e of pool()) assert.isTrue(e.weight > 0, `${e.id} 權重需為正數`);
        for (const id of NEW_EVENT_IDS) assert.isTrue(ids.indexOf(id) >= 0, `缺少新事件 ${id}`);
    });

    suite.test('選項：每則 2 個選項（A／B，打斷彈窗只有兩鈕），且兩個選項不可完全相同', () => {
        for (const e of pool()) {
            assert.equals(2, e.options.length, `${e.id} 選項數`);
            assert.equals('A', e.options[0].id, `${e.id} 第一選項 id`);
            assert.equals('B', e.options[1].id, `${e.id} 第二選項 id`);
            assert.isFalse(
                JSON.stringify(e.options[0].statDelta) === JSON.stringify(e.options[1].statDelta)
                    && e.options[0].moodDelta === e.options[1].moodDelta,
                `${e.id} 兩個選項結果相同，沒有取捨`,
            );
        }
    });

    suite.test('取捨：每則至少有一個選項扣心情，不是全部加分', () => {
        // 舊的 6 則是既有內容（全為加分），本次新增的 12 則都要有取捨
        for (const e of pool().filter((x) => NEW_EVENT_IDS.indexOf(x.id) >= 0)) {
            const hasCost = e.options.some((o) => o.moodDelta < 0);
            assert.isTrue(hasCost, `${e.id} 沒有任何扣心情的選項`);
        }
    });

    suite.test('四語系：每則的 title／a／b 文字鍵在 zh-TW、zh-CN、en、ja 皆存在且非空', () => {
        for (const e of pool()) {
            for (const field of ['title', 'a', 'b']) {
                const key = `ui.academy.flow.season.${e.id}.${field}`;
                for (const lang of Object.keys(LANGS)) {
                    const value = LANGS[lang][key];
                    assert.isTrue(typeof value === 'string' && value.length > 0, `${lang} 缺少 ${key}`);
                }
            }
        }
    });

    suite.test('結算：每則每個選項都能結算，心情與屬性依 delta 變動並寫入已完成清單', () => {
        for (const e of pool()) {
            for (const option of e.options) {
                const before = pendingSnapshot(e.id);
                const after = resolveAcademyAction(before, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: option.id });
                const label = `${e.id}/${option.id}`;
                assert.isTrue((after.seasonEventDoneIds ?? []).indexOf(e.id) >= 0, `${label} 未寫入已完成清單`);
                assert.equals(50 + option.moodDelta, after.mood, `${label} 心情結算`);
                for (const key of ['str', 'lea', 'int', 'pol', 'cha'] as const) {
                    const delta = option.statDelta[key] ?? 0;
                    assert.equals(10 + delta, after.stats[key], `${label} 屬性 ${key}`);
                }
                assert.equals(null, after.pendingInterrupt, `${label} 結算後應清掉打斷點`);
            }
        }
    });

    suite.test('抽取可重現：同一入學種子同一回合抽到的季事件一致；多個種子抽得到多種事件', () => {
        const drawFor = (childId: string): string | null => {
            const snap = createAcademySnapshot({ ...ADMISSION, childId });
            const out = resolveAcademyAction({ ...snap, currentTurn: 4 }, { actionType: 'REST' });
            return out.seasonEventPending ?? null;
        };
        const first = drawFor('child-repro');
        assert.equals(first, drawFor('child-repro'), '同種子結果不一致');
        assert.isTrue(first !== null, '第 5 回合應抽到季事件');
        const seen = new Set<string>();
        for (let i = 0; i < 60; i++) {
            const id = drawFor(`child-spread-${i}`);
            if (id) seen.add(id);
        }
        assert.greaterOrEqual(6, seen.size, `60 個種子只抽到 ${seen.size} 種事件`);
    });

    return suite;
}
