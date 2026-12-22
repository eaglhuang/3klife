// @spec-source → 武將生活系統；雙人台詞接入街上自主互動
/**
 * StreetDuoLineAdapter — 把 LifeDuoLines（30 則雙人台詞）包成自主互動用的 DuoLineProvider（純邏輯，不依賴 cc）
 *
 * 街上 cast id 用底線（zhang_fei），台詞資料用連字號（zhang-fei）；這裡轉換。
 * 冷卻：同一則播過後 cooldownTurns 個時段內不再播，且不連續重播上一則（含沒有條件的 1、7、21、27 則）。
 * 好感：這裡完全不動；台詞只演出，好感沒有對應的友誼行為就不改。
 */
import { DUO_DEFAULT_COOLDOWN_TURNS, pickDuoLine } from './LifeDuoLines';
import type { DuoLine } from './LifeDuoLines';
import type { DuoLinePick, DuoLineProvider } from './StreetAutoInteractModel';

export interface DuoAdapterContext {
    /** 目前時段序號（當作回合數） */
    turn: () => number;
    /** 飽食 0..100（100＝吃飽） */
    satietyOf: (castId: string) => number;
    /** 精力 0..100 */
    energyOf: (castId: string) => number;
    cooldownTurns?: number;
}

export function castToDuoId(castId: string): string {
    return castId.replace(/_/g, '-');
}

export function createDuoLineProvider(lines: readonly DuoLine[], ctx: DuoAdapterContext): DuoLineProvider {
    const playedTurn: Record<string, number> = {};
    let lastPlayedId: string | null = null;
    return (q): DuoLinePick | null => {
        const a = castToDuoId(q.aId);
        const b = castToDuoId(q.bId);
        const line = pickDuoLine(lines, {
            presentGeneralIds: [a, b],
            venueId: q.venueId,
            satiety: Math.min(ctx.satietyOf(q.aId), ctx.satietyOf(q.bId)),
            energy: Math.min(ctx.energyOf(q.aId), ctx.energyOf(q.bId)),
            affinityOf: () => q.friendship,
            playedTurn,
            turn: ctx.turn(),
            cooldownTurns: ctx.cooldownTurns ?? DUO_DEFAULT_COOLDOWN_TURNS,
            lastPlayedId,
            rng: q.rng,
        });
        if (!line) return null;
        playedTurn[line.id] = ctx.turn();
        lastPlayedId = line.id;
        const aFirst = line.aId === a;
        return {
            id: line.id,
            aId: aFirst ? q.aId : q.bId,
            bId: aFirst ? q.bId : q.aId,
            aKey: line.lines.a,
            bKey: line.lines.b,
            positive: line.outcome === 'positive',
        };
    };
}
