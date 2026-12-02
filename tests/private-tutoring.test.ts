import assert from 'node:assert/strict';
import {
    openTutorClass,
    enrollStudent,
    startTutorSession,
    graduateTutorClass,
    renewTutorClass,
    suspendTutorClass,
} from '../assets/scripts/core/systems/PrivateTutoringModel';

// 1. 只有活著的武將能開班
assert.throws(
    () => openTutorClass({ classId: 'c1', teacherGeneralId: 'g1', isTeacherAlive: false, classType: 'general' }),
    /活著的武將/,
);

const cls = openTutorClass({ classId: 'c1', teacherGeneralId: 'zhao_yun', isTeacherAlive: true, classType: 'toddler' });
assert.equal(cls.status, 'recruiting');

// 2. 未滿 5 歲或未開蒙不能進幼幼班
assert.throws(
    () => enrollStudent(cls, { studentId: 's1', age: 4, hasEnlightenment: true }, 'silver'),
    /未滿 5 歲/,
);
assert.throws(
    () => enrollStudent(cls, { studentId: 's2', age: 5, hasEnlightenment: false }, 'recommendation_card'),
    /開蒙禮/,
);

// 3. 合法報名 -> 開課 -> 結業 -> 續班
const clsEnrolled = enrollStudent(cls, { studentId: 's3', age: 5, hasEnlightenment: true }, 'recommendation_card');
assert.deepEqual(clsEnrolled.enrolledStudentIds, ['s3']);

const clsStarted = startTutorSession(clsEnrolled);
assert.equal(clsStarted.status, 'in_session');

const clsGraduated = graduateTutorClass(clsStarted);
assert.equal(clsGraduated.status, 'graduated');

const clsRenewed = renewTutorClass(clsGraduated);
assert.equal(clsRenewed.status, 'recruiting');
assert.equal(clsRenewed.termIndex, 2);
assert.deepEqual(clsRenewed.enrolledStudentIds, []);

// 4. 停班測試
const clsSuspended = suspendTutorClass(clsRenewed);
assert.equal(clsSuspended.status, 'suspended');

console.log('PRIVATE_TUTORING_TEST_OK');
