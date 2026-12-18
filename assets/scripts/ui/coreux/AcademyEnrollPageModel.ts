/**
 * AcademyEnrollPageModel — 學府入學選人直屏的純資料模型（不依賴 cc）。
 *
 * 把控制器的入學畫面資料（EnrollViewModel）轉成 AcademyEnrollLayout 要的 AcademyEnrollView。
 * 候選列＝可入學的子嗣；傳承者兩格＝目前入學者的教官（空格顯示「（未選）」）。
 * 不新增規則、不改數值：可否入學一律沿用控制器算好的 canEnroll。
 */
import type { EnrollViewModel } from '../core/AcademyFlowView';
import type { AcademyCandidate, AcademyEnrollView } from './AcademyEnrollLayout';

export interface AcademyEnrollPageChild {
    id: string;
    name: string;
}

/**
 * 組入學選人頁的資料。
 * children 為所有可選子嗣（順序需與控制器 childIndex 一致）；enrollLabel 為「入學」鈕文字（由呼叫端給）。
 */
export function academyEnrollPageView(vm: Readonly<EnrollViewModel>, children: readonly AcademyEnrollPageChild[], enrollLabel: string): AcademyEnrollView {
    const candidates: AcademyCandidate[] = children.map((c, i) => ({
        id: c.id,
        name: c.name,
        note: '',
        picked: false,
        focus: i === vm.childIndex,
    }));
    return {
        candidates,
        heroName: vm.child?.name ?? '',
        heroId: vm.child?.id ?? '',
        lineageNames: vm.mentors.map((m) => m.name ?? ''),
        enrollLabel,
        enrollEnabled: vm.canEnroll,
    };
}

/** 頁碼文字用的目前序號與總數（沒有子嗣時回 1/1，翻頁鈕會停用） */
export function academyEnrollPager(vm: Readonly<EnrollViewModel>): { page: number; pages: number } {
    return { page: Math.max(0, vm.childIndex), pages: Math.max(1, vm.childCount) };
}
