/**
 * QaSaveSlot.test.ts — QA 隔離存檔槽：只在預覽模式生效、非預覽忽略參數且不碰正式存檔 key。
 */
import { TestSuite, assert } from './TestRunner';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PrefixedStorageAdapter, QA_SAVE_FRESH_PREFIX, qaSaveKey, resolveQaSavePrefix } from '../assets/scripts/core/storage/QaSaveSlot';

export function createQaSaveSlotSuite(): TestSuite {
    const suite = new TestSuite('QaSaveSlot (QA 隔離存檔槽)');

    suite.test('預覽模式帶 ?qaSave=fresh 才回前綴', () => {
        assert.equals(QA_SAVE_FRESH_PREFIX, resolveQaSavePrefix(true, '?qaSave=fresh'));
        assert.equals(QA_SAVE_FRESH_PREFIX, resolveQaSavePrefix(true, '?a=1&qaSave=fresh&b=2'));
        assert.equals('', resolveQaSavePrefix(true, ''));
        assert.equals('', resolveQaSavePrefix(true, '?qaSave=other'));
        assert.equals('', resolveQaSavePrefix(true, '?qaSave='));
        assert.equals('', resolveQaSavePrefix(true, undefined));
    });

    suite.test('非預覽（公開版、正式遊玩）帶參數一律忽略', () => {
        assert.equals('', resolveQaSavePrefix(false, '?qaSave=fresh'));
        assert.equals('', resolveQaSavePrefix(undefined as unknown as boolean, '?qaSave=fresh'));
        assert.equals('', resolveQaSavePrefix('true' as unknown as boolean, '?qaSave=fresh'), '只認布林 true');
    });

    suite.test('qaSaveKey：有前綴加前綴、沒前綴原樣', () => {
        assert.equals('qa-fresh:player.save', qaSaveKey('player.save', QA_SAVE_FRESH_PREFIX));
        assert.equals('player.save', qaSaveKey('player.save', ''));
    });

    suite.test('隔離槽讀寫只動前綴 key，正式存檔原封不動', async () => {
        const inner = new MemoryStorageAdapter();
        await inner.set('player.save', { who: 'real' });
        await inner.set('ucuf.other', 1);
        const qa = new PrefixedStorageAdapter(inner, QA_SAVE_FRESH_PREFIX);
        await qa.init();
        assert.equals(null, await qa.get('player.save'), '隔離槽看不到正式存檔');
        await qa.set('player.save', { who: 'qa' });
        await qa.set('legacy.x', 2);
        assert.equals('qa', (await qa.get<{ who: string }>('player.save'))!.who);
        assert.equals('real', (await inner.get<{ who: string }>('player.save'))!.who, '正式 key 沒被覆寫');
        assert.equals(null, await inner.get('legacy.x'), '沒前綴的 key 沒被寫入');
        assert.equals(2, await inner.get('qa-fresh:legacy.x'));
        await qa.delete('legacy.x');
        assert.equals(null, await inner.get('qa-fresh:legacy.x'));
    });

    suite.test('每次載入從新手局開始：init 清掉槽內舊主存檔，不動正式存檔', async () => {
        const inner = new MemoryStorageAdapter();
        await inner.set('player.save', { who: 'real' });
        await inner.set('qa-fresh:player.save', { who: 'oldQa' });
        const qa = new PrefixedStorageAdapter(inner, QA_SAVE_FRESH_PREFIX);
        await qa.init();
        assert.equals(null, await inner.get('qa-fresh:player.save'));
        assert.equals('real', (await inner.get<{ who: string }>('player.save'))!.who);
        await qa.set('player.save', { who: 'qa2' });
        await qa.init();
        assert.equals('qa2', (await qa.get<{ who: string }>('player.save'))!.who, '同一次載入重複 init 不會再清');
    });

    suite.test('clear() 不會清到正式資料', async () => {
        const inner = new MemoryStorageAdapter();
        await inner.set('player.save', { who: 'real' });
        const qa = new PrefixedStorageAdapter(inner, QA_SAVE_FRESH_PREFIX);
        await qa.init();
        await qa.clear();
        assert.equals('real', (await inner.get<{ who: string }>('player.save'))!.who);
    });

    suite.test('網址字串沒有問號也能解析；同名參數重複取第一個；其他值不啟用', () => {
        assert.equals(QA_SAVE_FRESH_PREFIX, resolveQaSavePrefix(true, 'qaSave=fresh'));
        assert.equals('', resolveQaSavePrefix(true, '?qaSave=Fresh'), '大小寫不同不啟用');
        assert.equals('', resolveQaSavePrefix(true, '?qasave=fresh'), '參數名大小寫不同不啟用');
        assert.equals('', resolveQaSavePrefix(true, null));
        assert.equals(QA_SAVE_FRESH_PREFIX, resolveQaSavePrefix(true, '?qaSave=fresh&qaSave=other'), '重複取第一個');
    });

    suite.test('隔離槽轉發 query／統計／名稱，名稱含前綴；init 只清主存檔不清別的 key', async () => {
        const inner = new MemoryStorageAdapter();
        await inner.set('qa-fresh:keep.me', 7);
        const qa = new PrefixedStorageAdapter(inner, QA_SAVE_FRESH_PREFIX);
        assert.isTrue(qa.adapterName.endsWith(QA_SAVE_FRESH_PREFIX), '名稱含前綴');
        await qa.init();
        assert.equals(7, await qa.get('keep.me'), '非主存檔的槽內 key 不被清');
        const stats = await qa.getStorageStats();
        assert.isTrue(stats !== undefined, '統計可取');
        await qa.dispose();
    });

    return suite;
}
