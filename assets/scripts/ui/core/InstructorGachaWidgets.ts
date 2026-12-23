// @spec-source → docs/academy-instructor-card-spec.md §7；PROG-2-12643
/**
 * InstructorGachaWidgets（依賴 cc）— 教官池新抽卡路徑的畫面元件：確認／餘額不足視窗。
 * 判斷與文字在 core/gacha/InstructorGachaScreen.ts；這裡只管節點。天井與價格填在卡池頁原有欄位（InstructorGachaPoolView）。
 */
import type { Node } from 'cc';
import { showConfirmModal } from '../components/ConfirmModal';
import {
    screenText, type InstructorConfirmView, type InstructorGachaUi, type InstructorShortView, type ScreenTextOf,
} from '../../core/gacha/InstructorGachaScreen';

/** 共用確認視窗在手機上偏小；抽卡花錢的確認放大顯示 */
const MODAL_SCALE = 1.7;

export function createInstructorGachaUi(getParent: () => Node | null, textOf: ScreenTextOf): InstructorGachaUi {
    const t = (key: string, ...args: string[]): string => screenText(textOf, key, ...args);
    return {
        confirm: (view: InstructorConfirmView) => new Promise<boolean>((resolve) => {
            const parent = getParent();
            if (!parent?.isValid) { resolve(false); return; }
            const b = view.breakdown;
            const lines: string[] = [];
            const cost: string[] = [];
            if (b.ticketsUsed > 0) cost.push(t('instructor.gacha.confirm.ticket', String(b.ticketsUsed)));
            if (b.jadeUsed > 0) cost.push(t('instructor.gacha.confirm.jade', String(b.jadeUsed)));
            lines.push(cost.join('　'));
            lines.push(t('instructor.gacha.test.banner'));
            showConfirmModal(parent, {
                key: 'instructor-gacha-confirm',
                title: t(view.changed ? 'instructor.gacha.confirm.changed' : 'instructor.gacha.confirm.title'),
                scale: MODAL_SCALE,
                body: lines.join('\n'),
                buttons: [
                    { label: t('instructor.gacha.confirm.cancel'), onClick: () => resolve(false) },
                    { label: t('instructor.gacha.confirm.ok'), primary: true, onClick: () => resolve(true) },
                ],
            });
        }),
        insufficient: (view: InstructorShortView) => new Promise<void>((resolve) => {
            const parent = getParent();
            if (!parent?.isValid) { resolve(); return; }
            showConfirmModal(parent, {
                key: 'instructor-gacha-short',
                title: t('instructor.gacha.short.title'),
                scale: MODAL_SCALE,
                body: t('instructor.gacha.short.by', String(view.shortBy)),
                buttons: [{ label: t('instructor.gacha.short.close'), primary: true, onClick: () => resolve() }],
            });
        }),
    };
}
