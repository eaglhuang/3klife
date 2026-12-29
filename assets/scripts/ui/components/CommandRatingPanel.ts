/**
 * CommandRatingPanel — 出征編制的「綜合統兵評價」小牌與說明彈窗（預覽版加 ?commandRating=1 才開）。
 * 只給等級字不給數字；評價全部來自 CommandRatingSource，這裡不認戰力公式。
 */
import { Label, Node, UITransform, Widget } from 'cc';
import { PREVIEW } from 'cc/env';
import {
    COMMAND_GRADES, COMMAND_TROOPS, rateCommand,
    type CommandContext, type CommandRating, type CommandReasonKey, type CommandTally, type CommandTroop,
} from '../../core/systems/CommandRatingSource';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { resolveTallyStarLevel, resolveTallyTier } from '../../core/systems/TallyCardStyle';
import type { TallyCardData } from '../../shared/TallyCardContract';
import { currentScreenCssScale } from '../core/ReadableText';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { mountUiPopup, type UiPopupHandle } from '../kit/UiPopup';
import { uiInk, uiLabel, uiMaterial, uiNode, uiPx, uiString, uiWrite } from '../kit/UiKitNodes';
import type { UiText } from '../kit/UiKitTypes';

/** 只有預覽版且網址帶 commandRating=1 才顯示 */
export function commandRatingEnabled(
    preview: boolean = PREVIEW,
    search: string = (globalThis as { location?: { search?: string } }).location?.search ?? '',
): boolean {
    return preview && /[?&]commandRating=1(&|$)/.test(search);
}

const TROOP_SHORT: Readonly<Record<CommandTroop, UiText>> = {
    cavalry: { key: 'sortie.deck.troop.cavalry', zhTW: '騎' },
    infantry: { key: 'sortie.deck.troop.infantry', zhTW: '步' },
    shield: { key: 'sortie.deck.troop.shield', zhTW: '盾' },
    archer: { key: 'sortie.deck.troop.archer', zhTW: '弓' },
    pikeman: { key: 'sortie.deck.troop.pikeman', zhTW: '槍' },
    navy: { key: 'sortie.deck.troop.navy', zhTW: '水' },
    engineer: { key: 'ui.command_rating.short.engineer', zhTW: '械' },
};
const TROOP_NAME: Readonly<Record<CommandTroop, string>> = {
    cavalry: '騎兵', infantry: '步兵', shield: '盾兵', archer: '弓兵', pikeman: '槍兵', navy: '水軍', engineer: '工兵',
};
export const COMMAND_REASON_ZH: Readonly<Record<CommandReasonKey, string>> = {
    aptitude_top: '{0}適性極佳', aptitude_good: '{0}適性佳', aptitude_poor: '{0}適性不佳',
    str_high: '武力出眾', str_low: '武力偏弱', int_high: '智力出眾', int_low: '智力偏弱', lea_high: '統率出眾', lea_low: '統率偏弱',
    age_peak: '正值盛年', age_young: '年紀尚輕', age_old: '年事已高',
    troop_command: '統軍歷練加成',
    tally: '虎符助陣', tally_resonance: '虎符相合', tally_fit: '虎符搭配得宜', tally_unfit: '虎符不合地形',
    strategist: '參謀官相助', terrain_good: '熟悉這裡的地形', terrain_bad: '不熟這裡的地形',
    weather_good: '擅長這種天氣', weather_bad: '不擅長這種天氣', reincarnation: '轉生歷練',
};

export interface CommandDeckTally extends CommandTally {
    troop: string;
    name: string;
}

export interface CommandRow extends CommandRating {
    troop: CommandTroop;
    tallyName: string | null;
}

/** 卡組（依順序、已綁持有卡）換成評價要的虎符資料 */
export function commandDeckOf(cards: readonly TallyCardData[], held: Readonly<Record<string, { templateId: string }>> = {}): CommandDeckTally[] {
    return cards.map((card) => ({
        troop: card.unitType,
        name: card.unitName,
        quality: resolveTallyTier(card),
        star: resolveTallyStarLevel(card),
        templateId: card.instanceUid ? held[card.instanceUid]?.templateId : undefined,
        affinity: card.affinity,
    }));
}

