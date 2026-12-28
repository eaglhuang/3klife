/**
 * DiploLetterSource.test.ts — 外交拜帖錦囊來源（?diploLetter=1）：年終固定送、使者那份只在固定種子決定的那一季、有使者上門時送
 * 真類別：GameSession、PlayerSaveService、MemoryStorageAdapter。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { InMemoryRosterStore, type GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { configureFirstYearFlow } from '../assets/scripts/core/systems/FirstYearFlow';
import { ITEM_DIPLOMACY_LETTER } from '../assets/scripts/core/systems/ItemDef';
import { GIFT_GOLD_COST } from '../assets/scripts/core/systems/RivalNations';
import { envoyBringsLetter, envoyLetterKey, envoyLetterSeason, hasNewEnvoy, setDiploLetterOverride, yearEndLetterKey } from '../assets/scripts/core/systems/RivalProposals';

const readJson = (name: string): any => JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data', `${name}.json`), 'utf8'));

async function withFlags(diplo: boolean, rework: boolean, run: () => Promise<void>): Promise<void> {
    setDiploLetterOverride(diplo);
    configureFirstYearFlow({ firstYearRework: rework });
    try { await run(); } finally {
        setDiploLetterOverride(null);
        configureFirstYearFlow(null);
    }
}

async function open(storage = new MemoryStorageAdapter(), fresh = true): Promise<GameSession> {
    services().initialize();
    const session = services().session;
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(new PlayerSaveService(storage));
    session.setStoryStage(null);
    session.setGeneralTemplates(readJson('generals'));
    session.configureFamily(readJson('family-config'));
    session.setAutoSave(false);
    await session.startNewGameWithStarters(5, readJson('generals'));
    if (!fresh) await session.load();
    session.setAutoSave(true);
    return session;
}

/** 之後每次他國結算固定有（或沒有）使者新上門 */
function forceEnvoys(session: GameSession, comes: () => boolean): void {
    const s = session as any;
    s._tickRivals = () => {
        s._rivals = { nations: s._rivals.nations.map((n: any, i: number) => ({ ...n, proposal: i === 0 && comes() ? { kind: 'ALLIANCE' } : undefined })) };
        return [];
    };
}
const clearEnvoys = (session: GameSession): void => {
    const s = session as any;
    s._rivals = { nations: s._rivals.nations.map((n: any) => ({ ...n, proposal: undefined })) };
};
const pick = (hit: boolean): string => Array.from({ length: 200 }, (_, i) => `clan-${i}`).find((id) => envoyBringsLetter(id, 1) === hit)!;

/** 走到指定季（第一年），劇情關卡擋路就打贏 */
async function walkTo(session: GameSession, stop: (s: GameSession) => boolean): Promise<void> {
    for (let i = 0; i < 8 && !stop(session); i++) {
        const gate = session.seasonGateStageId();
        if (gate) await session.recordBattle([session.roster[0].id], 'player-win', { stageId: gate });
        await session.advanceSeason();
    }
}
const year2 = (s: GameSession): boolean => s.gameTime.currentYear >= 2;
const letters = (s: GameSession): number => s.itemCount(ITEM_DIPLOMACY_LETTER);
const envoyKeys = (s: GameSession): string[] => ((s as any)._rewardMeta.grants as { key: string }[]).map((g) => g.key).filter((k) => k.startsWith('diploLetter:'));

