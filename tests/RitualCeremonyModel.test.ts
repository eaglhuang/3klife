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
import {
    KAIMENG_RITUAL_CONFIG,
    parseKaimengRitualConfig,
    type KaimengRitualConfig,
} from '../assets/scripts/core/systems/RitualCeremonyModel';
import {
    performKaimeng,
    previewKaimeng,
    queryKaimengRecord,
    type KaimengMentorProfile,
    type KaimengPairInput,
} from '../assets/scripts/core/services/KaimengRiteService';
import {
    lineageHouseSurnameOf,
    normalizeLineageSlice,
    SHARED_BASE_SAVE_KEYS,
    withLineageHouseSurname,
    writeLineageHouseSurname,
} from '../assets/scripts/core/shared-base/SharedBaseTypes';
import { MemorySaveSlicePort } from '../assets/scripts/core/shared-base/SharedBaseLocalAdapters';
import rawKaimengJson from '../assets/resources/data/ritual-kaimeng.json';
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


// ---- 卡 A：ritual.kaimeng 設定、服務層、lineage 存檔（PROG-2-10647） ----

const profileMale: KaimengMentorProfile = { id: 'guanyu', gender: 'male', friendLv: 3, name: '關羽', shimenId: 'shimen_guan', shimenName: '關氏武館' };
const profileFemale: KaimengMentorProfile = { id: 'diaochan', gender: 'female', friendLv: 2, name: '貂蟬', shimenId: 'shimen_diao', shimenName: '貂氏樂坊' };
const fullRoster = [
    { id: 'guanyu', gender: 'male' as const, available: true },
    { id: 'diaochan', gender: 'female' as const, available: true },
];

function pairInput(over: Partial<KaimengPairInput> = {}): KaimengPairInput {
    return {
        childId: 'child_a',
        year: 1,
        mentorA: profileMale,
        mentorB: profileFemale,
        roster: fullRoster,
        childAge: 5,
        ...over,
    };
}

suite.test('ritual-kaimeng.json 設定可解析；缺欄位或型別錯誤明確失敗（不吞錯）', () => {
    const ok = parseKaimengRitualConfig(rawKaimengJson);
    assert.isTrue(ok.ok);
    assert.equals(KAIMENG_RITUAL_CONFIG.minFriendLv, 2);
    assert.equals(KAIMENG_RITUAL_CONFIG.feeSilver, 80);
    assert.equals(KAIMENG_RITUAL_CONFIG.policies.risk.pityPenaltyIfNoHit, -1);

    const clone = JSON.parse(JSON.stringify(rawKaimengJson));
    delete clone.policies.risk.jumpStarChanceMul;
    const missing = parseKaimengRitualConfig(clone);
    assert.isFalse(missing.ok);
    if (!missing.ok) {
        assert.equals(missing.reason, 'CONFIG_MISSING_FIELD');
        assert.equals(missing.field, 'policies.risk.jumpStarChanceMul');
    }

    const rootMissing = JSON.parse(JSON.stringify(rawKaimengJson));
    delete rootMissing.feeSilver;
    const r = parseKaimengRitualConfig(rootMissing);
    assert.isFalse(r.ok);
    if (!r.ok) assert.equals(r.field, 'feeSilver');

    const bad = JSON.parse(JSON.stringify(rawKaimengJson));
    bad.yearlyLimit = 'three';
    const b = parseKaimengRitualConfig(bad);
    assert.isFalse(b.ok);
    if (!b.ok) assert.equals(b.reason, 'CONFIG_INVALID_FIELD');

    assert.isFalse(parseKaimengRitualConfig(null).ok);
});

suite.test('四拍的方針效果來自設定資料（非硬編）', () => {
    const custom = JSON.parse(JSON.stringify(rawKaimengJson));
    custom.policies.risk.jumpStarChanceMul = 3;
    const parsed = parseKaimengRitualConfig(custom);
    assert.isTrue(parsed.ok);
    if (!parsed.ok) return;
    const res = executeKaimengRitual({
        childId: 'c', childSurname: '趙', childGivenName: '小機', childAge: 5, ritualDone: false,
        mentorA: maleMentor, mentorB: femaleMentor, chosenMentorSide: 'A', policy: 'risk', compatSymbol: '◎',
    }, parsed.config);
    assert.isTrue(res.ok);
    if (res.ok) assert.equals(res.outcome.beats.beat2JumpStarChanceMul, 3);
});

