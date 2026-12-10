// 宣戰事件的玩家選項（純邏輯，不依賴 cc）。
// 天下層已解析好的選項效果，在這裡針對「請盟友」覆寫：找關係最好的一國（排除宣戰方），加邦交，不扣糧草。
// 係數在 lord-interaction-tuning.json 的 warChoices。
import tuningData from '../../../resources/data/world-stage/lord-interaction-tuning.json';
import type { LordInteractionEvent } from './LordInteractionController';

export interface WarChoiceRules {
    readonly allyRelationGain: number;
}

const DEFAULT_RULES = (tuningData as { warChoices?: WarChoiceRules }).warChoices ?? { allyRelationGain: 0 };

/** 是否為「諸侯對玩家宣戰」事件（kind war、對象為玩家、有選項）。 */
export function isWarOnPlayer(event: LordInteractionEvent): boolean {
    return event.kind === 'war' && event.targetFactionId === 'player' && (event.playerChoices?.length ?? 0) > 0;
}

/**
 * 覆寫宣戰事件的「請盟友」選項。bestAllyOf 回傳與玩家關係最好、且不是宣戰方的國家 id；沒有則此選項不產生效果。
 * 其他選項與非宣戰事件原樣回傳。
 */
export function resolveWarChoices(
    event: LordInteractionEvent,
    bestAllyOf: (excludeNationId: string) => string | null,
    rules: WarChoiceRules = DEFAULT_RULES,
): LordInteractionEvent {
    if (!isWarOnPlayer(event) || !event.playerChoices) return event;
    const ally = bestAllyOf(event.actorFactionId);
    const playerChoices = event.playerChoices.map((choice) => {
        if (choice.id !== 'ally') return choice;
        const effects = ally && rules.allyRelationGain > 0
            ? [{ factionId: ally, stat: 'relation', delta: rules.allyRelationGain }]
            : [];
        return { ...choice, effects };
    });
    return { ...event, playerChoices };
}