export function createDiploLetterSourceSuite(): TestSuite {
    const suite = new TestSuite('DiploLetterSource');

    for (const rework of [true, false]) {
        suite.test(`第一年走完（新流程=${rework}）：至少一份，讀檔後還在，能拿去送禮`, () => withFlags(true, rework, async () => {
            const storage = new MemoryStorageAdapter();
            const session = await open(storage);
            await walkTo(session, year2);
            const count = letters(session);
            const envoy = envoyKeys(session).filter((k) => k.startsWith('diploLetter:envoy:')).length;
            console.log(`[diploLetter] 新流程=${rework} 第一年底份數=${count}（使者 ${envoy}）`);
            assert.equals(1 + envoy, count);
            assert.isTrue(envoyKeys(session).includes(yearEndLetterKey(1)));
            const loaded = await open(storage, false);
            assert.equals(2, loaded.gameTime.currentYear);
            assert.equals(count, letters(loaded));
            let spent = 0;
            const nation = (loaded as any)._rivals.nations[0].id;
            const used = await loaded.sendRivalGiftWithLetter(nation, { gold: GIFT_GOLD_COST, spend: (n) => { spent += n; } });
            console.log(`[diploLetter] 使用：${used.ok} ${used.message} 剩 ${letters(loaded)}`);
            assert.isTrue(used.ok);
            assert.equals(GIFT_GOLD_COST, spent);
            assert.equals(count - 1, letters(loaded));
        }));
    }

    suite.test('換年前存檔重來：結果相同，不多領', () => withFlags(true, true, async () => {
        const storage = new MemoryStorageAdapter();
        const session = await open(storage);
        await walkTo(session, (s) => s.gameTime.currentSeason === 4);
        await session.save();
        const before = session.createSnapshot();
        await walkTo(session, year2);
        const first = [letters(session), envoyKeys(session)];
        await session.applySnapshot(before);
        await walkTo(session, year2);
        assert.equals(JSON.stringify(first), JSON.stringify([letters(session), envoyKeys(session)]));
    }));

    suite.test('換年存檔寫不進去：儲存裡道具與年份一起停在舊狀態', () => withFlags(true, true, async () => {
        const storage = new MemoryStorageAdapter();
        const session = await open(storage);
        await walkTo(session, (s) => s.gameTime.currentSeason === 4);
        await session.save();
        const kept = letters(session);
        session.setAutoSave(false);
        await walkTo(session, year2);
        const loaded = await open(storage, false);
        assert.equals(1, loaded.gameTime.currentYear);
        assert.equals(kept, letters(loaded));
    }));

    suite.test('使者：只在中籤季有使者上門時送一次；沒中籤的年不送；讀檔不重骰', () => withFlags(true, false, async () => {
        for (const [clan, expected] of [[pick(true), 1], [pick(false), 0]] as const) {
            const session = await open();
            (session as any)._npcPlayerId = clan;
            forceEnvoys(session, () => true);
            const slot = envoyLetterSeason(clan, 1);
            while (session.gameTime.currentSeason < 4) {
                clearEnvoys(session);
                const before = session.createSnapshot();
                await session.advanceSeason();
                const want = session.gameTime.currentSeason >= slot ? expected : 0;
                assert.equals(want, letters(session), `${clan} 第 ${session.gameTime.currentSeason} 季`);
                await session.applySnapshot(before);
                await session.advanceSeason();
                assert.equals(want, letters(session), '重來結果相同');
                // 發放紀錄整個清掉（等同被擠出 200 筆）：之後的季節也不會再送
                (session as any)._rewardMeta = { ...(session as any)._rewardMeta, grants: [] };
            }
            assert.equals(expected, letters(session));
        }
    }));

    suite.test('中籤季沒有使者上門：不送，之後有使者也不順延', () => withFlags(true, false, async () => {
        const clan = pick(true);
        const session = await open();
        (session as any)._npcPlayerId = clan;
        const slot = envoyLetterSeason(clan, 1);
        forceEnvoys(session, () => session.gameTime.currentSeason !== slot);
        while (session.gameTime.currentSeason < 4) {
            clearEnvoys(session);
            await session.advanceSeason();
            assert.equals(0, letters(session), `第 ${session.gameTime.currentSeason} 季`);
        }
    }));

    suite.test('上季留下未回覆的使者不算新上門', () => {
        const world = (proposal?: { kind: 'ALLIANCE' }): any => ({ nations: [{ id: 'a', proposal }] });
        assert.isTrue(hasNewEnvoy(world(), world({ kind: 'ALLIANCE' })));
        assert.isFalse(hasNewEnvoy(world({ kind: 'ALLIANCE' }), world({ kind: 'ALLIANCE' })));
        assert.isFalse(hasNewEnvoy(world(), world()));
    });

    suite.test('種子決定的季節：同輸入同結果，第一年落在 2～4，其他年四季都有', () => {
        const ids = Array.from({ length: 200 }, (_, i) => `clan-${i}`);
        const of = (year: number): string => [...new Set(ids.map((id) => envoyLetterSeason(id, year)))].sort().join('');
        assert.equals('234', of(1));
        assert.equals('1234', of(2));
        assert.equals('1234', [...new Set(Array.from({ length: 40 }, (_, y) => envoyLetterSeason('clan-1', y + 2)))].sort().join(''));
        assert.equals(envoyLetterSeason('clan-1', 3), envoyLetterSeason('clan-1', 3));
        assert.equals('diploLetter:envoy:3', envoyLetterKey(3));
    });

    suite.test('開關關：走完第一年不給道具、不寫發放紀錄', () => withFlags(false, true, async () => {
        const session = await open();
        forceEnvoys(session, () => true);
        await walkTo(session, year2);
        assert.equals(0, letters(session));
        assert.equals(0, envoyKeys(session).length);
    }));

    return suite;
}
