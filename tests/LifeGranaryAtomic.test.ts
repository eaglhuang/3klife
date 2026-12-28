/** 糧倉換糧：任何一筆寫檔，成品和府庫糧草都要同進同出（中途關掉不會只扣不給）。 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { normalizeItemConfig } from '../assets/scripts/shared/item/ItemConfig';
import { exchangeGranaryFood } from '../assets/scripts/ui/life/LifeGranaryModel';

const fs = require('fs') as typeof import('fs');
const read = (p: string): any => JSON.parse(fs.readFileSync(p, 'utf8'));
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0)); };
const FISH = 'ITEM_GOOD_FISHING';

export function createLifeGranaryAtomicSuite(): TestSuite {
    const suite = new TestSuite('LifeGranaryAtomic');

    suite.test('扣與給之間有別處存檔：每一筆寫檔成品扣了就一定有糧', async () => {
        const storage = new MemoryStorageAdapter();
        const store = new PlayerSaveService(storage);
        const written: any[] = [];
        const save = store.save.bind(store);
        store.save = async (snapshot, rev) => { written.push(JSON.parse(JSON.stringify(snapshot))); return save(snapshot, rev); };
        const bundle = createLocalApi(store, { now: () => 1_000 });
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.setSaveService(new ApiSaveGateway(bundle.api, store));
        session.setAutoSave(false);
        bundle.setItemConfig(normalizeItemConfig(read('assets/resources/data/item-config.json')));
        bundle.setItemAuthority(session.itemAuthority());
        bundle.setGrainHost({ creditMilitaryFood: (amount) => session.creditMilitaryFood(amount) });
        session.setAutoSave(true);
        const added = await bundle.api.cmd('item.grant', { itemId: FISH, qty: 3, source: 'DROP' });
        assert.isTrue(added.ok, JSON.stringify(added));
        (session as any)._military = { ...session.military, food: 0 };
        await session.save();
        await settle();
        written.length = 0;

        // 扣完成品、入糧之前剛好有別處存檔（換季、其他畫面）：沒壓住的話這一筆就是只扣不給
        const api = { cmd: async (name: string, args: unknown) => {
            const res = await bundle.api.cmd(name as never, args as never);
            if (name === 'item.consume') await session.save();
            return res;
        } };
        const out = await exchangeGranaryFood(api as any, { food: 0, cap: session.military.foodCap, season: 1 }, { itemId: FISH, rate: 10 }, 2, session);
        assert.isTrue(out.ok, JSON.stringify(out));
        await session.save();
        await settle();
        assert.isTrue(written.length > 0, '沒寫檔');
        for (const s of written) {
            const fish = (s.inventory ?? {})[FISH] ?? 0;
            assert.equals(fish === 3 ? 0 : 20, s.military.food, `成品 ${fish}、糧 ${s.military.food}`);
        }
        const last = written[written.length - 1];
        assert.equals(1, last.inventory[FISH]);
        assert.equals(20, last.military.food);
    });

    return suite;
}
