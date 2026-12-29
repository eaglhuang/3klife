/**
 * UIBloodlineMirrorLoading — 把命鏡 state 內容套到已顯示的命鏡畫面，並依輪播名單切換（BML-05；PROG-2-2069）
 *
 * 命鏡 screen 只負責版面；state 內容（文案、英靈亮度、aura、鎖定層）由這裡依契約綁定，
 * 標題改成目前輪到的武將名。
 */
import { UIContentBinder, type ContentContractSchema } from './UIContentBinder';
import type { UITemplateBinder } from './UITemplateBinder';
import type { ContentContractRef } from './UISpecTypes';
import type { MirrorLoadingEntry } from '../../core/systems/MirrorLoadingRotation';

export const BLOODLINE_MIRROR_LOADING_SCREEN_ID = 'bloodline-mirror-loading-screen';
export const BLOODLINE_MIRROR_STATES_PATH = 'ui-spec/content/bloodline-mirror-states-v1';
export const BLOODLINE_MIRROR_CONTRACT_REF: ContentContractRef = {
    schemaId: 'bloodline-mirror-state-content',
    familyId: 'fullscreen-result',
    requiredFields: [],
};

export interface BloodlineMirrorStatesContent {
    states: Record<string, Record<string, unknown>>;
}

/** 套用一位武將的命鏡 state；content 沒有這個 state 時回傳 false 且不動畫面 */
export function applyMirrorLoadingEntry(
    binder: UITemplateBinder,
    content: BloodlineMirrorStatesContent,
    schema: ContentContractSchema | null,
    entry: MirrorLoadingEntry,
    contentBinder: UIContentBinder = new UIContentBinder(),
): boolean {
    const state = content.states?.[entry.stateId];
    if (!state) return false;
    contentBinder.bindWithSchema(binder, BLOODLINE_MIRROR_CONTRACT_REF, schema, state, { suppressUnresolvedWarnings: true });
    binder.setTexts({ HeaderTitle: entry.name });
    return true;
}

/**
 * A rotation makes the screen host destroy its nodes and build a new binder, so the carousel
 * takes a getter; null means a rebuild is in progress and nothing may be touched.
 */
export type MirrorBinderSource = UITemplateBinder | (() => UITemplateBinder | null);

export class MirrorLoadingCarousel {
    private _index = -1;

    private constructor(
        private readonly _binder: MirrorBinderSource,
        private readonly _content: BloodlineMirrorStatesContent,
        private readonly _schema: ContentContractSchema | null,
        private readonly _entries: readonly MirrorLoadingEntry[],
        private readonly _contentBinder: UIContentBinder,
    ) {}

    static async create(
        binder: MirrorBinderSource,
        content: BloodlineMirrorStatesContent,
        entries: readonly MirrorLoadingEntry[],
        contentBinder: UIContentBinder = new UIContentBinder(),
    ): Promise<MirrorLoadingCarousel> {
        const schema = await contentBinder.preloadSchema(BLOODLINE_MIRROR_CONTRACT_REF);
        return new MirrorLoadingCarousel(binder, content, schema, entries, contentBinder);
    }

    /** 換到下一位（尾端接回開頭）；名單為空或 state 缺漏時回傳 null */
    next(): MirrorLoadingEntry | null {
        if (this._entries.length === 0) return null;
        this._index = (this._index + 1) % this._entries.length;
        const entry = this._entries[this._index];
        if (!this._content.states?.[entry.stateId]) return null;
        this.refresh();
        return entry;
    }

    /** 下一位是誰（不換畫面）；名單只有一位或沒有時回傳 null */
    peek(): MirrorLoadingEntry | null {
        if (this._entries.length < 2) return null;
        const entry = this._entries[(this._index + 1) % this._entries.length];
        return this._content.states?.[entry.stateId] ? entry : null;
    }

    /** Re-apply the current entry, e.g. after the screen was rebuilt; skipped while there is no binder */
    refresh(): void {
        const entry = this._entries[this._index];
        const binder = typeof this._binder === 'function' ? this._binder() : this._binder;
        if (entry && binder) applyMirrorLoadingEntry(binder, this._content, this._schema, entry, this._contentBinder);
    }
}

/**
 * 翻譯函式（與 I18nSystem.tr 同介面）：查不到字典時回傳 zhTW 原文並填好參數，絕不回傳鍵名。
 * 載入頁可能在字典載好前就出現，所以呼叫端一律用 tr，不直接用 t。
 */
export type LoadingTextTr = (key: string, zhTW: string, ...args: (string | number)[]) => string;

const LOADING_TEXT_KEY = 'ui.loading';
const LOADING_PROGRESS_KEY = 'ui.mingjing.loading.progress';

/** 沒給翻譯函式時只回繁中原文（舊行為） */
const zhOnlyTr: LoadingTextTr = (_key, zhTW, ...args) =>
    zhTW.replace(/\{(\d+)\}/g, (m, i: string) => String(args[Number(i)] ?? m));

/** 真實場景預載進度；未知總數不偽造百分比。 */
export function sceneLoadingProgressText(completed: number, total: number, tr: LoadingTextTr = zhOnlyTr): string {
    if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(completed)) return tr(LOADING_TEXT_KEY, '載入中…');
    const percent = Math.floor(Math.max(0, Math.min(1, completed / total)) * 100);
    return tr(LOADING_PROGRESS_KEY, '載入中 {0}%', percent);
}
