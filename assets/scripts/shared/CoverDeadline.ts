/**
 * CoverDeadline — 全螢幕蓋幕的硬上限。面板與計時器只有一份，在 build-templates/web-desktop/index.ejs
 * （原生 DOM：引擎或資源卡住也按得到）；這裡只負責呼叫。沒有那段腳本的環境（編輯器預覽、原生版）什麼都不做。
 *
 * 規則：同一個 key 以第一次 arm 起算，done 之前再 arm 不會延長；到時出現「重試／重新整理」。
 */
interface CoverPage {
    arm(key: string): void;
    done(key: string): void;
    fail(key: string): void;
    hold(key: string): void;
    resume(key: string): void;
    retry(): void;
}

const page = (): CoverPage | undefined => (globalThis as { __coverDeadline?: CoverPage }).__coverDeadline;

/** 換場到揭開畫面共用同一個 key，上限跨 LoadingScene 與戰場累計 */
const SCENE_COVER = 'scene';

export const coverDeadline = {
    arm: (): void => page()?.arm(SCENE_COVER),
    done: (): void => page()?.done(SCENE_COVER),
    fail: (): void => page()?.fail(SCENE_COVER),
    /** 停在等玩家操作的頁面（例如請轉橫）：暫停倒數，resume 後接著數剩下的時間 */
    hold: (): void => page()?.hold(SCENE_COVER),
    resume: (): void => page()?.resume(SCENE_COVER),
    /** 整頁重來；做不到回 false，呼叫端自己退回原本的重試 */
    retry: (): boolean => { const p = page(); p?.retry(); return !!p; },
};

/** 大廳自己的蓋幕：LoadingScene 換場成功就解除 scene，大廳掛面板卡住要另外數 */
const LOBBY_COVER = 'lobby';

export const lobbyCoverDeadline = {
    arm: (): void => page()?.arm(LOBBY_COVER),
    done: (): void => page()?.done(LOBBY_COVER),
    fail: (): void => page()?.fail(LOBBY_COVER),
    /** 讀檔視窗在等玩家按：暫停；按了接著數 */
    hold: (): void => page()?.hold(LOBBY_COVER),
    resume: (): void => page()?.resume(LOBBY_COVER),
};
