/**
 * slowSaveRig — 「前一個動作的存檔還在寫」的情境：存檔走 ApiSaveGateway（與遊戲相同，和物品命令排同一條佇列），
 * 寫檔延遲 200ms。假 storage，不等於真裝置。
 */
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { ApiSaveGateway } from '../../assets/scripts/core/api/localserver/ApiSaveGateway';
import { createLocalApi } from '../../assets/scripts/core/api/localserver/createLocalApi';
import type { GeneralConfig } from '../../assets/scripts/core/models/GeneralUnit';

export const SLOW_WRITE_MS = 200;

class SlowStorage extends MemoryStorageAdapter {
    public delayMs = 0;
    public override async set<T>(key: string, value: T): Promise<void> {
        if (this.delayMs > 0) await new Promise((done) => setTimeout(done, this.delayMs));
        await super.set(key, value);
    }
}

export function slowSaveRig(roster: GeneralConfig[] = []) {
    const storage = new SlowStorage();
    const store = new PlayerSaveService(storage);
    const bundle = createLocalApi(store, { now: () => 1_000 });
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore(roster));
    session.setSaveService(new ApiSaveGateway(bundle.api, store));
    session.setRandomSource(() => 0.4);
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    /** 動作一：開始一次慢速存檔；回傳等它寫完 */
    const startSlowSave = (): Promise<void> => {
        storage.delayMs = SLOW_WRITE_MS;
        return session.save().then(() => { storage.delayMs = 0; });
    };
    return { session, bundle, api: bundle.api, startSlowSave };
}
