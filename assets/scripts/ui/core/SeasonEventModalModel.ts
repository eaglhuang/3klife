/**
 * SeasonEventModalModel — turns a pending season event into the content of the shared event modal.
 * Pure: texts come from the existing season event view, cost and icon from the event definition.
 */
import { seasonEventDef, type SeasonEventEffect, type SeasonEventInstance } from '../../core/systems/SeasonPersonalityEvents';
import type { MissionIcon } from '../mission/MissionIconModel';
import type { SeasonEventView } from './SeasonEventPopupController';

export interface EventModalOption {
    readonly icon: MissionIcon;
    readonly title: string;
    /** What the choice takes away */
    readonly cost: string;
    /** What happens */
    readonly benefit: string;
}

export interface EventModalModel {
    readonly generalId: string;
    /** 立繪位置的暫代像名字：沒有立繪、載入中、載入失敗時畫它；劇情人物沒有 generalId 時就是唯一的立繪 */
    readonly standInName?: string;
    readonly heading: string;
    /** The one thing the general says */
    readonly line: string;
    readonly options: readonly [EventModalOption, EventModalOption];
    /** 劇情小卡：只有文字按鈕（沒有圖示、花費、效果）；值是按鈕數，1 時只用第一個選項 */
    readonly textOnly?: 1 | 2;
}

/** Translation with a zh-TW fallback (I18nSystem.tr) */
export type EventModalTr = (key: string, zhTW: string, ...args: string[]) => string;

function costText(effect: SeasonEventEffect, tr: EventModalTr): string {
    const parts: string[] = [];
    if (effect.costGold) parts.push(tr('ui.eventModal.cost.gold', '花費黃金 {0}', String(effect.costGold)));
    if (effect.costFood) parts.push(tr('ui.eventModal.cost.food', '花費糧草 {0}', String(effect.costFood)));
    return parts.length > 0 ? parts.join(' · ') : tr('ui.eventModal.cost.none', '不花資源');
}

function iconOf(effect: SeasonEventEffect): MissionIcon {
    if (effect.costGold) return 'gold';
    if (effect.costFood) return 'grain';
    if (effect.loyalty) return 'friend';
    if (effect.strExp) return 'generalExp';
    if (effect.fame) return 'fame';
    return 'time';
}

/** The view joins "label：note" for the old layout; the button shows the label as its own title */
function noteOf(joined: string, label: string): string {
    return joined.startsWith(`${label}：`) ? joined.slice(label.length + 1) : joined;
}

/** 花費已經寫在下一行：標題尾巴的「（黃金 -50）」拿掉，窄按鈕才不會把右括號擠到下一行 */
function withoutCost(label: string, effect: SeasonEventEffect): string {
    const amounts = [effect.costGold, effect.costFood].filter((n): n is number => !!n);
    const tail = /\s*[（(]([^（）()]*)[）)]\s*$/.exec(label);
    return tail && tail.index > 0 && amounts.some((n) => new RegExp(`[-−－]\\s*${n}(?!\\d)`).test(tail[1])) ? label.slice(0, tail.index) : label;
}

export function seasonEventModalModel(instance: SeasonEventInstance, view: SeasonEventView, tr: EventModalTr): EventModalModel {
    const def = seasonEventDef(instance.eventId);
    const option = (index: 0 | 1, label: string, note: string): EventModalOption => {
        const effect: SeasonEventEffect = def?.options[index].effect ?? {};
        return { icon: iconOf(effect), title: withoutCost(label, effect), cost: costText(effect, tr), benefit: noteOf(note, label) };
    };
    const t = view.texts;
    return {
        generalId: instance.generalId,
        standInName: instance.generalName || undefined,
        heading: t.eventTitle,
        line: t.eventDesc,
        options: [option(0, t.eventOptionALabel, t.eventNoteA), option(1, t.eventOptionBLabel, t.eventNoteB)],
    };
}
