/**
 * AcademyLuoyangConfig — 洛陽太學學府資料完整性測試（資料格式同隆中，只驗資料與程式常數一致，不驗數值合理性）。
 * 數值一律標「建議值待 PM 校準」；開放狀態 open=false 時本學府仍不可入學（開放判斷不在本檔）。
 * 注意：遺物借用回合原文為 12、24，程式現值為 18、27（對齊 12/10 學制裁定），本檔以程式為準並待 PM 校準。
 */
import { assert, TestSuite } from './TestRunner';
import luoyangJson from '../assets/resources/data/academy-luoyang-config.json';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';
import { AcademyId, ACADEMY_STAT_BIAS_PCT } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import {
    ClassicsBook,
    LUOYANG_LOWEST_RANK,
    LUOYANG_HIGHEST_RANK,
    LUOYANG_RANK_STEP,
    LUOYANG_RELIC_TURNS,
    LUOYANG_RELIC_MULTIPLIER,
    LUOYANG_IMPEACH_CHANCE_PERCENT,
    LUOYANG_TUNING,
    createLuoyangState,
    canPromoteLuoyang,
    promoteLuoyang,
    luoyangTrainingMultiplier,
    luoyangGraduationRewards,
} from '../assets/scripts/core/systems/nurture/LuoyangAcademy';
import { LUOYANG_GIMMICK_TUNING, LUOYANG_STAT_BOOK } from '../assets/scripts/core/systems/nurture/LuoyangGimmick';

type Dict = Record<string, unknown>;

const STAT_KEYS = ['str', 'int', 'lea', 'pol', 'cha'];
const I18N_SETS: Record<string, Dict> = { 'zh-TW': zhTW as Dict, 'zh-CN': zhCN as Dict, en: en as Dict, ja: ja as Dict };

function asDict(v: unknown): Dict {
    return v && typeof v === 'object' ? (v as Dict) : {};
}

function asArray(v: unknown): Dict[] {
    return Array.isArray(v) ? (v as Dict[]) : [];
}

const cfg = asDict(luoyangJson);
const gimmick = asDict(cfg.gimmick);
const classics = asArray(gimmick.classics);
const ranks = asArray(gimmick.ranks);
const rankRules = asDict(gimmick.rankRules);
const relic = asDict(gimmick.relic);
const tuning = asDict(gimmick.tuning);
const outputs = asArray(cfg.graduationOutputs);
const seasonRefs = asArray(asDict(cfg.seasonEvents).refs);

function collectNameKeys(): string[] {
    const keys: string[] = [];
    for (const c of classics) keys.push(String(c.nameKey));
    for (const r of ranks) keys.push(String(r.nameKey));
    for (const s of seasonRefs) keys.push(String(s.nameKey));
    return keys;
}

