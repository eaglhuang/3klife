/**
 * AcademyFinalAllocPageModel.ts — 把加點流程狀態組成 AcademyFinalAllocPageView（純 TS）。
 * 語系查不到的鍵退回 zh-TW（新鍵見 i18n-requests/final-alloc-page-1225.json）。
 */
import type { AcademyFinalAllocPageView } from '../coreux/AcademyFinalAllocLayout';
import { canAddPoint } from '../../core/systems/nurture/AcademyFinalAllocation';
import { fillParams, type AcademyFinalAllocFlow } from './AcademyFinalAllocFlow';

export const ACADEMY_FINAL_ALLOC_PAGE_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    'ui.academy.finalalloc.recommend': '推薦分配',
    'ui.academy.finalalloc.must_finish': '分配完按「確定分配」才能離開',
};

export interface AcademyFinalAllocPageInput {
    readonly lookup: (key: string) => string;
    readonly skillName?: (id: string) => string;
    readonly studentPaths: readonly string[];
    readonly studentShadow: string;
    readonly pulse: ReadonlySet<string>;
}

export function academyFinalAllocPageView(flow: AcademyFinalAllocFlow, input: AcademyFinalAllocPageInput): AcademyFinalAllocPageView {
    const t = (key: string, params: Readonly<Record<string, string | number>> = {}): string => {
        const text = input.lookup(key);
        return fillParams(text && text !== key ? text : ACADEMY_FINAL_ALLOC_PAGE_FALLBACK_ZH_TW[key] ?? key, params);
    };
    const v = flow.view();
    const sid = v.ougiParams.skillId;
    return {
        title: t(v.titleKey),
        remaining: t(v.remainingKey, v.remainingParams),
        rows: v.rows.map((r) => ({ key: r.key, name: t(r.labelKey), before: r.before, after: r.after, canAdd: r.canAdd, canRemove: r.canRemove })),
        ougiTitle: t(v.ougiTitleKey),
        ougiText: t(v.ougiTextKey, { skillId: sid ? (input.skillName?.(sid) ?? sid) : '' }),
        note: flow.warning
            ? t('ui.academy.finalalloc.warn_unspent', { remaining: v.remainingParams.remaining })
            : t('ui.academy.finalalloc.must_finish'),
        warning: flow.warning,
        resetLabel: t(flow.warning ? 'ui.academy.finalalloc.warn_no' : v.resetKey),
        recommendLabel: t('ui.academy.finalalloc.recommend'),
        confirmLabel: t(flow.warning ? 'ui.academy.finalalloc.warn_yes' : v.confirmKey),
        canRecommend: !flow.warning && v.rows.some((r) => canAddPoint(flow.state, r.key)),
        studentPaths: input.studentPaths,
        studentShadow: input.studentShadow,
        pulse: input.pulse,
    };
}
