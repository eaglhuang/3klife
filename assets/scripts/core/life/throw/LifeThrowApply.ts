// @spec-source → docs/life-throw-events.md（生活圈抓取與丟擲相遇事件規格）；PROG-2-12564 段三 B
/**
 * LifeThrowApply.ts — 丟擲效果套用到真實數值（純邏輯，不依賴 cc）
 *
 * 只套用 summarizeThrow 攤出的 friend／mood／energy／silver（資料裡已寫的數值，不改）。
 *  - friend：配對好感（人↔人才有；放到地點不套用）。
 *  - mood：A 與 T 各自的心情（呼叫端的心情來源）。
 *  - energy：A 的精力（夾在 0～上限）。
 *  - silver：走呼叫端的錢包埠；扣款時銀兩不夠就整筆不生效，不扣成負。
 * 沒有對應真實數值的效果種類（skillxp、renown、heal、sworn、intel 等）不套用，列在 unapplied。
 * 單挑（duel）與相親（match）不在這裡處理（既有流程另接）。
 * 回傳的是「實際變化量」（撞上限或下限時會小於資料值），畫面只顯示這個值。
 */
import type { ThrowOutcome } from './LifeThrowOutcome';

export interface ThrowApplyPort {
    /** 配對好感增減（夾制由服務負責）；回實際變化量 */
    addPairFriendship(aReal: string, tReal: string, delta: number): number;
    /** 心情增減（以生活層角色 id 計）；回實際變化量 */
    addMood(lifeId: string, delta: number): number;
    /** 精力增減（夾在 0～上限）；以生活層角色 id 計（同大街 cast.id／streetEnergyRuntime 的鍵）；回變化前後的值 */
    addEnergy(lifeId: string, delta: number): { before: number; after: number };
    silverBalance(): Promise<number>;
    payOutSilver(amount: number): Promise<boolean>;
    payInSilver(amount: number): Promise<void>;
}

export interface ThrowApplyTarget { life: string; real: string }

export interface ThrowApplyInput {
    aLife: string;
    aReal: string;
    /** 人↔人才有目標；放到地點為 null */
    target: ThrowApplyTarget | null;
    outcome: ThrowOutcome;
}

export interface ThrowApplied {
    friend: number;
    moodA: number;
    moodT: number;
    /** 精力實際變化量 */
    energy: number;
    /** 精力變化前後（畫面顯示「精力 前 → 後」用） */
    energyFrom: number | null;
    energyTo: number | null;
    /** 銀兩實際變化量（正＝入帳、負＝扣款） */
    silver: number;
    /** 這次沒套用的效果種類（沒有真實數值、或缺目標） */
    unapplied: string[];
}

/** 扣款一筆銀兩；銀兩不夠或扣款失敗回 0（整筆不生效） */
async function applySilver(delta: number, port: ThrowApplyPort): Promise<number> {
    if (delta > 0) {
        await port.payInSilver(delta);
        return delta;
    }
    if ((await port.silverBalance()) < -delta) return 0;
    return (await port.payOutSilver(-delta)) ? delta : 0;
}

export async function applyThrowEffects(input: ThrowApplyInput, port: ThrowApplyPort): Promise<ThrowApplied> {
    const out: ThrowApplied = {
        friend: 0, moodA: 0, moodT: 0, energy: 0, energyFrom: null, energyTo: null, silver: 0, unapplied: [],
    };
    const o = input.outcome;
    if (!o.ok) return out;
    const t = input.target;

    if (o.friendDelta !== 0) {
        if (t) out.friend = port.addPairFriendship(input.aReal, t.real, o.friendDelta);
        else out.unapplied.push('friend');
    }
    if (o.moodA !== 0) out.moodA = port.addMood(input.aLife, o.moodA);
    if (o.moodT !== 0) {
        if (t) out.moodT = port.addMood(t.life, o.moodT);
        else out.unapplied.push('moodT');
    }
    if (o.energyA !== 0) {
        const e = port.addEnergy(input.aLife, o.energyA);
        out.energyFrom = e.before;
        out.energyTo = e.after;
        out.energy = e.after - e.before;
    }
    if (o.silver !== 0) out.silver = await applySilver(o.silver, port);

    if (o.skillXp !== 0) out.unapplied.push('skillxp');
    if (o.renown !== 0) out.unapplied.push('renown');
    if (o.heal !== 0) out.unapplied.push('heal');
    if (o.sworn !== 0) out.unapplied.push('sworn');
    for (const fx of o.others) if (out.unapplied.indexOf(fx.t) < 0) out.unapplied.push(fx.t);
    return out;
}
