/**
 * AcademyJiangdongConfig — 江東督府學府資料完整性測試（資料格式同隆中，只驗資料與程式常數一致，不驗數值合理性）。
 * 數值一律標「建議值待 PM 校準」；開放狀態 open=false 時本學府仍不可入學（開放判斷不在本檔）。
 */
import { assert, TestSuite } from './TestRunner';
import jiangdongJson from '../assets/resources/data/academy-jiangdong-config.json';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';
import { AcademyId, ACADEMY_STAT_BIAS_PCT } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import {
    JIANGDONG_INSPECTION_TURNS,
    JIANGDONG_INSPECTION_WINDOW,
    JIANGDONG_INSPECTION_MATCHES,
    NavalFormation,
    WindDirection,
    evaluateJiangdongSynergy,
    jiangdongGraduationRewards,
    type JiangdongGimmickState,
} from '../assets/scripts/core/systems/nurture/JiangdongAcademy';
import { JIANGDONG_GIMMICK_TUNING } from '../assets/scripts/core/systems/nurture/JiangdongGimmick';

type Dict = Record<string, unknown>;

const STAT_KEYS = ['str', 'int', 'lea', 'pol', 'cha'];
const I18N_SETS: Record<string, Dict> = { 'zh-TW': zhTW as Dict, 'zh-CN': zhCN as Dict, en: en as Dict, ja: ja as Dict };

function asDict(v: unknown): Dict {
    return v && typeof v === 'object' ? (v as Dict) : {};
}

function asArray(v: unknown): Dict[] {
    return Array.isArray(v) ? (v as Dict[]) : [];
}

const cfg = asDict(jiangdongJson);
const gimmick = asDict(cfg.gimmick);
const formations = asArray(gimmick.formations);
const synergy = asArray(gimmick.synergy);
const inspection = asDict(gimmick.inspection);
const tuning = asDict(gimmick.tuning);
const outputs = asArray(cfg.graduationOutputs);
const seasonRefs = asArray(asDict(cfg.seasonEvents).refs);

function collectNameKeys(): string[] {
    const keys: string[] = [];
    for (const f of formations) keys.push(String(f.nameKey));
    for (const r of seasonRefs) keys.push(String(r.nameKey));
    return keys;
}

export function createAcademyJiangdongConfigSuite(): TestSuite {
    const suite = new TestSuite('AcademyJiangdongConfig (江東督府學府資料完整性)');

    suite.test('學府代號與未開放狀態正確（開放判斷不在本檔）', () => {
        assert.equals(AcademyId.JIANGDONG, cfg.academyId);
        assert.equals(false, cfg.open);
        assert.contains(String(cfg._note), '建議值待 PM 校準');
    });

    suite.test('課程：五維齊備，且與學府五維特化 ACADEMY_STAT_BIAS_PCT 一致', () => {
        assert.equals(JSON.stringify(STAT_KEYS), JSON.stringify(cfg.courses));
        const bias = asDict(cfg.statBias);
        const codeBias = ACADEMY_STAT_BIAS_PCT[AcademyId.JIANGDONG] as Record<string, number>;
        for (const k of STAT_KEYS) {
            assert.equals(codeBias[k] ?? 0, bias[k] ?? 0, `${k} 五維特化`);
        }
    });

    suite.test('三陣型與程式 NavalFormation 一致，且都有名稱 key', () => {
        const ids = formations.map((f) => String(f.id)).sort();
        assert.equals(JSON.stringify(Object.values(NavalFormation).slice().sort()), JSON.stringify(ids));
    });

    suite.test('天候匹配倍率與程式 evaluateJiangdongSynergy 一致，未列出組合為預設倍率', () => {
        const winds = Object.values(WindDirection);
        for (const row of synergy) {
            const got = evaluateJiangdongSynergy(row.formation as NavalFormation, row.wind as WindDirection);
            assert.equals(Math.round(got.multiplier * 100), row.multiplierPct, `${row.formation}/${row.wind} 倍率`);
            assert.equals(got.isPerfectMatch, row.isPerfectMatch, `${row.formation}/${row.wind} 完美匹配`);
            assert.equals(got.isFireStorm, row.isFireStorm, `${row.formation}/${row.wind} 風助火勢`);
        }
        for (const f of Object.values(NavalFormation)) {
            for (const w of winds) {
                const listed = synergy.some((r) => r.formation === f && r.wind === w);
                if (!listed) {
                    const got = evaluateJiangdongSynergy(f, w);
                    assert.equals(Math.round(got.multiplier * 100), gimmick.defaultMultiplierPct, `${f}/${w} 預設倍率`);
                }
            }
        }
    });

    suite.test('大閱兵回合、觀察窗口與門檻與程式一致', () => {
        assert.equals(JSON.stringify(JIANGDONG_INSPECTION_TURNS), JSON.stringify(inspection.turns));
        assert.equals(JIANGDONG_INSPECTION_WINDOW, inspection.window);
        assert.equals(JIANGDONG_INSPECTION_MATCHES, inspection.matchesRequired);
        assert.equals(JIANGDONG_GIMMICK_TUNING.inspectionLeaBonus, tuning.inspectionLeaBonus);
    });

    suite.test('三項戰法與特質產出與程式 jiangdongGraduationRewards 一致', () => {
        const ids = outputs.map((o) => String(o.id)).sort();
        const state = { inspectionGradeA: true, firelinkPoints: 3 } as unknown as JiangdongGimmickState;
        const produced = jiangdongGraduationRewards(85, 88, state).slice().sort();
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
            assert.isTrue(key.indexOf('ui.academy.jiangdong.') === 0, `key 前綴不對：${key}`);
            for (const [lang, dict] of Object.entries(I18N_SETS)) {
                const text = dict[key];
                assert.isTrue(typeof text === 'string' && text.length > 0, `${lang} 缺少 ${key}`);
            }
        }
    });

    return suite;
}
