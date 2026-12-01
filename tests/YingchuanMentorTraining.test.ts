/**
 * YingchuanMentorTraining — 潁川書院教官現身、訓練累積好感、師承共鳴（PROG-2-10496，版 B 純邏輯）
 *
 * Unity 對照：EditMode Test 直接驅動 Gimmick Strategy 與 Engine，不開場景。
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId, AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import {
    YINGCHUAN_GIMMICK,
    YINGCHUAN_MENTOR_CATALOG,
    YINGCHUAN_MENTOR_TRAINING,
    assignYingchuanMentors,
    normalizeAcademyMentorTrainingConfig,
    yingchuanStateOf,
} from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

const G = YINGCHUAN_GIMMICK;
const CONFIG_PATH = path.resolve(__dirname, '../assets/resources/data/academy-mentor-training-config.json');

function admission(worldSeed: string) {
    return {
        worldSeed,
        clanUuid: 'clan-xun',
        childId: 'child-xun-yu',
        academyId: AcademyId.YINGCHUAN,
        admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 },
        controlMode: AcademyControlMode.MANUAL,
    };
}

function withMentor(seed: string, generalId: string, bond: number): AcademyStateSnapshot {
    const def = YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === generalId)!;
    const base = assignYingchuanMentors(createAcademySnapshot(admission(seed), G), [def]);
    const g = yingchuanStateOf(base);
    g.mentors[0].bond = bond;
    return base;
}

function presenceAt(state: AcademyStateSnapshot, generalId: string, position: string): AcademyStateSnapshot {
    const next = JSON.parse(JSON.stringify(state)) as AcademyStateSnapshot;
    yingchuanStateOf(next).mentorPresence = { generalId, position: position as never };
    return next;
}

export function createYingchuanMentorTrainingSuite(): TestSuite {
    const suite = new TestSuite('YingchuanMentorTraining (學府教官現身與師承共鳴 PROG-2-10496)');

    suite.test('設定：JSON 通過 fail-fast 檢查；缺欄位丟錯', () => {
        const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as Record<string, unknown>;
        const cfg = normalizeAcademyMentorTrainingConfig(raw);
        assert.equals(60, cfg.presence.burstRatePct);
        assert.equals(5, cfg.train.bondGain);
        assert.equals(2, cfg.train.specialtyBondMultiplier);
        assert.equals(80, cfg.resonance.bondMin);
        assert.equals(165, cfg.resonance.bonusPct);
        assert.equals(YINGCHUAN_MENTOR_TRAINING.resonance.bondMin, cfg.resonance.bondMin);
        const broken = { ...raw } as Record<string, unknown>;
        delete broken.resonance;
        assert.throws(() => normalizeAcademyMentorTrainingConfig(broken));
        assert.throws(() => normalizeAcademyMentorTrainingConfig({ ...raw, schemaVersion: 2 }));
    });

    suite.test('現身：指派教官後第 1 回合即擲出現身位置；多個種子下擅長格約 60%', () => {
        const guoJia = YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === 'guo-jia')!;
        let specialty = 0;
        const total = 400;
        for (let i = 0; i < total; i++) {
            const s = assignYingchuanMentors(createAcademySnapshot(admission(`seed-${i}`), G), [guoJia]);
            const p = yingchuanStateOf(s).mentorPresence;
            assert.isTrue(p !== null && p !== undefined, '指派後應有現身教官');
            assert.equals('guo-jia', p!.generalId);
            if (p!.position === 'int') specialty += 1;
        }
        const ratio = specialty / total;
        assert.isTrue(ratio > 0.5 && ratio < 0.7, `擅長格比例應約 60%，實際 ${ratio}`);
    });

    suite.test('現身：無教官時不現身（mentorPresence 為 null）', () => {
        const s = assignYingchuanMentors(createAcademySnapshot(admission('seed-none'), G), []);
        assert.equals(null, yingchuanStateOf(s).mentorPresence);
    });

    suite.test('好感累積：現身於擅長格的訓練好感 +10（5×2），非擅長格 +5；訓練也會寫入好感', () => {
        const base = withMentor('seed-bond', 'guo-jia', 0);
        const atSpecialty = resolveAcademyAction(presenceAt(base, 'guo-jia', 'int'), { actionType: 'TRAIN', targetStat: 'int' }, G);
        assert.equals(10, yingchuanStateOf(atSpecialty).mentors[0].bond);
        assert.equals(10, atSpecialty.lastTrainMentorEffect!.bondAfter);
        assert.equals(10, atSpecialty.lastTrainMentorEffect!.bondGain);

        const offSpecialty = resolveAcademyAction(presenceAt(base, 'guo-jia', 'str'), { actionType: 'TRAIN', targetStat: 'str' }, G);
        assert.equals(5, yingchuanStateOf(offSpecialty).mentors[0].bond);
    });

    suite.test('好感累積：不在現身格的訓練不加好感，且 lastTrainMentorEffect 為 null', () => {
        const base = withMentor('seed-miss', 'guo-jia', 20);
        const miss = resolveAcademyAction(presenceAt(base, 'guo-jia', 'pol'), { actionType: 'TRAIN', targetStat: 'int' }, G);
        assert.equals(20, yingchuanStateOf(miss).mentors[0].bond);
        assert.equals(null, miss.lastTrainMentorEffect ?? null);
    });

    suite.test('好感上限：累積不超過 100', () => {
        const base = withMentor('seed-cap', 'guo-jia', 98);
        const next = resolveAcademyAction(presenceAt(base, 'guo-jia', 'int'), { actionType: 'TRAIN', targetStat: 'int' }, G);
        assert.equals(100, yingchuanStateOf(next).mentors[0].bond);
    });

    suite.test('師承共鳴：好感 ≥ 80 時本次訓練觸發，回傳 resonance 與 165%（×1.65）加成，且增益高於未共鳴', () => {
        const cold = withMentor('seed-res', 'guo-jia', 79);
        const hot = withMentor('seed-res', 'guo-jia', 80);
        const coldNext = resolveAcademyAction(presenceAt(cold, 'guo-jia', 'int'), { actionType: 'TRAIN', targetStat: 'int' }, G);
        const hotNext = resolveAcademyAction(presenceAt(hot, 'guo-jia', 'int'), { actionType: 'TRAIN', targetStat: 'int' }, G);
        assert.isFalse(coldNext.lastTrainMentorEffect!.resonance);
        assert.equals(100, coldNext.lastTrainMentorEffect!.bonusPct);
        assert.isTrue(hotNext.lastTrainMentorEffect!.resonance);
        assert.equals(165, hotNext.lastTrainMentorEffect!.bonusPct);
        assert.isTrue(hotNext.stats.int > coldNext.stats.int, '共鳴訓練的智力增益應高於未共鳴');
    });

    suite.test('師承共鳴：判定用結算前好感（79 本次 +10 到 89，本次不共鳴）', () => {
        const base = withMentor('seed-pre', 'guo-jia', 79);
        const next = resolveAcademyAction(presenceAt(base, 'guo-jia', 'int'), { actionType: 'TRAIN', targetStat: 'int' }, G);
        assert.equals(89, yingchuanStateOf(next).mentors[0].bond);
        assert.isFalse(next.lastTrainMentorEffect!.resonance);
    });

    suite.test('相容：舊存檔沒有 mentorPresence 欄位時訓練不出錯、不加好感', () => {
        const base = withMentor('seed-legacy', 'guo-jia', 50);
        const legacy = JSON.parse(JSON.stringify(base)) as AcademyStateSnapshot;
        delete yingchuanStateOf(legacy).mentorPresence;
        const next = resolveAcademyAction(legacy, { actionType: 'TRAIN', targetStat: 'int' }, G);
        assert.equals(50, yingchuanStateOf(next).mentors[0].bond);
        assert.equals(null, next.lastTrainMentorEffect ?? null);
    });

    suite.test('回合推進：每回合結束重擲下一回合現身教官，快照輸入不被改動', () => {
        const base = withMentor('seed-roll', 'guo-jia', 0);
        const before = JSON.stringify(base);
        const next = resolveAcademyAction(base, { actionType: 'REST' }, G);
        assert.equals(before, JSON.stringify(base), '輸入快照不得被改動');
        assert.equals('guo-jia', yingchuanStateOf(next).mentorPresence!.generalId);
    });

    return suite;
}
