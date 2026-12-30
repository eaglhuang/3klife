/**
 * AcademyYouzhouConfig — 幽州演武學府資料完整性測試（資料格式同隆中，只驗資料與程式常數一致，不驗數值合理性）。
 * 數值一律標「建議值待 PM 校準」；開放狀態 open=false 時本學府仍不可入學（開放判斷不在本檔）。
 */
import { assert, TestSuite } from './TestRunner';
import youzhouJson from '../assets/resources/data/academy-youzhou-config.json';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';
import { AcademyId, ACADEMY_STAT_BIAS_PCT } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import {
    YOUZHOU_MALICE_MAX,
    YOUZHOU_SURGE_THRESHOLD,
    YOUZHOU_SURGE_TURNS,
    YOUZHOU_SURGE_MULTIPLIER,
    YOUZHOU_SURGE_ENERGY_COST,
    YOUZHOU_STRAIN_ENERGY_LINE,
    YOUZHOU_STRAIN_CHANCE_PERCENT,
    YOUZHOU_SKIRMISH_TURNS,
    YOUZHOU_DRILLS,
    YOUZHOU_TUNING,
    createYouzhouState,
    youzhouGraduationRewards,
} from '../assets/scripts/core/systems/nurture/YouzhouAcademy';
import { YOUZHOU_GIMMICK_TUNING } from '../assets/scripts/core/systems/nurture/YouzhouGimmick';

type Dict = Record<string, unknown>;

const STAT_KEYS = ['str', 'int', 'lea', 'pol', 'cha'];
const I18N_SETS: Record<string, Dict> = { 'zh-TW': zhTW as Dict, 'zh-CN': zhCN as Dict, en: en as Dict, ja: ja as Dict };

function asDict(v: unknown): Dict {
    return v && typeof v === 'object' ? (v as Dict) : {};
}

function asArray(v: unknown): Dict[] {
    return Array.isArray(v) ? (v as Dict[]) : [];
}

const cfg = asDict(youzhouJson);
const gimmick = asDict(cfg.gimmick);
const malice = asDict(gimmick.malice);
const drills = asDict(gimmick.drills);
const tuning = asDict(gimmick.tuning);
const outputs = asArray(cfg.graduationOutputs);
const seasonRefs = asArray(asDict(cfg.seasonEvents).refs);

function collectNameKeys(): string[] {
    const keys: string[] = [];
    for (const d of Object.keys(drills)) keys.push(String(asDict(drills[d]).nameKey));
    keys.push(String(asDict(gimmick.surge).nameKey));
    for (const r of seasonRefs) keys.push(String(r.nameKey));
    return keys;
}

export function createAcademyYouzhouConfigSuite(): TestSuite {
    const suite = new TestSuite('AcademyYouzhouConfig (幽州演武學府資料完整性)');

    suite.test('學府代號與未開放狀態正確（開放判斷不在本檔）', () => {
        assert.equals(AcademyId.YOUZHOU, cfg.academyId);
        assert.equals(false, cfg.open);
        assert.contains(String(cfg._note), '建議值待 PM 校準');
    });

    suite.test('課程：五維齊備，且與學府五維特化 ACADEMY_STAT_BIAS_PCT 一致', () => {
        assert.equals(JSON.stringify(STAT_KEYS), JSON.stringify(cfg.courses));
        const bias = asDict(cfg.statBias);
        const codeBias = ACADEMY_STAT_BIAS_PCT[AcademyId.YOUZHOU] as Record<string, number>;
        for (const k of STAT_KEYS) {
            assert.equals(codeBias[k] ?? 0, bias[k] ?? 0, `${k} 五維特化`);
        }
    });

    suite.test('煞氣計量與突破參數與程式 YouzhouAcademy 一致', () => {
        assert.equals(YOUZHOU_MALICE_MAX, malice.max);
        assert.equals(YOUZHOU_SURGE_THRESHOLD, malice.surgeThreshold);
        assert.equals(YOUZHOU_SURGE_TURNS, malice.surgeTurns);
        assert.equals(Math.round(YOUZHOU_SURGE_MULTIPLIER * 100), malice.surgeMultiplierPct);
        assert.equals(YOUZHOU_SURGE_ENERGY_COST, malice.surgeEnergyCost);
        assert.equals(YOUZHOU_STRAIN_ENERGY_LINE, malice.strainEnergyLine);
        assert.equals(YOUZHOU_STRAIN_CHANCE_PERCENT, malice.strainChancePct);
    });

    suite.test('常規操練與沙盤巡哨參數與程式 YOUZHOU_DRILLS 一致', () => {
        const regular = asDict(drills.regular);
        const recon = asDict(drills.recon);
        assert.equals(YOUZHOU_DRILLS.regular.energyCost, regular.energyCost);
        assert.equals(Math.round(YOUZHOU_DRILLS.regular.statMultiplier * 100), regular.statMultiplierPct);
        assert.equals(YOUZHOU_DRILLS.regular.maliceGain, regular.maliceGain);
        assert.equals(YOUZHOU_DRILLS.recon.energyCost, recon.energyCost);
        assert.equals(Math.round(YOUZHOU_DRILLS.recon.statMultiplier * 100), recon.statMultiplierPct);
        assert.equals(YOUZHOU_DRILLS.recon.maliceGain, recon.maliceGain);
    });

    suite.test('胡騎犯邊回合與程式 YOUZHOU_SKIRMISH_TURNS 一致，暫定數值與 YOUZHOU_TUNING 一致', () => {
        assert.equals(JSON.stringify(YOUZHOU_SKIRMISH_TURNS), JSON.stringify(gimmick.skirmishTurns));
        assert.equals(YOUZHOU_TUNING.skirmishFailEnergyLoss, tuning.skirmishFailEnergyLoss);
        assert.equals(YOUZHOU_TUNING.ambushLeaBonus, tuning.ambushLeaBonus);
        assert.isTrue(YOUZHOU_GIMMICK_TUNING.skirmishMinPct >= 0, '事件成功率下限不合法');
    });

    suite.test('三項戰法與特質產出與程式 youzhouGraduationRewards 一致', () => {
        const ids = outputs.map((o) => String(o.id)).sort();
        const state = { ...createYouzhouState(), completedSurges: 2, valorPoints: 2 };
        const produced = youzhouGraduationRewards(90, 90, state).slice().sort();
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
            assert.isTrue(key.indexOf('ui.academy.youzhou.') === 0, `key 前綴不對：${key}`);
            for (const [lang, dict] of Object.entries(I18N_SETS)) {
                const text = dict[key];
                assert.isTrue(typeof text === 'string' && text.length > 0, `${lang} 缺少 ${key}`);
            }
        }
    });

    return suite;
}
