/**
 * RuleVerUpgradeOpen.test.ts — 規則版本 4→5 升級（PROG-2-12361 新增存檔命令）
 *
 * 鎖住：版本 4 的存檔（含待送的版本 4 命令紀錄）在版本 5 開啟不拒讀、不重置；
 * 舊紀錄原樣保留，新舊版本紀錄並存；舊新版本不互相合併；伺服器對 4 重演、對比自己新的延後。
 */
import { assert, TestSuite } from './TestRunner';
import { CommandOutbox } from '../assets/scripts/core/api/outbox/CommandOutbox';
import { OutboxSaveStore, OUTBOX_SAVE_FIELD } from '../assets/scripts/core/api/outbox/OutboxSaveStore';
import { createPlayerSaveSnapshot, PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { GameClock } from '../assets/scripts/core/systems/GameClock';
import { decideRuleVer, keptRuleVers, RULE_VER } from '../assets/scripts/shared/api/RuleVersion';

const OLD_VER = 4;

export function createRuleVerUpgradeOpenSuite(): TestSuite {
    const suite = new TestSuite('RuleVerUpgradeOpen (版本 4 存檔在版本 5 開啟)');

    suite.test('目前版本比 4 新', () => {
        assert.isTrue(RULE_VER > OLD_VER);
    });

    suite.test('版本 4 的存檔與待送命令：在新版開啟不拒讀、紀錄原樣保留、新命令帶新版本', async () => {
        const adapter = new MemoryStorageAdapter();
        // 舊版寫下的存檔：outbox 裡有 2 筆 ruleVer=4 的待送命令
        const old = new PlayerSaveService(adapter);
        const snap = createPlayerSaveSnapshot(new GameClock().state, [], new Date('2026-12-01T00:00:00Z'));
        const oldRecords = [1, 2].map((seq) => ({ seq, name: 'wallet.earn', args: { currency: 'gold', amount: seq }, idemKey: `k${seq}`, configVer: 'c1', ruleVer: OLD_VER, clientTime: 1000 + seq }));
        await old.save({ ...snap, [OUTBOX_SAVE_FIELD]: { ackedSeq: 0, records: oldRecords } } as never, 1);

        // 新版開啟：同一份存檔
        const outbox = new CommandOutbox();
        const store = new OutboxSaveStore(new PlayerSaveService(adapter), outbox);
        const loaded = await store.load();
        assert.isTrue(loaded !== null, '版本 4 存檔不得被拒讀或重置');
        assert.equals(2, outbox.size);
        assert.equals(OLD_VER, outbox.peekBatch()[0].ruleVer);
        assert.equals(OLD_VER, outbox.peekBatch()[1].ruleVer);

        // 新命令由 LocalApiAdapter 以 RULE_VER 蓋章（LocalApiAdapter.ts:243）；序號接著舊紀錄往下，新舊紀錄並存
        outbox.append({ seq: 3, name: 'wallet.earn', args: { currency: 'gold', amount: 3 }, idemKey: 'k3', configVer: 'c1', ruleVer: RULE_VER, clientTime: 1003 });
        assert.equals(3, outbox.size);
        assert.equals(`${OLD_VER},${OLD_VER},${RULE_VER}`, outbox.peekBatch().map((r) => r.ruleVer).join(','));
    });

    suite.test('伺服器裁決：新版（5）對版本 4 的紀錄照常重演；版本 5 的紀錄送到仍是 4 的伺服器只延後、不丟', () => {
        // 固定看 4→5 這一次升級：用目前 RULE_VER 的話，版本 4 會在之後幾次遞增後超出保留範圍（PROG-2-12492）
        const NEW_VER = OLD_VER + 1;
        assert.equals('replay', decideRuleVer(OLD_VER, NEW_VER, keptRuleVers(NEW_VER)).mode);
        const ahead = decideRuleVer(NEW_VER, OLD_VER, keptRuleVers(OLD_VER));
        assert.equals('defer', ahead.mode);
    });

    return suite;
}
