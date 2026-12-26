/**
 * CommandTier.test.ts — 命令級別、tierOf、E7xx 錯誤碼、本機 adapter 產生 B 級命令紀錄（PROG-2-11663，doc_spec_1614 §4、§7）
 */
import { assert, TestSuite } from './TestRunner';
import { API_COMMANDS, type ApiCommandName } from '../assets/scripts/shared/api/ApiCommands';
import { API_ERRORS } from '../assets/scripts/shared/api/ApiErrors';
import { baseTierOf, PAID_CURRENCIES, tierOf } from '../assets/scripts/shared/api/CommandTier';
import { AUTH_LINK_REQUIRED } from '../assets/scripts/shared/api/AccountLinkPolicy';
import { decideRuleVer, keptRuleVers, RULE_VER, RULE_VER_AHEAD_REASON, RULE_VER_CLAMP_REASON } from '../assets/scripts/shared/api/RuleVersion';
import { LocalApiAdapter } from '../assets/scripts/core/api/localserver/LocalApiAdapter';
import type { CommandRecord } from '../assets/scripts/shared/api/ServerProtocol';

const NAMES = Object.keys(API_COMMANDS) as ApiCommandName[];

function familyOf(name: string): string {
    return name.slice(0, name.indexOf('.'));
}

export function createCommandTierSuite(): TestSuite {
    const suite = new TestSuite('CommandTier (命令級別與 tierOf PROG-2-11663)');

    suite.test('每個命令都登錄級別，且符合 doc_spec_1614 §4 的家族對照', () => {
        const B_FAMILIES = ['item', 'skill', 'task', 'story', 'occupancy', 'collection', 'family', 'grain', 'market', 'wallet'];
        for (const name of NAMES) {
            const tier = API_COMMANDS[name].tier;
            assert.isTrue(['A', 'B', 'C', 'special', 'debug'].includes(tier), `${name} 沒有合法級別`);
            const family = familyOf(name);
            if (family === 'debug') assert.equals('debug', tier, name);
            else if (B_FAMILIES.includes(family)) assert.equals('B', tier, name);
        }
        for (const name of ['save.pull', 'save.full', 'rng.issueSeed'] as ApiCommandName[]) assert.equals('special', API_COMMANDS[name].tier, name);
        for (const name of ['save.commit', 'save.write', 'save.load', 'save.read', 'save.rev'] as ApiCommandName[]) assert.equals('C', API_COMMANDS[name].tier, name);
        for (const name of ['reward.roll', 'reward.pity', 'reward.pity.redeem', 'shop.buy', 'shop.quote'] as ApiCommandName[]) assert.equals('A', API_COMMANDS[name].tier, name);
        for (const name of ['reward.claim', 'reward.pools', 'shop.list', 'shop.shelf', 'shop.sell', 'shop.sell.prices'] as ApiCommandName[]) assert.equals('B', API_COMMANDS[name].tier, name);
        assert.equals(undefined, baseTierOf('nope.cmd'));
    });

    suite.test('wallet.*：付費貨幣 gems 升為 A，其他幣別維持 B', () => {
        assert.isTrue(PAID_CURRENCIES.includes('gems'));
        assert.equals('A', tierOf('wallet.spend', { currency: 'gems', amount: 10 }));
        assert.equals('A', tierOf('wallet.earn', { currency: 'gems', amount: 10 }));
        assert.equals('A', tierOf('wallet.balance', { currency: 'gems' }));
        assert.equals('B', tierOf('wallet.spend', { currency: 'gold', amount: 10 }));
        assert.equals('B', tierOf('wallet.balance', {}));
        assert.equals('B', tierOf('wallet.spend', null));
    });

    suite.test('reward.roll：查不到獎池維持 A；查得到且不收付費貨幣才降為 B', () => {
        const ctx = {
            poolCurrencies: (poolId: string) => (poolId === 'paid' ? ['gems'] : poolId === 'free' ? ['tickets'] : undefined),
        };
        assert.equals('A', tierOf('reward.roll', { poolId: 'paid' }, ctx));
        assert.equals('B', tierOf('reward.roll', { poolId: 'free' }, ctx));
        assert.equals('A', tierOf('reward.roll', { poolId: 'unknown' }, ctx));
        assert.equals('A', tierOf('reward.roll', { poolId: 'free' }));
        assert.equals('A', tierOf('reward.pity.redeem', {}, ctx));
    });

    suite.test('shop.buy／shop.quote：付費貨架 A、一般貨架 B、查不到維持 A', () => {
        const ctx = { listingCurrency: (shopId: string) => (shopId === 'mall' ? 'gems' : shopId === 'market' ? 'gold' : undefined) };
        assert.equals('A', tierOf('shop.buy', { shopId: 'mall', listingId: 'x', qty: 1 }, ctx));
        assert.equals('B', tierOf('shop.buy', { shopId: 'market', listingId: 'x', qty: 1 }, ctx));
        assert.equals('B', tierOf('shop.quote', { shopId: 'market', listingId: 'x', qty: 1 }, ctx));
        assert.equals('A', tierOf('shop.buy', { shopId: 'other', listingId: 'x', qty: 1 }, ctx));
        assert.equals('A', tierOf('shop.buy', { shopId: 'market' }, ctx));
        assert.equals(undefined, tierOf('nope.cmd', {}));
    });

    suite.test('E7xx 錯誤碼依 Q-SRV-03 分段寫入，與綁定門檻常數一致', () => {
        const codes = Object.values(API_ERRORS).map((d) => d.code);
        assert.equals(codes.length, new Set(codes).size, '錯誤碼不得重複');
        const e7 = Object.values(API_ERRORS).filter((d) => d.code.indexOf('E7') === 0);
        for (const d of e7) {
            const n = Number(d.code.slice(1));
            // E711～E716：SRV-14 §10 伺服器 B 級分片（屬同步段 E700～E719，2026-12-21 使用者照建議定案）
            const inRange = (n >= 700 && n <= 716) || (n >= 720 && n <= 727) || (n >= 750 && n <= 754) || (n >= 770 && n <= 774) || (n >= 790 && n <= 798);
            assert.isTrue(inRange, `${d.code} 不在已定案的範圍`);
        }
        assert.equals(AUTH_LINK_REQUIRED, API_ERRORS.AUTH_LINK_REQUIRED.code);
        assert.equals(RULE_VER_CLAMP_REASON, API_ERRORS.RULE_VERSION_UNSUPPORTED.code);
        assert.equals(RULE_VER_AHEAD_REASON, API_ERRORS.RULE_VERSION_AHEAD.code);
        assert.equals('E706', API_ERRORS.ONLINE_ONLY.code);
        assert.equals('E709', API_ERRORS.QUOTA_DEGRADED.code);
    });

    suite.test('本機 adapter 只對成功的 B 級命令產生紀錄，帶 configVer、ruleVer、seedRef、idemKey', async () => {
        const records: CommandRecord[] = [];
        const adapter = new LocalApiAdapter({
            now: () => 5_000,
            onCommandRecord: (r) => records.push(r),
            configVer: () => 'cfg-7',
            lastRecordSeq: 41,
        });
        adapter.register('item.grant', () => ({ result: { ok: 1 }, seedRef: { kind: 'local', seed: 99 } }));
        adapter.register('wallet.spend', () => ({ result: {} }));
        adapter.register('save.commit', () => ({ result: {} }));
        adapter.register('item.count', () => ({ result: 3 }));

        assert.isTrue((await adapter.cmd('item.grant', { itemId: 'a', qty: 1 }, { idemKey: 'k1' })).ok);
        assert.isTrue((await adapter.cmd('wallet.spend', { currency: 'gems', amount: 1 }, { idemKey: 'k2' })).ok);
        assert.isTrue((await adapter.cmd('wallet.spend', { currency: 'gold', amount: 1 }, { idemKey: 'k3' })).ok);
        assert.isTrue((await adapter.cmd('save.commit', {}, { idemKey: 'k4' })).ok);
        assert.isTrue((await adapter.query('item.count', {})).ok);
        // 冪等重送不產生第二筆
        assert.isTrue((await adapter.cmd('item.grant', { itemId: 'a', qty: 1 }, { idemKey: 'k1' })).ok);

        assert.equals(2, records.length);
        assert.equals(42, records[0].seq);
        assert.equals('item.grant', records[0].name);
        assert.equals('k1', records[0].idemKey);
        assert.equals('cfg-7', records[0].configVer);
        assert.equals(RULE_VER, records[0].ruleVer);
        assert.equals(5_000, records[0].clientTime);
        assert.equals(99, records[0].seedRef && records[0].seedRef.kind === 'local' ? records[0].seedRef.seed : -1);
        assert.equals(43, records[1].seq);
        assert.equals('wallet.spend', records[1].name);
        assert.equals(undefined, records[1].seedRef);
    });

    suite.test('失敗的命令不產生紀錄；沒給 onCommandRecord 時照常運作', async () => {
        const records: CommandRecord[] = [];
        const adapter = new LocalApiAdapter({ now: () => 1, onCommandRecord: (r) => records.push(r) });
        adapter.register('item.consume', () => { throw new Error('boom'); });
        assert.isFalse((await adapter.cmd('item.consume', {}, { idemKey: 'x' })).ok);
        assert.equals(0, records.length);
        const plain = new LocalApiAdapter({ now: () => 1 });
        plain.register('item.grant', () => ({ result: {} }));
        assert.isTrue((await plain.cmd('item.grant', {}, { idemKey: 'y' })).ok);
    });

    suite.test('TC-SRV-SYNC-06 ruleVer 在保留窗內的舊版：用該版規則重演', () => {
        const server = RULE_VER + 2;
        // 保留窗照「發布過的版本」取（PROG-2-12709）：這裡假設 RULE_VER、server−1、server 都公開發布過
        const kept = keptRuleVers(server, 3, [RULE_VER, server - 1, server]);
        assert.isTrue(kept.includes(RULE_VER));
        assert.equals('replay', decideRuleVer(RULE_VER, server, kept).mode);
        assert.equals('replay', decideRuleVer(server - 1, server, kept).mode);
    });

    return suite;
}
