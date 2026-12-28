/**
 * V64WorldSaveSortie.test.ts — v64 存檔在 v65 出戰流程下的判定（無畫面）
 * (a) 不被判成新首年流程；(b) 可出戰名單；(c) 主將可出戰；
 * (d) 空 deck 出戰要有可顯示的原因（目前若靜默，此測試失敗，不放寬斷言）；
 * (e) 一鍵最佳陣容補上 deck 後出戰能進戰場。
 * 存檔來源：環境變數 V64_SAVE_DIR，預設為 scratchpad\saves（不在 repo 內）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { configureFirstYearFlow, isFirstYearReworkOn } from '../assets/scripts/core/systems/FirstYearFlow';
import { SortieSetupController } from '../assets/scripts/ui/core/SortieSetupController';
import { SortieLoadoutGate } from '../assets/scripts/shared/BattleEntryParams';
import { confirmSortieSetup, type LobbySortieSetupContext } from '../assets/scripts/ui/scenes/lobby/LobbySortieSetup';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { TROOP_COUNTER_MAP } from '../assets/scripts/core/config/Constants';
import { buildTallyCardCatalog } from '../assets/scripts/core/config/TallyCardCatalog';
import { buildAiTallyPool } from '../assets/scripts/core/systems/AiTallyPool';
import { parsePreBattleWeights } from '../assets/scripts/core/systems/PreBattleRecommend';
import { zhTwLookup } from './SortieZhTwLookup';

const ROOT = path.join(__dirname, '..');
const SAVE_DIR = process.env.V64_SAVE_DIR ?? 'C:/Users/User/AppData/Local/Temp/claude/24b210bbfa013a93/5cac8c74-9409-4f46-88fd-83a78d8475ba/scratchpad/saves';
const SAVES = ['world-v64-y1-summer.json', 'world-v64-y3-spring.json'] as const;
const EXPECTED_SORTIE = ['gan-ning', 'sun-ce', 'wei-yan', 'xiahou-dun', 'zhang-fei', 'zhang-he', 'zhao-yun'];
const COMMANDER = 'zhang-fei';

const readJson = (file: string): unknown => JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', `${file}.json`), 'utf8'));
const generals = readJson('generals') as GeneralConfig[];

function makeSession(save: PlayerSaveService): GameSession {
    const session = new GameSession(5);
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(save);
    session.setAutoSave(false);
    session.setGeneralTemplates(generals);
    session.configureFamily(readJson('family-config') as never);
    return session;
}

async function withFlag<T>(on: boolean, run: () => Promise<T>): Promise<T> {
    configureFirstYearFlow({ firstYearRework: on });
    try { return await run(); } finally { configureFirstYearFlow(null); }
}

/** 以 v65 讀檔路徑載入 v64 存檔（PlayerSaveService 寫入 → GameSession.load 讀回） */
async function loadV64(file: string): Promise<GameSession> {
    const snapshot = JSON.parse(fs.readFileSync(path.join(SAVE_DIR, file), 'utf8'));
    const save = new PlayerSaveService(new MemoryStorageAdapter());
    await save.save(snapshot);
    const session = makeSession(save);
    assert.isTrue(await session.load(), `${file} 讀檔失敗`);
    return session;
}

function controllerFor(session: GameSession): SortieSetupController {
    const weights = parsePreBattleWeights(readJson('prebattle-recommend-weights') as never);
    const cards = (): Array<{ cardId: string; name: string; unitType: string; rarity: string }> =>
        Array.from(buildTallyCardCatalog().entries()).map(([cardId, card]) => ({ cardId, name: card.unitName, unitType: card.unitType, rarity: card.rarity }));
    return new SortieSetupController({
        session,
        lookup: zhTwLookup(),
        prebattle: { weights, encounters: () => [], currentEncounterId: () => null, cards },
        best: { counterTable: TROOP_COUNTER_MAP },
    } as unknown as ConstructorParameters<typeof SortieSetupController>[0]);
}

/** 出戰按鈕（btnConfirmSortie）接的是 confirmSortieSetup；這裡只替換戰場入口的兩個呼叫點 */
function confirmCtx(session: GameSession, ctrl: SortieSetupController): { ctx: LobbySortieSetupContext; enters: () => number } {
    let enters = 0;
    const ctx = {
        generals: session.roster,
        encounters: [],
        sessionEventUnsubscribers: [],
        deckSelect: null,
        leadSelect: null,
        loadoutGate: new SortieLoadoutGate(),
        currentEncounter: () => undefined,
        encounterWeather: () => 'clear',
        ensureWeatherTable: async () => undefined,
        mountPreviewScreenHost: async () => { throw new Error('測試不掛畫面'); },
        bringNodeToFront: () => undefined,
        enterBattle: async () => { enters += 1; },
        onClickEnterBattle: () => { enters += 1; },
        sortieFromBattleEntry: true,
        onSortieCancelled: () => undefined,
        sortieHost: null,
        sortie: ctrl,
        comboRoster: null,
    } as unknown as LobbySortieSetupContext;
    return { ctx, enters: () => enters };
}

