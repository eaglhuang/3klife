/**
 * LifeWorkButtonPlan — 玩家大街「來打工」鈕與打工結果台詞的純邏輯（不依賴 cc）。
 * 場景只負責節點與演出；文字與按鈕寬度規則在這裡，方便測試。
 */
import { GUILD_VENUE_ID } from '../../core/life/work/GuildErrand';
import type { LifeWorkBlock } from '../../core/life/work/LifeWorkDesk';
import type { LifeWorkResult } from '../../core/life/work/LifeWork';
import { LIFE_WORK, workJobOf } from '../../core/life/work/LifeWork';
import { workEventSubtitle } from './cocos/LifeWorkZh';

/** 可以打工的店（life-work-jobs.json 的 jobs） */
export const WORK_VENUE_IDS: readonly string[] = Object.keys(LIFE_WORK.jobs);

export function isWorkVenue(venueId: string): boolean {
    return WORK_VENUE_IDS.indexOf(venueId) >= 0;
}

/** 要先玩小遊戲再結算的店（鐵匠、藥鋪採藥、渡口釣魚）；其他店直接擲結果 */
export function workUsesMiniGame(venueId: string): boolean {
    return venueId === 'mkt_smithy' || venueId === 'mkt_pharmacy' || venueId === 'out_ferry';
}

/** 阻擋原因的翻譯鍵 */
export function workBlockKey(reason: LifeWorkBlock): string {
    return `life.work.no.${reason}`;
}

/** 按鈕寬度（佔畫面寬的比例）：直式較寬，拇指好按 */
export function workButtonRel(portrait: boolean): number {
    return portrait ? 0.36 : 0.17;
}

/** 取文字：傳入的函式已含中文後備，回傳顯示用字串 */
export type WorkTextOf = (key: string) => string;

/** 按鈕兩行字：第一行「來打工」；第二行是被擋的原因，或「本季還能打工 N 次」 */
export function workButtonText(blocked: LifeWorkBlock | null, left: number, text: WorkTextOf): { title: string; sub: string } {
    const title = text('life.work.come');
    const sub = blocked ? text(workBlockKey(blocked)) : text('life.work.left').replace('{0}', String(left));
    return { title, sub };
}

/** 小玩法入口鈕：打工店叫「免費練習」（和打工賺錢分開），其他店照舊 */
export function playButtonKey(venueId: string): string {
    return WORK_VENUE_IDS.indexOf(venueId) >= 0 ? 'life.shop_game.free_practice' : 'life.shop_game.play';
}

/** 這家店的工錢字串：店有固定工錢就一個數，否則全域表的最低～最高 */
export function workWageText(venueId: string): string {
    const own = workJobOf(venueId)?.gold;
    if (typeof own === 'number') return String(own);
    const g = LIFE_WORK.gold;
    return `${Math.min(g.flop, g.ok, g.great)}～${Math.max(g.flop, g.ok, g.great)}`;
}

/** 店門頁「進店打工賺錢」鈕：整句翻譯鍵帶工錢與本季剩餘次數；left＝null 表示店裡沒有家臣 */
export function workEnterText(venueId: string, left: number | null, text: WorkTextOf, fixedWage?: number): string {
    const wage = fixedWage === undefined ? workWageText(venueId) : String(fixedWage);
    // 固定工錢＝行會雜差，付的是家族銀兩
    const head = fixedWage === undefined ? 'life.work.enter' : 'life.work.errand.enter';
    return left === null
        ? text(`${head}.need_hand`).replace('{0}', wage)
        : text(`${head}.left`).replace('{0}', wage).replace('{1}', String(left));
}

/** 結算結果：標題為成績，內文為台詞（有故事再接一段），狀態列為工錢 */
export function workResultText(r: LifeWorkResult, workerName: string, text: WorkTextOf): { title: string; body: string; status: string } {
    const title = text(`life.work.grade.${r.grade}`);
    const line = text(r.lineKey);
    const body = r.storyKey ? `${line}\n${text(r.storyKey)}` : line;
    const status = text(r.venueId === GUILD_VENUE_ID ? 'life.work.errand.pay' : 'life.work.pay').replace('{0}', workerName).replace('{1}', String(r.gold));
    return { title, body, status };
}

/** 領獎畫面的評級與副標：打工的 flop 對領獎的 fail；副標優先用打工小事件，沒有就用結算台詞／小故事（已翻好） */
export function workRewardExtra(r: LifeWorkResult, workerName: string, text: WorkTextOf): { grade: 'great' | 'ok' | 'fail'; subtitle: string; familySilver?: boolean } {
    return {
        grade: r.grade === 'flop' ? 'fail' : r.grade, subtitle: workEventSubtitle(r, text) ?? workResultText(r, workerName, text).body,
        ...(r.venueId === GUILD_VENUE_ID ? { familySilver: true } : {}),
    };
}
