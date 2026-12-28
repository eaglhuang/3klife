/**
 * RedLetterGameSource — 紅顏來信的遊戲端只讀 adapter（預設關閉，未接入任何場景）
 *
 * 從 GameSession 真資料讀：交情、心情、年齡、最近互動（戰役日誌）、本季與上季大事、時間。
 * 只讀：不寫存檔、不改 GameSession、不新增存檔欄位。
 * 沒有來源的欄位回 NaN／null（不補假值）；資料缺的信直接不寄（composeRedLetterFromSession 回 null）。
 *
 * 來源對照（見 大事來源表.md）：
 *   - 交情：pairAffinity(當家, 人物)，夾到 0～100。「當家」＝ leadGeneralId（玩家角色的代表武將）。
 *   - 心情：mindMoodOf（EAGER／HIGH→high、LOW→low、NORMAL→normal；不在名冊→null）。
 *   - 年齡：actualAgeOf（人物與當家）。
 *   - 最近互動：日誌 BATTLE_WIN／BATTLE_LOSE 且相關武將含人物 → kind battle。
 *     送禮：lordDeeds kind=gift（GameSession.lordBondRecent）→ kind gift（季＝記錄的季）。
 *     陪練：lordDeeds kind=practice → kind practice（句子只寫「你陪我練」類）。
 *     聊天：friendshipActionLog 的 life_grab_talk 計數（只存最後一季）→ kind chat（句子只說這一季／上一季）。
 *     work／festival 目前沒有可讀的來源，不產生；逛街、喝茶、相遇、節日、工作、探望一律不產生。
 *   - 大事：GameSession.redLetterMajorEvents（喪事、成婚、勝敗；窗口與優先序在 majorForLetter）。
 *   - 基礎信任：沒有來源，回 null（用 content 的預設）。
 *   - 時間：currentSeason 1～4 → 春夏秋冬；today＝totalSeasonsElapsed×90。
 */
import type { GameSession } from '../managers/GameSession';
import {
    composeFromGame,
    RED_LETTER_BRIDGE_ENABLED,
    type RedLetterGameSource,
} from './RedLetterGameBridge';
import type { RedLetterComposeResult, RedLetterContent, RedLetterEntry, RedLetterSeason } from './RedLetterComposer';
import type { RedLetterInteraction, RedLetterKind } from './RedLetterLogic';
import { allowedRedLetterKinds } from './RedLetterLogic';
import { ATTITUDE_DAYS_PER_SEASON } from './RedLetterAttitude';
import { SEASONS_PER_YEAR } from './GameClock';

/** adapter 需要的 GameSession 讀取面（型別層只取這幾個，方便測試用假件） */
export type RedLetterSessionPort = Pick<
    GameSession,
    'gameTime' | 'leadGeneralId' | 'pairAffinity' | 'actualAgeOf' | 'mindMoodOf' | 'queryJournal' | 'redLetterMajorEvents'
    | 'lordBondRecent' | 'friendshipActionCounterOf'
>;

/** 聊天的來源行為代號（玩家↔武將，生活圈抓放：對方開口說話） */
export const RED_LETTER_CHAT_ACTION_ID = 'life_grab_talk';
/** 主公帶武將練功的紀錄種類（lordBondRecord kind） */
const LORD_PRACTICE_KIND = 'practice';
const LORD_GIFT_KIND = 'gift';

const SEASON_OF: Readonly<Record<number, RedLetterSeason>> = { 1: 'spring', 2: 'summer', 3: 'autumn', 4: 'winter' };

/** 日誌時間戳（YYYY-SS-01T…，SS 為季序）換成累計季數；與 GameSession.redLetterMajorEvents 同一換算 */
function journalSeasonOf(session: RedLetterSessionPort, timestamp: string): number | null {
    const m = /^(\d{4})-(\d{2})/.exec(timestamp);
    if (!m) return null;
    const t = session.gameTime;
    const nowSeason = t.currentYear * SEASONS_PER_YEAR + t.currentSeason;
    return t.totalSeasonsElapsed - (nowSeason - (Number(m[1]) * SEASONS_PER_YEAR + Number(m[2])));
}

