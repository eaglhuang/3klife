/**
 * AcademyTalentAwakenEffect 單元測試（PROG-2-11312）：天賦覺醒的效果、寫回武將、舊存檔相容、確定性。
 */
import { assert, TestSuite } from './TestRunner';
import {
    AcademyControlMode,
    AcademyId,
    type AcademyStateSnapshot,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import {
    createAcademySnapshot,
    previewAcademyTrain,
    resolveAcademyAction,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import {
    ACADEMY_TALENT_AWAKEN_EFFECT_RULES,
    talentAwakenPrimaryStat,
    type TalentAwakenEffect,
} from '../assets/scripts/core/systems/nurture/AcademyTalentAwaken';
import { seasonIndexOf } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { readSnapshotKnowledgeLedger, toSkillPointLedger } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { applyAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { normalizeAcademySnapshotP2 } from '../assets/scripts/core/services/GameAcademySaveStore';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const STATS = { str: 30, lea: 40, int: 50, pol: 45, cha: 35 };
const AWAKENED = { awakened: true, awakenings: 1, level: 2 };
const EFFECT: TalentAwakenEffect = { turn: 9, stat: 'pol', statDelta: 2, skillPoints: 5, trainGainPct: 105 };

function admit(childId: string): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'world-awaken', clanUuid: 'clan-awaken', childId,
        academyId: AcademyId.YINGCHUAN, admissionTurn: 48, initialStats: { ...STATS },
    });
}

/** 第一季的最後一個回合 */
function firstSeasonEndTurn(): number {
    let turn = 1;
    while (seasonIndexOf(turn) === seasonIndexOf(turn + 1)) turn += 1;
    return turn;
}

function atSeasonEnd(childId: string): AcademyStateSnapshot {
    return { ...admit(childId), currentTurn: firstSeasonEndTurn(), seasonTrainTurns: 4, seasonTrainByStat: { int: 1, pol: 3 } };
}

/** 找出第一季末會覺醒（或不會覺醒）的學員；種子固定，每次找到同一位 */
function findSeasonEnd(awakens: boolean): AcademyStateSnapshot {
    for (let i = 0; i < 500; i++) {
        const before = atSeasonEnd(`child-${i}`);
        if (!!resolveAcademyAction(before, { actionType: 'REST' }).talentAwaken?.awakened === awakens) return before;
    }
    throw new Error(`找不到 awakens=${awakens} 的種子`);
}

/** 用固定打法修完 36 回合 */
function playThrough(childId: string): AcademyStateSnapshot {
    let state: AcademyStateSnapshot = { ...admit(childId), controlMode: AcademyControlMode.AUTO };
    for (let guard = 0; guard < 80 && !state.graduated; guard++) {
        state = resolveAcademyAction(state, state.pendingInterrupt
            ? { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: state.interruptOptions[0] }
            : state.energy < 40 ? { actionType: 'REST' } : { actionType: 'TRAIN', targetStat: 'int' });
    }
    return state;
}

function graduatedSnapshot(overrides: Partial<AcademyStateSnapshot>): AcademyStateSnapshot {
    return {
        ...admit('child-a'), graduated: true,
        stats: { str: 210, lea: 180, int: 150, pol: 122, cha: 140 },
        ...overrides,
    };
}

const CHILD = { id: 'child-a', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30 } as unknown as GeneralConfig;

