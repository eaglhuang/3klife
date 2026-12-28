import { UCUFLogger, LogCategory } from '../utils/UCUFLogger';
import { resolveLocalizedString, resolveLocalizedStringOr, lookupLocalizedString, isPendingText } from './LocaleFallback';
import { mergeLocalePartStrings, pickPartPaths, PartFile } from './I18nPartsMerge';
import { loadLocalePref } from './LocalePref';
import { hideUnmetAmi } from './AmiPresence';
import { firstYearAlias } from './FirstYearText';
// @spec-source → 見 docs/cross-reference-index.md
import { Font, JsonAsset, resources } from "cc";

/** 語系分檔目錄（相對 resources）；檔名 {群}.{locale}.json，見 I18nPartsMerge.ts */
const PART_DIR = 'i18n/parts';

/**
 * 語系代碼 — 可隨時擴充；對應 resources/i18n/{locale}.json 的檔名
 */
export type LocaleCode = 'zh-TW' | 'zh-CN' | 'en' | 'ja';

/**
 * 字型角色 — 僅管理「語系相關 UI 字型」
 * VFX 飄字用 BMFont 不在此管理（由 FloatTextSystem.registerFont 負責）
 */
export type FontRole = 'body' | 'title';

interface LocaleAssets {
    strings: Record<string, string>;
    fonts: Partial<Record<FontRole, Font>>;
    /** 主字串檔載入失敗（此時不進快取，可重試） */
    mainFailed?: boolean;
}

/**
 * 多國語系管理系統
 *
 * 責任範圍：
 *   - 語系切換（setLocale）
 *   - 字串查詢（t(key)，支援 {0}{1} 佔位符）
 *   - 語系字型懶載入 / 卸載（Font.addRef / decRef，防記憶體洩漏）
 *   - 語系切換事件通知（onLocaleChanged）
 *
 * 不負責：
 *   - VFX 用 BMFont（由 FloatTextSystem 管理）
 *   - 複雜 ICU 格式（複數、日期格式化）
 *   - 翻譯服務的後端通訊
 *
 * Unity 對照：
 *   - setLocale     ≈ LocalizationSettings.SelectedLocaleChanged
 *   - t(key)        ≈ LocalizedString.GetLocalizedString()
 *   - getFont(role) ≈ LocalizationSettings.GetAssetTable().GetEntry<Font>()
 *   - unloadFonts   ≈ Resources.UnloadAsset（Addressables.Release）
 *
 * 資源目錄規範（見 resources/fonts/_GOVERNANCE.md）：
 *   字串：resources/i18n/{locale}.json
 *   字型：resources/fonts/locale/{locale}/{role}.ttf
 */
/** 把 {0}、{1} 換成參數；同一佔位可重複出現，沒給參數的保留原樣 */
export function fillI18nArgs(template: string, args: readonly (string | number)[]): string {
    return template.replace(/\{(\d+)\}/g, (match, index: string) => String(args[Number(index)] ?? match));
}

export class I18nSystem {
    private _locale: LocaleCode = loadLocalePref();
    private cache = new Map<LocaleCode, LocaleAssets>();
    private changeHandlers: Array<(locale: LocaleCode) => void> = [];

    get locale(): LocaleCode { return this._locale; }

    /** `locale` 的別名，供各 UI 元件統一使用 `services().i18n.currentLocale` */
    get currentLocale(): LocaleCode { return this._locale; }

    // ─────────────────────────────────────────
    //  公開 API
    // ─────────────────────────────────────────

    /**
     * 切換語系並懶載入對應字串與字型。
     * 自動卸載前一語系的字型以釋放記憶體（字串快取保留，重新切換時無需重載）。
     *
     * Unity 對照：Addressables LoadAssetAsync + 卸載前一個 AssetBundle
     */
    async setLocale(locale: LocaleCode): Promise<void> {
        if (locale === this._locale && this.cache.has(locale)) return;

        const prev = this._locale;
        this._locale = locale;

        if (!this.cache.has(locale)) {
            const assets = await this.loadLocaleAssets(locale);
            // 主字串檔載入失敗（空字典）不進快取：isLoaded 維持 false，之後 ensureLoaded 可重試，不會永遠回傳鍵名（PROG-2-12337）
            if (assets.mainFailed) {
                UCUFLogger.warn(LogCategory.DATA, `[I18nSystem] ${locale} 字串載入失敗，不快取，之後可重試`);
                return;
            }
            this.cache.set(locale, assets);
        }

        // 卸載前一語系字型（字串較小保留，字型佔記憶體較多）
        if (prev !== locale) {
            this.unloadFonts(prev);
        }

        // 一個訂閱者壞掉不能讓其他畫面停在舊語言；記下堆疊好追
        this.changeHandlers.slice().forEach(h => {
            try { h(locale); } catch (error) { UCUFLogger.warn(LogCategory.DATA, `[I18nSystem] 語系重畫失敗：${(error as Error)?.stack ?? error}`); }
        });
    }

