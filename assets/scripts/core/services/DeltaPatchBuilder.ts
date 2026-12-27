/**
 * DeltaPatchBuilder.ts
 * 
 * 實作 JSON Patch（RFC 6902）的 build 與 apply。
 * 提供 build(base, current): JsonPatch[] 與 apply(base, patches): object。
 * 
 * Unity 對照：類似 ScriptableObject diff，但這裡比對兩個 plain object 的差異，
 * 只紀錄「哪些欄位改了」而非整份資料，大幅減少每次同步的傳輸量。
 * 
 * RFC 6902 操作類型：add / remove / replace / move / copy / test
 * 本實作僅產生 add / remove / replace 三種操作（足夠 Save/Sync 場景）。
 * 
 * 用法：
 *   const patches = DeltaPatchBuilder.build(prevSave, currentSave);
 *   const restored = DeltaPatchBuilder.apply(prevSave, patches);
 */

export interface JsonPatch {
    op: 'add' | 'remove' | 'replace' | 'move' | 'copy' | 'test';
    path: string;   // JSON Pointer e.g. "/generals/0/str"
    value?: unknown; // 僅 add/replace/test 使用
    from?: string;   // 僅 move/copy 使用
}

export class DeltaPatchBuilder {

    /**
     * 比對 base 與 current，產生 JSON Patch 操作序列。
     * @param base    比對基準物件
     * @param current 目前狀態物件
     * @returns JSON Patch 陣列（RFC 6902）
     */
    public static build(base: unknown, current: unknown): JsonPatch[] {
        const patches: JsonPatch[] = [];
        DeltaPatchBuilder._diff(base, current, '', patches);
        return patches;
    }

    /**
     * 將 JSON Patch 序列套用至 base，回傳新物件（deep clone）。
     * @param base    比對基準物件（不會被修改）
     * @param patches JSON Patch 陣列
     * @returns 套用後的新物件
     */
    public static apply<T = unknown>(base: T, patches: JsonPatch[]): T {
        let result = DeltaPatchBuilder._deepClone(base) as Record<string, unknown>;
        for (const patch of patches) {
            result = DeltaPatchBuilder._applyPatch(result, patch) as Record<string, unknown>;
        }
        return result as T;
    }

