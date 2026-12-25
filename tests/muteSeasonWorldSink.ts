/**
 * muteSeasonWorldSink.ts — 測試用：卸掉全域 session 上的季末天下演出掛鉤。
 *
 * 大廳綁定器的測試會掛上它（非同步、接的是假節點）；之後別的測試用同一個 session 換季就會丟例外。
 * 回傳還原函式；期間晚到的掛載一律忽略。
 */
import { services } from '../assets/scripts/core/managers/ServiceLoader';

export function muteSeasonWorldSink(): () => void {
    const session = services().session;
    session.setSeasonWorldSink(null);
    session.setSeasonWorldSink = () => undefined;
    return () => { delete (session as { setSeasonWorldSink?: unknown }).setSeasonWorldSink; };
}
