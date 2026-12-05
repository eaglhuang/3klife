/**
 * ProwessScale — 實力層新刻度（資質×17 保底、資質×20 上限）與舊存檔遷移（PROG-2-10779）
 *
 * Unity 對照：EditMode Test 驗證曲線邊界與存檔升級的冪等性。
 */
import { assert, TestSuite } from './TestRunner';
import {
    PROWESS_SCALE_VERSION,
    migrateGeneralProwessScale,
    migrateProwessValue,
    prowessOnNewScale,
    talentBaseOf,
} from '../assets/scripts/core/systems/nurture/ProwessScale';
import { applyAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { migrateProwessScale120 } from '../assets/scripts/core/storage/PlayerSaveMigrations';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { graduate } from '../assets/scripts/core/systems/NurtureSystem';
import type { UnveilingGeneral } from '../assets/scripts/core/systems/Unveiling';

export function createProwessScaleSuite(): TestSuite {
    const suite = new TestSuite('ProwessScale (實力層新刻度 PROG-2-10779)');

    suite.test('新刻度：保底資質×17、上限資質×20，增益先夾 0..500', () => {
        assert.equals(1700, prowessOnNewScale(100, 0));
        assert.equals(1900, prowessOnNewScale(100, 200));
        assert.equals(2000, prowessOnNewScale(100, 400), '1700+400 超過上限 2000');
        assert.equals(2000, prowessOnNewScale(100, 800), '學府增益先夾 500，仍超過上限');
        assert.equals(1700, prowessOnNewScale(100, -50), '負增益夾成 0，落在保底');
    });

    suite.test('培育與學府同一公式（12/05 PM 裁定）：預設增益上限 500，結果仍夾在 資質×17..資質×20', () => {
        assert.equals(1800, prowessOnNewScale(100, 100));
        assert.equals(2000, prowessOnNewScale(100, 900), '增益先夾 500，1700+500 超過上限 2000');
        assert.equals(1700, prowessOnNewScale(100, 0));
    });

    suite.test('舊實力遷移：未達保底的舊值當增益；已在新刻度者只做上限夾限', () => {
        assert.equals(1600, migrateProwessValue(80, 300), '舊 300 < 1360，增益 300 → 1360+300 夾到 1600');
        assert.equals(1200, migrateProwessValue(60, 1500), '舊 1500 ≥ 1020，只夾上限 1200');
        assert.equals(880, migrateProwessValue(50, 880), '舊 880 ≥ 850 已在新刻度，不變');
    });

    suite.test('talentBaseOf 只認 dualLayerStats[key].base；沒有就回 undefined', () => {
        const general = { dualLayerStats: { str: { base: 77, current: 80 } } };
        assert.equals(77, talentBaseOf(general, 'str') ?? -1);
        assert.equals(true, talentBaseOf(general, 'int') === undefined);
        assert.equals(true, talentBaseOf({}, 'str') === undefined);
    });

    suite.test('migrateGeneralProwessScale 遷移層與頂層 prowess，記版本旗標，重跑不變（冪等）', () => {
        const record: Record<string, unknown> = {
            id: 'gen_a',
            dualLayerStats: { str: { base: 80, current: 80, prowess: 300 }, int: { base: 60, current: 60, prowess: 1500 } },
            prowess: { str: 300, int: 1500 },
        };
        migrateGeneralProwessScale(record);
        const once = JSON.stringify(record);
        assert.equals(PROWESS_SCALE_VERSION, record.prowessScaleVersion as number);
        assert.equals(1600, (record.dualLayerStats as Record<string, { prowess: number }>).str.prowess);
        assert.equals(1200, (record.dualLayerStats as Record<string, { prowess: number }>).int.prowess);
        assert.equals(1600, (record.prowess as Record<string, number>).str);
        migrateGeneralProwessScale(record);
        assert.equals(once, JSON.stringify(record), '已有版本旗標的紀錄再跑一次不變');
    });

    suite.test('存檔遷移涵蓋俘虜監獄內的武將紀錄；培育會話的 prowess 數字表不動', () => {
        const raw = {
            saveVersion: '1.1.0',
            roster: [],
            prison: { pending: [{ general: { id: 'p1', dualLayerStats: { str: { base: 80, prowess: 300 } } } }] },
            nurture: { sessions: [{ sessionId: 's1', prowess: { str: 300 } }] },
        };
        const migrated = migrateProwessScale120(raw as unknown as Record<string, unknown>) as unknown as {
            prison: { pending: { general: { dualLayerStats: { str: { prowess: number } } } }[] };
            nurture: { sessions: { prowess: { str: number } }[] };
        };
        assert.equals(1600, migrated.prison.pending[0].general.dualLayerStats.str.prowess, '監獄內武將的實力層要遷到新刻度');
        assert.equals(300, migrated.nurture.sessions[0].prowess.str, '培育會話的增益原值不動');
    });

    suite.test('學府結業：實力 = 夾在 [資質×17, 資質×20] 的資質×17＋增益（增益 = 結業值 − 入學初始值）', () => {
        const general = {
            id: 'child-b', name: '少主', str: 80, lea: 80, int: 80, pol: 80, cha: 80,
            dualLayerStats: {
                str: { base: 80, current: 80 }, lea: { base: 80, current: 80 }, int: { base: 80, current: 80 },
                pol: { base: 80, current: 80 }, cha: { base: 80, current: 80 },
            },
        } as unknown as GeneralConfig;
        const stats = { str: 300, lea: 80, int: 80, pol: 80, cha: 80 };
        const initialStats = { str: 80, lea: 80, int: 80, pol: 80, cha: 80 };
        const snapshot = {
            graduated: true, childId: 'child-b', stats, initialStats,
            learnedTactics: [], learnedTraits: [],
        } as unknown as AcademyStateSnapshot;
        const result = applyAcademyGraduation(general, snapshot);
        const layers = result.general.dualLayerStats as Record<string, { base: number; prowess: number }>;
        // str：增益 300−80=220，1360+220=1580，夾在 [1360,1600] 內
        assert.equals(1580, layers.str.prowess);
        // 其餘四項增益 0：落在保底 1360
        assert.equals(1360, layers.lea.prowess);
        assert.equals(80, layers.str.base, '資質 base 不動');
        assert.equals(PROWESS_SCALE_VERSION, result.general.prowessScaleVersion as number);
    });

    suite.test('學府結業：舊快照沒有 initialStats 時整個結業值當增益，仍套上限夾限', () => {
        const general = {
            id: 'child-c', str: 60, lea: 60, int: 60, pol: 60, cha: 60,
            dualLayerStats: { str: { base: 60, current: 60 }, lea: { base: 60, current: 60 }, int: { base: 60, current: 60 }, pol: { base: 60, current: 60 }, cha: { base: 60, current: 60 } },
        } as unknown as GeneralConfig;
        const snapshot = {
            graduated: true, childId: 'child-c',
            stats: { str: 500, lea: 60, int: 60, pol: 60, cha: 60 },
            learnedTactics: [], learnedTraits: [],
        } as unknown as AcademyStateSnapshot;
        const result = applyAcademyGraduation(general, snapshot);
        const layers = result.general.dualLayerStats as Record<string, { prowess: number }>;
        // 60×17=1020，增益 500 → 1520，上限 60×20=1200 → 1200
        assert.equals(1200, layers.str.prowess);
    });

    suite.test('學府結業：缺資質 base 的項目不寫入未換算增益（戰場 ÷17 會壓扁）；有 base 的項目照常換算', () => {
        const general = {
            id: 'child-d', str: 60, lea: 60, int: 60, pol: 60, cha: 60,
            dualLayerStats: { lea: { base: 60, current: 60 }, int: { base: 60, current: 60 }, pol: { base: 60, current: 60 }, cha: { base: 60, current: 60 } },
        } as unknown as GeneralConfig;
        const snapshot = {
            graduated: true, childId: 'child-d',
            stats: { str: 500, lea: 60, int: 60, pol: 60, cha: 60 },
            learnedTactics: [], learnedTraits: [],
        } as unknown as AcademyStateSnapshot;
        const result = applyAcademyGraduation(general, snapshot);
        const layers = result.general.dualLayerStats as Record<string, { prowess?: number } | undefined>;
        assert.equals(undefined, layers.str?.prowess, '缺 base 的 str 不寫實力層');
        assert.equals(60, (result.general as unknown as Record<string, number>).str, '缺 base 的頂層五維不被學府原始值（500）覆寫');
        // 無 initialStats 時增益＝整個結業值 60；60×17=1020＋60＝1080（≤ 上限 1200）
        assert.equals(1080, layers.lea?.prowess);
    });

    suite.test('培育結業：缺資質 base 的項目保留結業前實力值，不寫入未換算培育增益；有 base 的項目照常換算', () => {
        const child = {
            id: 'child-e', str: 60, lea: 60, int: 60, pol: 60, cha: 60,
            dualLayerStats: { lea: { base: 60, current: 60 }, int: { base: 60, current: 60 }, pol: { base: 60, current: 60 }, cha: { base: 60, current: 60 } },
            prowess: { str: 77 },
        } as unknown as UnveilingGeneral;
        const session = {
            sessionId: 's-e', childId: 'child-e', status: 'completed', auto: false,
            prowess: { str: 300, lea: 40, int: 40, pol: 40, cha: 40 },
            negativeFactors: [], tp: 0, totalTp: 0,
        } as unknown as Parameters<typeof graduate>[0];
        const result = graduate(session, child);
        const layers = result.general.dualLayerStats as Record<string, { prowess?: number } | undefined>;
        assert.equals(77, layers.str?.prowess, '缺 base 的 str 保留結業前值 77，不寫入培育增益 300');
        assert.equals(77, result.general.prowess?.str);
        // 60×17=1020＋增益 40＝1060（≤ 上限 1200）
        assert.equals(1060, layers.lea?.prowess);
    });

    return suite;
}