    /** 目前語系的字串是否已載入（未載入時 t(key) 只會回傳 key） */
    get isLoaded(): boolean { return this.cache.has(this._locale); }

    /**
     * 確保目前語系字串已載入；已載入就直接返回，否則載入並通知 onLocaleChanged 訂閱者重繪。
     * 給不經大廳直接進入的場景（戰場）使用，免得所有 t(key) 都回傳鍵名（PROG-2-10124）。
     */
    async ensureLoaded(): Promise<void> {
        if (this.isLoaded) return;
        // 標題預載與 LoadingScene 可能同時呼叫：共用同一次載入，字型才不會重複 addRef
        this._ensuring ??= this.setLocale(this._locale).finally(() => { this._ensuring = null; });
        await this._ensuring;
    }
    private _ensuring: Promise<void> | null = null;

    /** 目前語系自己的字串表有沒有這個鍵（不算 zh-TW／zh-CN 回退） */
    hasOwn(key: string): boolean {
        const own = this.cache.get(this._locale)?.strings[key];
        return !!own && !isPendingText(own);
    }

    /**
     * 翻譯字串，支援 {0}{1} 佔位符。
     * 若 key 不存在，回傳 key 本身（便於除錯，不會白畫面）。
     * 文字含「待寫」（還沒寫好）回空字串，呼叫端整句略過。
     *
     * 範例：
     *   t("ui.result.victory")           → "勝利"
     *   t("ui.damage.receive", "100")    → "受到 100 點傷害"
     */
    t(key: string, ...args: (string | number)[]): string {
        const alias = firstYearAlias(key);
        if (alias) return this.tr(alias[0], alias[1], ...args);
        // doc_spec_0342 §4.2：目標語系缺條目時依 zh-TW → zh-CN 回退（只查已載入的語系），最後回傳 key
        const str = resolveLocalizedString(key, this._locale, (locale) => this.cache.get(locale as LocaleCode)?.strings);
        return this.compose(str, args);
    }

    /**
     * 保底版 t：查不到任何語系時顯示呼叫端附上的 zhTW 原文，絕不顯示 key（PROG-2-12159）。
     * 原文給空字串代表「沒有就不顯示」；含「待寫」的翻譯與原文都不顯示（回空字串）。
     * 新 key 的 zhTW 來自翻譯申請檔（i18n-requests）；缺字只記一次警告，方便翻譯管理員補譯。
     * 既有 t(key) 契約不變（缺字回傳 key，呼叫端依此判斷）。
     */
    tr(key: string, zhTWSource: string, ...args: (string | number)[]): string {
        const alias = firstYearAlias(key);
        if (alias) return this.tr(alias[0], alias[1], ...args);
        const tableOf = (locale: string) => this.cache.get(locale as LocaleCode)?.strings;
        if (lookupLocalizedString(key, this._locale, tableOf) === undefined && !this.missingWarned.has(key)) {
            this.missingWarned.add(key);
            UCUFLogger.warn(LogCategory.DATA, `[I18nSystem] 缺少翻譯，改顯示 zhTW 原文：${key}`);
        }
        if (zhTWSource === '' && lookupLocalizedString(key, this._locale, tableOf) === undefined) return '';
        return this.compose(resolveLocalizedStringOr(key, this._locale, tableOf, zhTWSource), args);
    }

    /** t／tr 的共同出口：展開 {@key} 引用（例：新手引導官代號，改名只改一處）、填參數 */
    private compose(str: string, args: readonly (string | number)[]): string {
        let blocked = false;
        const resolved = str.replace(/\{@([\w.-]+)\}/g, (_m, ref: string) => {
            const text = this.t(ref);
            blocked = blocked || text === '';
            return text;
        });
        // 引用到還沒寫好的字串：整句不顯示，不留缺字的半句
        return blocked ? '' : fillI18nArgs(hideUnmetAmi(resolved), args);
    }

    private readonly missingWarned = new Set<string>();

    /** 只展開字串中的 {@key} 引用（給版面／內容資料直接寫的文字用）；沒有引用就原樣回傳 */
    resolveRefs(text: string): string {
        return text.includes('{@') ? text.replace(/\{@([\w.-]+)\}/g, (_m, ref: string) => this.t(ref)) : text;
    }

