import {
    executeKaimengRitual,
    switchAcademyBurstPolicy,
    type RitualMentorInput,
} from '../assets/scripts/core/systems/RitualCeremonyModel';
import { TestSuite, assert } from './TestRunner';

const suite = new TestSuite('RitualCeremonyModel');

const maleMentor: RitualMentorInput = {
    id: 'zhang_fei',
    name: '張飛',
    gender: 'male',
    isFemale: false,
    shimenId: 'shimen_zhang',
    shimenName: '張氏武藝會',
};

const femaleMentor: RitualMentorInput = {
    id: 'sun_shangxiang',
    name: '孫尚香',
    gender: 'female',
    isFemale: true,
    shimenId: 'shimen_sun',
    shimenName: '孫門演武堂',
};

suite.test('開蒙禮一生一次、一男一女、拜師門不改姓、產出四拍結果', () => {
    const res = executeKaimengRitual({
        childId: 'child_01',
        childSurname: '趙',
        childGivenName: '小機',
        childAge: 5,
        ritualDone: false,
        mentorA: maleMentor,
        mentorB: femaleMentor,
        chosenMentorSide: 'A',
        policy: 'risk',
        compatSymbol: '◎',
    });

    assert.isTrue(res.ok);
    if (res.ok) {
        assert.equals(res.outcome.childSurname, '趙', '保留自家姓氏');
        assert.equals(res.outcome.chosenMentorId, 'zhang_fei');
        assert.equals(res.outcome.chosenShimenName, '張氏武藝會');
        assert.equals(res.outcome.beats.beat2JumpStarChanceMul, 2);
        assert.equals(res.outcome.beats.beat4SpiritStage, 1);
    }

    const dup = executeKaimengRitual({
        childId: 'child_01',
        childSurname: '趙',
        childGivenName: '小機',
        childAge: 6,
        ritualDone: true,
        mentorA: maleMentor,
        mentorB: femaleMentor,
        chosenMentorSide: 'A',
        policy: 'steady',
        compatSymbol: '○',
    });
    assert.isFalse(dup.ok);
    if (!dup.ok) assert.equals(dup.reason, 'ALREADY_DONE');
});

suite.test('學府開春爆發前允許切換一次修業方針', () => {
    const first = switchAcademyBurstPolicy({ currentPolicy: 'risk', switchedInAcademy: false }, 'steady');
    assert.isTrue(first.ok);
    if (first.ok) {
        assert.equals(first.state.currentPolicy, 'steady');
        assert.isTrue(first.state.switchedInAcademy);
        const second = switchAcademyBurstPolicy(first.state, 'odd');
        assert.isFalse(second.ok);
        if (!second.ok) assert.equals(second.reason, 'ALREADY_SWITCHED');
    }
});

suite.run();
