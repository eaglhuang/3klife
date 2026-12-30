/**
 * AcademySeasonEventPool.test.ts — 學府季事件池資料驗證（PROG-2-11180）
 *
 * 1. 池子為聯集（PROG-2-11180 的 12 件＋#3598 補入且內容不重複的 6 件），總數不超過上限 42 件；數量一律讀池長度
 * 2. 事件 id 不重複、格式為 SE_ 開頭
 * 3. 每件欄位齊全、權重為正數、選項至少 2 個
 * 4. 選項 id 在同一事件內不重複，屬性 key 只用學府五維，數值為非負整數
 * 5. 文字不出現「AI」「系統」字樣
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_GROWTH_RULES, SeasonEventDef } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { ACADEMY_STAT_KEYS } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { ACADEMY_FLOW_FALLBACK_ZH_TW } from '../assets/scripts/ui/core/AcademyFlowView';
import zhTw from '../assets/resources/i18n/zh-TW.json';
import zhCn from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';

/** 池子總數上限（PM 裁定 12/12：由 18 提高到 30；12/12 使用者本人同意再提高到 42，容納 12 則賭注季事件） */
const POOL_SIZE_CAP = 42;
/** 秋季、冬季各 6 則（PM 裁定 12/12 新增）；池子沒有季節欄位，季節以事件 id 前綴區分 */
const SEASON_ADDED_IDS = [
    'SE_AUTUMN_KITE',
    'SE_AUTUMN_OSMANTHUS',
    'SE_AUTUMN_HARVEST_DUTY',
    'SE_AUTUMN_MOON_POEM',
    'SE_AUTUMN_LEAF_RAKE',
    'SE_AUTUMN_CRAB_FEAST',
    'SE_WINTER_SNOW_SHOVEL',
    'SE_WINTER_BRAZIER',
    'SE_WINTER_FROZEN_INK',
    'SE_WINTER_NEW_YEAR_DEBT',
    'SE_WINTER_HOT_POT',
    'SE_WINTER_ICE_SLIDE',
];
/** 賭注新事件（seasonbet）：AcademyFlowView 內建退回表尚未收錄（Flow 三檔不動） */
const GAMBLE_ADDED_IDS = [
    'SE_GAMBLE_DICE_SUPPER', 'SE_GAMBLE_WELL_WISH', 'SE_GAMBLE_CLIFF_HERB', 'SE_GAMBLE_POP_QUIZ',
    'SE_GAMBLE_NIGHT_WALL', 'SE_GAMBLE_CRICKET_BET', 'SE_GAMBLE_SPEECH', 'SE_GAMBLE_STRAY_PONY',
    'SE_GAMBLE_SECRET_DISH', 'SE_GAMBLE_BOOK_STALL', 'SE_GAMBLE_PLANK_BRIDGE', 'SE_GAMBLE_FORTUNE_STICK',
];
const ORIGINAL_IDS = [
    'SE_STUDY_CIRCLE',
    'SE_CHESS_MATCH',
    'SE_DRILL_FIELD',
    'SE_LAMP_NIGHT',
    'SE_MARKET_TRIP',
    'SE_ELDER_TALK',
];
const ADDED_IDS = [
    'SE_RAINY_BOOKHOUSE',
    'SE_HORSE_TRIAL',
    'SE_LOST_PURSE',
    'SE_DEBATE_HALL',
    'SE_LANTERN_FESTIVAL',
    'SE_HERB_SHOP',
];
// 取自 #3598、內容與上面 12 件不重複的補入件（每件至少一個選項扣心情，形成取捨）
const UNION_IDS = [
    'SE_NEW_STUDENT',
    'SE_BROKEN_BRUSH',
    'SE_OVERSLEPT',
    'SE_BLAMED_SEAL',
    'SE_KITCHEN_HELP',
    'SE_GHOST_STORY',
];
const FORBIDDEN_WORDS = ['AI', '系統'];

function pool(): SeasonEventDef[] {
    return ACADEMY_GROWTH_RULES.seasonEvent.pool;
}

