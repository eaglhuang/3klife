/**
 * CostCrashRig — 「任一個寫檔點被關掉」的表格架子。
 * 一種扣款寫一列 CostRow；架子記下每次寫檔後磁碟的樣子，逐點重開比對，再重做一次。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { LocalGachaService } from '../assets/scripts/core/services/LocalGachaService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { coalesceSave } from '../assets/scripts/core/systems/CoalesceSave';
import { ServiceLoader } from '../assets/scripts/core/managers/ServiceLoader';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

export const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
export const readData = (name: string): any => JSON.parse(fs.readFileSync(`assets/resources/data/${name}.json`, 'utf8'));

/** 每次寫檔完就拍一張整個儲存的照片（一次 setIfMatches 在 IndexedDB 是同一筆交易） */
class RecordingAdapter extends MemoryStorageAdapter {
    readonly images: [string, unknown][][] = [];
    private readonly _keys = new Set<string>();
    private _inBatch = false;
    recording = false;

    async set<T>(key: string, value: T): Promise<void> {
        this._keys.add(key);
        await super.set(key, value);
        if (!this._inBatch) await this._shoot();
    }

    async setIfMatches(...args: any[]): Promise<boolean> {
        this._inBatch = true;
        let ok = false;
        try { ok = await (MemoryStorageAdapter.prototype as any).setIfMatches.apply(this, args); } finally { this._inBatch = false; }
        if (ok) await this._shoot();
        return ok;
    }

    async image(): Promise<[string, unknown][]> {
        const out: [string, unknown][] = [];
        for (const key of this._keys) {
            const value = await this.get(key);
            if (value !== null) out.push([key, value]);
        }
        return out;
    }

    async restore(image: [string, unknown][]): Promise<void> {
        for (const [key, value] of image) { this._keys.add(key); await super.set(key, value); }
    }

    private async _shoot(): Promise<void> {
        if (this.recording) this.images.push(await this.image());
    }
}

export interface CostCtx {
    session: GameSession;
    /** 大廳同款錢包：扣款寫回後併寫存檔 */
    gacha: LocalGachaService;
    gold: { gold: () => number; spendGold: (n: number) => boolean; grantGold: (n: number) => void };
    adapter: RecordingAdapter;
}

export async function openGame(image: [string, unknown][] | null, roster: GeneralConfig[] = []): Promise<CostCtx> {
    const adapter = new RecordingAdapter();
    if (image) await adapter.restore(image);
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore(image ? [] : roster));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setAutoSave(false);
    session.configureFamily(readData('family-config'));
    if (image) await session.load();
    session.setAutoSave(true);
    const save = coalesceSave(() => { void session.save(); });
    const gacha = new LocalGachaService({
        readPity: () => session.gachaPityBook,
        writePity: (book) => { session.setGachaPityBook(book); save(); },
        readWallet: () => session.gachaWalletSave,
        writeWallet: (wallet) => { session.setGachaWalletSave(wallet); save(); },
        revision: () => session.gachaRevision,
    });
    const gold = {
        gold: () => gacha.getCurrencyAmount('gold'),
        spendGold: (n: number) => gacha.spendCurrency('gold', n),
        grantGold: (n: number) => { gacha.grantCurrency('gold', n); },
    };
    return { session, gacha, gold, adapter };
}

export interface CostRow {
    name: string;
    roster?: GeneralConfig[];
    /** 備料：錢、道具、前置狀態 */
    arrange(ctx: CostCtx): unknown;
    /** 玩家按下去那一下（走真正的入口） */
    act(ctx: CostCtx): unknown;
    /** 付出的那一邊（銀兩、金、券…） */
    cost(ctx: CostCtx): number;
    /** 拿到的那一邊（任何可比對的值） */
    effect(ctx: CostCtx): unknown;
}

const look = (row: CostRow, ctx: CostCtx) => JSON.stringify({ cost: row.cost(ctx), effect: row.effect(ctx) });

/** 回傳寫檔次數；有半套或重做多扣／多拿就丟錯 */
export async function crashTest(row: CostRow): Promise<number> {
    const first = await openGame(null, row.roster ?? []);
    await row.arrange(first);
    await first.session.save();
    await tick();
    const base = await first.adapter.image();
    const before = await openGame(base);
    const was = look(row, before);
    const run = await openGame(base);
    assert.equals(was, look(row, run), `${row.name}：備料重開後要一樣`);
    run.adapter.recording = true;
    await row.act(run);
    await tick(); await tick();
    const done = look(row, run);
    assert.isTrue(done !== was, `${row.name}：動作沒生效（備料不足？）${done}`);
    assert.isTrue(run.adapter.images.length > 0, `${row.name}：沒有寫檔`);
    const points = [base, ...run.adapter.images];
    for (let n = 0; n < points.length; n++) {
        const again = await openGame(points[n]);
        const seen = look(row, again);
        assert.isTrue(seen === was || seen === done, `${row.name}：第 ${n} 個寫檔點半套 ${seen}（前 ${was}／後 ${done}）`);
        // 重做一次：沒做過的要做得出一樣的結果；做過的再按一次，扣款和拿到的要一起動或都不動
        await row.act(again);
        await tick(); await tick();
        const redo = look(row, again);
        if (seen === was) {
            assert.equals(done, redo, `${row.name}：第 ${n} 點重做結果不同`);
        } else {
            const [a, b] = [JSON.parse(seen), JSON.parse(redo)];
            assert.equals(a.cost === b.cost, JSON.stringify(a.effect) === JSON.stringify(b.effect), `${row.name}：第 ${n} 點重做只動一邊 ${seen} → ${redo}`);
        }
    }
    assert.equals(done, look(row, await openGame(points[points.length - 1])), `${row.name}：最後一筆要是完成版`);
    return run.adapter.images.length;
}

/** 有些列要把全域單例指到測試局：每列給全新的，跑完放回原本的，不污染後面的測試 */
export async function withFreshSingletons(run: () => Promise<unknown>): Promise<void> {
    const loader = ServiceLoader as unknown as { instance: unknown };
    const friends = FriendshipService as unknown as { _instance: unknown };
    const kept = [loader.instance, friends._instance];
    loader.instance = null;
    friends._instance = null;
    try {
        await run();
    } finally {
        [loader.instance, friends._instance] = kept;
    }
}

export function costSuite(title: string, rows: CostRow[]): TestSuite {
    const suite = new TestSuite(title);
    for (const row of rows) suite.test(row.name, async () => { await withFreshSingletons(() => crashTest(row)); });
    return suite;
}
