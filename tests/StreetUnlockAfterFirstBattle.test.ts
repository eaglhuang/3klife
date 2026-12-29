/**
 * StreetUnlockAfterFirstBattle.test.ts — 打贏首戰回大廳後「出去逛逛」要立刻解鎖（PROG-2-11004）
 *
 * 鎖住：
 *  1. 新局→首戰勝利（含首敗援兵改判勝，走同一個 recordBattle 勝利分支）→入口狀態為開放；
 *  2. 戰後存檔還沒寫完時回大廳讀到舊檔，不可把已設的「首戰通過」旗標洗回 false（根因）；
 *  3. 讀檔仍不會憑空把沒打過首戰的玩家變成已通過；
 *  4. 鎖定提示分「先打第一場仗」與「季數未到」，四語系白話、不出現「AI」「系統」。
 * 規格依據：Q版社會總規格書 9.5「打完第一場戰鬥之後開放」，life-street-open.json openSeasonMin = 1。
 */
import * as fs from 'fs';
import * as path from 'path';
import { readFileSync } from 'fs';
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import {
    STREET_ENTRY_LOCKED_HINT_KEY, STREET_ENTRY_LOCKED_SEASON_HINT_KEY, streetEntryState,
} from '../assets/scripts/ui/life/StreetEntry';
import { DEFAULT_STREET_OPEN_CONFIG } from '../assets/scripts/ui/life/StreetOpenGate';

const ROOT = path.resolve(__dirname, '..');
const generals = JSON.parse(readFileSync(path.join(ROOT, 'assets/resources/data/generals.json'), 'utf8')) as GeneralConfig[];

async function freshSession(adapter: MemoryStorageAdapter): Promise<GameSession> {
    const session = new GameSession(3);
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setRandomSource(() => 0.99);
    await session.startNewGameWithStarters(1, generals);
    return session;
}

/** 與 LifeStreetEntry.currentStreetEntryState 同一組輸入 */
function entryOf(session: GameSession) {
    return streetEntryState({ firstBattleDone: session.firstBattleCleared, seasonIndex: session.gameTime.totalSeasonsElapsed + 1 });
}

export function createStreetUnlockAfterFirstBattleSuite(): TestSuite {
    const suite = new TestSuite('StreetUnlockAfterFirstBattle (首戰勝利後大街入口解鎖 PROG-2-11004)');

    suite.test('新局入口上鎖；首戰 player-win（含援兵改判勝）後立刻開放', async () => {
        const session = await freshSession(new MemoryStorageAdapter());
        assert.isFalse(entryOf(session).open);
        await session.recordBattle(['zhang-fei'], 'player-win');
        assert.isTrue(entryOf(session).open);
    });

    suite.test('戰後存檔還沒寫完就回大廳讀到舊檔：首戰旗標不可被洗回 false', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = await freshSession(adapter);
        const stale = JSON.parse(JSON.stringify(session.createSnapshot()));
        await session.recordBattle(['zhang-fei'], 'player-win');
        assert.isTrue(session.firstBattleCleared);
        // 模擬舊檔（戰前快照）晚一步落地，蓋過戰後存檔
        await new PlayerSaveService(adapter).save(stale);
        assert.isTrue(await session.load());
        assert.isTrue(session.firstBattleCleared, '讀到戰前舊檔後旗標仍為 true');
        assert.isTrue(entryOf(session).open);
    });

    suite.test('沒打過首戰的玩家讀檔仍是未通過；新局會重置', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = await freshSession(adapter);
        await session.save();
        assert.isTrue(await session.load());
        assert.isFalse(session.firstBattleCleared);
        await session.recordBattle(['zhang-fei'], 'player-win');
        session.startNewGame(2);
        assert.isFalse(session.firstBattleCleared);
    });

    suite.test('讀進另一局的存檔：首戰旗標與首戰門票不可沿用上一局的記憶（缺欄或 false 都不沿用）', async () => {
        const session = await freshSession(new MemoryStorageAdapter());
        const other = new GameSession(3);
        other.setRosterStore(new InMemoryRosterStore([]));
        other.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        other.setRandomSource(() => 0.99);
        await other.startNewGameWithStarters(2, generals);
        const otherSave = JSON.parse(JSON.stringify(other.createSnapshot()));
        await session.recordBattle(['zhang-fei'], 'player-win');
        (session as unknown as { _firstBattleTicketGranted: boolean })._firstBattleTicketGranted = true;
        assert.isTrue(session.firstBattleCleared);
        await session.applySnapshot(otherSave);
        assert.isFalse(session.firstBattleCleared, '另一局沒打過首戰，旗標不可被上一局洗成 true');
        assert.isFalse(session.firstBattleTicketGranted, '另一局沒領過首戰門票，不可沿用上一局的記憶');
        assert.isFalse(entryOf(session).open);
    });

    suite.test('鎖定提示分「未打首戰」與「季數未到」', () => {
        const first = streetEntryState({ firstBattleDone: false, seasonIndex: 1 });
        assert.isFalse(first.open);
        assert.equals(STREET_ENTRY_LOCKED_HINT_KEY, first.lockedHintKey);
        assert.equals('first-battle', first.lockedReason);

        const cfg = { ...DEFAULT_STREET_OPEN_CONFIG, openSeasonMin: 3 };
        const season = streetEntryState({ firstBattleDone: true, seasonIndex: 1 }, cfg);
        assert.isFalse(season.open);
        assert.equals(STREET_ENTRY_LOCKED_SEASON_HINT_KEY, season.lockedHintKey);
        assert.equals('season', season.lockedReason);
        assert.equals('3', season.lockedHintArgs.join(','));

        const open = streetEntryState({ firstBattleDone: true, seasonIndex: 1 });
        assert.isTrue(open.open);
        assert.equals(null, open.lockedHintKey);
        assert.equals(null, open.lockedReason);
    });

    suite.test('季數未到提示四語系都有，佔位符一致，zh-TW 無「AI」「系統」', () => {
        const texts = ['zh-TW', 'zh-CN', 'en', 'ja'].map((l) => {
            const dict = JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/i18n/${l}.json`), 'utf8')) as Record<string, string>;
            return dict[STREET_ENTRY_LOCKED_SEASON_HINT_KEY];
        });
        for (const t of texts) {
            assert.isTrue(typeof t === 'string' && t.length > 0);
            assert.isTrue(t.includes('{0}'));
        }
        assert.isFalse(/AI|系統/.test(texts[0]));
    });

    return suite;
}
