// @spec-source → 使用者裁定 2026-12-25（全遊戲只有一套武將圖讀取器）；規格-武將圖統一讀取器-1225
/**
 * GeneralArt — 武將圖的唯一讀取入口。各組只呼叫，不另寫路徑或載入。
 *
 * - GeneralArt.load(id, kind)：回傳 { frame, isPlaceholder }。沒有正式圖一律回男女剪影（不借別人的圖、不裁立繪）。
 * - 有沒有正式圖由 data/general-art-manifest.json 回答；清單讀不到時才直接試路徑。
 * - 拿到的圖不用了要 GeneralArt.release(result)（或用 opts.tags 再 releaseByTag）；
 *   掛在節點上的顯示請用 ui/components/GeneralArtView，會自己歸還。
 */
import type { SpriteFrame } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import type { BustHint } from '../../core/systems/GeneralBustCrop';
import {
    GENERAL_ART_MANIFEST_JSON,
    avatarPlaceholderPath,
    generalArtCandidates,
    generalIdFromKey,
    manifestHasArt,
    type GeneralArtKind,
    type GeneralArtManifest,
} from '../../core/systems/GeneralArtPaths';
import { ensureGeneralArtConfig, generalGenderOf, generalRawNameOf } from './GeneralAvatarLoader';

export type { GeneralArtKind };

export interface GeneralArtOptions {
    /** 沒有這一種圖時改用全身立繪（大招半身、戰鬥立繪原本的行為）；預設不退 */
    fallbackToFull?: boolean;
    /** 交給 ResourceManager 的借用標籤（例如 BATTLE_ART_TAG）；之後資源範圍（scope）也走這裡接 */
    tags?: string[];
}

export interface GeneralArtResult {
    frame: SpriteFrame | null;
    isPlaceholder: boolean;
    /** 實際拿到哪一種正式圖（fallbackToFull 時可能是 'full'）；暫代像沒有 */
    sourceKind?: GeneralArtKind;
    /** 載入用的資源路徑；歸還時用 */
    path?: string;
}

let _manifest: Promise<GeneralArtManifest | null> | null = null;

function loadManifest(): Promise<GeneralArtManifest | null> {
    if (!_manifest) {
        const loading: Promise<GeneralArtManifest | null> = services().resource.loadJson(GENERAL_ART_MANIFEST_JSON)
            .then((raw: any) => (raw?.kinds ? raw as GeneralArtManifest : null))
            .catch(() => null);
        _manifest = loading;
        // 讀失敗不記住，下次再試
        void loading.then((m) => { if (!m && _manifest === loading) _manifest = null; });
    }
    return _manifest;
}

async function loadFrame(path: string, kind: GeneralArtKind | null, opts: GeneralArtOptions): Promise<SpriteFrame | null> {
    // Q 頭的 png 是 texture 型（沒有 spriteFrame 子資源），直接走貼圖
    return services().resource
        .loadSpriteFrame(path, { tags: opts.tags, preferTextureFallback: kind === 'qhead' })
        .catch(() => null);
}

export const GeneralArt = {
    async load(id: string, kind: GeneralArtKind, opts: GeneralArtOptions = {}): Promise<GeneralArtResult> {
        await ensureGeneralArtConfig();
        const artId = generalIdFromKey(id ?? '');
        if (artId) {
            const manifest = await loadManifest();
            const kinds: GeneralArtKind[] = opts.fallbackToFull && kind !== 'full' ? [kind, 'full'] : [kind];
            for (const sourceKind of kinds) {
                if (manifest && !manifestHasArt(manifest, artId, sourceKind)) continue;
                for (const path of generalArtCandidates(artId, sourceKind)) {
                    const frame = await loadFrame(path, sourceKind, opts);
                    if (frame) return { frame, isPlaceholder: false, sourceKind, path };
                }
            }
        }
        const path = avatarPlaceholderPath(await generalGenderOf(artId));
        const frame = await loadFrame(path, null, opts);
        return { frame, isPlaceholder: true, path: frame ? path : undefined };
    },

    /** 歸還 load 借到的圖。用 opts.tags 借的改用 releaseByTag，不要兩邊都還。 */
    release(result: GeneralArtResult | null | undefined): void {
        if (result?.frame && result.path) services().resource.releaseAsset(result.path);
    },

    /** 暫代像上的名字：武將原名（繁中）；查不到回武將 id。譯名由畫面層查。 */
    async rawName(id: string): Promise<string> {
        const artId = generalIdFromKey(id ?? '');
        return (await generalRawNameOf(artId)) ?? artId;
    },

    /** 測試用：清掉清單快取。 */
    resetForTest(): void {
        _manifest = null;
        _hintDocs = null;
    },
};

