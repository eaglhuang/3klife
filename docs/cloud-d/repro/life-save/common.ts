import { readFileSync } from 'fs';
import { GameSession, InMemoryRosterStore } from '../../../../assets/scripts/core/managers/GameSession';
import { prodWiring } from '../prod-wiring';
import { PlayerSaveService } from '../../../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../../../assets/scripts/core/storage/MemoryStorageAdapter';
export const data = (n: string): any => JSON.parse(readFileSync(process.cwd() + '/assets/resources/data/' + n + '.json', 'utf8'));
export const generals = data('generals');
export function makeSession(store: any): GameSession {
    const s = new GameSession(5);
    s.setRosterStore(new InMemoryRosterStore());
    // 傳進來的是裸存檔服務時，改走正式接法
    s.setSaveService(store instanceof PlayerSaveService ? prodWiring(store).gateway : store);
    s.setAutoSave(false);
    s.setRandomSource(() => 0.5);
    s.setGeneralTemplates(generals);
    s.configureFamily(data('family-config'));
    s.configureOccupancyMatrix(data('occupancy-matrix'));
    return s;
}
export { GameSession, InMemoryRosterStore, PlayerSaveService, MemoryStorageAdapter };