suite.test('舊存檔缺 lineage 鍵或欄位殘缺：正規化為預設，不拋錯', () => {
    assert.equals(0, Object.keys(normalizeLineageSlice(undefined).kaimeng).length);
    assert.equals(0, Object.keys(normalizeLineageSlice('garbage').teachLifetime).length);
    const partial = normalizeLineageSlice({ teachLifetime: { guanyu: 2, bad: 'x' }, kaimeng: { c1: 'bad' } });
    assert.equals(2, partial.teachLifetime.guanyu);
    assert.equals(undefined, partial.teachLifetime.bad);
    assert.equals(0, Object.keys(partial.kaimeng).length);
    assert.equals('lineage', SHARED_BASE_SAVE_KEYS.lineage);

    // 舊檔無 lineage 鍵，服務照常執行並寫入
    const port = new MemorySaveSlicePort();
    const res = performKaimeng({ ...pairInput(), childSurname: '趙', childGivenName: '小機', chosenSide: 'A', policy: 'steady', compatSymbol: '○' }, port);
    assert.isTrue(res.ok);
});

suite.test('開蒙服務：成功寫入紀錄、一生一次、拜師門不改姓、束脩與占用', () => {
    const port = new MemorySaveSlicePort();
    const input = { ...pairInput(), childSurname: '趙', childGivenName: '小機', chosenSide: 'B' as const, policy: 'odd' as const, compatSymbol: '◎' as const };
    const preview = previewKaimeng(input, port);
    assert.isTrue(preview.gate.ok);
    assert.equals(160, preview.feeSilverDue);
    assert.equals('guanyu,diaochan', preview.mentorsToOccupy.join(','));
    assert.equals(1.5, preview.policyOptions.odd.focusMul);

    const res = performKaimeng(input, port);
    assert.isTrue(res.ok);
    if (res.ok) {
        assert.equals('diaochan', res.record.chosenMentorId);
        assert.equals('貂氏樂坊', res.outcome.chosenShimenName ?? '');
        assert.equals('趙', res.outcome.childSurname);
        assert.equals(160, res.feeSilverDue);
    }
    assert.equals('child_a', queryKaimengRecord(port, 'child_a')!.childId);

    const again = performKaimeng(input, port);
    assert.isFalse(again.ok);
    if (!again.ok) assert.equals(again.reason, 'ALREADY_DONE');
});

suite.test('缺人保底（§6.5）：名冊缺性別回報延後，不同性別補位', () => {
    const port = new MemorySaveSlicePort();
    const noFemale = [{ id: 'guanyu', gender: 'male' as const, available: true }];
    const input = { ...pairInput({ roster: noFemale }), childSurname: '趙', childGivenName: '小機', chosenSide: 'A' as const, policy: 'steady' as const, compatSymbol: '○' as const };
    const res = performKaimeng(input, port);
    assert.isFalse(res.ok);
    if (!res.ok) {
        assert.equals('ROSTER_GENDER_MISSING', res.reason);
        assert.equals('female', res.missingGenders!.join(','));
    }
    assert.equals(undefined, queryKaimengRecord(port, 'child_a'));
});

suite.test('豁免傳承（家主／生父母）不計入師父次數與每年上限；一般傳承計次', () => {
    const port = new MemorySaveSlicePort();
    const houseHead: KaimengMentorProfile = { ...profileMale, friendLv: 0, exemptKind: 'HOUSE_HEAD' };
    const input = { ...pairInput({ mentorA: houseHead }), childSurname: '趙', childGivenName: '小機', chosenSide: 'B' as const, policy: 'steady' as const, compatSymbol: '○' as const };
    const res = performKaimeng(input, port);
    assert.isTrue(res.ok);
    if (res.ok) {
        assert.equals(0, res.titles.guanyu.lifetimeTaught, '豁免不計次');
        assert.equals('none', res.titles.guanyu.title);
        assert.equals(1, res.titles.diaochan.lifetimeTaught, '一般傳承計次');
        assert.equals(KAIMENG_RITUAL_CONFIG.feeSilver, res.feeSilverDue, '家主免束脩，只收另一位');
    }
    const slice = normalizeLineageSlice(port.read(SHARED_BASE_SAVE_KEYS.lineage));
    assert.equals(undefined, slice.teachLifetime.guanyu);
    assert.equals(1, slice.teachLifetime.diaochan);
});

