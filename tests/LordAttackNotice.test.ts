/**
 * LordAttackNotice.test.ts — 諸侯來攻玩家：同季只提示一次、來攻日誌一行、不重複記
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { lordAttackNoticeSeen, markLordAttackNoticeSeen, newLordAttackLogInputs } from '../assets/scripts/core/world/LordAttackNotice';
import type { WorldWar } from '../assets/scripts/shared/lords/WorldTruth';

const memory = (): { getItem(k: string): string | null; setItem(k: string, v: string): void } => {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } };
};
const war = (warId: string, attackerId: string, defenderId: string): WorldWar =>
    ({ warId, attackerId, defenderId, cityId: 'c1', startSeason: 1, attackerTroops: 100, officerIds: [], allies: [], rounds: [] } as unknown as WorldWar);
const name = (id: string): string => (id === 'wei' ? '曹魏' : id);

export function createLordAttackNoticeSuite(): TestSuite {
    const suite = new TestSuite('LordAttackNotice（諸侯來攻提示與日誌）');

    suite.test('同季只提示一次：看過後同季不再跳，換季又會跳，重開（讀同一份本機紀錄）也不重複', () => {
        const store = memory();
        assert.equals(false, lordAttackNoticeSeen(store, 'clan', 5));
        markLordAttackNoticeSeen(store, 'clan', 5);
        assert.equals(true, lordAttackNoticeSeen(store, 'clan', 5));
        assert.equals(false, lordAttackNoticeSeen(store, 'clan', 6));
        assert.equals(false, lordAttackNoticeSeen(store, 'other', 5));
    });

    suite.test('壞掉的本機紀錄當沒看過，不會把待守的事藏起來', () => {
        const store = { getItem: () => '{不是json', setItem: () => undefined };
        assert.equals(false, lordAttackNoticeSeen(store, 'clan', 5));
    });

    suite.test('沒有來攻：日誌不寫任何一行', () => {
        assert.equals(0, newLordAttackLogInputs(5, [], [], name).length);
        const old = [war('w1', 'wei', 'player')];
        assert.equals(0, newLordAttackLogInputs(5, old, old, name).length);
    });

    suite.test('有來攻打玩家城：日誌一行「X 來犯」，同一場戰事不重複記', () => {
        const logs = newLordAttackLogInputs(5, [], [war('w1', 'wei', 'player')], name);
        assert.equals(1, logs.length);
        assert.equals('attack', logs[0].kind);
        assert.equals('曹魏 來犯', logs[0].message);
        assert.equals(5, logs[0].season);
        const again = newLordAttackLogInputs(6, [war('w1', 'wei', 'player')], [war('w1', 'wei', 'player')], name);
        assert.equals(0, again.length);
    });

    suite.test('打的不是玩家的戰事不算來攻', () => {
        assert.equals(0, newLordAttackLogInputs(5, [], [war('w2', 'wu', 'shu')], name).length);
    });

    suite.test('接線：LobbyScene 把來攻提示排在自動跳窗最前面，先不理接回佇列', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.equals(true, src.includes("id: 'lordAttack'"));
        assert.equals(true, src.includes('this._askLordDefense(() => this._pumpAutoPopups())'));
    });

    return suite;
}