/** 每個兵種一列；虎符取卡組裡該兵種的第一張。工兵只在卡組有工兵虎符時出現 */
export function commandRows(general: GeneralConfig, deck: readonly CommandDeckTally[], ctx: Omit<CommandContext, 'tally'>): CommandRow[] {
    return COMMAND_TROOPS
        .filter((troop) => troop !== 'engineer' || deck.some((t) => t.troop === troop))
        .map((troop) => {
            const tally = deck.find((t) => t.troop === troop) ?? null;
            return { troop, tallyName: tally?.name ?? null, ...rateCommand(general, troop, { ...ctx, tally }) };
        });
}

/** 小牌看哪個兵種：玩家在彈窗點過的 → 卡組第一張虎符 → 評價最高的 */
export function commandShownTroop(rows: readonly CommandRow[], picked: CommandTroop | null, deck: readonly CommandDeckTally[]): CommandTroop {
    const has = (troop: string | null | undefined): CommandRow | undefined => rows.find((r) => r.troop === troop);
    const best = [...rows].sort((a, b) => COMMAND_GRADES.indexOf(a.grade) - COMMAND_GRADES.indexOf(b.grade))[0];
    return (has(picked) ?? has(deck[0]?.troop) ?? best).troop;
}

export function commandChipText(row: Pick<CommandRow, 'troop' | 'grade'>): string {
    return uiString({ key: 'ui.command_rating.chip', zhTW: '統{0} {1}', args: [uiString(TROOP_SHORT[row.troop]), row.grade] });
}

export function commandReasonLine(troop: CommandTroop, reason: CommandRow['reasons'][number]): string {
    const name = uiString({ key: `battle.troop.${troop}`, zhTW: TROOP_NAME[troop] });
    const text = uiString({ key: `ui.command_rating.reason.${reason.key}`, zhTW: COMMAND_REASON_ZH[reason.key], args: [name] });
    return `${reason.sign > 0 ? '＋' : '－'} ${text}`;
}

export const commandEnemyUnknownText = (): string => uiString({ key: 'ui.command_rating.enemy_unknown', zhTW: '統兵 ？' });

interface Box { x: number; y: number; w: number; h: number }

/** 從主將四維那一列右端讓出小牌的位置（那一列不是按鈕）；座標都是中心點、y 向上 */
export function commandChipSplit(row: Box, cssScale: number): { row: Box; chip: Box } {
    const px = (v: number): number => v / Math.max(0.01, cssScale);
    const w = Math.max(220, px(80));
    const h = Math.max(96, px(44));
    const left = row.x - row.w / 2;
    const rowW = row.w - w - 12;
    return {
        row: { x: left + rowW / 2, y: row.y, w: rowW, h: row.h },
        chip: { x: left + row.w - w / 2, y: row.y + row.h / 2 - h / 2, w, h },
    };
}

export interface CommandRatingModel {
    name: string;
    rows: CommandRow[];
    current: CommandTroop;
}

export interface CommandRatingViewHandle {
    /** 換人、換虎符後重畫；沒有主將傳 null */
    show(statsRow: Node, model: CommandRatingModel | null): void;
    close(): void;
}