    /**
     * 取得目前語系的指定字型角色。
     * 若字型尚未載入或語系字型不存在，回傳 null（使用 Cocos 系統預設字型）。
     *
     * 典型用法：
     *   label.font = services().i18n.getFont('body') ?? label.font;
     */
    getFont(role: FontRole): Font | null {
        return this.cache.get(this._locale)?.fonts[role] ?? null;
    }

    /**
     * 訂閱語系切換事件，回傳取消訂閱函數。
     * 請在 Component.onDestroy() 中呼叫取消訂閱，避免 Component 銷毀後仍被呼叫。
     *
     * 範例：
     *   private _unsubI18n?: () => void;
     *   onEnable()  { this._unsubI18n = services().i18n.onLocaleChanged(loc => this.refresh()); }
     *   onDestroy() { this._unsubI18n?.(); }
     */
    onLocaleChanged(handler: (locale: LocaleCode) => void): () => void {
        this.changeHandlers.push(handler);
        return () => {
            const idx = this.changeHandlers.indexOf(handler);
            if (idx >= 0) this.changeHandlers.splice(idx, 1);
        };
    }

    // ─────────────────────────────────────────
    //  私有方法
    // ─────────────────────────────────────────

    private async loadLocaleAssets(locale: LocaleCode): Promise<LocaleAssets> {
        const assets: LocaleAssets = { strings: {}, fonts: {} };

        // 字串資源（必要，找不到時回退為空字典）
        let mainStrings: Record<string, string> = {};
        try {
            mainStrings = await this.loadJson<Record<string, string>>(`i18n/${locale}`);
        } catch {
            assets.mainFailed = true;
            UCUFLogger.warn(LogCategory.DATA, `[I18nSystem] 找不到語系字串 resources/i18n/${locale}.json，t(key) 將直接回傳 key`);
        }

        // 語系分檔（resources/i18n/parts/*.{locale}.json）併入主檔；主檔優先
        const parts = await this.loadPartFiles(locale);
        const merged = mergeLocalePartStrings(locale, parts, mainStrings);
        merged.warnings.forEach(w => UCUFLogger.warn(LogCategory.DATA, w));
        assets.strings = merged.strings;

        // 語系字型（選配，找不到時靜默略過，使用系統字型）
        const fontRoles: FontRole[] = ['body', 'title'];
        await Promise.all(fontRoles.map(async (role) => {
            try {
                const font = await this.loadFont(`fonts/locale/${locale}/${role}`);
                font.addRef();  // 防止 Cocos Asset 自動 GC
                assets.fonts[role] = font;
            } catch {
                // 字型不存在時靜默略過（使用系統字型），不報錯
            }
        }));

        return assets;
    }

    private unloadFonts(locale: LocaleCode): void {
        const assets = this.cache.get(locale);
        if (!assets) return;
        // ES2015 相容：改用 Object.keys 遍歷（Object.values 需要 ES2017+）
        const roles: FontRole[] = ['body', 'title'];
        roles.forEach(role => assets.fonts[role]?.decRef());
        assets.fonts = {};
    }

    /** 只載目標語系（缺檔的群補 zh-TW）的語系分檔；目錄不存在時回傳空陣列 */
    private loadPartFiles(locale: LocaleCode): Promise<PartFile[]> {
        return new Promise((resolve) => {
            const paths = pickPartPaths(resources.getDirWithPath(PART_DIR, JsonAsset).map(info => info.path), locale);
            resources.load(paths, JsonAsset, (err: Error | null, assets: JsonAsset[]) => {
                if (err || !assets) {
                    UCUFLogger.warn(LogCategory.DATA, `[I18nSystem] 無法載入語系分檔 resources/${PART_DIR}：${err ?? 'empty'}`);
                    resolve([]);
                    return;
                }
                resolve(assets.map(asset => ({ name: asset.name, strings: asset.json as Record<string, string> })));
            });
        });
    }

    private loadJson<T>(path: string): Promise<T> {
        return new Promise((resolve, reject) => {
            resources.load(path, JsonAsset, (err, asset) => {
                if (err || !asset) { reject(err); return; }
                resolve(asset.json as T);
            });
        });
    }

    private loadFont(path: string): Promise<Font> {
        return new Promise((resolve, reject) => {
            resources.load(path, Font, (err, font) => {
                if (err || !font) { reject(err); return; }
                resolve(font);
            });
        });
    }
}
