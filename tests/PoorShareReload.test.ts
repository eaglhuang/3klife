/** 清貧共苦（練習打折）讀檔後要維持；由薪俸帳重算，不加存檔欄位（雲端抓蟲 L4） */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';

const newSession = (): GameSession => {
    const s = new GameSession();
    s.setRosterStore(new InMemoryRosterStore([]));
    s.startNewGame(3);
    return s;
};

export function createPoorShareReloadSuite(): TestSuite {
    const suite = new TestSuite('PoorShareReload（清貧共苦讀檔後維持）');
    suite.test('有欠薪紀錄的存檔讀回來仍打折；沒有欠薪就解除', () => {
        const base = newSession().createSnapshot();
        const loaded = newSession();
        loaded.restoreLifespanState({ ...base, salaryLedger: { arrears: { zhang: 1 }, lastSettledSeason: 3, warned: [] } });
        assert.isTrue(loaded.poorShareEffect.active, '有欠薪要維持清貧');
        assert.isTrue(loaded.poorShareEffect.coefficient < 1);
        loaded.restoreLifespanState(base);
        assert.equals(1, loaded.poorShareEffect.coefficient, '換讀沒欠薪的檔要解除');
    });
    return suite;
}
