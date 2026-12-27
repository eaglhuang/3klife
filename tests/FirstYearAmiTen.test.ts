/**
 * FirstYearAmiTen.test.ts — 第一年新流程：開場不抽十連；打贏黃巾後阿米送十封名帖（只領一次，不加存檔欄位）
 * 真類別：GameSession、LobbyOpeningPanels、DestinyOpeningController、PlayerSaveService、獎勵指令。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { configureFirstYearFlow, firstYearFlowConfig } from '../assets/scripts/core/systems/FirstYearFlow';
import { isDestinyStar } from '../assets/scripts/core/systems/DestinyPool';
import { LobbyOpeningPanels } from '../assets/scripts/ui/core/LobbyOpeningPanels';
import { AMI_TEN_GRANT_KEY, emptyRewardMeta, normalizeRewardMeta, REWARD_GRANT_LIMIT } from '../assets/scripts/shared/reward/RewardRules';
import { YELLOW_TURBAN } from './FirstYearAutoBattleSim';

const readJson = (name: string): any => JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data', `${name}.json`), 'utf8'));
const tick = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

async function withFlag<T>(on: boolean, run: () => Promise<T>): Promise<T> {
    configureFirstYearFlow({ firstYearRework: on });
    try { return await run(); } finally {
        configureFirstYearFlow(null);
        services().session.setRandomSource(Math.random);
    }
}

function open(storage = new MemoryStorageAdapter()) {
    services().initialize();
    const session = services().session;
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(new PlayerSaveService(storage));
    session.setAutoSave(true);
    session.setGeneralTemplates(readJson('generals'));
    session.configureFamily(readJson('family-config'));
    return { session, storage };
}

async function newGame() {
    const env = open();
    await env.session.startNewGameWithStarters(5, readJson('generals'));
    return env;
}

/** 重開遊戲：同一份儲存，換掉記憶體狀態後讀檔 */
async function reload(storage: MemoryStorageAdapter) {
    const env = open(storage);
    env.session.setAutoSave(false);
    env.session.startNewGame(99);
    env.session.setAutoSave(true);
    await env.session.load();
    return env.session;
}

async function winTurban(cleared = [YELLOW_TURBAN]): Promise<void> {
    const session = services().session;
    await session.applySnapshot({ ...session.createSnapshot(), clearedStageIds: cleared });
    await session.save();
}

/** 照大廳接線開宿命轉蛋幕 */
async function opening(): Promise<{ presented: number; events: string[]; started: boolean }> {
    const seen = { presented: 0, events: [] as string[], started: false };
    const panels = new LobbyOpeningPanels({
        session: () => services().session,
        generals: () => readJson('generals'),
        isNewPlayer: () => true,
        loadGachaConfig: async () => readJson('gacha-config'),
        presentDestinyPool: async () => { seen.presented++; return null; },
        advanceOpening: (event: { type: string }) => { seen.events.push(event.type); },
        refreshSeasonHud: () => undefined,
        notifyBeauty: () => undefined,
        warn: () => undefined,
        showToast: () => undefined,
    } as any);
    await panels.mountDestiny();
    assert.isTrue(panels.openDestiny());
    assert.isTrue(panels.openDestiny());
    for (let i = 0; i < 20; i++) await tick();
    seen.started = (panels as any)._destiny.started;
    return seen;
}

