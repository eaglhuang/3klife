/**
 * ServerConfigBundle.test.ts — 伺服器配表包與配表版本（PROG-2-12523）
 *
 * 鎖住：
 * - configVerOf：同內容同版本、內容一改版本就變、格式 cfg1-<16 碼 hex>，物件鍵順序不影響。
 * - effectiveRewardConfig：轉蛋池覆蓋基礎設定的同 id 獎池，其他保留（ServiceLoader 與發布工具共用）。
 * - parseServerConfigBundle：格式對且雜湊對得上版本才收；被改過的內容回 null（伺服器不信任竄改的配表）。
 *
 * Unity 對照：像 Addressables 的 content hash，資料一變 hash 就變，伺服器用 hash 找到同一份 catalog。
 */
import { assert, TestSuite } from './TestRunner';
import {
    configVerOf, effectiveRewardConfig, parseServerConfigBundle, SERVER_CONFIG_BUNDLE_VERSION, serverConfigObjectKey, type ServerConfigBundle,
} from '../assets/scripts/shared/api/ServerConfigBundle';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import { buildServerConfigBundles } from '../tools_node/build-server-config';

function pool(id: string, amount: number) {
    return { id, entries: [{ id: 'c', weight: 1, effect: { kind: 'currency', id: 'bronze', amount } }], sources: ['quest'] };
}

function bundle(amount = 5): ServerConfigBundle {
    return { v: SERVER_CONFIG_BUNDLE_VERSION, reward: normalizeRewardConfig({ pools: [pool('POOL_A', amount)], bundles: [] }) };
}

export function createServerConfigBundleSuite(): TestSuite {
    const suite = new TestSuite('ServerConfigBundle (伺服器配表包 PROG-2-12523)');

    suite.test('configVerOf：同內容同版本、格式 cfg1-16 碼 hex', () => {
        const v = configVerOf(bundle());
        assert.isTrue(/^cfg1-[0-9a-f]{16}$/.test(v));
        assert.equals(v, configVerOf(bundle()));
    });

    suite.test('configVerOf：獎池內容一改版本就變', () => {
        assert.isFalse(configVerOf(bundle(5)) === configVerOf(bundle(6)));
    });

    suite.test('configVerOf：物件鍵順序不影響版本', () => {
        const b = bundle();
        const reordered = JSON.parse(JSON.stringify({ reward: b.reward, v: b.v })) as ServerConfigBundle;
        assert.equals(configVerOf(b), configVerOf(reordered));
    });

    suite.test('effectiveRewardConfig：轉蛋池覆蓋同 id 獎池，其他保留；沒有轉蛋池回原設定', () => {
        const base = normalizeRewardConfig({ pools: [pool('POOL_A', 1), pool('POOL_B', 2)], bundles: [] });
        const extra = normalizeRewardConfig({ pools: [pool('POOL_A', 9)], bundles: [] }).pools;
        const merged = effectiveRewardConfig(base, extra);
        assert.equals('POOL_B,POOL_A', merged.pools.map((p) => p.id).join(','));
        assert.equals(base, effectiveRewardConfig(base, null));
        assert.equals(base, effectiveRewardConfig(base, []));
    });

    suite.test('parseServerConfigBundle：版本對得上才收；內容被改過回 null', () => {
        const b = bundle();
        const ver = configVerOf(b);
        const ok = parseServerConfigBundle(JSON.stringify(b), ver);
        assert.isTrue(ok !== null);
        const tampered = JSON.parse(JSON.stringify(b)) as ServerConfigBundle;
        (tampered.reward.pools[0].entries[0] as unknown as { weight: number }).weight = 99;
        assert.equals(null, parseServerConfigBundle(JSON.stringify(tampered), ver));
        assert.equals(null, parseServerConfigBundle('not json', ver));
        assert.equals(null, parseServerConfigBundle(JSON.stringify({ v: 999, reward: b.reward }), ver));
    });

    suite.test('serverConfigObjectKey：R2 路徑 config/<ver>/server-config.json', () => {
        assert.equals('config/cfg1-0123456789abcdef/server-config.json', serverConfigObjectKey('cfg1-0123456789abcdef'));
    });

    suite.test('發布工具：用真資料組出 base／gacha／destiny 三包，存成 JSON 再讀回雜湊仍對得上版本', () => {
        const built = buildServerConfigBundles();
        assert.equals('base,gacha,destiny', built.map((b) => b.name).join(','));
        for (const b of built) {
            assert.isTrue(parseServerConfigBundle(JSON.stringify(b.bundle), b.ver) !== null);
        }
        assert.isTrue(built[1].bundle.reward.pools.length > 0);
    });

    return suite;
}
