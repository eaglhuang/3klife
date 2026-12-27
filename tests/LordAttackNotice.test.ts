/**
 * LordAttackNotice.test.ts — 諸侯來攻玩家：同季只提示一次、來攻日誌一行、不重複記
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { lordAttackNoticeSeen, markLordAttackNoticeSeen, newLordAttackLogInputs } from '../assets/scripts/core/world/LordAttackNotice';
import type { WorldWar } from '../assets/scripts/shared/lords/WorldTruth';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';

/** 曹魏打玩家襄陽的戰事 w1（同 WorldV65Integration 的搭建） */
function warSession(): any {
    const s: any = new GameSession();
    s.setRosterStore(new InMemoryRosterStore([{ id: 'zhao-yun', name: '趙雲', faction: 'player' } as never]));
    s._worldSave = {
        worldCities: { xiangyang: { ownerId: 'player', garrison: 100 } },
        worldWars: [{ warId: 'w1', attackerId: 'wei', defenderId: 'player', cityId: 'xiangyang', startSeason: 1, attackerTroops: 500, officerIds: [], allies: [], rounds: [] }],
    };
    s._military = { ...s._military, food: 5000 };
    return s;
}
const defenseLog = (s: any): Array<{ kind: string; message: string; playerWon?: boolean }> =>
    s.peekWorldEvents().filter((e: { kind: string }) => e.kind === 'victory' || e.kind === 'defeat');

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

    suite.test('守城輸：日誌一行敗，軍糧數字＝實際扣的（200），城不丟', async () => {
        setWorldTableOnForTest(true);
        try {
            const s = warSession();
            const war = s.pendingLordDefense()!;
            const rec = await s.recordBattle(['zhao-yun'], 'enemy-win', { lordWar: { warId: war.warId, enemyLossRatio: 0.5, foodLossRatio: 0.15, foodLossMax: 200 } });
            assert.equals(200, rec.lordDefense!.foodLost);
            assert.equals(4800, s.military.food);
            const logs = defenseLog(s);
            assert.equals(1, logs.length);
            assert.equals('defeat', logs[0].kind);
            assert.equals(false, logs[0].playerWon);
            assert.equals(true, logs[0].message.includes('軍糧 -200'));
            assert.equals('player', s._worldSave.worldCities.xiangyang.ownerId);
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('守城贏：日誌一行勝，不扣軍糧，日誌不寫扣糧數字', async () => {
        setWorldTableOnForTest(true);
        try {
            const s = warSession();
            const foodBefore = s.military.food;
            const rec = await s.recordBattle(['zhao-yun'], 'player-win', { lordWar: { warId: 'w1', enemyLossRatio: 0.5, foodLossRatio: 0.15, foodLossMax: 200 } });
            assert.equals(0, rec.lordDefense!.foodLost);
            assert.equals(true, s.military.food >= foodBefore);
            const logs = defenseLog(s);
            assert.equals(1, logs.length);
            assert.equals('victory', logs[0].kind);
            assert.equals(true, logs[0].playerWon);
            assert.equals(false, logs[0].message.includes('軍糧 -'));
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('接線：LobbyScene 把來攻提示排在自動跳窗最前面，先不理接回佇列', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.equals(true, src.includes("id: 'lordAttack'"));
        assert.equals(true, /id: 'lordAttack', decision: true, expires: true, last: yearChange,/.test(src));
        assert.equals(true, src.includes('this._askLordDefense(() => this._pumpAutoPopups())'));
    });

    suite.test('信箱待辦「去看看」：換季自動跳窗的每一種都有動作，事情辦完就清掉待辦', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        const body = (name: string): string => {
            const start = src.indexOf(`private ${name}(`);
            assert.isTrue(start >= 0, `找不到 ${name}`);
            const next = src.indexOf('\n    private ', start + 10);
            return src.slice(start, next < 0 ? undefined : next);
        };
        const runBody = body('_runAutoPopups');
        const kinds = [...runBody.matchAll(/id: '(\w+)', decision/g)].map((m) => m[1]);
        assert.isTrue(kinds.length >= 7, '自動跳窗種類清單讀取失敗');
        const waiting = body('_waitingOpen');
        const opening = body('_openWaiting');
        for (const kind of kinds) {
            assert.isTrue(waiting.includes(`case '${kind}':`), `_waitingOpen 漏接 ${kind}`);
            assert.isTrue(opening.includes(`case '${kind}':`), `_openWaiting 漏接 ${kind}`);
        }
        assert.isTrue(opening.includes('dismissSeasonDigest(noteId)'), '辦完或過期的待辦沒清掉');
    });

    suite.test('信箱待辦文字：每種都不露出 ui.season_digest.waiting. 鍵名；守城用現成的圍城標題', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        const start = src.indexOf('private _fileWaitingNote(');
        const body = src.slice(start, src.indexOf('\n    private ', start + 10));
        assert.isTrue(body.includes("id === 'lordAttack'"), '守城待辦沒有專屬文字分支');
        assert.isTrue(body.includes("'battle.lordwar.title'"), '守城待辦沒用現成的圍城標題');
        assert.isTrue(body.includes('?? \'敵軍\''), '缺戰事時沒有後備字');
    });

    return suite;
}
