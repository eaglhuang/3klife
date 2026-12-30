/**
 * 獲得 buff 特效的節點池策略（PROG-2-12223）。
 *
 * 原本 play() 在所有槽位忙碌時無上限地新建節點，重疊的 buff 越多節點越多、永不縮回。
 * 這裡規定上限：有閒置槽就重用，未達上限就新建，達上限就丟棄這次播放（視覺略少，但記憶體有界）。
 */
export const BUFF_GAIN_MAX_SLOTS = 8;

export type BuffGainSlotChoice =
    | { kind: 'reuse'; index: number }
    | { kind: 'grow' }
    | { kind: 'drop' };

export function chooseBuffGainSlot(
    slots: ReadonlyArray<{ active: boolean }>,
    maxSlots: number = BUFF_GAIN_MAX_SLOTS,
): BuffGainSlotChoice {
    const idle = slots.findIndex((slot) => !slot.active);
    if (idle >= 0) return { kind: 'reuse', index: idle };
    if (slots.length < maxSlots) return { kind: 'grow' };
    return { kind: 'drop' };
}
