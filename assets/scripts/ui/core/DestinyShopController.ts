// @spec-source → 轉蛋系統 §E #7 天命商店（Destiny_Shop）、UI_PITY_BIG；PROG-2-1157 邏輯、PROG-2-1158 畫面
/**
 * DestinyShopController — 天命商店兌換畫面的流程（純邏輯，不依賴 cc）
 *
 * 職責：
 *   - 列出本池可兌換的 SSR，上一位 / 下一位切換
 *   - 顯示天命值（本輪累計抽數 / 200）與可兌換次數
 *   - 兌換要按兩次：第一次只標記，第二次才真的扣資格（避免誤觸用掉 200 抽的保底）
 *
 * 所有 texts / actives / enabled 的 key 都等於 destiny-shop-main.json 的節點 id。
 *
 * Unity 對照：MVP 的 Presenter。按鈕 onClick 只呼叫 Cycle / Exchange，畫面層拿 GetView() 一次刷新。
 */
import { MENTOR_POOL_ID } from '../../core/systems/MentorSupportCatalog';
import { DESTINY_SHOP_PULLS_PER_EXCHANGE, type DestinyShopBlockReason } from '../../core/systems/DestinyShop';
import { ConfirmGate } from '../../core/systems/ConfirmGate';

export interface DestinyShopCandidate {
    id: string;
    name: string;
}

export interface DestinyShopView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

/** Translation lookup: returns the zh-TW template for `key` (the fallback is used when the key is missing). */
export type DestinyShopTr = (key: string, zhTW: string) => string;

/** zh-TW fallback text for every key the controller shows; `{0}`, `{1}` are filled in by position. */
const ZH_TW: Record<string, string> = {
    'destiny.shop.blocked.noCredit': '天命值未滿 {0}，尚無兌換資格',
    'destiny.shop.blocked.notInPool': '這位不在本池，無法兌換',
    'destiny.shop.blocked.notSsr': '天命商店只能兌換 SSR',
    'destiny.shop.tag': '▸ 天命商店',
    'destiny.shop.tag.ready': '▸ 天命商店（可兌換）',
    'destiny.shop.noShop': '此池不累計天命值',
    'destiny.shop.value': '天命值：{0}/{1}',
    'destiny.shop.withCredits': '{0} · 可換 {1} 次',
    'destiny.shop.creditsLine': '可兌換 {0} 次 · 再抽 {1} 抽得下一次',
    'destiny.shop.armed': '命運之輪已轉至盡頭——再按一次確認兌換「{0}」。',
    'destiny.shop.done': '已兌換「{0}」。',
    'destiny.shop.title': '天命商店 · {0}',
    'destiny.shop.emptyHint': '本池目前沒有可兌換的 SSR。',
    'destiny.shop.target': '兌換對象：{0}（SSR）',
    'destiny.shop.targetNone': '兌換對象：－',
    'destiny.shop.rule': '每在本池累計 {0} 抽，可任選一位本池 SSR 兌換；兌換不算抽數，資格不會過期。',
    'destiny.shop.confirm': '確認兌換',
    'destiny.shop.exchange': '兌換',
};

const zhFallbackTr: DestinyShopTr = (_key, zhTW) => zhTW;

/** Looks up a key and fills its `{n}` placeholders by position. */
function tx(tr: DestinyShopTr, key: string, ...args: Array<string | number>): string {
    const template = tr(key, ZH_TW[key]);
    return template.replace(/\{(\d+)\}/g, (match, index: string) => (Number(index) < args.length ? String(args[Number(index)]) : match));
}

export interface DestinyShopDeps {
    /** 確認防穿過用的時鐘；只有測試需要換 */
    now?(): number;
    credits(poolId: string): number;
    pullsToNext(poolId: string): number;
    /** Optional translation lookup; without it the zh-TW fallback text is used. */
    tr?: DestinyShopTr;
    /** 兌換成功 reason = null；走共通 API 時回傳 Promise（redeem 是命令） */
    exchange(poolId: string, targetId: string): { reason: DestinyShopBlockReason | null } | Promise<{ reason: DestinyShopBlockReason | null }>;
}

