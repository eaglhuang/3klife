import { readFileSync } from 'fs';
import { GameSession, InMemoryRosterStore } from '../../../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../../../assets/scripts/core/storage/MemoryStorageAdapter';
export const data = (n: string): any => JSON.parse(readFileSync(process.cwd() + '/assets/resources/data/' + n + '.json', 'utf8'));
export const generals = data('generals');
export function makeSession(store: any): GameSession {
    const s = new GameSession(5);
    s.setRosterStore(new InMemoryRosterStore());
    s.setSaveService(store);
    s.setAutoSave(false);
    s.setRandomSource(() => 0.5);
    s.setGeneralTemplates(generals);
    s.configureFamily(data('family-config'));
    s.configureOccupancyMatrix(data('occupancy-matrix'));
    return s;
}
export { GameSession, InMemoryRosterStore, PlayerSaveService, MemoryStorageAdapter };
