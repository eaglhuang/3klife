/**
 * YingchuanMentorTraining — 教官訓練設定檔檢查（PROG-2-10496）。
 * 站位、好感與彩圈行為已移到 AcademyCoursePlacement.test.ts（PROG-2-11258）。
 *
 * Unity 對照：EditMode Test 驗 ScriptableObject 欄位。
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    YINGCHUAN_MENTOR_TRAINING,
    normalizeAcademyMentorTrainingConfig,
} from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

const CONFIG_PATH = path.resolve(__dirname, '../assets/resources/data/academy-mentor-training-config.json');

export function createYingchuanMentorTrainingSuite(): TestSuite {
    const suite = new TestSuite('YingchuanMentorTraining (學府教官訓練設定 PROG-2-10496)');

    suite.test('設定：JSON 通過 fail-fast 檢查；缺欄位丟錯', () => {
        const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as Record<string, unknown>;
        const cfg = normalizeAcademyMentorTrainingConfig(raw);
        assert.equals(75, cfg.presence.burstRatePct);
        assert.equals(40, cfg.train.bondGain);
        assert.equals(2, cfg.train.specialtyBondMultiplier);
        assert.equals(80, cfg.resonance.bondMin);
        assert.equals(165, cfg.resonance.bonusPct);
        assert.equals(YINGCHUAN_MENTOR_TRAINING.resonance.bondMin, cfg.resonance.bondMin);
        const broken = { ...raw } as Record<string, unknown>;
        delete broken.resonance;
        assert.throws(() => normalizeAcademyMentorTrainingConfig(broken));
        assert.throws(() => normalizeAcademyMentorTrainingConfig({ ...raw, schemaVersion: 2 }));
    });

    return suite;
}
