/**
 * V66Switches — v66 併入前先關著的行為（總PM 2026-12-28 裁定）：關著時和 v65 完全相同。
 * 開法：預覽網址 ?名稱=1；裁定要開時把 V66_DEFAULTS 對應的值改成 true。
 */
import { previewSearch } from './PreviewUrl';

export type V66Switch = 'rumorHold' | 'eraCities' | 'tallyReclaim' | 'vacatePosts';

export const V66_DEFAULTS: Readonly<Record<V66Switch, boolean>> = Object.freeze({
    /** 上了假消息當的勢力，這一季的來犯撲空 */
    rumorHold: false,
    /** 天下大亂改看諸侯真正占的城數；重排時留住玩家的城 */
    eraCities: false,
    /** 退役武將身上的虎符收回倉庫 */
    tallyReclaim: false,
    /** 陣亡、離隊、退役、被擒的人卸下主事、縣令、出征支援與官職 */
    vacatePosts: false,
});

const forced: Partial<Record<V66Switch, boolean>> = {};

/** 測試與模擬腳本用：true／false 蓋過預設，null 還原 */
export function setV66Switch(name: V66Switch, on: boolean | null): void {
    if (on === null) delete forced[name];
    else forced[name] = on;
}

export function v66On(name: V66Switch, search: string = previewSearch()): boolean {
    return forced[name] ?? (V66_DEFAULTS[name] || new RegExp(`[?&]${name}=1(&|$)`).test(search));
}
