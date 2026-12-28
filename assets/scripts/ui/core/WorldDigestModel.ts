// 本季天下大勢清單（預覽建置限定，網址 ?worldDigest=1，預設關）。純邏輯，不依賴 cc。
// 只讀日報已經存著的本季事件（DailyNewsState.worldNews），不改數值、不改存檔。
import { headlineOf, type WorldNewsState } from '../../core/systems/DailyWorldNews';
import { previewSearch } from '../../core/systems/PreviewUrl';

export function worldDigestOn(search: string = previewSearch()): boolean {
    return /[?&]worldDigest=1(&|$)/.test(search);
}

export interface WorldDigestRow {
    readonly text: string;
    readonly mine: boolean;
}

/** 戀愛、結親與選美類：當家未成年時不列 */
const ADULT_ONLY_HEADLINE = /marriage|beauty/i;

/** 和主公有關的排前面（日報來源原本的順序） */
export function worldDigestRows(state: WorldNewsState | undefined, locale: string, adultHousehold: boolean): WorldDigestRow[] {
    return (state?.events ?? [])
        .filter((e) => adultHousehold || !ADULT_ONLY_HEADLINE.test(e.headlineKey))
        .map((e) => ({ text: headlineOf(e, locale), mine: e.involvesPlayer }));
}