const BLOCK_KEY: Record<DestinyShopBlockReason, string> = {
    'no-credit': 'destiny.shop.blocked.noCredit',
    'not-in-pool': 'destiny.shop.blocked.notInPool',
    'not-ssr': 'destiny.shop.blocked.notSsr',
};

function blockText(tr: DestinyShopTr, reason: DestinyShopBlockReason): string {
    return reason === 'no-credit' ? tx(tr, BLOCK_KEY[reason], DESTINY_SHOP_PULLS_PER_EXCHANGE) : tx(tr, BLOCK_KEY[reason]);
}

/** 天命值（本輪已累計抽數）＝ 每輪抽數 − 距下次資格的抽數 */
export function destinyValue(pullsToNext: number): number {
    return DESTINY_SHOP_PULLS_PER_EXCHANGE - pullsToNext;
}

/** 教官池目前累計不到天命值（滿 200 也換不了）：使用者定案前藏顯示 */
export function hidesDestinyValue(poolId: string): boolean {
    return poolId === MENTOR_POOL_ID;
}

/** 轉蛋頁左上角入口的兩行字；hasShop = false 表示該池沒有天命商店（紅顏池） */
export function destinyBriefTexts(credits: number, pullsToNext: number, hasShop: boolean, tr: DestinyShopTr = zhFallbackTr): { tag: string; line: string } {
    if (!hasShop) return { tag: tx(tr, 'destiny.shop.tag'), line: tx(tr, 'destiny.shop.noShop') };
    const value = tx(tr, 'destiny.shop.value', destinyValue(pullsToNext), DESTINY_SHOP_PULLS_PER_EXCHANGE);
    return credits > 0
        ? { tag: tx(tr, 'destiny.shop.tag.ready'), line: tx(tr, 'destiny.shop.withCredits', value, credits) }
        : { tag: tx(tr, 'destiny.shop.tag'), line: value };
}

/** Minimum gap between the arming tap and the confirming tap (double-tap guard). */
export const DESTINY_CONFIRM_GAP_MS = 500;

/** Returns false for a tap that follows the previous accepted tap too closely. */
export function createTapGuard(minMs = DESTINY_CONFIRM_GAP_MS, now: () => number = Date.now): () => boolean {
    let last = Number.NEGATIVE_INFINITY;
    return () => {
        const at = now();
        if (at - last < minMs) return false;
        last = at;
        return true;
    };
}

/** The two halves of the credits line; portrait shows them in separate boxes. */
export function destinyCreditLines(credits: number, pullsToNext: number, tr: DestinyShopTr = zhFallbackTr): [string, string] {
    return [
        tx(tr, 'destiny.shop.value', destinyValue(pullsToNext), DESTINY_SHOP_PULLS_PER_EXCHANGE),
        tx(tr, 'destiny.shop.creditsLine', credits, pullsToNext),
    ];
}

export class DestinyShopController {
    private _poolId = '';
    private _title = '';
    private _candidates: DestinyShopCandidate[] = [];
    private _targetId: string | null = null;
    private readonly _gate: ConfirmGate;
    private _notice = '';
    private _busy = false;

    constructor(private readonly _deps: DestinyShopDeps) {
        this._gate = new ConfirmGate({ now: _deps.now ? () => _deps.now!() : undefined });
    }

    get poolId(): string {
        return this._poolId;
    }

    get targetId(): string | null {
        return this._resolve()?.id ?? null;
    }

    open(poolId: string, title: string, candidates: DestinyShopCandidate[]): void {
        this._poolId = poolId;
        this._title = title;
        this._candidates = candidates;
        this._targetId = null;
        this._gate.cancel();
        this._notice = '';
    }

    cycle(step = 1): void {
        const list = this._candidates;
        if (list.length === 0) return;
        const current = list.findIndex((c) => c.id === this.targetId);
        const base = current < 0 ? 0 : current;
        this._targetId = list[(((base + step) % list.length) + list.length) % list.length].id;
        this._gate.cancel();
        this._notice = '';
    }

