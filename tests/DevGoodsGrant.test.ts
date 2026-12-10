/**
 * DevGoodsGrant 純邏輯測試（PROG-2-11050）
 *
 * 驗證：發放意圖解析（成品 id 與 itemId 皆可、數量須為 1～20 整數）、
 * 經共用 API item.grant 發放（來源 REWARD；規劃失敗不呼叫 API）、
 * window.__dev 掛鉤只在掛上期間存在、面板資料檔的 goodsGrant 項目解析。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    DEV_GOODS_GRANT_MAX_QTY,
    DEV_HOOK_GLOBAL,
    type DevGoodsApiPort,
    devGoodsGrantArgs,
    grantDevGoods,
    installDevGoodsHook,
    planDevGoodsGrant,
    removeDevGoodsHook,
} from '../assets/scripts/core/dev/DevGoodsGrant';
import { parseDevToolPanelConfig } from '../assets/scripts/core/dev/DevToolPanelConfig';
import { productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';

const ROOT = join(__dirname, '..');

function fakeApi(ok: boolean): { port: DevGoodsApiPort; calls: Array<{ name: string; args: unknown }> } {
    const calls: Array<{ name: string; args: unknown }> = [];
    const port: DevGoodsApiPort = {
        cmd: async (name: string, args: unknown) => {
            calls.push({ name, args });
            return { ok };
        },
    };
    return { port, calls };
}

export function createDevGoodsGrantSuite(): TestSuite {
    const suite = new TestSuite('DevGoodsGrant (測試工具發放生活成品 PROG-2-11050)');

    suite.test('規劃：成品 id 與 itemId 都可解析，數量 1／5／20 合法', () => {
        const byGood = planDevGoodsGrant('good_cooking_brew', 5);
        assert.isTrue(byGood.ok, '成品 id 應合法');
        if (!byGood.ok) return;
        assert.equals(productItemIdOf('good_cooking_brew'), byGood.itemId);
        assert.equals(5, byGood.qty);
        const byItem = planDevGoodsGrant(productItemIdOf('good_cooking_brew'), 1);
        assert.isTrue(byItem.ok, 'itemId 也應合法');
        for (const n of [1, 5, DEV_GOODS_GRANT_MAX_QTY]) {
            assert.isTrue(planDevGoodsGrant('good_smithing', n).ok, `數量 ${n} 應合法`);
        }
    });

    suite.test('規劃：數量為 0、負數、小數、NaN 拒絕（bad-qty），超過上限拒絕（over-cap）', () => {
        for (const bad of [0, -1, 1.5, Number.NaN]) {
            const r = planDevGoodsGrant('good_smithing', bad);
            assert.isFalse(r.ok, `數量 ${bad} 應拒絕`);
            if (!r.ok) assert.equals('bad-qty', r.reason);
        }
        const over = planDevGoodsGrant('good_smithing', DEV_GOODS_GRANT_MAX_QTY + 1);
        assert.isFalse(over.ok);
        if (!over.ok) assert.equals('over-cap', over.reason);
    });

    suite.test('規劃：未知成品回 unknown-good', () => {
        const r = planDevGoodsGrant('good_not_exist', 1);
        assert.isFalse(r.ok);
        if (!r.ok) assert.equals('unknown-good', r.reason);
    });

    suite.test('發放參數：itemId／qty 與來源 REWARD（與練習成品入庫同一路徑）', () => {
        const plan = planDevGoodsGrant('good_smithing', 20);
        assert.isTrue(plan.ok);
        if (!plan.ok) return;
        const args = devGoodsGrantArgs(plan);
        assert.equals(productItemIdOf('good_smithing'), args.itemId);
        assert.equals(20, args.qty);
        assert.equals('REWARD', args.source);
    });

    suite.test('grantDevGoods：走 item.grant；規劃失敗不呼叫 API；API 拒絕時回 api-refused', async () => {
        const ok = fakeApi(true);
        const res = await grantDevGoods(ok.port, 'good_smithing', 5);
        assert.isTrue(res.ok);
        assert.equals(1, ok.calls.length);
        assert.equals('item.grant', ok.calls[0].name);

        const bad = fakeApi(true);
        const refused = await grantDevGoods(bad.port, 'good_smithing', 21);
        assert.isFalse(refused.ok);
        assert.equals(0, bad.calls.length, '數量超限不應呼叫 API');

        const denied = fakeApi(false);
        const denyRes = await grantDevGoods(denied.port, 'good_smithing', 1);
        assert.isFalse(denyRes.ok);
        if (!denyRes.ok) assert.equals('api-refused', denyRes.reason);
    });

    suite.test('window 掛鉤：掛上才有 __dev.grantGoods，移除後消失', async () => {
        const target: Record<string, unknown> = {};
        const api = fakeApi(true);
        installDevGoodsHook(target, () => api.port);
        const hook = target[DEV_HOOK_GLOBAL] as { grantGoods: (id: string, n: number) => Promise<{ ok: boolean }> };
        assert.isTrue(typeof hook.grantGoods === 'function');
        const r = await hook.grantGoods('good_smithing', 1);
        assert.isTrue(r.ok);
        assert.equals(1, api.calls.length);
        removeDevGoodsHook(target);
        assert.isTrue(target[DEV_HOOK_GLOBAL] === undefined, '移除後不應存在');
    });

    suite.test('面板資料檔：goodsGrant 項目解析，counts 非法值被濾掉', () => {
        const raw = JSON.parse(readFileSync(join(ROOT, 'assets/resources/data/dev-tools/dev-tool-panels.json'), 'utf8')) as unknown;
        const parsed = parseDevToolPanelConfig(raw);
        assert.lengthEquals(0, parsed.errors);
        const resources = parsed.config.tabs.find((t) => t.id === 'resources');
        const items = resources?.groups.flatMap((g) => g.items) ?? [];
        const grant = items.find((i) => i.type === 'goodsGrant');
        assert.isTrue(grant !== undefined, '資源分頁應有成品發放列');
        if (grant && grant.type === 'goodsGrant') assert.equals('1,5,20', grant.counts.join(','));

        const mixed = parseDevToolPanelConfig({
            tabs: [{ id: 'x', groups: [{ titleKey: 't', items: [{ type: 'goodsGrant', labelKey: 'k', counts: [1, 21, 0, 5] }] }] }],
        });
        const g = mixed.config.tabs[0].groups[0].items[0];
        assert.isTrue(g.type === 'goodsGrant');
        if (g.type === 'goodsGrant') assert.equals('1,5', g.counts.join(','));
    });

    return suite;
}
