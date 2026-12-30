// @spec-source → 新手開場規格書 doc_spec_0031 §19（12/09 裁決，12/10 已決項）
/**
 * TeahouseOpeningFlow — 新手茶館開場節拍的資料型別與純函式驗證器（不依賴 cc）
 *
 * - 節拍資料來自 assets/resources/data/newbie/teahouse-opening.json。
 * - 驗證器只檢查結構：節拍不斷鏈、無孤兒、無循環、引用的文字 key 都存在。
 * - 待決題以 todo 欄位列出，不算錯誤。
 *
 * Unity 對照：像一個 ScriptableObject 的步驟清單，再由一支檢查函式在編輯期確認每一步都接得上。
 */

export interface TeahouseBeatTrigger {
    type: string;
    /** type 為 afterBeat 時，指向前一拍的 id。 */
    beat?: string;
}

export interface TeahouseBeat {
    id: string;
    order: number;
    title: string;
    trigger: TeahouseBeatTrigger;
    /** 下一拍的 id；最後一拍為 null。 */
    next: string | null;
    /** 需要的介面接點名稱（僅記名稱，接線由各系統負責）。 */
    hooks: string[];
    /** 引用的文字 key（信文等現有 key 必須一字不改地引用）。 */
    textKeys: string[];
    todo: string[];
}

export interface TeahouseOpeningFlow {
    $doc?: string;
    version: number;
    status: string;
    scene: string;
    i18nPrefix: string;
    startBeat: string;
    beats: TeahouseBeat[];
    npcs?: { count: number | null; candidates: string[]; todo: string[] };
    todo: string[];
}

export interface TeahouseFlowValidation {
    ok: boolean;
    errors: string[];
    /** 依鏈結走訪的節拍 id 順序（有錯時可能不完整）。 */
    orderedBeatIds: string[];
    todos: string[];
}

function isNonEmptyString(v: unknown): v is string {
    return typeof v === 'string' && v.trim().length > 0;
}

function isStringArray(v: unknown): v is string[] {
    return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

/**
 * 驗證茶館開場節拍。
 * @param raw 任意 JSON 解析結果
 * @param existingKeys 已存在的文字 key 集合（例如 zh-TW.json 的 keys）
 */
export function validateTeahouseOpeningFlow(raw: unknown, existingKeys: ReadonlySet<string>): TeahouseFlowValidation {
    const errors: string[] = [];
    const todos: string[] = [];
    const orderedBeatIds: string[] = [];

    if (typeof raw !== 'object' || raw === null) {
        return { ok: false, errors: ['流程資料不是物件'], orderedBeatIds, todos };
    }
    const flow = raw as Partial<TeahouseOpeningFlow>;

    if (!Array.isArray(flow.beats) || flow.beats.length === 0) {
        return { ok: false, errors: ['beats 缺漏或為空'], orderedBeatIds, todos };
    }
    if (!isNonEmptyString(flow.startBeat)) {
        errors.push('startBeat 缺漏');
    }
    if (isStringArray(flow.todo)) {
        todos.push(...flow.todo);
    }

    const beats = flow.beats as TeahouseBeat[];
    const byId = new Map<string, TeahouseBeat>();

    for (const beat of beats) {
        if (typeof beat !== 'object' || beat === null) {
            errors.push('有節拍不是物件');
            continue;
        }
        if (!isNonEmptyString(beat.id)) {
            errors.push('節拍缺 id');
            continue;
        }
        if (byId.has(beat.id)) {
            errors.push(`節拍 id 重複：${beat.id}`);
            continue;
        }
        byId.set(beat.id, beat);

        if (!isNonEmptyString(beat.title)) errors.push(`${beat.id}：缺 title`);
        if (typeof beat.trigger !== 'object' || beat.trigger === null || !isNonEmptyString(beat.trigger.type)) {
            errors.push(`${beat.id}：trigger 缺 type`);
        }
        if (!isStringArray(beat.hooks) || beat.hooks.some((h) => !isNonEmptyString(h))) {
            errors.push(`${beat.id}：hooks 必須是非空字串陣列`);
        }
        if (!isStringArray(beat.textKeys)) {
            errors.push(`${beat.id}：textKeys 必須是字串陣列`);
        } else {
            for (const key of beat.textKeys) {
                if (!existingKeys.has(key)) errors.push(`${beat.id}：引用的 key 不存在：${key}`);
            }
        }
        if (isStringArray(beat.todo)) {
            for (const t of beat.todo) todos.push(`${beat.id}：${t}`);
        }
        if (beat.next !== null && !isNonEmptyString(beat.next)) {
            errors.push(`${beat.id}：next 必須是節拍 id 或 null`);
        }
    }

    // next 引用、自指、trigger.afterBeat 與前一拍一致
    const incoming = new Map<string, string>();
    for (const beat of byId.values()) {
        if (beat.next === null) continue;
        if (beat.next === beat.id) {
            errors.push(`${beat.id}：next 指向自己`);
            continue;
        }
        if (!byId.has(beat.next)) {
            errors.push(`${beat.id}：next 指向不存在的節拍 ${beat.next}`);
            continue;
        }
        if (incoming.has(beat.next)) {
            errors.push(`${beat.next}：被多個節拍指向（${incoming.get(beat.next)}、${beat.id}）`);
        }
        incoming.set(beat.next, beat.id);
    }
    for (const beat of byId.values()) {
        if (beat.trigger?.type === 'afterBeat' && beat.trigger.beat !== incoming.get(beat.id)) {
            errors.push(`${beat.id}：trigger.afterBeat（${beat.trigger.beat ?? '無'}）與實際前一拍不符`);
        }
    }

    // 從 startBeat 走鏈：必須涵蓋全部節拍、不循環、不斷鏈
    if (isNonEmptyString(flow.startBeat) && byId.has(flow.startBeat)) {
        const visited = new Set<string>();
        let cur: string | null = flow.startBeat;
        while (cur !== null) {
            if (visited.has(cur)) {
                errors.push(`鏈結循環於 ${cur}`);
                break;
            }
            const beat = byId.get(cur);
            if (!beat) {
                errors.push(`鏈結斷在 ${cur}`);
                break;
            }
            visited.add(cur);
            orderedBeatIds.push(cur);
            cur = beat.next;
        }
        for (const id of byId.keys()) {
            if (!visited.has(id)) errors.push(`孤兒節拍（無法從 startBeat 到達）：${id}`);
        }
        const last = byId.get(orderedBeatIds[orderedBeatIds.length - 1]);
        if (last && last.next !== null) errors.push('最後一拍 next 必須為 null');
    } else if (isNonEmptyString(flow.startBeat)) {
        errors.push(`startBeat 不存在：${flow.startBeat}`);
    }

    // order 欄位應與鏈結順序一致
    orderedBeatIds.forEach((id, i) => {
        const beat = byId.get(id);
        if (beat && beat.order !== i + 1) errors.push(`${id}：order（${beat.order}）與鏈結位置（${i + 1}）不符`);
    });

    return { ok: errors.length === 0, errors, orderedBeatIds, todos };
}
