// @spec-source → 轉蛋系統.md (doc_spec_0042)；PROG-2-2237（各池共用轉蛋畫面：切池同時換橫幅、右側內容與附加區塊）
/**
 * 轉蛋畫面切池（純流程，不依賴 cc）。
 *
 * 一次切池做完：橫幅 → 右側內容片段 → 該池在橫幅區的內容（延遲載入的區塊）→ 池的附加區塊 → 文字。
 * 文字放最後，因為區塊與片段是延遲載入，載入前節點還不存在。
 * 連點時只讓最後一次生效，前面還在載入的那次不再寫字、不再通知。
 *
 * Unity 對照：TabController.Select(index)，內容區換 SubView prefab 後再交給 Presenter 填資料。
 */
import { awaitWithTimeout } from '../../core/utils/AwaitGuard';
import { zhOnly, type ZhTr } from '../../shared/ZhTr';
import { GACHA_CONTENT_SLOT, GACHA_POOLS, GachaPoolDef, gachaPoolBannerTexts, gachaPullBarTexts } from './GachaScreenNodes';

export interface GachaPoolHostPort {
    /** 畫面文字的翻譯（缺省用繁中原文） */
    translate?: ZhTr;
    setActives(actives: Record<string, boolean>): void;
    setTexts(texts: Record<string, string>): void;
    switchLazySlot(slotId: string, fragmentId: string): Promise<boolean>;
    applyTabRegionsForFragment(fragmentId: string): Promise<void>;
    mountSection(anchor: string, fragmentId: string, replaceContent: boolean): Promise<unknown>;
}

/** 切池每個載入步驟最多等多久（毫秒）；超過就當載入失敗，用後備往下走（PROG-2-9153） */
export const GACHA_POOL_STEP_TIMEOUT_MS = 8000;

export class GachaPoolSwitcher {
    private _index = 0;
    private _seq = 0;

    constructor(
        private readonly _port: GachaPoolHostPort,
        private readonly _pools: readonly GachaPoolDef[] = GACHA_POOLS,
        /** 切池完成（內容都載好）後呼叫，供畫面填該池的動態資料 */
        private readonly _onShown?: (pool: GachaPoolDef, index: number) => void,
        /** 每個載入步驟的逾時（毫秒），測試可縮短 */
        private readonly _stepTimeoutMs: number = GACHA_POOL_STEP_TIMEOUT_MS,
        /**
         * 右側內容（原稿模板）每次掛上後立刻呼叫：模板裡寫死的保底、機率數字要在真資料回來前蓋成載入狀態（#2811 第 6 項）。
         * 連點時只有最後一次切換會呼叫。
         */
        private readonly _onContentMounted?: (pool: GachaPoolDef) => void,
    ) {}

    public get index(): number {
        return this._index;
    }

    public get pool(): GachaPoolDef {
        return this._pools[this._index];
    }

    /** 暫不開放的池（例如限定池期間外）切池時略過 */
    private _hidden: (pool: GachaPoolDef) => boolean = () => false;

    public setHidden(predicate: (pool: GachaPoolDef) => boolean): void {
        this._hidden = predicate;
    }

    /** 作廢在途的切換：畫面重建、改由新的 switcher 接手時呼叫，舊的切換不再寫入畫面（PROG-2-9037） */
    public cancel(): void {
        this._seq++;
    }

    public step(delta: number): Promise<void> {
        const count = this._pools.length;
        let next = this._index;
        for (let i = 0; i < count; i++) {
            next = (((next + delta) % count) + count) % count;
            if (!this._hidden(this._pools[next])) break;
        }
        return this.show(next);
    }

    public async show(index: number): Promise<void> {
        if (index < 0 || index >= this._pools.length) return;
        this._index = index;
        const seq = ++this._seq;
        const pool = this._pools[index];
        const actives: Record<string, boolean> = {};
        // 限定池與名將池共用橫幅節點，以節點名判斷，避免後面的池把同一節點關掉
        for (const each of this._pools) actives[each.banner] = each.banner === pool.banner;
        this._port.setActives(actives);
        // 畫面上可能還留著原稿模板或上一池的數字：資料回來前先蓋成載入狀態
        this._onContentMounted?.(pool);

        // 資源下載 404／無回應時，每一步最多等 _stepTimeoutMs；逾時當失敗，後備是照樣把文字與橫幅寫完，轉蛋不會卡住
        const guard = <T>(task: Promise<T>, fallback: T, step: string): Promise<T> =>
            awaitWithTimeout(task, this._stepTimeoutMs, fallback, { label: `gacha-pool:${pool.key}:${step}` });
        await guard(this._port.switchLazySlot(GACHA_CONTENT_SLOT, pool.contentFragment), false, 'slot');
        if (seq !== this._seq) return;
        this._onContentMounted?.(pool);
        await guard(this._port.applyTabRegionsForFragment(pool.contentFragment), undefined, 'regions');
        if (seq !== this._seq) return;
        if (pool.section) {
            await guard(this._port.mountSection(pool.section.anchor, pool.section.fragment, pool.section.replaceContent), null, 'section');
            if (seq !== this._seq) return;
        }
        this._onContentMounted?.(pool);
        const tr: ZhTr = this._port.translate ?? zhOnly;
        this._port.setTexts({ ...gachaPullBarTexts(tr), ...gachaPoolBannerTexts(pool, tr) });
        this._onShown?.(pool, index);
    }
}