export function createAcademySeasonEventPoolSuite(): TestSuite {
    const suite = new TestSuite('AcademySeasonEventPool (學府季事件池聯集 PROG-2-11180)');

    suite.test('池子是聯集：含原 6 件、第一批加深 6 件、補入 6 件、秋冬各 6 件，總數不超過上限 42 件', () => {
        const ids = pool().map((e) => e.id);
        const required = [...ORIGINAL_IDS, ...ADDED_IDS, ...UNION_IDS, ...SEASON_ADDED_IDS, ...GAMBLE_ADDED_IDS];
        for (const id of required) {
            assert.isTrue(ids.indexOf(id) >= 0, `缺少事件 ${id}`);
        }
        assert.equals(required.length, pool().length, `池子應恰為 ${required.length} 則，實際 ${pool().length}`);
        assert.isTrue(pool().length <= POOL_SIZE_CAP, `池子 ${pool().length} 則，超過上限 ${POOL_SIZE_CAP}`);
    });

    suite.test('秋冬新增件：心情變化在 -6 到 8 之間，屬性變化為 1 到 7 的整數（賭注選項成功值最多 7），選項至少 2 個', () => {
        const errors: string[] = [];
        for (const id of SEASON_ADDED_IDS) {
            const ev = pool().find((e) => e.id === id);
            if (!ev) {
                errors.push(`缺少 ${id}`);
                continue;
            }
            if (ev.options.length < 2) errors.push(`${id}: 選項少於 2`);
            for (const opt of ev.options) {
                if (opt.moodDelta < -6 || opt.moodDelta > 8) errors.push(`${id}/${opt.id}: moodDelta ${opt.moodDelta} 超出 -6～8`);
                for (const [key, value] of Object.entries(opt.statDelta)) {
                    if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 7) {
                        errors.push(`${id}/${opt.id}.${key}: ${value} 超出 1～7`);
                    }
                }
            }
        }
        assert.equals('', errors.join(';'));
    });

    suite.test('秋冬新增件四語系標題與選項都有字（內建繁中退回表尚未收錄，不在此檢查）', () => {
        const missing: string[] = [];
        const tables: Record<string, Readonly<Record<string, string>>> = {
            'zh-TW': zhTw, 'zh-CN': zhCn, en, ja,
        };
        for (const id of SEASON_ADDED_IDS) {
            for (const field of ['title', 'a', 'b']) {
                const key = `ui.academy.flow.season.${id}.${field}`;
                for (const [name, table] of Object.entries(tables)) {
                    if (!table[key]) missing.push(`${name}:${key}`);
                }
            }
        }
        assert.equals('', missing.join(','));
    });

    suite.test('補入件每件至少有一個選項扣心情（有取捨），且兩個選項結果不同', () => {
        for (const id of UNION_IDS) {
            const ev = pool().find((e) => e.id === id);
            assert.isTrue(!!ev, `缺少事件 ${id}`);
            if (!ev) continue;
            assert.isTrue(ev.options.some((o) => o.moodDelta < 0), `${id} 沒有任何扣心情的選項`);
            assert.isFalse(
                JSON.stringify(ev.options[0].statDelta) === JSON.stringify(ev.options[1].statDelta)
                    && ev.options[0].moodDelta === ev.options[1].moodDelta,
                `${id} 兩個選項結果相同`,
            );
        }
    });

    suite.test('事件 id 不重複，且皆為 SE_ 開頭', () => {
        const ids = pool().map((e) => e.id);
        assert.equals(ids.length, new Set(ids).size, '事件 id 有重複');
        const bad = ids.filter((id) => !/^SE_[A-Z_]+$/.test(id));
        assert.equals('', bad.join(','), '事件 id 格式不合法');
    });

    suite.test('每件事件欄位齊全、權重為正數、選項至少 2 個', () => {
        const errors: string[] = [];
        for (const ev of pool()) {
            if (typeof ev.title !== 'string' || ev.title.trim() === '') errors.push(`${ev.id}: title 缺漏`);
            if (typeof ev.weight !== 'number' || !Number.isFinite(ev.weight) || ev.weight <= 0) {
                errors.push(`${ev.id}: weight 非正數`);
            }
            if (!Array.isArray(ev.options) || ev.options.length < 2) errors.push(`${ev.id}: 選項少於 2`);
        }
        assert.equals('', errors.join(';'));
    });

    suite.test('選項 id 在事件內不重複，label 與 moodDelta 合法', () => {
        const errors: string[] = [];
        for (const ev of pool()) {
            const optionIds = ev.options.map((o) => o.id);
            if (new Set(optionIds).size !== optionIds.length) errors.push(`${ev.id}: 選項 id 重複`);
            for (const opt of ev.options) {
                if (typeof opt.label !== 'string' || opt.label.trim() === '') errors.push(`${ev.id}/${opt.id}: label 缺漏`);
                if (typeof opt.moodDelta !== 'number' || !Number.isInteger(opt.moodDelta)) {
                    errors.push(`${ev.id}/${opt.id}: moodDelta 非整數`);
                }
            }
        }
        assert.equals('', errors.join(';'));
    });

    suite.test('屬性 key 只用學府五維，數值為非負整數', () => {
        const errors: string[] = [];
        const allowed = new Set<string>(ACADEMY_STAT_KEYS);
        for (const ev of pool()) {
            for (const opt of ev.options) {
                for (const [key, value] of Object.entries(opt.statDelta)) {
                    if (!allowed.has(key)) errors.push(`${ev.id}/${opt.id}: 未知屬性 ${key}`);
                    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
                        errors.push(`${ev.id}/${opt.id}.${key}: 數值非非負整數`);
                    }
                }
            }
        }
        assert.equals('', errors.join(';'));
    });

    suite.test('文字不出現「AI」「系統」字樣', () => {
        const hits: string[] = [];
        for (const ev of pool()) {
            const texts = [ev.title, ...ev.options.map((o) => o.label)];
            for (const text of texts) {
                for (const word of FORBIDDEN_WORDS) {
                    if (text.indexOf(word) >= 0) hits.push(`${ev.id}: ${text}`);
                }
            }
        }
        assert.equals('', hits.join(';'));
    });

    suite.test('每件事件的標題與兩個選項，四語系與內建繁中退回表都有字', () => {
        const missing: string[] = [];
        const tables: Record<string, Readonly<Record<string, string>>> = {
            fallback: ACADEMY_FLOW_FALLBACK_ZH_TW, 'zh-TW': zhTw, 'zh-CN': zhCn, en, ja,
        };
        for (const ev of pool()) {
            for (const field of ['title', 'a', 'b']) {
                const key = `ui.academy.flow.season.${ev.id}.${field}`;
                for (const [name, table] of Object.entries(tables)) {
                    // 秋冬新增件尚未收錄於 AcademyFlowView 內建退回表（該檔為 Flow 三檔，本卡不動），跳過 fallback 檢查
                    if (name === 'fallback' && (SEASON_ADDED_IDS.indexOf(ev.id) >= 0 || GAMBLE_ADDED_IDS.indexOf(ev.id) >= 0)) continue;
                    if (!table[key]) missing.push(`${name}:${key}`);
                }
            }
        }
        assert.equals('', missing.join(','));
    });

    return suite;
}
