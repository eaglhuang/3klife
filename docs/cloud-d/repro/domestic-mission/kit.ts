import { prodWiring } from '../prod-wiring';
import { readFileSync } from 'fs';
import { sys } from 'cc';
import { GameSession, InMemoryRosterStore } from '../../../../assets/scripts/core/managers/GameSession';
import { services } from '../../../../assets/scripts/core/managers/ServiceLoader';
import { LegacyService } from '../../../../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../../../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../../../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../../../../assets/scripts/core/models/GeneralUnit';
import { realBundle } from '../../../../tests/mission/missionTestKit';

export const REPO = process.cwd() + '/';
export { realBundle };
export function general(id: string, over: Record<string, unknown> = {}): GeneralConfig {
    return { id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, vitality: 100, maxVitality: 100,
        str: 85, int: 80, lea: 85, pol: 80, cha: 80, luk: 40, role: 'Combat', ...over } as unknown as GeneralConfig;
}
export async function newSession(roster: GeneralConfig[], seed = 7): Promise<GameSession> {
    services().initialize();
    sys.localStorage.removeItem('CLIENT_DEVICE_ID');
    const adapter = new MemoryStorageAdapter();
    const s = new GameSession();
    s.setRosterStore(new InMemoryRosterStore([]));
    s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
    s.setSaveService(prodWiring(new PlayerSaveService(adapter)).gateway);
    s.setAutoSave(true);
    s.startNewGame(seed);
    s.configureFamily(JSON.parse(readFileSync(REPO + '/assets/resources/data/family-config.json', 'utf8')));
    await s.addGenerals(roster);
    return s;
}
export function bind(s: GameSession, gold0 = 5000): void {
    let gold = gold0;
    s.bindMissionData(realBundle(), { gold: () => gold, spend: (n: number) => { if (gold < n) return false; gold -= n; return true; }, grant: (n: number) => { gold += n; } });
}
