// @spec-source → 武將私塾補習班補充規格_包16.md (IMPL-PT-01)
/**
 * PrivateTutoringModel — 武將私塾補習班班級與報名狀態機（純邏輯，不依賴 cc）。
 * 與學府支援卡（教學投影）為不同體系，資料與流程完全隔離。
 */

export type TutorClassType = 'general' | 'toddler' | 'art_specialty';
export type TutorClassStatus = 'unopened' | 'recruiting' | 'in_session' | 'graduated' | 'suspended';
export type PayMethod = 'silver' | 'recommendation_card';
export type EnrollmentStatus = 'enrolled' | 'attending' | 'completed' | 'dropped';

export interface TutorClassState {
    readonly classId: string;
    readonly teacherGeneralId: string;
    readonly classType: TutorClassType;
    readonly status: TutorClassStatus;
    readonly termIndex: number;
    readonly maxStudents: number;
    readonly enrolledStudentIds: readonly string[];
}

export interface StudentCandidate {
    readonly studentId: string;
    readonly age: number;
    readonly hasEnlightenment: boolean;
}

export function openTutorClass(params: {
    classId: string;
    teacherGeneralId: string;
    isTeacherAlive: boolean;
    classType: TutorClassType;
    maxStudents?: number;
}): TutorClassState {
    if (!params.isTeacherAlive) {
        throw new Error('只有活著的武將才能開私塾');
    }
    return {
        classId: params.classId,
        teacherGeneralId: params.teacherGeneralId,
        classType: params.classType,
        status: 'recruiting',
        termIndex: 1,
        maxStudents: params.maxStudents ?? 6,
        enrolledStudentIds: [],
    };
}

export function enrollStudent(
    cls: TutorClassState,
    student: StudentCandidate,
    _payMethod: PayMethod,
): TutorClassState {
    if (cls.status !== 'recruiting') {
        throw new Error(`班級目前狀態為 ${cls.status}，無法報名`);
    }
    if (cls.enrolledStudentIds.length >= cls.maxStudents) {
        throw new Error('私塾班級人數已滿');
    }
    if (cls.enrolledStudentIds.includes(student.studentId)) {
        throw new Error('學生已報名此班級');
    }
    if (cls.classType === 'toddler' && (student.age < 5 || !student.hasEnlightenment)) {
        throw new Error('未滿 5 歲或尚未完成開蒙禮，無法進入幼幼班');
    }
    return {
        ...cls,
        enrolledStudentIds: [...cls.enrolledStudentIds, student.studentId],
    };
}

export function startTutorSession(cls: TutorClassState): TutorClassState {
    if (cls.status !== 'recruiting') {
        throw new Error(`只有招生中班級可開課，目前為 ${cls.status}`);
    }
    if (cls.enrolledStudentIds.length === 0) {
        throw new Error('尚無學生報名，無法開課');
    }
    return { ...cls, status: 'in_session' };
}

export function graduateTutorClass(cls: TutorClassState): TutorClassState {
    if (cls.status !== 'in_session') {
        throw new Error(`只有上課中班級可結業，目前為 ${cls.status}`);
    }
    return { ...cls, status: 'graduated' };
}

export function renewTutorClass(cls: TutorClassState): TutorClassState {
    if (cls.status !== 'graduated') {
        throw new Error(`只有已結業班級可續開新一期，目前為 ${cls.status}`);
    }
    return {
        ...cls,
        status: 'recruiting',
        termIndex: cls.termIndex + 1,
        enrolledStudentIds: [],
    };
}

export function suspendTutorClass(cls: TutorClassState): TutorClassState {
    if (cls.status !== 'recruiting' && cls.status !== 'in_session') {
        throw new Error(`目前狀態 ${cls.status} 不可停班`);
    }
    return { ...cls, status: 'suspended' };
}
