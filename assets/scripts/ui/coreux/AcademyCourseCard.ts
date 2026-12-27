// @spec-source → 學府課程卡四態示意（課程卡-1226；不能選寫原因）
/**
 * AcademyCourseCard — 不能訓練的原因短字（直拿與橫拿圓鈕共用；舊的直式長卡已依 1226 分鏡刪除）。
 */
import type { MobileCourse } from './AcademyMobileTypes';

export type CourseBlock = NonNullable<MobileCourse['blocked']>;
type Translate = (key: string, fallback: string, ...args: (string | number)[]) => string;

/** 卡上原因條的短字（鍵沿用 ui.academy.mobile.*） */
export function courseBlockLabel(block: CourseBlock, T: Translate): string {
    if (block === 'DEBATE') return T('lock_debate', '先清談');
    if (block === 'EVENT') return T('lock_event', '先處理事件');
    return T('lock_graduated', '已結業');
}
