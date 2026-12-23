// @spec-source → 內政新畫面設計（PROG-2-12384）
/**
 * GeneralPickerLayout — 共用「下方選人列」的排版與橫向捲動計算。純邏輯，不依賴 cc。
 *
 * 座標用設計單位：橫式以 1920×886、直式以寬 780 為準，再由 scale 放大縮小。
 * 矩形的原點在選人列左上角、y 往下。橫直式各一份，螢幕變寬時只拉長對話框。
 *
 * Unity 對照：RectTransform 排版加上 RecyclingListView 的可見範圍計算。
 */
import type { GeneralRingTier } from './GeneralRingAvatarModel';
import type { GeneralDetailRarityTier } from '../../core/models/GeneralUnit';

export interface GeneralPickerRow {
    id: string;
    name: string;
    tier: GeneralRingTier;
    /** 武將稀有度，只給頭像框（AvatarFrame）決定框色；沒給時框為銅色 */
    rarityTier?: GeneralDetailRarityTier;
    gain: number;
    /** 圈上改寫別的字，例如「+34%」；空字串表示不寫數字 */
    gainText?: string;
    /** 名字下的小字：有空／商業中／現任／修業中 */
    status: string;
    tone?: 'normal' | 'busy' | 'current';
    /** 不能派的人變暗，仍可點來看原因 */
    dim?: boolean;
    /** 這位正在舉手 */
    raising?: boolean;
}

export interface GeneralPickerButton {
    id: string;
    label: string;
    primary?: boolean;
    disabled?: boolean;
}

export interface GeneralPickerView {
    title: string;
    /** 標題旁的小字；沒有 compare 時可以用到它的位置 */
    now: string;
    /** 「糧草 216 → 290　多 74」拆成三段，各自上色 */
    compare?: { before: string; after: string; diff: string; worse?: boolean } | null;
    rows: readonly GeneralPickerRow[];
    selectedId: string | null;
    /** 選到的人說的話；recommendId 有值時點對話框會跳到那一位 */
    speech?: { rank: string; line: string; /** 名字那一行靠右的字，例如成功機會 */ side?: string; recommendId?: string | null } | null;
    /** 最多三顆 */
    buttons: readonly GeneralPickerButton[];
}

export interface GeneralPickerHandlers {
    onSelect(id: string): void;
    onButton(id: string): void;
    /** 點列外的暗處 */
    onClose(): void;
}

export interface PickerRect { x: number; y: number; w: number; h: number }

export interface PickerCell { w: number; h: number; pitch: number; avatar: number; avatarY: number; nameY: number; statusY: number }

export interface PickerLayout {
    portrait: boolean;
    scale: number;
    /** 選人列本體（設計單位） */
    w: number;
    h: number;
    title: PickerRect;
    now: PickerRect;
    compare: PickerRect;
    avatar: PickerRect;
    bubble: PickerRect;
    buttons: PickerRect;
    buttonGap: number;
    /** 頭像列的可見範圍，左右到螢幕邊 */
    list: PickerRect;
    listPad: number;
    cell: PickerCell;
}

export function pickerLayout(screenW: number, screenH: number): PickerLayout {
    const portrait = screenH > screenW;
    if (portrait) {
        const scale = Math.min(screenW / 780, screenH / 900);
        const w = screenW / scale;
        return {
            portrait, scale, w, h: 774,
            title: { x: 20, y: 24, w: w * 0.4, h: 48 },
            now: { x: 20, y: 76, w: w * 0.4, h: 34 },
            compare: { x: w * 0.4 + 20, y: 36, w: w * 0.6 - 40, h: 60 },
            avatar: { x: 20, y: 126, w: 148, h: 148 },
            bubble: { x: 192, y: 124, w: w - 212, h: 158 },
            buttons: { x: 20, y: 298, w: w - 40, h: 188 },
            buttonGap: 12,
            list: { x: 0, y: 514, w, h: 236 },
            listPad: 24,
            cell: { w: 156, h: 228, pitch: 172, avatar: 118, avatarY: 76, nameY: 168, statusY: 201 },
        };
    }
    const scale = Math.min(screenW / 1920, screenH / 886);
    const w = screenW / scale;
    return {
        portrait, scale, w, h: 590,
        title: { x: 64, y: 70, w: 380, h: 56 },
        now: { x: 64, y: 130, w: 380, h: 36 },
        compare: { x: 64, y: 176, w: 390, h: 64 },
        avatar: { x: 486, y: 66, w: 170, h: 170 },
        bubble: { x: 688, y: 60, w: w - 1251, h: 178 },
        buttons: { x: w - 540, y: 46, w: 476, h: 210 },
        buttonGap: 14,
        list: { x: 0, y: 304, w, h: 268 },
        listPad: 68,
        cell: { w: 176, h: 260, pitch: 194, avatar: 134, avatarY: 86, nameY: 191, statusY: 228 },
    };
}

/** 按鈕由上到下平分；只有一顆時也維持兩顆時的高度，位置不跳動 */
export function pickerButtonRects(area: Readonly<PickerRect>, gap: number, count: number): PickerRect[] {
    const rows = Math.max(2, count);
    const h = (area.h - gap * (rows - 1)) / rows;
    return Array.from({ length: count }, (_, i) => ({ x: area.x, y: area.y + i * (h + gap), w: area.w, h }));
}

export function pickerContentWidth(layout: Readonly<PickerLayout>, count: number): number {
    return Math.max(layout.list.w, count <= 0 ? 0 : layout.listPad * 2 + (count - 1) * layout.cell.pitch + layout.cell.w);
}

/** 要載入的範圍 [first, last]：看得到的加左右各 extra 個；沒有人時 last 是 −1 */
export function pickerVisibleRange(layout: Readonly<PickerLayout>, count: number, offset: number, extra = 2): { first: number; last: number } {
    const { pitch, w } = layout.cell;
    const left = offset - layout.listPad;
    const first = Math.floor((left - w) / pitch) + 1 - extra;
    const last = Math.ceil((left + layout.list.w) / pitch) - 1 + extra;
    return { first: Math.max(0, Math.min(first, count - 1)), last: Math.min(count - 1, last) };
}

/** 節點池大小，與總人數無關：畫面寬度最多同時碰到幾格，再加左右預備 */
export function pickerPoolSize(layout: Readonly<PickerLayout>, count: number, extra = 2): number {
    return Math.min(count, Math.ceil((layout.list.w + layout.cell.w) / layout.cell.pitch) + extra * 2);
}

/** 讓第 index 位完整露出的捲動位置；本來就看得到就不動 */
export function pickerRevealOffset(layout: Readonly<PickerLayout>, count: number, offset: number, index: number): number {
    const max = pickerContentWidth(layout, count) - layout.list.w;
    const left = index * layout.cell.pitch;
    const right = left + layout.cell.w + layout.listPad * 2 - layout.list.w;
    const next = offset > left ? left : offset < right ? right : offset;
    return Math.max(0, Math.min(max, next));
}
