// @spec-source → 學府支援卡編組（設計 academy-ux v4 07）；派工 12/17 17:00 傳承組
/**
 * AcademySupportPageModel — 支援卡編組頁的純資料轉換與點選規則（不依賴 cc）。
 *
 * - 自有 5 格（席 1–5）：點候選卡放入，再點同一張取消；滿了不放入，提示先點掉哪一位。
 * - 第 6 席是借用格，本頁不處理（借用照舊走借用帳本）。
 * - 數值與文字全用現有資料；候選卡 id 就是卡片代號（uid），存檔只記這串代號。
 */
import type { AcademySupportCard, AcademySupportSlot, AcademySupportView } from './AcademyGradLayout';
import { OWN_SUPPORT_DECK_SIZE } from '../../core/systems/nurture/AcademyOwnSupportDeck';

export interface SupportPageInput {
    /** 可選的候選卡（自有卡） */
    cards: readonly AcademySupportCard[];
    /** 目前已放入自有 5 格的卡片代號（順序＝席次） */
    picked: readonly string[];
    candPage?: number;
    hint?: string;
}

export interface SupportToggleResult {
    picked: string[];
    /** 滿了才有：提示先點掉哪一位 */
    hint?: string;
}

/**
 * 點一張候選卡：已在編組裡 → 取消；還沒放且未滿 → 放到最後；滿了 → 不放，提示換哪張。
 * 不改輸入。
 */
export function toggleSupportPick(picked: readonly string[], id: string, nameOf: (id: string) => string): SupportToggleResult {
    if (picked.includes(id)) return { picked: picked.filter((p) => p !== id) };
    if (picked.length >= OWN_SUPPORT_DECK_SIZE) {
        const first = picked[0];
        return { picked: [...picked], hint: `師門已滿 ${OWN_SUPPORT_DECK_SIZE} 位：先點 ${nameOf(first)} 取消，再選 ${nameOf(id)}` };
    }
    return { picked: [...picked, id] };
}

/** 自有 5 格（席 1–5）＋借用格（席 6，本頁只顯示「另計」） */
export function supportSlots(input: SupportPageInput): AcademySupportSlot[] {
    const slots: AcademySupportSlot[] = [];
    for (let i = 0; i < OWN_SUPPORT_DECK_SIZE; i++) {
        const id = input.picked[i] ?? null;
        const card = id ? input.cards.find((c) => c.id === id) : undefined;
        slots.push({ id: card ? id : null, name: card ? card.name : '空位', line: card ? card.teach : '', seat: i + 1 });
    }
    slots.push({ id: null, name: '借用', line: '', seat: OWN_SUPPORT_DECK_SIZE + 1, emptyLabel: '借用（另計）' });
    return slots;
}

export function supportPageView(input: SupportPageInput): AcademySupportView {
    const pickedSet = new Set(input.picked);
    const n = input.picked.length;
    return {
        title: '支援卡編組',
        subtitle: `師門 ${OWN_SUPPORT_DECK_SIZE + 1} 席；同一堂最多 ${OWN_SUPPORT_DECK_SIZE} 位`,
        slots: supportSlots(input),
        candidates: input.cards.map((c) => ({ ...c, picked: pickedSet.has(c.id) })),
        candPage: input.candPage,
        hint: input.hint,
        confirmLabel: `確定編組（已選 ${n} / ${OWN_SUPPORT_DECK_SIZE}）`,
        confirmEnabled: true,
    };
}
