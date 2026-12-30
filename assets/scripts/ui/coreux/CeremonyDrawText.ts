// @spec-source → 典禮抽籤頁新版型（PROG-2-12462），設計圖 ux-v4 ux_ceremony_draw_*_v4
/** CeremonyDrawText — 典禮抽籤頁的繁中備援文字；ui.cdraw.* 與 i18n-requests/PROG-2-12462.json 同值（測試比對），其餘是沿用的既有文字。 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const CEREMONY_DRAW_TEXT = Object.freeze({
    'life.panel.backToLobby': '回大廳',
    'ui.guide.name': '阿米',
    'ui.yearEnd.lot.tube': '求籤',
    'ui.cdraw.title': '年終典禮・許願抽籤',
    'ui.cdraw.btn.draw': '抽一支',
    'ui.cdraw.btn.again': '再抽一支',
    'ui.cdraw.btn.keep': '收下',
    'ui.cdraw.grade': '【 {0}籤 】',
} as const);

export type CeremonyDrawTextKey = keyof typeof CEREMONY_DRAW_TEXT;
export type CeremonyDrawT = UxT<CeremonyDrawTextKey>;
export function ceremonyDrawText(lookup?: UxLookup): CeremonyDrawT { return uxText(CEREMONY_DRAW_TEXT, lookup); }