/** onPick：玩家在彈窗換了兵種 */
export function createCommandRatingView(popupHost: (from: Node) => Node, onPick: (troop: CommandTroop) => void): CommandRatingViewHandle {
    let chip: UiButtonHandle | null = null;
    let popup: UiPopupHandle | null = null;
    let model: CommandRatingModel | null = null;
    const fullWidth = new WeakMap<Node, number>();
    /** 目前畫在彈窗裡的小件；同鍵重開（彈窗沒關）時先拆掉，不重疊畫第二份 */
    let parts: { destroy(): void }[] = [];

    const close = (): void => { popup?.destroy(); popup = null; };

    const open = (from: Node): void => {
        if (!model) return;
        const draw = (): void => {
            if (!popup || !model) return;
            for (const part of parts) part.destroy();
            const { rows, current } = model;
            const content = popup.content;
            const { width, height } = popup.contentSize();
            const wide = width > height * 1.3;
            const gap = uiPx(8);
            const touch = uiPx(44);
            const cols = wide ? 2 : 3;
            const gridW = wide ? width * 0.46 : width;
            const cellW = (gridW - gap * (cols - 1)) / cols;
            const buttons = rows.map((row, i) => {
                const button = mountUiButton(content, {
                    id: `commandRating.troop_${row.troop}`, role: 'secondary', selected: row.troop === current,
                    text: { literal: commandChipText(row) },
                }, () => { if (model) { model = { ...model, current: row.troop }; draw(); onPick(row.troop); } });
                button.place(-width / 2 + cellW / 2 + (i % cols) * (cellW + gap), height / 2 - touch / 2 - Math.floor(i / cols) * (touch + gap), cellW, touch);
                return button;
            });
            const row = rows.find((r) => r.troop === current)!;
            const lines = [
                uiString({ key: 'ui.command_rating.why', zhTW: '為什麼是這個評價（{0}）', args: [commandChipText(row)] }),
                ...(row.reasons.length ? row.reasons.map((r) => commandReasonLine(row.troop, r))
                    : [uiString({ key: 'ui.command_rating.even', zhTW: '沒有特別加分或扣分' })]),
                row.tallyName
                    ? uiString({ key: 'ui.command_rating.with_tally', zhTW: '搭配虎符：{0}', args: [row.tallyName] })
                    : uiString({ key: 'ui.command_rating.no_tally', zhTW: '卡組沒有這個兵種的虎符' }),
            ];
            const gridH = Math.ceil(rows.length / cols) * (touch + gap);
            const textX = wide ? -width / 2 + gridW + gap * 2 : -width / 2;
            const textW = width / 2 - textX;
            const top = wide ? height / 2 : height / 2 - gridH;
            const lineH = Math.min(uiPx(26), (top + height / 2) / lines.length);
            const holder = uiNode(content, 'Reasons');
            lines.forEach((text, i) => {
                const label = uiLabel(holder, `Line${i}`);
                label.horizontalAlign = Label.HorizontalAlign.LEFT;
                uiInk(label, uiMaterial(content), i === 0);
                uiWrite(label, text, { x: textX + textW / 2, y: top - lineH * (i + 0.5), w: textW, h: lineH }, 15);
            });
            parts = [...buttons, holder];
        };
        popup = mountUiPopup(popupHost(from), {
            // 返回一律在右上：右上的 × 即返回，不要左下的返回鈕（共用 kit 不動）
            key: 'sortie.commandRating', size: 'full', close: { corner: true, mask: false }, back: false,
            title: { key: 'ui.command_rating.title', zhTW: '{0}的統兵評價', args: [model.name] },
        }, (event) => {
            if (event.type === 'relayout') draw();
            else if (event.type === 'close') close();
        });
        draw();
    };

    return {
        show(statsRow, next) {
            model = next;
            const box = statsRow.getComponent(UITransform);
            const parent = statsRow.parent;
            if (!box || !parent) return;
            const full = fullWidth.get(statsRow) ?? box.width;
            fullWidth.set(statsRow, full);
            const left = statsRow.position.x - box.width / 2;
            const split = commandChipSplit({ x: left + full / 2, y: statsRow.position.y, w: full, h: box.height }, currentScreenCssScale());
            box.setContentSize(split.row.w, split.row.h);
            statsRow.setPosition(split.row.x, split.row.y, 0);
            statsRow.getComponent(Widget)?.updateAlignment();
            if (!chip || !chip.node.isValid || chip.node.parent !== parent) {
                chip?.destroy();
                const made: UiButtonHandle = mountUiButton(parent, { id: 'commandRating.chip', role: 'secondary' }, () => open(made.node));
                chip = made;
            }
            chip.node.active = !!next;
            if (!next) { close(); return; }
            const row = next.rows.find((r) => r.troop === next.current)!;
            chip.update({ id: 'commandRating.chip', role: 'secondary', text: { literal: commandChipText(row) } });
            chip.place(split.chip.x, split.chip.y, split.chip.w, split.chip.h);
        },
        close,
    };
}

