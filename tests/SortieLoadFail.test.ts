// @spec-source → 招式定義檔載入失敗時按出征要有回應、可重試
import { TestSuite, assert } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

type Cache = { loadTacticDefinitionMap(): Promise<Map<string, unknown>> };
type Setup = { openSortieSetupFromLobby(ctx: unknown): void };
const CACHE = '../assets/scripts/ui/components/general-detail/SkillDefinitionCache';
const SETUP = '../assets/scripts/ui/scenes/lobby/LobbySortieSetup';

/** 重新載入模組：別的測試可能已把定義檔讀進快取；用 require 免得把畫面檔拉進型別檢查 */
function freshModules(): Cache & Setup {
    for (const path of [CACHE, SETUP]) delete require.cache[require.resolve(path)];
    const cache = require(CACHE) as Cache;
    return { loadTacticDefinitionMap: cache.loadTacticDefinitionMap, openSortieSetupFromLobby: (require(SETUP) as Setup).openSortieSetupFromLobby };
}

const flush = async (): Promise<void> => { for (let i = 0; i < 40; i++) await Promise.resolve(); };

export function createSortieLoadFailSuite(): TestSuite {
    const suite = new TestSuite('SortieLoadFail（出征載入失敗）');

    suite.test('定義檔載不到：按出征跳提示，再按會重新載', async () => {
        const resource = services().resource as unknown as { loadJson: (path: string) => Promise<unknown> };
        const { loadTacticDefinitionMap, openSortieSetupFromLobby } = freshModules();
        const event = services().event as unknown as { emit: (name: string, payload?: unknown) => void };
        const loadJson = resource.loadJson; const emit = event.emit;
        let loads = 0;
        const toasts: string[] = [];
        resource.loadJson = (path) => { if (path.endsWith('tactic-library')) loads++; return Promise.reject(new Error('offline')); };
        event.emit = (name, payload) => { if (name === 'SHOW_TOAST') toasts.push((payload as { message: string }).message); };
        try {
            const ctx = { sortie: null, sortieHost: null, sortieFromBattleEntry: false, onSortieCancelled: () => undefined, demandSortieMount: () => Promise.reject(new Error('offline')) };
            openSortieSetupFromLobby(ctx);
            await flush();
            openSortieSetupFromLobby(ctx);
            await flush();
            assert.equals(2, toasts.length);
            assert.equals(2, loads, '第二次按要重新載，不能拿到上次失敗的快取');
            resource.loadJson = () => Promise.resolve({ data: [] });
            assert.equals(0, (await loadTacticDefinitionMap()).size);
        } finally {
            resource.loadJson = loadJson;
            event.emit = emit;
        }
    });

    return suite;
}