    /** 第一次按只標記待確認；同一位再按一次才兌換。回傳是否真的兌換成功 */
    exchange(): boolean | Promise<boolean> {
        const current = this._resolve();
        // A redeem still in flight must not be sent twice.
        if (!current || this._busy || hidesDestinyValue(this._poolId)) return false;
        const press = this._gate.press(current.id);
        if (press === 'ignored') return false;
        if (press === 'armed') {
            this._notice = tx(this._tr(), 'destiny.shop.armed', current.name);
            return false;
        }
        const finish = ({ reason }: { reason: DestinyShopBlockReason | null }): boolean => {
            this._notice = reason ? blockText(this._tr(), reason) : tx(this._tr(), 'destiny.shop.done', current.name);
            return reason === null;
        };
        const out = this._deps.exchange(this._poolId, current.id);
        if (!(out instanceof Promise)) return finish(out);
        this._busy = true;
        return out.then(finish).finally(() => { this._busy = false; });
    }

    /** Numbers the portrait page draws as a bar and two lines. */
    progress(): { ratio: number; lines: [string, string]; hidden: boolean } {
        if (hidesDestinyValue(this._poolId)) return { ratio: 0, lines: ['', ''], hidden: true };
        const pullsToNext = this._deps.pullsToNext(this._poolId);
        return {
            ratio: destinyValue(pullsToNext) / DESTINY_SHOP_PULLS_PER_EXCHANGE,
            lines: destinyCreditLines(this._deps.credits(this._poolId), pullsToNext, this._tr()),
            hidden: false,
        };
    }

    getView(): DestinyShopView {
        const current = this._resolve();
        const credits = this._deps.credits(this._poolId);
        const pullsToNext = this._deps.pullsToNext(this._poolId);
        const list = this._candidates;
        const tr = this._tr();

        const texts: Record<string, string> = {
            dshopTitle: tx(tr, 'destiny.shop.title', this._title),
            dshopPager: current ? `${list.indexOf(current) + 1} / ${list.length}` : '0 / 0',
            dshopCredits: hidesDestinyValue(this._poolId) ? '' : destinyCreditLines(credits, pullsToNext, tr).join(' · '),
            dshopEmptyHint: tx(tr, 'destiny.shop.emptyHint'),
            dshopTarget: current ? tx(tr, 'destiny.shop.target', current.name) : tx(tr, 'destiny.shop.targetNone'),
            dshopRule: hidesDestinyValue(this._poolId) ? '' : tx(tr, 'destiny.shop.rule', DESTINY_SHOP_PULLS_PER_EXCHANGE),
            exchangeDestinyLabel: current && this._gate.isArmed(current.id) ? tx(tr, 'destiny.shop.confirm') : tx(tr, 'destiny.shop.exchange'),
            dshopNotice: this._notice,
        };
        const actives: Record<string, boolean> = {
            dshopCredits: !hidesDestinyValue(this._poolId),
            dshopRule: !hidesDestinyValue(this._poolId),
            dshopPanel: current !== null,
            dshopEmptyHint: current === null,
        };
        const enabled: Record<string, boolean> = {
            btnCloseDestiny: true,
            btnPrevDestiny: list.length > 1,
            btnNextDestiny: list.length > 1,
            // 教官池兌換入口保持關閉（版面等 UIUX）：累計照算，但這裡按不下去
            btnExchangeDestiny: current !== null && credits > 0 && !this._busy && !hidesDestinyValue(this._poolId),
        };
        return { texts, actives, enabled };
    }

    private _tr(): DestinyShopTr {
        return this._deps.tr ?? zhFallbackTr;
    }

    private _resolve(): DestinyShopCandidate | null {
        const list = this._candidates;
        if (list.length === 0) return null;
        const found = list.find((c) => c.id === this._targetId);
        if (found) return found;
        this._targetId = list[0].id;
        return list[0];
    }
}