export function createV64WorldSaveSortieSuite(): TestSuite {
    const suite = new TestSuite('V64WorldSaveSortie');

    for (const file of SAVES) {
        const tag = file.replace('world-v64-', '').replace('.json', '');

        suite.test(`[${tag}] (a) 載入 v65 後不被判成新首年流程`, () => withFlag(true, async () => {
            const session = await loadV64(file);
            assert.isTrue(isFirstYearReworkOn(), '測試前提：首年改造開關開');
            assert.isFalse(session.isReworkSave(), 'v64 存檔沒有 firstYearRework 標記，應走舊流程');
            assert.isFalse(session.isCivilianYear());
        }));

        suite.test(`[${tag}] (b) 可出戰名單與 7 人相同（picker 同一來源 getSortieGenerals）`, () => withFlag(true, async () => {
            const session = await loadV64(file);
            const picker = session.getSortieGenerals().map((g) => g.id).sort();
            assert.equals(JSON.stringify(EXPECTED_SORTIE), JSON.stringify(picker), `實際可出戰：${picker.join(',')}`);
            const ctrl = controllerFor(session);
            const strip = ctrl.rosterView().filter((e) => e.eligible).map((e) => e.id).sort();
            assert.equals(JSON.stringify(EXPECTED_SORTIE), JSON.stringify(strip), `底列可出戰：${strip.join(',')}`);
        }));

        suite.test(`[${tag}] (c) 主將 zhang-fei 可出戰，有卡組時出戰鈕可按`, () => withFlag(true, async () => {
            const session = await loadV64(file);
            assert.equals(COMMANDER, session.leadGeneralId ?? '');
            const check = session.checkSortieDeployable(COMMANDER);
            assert.isTrue(check.eligible, `不可出戰原因：${check.reasons.join(',')}`);
            // 出戰鈕的閘門要求 deck 非空（空 deck 見 (d)）；直接補卡組，不走一鍵最佳（它會換主將）
            const granted = buildAiTallyPool(buildTallyCardCatalog()).slice(0, 4);
            await session.registerTallyCards(granted);
            const ids = granted.map((c) => c.templateId);
            await session.setDeck(ids, Array.from(buildTallyCardCatalog().keys()));
            assert.isTrue(session.deck.length > 0, '測試前提：deck 非空');
            const ctrl = controllerFor(session);
            const view = ctrl.getView();
            assert.equals(COMMANDER, view.commanderId ?? '');
            assert.isTrue(view.enabled.btnConfirmSortie === true, '出戰鈕應可按');
        }));

        suite.test(`[${tag}] (d) 空 deck 按出戰：必須有可顯示的原因（目前行為記錄於回報）`, () => withFlag(true, async () => {
            const session = await loadV64(file);
            assert.equals(0, session.deck.length, '測試前提：deck 為空');
            services().initialize();
            const ctrl = controllerFor(session);
            const { ctx, enters } = confirmCtx(session, ctrl);
            const toasts: string[] = [];
            const off = services().event.on('SHOW_TOAST', (p: unknown) => { toasts.push(String((p as { message?: string }).message ?? '')); });
            try {
                confirmSortieSetup(ctx);
            } finally { off(); }
            const notice = ctrl.getView().texts.sortieNotice;
            const shown = toasts.length > 0 || notice.trim() !== '';
            assert.isTrue(shown, `空 deck 出戰靜默：進戰場入口呼叫 ${enters()} 次、提示 ${toasts.length} 則、notice="${notice}"`);
        }));

        suite.test(`[${tag}] (e) 一鍵最佳陣容補上 deck 後出戰能進戰場`, () => withFlag(true, async () => {
            const session = await loadV64(file);
            services().initialize();
            // 開局補卡：用遊戲自己的虎符目錄產卡（buildAiTallyPool←buildTallyCardCatalog），再走 registerTallyCards 入庫
            const granted = buildAiTallyPool(buildTallyCardCatalog()).slice(0, 4);
            assert.equals(4, granted.length, '虎符目錄應至少 4 張');
            await session.registerTallyCards(granted);
            const ctrl = controllerFor(session);
            const applied = await ctrl.applyBestLineup();
            assert.isTrue(applied, `一鍵最佳陣容失敗：${ctrl.getView().texts.sortieNotice}`);
            assert.isTrue(session.deck.length > 0, '一鍵最佳陣容後 deck 應非空');
            const { ctx, enters } = confirmCtx(session, ctrl);
            confirmSortieSetup(ctx);
            assert.equals(1, enters(), '出戰應呼叫進戰場入口一次');
            assert.isTrue(session.checkSortieDeployable(session.leadGeneralId ?? '').eligible, '主將仍須可出戰');
        }));
    }

    return suite;
}
