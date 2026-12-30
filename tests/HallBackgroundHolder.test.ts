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

    return suite;
}