    /**
     * 嚴格版套用：用在「把本機尚未送出的 patch 重新套到另一份存檔（例如伺服器最新版）」。
     * 與 apply 不同，路徑對不上就丟錯，不會悄悄建出破洞或半套用：
     * 只接受 add／remove／replace；路徑必須是非空的 JSON Pointer；任一段是 __proto__／constructor／prototype 一律拒絕；
     * 父節點必須存在；陣列索引需合法（add 可到 length 或 '-'，replace／remove 必須在範圍內）；
     * 物件的 replace／remove 目標必須已存在。回傳新物件，不修改 base。
     * @throws Error 任何一筆套用不了（整批作廢，呼叫端自行決定保留哪一版）
     */
    public static applyStrict<T = unknown>(base: T, patches: JsonPatch[]): T {
        const root = DeltaPatchBuilder._deepClone(base) as unknown;
        for (const patch of patches) {
            if (patch.op !== 'add' && patch.op !== 'remove' && patch.op !== 'replace') {
                throw new Error(`unsupported op: ${String(patch.op)}`);
            }
            if (typeof patch.path !== 'string' || !patch.path.startsWith('/') || patch.path === '/') {
                throw new Error(`invalid path: ${String(patch.path)}`);
            }
            const keys = patch.path.slice(1).split('/').map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));
            if (keys.some((key) => key === '__proto__' || key === 'constructor' || key === 'prototype')) {
                throw new Error(`forbidden path segment: ${patch.path}`);
            }
            let parent: unknown = root;
            for (const key of keys.slice(0, -1)) {
                if (parent === null || typeof parent !== 'object') throw new Error(`path not found: ${patch.path}`);
                if (Array.isArray(parent)) {
                    if (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= parent.length) throw new Error(`path not found: ${patch.path}`);
                    parent = parent[Number(key)];
                } else {
                    if (!Object.prototype.hasOwnProperty.call(parent, key)) throw new Error(`path not found: ${patch.path}`);
                    parent = (parent as Record<string, unknown>)[key];
                }
            }
            if (parent === null || typeof parent !== 'object') throw new Error(`parent is not a container: ${patch.path}`);
            const last = keys[keys.length - 1];
            if (Array.isArray(parent)) {
                const isAppend = last === '-' && patch.op === 'add';
                const index = isAppend ? parent.length : Number(last);
                const valid = isAppend || /^(0|[1-9][0-9]*)$/.test(last);
                const limit = patch.op === 'add' ? parent.length : parent.length - 1;
                if (!valid || index > limit) throw new Error(`array index out of range: ${patch.path}`);
                if (patch.op === 'add') parent.splice(index, 0, patch.value);
                else if (patch.op === 'remove') parent.splice(index, 1);
                else parent[index] = patch.value;
            } else {
                const record = parent as Record<string, unknown>;
                const exists = Object.prototype.hasOwnProperty.call(record, last);
                if (patch.op !== 'add' && !exists) throw new Error(`target not found: ${patch.path}`);
                if (patch.op === 'remove') delete record[last];
                else record[last] = patch.value;
            }
        }
        return root as T;
    }

    // ---- 私有輔助方法 ----

    private static _diff(
        base: unknown,
        current: unknown,
        path: string,
        patches: JsonPatch[]
    ): void {
        // 類型不同或 primitive 值不同 → replace
        if (typeof base !== typeof current || base === null !== (current === null)) {
            patches.push({ op: 'replace', path: path || '/', value: current });
            return;
        }

        if (current === null || typeof current !== 'object') {
            if (base !== current) {
                patches.push({ op: 'replace', path: path || '/', value: current });
            }
            return;
        }

        if (Array.isArray(current) && Array.isArray(base)) {
            DeltaPatchBuilder._diffArrays(base, current, path, patches);
            return;
        }

        if (Array.isArray(current) !== Array.isArray(base)) {
            patches.push({ op: 'replace', path: path || '/', value: current });
            return;
        }

        // 兩者都是 object
        const baseObj = base as Record<string, unknown>;
        const currObj = current as Record<string, unknown>;
        const allKeys = new Set([...Object.keys(baseObj), ...Object.keys(currObj)]);

        for (const key of allKeys) {
            const escapedKey = key.replace(/~/g, '~0').replace(/\//g, '~1');
            const childPath = `${path}/${escapedKey}`;
            if (!(key in baseObj)) {
                patches.push({ op: 'add', path: childPath, value: currObj[key] });
            } else if (!(key in currObj)) {
                patches.push({ op: 'remove', path: childPath });
            } else {
                DeltaPatchBuilder._diff(baseObj[key], currObj[key], childPath, patches);
            }
        }
    }

    private static _diffArrays(
        base: unknown[],
        current: unknown[],
        path: string,
        patches: JsonPatch[]
    ): void {
        // 簡化版：只比對等長或逐項 replace/add/remove
        const maxLen = Math.max(base.length, current.length);
        for (let i = 0; i < maxLen; i++) {
            const childPath = `${path}/${i}`;
            if (i >= base.length) {
                patches.push({ op: 'add', path: childPath, value: current[i] });
            } else if (i < current.length) {
                DeltaPatchBuilder._diff(base[i], current[i], childPath, patches);
            }
        }
        // 從尾端移除：patch 依序套用，索引必須由大到小，否則前一筆 splice 後其餘位移
        for (let i = base.length - 1; i >= current.length; i--) {
            patches.push({ op: 'remove', path: `${path}/${i}` });
        }
    }

    private static _applyPatch(
        obj: Record<string, unknown>,
        patch: JsonPatch
    ): Record<string, unknown> {
        const parts = patch.path.split('/').filter(p => p !== '');
        const last = parts[parts.length - 1];

        // 取得父節點
        let parent: Record<string, unknown> | unknown[] = obj;
        for (let i = 0; i < parts.length - 1; i++) {
            const key = parts[i].replace(/~1/g, '/').replace(/~0/g, '~');
            if (Array.isArray(parent)) {
                parent = (parent as unknown[])[parseInt(key)] as Record<string, unknown>;
            } else {
                parent = (parent as Record<string, unknown>)[key] as Record<string, unknown>;
            }
        }

        const realKey = last ? last.replace(/~1/g, '/').replace(/~0/g, '~') : '';

        if (patch.op === 'add' || patch.op === 'replace') {
            if (Array.isArray(parent)) {
                const idx = parseInt(realKey);
                if (patch.op === 'add') {
                    (parent as unknown[]).splice(idx, 0, patch.value);
                } else {
                    (parent as unknown[])[idx] = patch.value;
                }
            } else {
                (parent as Record<string, unknown>)[realKey] = patch.value;
            }
        } else if (patch.op === 'remove') {
            if (Array.isArray(parent)) {
                (parent as unknown[]).splice(parseInt(realKey), 1);
            } else {
                delete (parent as Record<string, unknown>)[realKey];
            }
        }

        return obj;
    }

    private static _deepClone<T>(obj: T): T {
        if (obj === null || typeof obj !== 'object') return obj;
        return JSON.parse(JSON.stringify(obj));
    }
}
