/**
 * FirstYearSixYouths.test.ts — 第一年改造工項 1＋2（開關、六少年開局）
 * 鎖住：開關開＝只有六少年、趙雲帶隊、不登記義子、存讀檔後仍成立且不靠新存檔欄位；開關關＝原本的開局。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { applyFirstYearEntry } from '../assets/scripts/ui/scenes/FirstYearEntry';
import { DestinyOpeningController } from '../assets/scripts/ui/core/DestinyOpeningController';
import type { GachaConfig } from '../assets/scripts/core/models/GachaConfig';
import { STARTER_GENERAL_IDS } from '../assets/scripts/core/services/StarterRosterService';
import { fixture } from './LobbyOpeningPanels.test';
import { configureFirstYearFlow, isFirstYearReworkOn, resolveFirstYearPreview, setFirstYearPreview } from '../assets/scripts/core/systems/FirstYearFlow';

const readJson = (name: string): unknown => JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data', `${name}.json`), 'utf8'));
const generals = readJson('generals') as GeneralConfig[];
const SIX = ['zhao-yun', 'huang-yue-ying', 'guo-jia', 'cai-yan', 'lu-su', 'sun-shang-xiang'];
const SEEDLING = (readJson('starter-seedling-config') as { childId: string }).childId;

function makeSession(save: PlayerSaveService): GameSession {
    const session = new GameSession(5);
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(save);
    session.setAutoSave(true);
    session.setGeneralTemplates(generals);
    session.configureFamily(readJson('family-config'));
    return session;
}

async function withFlag<T>(on: boolean, run: () => Promise<T>): Promise<T> {
    configureFirstYearFlow({ firstYearRework: on });
    try { return await run(); } finally { configureFirstYearFlow(null); }
}

const ids = (session: GameSession): string[] => session.roster.map((g) => g.id).sort();
const familyIds = (session: GameSession): string[] => SIX.concat(SEEDLING).filter((id) => !!session.familyHost.service.get(id));
const same = (expected: unknown, actual: unknown): void => assert.equals(JSON.stringify(expected), JSON.stringify(actual));

export function createFirstYearSixYouthsSuite(): TestSuite {
    const suite = new TestSuite('FirstYearSixYouths');

    suite.test('隨包設定預設關；?firstYear=1 只有預覽模式開得了', () => {
        assert.isFalse(isFirstYearReworkOn());
        assert.isTrue(resolveFirstYearPreview(true, '?a=1&firstYear=1'));
        assert.isFalse(resolveFirstYearPreview(true, '?firstYear=0'));
        assert.isFalse(resolveFirstYearPreview(false, '?firstYear=1'));
        // 測試環境的 PREVIEW 是 false，等同公開版
        applyFirstYearEntry('?firstYear=1');
        assert.isFalse(isFirstYearReworkOn());
        setFirstYearPreview(true);
        try { assert.isTrue(isFirstYearReworkOn()); } finally { setFirstYearPreview(false); }
        const login = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LoginScene.ts'), 'utf8');
        assert.isTrue(login.includes('applyFirstYearEntry();'), '登入場景要呼叫入口');
    });

    suite.test('舊檔有兩位成年六少年：不算新流程', async () => {
        const save = new PlayerSaveService(new MemoryStorageAdapter());
        await makeSession(save).startNewGameWithStarters(5, generals, { rosterIds: [...STARTER_GENERAL_IDS, 'huang-yue-ying', 'cai-yan'], includeStarterYouth: false });
        await withFlag(true, async () => {
            const loaded = makeSession(save);
            await loaded.load();
            assert.isTrue(ids(loaded).includes('huang-yue-ying') && ids(loaded).includes('cai-yan'));
            assert.isFalse(loaded.isReworkSave());
            assert.isFalse(loaded.isCivilianYear());
        });
    });

    suite.test('六少年走掉幾位、剩兩位：仍算新流程；第二年不再是百姓年', () => withFlag(true, async () => {
        const session = makeSession(new PlayerSaveService(new MemoryStorageAdapter()));
        await session.startNewGameWithStarters(5, generals);
        const snapshot = session.createSnapshot();
        await session.applySnapshot({ ...snapshot, roster: snapshot.roster.filter((g) => g.id === 'zhao-yun' || g.id === 'cai-yan') });
        assert.equals(session.roster.length, 2);
        assert.isTrue(session.isReworkSave());
        assert.isTrue(session.isCivilianYear());
        same(familyIds(session), []);
        await session.applySnapshot({ ...snapshot, gameTime: { ...snapshot.gameTime, currentYear: 2 } });
        assert.equals(session.gameTime.currentYear, 2);
        assert.isTrue(session.isReworkSave());
        assert.isFalse(session.isCivilianYear());
    }));

    suite.test('開局紅顏：開關開不抽、不顯示已加入名冊、不排通知；開關關照舊', async () => {
        const heroPool = (readJson('gacha-config') as GachaConfig[]).find((c) => c.poolId === 'destiny-pool')!;
        for (const on of [true, false]) {
            await withFlag(on, async () => {
                let rolled = 0;
                const controller = new DestinyOpeningController({
                    config: () => heroPool, generals: () => generals, session: makeSession(new PlayerSaveService(new MemoryStorageAdapter())),
                    random: () => 0.3, seed: () => 7, onStarted: () => undefined, beauty: () => { rolled++; return 'da-qiao'; },
                });
                controller.roll();
                assert.isTrue(await controller.confirm());
                assert.equals(rolled, on ? 0 : 1);
                assert.equals(controller.beautyId, on ? null : 'da-qiao');
                assert.equals(controller.getView().message.includes('已加入名冊'), !on);

                const f = fixture();
                await f.panels.mountDestiny();
                f.panels.openDestiny();
                await new Promise<void>((resolve) => setImmediate(resolve));
                f.click('DestinyOpeningHost', 'btnDestinyConfirm');
                await new Promise<void>((resolve) => setImmediate(resolve));
                f.panels.flushPendingBeauty();
                assert.equals(f.events.filter((e) => e.startsWith('beauty:')).length, on ? 0 : 1);
            });
        }
    });

    suite.test('開關開：只有六少年、趙雲帶隊、不登記義子；舊開局選項一律不理', () => withFlag(true, async () => {
        const session = makeSession(new PlayerSaveService(new MemoryStorageAdapter()));
        await session.startNewGameWithStarters(5, generals, { coreGeneralId: 'zhang-fei', beautyGeneralId: 'da-qiao', youthGeneralId: 'guan-yu' });
        same(ids(session), [...SIX].sort());
        for (const g of session.roster) {
            assert.equals(g.age, 15);
            assert.isTrue(!!(g as { youth?: unknown }).youth, `${g.id} 應為少年版`);
        }
        assert.equals(session.leadGeneralId, 'zhao-yun');
        same(familyIds(session), []);
        assert.isTrue(session.isReworkSave());
        assert.isTrue(session.isCivilianYear());
    }));

    suite.test('開關開：存讀檔後仍成立；存檔欄位沒有比舊開局多', () => withFlag(true, async () => {
        const save = new PlayerSaveService(new MemoryStorageAdapter());
        await makeSession(save).startNewGameWithStarters(5, generals);
        const loaded = makeSession(save);
        assert.isTrue(await loaded.load());
        same(ids(loaded), [...SIX].sort());
        assert.equals(loaded.leadGeneralId, 'zhao-yun');
        same(familyIds(loaded), []);
        assert.isTrue(loaded.isReworkSave());
        assert.isTrue(loaded.isCivilianYear());
        const reworkKeys = Object.keys(loaded.createSnapshot());
        configureFirstYearFlow({ firstYearRework: false });
        const old = makeSession(new PlayerSaveService(new MemoryStorageAdapter()));
        await old.startNewGameWithStarters(5, generals);
        const oldKeys = new Set(Object.keys(old.createSnapshot()));
        same(reworkKeys.filter((k) => !oldKeys.has(k)), []);
        // 驗收時拿掉網址參數再讀：六少年不會被當成舊檔補登義子
        const off = makeSession(save);
        await off.load();
        same(familyIds(off), []);
        assert.isFalse(off.isReworkSave());
    }));

    suite.test('開關關：照舊開局；舊檔在開關開時也不算新流程', async () => {
        const save = new PlayerSaveService(new MemoryStorageAdapter());
        await withFlag(false, async () => {
            const session = makeSession(save);
            await session.startNewGameWithStarters(5, generals);
            assert.equals(session.leadGeneralId, 'zhang-fei');
            assert.equals(session.roster.length, 8);
            assert.isTrue(ids(session).includes(SEEDLING));
            same(familyIds(session).sort(), [SEEDLING, 'zhao-yun'].sort());
            assert.isFalse(session.isReworkSave());
            assert.isFalse(session.isCivilianYear());
        });
        await withFlag(true, async () => {
            const loaded = makeSession(save);
            await loaded.load();
            assert.equals(loaded.roster.length, 8);
            assert.isFalse(loaded.isReworkSave());
            assert.isFalse(loaded.isCivilianYear());
        });
    });

    return suite;
}
