// @spec-source → 主戰場UI規格書.md (doc_ui_0001)；回合開始提示改用橫幅（使用者 2026-11-06 裁決，PROG-2-1888）
/**
 * TurnBanner.ts — 回合開始橫幅的文字、配色與去抖規則（純邏輯）
 *
 * - 我方藍、敵方紅，與原本 Toast 版本同色。
 * - 去抖戳記放在全域並以陣營分開：BattleUIBridge 與 BattleSceneFlow 兩條路徑共用，同一陣營的橫幅才互擋；
 *   換陣營（我方結束後接敵方）不擋，避免敵方回合橫幅被吞掉（PROG-2-10766）。
 * - 文字走 i18n key（ui.battle.turn.player／enemy），缺譯回繁中原文。
 *
 * Unity 對照：static class 回傳顯示資料，由 View 層決定怎麼畫。
 */
import { Faction } from '../../core/config/Constants';

export interface TurnBannerSpec {
    text: string;
    rgba: readonly [number, number, number, number];
}

/** 橫幅文字翻譯器：傳入 i18n 鍵與繁中原文，缺譯時回傳原文 */
export type TurnBannerTranslate = (key: string, zh: string) => string;

const PLAYER_BANNER = { key: 'ui.battle.turn.player', zh: '我方回合開始', rgba: [90, 190, 255, 255] } as const;
const ENEMY_BANNER = { key: 'ui.battle.turn.enemy', zh: '敵方回合開始', rgba: [255, 110, 110, 255] } as const;

export function turnBannerOf(faction: Faction, tr: TurnBannerTranslate = (_key, zh) => zh): TurnBannerSpec {
    const banner = faction === Faction.Player ? PLAYER_BANNER : ENEMY_BANNER;
    return { text: tr(banner.key, banner.zh), rgba: banner.rgba };
}

export interface TurnBannerClock {
    /** 各陣營（鍵）上次顯示的時間戳 */
    __lastTurnBannerByKey?: Record<string, number>;
}

/**
 * 同一類橫幅（同一 key，即同陣營）距離上次顯示未滿 debounceMs 回傳 false；否則記下這次時間並回傳 true。
 * 不同 key 互不擋（PROG-2-10766）。
 */
export function claimTurnBannerSlot(
    now: number,
    debounceMs: number,
    key: string,
    clock: TurnBannerClock = globalThis as TurnBannerClock,
): boolean {
    const stamps = clock.__lastTurnBannerByKey ?? (clock.__lastTurnBannerByKey = {});
    const last = stamps[key];
    if (last !== undefined && now - last < debounceMs) return false;
    stamps[key] = now;
    return true;
}
