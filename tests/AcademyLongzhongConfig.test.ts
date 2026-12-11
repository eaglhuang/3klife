/**
 * AcademyLongzhongConfig — 隆中草廬學府資料完整性測試（資料格式同潁川，只驗資料與程式常數一致，不驗數值合理性）。
 * 數值一律標「建議值待 PM 校準」；開放狀態 open=false 時本學府仍不可入學（開放判斷不在本檔）。
 */
import { assert, TestSuite } from './TestRunner';
import longzhongJson from '../assets/resources/data/academy-longzhong-config.json';
import generalsJson from '../assets/resources/data/generals.json';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';
import { AcademyId, ACADEMY_STAT_BIAS_PCT } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import {
    EightGate,
    LONGZHONG_GATE_ORDER,
    LONGZHONG_INVENTIONS,
    evaluateLongzhongGate,
    longzhongGraduationRewards,
    createLongzhongState,
} from '../assets/scripts/core/systems/nurture/LongzhongAcademy';
import { LONGZHONG_GIMMICK_TUNING } from '../assets/scripts/core/systems/nurture/LongzhongGimmick';

type Dict = Record<string, unknown>;

const STAT_KEYS = ['str', 'int', 'lea', 'pol', 'cha'];
const I18N_SETS: Record<string, Dict> = { 'zh-TW': zhTW as Dict, 'zh-CN': zhCN as Dict, en: en as Dict, ja: ja as Dict };

function asDict(v: unknown): Dict {
    return v && typeof v === 'object' ? (v as Dict) : {};
}

function asArray(v: unknown): Dict[] {
    return Array.isArray(v) ? (v as Dict[]) : [];
}

const cfg = asDict(longzhongJson);
const gates = asDict(asDict(cfg.featureBonus).gates);
const inventions = asArray(cfg.inventions);
const mentors = asArray(cfg.mentors);
const seasonRefs = asArray(asDict(cfg.seasonEvents).refs);

function collectNameKeys(): string[] {
    const keys: string[] = [];
    for (const g of Object.keys(gates)) keys.push(String(asDict(gates[g]).nameKey));
    for (const inv of inventions) keys.push(String(inv.nameKey));
    for (const r of seasonRefs) keys.push(String(r.nameKey));
    keys.push(String(asDict(cfg.seasonEvents).seasonNameKey));
    for (const o of asArray(cfg.graduationOutputs)) {
        keys.push(String(o.conditionKey));
        if (o.nameKey !== undefined) keys.push(String(o.nameKey), String(o.descKey));
    }
    return keys;
}

export function createAcademyLongzhongConfigSuite(): TestSuite {
    const suite = new TestSuite('AcademyLongzhongConfig (隆中草廬學府資料完整性)');

    suite.test('學府代號與未開放狀態正確（開放判斷不在本檔）', () => {
        assert.equals(AcademyId.LONGZHONG, cfg.academyId);
        assert.equals(false, cfg.open);
        assert.contains(String(cfg._note), '建議值待 PM 校準');
    });

    suite.test('課程：五維齊備，且與學府五維特化 ACADEMY_STAT_BIAS_PCT 一致', () => {
        assert.equals(JSON.stringify(STAT_KEYS), JSON.stringify(cfg.courses));
        const bias = asDict(cfg.statBias);
        for (const k of STAT_KEYS) {
            assert.equals(ACADEMY_STAT_BIAS_PCT[AcademyId.LONGZHONG][k as 'str'] ?? 0, bias[k]);
        }
    });

    suite.test('八門羅盤順序與程式 LONGZHONG_GATE_ORDER 一致，且八門都有加成設定', () => {
        assert.equals(JSON.stringify(LONGZHONG_GATE_ORDER), JSON.stringify(asDict(cfg.featureBonus).compassOrder));
        assert.equals(LONGZHONG_GATE_ORDER.length, Object.keys(gates).length);
        for (const g of LONGZHONG_GATE_ORDER) assert.isTrue(gates[g] !== undefined, `缺少 ${g}`);
    });

    suite.test('每門的倍率、精力增減與部件掉落與程式 evaluateLongzhongGate 一致', () => {
        for (const g of LONGZHONG_GATE_ORDER) {
            const expected = evaluateLongzhongGate(g as EightGate);
            const got = asDict(gates[g]);
            assert.equals(Math.round(expected.multiplier * 100), got.multiplierPct, `${g} 倍率`);
            assert.equals(expected.extraEnergyCost, got.extraEnergyCost ?? 0, `${g} 精力`);
            assert.equals(expected.partDropMultiplier, got.partDropMultiplier ?? 1, `${g} 部件掉落`);
            assert.equals(expected.healsInjury, got.healsInjury ?? false, `${g} 治癒`);
            assert.equals(expected.avoidsNegativeEvents, got.avoidsNegativeEvents ?? false, `${g} 規避`);
        }
    });

    suite.test('每回合部件數與程式 LONGZHONG_GIMMICK_TUNING 一致', () => {
        assert.equals(LONGZHONG_GIMMICK_TUNING.partsPerTrain, asDict(cfg.featureBonus).partsPerTrain);
    });

    suite.test('三項發明的材料與獎勵與程式 LONGZHONG_INVENTIONS 一致', () => {
        assert.equals(LONGZHONG_INVENTIONS.length, inventions.length);
        for (const inv of LONGZHONG_INVENTIONS) {
            const got = inventions.find((x) => x.id === inv.id);
            assert.isTrue(got !== undefined, `缺少發明 ${inv.id}`);
            assert.equals(JSON.stringify(inv.cost), JSON.stringify(got!.cost));
            assert.equals(JSON.stringify(inv.rewards), JSON.stringify(got!.rewards));
        }
    });

    suite.test('結業產出戰法／特質 id 與程式 longzhongGraduationRewards 一致', () => {
        const outputs = asArray(cfg.graduationOutputs).map((o) => String(o.id)).sort();
        const allStats = { str: 90, int: 90, lea: 90, pol: 90, cha: 90 };
        const state = createLongzhongState();
        state.completedInventions = LONGZHONG_INVENTIONS.map((i) => i.id);
        const produced = longzhongGraduationRewards(allStats, state).slice().sort();
        assert.equals(JSON.stringify(produced), JSON.stringify(outputs));
    });

    suite.test('教官都能在 generals.json 找到，且專長為五維之一', () => {
        const generalIds = new Set((generalsJson as unknown as Dict[]).map((g) => String(g.id)));
        assert.isTrue(mentors.length > 0, '至少要有一位教官');
        for (const m of mentors) {
            assert.isTrue(generalIds.has(String(m.generalId)), `generals.json 找不到 ${m.generalId}`);
            assert.isTrue(STAT_KEYS.indexOf(String(m.specialty)) >= 0, `專長不合法：${m.specialty}`);
        }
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
            assert.isTrue(key.indexOf('ui.academy.longzhong.') === 0, `key 前綴不對：${key}`);
            for (const [lang, dict] of Object.entries(I18N_SETS)) {
                const text = dict[key];
                assert.isTrue(typeof text === 'string' && text.length > 0, `${lang} 缺少 ${key}`);
            }
        }
    });

    return suite;
}
