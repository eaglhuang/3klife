/**
 * StreetShopEnterModel — 街上武將進出店面的純邏輯（不依賴 cc，可直接在 tests 跑）
 *
 * 到店面門口後依機率進店（隱身）停留一段時間，時間到再出來走去下一個店面。
 * 只決定「進不進、待多久」；隱身與出現的畫面由 StreetQHeadProto 處理。
 */
import { hash01 } from '../../shared/presentation/symbol/QSymbolSystem';
import type { StreetQHeadConfig } from './StreetQHeadModel';

/** 進店結果：inside=停留秒數；null＝不進店（站在門口附近） */
export function planShopVisit(
    cfg: Pick<StreetQHeadConfig, 'enter' | 'plazaVenue'>,
    castId: string,
    venue: string,
    role: string,
    salt: number,
): number | null {
    const e = cfg.enter;
    if (!e || role !== 'stroller' || venue === cfg.plazaVenue) return null;
    if (hash01(`${castId}:enter:${venue}:${salt}`) >= e.chance) return null;
    const t = hash01(`${castId}:stay:${venue}:${salt}`);
    return e.insideMinSec + (e.insideMaxSec - e.insideMinSec) * t;
}
