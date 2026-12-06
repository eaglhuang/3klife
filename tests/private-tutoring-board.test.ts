import assert from 'node:assert/strict';
import data from '../assets/resources/data/private-tutoring-classes.json';
import {
    listOpenClasses,
    resolvePayment,
    toClassState,
    tryEnroll,
    type TutorBoardData,
    type TutorClassEntry,
} from '../assets/scripts/ui/life/PrivateTutoringBoard';

const board = data as TutorBoardData;
const adult = { studentId: 's_adult', age: 16, hasEnlightenment: true };
const kid = { studentId: 's_kid', age: 6, hasEnlightenment: true };
const rich = { silver: 500, referralCards: 0 };
const poor = { silver: 10, referralCards: 0 };
const withCard = { silver: 0, referralCards: 1 };

// 1. 樣本資料可列出，且都是老師在世的班級
const open = listOpenClasses(board);
assert.equal(open.length, board.classes.length);
assert.ok(open.every((c) => c.teacherAlive));
assert.ok(board.classes.some((c) => c.classType === 'toddler'));

// 2. 死亡老師不列、報名判定為 notRecruiting（且不拋例外）
const dead: TutorClassEntry = { ...board.classes[0], teacherAlive: false };
assert.equal(listOpenClasses({ classes: [dead] }).length, 0);
assert.deepEqual(tryEnroll(dead, adult, rich), { ok: false, reason: 'notRecruiting' });

// 3. 班級狀態：他人已報名者佔位、人數正確
const general = board.classes.find((c) => c.classType === 'general')!;
const st = toClassState(general);
assert.equal(st.status, 'recruiting');
assert.equal(st.enrolledStudentIds.length, general.enrolledCount);

// 4. 付費：推薦卡優先（免學費），否則銀兩足夠才付，都不夠為 null
assert.deepEqual(resolvePayment(withCard, 100), { payMethod: 'recommendation_card', paidSilver: 0 });
assert.deepEqual(resolvePayment(rich, 100), { payMethod: 'silver', paidSilver: 100 });
assert.equal(resolvePayment(poor, 100), null);

// 5. 成功報名：回傳新班級狀態（含自己）與付費資訊
const ok = tryEnroll(general, adult, rich);
assert.equal(ok.ok, true);
if (ok.ok) {
    assert.equal(ok.payMethod, 'silver');
    assert.equal(ok.paidSilver, general.tuitionSilver);
    assert.ok(ok.cls.enrolledStudentIds.includes(adult.studentId));
}

// 6. 推薦卡報名免學費
const viaCard = tryEnroll(general, adult, withCard);
assert.ok(viaCard.ok);
if (viaCard.ok) assert.equal(viaCard.paidSilver, 0);

// 7. 銀兩與推薦卡都沒有 -> noFunds
assert.deepEqual(tryEnroll(general, adult, poor), { ok: false, reason: 'noFunds' });

// 8. 幼幼班：未滿 5 歲或未開蒙 -> ageGate；合格則可報
const toddler = board.classes.find((c) => c.classType === 'toddler')!;
assert.deepEqual(tryEnroll(toddler, { studentId: 'x', age: 4, hasEnlightenment: true }, rich), { ok: false, reason: 'ageGate' });
assert.deepEqual(tryEnroll(toddler, { studentId: 'x', age: 5, hasEnlightenment: false }, rich), { ok: false, reason: 'ageGate' });
assert.ok(tryEnroll(toddler, kid, rich).ok);

// 9. 額滿 -> full（以名額 1 的人為班）
const tiny: TutorClassEntry = { ...general, classId: 'tiny', maxStudents: 2, enrolledCount: 2 };
assert.deepEqual(tryEnroll(tiny, adult, rich), { ok: false, reason: 'full' });

console.log('private-tutoring-board.test: ok');