/**
 * 只借這一種正式圖（開場少年的 Q 版用）：沒有就回 null，不退全身、不回剪影；借到的用 GeneralArt.release 還。
 */
export async function loadExactArt(id: string, kind: GeneralArtKind): Promise<GeneralArtResult | null> {
    const result = await GeneralArt.load(id, kind);
    if (result.isPlaceholder || !result.frame) {
        GeneralArt.release(result);
        return null;
    }
    return result;
}

type GeneralArtLoader = Pick<typeof GeneralArt, 'load' | 'release'>;

/**
 * 畫面顯示用的載入順序（GeneralArtView 用；load() 本身行為不變）。
 * bust：半身圖 → 同一人全身立繪（sourceKind 'full'，由元件遮罩只露上半身）→ 頭像 → 剪影。其他種類同 load。
 */
export async function loadViewArt(
    loader: GeneralArtLoader, id: string, kind: GeneralArtKind, opts?: GeneralArtOptions,
): Promise<GeneralArtResult> {
    if (kind !== 'bust') return loader.load(id, kind, opts);
    const result = await loader.load(id, 'bust', { ...opts, fallbackToFull: true });
    if (!result.isPlaceholder) return result;
    const avatar = await loader.load(id, 'avatar', opts);
    if (avatar.isPlaceholder) {
        loader.release(avatar);
        return result;
    }
    loader.release(result);
    return avatar;
}

let _hintDocs: Promise<[any, any, any]> | null = null;

/** 全身立繪裁半身用的對準資料（原圖比例）；讀不到的欄位留空，走預設值。 */
export async function bustHintOf(id: string): Promise<BustHint> {
    const read = (path: string) => services().resource.loadJson(path).catch((): null => null);
    _hintDocs ??= Promise.all([
        read('data/general-bust-crop-overrides'), read('data/general-avatar-crops'), read('data/general-portrait-bounds'),
    ]);
    const [overrides, crops, bounds] = await _hintDocs;
    const artId = generalIdFromKey(id ?? '');
    const b = bounds?.portraits?.[artId];
    const face = crops?.crops?.[artId]?.face;
    const hint: BustHint = {};
    if (b?.w && b?.h) {
        if (b.headTop !== undefined) hint.headTop = b.headTop / b.h;
        if (b.headCx !== undefined) hint.headCx = b.headCx / b.w;
        // 標記超出圖框代表是舊版原圖量的，不採用
        if (face && face.chin <= b.h && face.cx <= b.w) {
            hint.eyeY = face.eyeY / b.h;
            hint.cx = face.cx / b.w;
        }
    }
    return { ...hint, ...overrides?.entries?.[artId] };
}

/**
 * 一個顯示位置的借圖管理：快速切換時只認最後一次要求，過期的與換掉的圖都歸還。
 */
export class GeneralArtSlot {
    private _seq = 0;
    private _held: GeneralArtResult | null = null;

    constructor(private readonly loader: GeneralArtLoader = GeneralArt) {}

    /** 回傳 null 表示這次要求已被後來的要求取代（圖已歸還），呼叫端什麼都不做。 */
    async request(id: string, kind: GeneralArtKind, opts?: GeneralArtOptions): Promise<GeneralArtResult | null> {
        const seq = ++this._seq;
        const result = await this.loader.load(id, kind, opts);
        if (seq !== this._seq) {
            this.loader.release(result);
            return null;
        }
        this.loader.release(this._held);
        this._held = result;
        return result;
    }

    /** 清空位置並歸還手上的圖；進行中的載入回來後也會被丟掉。 */
    clear(): void {
        this._seq++;
        this.loader.release(this._held);
        this._held = null;
    }
}
