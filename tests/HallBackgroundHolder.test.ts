import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { BigImageCache } from '../assets/scripts/core/bigimage/BigImageCache';
import { HallBackgroundHolder } from '../assets/scripts/ui/core/HallBackgroundHolder';

export function createHallBackgroundHolderSuite(): TestSuite {
    const suite = new TestSuite('HallBackgroundHolder');

    suite.test('換季只留當季那張：新圖換上後舊圖卸載；載入失敗保留舊圖', () => {
        const live = new Set<string>();
        const queue: Array<() => void> = []; // 模擬 Cocos 非同步載入
        const flush = (): void => { while (queue.length) queue.shift()!(); };
        const cache = new BigImageCache<string>({
            load: (path, done) => { queue.push(() => { if (path === 'bad') done(new Error('x')); else done(null, path); }); },
            sizeOf: () => 4,
            retain: (asset) => { live.add(asset); },
            dispose: (asset) => { live.delete(asset); },
        }, { maxEntries: 1 });
        const holder = new HallBackgroundHolder(cache);
        const shown: Array<string | null> = [];
        for (const path of ['spring', 'summer', 'summer', 'bad', 'autumn']) { holder.show(path, (a) => shown.push(a)); flush(); }
        assert.equals('spring,summer,summer,,autumn', shown.join(','));
        assert.equals('autumn', [...live].join(','));
        // 還沒載完就連換兩季：只留最後一張
        holder.show('winter', (a) => shown.push(a));
        holder.show('spring', (a) => shown.push(a));
        flush();
        assert.equals('spring', [...live].join(','));
        assert.equals('spring', shown[shown.length - 1]);
    });

    suite.test('兩個持有者共用快取：四季輪完只剩當季一張；離開大廳全放，回來重載後才算好', () => {
        const live = new Set<string>();
        const queue: Array<() => void> = [];
        const flush = (): void => { while (queue.length) queue.shift()!(); };
        const cache = new BigImageCache<string>({
            load: (path, done) => { queue.push(() => done(null, path)); },
            sizeOf: () => 4,
            retain: (asset) => { live.add(asset); },
            dispose: (asset) => { live.delete(asset); },
        }, { maxEntries: 1 });
        const hall = new HallBackgroundHolder(cache);
        const backdrop = new HallBackgroundHolder(cache);
        for (const season of ['spring', 'summer', 'autumn', 'winter']) {
            hall.show(season, () => undefined);
            backdrop.show(season, () => undefined);
            flush();
            assert.equals(season, [...live].join(','));
        }
        hall.clear();
        assert.equals('winter', [...live].join(','), '另一個還在用就不能卸');
        backdrop.clear();
        cache.purgeUnreferenced();
        assert.equals(0, live.size);
        hall.show('winter', () => undefined);
        hall.clear(); // 載到一半離開：之後載完也要能清掉
        cache.purge('');
        flush();
        assert.equals(0, live.size);
    });

    suite.test('大廳接線：離場歸還、揭開前等底圖', () => {
        const scene = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.isTrue(scene.includes('releaseLobbyBackgrounds();') && scene.includes('this._lobbyBackdrop?.dispose();'));
        const wait = scene.indexOf('await whenLobbyBackgroundsReady();');
        assert.isTrue(wait > 0 && wait < scene.indexOf('SceneLoadProgress.complete();', wait));
    });

    return suite;
}