/** 只讀 adapter：實作 RedLetterGameSource */
export function redLetterGameSourceOf(session: RedLetterSessionPort): RedLetterGameSource {
    return {
        friendship(personId: string): number {
            const lead = session.leadGeneralId;
            if (!lead || lead === personId) return Number.NaN;
            const v = session.pairAffinity(lead, personId);
            return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : Number.NaN;
        },
        trustBase: () => null,
        season: (): RedLetterSeason => SEASON_OF[session.gameTime.currentSeason] ?? 'spring',
        mood(personId: string) {
            const m = session.mindMoodOf(personId);
            if (m === undefined) return null;
            if (m === 'LOW') return 'low';
            return m === 'HIGH' || m === 'EAGER' ? 'high' : 'normal';
        },
        interactions(personId: string): readonly RedLetterInteraction[] {
            const out: RedLetterInteraction[] = [];
            for (const e of session.queryJournal()) {
                if (!e.relatedGeneralUids.includes(personId)) continue;
                if (!e.entryId.startsWith('BATTLE_WIN-') && !e.entryId.startsWith('BATTLE_LOSE-')) continue;
                const season = journalSeasonOf(session, e.timestamp);
                if (season === null) continue;
                out.push({ personId, kind: 'battle', day: season * ATTITUDE_DAYS_PER_SEASON, id: e.entryId });
            }
            // 送禮、陪練：主公互動明細（只讀；records 由新到舊，id 取序號，綁定用）
            const deeds = session.lordBondRecent(personId, 200, (r) => r.kind === LORD_GIFT_KIND || r.kind === LORD_PRACTICE_KIND);
            deeds.forEach((r, i) => {
                out.push({
                    personId,
                    kind: r.kind === LORD_GIFT_KIND ? 'gift' : 'practice',
                    day: r.season * ATTITUDE_DAYS_PER_SEASON,
                    id: `lord.${r.kind}.${r.season}.${r.minute}.${i}`,
                });
            });
            // 聊天：只有最後一季（計數表只存每季次數與最後季）
            const chat = session.friendshipActionCounterOf(personId, RED_LETTER_CHAT_ACTION_ID);
            if (chat) out.push({ personId, kind: 'chat', day: chat.last * ATTITUDE_DAYS_PER_SEASON, id: `chat.${personId}.${chat.last}` });
            return out;
        },
        age(personId: string): number | null {
            return session.actualAgeOf(personId) ?? null;
        },
        playerAge(): number | null {
            const lead = session.leadGeneralId;
            return lead ? (session.actualAgeOf(lead) ?? null) : null;
        },
        today(): number {
            return session.gameTime.totalSeasonsElapsed * ATTITUDE_DAYS_PER_SEASON;
        },
        majorEvents(personId: string) {
            return session.redLetterMajorEvents(personId);
        },
    };
}

/** 寄信前的資料檢查：交情、心情、今天都要有；缺任一就不寄 */
export function redLetterDataReady(src: RedLetterGameSource, personId: string): boolean {
    return Number.isFinite(src.friendship(personId)) && src.mood(personId) !== null && Number.isFinite(src.today());
}

/** 這位人物可寫的信件種類（浪漫類需雙方滿 ADULT_ONLY_AGE；未滿或年齡不明只有普通問候） */
export function redLetterKindsOf(src: RedLetterGameSource, personId: string): RedLetterKind[] {
    return allowedRedLetterKinds(src.playerAge(), src.age(personId));
}

/**
 * 遊戲端拼信（只讀）：旗標關閉、資料缺、或拼不出來 → null（不寄，不寫任何紀錄）。
 * 旗標預設 RED_LETTER_BRIDGE_ENABLED＝false；呼叫端要明確傳 true 才會拼。
 */
export function composeRedLetterFromSession(
    session: RedLetterSessionPort,
    content: RedLetterContent,
    personId: string,
    seq: number,
    history: readonly RedLetterEntry[],
    recent: readonly (readonly string[])[],
    rng: () => number,
    enabled: boolean = RED_LETTER_BRIDGE_ENABLED,
): RedLetterComposeResult | null {
    if (!enabled) return null;
    const src = redLetterGameSourceOf(session);
    if (!redLetterDataReady(src, personId)) return null;
    return composeFromGame(src, content, personId, seq, history, recent, rng, enabled);
}