export function createFirstYearAmiTenSuite(): TestSuite {
    const suite = new TestSuite('FirstYearAmiTen');

    suite.test('新流程開場：不抽十連，直接六少年開局、存檔、離開轉蛋幕', () => withFlag(true, async () => {
        const { storage } = open();
        const seen = await opening();
        assert.equals(0, seen.presented);
        assert.equals('destiny-locked', seen.events.join(','));
        assert.isTrue(seen.started);
        const ids = firstYearFlowConfig().youthIds.join(',');
        assert.equals(ids, services().session.roster.map((g) => g.id).join(','));
        assert.isTrue(services().session.pendingAmiLetters() === null);
        const session = await reload(storage);
        assert.equals(ids, session.roster.map((g) => g.id).join(','));
    }));

    suite.test('打贏黃巾前沒有；打贏後十封、內容固定、當下入冊；看完後不再有，重開不重給', () => withFlag(true, async () => {
        const { session, storage } = await newGame();
        await winTurban(['encounter-001']);
        assert.isTrue(session.pendingAmiLetters() === null);
        assert.equals(6, session.roster.length);

        await winTurban();
        const letters = session.pendingAmiLetters()!;
        assert.equals(10, letters.length);
        assert.equals(1, letters.filter((l) => isDestinyStar(l.id)).length);
        assert.isTrue(letters.every((l) => l.isNew && l.stars >= 1 && ['N', 'R', 'SR', 'SSR', 'UR'].includes(l.rarity) && !!l.name));
        assert.equals(16, session.roster.length);
        const snapshot = JSON.stringify(letters);
        assert.equals(snapshot, JSON.stringify(session.pendingAmiLetters()));
        await tick();

        // 看到一半關掉：重開還是同十封，不重抽、不多給
        const again = await reload(storage);
        assert.equals(snapshot, JSON.stringify(again.pendingAmiLetters()));
        assert.equals(16, again.roster.length);

        await again.finishAmiLetters();
        await again.finishAmiLetters();
        assert.isTrue(again.pendingAmiLetters() === null);
        const third = await reload(storage);
        assert.isTrue(third.pendingAmiLetters() === null);
        assert.equals(16, third.roster.length);

        // 開新局可再領
        await third.startNewGameWithStarters(7, readJson('generals'));
        await winTurban();
        assert.equals(10, third.pendingAmiLetters()!.length);
    }));

    suite.test('只打贏冬夜襲不發名帖', () => withFlag(true, async () => {
        await newGame();
        await winTurban(['first-year-winter-raid']);
        assert.equals(null, services().session.pendingAmiLetters());
    }));

    suite.test('領取紀錄不會被 200 筆發放紀錄上限擠掉', () => withFlag(true, async () => {
        const { session } = await newGame();
        await winTurban();
        session.pendingAmiLetters();
        await session.finishAmiLetters();
        const meta = session.rewardAuthority().meta();
        const filler = Array.from({ length: REWARD_GRANT_LIMIT + 50 }, (_, i) => ({ key: `k${i}`, kind: 'bundle' as const, refId: 'x', result: {} }));
        const trimmed = normalizeRewardMeta({ ...meta, grants: [...meta.grants, ...filler] });
        assert.equals(REWARD_GRANT_LIMIT, trimmed.grants.length);
        assert.equals(AMI_TEN_GRANT_KEY, trimmed.grants[0].key);
        assert.equals(`k${REWARD_GRANT_LIMIT + 49}`, trimmed.grants[trimmed.grants.length - 1].key);
    }));

    suite.test('獎勵指令執行中領名帖：指令寫回時不蓋掉領取紀錄', () => withFlag(true, async () => {
        const { session } = await newGame();
        await winTurban();
        await services().loadRewardConfig();
        services().bindWalletAuthority({ balance: () => 100, spend: () => true, credit: () => undefined } as any);
        session.rewardAuthority().setMeta(emptyRewardMeta());
        const authority = session.rewardAuthority();
        let wrote = false;
        // 指令讀到舊帳本之後、寫回之前，遊戲端寫入名帖紀錄
        (services() as any).localApi.setRewardAuthority({
            meta: () => {
                const read = authority.meta();
                if (!wrote) { wrote = true; queueMicrotask(() => { session.pendingAmiLetters(); }); }
                return read;
            },
            setMeta: authority.setMeta,
        });
        try {
            await services().api.cmd('reward.claim', { bundleId: 'BUNDLE_SUPPORT_TICKET_FIRST_BATTLE', grantKey: 'test:ami', source: { kind: 'battle' } });
        } finally {
            (services() as any).localApi.setRewardAuthority(authority);
            services().bindWalletAuthority(null);
        }
        assert.isTrue(wrote);
        assert.equals(16, session.roster.length);
        const keys = session.rewardAuthority().meta().grants.map((g) => g.key);
        assert.equals(`${AMI_TEN_GRANT_KEY},test:ami`, keys.join(','));
    }));

    suite.test('開關關：開場照舊出宿命十連，打贏也沒有名帖', () => withFlag(false, async () => {
        open();
        const seen = await opening();
        assert.isTrue(seen.presented >= 1);
        assert.equals('', seen.events.join(','));
        assert.isFalse(seen.started);
        const { session } = await newGame();
        await winTurban();
        const before = JSON.stringify(session.createSnapshot().rewardMeta);
        assert.isTrue(session.pendingAmiLetters() === null);
        assert.equals(before, JSON.stringify(session.createSnapshot().rewardMeta));
    }));

    suite.test('舊存檔（十將開局）開關開著也沒有名帖、名冊不動', async () => {
        const storage = new MemoryStorageAdapter();
        await withFlag(false, async () => {
            const { session } = open(storage);
            await session.startNewGameWithStarters(5, readJson('generals'));
            await winTurban();
        });
        await withFlag(true, async () => {
            const session = await reload(storage);
            const roster = session.roster.map((g) => g.id).join(',');
            assert.isTrue(roster.length > 0);
            assert.isTrue(session.pendingAmiLetters() === null);
            assert.equals(roster, session.roster.map((g) => g.id).join(','));
        });
    });

    return suite;
}