export function createAcademyTalentAwakenEffectSuite(): TestSuite {
    const suite = new TestSuite('AcademyTalentAwakenEffect (天賦覺醒效果 PROG-2-11312)');

    suite.test('暫定數值：主修 +2、學識點 +5、訓練增益 105（範圍 100～110）', () => {
        const rules = ACADEMY_TALENT_AWAKEN_EFFECT_RULES;
        assert.equals('2,5,105,100,110', [rules.primaryStatDelta, rules.skillPointBonus, rules.trainGainPctAfterAwaken, rules.trainGainPctMin, rules.trainGainPctMax].join(','));
    });

    suite.test('主修取本季練最多的；同數取順序較前；沒紀錄取目前最高', () => {
        assert.equals('pol', talentAwakenPrimaryStat({ int: 1, pol: 3 }, STATS));
        assert.equals('lea', talentAwakenPrimaryStat({ cha: 2, lea: 2 }, STATS));
        assert.equals('int', talentAwakenPrimaryStat(undefined, STATS));
        assert.equals('int', talentAwakenPrimaryStat({}, STATS));
    });

    suite.test('季末覺醒：只比已覺醒的對照組多主修 +2 與學識點 +5', () => {
        const before = findSeasonEnd(true);
        const after = resolveAcademyAction(before, { actionType: 'REST' });
        // 對照組一生次數已用完，不會再覺醒；覺醒不耗引擎亂數，其餘結果應完全相同
        const control = resolveAcademyAction({ ...before, talentAwaken: { ...AWAKENED } }, { actionType: 'REST' });
        assert.equals(control.stats.pol + 2, after.stats.pol);
        assert.equals(control.stats.int, after.stats.int);
        assert.equals(toSkillPointLedger(readSnapshotKnowledgeLedger(control)).balance + 5, toSkillPointLedger(readSnapshotKnowledgeLedger(after)).balance);
        assert.equals(control.prngSeedHex, after.prngSeedHex);
        assert.equals('pol', after.talentAwakenEffect!.stat);
        assert.equals(105, after.talentAwakenEffect!.trainGainPct);
        assert.equals(undefined, control.talentAwakenEffect);
        assert.equals('{}', JSON.stringify(after.seasonTrainByStat));
    });

    suite.test('沒覺醒：沒有效果，分科紀錄照樣季末歸零', () => {
        const after = resolveAcademyAction(findSeasonEnd(false), { actionType: 'REST' });
        assert.equals(undefined, after.talentAwakenEffect);
        assert.equals('{}', JSON.stringify(after.seasonTrainByStat));
    });

    suite.test('訓練記入該科的本季回合數', () => {
        const after = resolveAcademyAction(admit('child-count'), { actionType: 'TRAIN', targetStat: 'cha' });
        assert.equals(1, after.seasonTrainByStat!.cha);
    });

    suite.test('覺醒後訓練增益：不低於原收益、部分回合較高，預覽與實際一致', () => {
        let higher = 0;
        for (let turn = 1; turn <= 11; turn++) {
            const base: AcademyStateSnapshot = { ...admit('child-gain'), currentTurn: turn };
            const boosted: AcademyStateSnapshot = { ...base, talentAwakenEffect: EFFECT };
            const plain = previewAcademyTrain(base, 'int', 100).gain;
            const gain = previewAcademyTrain(boosted, 'int', 100).gain;
            assert.isTrue(gain >= plain);
            if (gain > plain) higher += 1;
            const neutral = previewAcademyTrain({ ...base, talentAwakenEffect: { ...EFFECT, trainGainPct: 100 } }, 'int', 100).gain;
            assert.equals(plain, neutral);
            const trained = resolveAcademyAction(boosted, { actionType: 'TRAIN', targetStat: 'int' });
            if (!trained.lastTrainFx!.failed) {
                assert.equals(previewAcademyTrain(boosted, 'int', trained.lastTrainFx!.bonusPct).gain, trained.lastTrainFx!.gain);
            }
        }
        assert.isTrue(higher > 0);
    });

    suite.test('確定性：同一學員同一打法兩次完全相同，效果最多一次', () => {
        let awakenedRuns = 0;
        for (let i = 0; i < 12; i++) {
            const first = playThrough(`run-${i}`);
            assert.isTrue(first.graduated);
            assert.equals(JSON.stringify(first), JSON.stringify(playThrough(`run-${i}`)));
            const lines = first.chronicles.filter((c) => c.kind === 'TALENT_AWAKEN').length;
            assert.equals(first.talentAwakenEffect ? 1 : 0, lines);
            awakenedRuns += lines;
        }
        assert.isTrue(awakenedRuns > 0);
    });

    suite.test('舊存檔：缺欄不補；已覺醒的舊檔不補發效果', () => {
        const legacy = { ...admit('child-old'), talentAwaken: { ...AWAKENED } };
        const loaded = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(legacy)) as AcademyStateSnapshot);
        assert.isTrue(!('talentAwakenEffect' in loaded));
        assert.isTrue(!('seasonTrainByStat' in loaded));
        const after = resolveAcademyAction({ ...loaded, currentTurn: firstSeasonEndTurn() }, { actionType: 'REST' });
        assert.equals(undefined, after.talentAwakenEffect);
        assert.equals(STATS.pol, after.stats.pol);
    });

    suite.test('存檔讀回：效果保留，壞值丟掉，增益夾在範圍內', () => {
        const load = (patch: Record<string, unknown>): AcademyStateSnapshot =>
            normalizeAcademySnapshotP2({ ...admit('child-load'), ...patch } as AcademyStateSnapshot);
        assert.equals(JSON.stringify(EFFECT), JSON.stringify(load({ talentAwakenEffect: { ...EFFECT } }).talentAwakenEffect));
        assert.isTrue(!('talentAwakenEffect' in load({ talentAwakenEffect: { ...EFFECT, stat: 'luk' } })));
        assert.isTrue(!('talentAwakenEffect' in load({ talentAwakenEffect: 'x' })));
        assert.equals(110, load({ talentAwakenEffect: { ...EFFECT, trainGainPct: 999 } }).talentAwakenEffect!.trainGainPct);
        assert.equals('{"int":2}', JSON.stringify(load({ seasonTrainByStat: { int: 2, pol: -1, luk: 4 } }).seasonTrainByStat));
    });

    suite.test('結業寫回：覺醒記在武將上，沒覺醒不寫，舊檔覺醒沒有主修', () => {
        const awakened = applyAcademyGraduation(CHILD, graduatedSnapshot({ talentAwaken: { ...AWAKENED }, talentAwakenEffect: EFFECT }));
        assert.equals(122, awakened.general.pol);
        assert.equals(JSON.stringify({ academyId: AcademyId.YINGCHUAN, level: 2, stat: 'pol' }), JSON.stringify(awakened.general.academyTalentAwaken));
        assert.equals(2, awakened.talentAwaken!.level);
        const none = applyAcademyGraduation(CHILD, graduatedSnapshot({}));
        assert.equals(null, none.talentAwaken);
        assert.isTrue(!('academyTalentAwaken' in none.general));
        const old = applyAcademyGraduation(CHILD, graduatedSnapshot({ talentAwaken: { ...AWAKENED } }));
        assert.equals(undefined, old.general.academyTalentAwaken!.stat);
        assert.isTrue(!('academyTalentAwaken' in CHILD));
    });

    suite.test('GameSession 結業存檔後讀回仍有覺醒紀錄', async () => {
        const adapter = new MemoryStorageAdapter();
        const open = (): GameSession => {
            const session = new GameSession();
            session.setRosterStore(new InMemoryRosterStore([{ ...CHILD }]));
            session.setSaveService(new PlayerSaveService(adapter));
            session.setRandomSource(() => 0.4);
            return session;
        };
        await open().graduateFromAcademy('child-a', graduatedSnapshot({ talentAwaken: { ...AWAKENED }, talentAwakenEffect: EFFECT }));
        const second = open();
        assert.isTrue(await second.load());
        assert.equals('pol', second.roster.find((g) => g.id === 'child-a')!.academyTalentAwaken?.stat);
    });

    return suite;
}
