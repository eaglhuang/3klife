// @spec-source → 遊戲時間系統.md（TIME-08）；新手開場規格書 §5.4（趕路倒數）：大廳季節牌點開的小卡
/**
 * SeasonPlateCardModel — 「本季效果」與「趕路倒數」兩行，給共用的 EventModalView 畫（純邏輯，不依賴 cc）。
 */
import type { CountdownState } from '../../core/systems/CountdownManager';
import { countdownStatus, shouldShowResidentIcon } from '../../core/systems/CountdownManager';
import { formatRemaining } from '../../core/systems/CountdownIconView';
import type { GameTimeState } from '../../core/systems/GameClock';
import type { TravelCountdown } from '../../core/systems/TravelCountdown';
import type { EventModalModel, EventModalTr } from './SeasonEventModalModel';
import { seasonDisplayText, seasonEffectHintText } from './SeasonTexts';

export interface SeasonPlateCardInput {
    readonly time: Pick<GameTimeState, 'currentYear' | 'currentSeason'>;
    /** 開場趕路（依時間倒數） */
    readonly countdown: Readonly<CountdownState> | null;
    /** 回合制趕路（依季數倒數） */
    readonly travel: Readonly<TravelCountdown> | null;
    readonly now: number;
    readonly leadGeneralId: string | null;
    /** 第一年冬夜襲還沒打贏（GameSession.isWinterRaidDue） */
    readonly winterRaidDue?: boolean;
}

export function seasonPlateCard(input: SeasonPlateCardInput, tr: EventModalTr): EventModalModel {
    const lookup = (key: string, ...args: string[]): string => tr(key, key, ...args);
    const travelling: string[] = [];
    if (input.countdown && shouldShowResidentIcon(input.countdown, input.now)) {
        travelling.push(tr('ui.season.card.countdown', '趕路倒數 {0}', formatRemaining(countdownStatus(input.countdown, input.now).remainingMs)));
    }
    if (input.travel && input.travel.remainingTurns > 0) {
        travelling.push(tr('ui.season.card.travel', '趕路還要 {0} 季', String(input.travel.remainingTurns)));
    }
    const none = { title: '', cost: '', benefit: '', icon: 'gold' as const };
    return {
        generalId: input.leadGeneralId ?? '',
        heading: seasonDisplayText(lookup, input.time),
        line: [
            ...(input.winterRaidDue ? [tr('story.first_year.winter_raid.plate', '今年最後一夜：黃巾殘部來襲，按出征迎戰；打贏才能進第二年')] : []),
            tr('ui.season.card.effect', '本季效果：{0}', seasonEffectHintText(lookup, input.time.currentSeason)),
            travelling.length > 0 ? travelling.join('\n') : tr('ui.season.card.no_travel', '目前沒有人在趕路'),
        ].join('\n'),
        options: [{ ...none, title: tr('ui.academy.opportunity.confirm', '知道了') }, none],
        textOnly: 1,
    };
}
