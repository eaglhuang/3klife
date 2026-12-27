// 阿米十封串接：打贏黃巾→十封→收下→名冊多 10 人；中途關掉重開是同一份。
// 抽取與入冊（GameSession.pendingAmiLetters／finishAmiLetters）還沒接上時整組標成 SKIP，接上後自動開始跑。
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { configureFirstYearFlow } from '../assets/scripts/core/systems/FirstYearFlow';
import { amiTenLettersPending, type AmiLetterSource } from '../assets/scripts/ui/core/AmiLetterBagGate';
import { runAmiTenLetters, type AmiBagEnd } from '../assets/scripts/ui/core/AmiLetterBagModel';

const readJson = (name: string): unknown => JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data', `${name}.json`), 'utf8'));
const generals = readJson('generals') as GeneralConfig[];
const SIX = ['zhao-yun', 'huang-yue-ying', 'guo-jia', 'cai-yan', 'lu-su', 'sun-shang-xiang'];
const YELLOW = 'yellow-turban-outskirts';

function makeSession(save: PlayerSaveService): GameSession {
    const session = new GameSession(5);
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(save);
    session.setAutoSave(true);
    session.setGeneralTemplates(generals);
    session.configureFamily(readJson('family-config'));
    return session;
}

const source = (session: GameSession): AmiLetterSource => session as unknown as AmiLetterSource;
const rosterIds = (session: GameSession): string => session.roster.map((g) => g.id).sort().join();
const letterIds = (session: GameSession): string => (amiTenLettersPending(source(session)) ?? []).map((l) => l.id).join();

/** 重開遊戲：同一份存檔、全新的 session */
async function reopen(save: PlayerSaveService): Promise<GameSession> {
    const session = makeSession(save);
    await session.load();
    return session;
}

/** 走畫面那一側的流程；bag＝信袋怎麼結束，kept＝有沒有按「收下」 */
async function watch(session: GameSession, bag: AmiBagEnd, kept: boolean): Promise<void> {
    await runAmiTenLetters({
        bag: async () => bag,
        overview: async () => kept,
        finish: async () => { await source(session).finishAmiLetters!(); },
    });
}

async function newFirstYear(on: boolean, run: (session: GameSession, save: PlayerSaveService) => Promise<void>): Promise<void> {
    configureFirstYearFlow({ firstYearRework: on });
    try {
        const save = new PlayerSaveService(new MemoryStorageAdapter());
        const session = makeSession(save);
        await session.startNewGameWithStarters(5, generals);
        await run(session, save);
    } finally {
        configureFirstYearFlow(null);
    }
}

const winYellowTurban = async (session: GameSession): Promise<void> => {
    await session.recordBattle(['zhao-yun'], 'player-win', { stageId: YELLOW });
};

export function createAmiTenLettersFlowSuite(): TestSuite {
    const suite = new TestSuite('AmiTenLettersFlow');
    const proto = GameSession.prototype as unknown as AmiLetterSource;
    const ready = typeof proto.pendingAmiLetters === 'function' && typeof proto.finishAmiLetters === 'function';
    const add = (name: string, fn: () => Promise<void>): void => { if (ready) suite.test(name, fn); else suite.skip(`${name}（等抽取接口）`, fn); };

    add('打贏黃巾前沒有信；打贏後十封、十位都不是六少年、名冊多 10 人', () => newFirstYear(true, async (session) => {
        assert.equals(null, amiTenLettersPending(source(session)));
        const before = session.roster.length;
        await winYellowTurban(session);
        const letters = amiTenLettersPending(source(session)) ?? [];
        assert.equals(10, letters.length);
        assert.equals(10, new Set(letters.map((l) => l.id)).size);
        assert.equals(0, letters.filter((l) => SIX.includes(l.id)).length);
        assert.equals(before + 10, session.roster.length);
        assert.equals(0, letters.filter((l) => !session.roster.some((g) => g.id === l.id)).length);
    }));

    add('中途關掉重開：同一份十封、名冊不變；按收下後不再出現', () => newFirstYear(true, async (session, save) => {
        await winYellowTurban(session);
        const letters = letterIds(session);
        assert.equals(10, letters.split(',').length);
        const roster = rosterIds(session);
        await watch(session, 'gone', false);
        const second = await reopen(save);
        assert.equals(letters, letterIds(second));
        assert.equals(roster, rosterIds(second));
        await watch(second, 'all', false);
        assert.equals(letters, letterIds(second));
        await watch(second, 'results', true);
        assert.equals(null, amiTenLettersPending(source(second)));
        const third = await reopen(save);
        assert.equals(null, amiTenLettersPending(source(third)));
        assert.equals(roster, rosterIds(third));
    }));

    add('黃巾關重打不再發一次', () => newFirstYear(true, async (session) => {
        await winYellowTurban(session);
        assert.equals(10, (amiTenLettersPending(source(session)) ?? []).length);
        await watch(session, 'results', true);
        const roster = rosterIds(session);
        await winYellowTurban(session);
        assert.equals(null, amiTenLettersPending(source(session)));
        assert.equals(roster, rosterIds(session));
    }));

    add('改造開關關著：打贏黃巾沒有阿米十封', () => newFirstYear(false, async (session) => {
        await winYellowTurban(session);
        assert.equals(null, amiTenLettersPending(source(session)));
    }));

    return suite;
}
