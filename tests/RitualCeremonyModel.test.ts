import {
    checkKaimengGate,
    checkKaimengYearlyLimit,
    checkMentorFriendship,
    checkMentorGenderPair,
    evaluateRosterGenderStatus,
    executeKaimengRitual,
    switchAcademyBurstPolicy,
    type KaimengMentorCandidate,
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

const normalFemale: KaimengMentorCandidate = { id: 'diaochan', gender: 'female', friendLv: 2 };
const normalMale: KaimengMentorCandidate = { id: 'guanyu', gender: 'male', friendLv: 3 };

suite.test('友誼門檻：熟識（Lv2）以上通過，免檢身分不看友誼值', () => {
    assert.isTrue(checkMentorFriendship({ id: 'a', gender: 'male', friendLv: 2 }).ok);
    assert.isTrue(checkMentorFriendship({ id: 'b', gender: 'male', friendLv: 4 }).ok);

    const low = checkMentorFriendship({ id: 'c', gender: 'male', friendLv: 1 });
    assert.isFalse(low.ok);
    if (!low.ok) assert.equals(low.reason, 'FRIENDSHIP_TOO_LOW');

    const nan = checkMentorFriendship({ id: 'd', gender: 'male', friendLv: Number.NaN });
    assert.isFalse(nan.ok);

    const exemptKinds = ['HOUSE_HEAD', 'BIRTH_PARENT', 'WANDERING_MASTER'] as const;
    for (let i = 0; i < exemptKinds.length; i++) {
        const exempt = checkMentorFriendship({ id: 'e' + i, gender: 'female', friendLv: 0, exemptKind: exemptKinds[i] });
        assert.isTrue(exempt.ok, '免檢身分 ' + exemptKinds[i] + ' 應通過');
    }
});

suite.test('一男一女：同人、同性別皆拒絕，一男一女通過', () => {
    assert.isTrue(checkMentorGenderPair(normalMale, normalFemale).ok);

    const same = checkMentorGenderPair(normalMale, { id: 'guanyu', gender: 'female' });
    assert.isFalse(same.ok);
    if (!same.ok) assert.equals(same.reason, 'SAME_MENTOR');

    const samePair = checkMentorGenderPair(normalMale, { id: 'zhangfei', gender: 'male' });
    assert.isFalse(samePair.ok);
    if (!samePair.ok) assert.equals(samePair.reason, 'SAME_GENDER_PAIR');
});

suite.test('每年開蒙禮上限 3 次：未達通過，達到即拒絕', () => {
    assert.isTrue(checkKaimengYearlyLimit(0).ok);
    assert.isTrue(checkKaimengYearlyLimit(2).ok);

    const full = checkKaimengYearlyLimit(3);
    assert.isFalse(full.ok);
    if (!full.ok) assert.equals(full.reason, 'YEARLY_LIMIT_REACHED');
});

suite.test('名冊缺人狀態：可用男女統計與缺性別回報', () => {
    const both = evaluateRosterGenderStatus([
        { id: 'guanyu', gender: 'male', available: true },
        { id: 'diaochan', gender: 'female', available: true },
    ]);
    assert.isTrue(both.hasMale && both.hasFemale);
    assert.equals(both.missingGenders.length, 0);

    // 女將全數出征（不可用）→ 缺女
    const noFemale = evaluateRosterGenderStatus([
        { id: 'guanyu', gender: 'male', available: true },
        { id: 'diaochan', gender: 'female', available: false },
    ]);
    assert.isTrue(noFemale.hasMale);
    assert.isFalse(noFemale.hasFemale);
    assert.equals(noFemale.missingGenders.join(','), 'female');

    const empty = evaluateRosterGenderStatus([]);
    assert.equals(empty.missingGenders.join(','), 'male,female');
});

suite.test('守門總判定：年上限、一男一女、友誼門檻依序檢查，全過才通過', () => {
    const ok = checkKaimengGate({ usedThisYear: 0, mentorA: normalMale, mentorB: normalFemale });
    assert.isTrue(ok.ok);

    const yearly = checkKaimengGate({ usedThisYear: 3, mentorA: normalMale, mentorB: normalFemale });
    assert.isFalse(yearly.ok);
    if (!yearly.ok) assert.equals(yearly.reason, 'YEARLY_LIMIT_REACHED');

    const sameGender = checkKaimengGate({
        usedThisYear: 0,
        mentorA: normalMale,
        mentorB: { id: 'zhangfei', gender: 'male', friendLv: 5 },
    });
    assert.isFalse(sameGender.ok);
    if (!sameGender.ok) assert.equals(sameGender.reason, 'SAME_GENDER_PAIR');

    const lowFriend = checkKaimengGate({
        usedThisYear: 0,
        mentorA: normalMale,
        mentorB: { id: 'lvbu', gender: 'female', friendLv: 1 },
    });
    assert.isFalse(lowFriend.ok);
    if (!lowFriend.ok) assert.equals(lowFriend.reason, 'FRIENDSHIP_TOO_LOW');

    // 雲遊名師免門檻：友誼 0 仍可通過
    const wandering = checkKaimengGate({
        usedThisYear: 1,
        mentorA: normalMale,
        mentorB: { id: 'wandering', gender: 'female', friendLv: 0, exemptKind: 'WANDERING_MASTER' },
    });
    assert.isTrue(wandering.ok);
});

export function createRitualCeremonyModelSuite(): TestSuite {
    return suite;
}
