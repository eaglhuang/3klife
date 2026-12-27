/**
 * AmiLetterBagGate — 阿米十封名帖「什麼時候出現」與資料接口（純函式）。
 * 抽到誰、入冊、只發一次都在 GameSession；這裡只問「有沒有還沒看完的十封」。接口還沒接上時一律沒有。
 * Unity 對照：像畫面層拿到的一個唯讀介面。
 */
export interface AmiTenLetter {
    readonly id: string;
    readonly name: string;
    readonly rarity: string;
    readonly stars: number;
    readonly isNew: boolean;
}

export interface AmiLetterSource {
    /** 打贏黃巾後、還沒看完演出時回十封；否則 null。可重複呼叫、內容固定 */
    pendingAmiLetters?(): readonly AmiTenLetter[] | null;
    /** 看完或略過後呼叫；之後 pending 回 null */
    finishAmiLetters?(): Promise<void>;
}

export function amiTenLettersPending(source: AmiLetterSource): readonly AmiTenLetter[] | null {
    const letters = source.pendingAmiLetters?.() ?? null;
    return letters && letters.length > 0 ? letters : null;
}
