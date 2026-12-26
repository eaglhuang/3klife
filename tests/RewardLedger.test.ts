/**
 * RewardLedger — 兩層領取紀錄（離線防弊規格書第 6、7、12、18 章；PROG-2-12703）
 *
 * 鎖住：同來源累計次數、待入帳＝count−syncedCount、同步後清零、離線天數取最大時間、
 * 滿 14 天停發新甲級待入帳（終身 1 次的固定獎例外）、壞資料容錯、轉成驗算紀錄能重算、
 * reward.claim 帶 ledger 才記且重送不重記、存檔往返、守衛：只有指定檔案能寫 rewardLedger。
 */
import { assert, TestSuite } from './TestRunner';
import {
    emptyRewardLedger, normalizeRewardLedger, recordLedgerClaim, pendingCount, markLedgerSynced,
    ledgerOfflineDays, canAccrueTierAPending, ledgerToClaimRecords, withStartEntry, START_LEDGER_CLAIM,
    type RewardLedgerClaim,
} from '../assets/scripts/shared/reward/RewardLedger';
import { fixedLedgerTotal, randomLedgerTotal, pickRandomRow } from '../assets/scripts/shared/reward/ClaimVerify';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';

const DAY = 86_400_000;
const TERM: RewardLedgerClaim = { systemType: 'academy', sourceId: 'term', rewardRef: 'R_TERM', kind: 'fixed', tableVer: 1 };
const BOX: RewardLedgerClaim = { systemType: 'box', sourceId: 'BOX_A', rewardRef: 'RND_A', kind: 'random', tableVer: 1 };