suite.test('每位傳承師每年 3 次上限：超過即拒絕（豁免者除外）', () => {
    const port = new MemorySaveSlicePort();
    port.write(SHARED_BASE_SAVE_KEYS.lineage, {
        kaimeng: {}, kaimengByYear: {}, teachLifetime: {}, teachByYear: { 'diaochan|1': 3 },
    });
    const input = { ...pairInput(), childSurname: '趙', childGivenName: '小機', chosenSide: 'A' as const, policy: 'steady' as const, compatSymbol: '○' as const };
    const res = performKaimeng(input, port);
    assert.isFalse(res.ok);
    if (!res.ok) assert.equals('MENTOR_YEARLY_LIMIT', res.reason);
});

suite.test('世家姓存檔：缺欄位舊檔讀為 null、不報錯；開蒙寫回時補上 houseSurnames 空表', () => {
    // 舊檔：lineage 分區無 houseSurnames 欄位
    const legacy = { kaimeng: {}, kaimengByYear: {}, teachLifetime: {}, teachByYear: {} };
    assert.equals(undefined, (legacy as { houseSurnames?: unknown }).houseSurnames);
    assert.equals(0, Object.keys(normalizeLineageSlice(legacy).houseSurnames).length);
    assert.equals(null, lineageHouseSurnameOf(normalizeLineageSlice(legacy), 'child_a'));

    const port = new MemorySaveSlicePort();
    port.write(SHARED_BASE_SAVE_KEYS.lineage, legacy);
    const input = { ...pairInput(), childSurname: '趙', childGivenName: '小機', chosenSide: 'A' as const, policy: 'steady' as const, compatSymbol: '○' as const };
    const res = performKaimeng(input, port);
    assert.isTrue(res.ok);
    const written = port.read<Record<string, unknown>>(SHARED_BASE_SAVE_KEYS.lineage);
    assert.isTrue(typeof written?.houseSurnames === 'object' && written?.houseSurnames !== null);
});

suite.test('世家姓存檔：寫入後可讀回、開蒙寫回不抹掉既有世家姓、清除回 null', () => {
    const port = new MemorySaveSlicePort();
    assert.equals('ok', writeLineageHouseSurname(port, 'child_a', '趙').code);
    assert.equals('趙', lineageHouseSurnameOf(normalizeLineageSlice(port.read(SHARED_BASE_SAVE_KEYS.lineage)), 'child_a'));
    assert.equals(null, lineageHouseSurnameOf(normalizeLineageSlice(port.read(SHARED_BASE_SAVE_KEYS.lineage)), 'other'));

    const input = { ...pairInput(), childSurname: '趙', childGivenName: '小機', chosenSide: 'A' as const, policy: 'steady' as const, compatSymbol: '○' as const };
    assert.isTrue(performKaimeng(input, port).ok);
    assert.equals('趙', lineageHouseSurnameOf(normalizeLineageSlice(port.read(SHARED_BASE_SAVE_KEYS.lineage)), 'child_a'));

    assert.equals('ok', writeLineageHouseSurname(port, 'child_a', null).code);
    assert.equals(null, lineageHouseSurnameOf(normalizeLineageSlice(port.read(SHARED_BASE_SAVE_KEYS.lineage)), 'child_a'));
});

suite.test('世家姓正規化：只收非空字串；withLineageHouseSurname 不改原物件', () => {
    const slice = normalizeLineageSlice({ houseSurnames: { a: '趙', b: 3, c: '', d: null } });
    assert.equals('趙', slice.houseSurnames.a);
    assert.equals(1, Object.keys(slice.houseSurnames).length);

    const next = withLineageHouseSurname(slice, 'b', '劉');
    assert.equals(undefined, slice.houseSurnames.b);
    assert.equals('劉', next.houseSurnames.b);
    assert.equals('趙', next.houseSurnames.a);
});

export function createRitualCeremonyModelSuite(): TestSuite {
    return suite;
}
