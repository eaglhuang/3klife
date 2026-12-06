// @spec-source → 武將私塾補習班系統規格書 shard-a 第 3、4 章（開班資格、報名與付費）；PROG-2-10831（依 IMPL-PT-01 狀態機）
/**
 * PrivateTutoringBoard — 私塾「今日開班」列表與報名判定（純邏輯，不依賴 cc）
 *
 *  - 班級資料來自 assets/resources/data/private-tutoring-classes.json（呼叫端讀入後傳進來）；
 *  - 報名狀態機全走 core/systems/PrivateTutoringModel.ts（enrollStudent），本檔只負責：
 *    ① 列出可報名班級（老師在世才列）；② 付費方式（有推薦卡免學費，否則付銀兩）；③ 失敗原因分類，給面板換成文字。
 */
import type {
    PayMethod,
    StudentCandidate,
    TutorClassState,
    TutorClassType,
} from '../../core/systems/PrivateTutoringModel';
import { enrollStudent, openTutorClass } from '../../core/systems/PrivateTutoringModel';

export interface TutorClassEntry {
    readonly classId: string;
    readonly teacherGeneralId: string;
    readonly teacherName: string;
    readonly teacherAlive: boolean;
    readonly classType: TutorClassType;
    readonly tuitionSilver: number;
    readonly maxStudents: number;
    readonly enrolledCount: number;
}

export interface TutorBoardData {
    readonly classes: readonly TutorClassEntry[];
}

export interface StudentWallet {
    readonly silver: number;
    readonly referralCards: number;
}

export type EnrollFailReason = 'full' | 'duplicate' | 'notRecruiting' | 'ageGate' | 'noFunds' | 'error';

export type EnrollOutcome =
    | { readonly ok: true; readonly cls: TutorClassState; readonly payMethod: PayMethod; readonly paidSilver: number }
    | { readonly ok: false; readonly reason: EnrollFailReason };

/** 列表用：只列老師在世的班級（規格 3.1：只有活著的武將能開班） */
export function listOpenClasses(data: TutorBoardData): TutorClassEntry[] {
    return data.classes.filter((c) => c.teacherAlive);
}

/** 把樣本班級資料轉成狀態機的班級狀態（他人已報名者以佔位 id 填入） */
export function toClassState(entry: TutorClassEntry): TutorClassState {
    const base = openTutorClass({
        classId: entry.classId,
        teacherGeneralId: entry.teacherGeneralId,
        isTeacherAlive: entry.teacherAlive,
        classType: entry.classType,
        maxStudents: entry.maxStudents,
    });
    const others = Array.from({ length: Math.max(0, entry.enrolledCount) }, (_, i) => `npc:${entry.classId}:${i}`);
    return { ...base, enrolledStudentIds: others, enrollments: [] };
}

/**
 * 付費方式：有推薦卡就用推薦卡（免學費）；否則銀兩足夠才付銀兩；都不夠回 null。
 */
export function resolvePayment(wallet: StudentWallet, tuitionSilver: number): { payMethod: PayMethod; paidSilver: number } | null {
    if (wallet.referralCards > 0) return { payMethod: 'recommendation_card', paidSilver: 0 };
    if (wallet.silver >= tuitionSilver) return { payMethod: 'silver', paidSilver: tuitionSilver };
    return null;
}

/** 報名判定：先檢查可預期的失敗原因，再交狀態機落地；錯誤一律歸為 error，不拋例外給面板 */
export function tryEnroll(
    entry: TutorClassEntry,
    student: StudentCandidate,
    wallet: StudentWallet,
): EnrollOutcome {
    if (!entry.teacherAlive) return { ok: false, reason: 'notRecruiting' };
    const cls = toClassState(entry);
    if (cls.status !== 'recruiting') return { ok: false, reason: 'notRecruiting' };
    if (cls.enrolledStudentIds.includes(student.studentId)) return { ok: false, reason: 'duplicate' };
    if (cls.enrolledStudentIds.length >= cls.maxStudents) return { ok: false, reason: 'full' };
    if (cls.classType === 'toddler' && (student.age < 5 || !student.hasEnlightenment)) {
        return { ok: false, reason: 'ageGate' };
    }
    const pay = resolvePayment(wallet, entry.tuitionSilver);
    if (!pay) return { ok: false, reason: 'noFunds' };
    try {
        const next = enrollStudent(cls, student, pay.payMethod);
        return { ok: true, cls: next, payMethod: pay.payMethod, paidSilver: pay.paidSilver };
    } catch {
        return { ok: false, reason: 'error' };
    }
}

/** 班別顯示 i18n key */
export function classTypeKey(classType: TutorClassType): string {
    return `life.tutor.class.${classType}`;
}

/** 失敗原因 i18n key */
export function failReasonKey(reason: EnrollFailReason): string {
    return `life.tutor.fail.${reason}`;
}