export function createRewardLedgerSuite(): TestSuite {
    const suite = new TestSuite('RewardLedger (兩層領取紀錄 PROG-2-12703)');

    suite.test('同來源只存一筆、次數累計；不同來源分開', () => {
        let l = emptyRewardLedger();
        l = recordLedgerClaim(l, TERM, 1000);
        l = recordLedgerClaim(l, TERM, 2000);
        l = recordLedgerClaim(l, BOX, 3000);
        const keys = Object.keys(l.entries);
        assert.equals(2, keys.length);
        assert.equals(2, l.entries[keys.find((k) => k.startsWith('academy|'))!].count);
        assert.equals(3000, l.maxSeenAt);
    });

    suite.test('待入帳＝count−syncedCount；同步後歸零並記伺服器時間', () => {
        let l = recordLedgerClaim(recordLedgerClaim(emptyRewardLedger(), TERM, 1), TERM, 2);
        const key = Object.keys(l.entries)[0];
        assert.equals(2, pendingCount(l.entries[key]));
        l = markLedgerSynced(l, 50_000);
        assert.equals(0, pendingCount(l.entries[key]));
        assert.equals(50_000, l.lastSyncAt);
        l = recordLedgerClaim(l, TERM, 60_000);
        assert.equals(1, pendingCount(l.entries[key]));
    });

    suite.test('離線天數：最大時間減最後同步；時鐘倒退不算數；沒同步過回 null', () => {
        assert.equals(null, ledgerOfflineDays(emptyRewardLedger(), 5 * DAY));
        let l = markLedgerSynced(emptyRewardLedger(), 0);
        assert.equals(3, ledgerOfflineDays(l, 3 * DAY + 5));
        l = recordLedgerClaim(l, TERM, 10 * DAY);
        assert.equals(10, ledgerOfflineDays(l, 2 * DAY), '把時鐘調回去，仍以出現過的最大時間算');
    });

    suite.test('滿 14 天停發新的甲級待入帳；終身 1 次的固定獎例外；沒同步過不擋（試玩版）', () => {
        const l = markLedgerSynced(emptyRewardLedger(), 0);
        assert.isTrue(canAccrueTierAPending(l, 13 * DAY, { lifetimeOnce: false }));
        assert.isTrue(!canAccrueTierAPending(l, 14 * DAY, { lifetimeOnce: false }));
        assert.isTrue(canAccrueTierAPending(l, 40 * DAY, { lifetimeOnce: true }), '開新檔、首戰、登錄名冊永遠照給');
        assert.isTrue(canAccrueTierAPending(emptyRewardLedger(), 99 * DAY, { lifetimeOnce: false }));
    });

    suite.test('壞資料容錯：非物件、負數、已入帳大於次數都修正', () => {
        assert.equals(0, Object.keys(normalizeRewardLedger('x').entries).length);
        const n = normalizeRewardLedger({ v: 1, entries: {
            ok: { systemType: 'a', sourceId: 'b', rewardRef: 'c', kind: 'fixed', tableVer: 1, count: 3, syncedCount: 9 },
            bad: { systemType: 'a', count: -1 },
        }, lastSyncAt: 'no', maxSeenAt: 5 });
        const keys = Object.keys(n.entries);
        assert.equals(1, keys.length);
        assert.equals(3, n.entries[keys[0]].syncedCount, '已入帳不超過次數');
        assert.equals(undefined, n.lastSyncAt);
        assert.equals(5, n.maxSeenAt);
    });

    suite.test('轉成驗算紀錄：固定照獎勵ID、隨機用「系統類型|來源ID」與第幾次重抽', () => {
        let l = emptyRewardLedger();
        for (let i = 0; i < 3; i++) { l = recordLedgerClaim(l, TERM, i); l = recordLedgerClaim(l, BOX, i); }
        const tables = { 1: {
            fixed: [{ rewardId: 'R_TERM', itemId: 'T', count: 5 }],
            random: [{ randomId: 'RND_A', itemId: 'T', count: 2, weight: 1 }, { randomId: 'RND_A', itemId: null, count: 0, weight: 1 }],
        } };
        const claims = ledgerToClaimRecords(l);
        assert.equals(15, fixedLedgerTotal('T', claims, tables));
        let expected = 0;
        for (let i = 1; i <= 3; i++) { const r = pickRandomRow('s', 'box|BOX_A', i, 'RND_A', tables[1].random); if (r?.itemId) expected += r.count; }
        assert.equals(expected, randomLedgerTotal('T', 's', claims, tables));
    });

    suite.test('不同來源用同一個獎勵ID：各自計算，不會被當成重複', () => {
        let l = recordLedgerClaim(emptyRewardLedger(), TERM, 1);
        l = recordLedgerClaim(l, { ...TERM, systemType: 'quest', sourceId: 'q1' }, 2);
        const tables = { 1: { fixed: [{ rewardId: 'R_TERM', itemId: 'T', count: 5 }], random: [] } };
        assert.equals(10, fixedLedgerTotal('T', ledgerToClaimRecords(l), tables));
    });

    suite.test('開新檔記一筆「開局」，重複呼叫不加次數', () => {
        const once = withStartEntry(emptyRewardLedger(), 1);
        const twice = withStartEntry(once, 2);
        const key = Object.keys(twice.entries)[0];
        assert.equals(1, twice.entries[key].count);
        assert.equals(START_LEDGER_CLAIM.systemType, twice.entries[key].systemType);
    });

    suite.test('reward.claim 帶 ledger 才記一筆；同 grantKey 重送不重記；存檔往返保留', async () => {
        const adapter = new MemoryStorageAdapter();
        const bundle = createLocalApi(new PlayerSaveService(adapter), { now: () => 1_000 });
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.setSaveService(new PlayerSaveService(adapter));
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const fs = require('fs') as typeof import('fs');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const path = require('path') as typeof import('path');
        bundle.setRewardConfig(normalizeRewardConfig(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'reward-config.json'), 'utf8'))));
        const bag: Record<string, number> = {};
        bundle.setWallet({
            balance: (c: string) => bag[c] ?? 0,
            spend: (c: string, a: number) => { if ((bag[c] ?? 0) < a) return false; bag[c] = (bag[c] ?? 0) - a; return true; },
            snapshot: () => ({ ...bag }),
            credit: (c: string, a: number) => { bag[c] = (bag[c] ?? 0) + a; },
        } as unknown as Parameters<typeof bundle.setWallet>[0]);
        bundle.setRewardAuthority(session.rewardAuthority());
        const args = { bundleId: 'BUNDLE_SUPPORT_TICKET_TERM', grantKey: 'support-ticket:term:kid:18', source: { kind: 'academy', ref: 'kid:18' },
            ledger: { systemType: 'academy', sourceId: 'term:kid:18', tableVer: 1 } };
        const first = await bundle.api.cmd('reward.claim', args, { idemKey: 'c1' });
        assert.isTrue((first as { ok?: boolean }).ok !== false, JSON.stringify(first).slice(0, 200));
        await bundle.api.cmd('reward.claim', args, { idemKey: 'c2' });
        await bundle.api.cmd('reward.claim', { ...args, grantKey: 'support-ticket:term:kid:99', ledger: undefined }, { idemKey: 'c3' });
        const bad = await bundle.api.cmd('reward.claim', { ...args, grantKey: 'x:1', ledger: { systemType: 'academy' } }, { idemKey: 'c4' });
        assert.equals('E001', (bad as { errorCode?: string }).errorCode, 'ledger 格式不對要擋');
        const ledger = session.rewardLedger;
        const keys = Object.keys(ledger.entries).filter((k) => !k.startsWith('start|'));
        assert.equals(1, keys.length, '沒帶 ledger 的不記');
        assert.equals(1, ledger.entries[keys[0]].count, '重送不重記');
        await session.save();
        const reload = new GameSession();
        reload.setRosterStore(new InMemoryRosterStore([]));
        reload.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await reload.load());
        assert.equals(JSON.stringify(ledger), JSON.stringify(reload.rewardLedger));
    });

    suite.test('reward.claim 先記領取紀錄再寫發放紀錄（setMeta 會觸發補存，紀錄要先在）', async () => {
        const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const fs = require('fs') as typeof import('fs');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const path = require('path') as typeof import('path');
        bundle.setRewardConfig(normalizeRewardConfig(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'reward-config.json'), 'utf8'))));
        const bag: Record<string, number> = {};
        bundle.setWallet({
            balance: (c: string) => bag[c] ?? 0,
            spend: () => true,
            snapshot: () => ({ ...bag }),
            credit: (c: string, a: number) => { bag[c] = (bag[c] ?? 0) + a; },
        } as unknown as Parameters<typeof bundle.setWallet>[0]);
        const order: string[] = [];
        let meta = { v: 1, seq: 0, grants: [] } as unknown as Parameters<NonNullable<ReturnType<GameSession['rewardAuthority']>['setMeta']>>[0];
        bundle.setRewardAuthority({
            meta: () => meta,
            setMeta: (m) => { order.push('setMeta'); meta = m; },
            recordLedger: () => { order.push('ledger'); },
        } as ReturnType<GameSession['rewardAuthority']>);
        await bundle.api.cmd('reward.claim', { bundleId: 'BUNDLE_SUPPORT_TICKET_TERM', grantKey: 'g:1', source: { kind: 'academy', ref: 'kid:12' },
            ledger: { systemType: 'academy', sourceId: 'term:kid:12', tableVer: 1 } }, { idemKey: 'o1' });
        assert.equals('ledger,setMeta', order.join(','));
    });

    suite.test('守衛：只有 RewardLedger 模組、reward.claim 處理器與 GameSession 的存讀能寫 rewardLedger', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const fs = require('fs') as typeof import('fs');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const path = require('path') as typeof import('path');
        const allowed = new Set(['shared/reward/RewardLedger.ts', 'core/api/localserver/RewardCommands.ts', 'core/managers/GameSession.ts']);
        const root = path.join(__dirname, '..', 'assets', 'scripts');
        const bad: string[] = [];
        const walk = (dir: string): void => {
            for (const name of fs.readdirSync(dir)) {
                const full = path.join(dir, name);
                if (fs.statSync(full).isDirectory()) { walk(full); continue; }
                if (!name.endsWith('.ts')) continue;
                const rel = path.relative(root, full).split(path.sep).join('/');
                if (allowed.has(rel)) continue;
                const text = fs.readFileSync(full, 'utf8');
                if (/_rewardLedger\s*=|setLedger\s*\(|recordLedgerClaim\s*\(/.test(text)) bad.push(rel);
            }
        };
        walk(root);
        assert.equals('', bad.join(', '), '其他系統要經 reward.claim 入帳，不得自己寫領取紀錄');
    });

    return suite;
}
