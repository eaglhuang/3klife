// @spec-source → 存檔同步（SYNC-06 delta）；PROG-2-11944 馬廄 stable 欄位相容
/**
 * SyncDeltaDefer — 舊伺服器不認得新存檔欄位時，把該欄位留在本機、其餘照常送出（純函式，不依賴 cc）
 *
 * 背景：伺服器白名單沒有某個頂層欄位（例如新增的 stable）時，整批 /sync/delta 會被 400 退回。
 * 做法：解析 400 訊息找出不認得的頂層欄位；看不出就把「已知的新欄位」單獨拆出去。
 * 拆出去的欄位記在「待補送欄位」，之後每次同步都用最新存檔的值再試一次；伺服器升級後就補送成功。
 */
import type { SyncJsonPatch } from '../../../../shared/protocols';

/** 這一版客戶端新增、舊伺服器可能還不認得的頂層欄位；訊息看不出是哪個欄位時，只拆這幾個 */
export const NEW_SAVE_ROOTS: readonly string[] = ['stable', 'lifeBonds', 'lifeChildren', 'lifeStory', 'lifeGossip', 'lordDict', 'lordDeeds', 'lordSum', 'lifeProfile',
    'worldCities', 'worldCityOwners', 'worldWars', 'worldPacts', 'worldLordPlans', 'worldOfficers', 'worldRulers', 'pendingAcademyYearSeasons'];

/** 必須一起延後、一起送的欄位組（字典與其明細、總結缺一不可；舊伺服器只收到明細會對不上編號） */
export const SAVE_ROOT_GROUPS: readonly (readonly string[])[] = [
    ['lordDict', 'lordDeeds', 'lordSum'],
    // 天下六欄是同一季結算出來的，缺一欄就對不起來
    ['worldCities', 'worldCityOwners', 'worldWars', 'worldPacts', 'worldLordPlans', 'worldOfficers', 'worldRulers'],
];

/** 單向依賴：lifeProfile 的對象用 lordDict 編號，字典延後它也要延後；只有它被拒時不連坐字典 */
const DICT_DEPENDENT_ROOT = 'lifeProfile';

/** 有一個欄位屬於某組，整組一起回傳；不屬於任何組的原樣 */
export function expandDeferredRoots(roots: readonly string[]): string[] {
    const out = new Set(roots);
    for (const group of SAVE_ROOT_GROUPS) {
        if (group.some((r) => out.has(r))) group.forEach((r) => out.add(r));
    }
    if (out.has('lordDict')) out.add(DICT_DEPENDENT_ROOT);
    return Array.from(out);
}

/** patch 路徑的頂層欄位名（JSON Pointer 第一段，還原 ~1 ~0）；路徑不合法回 null */
export function patchRoot(path: string): string | null {
    if (typeof path !== 'string' || !path.startsWith('/')) return null;
    const seg = path.slice(1).split('/')[0];
    return seg.replace(/~1/g, '/').replace(/~0/g, '~');
}

/** 伺服器 400 訊息指出「Patch #N … outside the save whitelist」時回該 patch 的頂層欄位；看不出回 null */
export function rejectedRootFromMessage(message: unknown, patches: readonly SyncJsonPatch[]): string | null {
    if (typeof message !== 'string') return null;
    const m = /Patch #(\d+)[^.]*outside the save whitelist/i.exec(message);
    if (!m) return null;
    const p = patches[Number(m[1])];
    return p ? patchRoot(p.path) : null;
}

/** 依頂層欄位把 patch 分成「留下來送」與「先留本機」兩批，順序不變 */
export function splitByRoots(patches: readonly SyncJsonPatch[], roots: ReadonlySet<string>): { send: SyncJsonPatch[]; held: SyncJsonPatch[] } {
    const send: SyncJsonPatch[] = [];
    const held: SyncJsonPatch[] = [];
    for (const p of patches) {
        const r = patchRoot(p.path);
        (r !== null && roots.has(r) ? held : send).push(p);
    }
    return { send, held };
}

/**
 * 補上「待補送欄位」：本次 patch 已含該欄位就不重複；沒有就以最新存檔的值整個欄位補一筆 add（add 對既有欄位等於取代）。
 * 最新存檔沒有該欄位（已清空）就略過。
 */
export function withDeferredRoots(patches: readonly SyncJsonPatch[], deferred: ReadonlySet<string>, currentSave: object): SyncJsonPatch[] {
    const out = [...patches];
    const have = new Set(out.map((p) => patchRoot(p.path)));
    for (const root of deferred) {
        if (have.has(root)) continue;
        const value = (currentSave as Record<string, unknown>)[root];
        if (value === undefined) continue;
        out.push({ op: 'add', path: `/${root.replace(/~/g, '~0').replace(/\//g, '~1')}`, value });
    }
    return out;
}