export function createAcademyLuoyangConfigSuite(): TestSuite {
    const suite = new TestSuite('AcademyLuoyangConfig (洛陽太學學府資料完整性)');

    suite.test('學府代號與未開放狀態正確（開放判斷不在本檔）', () => {
        assert.equals(AcademyId.LUOYANG, cfg.academyId);
        assert.equals(false, cfg.open);
        assert.contains(String(cfg._note), '建議值待 PM 校準');
    });

    suite.test('課程：五維齊備，且與學府五維特化 ACADEMY_STAT_BIAS_PCT 一致', () => {
        assert.equals(JSON.stringify(STAT_KEYS), JSON.stringify(cfg.courses));
        const bias = asDict(cfg.statBias);
        const codeBias = ACADEMY_STAT_BIAS_PCT[AcademyId.LUOYANG] as Record<string, number>;
        for (const k of STAT_KEYS) {
            assert.equals(codeBias[k] ?? 0, bias[k] ?? 0, `${k} 五維特化`);
        }
    });

    suite.test('五經與五維的對應與程式 LUOYANG_STAT_BOOK 一致，五經 id 都在 ClassicsBook 內', () => {
        const books = Object.values(ClassicsBook).slice().sort();
        assert.equals(JSON.stringify(books), JSON.stringify(classics.map((c) => String(c.id)).sort()));
        for (const c of classics) {
            assert.equals(LUOYANG_STAT_BOOK[c.statKey as 'int'], c.id, `${c.statKey} 對應五經`);
        }
    });

    suite.test('九品官聲序列與程式階級上下限與晉升步數一致', () => {
        const rankValues = ranks.map((r) => Number(r.rank));
        assert.equals(LUOYANG_LOWEST_RANK, rankRules.lowest);
        assert.equals(LUOYANG_HIGHEST_RANK, rankRules.highest);
        assert.equals(LUOYANG_RANK_STEP, rankRules.step);
        assert.equals(JSON.stringify([LUOYANG_LOWEST_RANK, 7, 5, 3, LUOYANG_HIGHEST_RANK]), JSON.stringify(rankValues));
    });

    suite.test('晉升門檻與程式 canPromoteLuoyang 一致', () => {
        const state = createLuoyangState();
        state.recommendationLetters = 1;
        state.classicsProgress = { YIJING: 40, SHANGSHU: 0, SHIJING: 0, LIZHI: 0, CHUNQIU: 0 };
        assert.isTrue(canPromoteLuoyang(state), '九品晉升門檻 40 應可晉升');
        const promoted = promoteLuoyang(state);
        assert.isTrue(promoted.success, '晉升應成功');
        assert.equals(LUOYANG_LOWEST_RANK - Number(rankRules.step), promoted.newRank);
        assert.equals(Number(rankRules.promoteProgressPerRank), 40);
    });

    suite.test('訓練乘區與程式 luoyangTrainingMultiplier 一致', () => {
        const pct = Number(rankRules.trainingBonusPerRankPct);
        for (const r of ranks) {
            const rank = Number(r.rank);
            const expected = Math.round((1 + ((10 - rank) * pct) / 100) * 100) / 100;
            assert.equals(expected, luoyangTrainingMultiplier(rank), `rank ${rank} 乘區`);
        }
    });

    suite.test('遺物回合、倍率與彈劾機率與程式一致，遺物 id 與 LUOYANG_GIMMICK_TUNING 一致', () => {
        assert.equals(JSON.stringify(LUOYANG_RELIC_TURNS), JSON.stringify(relic.turns));
        assert.equals(Math.round(LUOYANG_RELIC_MULTIPLIER * 100), relic.multiplierPct);
        assert.equals(LUOYANG_IMPEACH_CHANCE_PERCENT, gimmick.impeachChancePct);
        assert.equals(JSON.stringify(LUOYANG_GIMMICK_TUNING.relics), JSON.stringify(relic.ids));
    });

    suite.test('暫定數值與 LUOYANG_TUNING、LUOYANG_GIMMICK_TUNING 一致', () => {
        assert.equals(LUOYANG_TUNING.visitPrestigeCost, tuning.visitPrestigeCost);
        assert.equals(LUOYANG_GIMMICK_TUNING.progressPerTrain, tuning.progressPerTrain);
        assert.equals(LUOYANG_GIMMICK_TUNING.prestigePerTrain, tuning.prestigePerTrain);
        assert.equals(LUOYANG_GIMMICK_TUNING.shortcutPol, tuning.shortcutPol);
    });

    suite.test('三項戰法與特質產出與程式 luoyangGraduationRewards 一致', () => {
        const ids = outputs.map((o) => String(o.id)).sort();
        const state = createLuoyangState();
        state.officialRank = LUOYANG_HIGHEST_RANK;
        const produced = luoyangGraduationRewards(90, 88, state).slice().sort();
        assert.equals(JSON.stringify(produced), JSON.stringify(ids));
    });

    suite.test('季節事件引用有年份區間與事件 id', () => {
        const season = asDict(cfg.seasonEvents);
        const years = (season.years as number[]) ?? [];
        assert.equals(2, years.length);
        assert.isTrue(years[0] >= 1 && years[1] >= years[0], '年份區間不合法');
        assert.isTrue(seasonRefs.length > 0, '至少要引用一個季節事件');
        for (const r of seasonRefs) assert.isTrue(String(r.id).length > 0, '事件 id 為空');
    });

    suite.test('所有 nameKey 在四語系 i18n 都有譯文且不為空', () => {
        for (const key of collectNameKeys()) {
            assert.isTrue(key.indexOf('ui.academy.luoyang.') === 0, `key 前綴不對：${key}`);
            for (const [lang, dict] of Object.entries(I18N_SETS)) {
                const text = dict[key];
                assert.isTrue(typeof text === 'string' && text.length > 0, `${lang} 缺少 ${key}`);
            }
        }
    });

    return suite;
}
