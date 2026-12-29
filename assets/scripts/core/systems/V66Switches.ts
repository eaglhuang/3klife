/**
 * V66Switches — v66 併入前先關著的行為（總PM 2026-12-28 裁定）：關著時和 v65 完全相同。
 * 開法：預覽網址 ?名稱=1；裁定要開時把 V66_DEFAULTS 對應的值改成 true。
 */
import { previewSearch } from './PreviewUrl';

export type V66Switch = 'rumorHold' | 'eraCities' | 'tallyReclaim' | 'vacateDeadPosts' | 'vacatePosts' | 'cityTribute' | 'siegeCityFall';

export const V66_DEFAULTS: Readonly<Record<V66Switch, boolean>> = Object.freeze({
    /** 上了假消息當的勢力，這一季的來犯撲空 */
    rumorHold: false,
    /** 天下大亂改看諸侯真正占的城數；重排時留住玩家的城 */
    eraCities: false,
    /** 退役武將身上的虎符收回倉庫 */
    tallyReclaim: false,
    /** 陣亡、退役、離隊（名冊沒有）、轉教官的人卸下主事、縣令、出征支援與官職；被擒者不動（總PM 2026-12-29 只同意這一半） */
    vacateDeadPosts: true,
    /** 陣亡、離隊、退役、被擒的人卸下主事、縣令、出征支援與官職（被擒也清，總PM 尚未裁） */
    vacatePosts: false,
    /** 各城收益總表、城市經驗、城市升級等城市系統（正式開關，預設關；網址 ?cityTribute=1 開、=0 關，網址優先） */
    cityTribute: false,
    /** 放著不應戰會丟城（總PM 2026-12-29 裁「不應戰會丟城」生效，預設關，總PM 未同意前不開；網址 ?siegeCityFall=1 開、=0 關）。與 ?rivalGrowth=1 任一開即丟城；兵糧、霸主、占城新聞不受此開關影響 */
    siegeCityFall: false,
});

const forced: Partial<Record<V66Switch, boolean>> = {};

/** 測試與模擬腳本用：true／false 蓋過預設，null 還原 */
export function setV66Switch(name: V66Switch, on: boolean | null): void {
    if (on === null) delete forced[name];
    else forced[name] = on;
}

/** 測試覆寫 > 網址（?名稱=1 開、?名稱=0 關，網址優先於預設）> 預設值 */
export function v66On(name: V66Switch, search: string = previewSearch()): boolean {
    const f = forced[name];
    if (f !== undefined) return f;
    const url = new RegExp(`[?&]${name}=([01])(&|$)`).exec(search);
    if (url) return url[1] === '1';
    return V66_DEFAULTS[name];
}
