// 諸侯來訪互動的資源寫回（純邏輯，不依賴 cc）：玩家資源（金錢、糧草）與諸侯邦交（relation）。
// 只呼叫既有介面：錢包的 grant／spend、GameSession 的 adjustFood、RivalNations 的 setRivals 與 clampRelation。
import type { RivalWorld } from '../../core/systems/RivalNations';
import { clampRelation } from '../../core/systems/RivalAiDiplomacy';
import type { PlayerDelta } from './LordInteractionController';

/** 玩家資源的寫入口（由場景接上錢包與 GameSession）。 */
export interface PlayerResourcePort {
    goldOwned(): number;
    grantGold(amount: number): unknown;
    /** 扣款（場景端走 api.cmd 的 wallet.spend，非同步；不夠時由指令端拒絕）。 */
    spendGold(amount: number): unknown;
    adjustFood(delta: number): void;
}

/**
 * 把玩家資源差額套到錢包與糧草。
 * 金錢不會扣成負數：不夠就扣到 0；只處理 gold 與 food，其他 stat 不動。
 */
export function applyPlayerDeltaTo(delta: PlayerDelta, port: PlayerResourcePort): void {
    const gold = delta.gold ?? 0;
    if (gold > 0) port.grantGold(gold);
    else if (gold < 0) {
        const spend = Math.min(-gold, Math.max(0, port.goldOwned()));
        if (spend > 0) port.spendGold(spend);
    }
    const food = delta.food ?? 0;
    if (food !== 0) port.adjustFood(food);
}

/** 諸侯效果（factionId 為 NATION id）寫回季報的 RivalWorld：目前只處理 relation；回傳新世界（不改原物件）。 */
export function applyNationDeltaToWorld(world: RivalWorld, factionId: string, stat: string, delta: number): RivalWorld {
    if (stat !== 'relation' || delta === 0) return world;
    if (!world.nations.some((n) => n.id === factionId)) return world;
    return {
        ...world,
        nations: world.nations.map((n) => (n.id === factionId ? { ...n, relation: clampRelation(n.relation + delta) } : n)),
    };
}

/**
 * 同一次選擇的黃金、糧草、邦交寫在同一筆存檔：黃金走非同步指令，扣完才放行。
 * 邦交寫回是呼叫端緊接著同步做的，放行排在微任務之後，一併涵蓋。
 */
export function applyPlayerDeltaHeld(delta: PlayerDelta, port: PlayerResourcePort, hold?: () => () => Promise<void>): void {
    const release = hold?.();
    const waiting: unknown[] = [];
    try {
        applyPlayerDeltaTo(delta, {
            goldOwned: () => port.goldOwned(),
            grantGold: (amount) => waiting.push(port.grantGold(amount)),
            spendGold: (amount) => waiting.push(port.spendGold(amount)),
            adjustFood: (food) => port.adjustFood(food),
        });
    } finally {
        void Promise.all(waiting).finally(() => release?.());
    }
}
