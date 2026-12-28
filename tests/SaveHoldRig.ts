/** 存檔中斷測試的共用架子：記下每一次寫檔當下的錢和貨。 */
import * as fs from 'fs';
import { assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { coalesceSave } from '../assets/scripts/core/systems/CoalesceSave';
import { itemCount, ITEM_JOB_CHANGE_ORDER } from '../assets/scripts/core/systems/PlayerInventory';

export const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
export interface Point { silver: number; gold: number; items: number }

export async function rig() {
    const written: Point[] = [];
    const service = new PlayerSaveService(new MemoryStorageAdapter());
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(service);
    session.setAutoSave(false);
    session.configureFamily(JSON.parse(fs.readFileSync('assets/resources/data/family-config.json', 'utf8')));
    session.silverLedger.creditSilver(1000);
    const gold = { amount: 1000 };
    const point = (): Point => ({
        silver: session.silverLedger.silverBalance(), gold: gold.amount,
        items: itemCount(session.inventory, ITEM_JOB_CHANGE_ORDER),
    });
    const original = service.save.bind(service);
    service.save = async (snapshot, rev) => { written.push(point()); await original(snapshot, rev); };
    session.setAutoSave(true);
    await session.save();
    const saveSoon = coalesceSave(() => { void session.save(); });
    const wallet = { gold: () => gold.amount, spendGold: (n: number) => { gold.amount -= n; saveSoon(); return true; } };
    const effect = () => session.addItem(ITEM_JOB_CHANGE_ORDER, 1, 'SHOP');
    const before = point();
    written.length = 0;
    return { session, written, wallet, effect, before, point, hold: () => session.holdActionSaves() };
}

export function allOrNothing(written: Point[], before: Point, after: Point): void {
    assert.isTrue(written.length > 0, '有寫檔');
    for (const w of written) {
        const s = JSON.stringify(w);
        assert.isTrue(s === JSON.stringify(before) || s === JSON.stringify(after), `半套：${s}`);
    }
    assert.equals(JSON.stringify(after), JSON.stringify(written[written.length - 1]));
}
