// @spec-source → 1227-b 大廳阻擋畫面規格一次預抓
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

export function createLobbySpecPrefetch1227bSuite(): TestSuite {
    const { prefetchScreenSpecs } = require('../assets/scripts/ui/core/LobbyScreenPrefetch');
    const { UISpecLoader } = require('../assets/scripts/ui/core/UISpecLoader');
    const suite = new TestSuite('LobbySpecPrefetch 大廳畫面規格預抓（1227-b）');

    suite.test('同時發出；失敗或直接丟錯都不往外拋、不擋其他份', async () => {
        const asked: string[] = [];
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const loader = {
            loadFullScreen: (id: string) => {
                asked.push(id);
                if (id === 'throws') throw new Error('sync');
                return id === 'rejects' ? Promise.reject(new Error('net')) : gate;
            },
        };
        let done = false;
        const job = prefetchScreenSpecs(loader, ['rejects', 'throws', 'ok'], 'portrait').then(() => { done = true; });
        assert.equals('rejects,throws,ok', asked.join(','));
        assert.isFalse(done);
        release();
        await job;
        assert.isTrue(done);
    });

    suite.test('預抓失敗不污染快取：掛載時重載就成功', async () => {
        let online = false;
        const loader = new UISpecLoader({
            loadJson: async (p: string) => {
                if (!online) throw new Error('offline');
                if (p.startsWith('ui-spec/screens/')) return { id: 's', layout: 'l', skin: 'k' };
                return p.startsWith('ui-spec/skins/') ? { id: 'k', slots: {} } : { id: 'l', canvas: {}, root: { type: 'container', name: 'root' } };
            },
        });
        const warn = console.warn;
        console.warn = () => undefined;
        try {
            await prefetchScreenSpecs(loader, ['s'], 'landscape');
            online = true;
            const full = await loader.loadFullScreen('s');
            assert.equals('root', full.layout.root.name);
        } finally { console.warn = warn; }
    });

    suite.test('同一路徑同時載入只向引擎要一次、只記一份', async () => {
        const cc = require('cc');
        const { ResourceManager } = require('../assets/scripts/core/systems/ResourceManager');
        const saved = cc.resources.load;
        const pending: Array<(e: unknown, a: unknown) => void> = [];
        let refs = 0;
        cc.resources.load = (_p: string, _t: unknown, done: (e: unknown, a: unknown) => void) => { pending.push(done); };
        try {
            const rm = new ResourceManager();
            const first = rm.loadJson('x');
            const second = rm.loadJson('x');
            assert.equals(1, pending.length);
            pending[0](new Error('net'), null);
            await Promise.all([first.catch(() => undefined), second.catch(() => undefined)]);
            const third = rm.loadJson('x');
            assert.equals(2, pending.length, '失敗後要能重載');
            pending[1](null, { json: { ok: 1 }, addRef: () => { refs += 1; } });
            await third;
            await rm.loadJson('x');
            assert.equals(1, refs);
            assert.equals(2, pending.length);
        } finally { cc.resources.load = saved; }
    });

    suite.test('接線：在阻擋掛載迴圈前等預抓；清單裡的畫面檔都存在', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        const at = src.indexOf('await prefetchScreenSpecs(');
        assert.isTrue(at > 0 && at < src.indexOf('for (let index = 0; index < mounts.length; index++)'));
        const list = /function lobbyBlockingScreens[\s\S]*?return \[([\s\S]*?)\];/.exec(src)![1];
        for (const id of (list.match(/'[^']+'/g) ?? []).map((q) => q.slice(1, -1))) {
            if (id === 'portrait') continue;
            assert.isTrue(fs.existsSync(path.resolve(__dirname, `../assets/resources/ui-spec/screens/${id}.json`)), id);
        }
    });

    return suite;
}
