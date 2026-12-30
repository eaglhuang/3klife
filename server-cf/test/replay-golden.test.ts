/**
 * PROG-2-12378：重演黃金檔在 workerd 上也要逐字相同（SRV-14 doc_spec_1654 第 8 章第 6 條、TC-SRV-BSAVE-12）。
 * 根目錄 npm run test:determinism 比 Node 與 Bun；這裡用同一份案例在 Workers 執行環境比第三邊，
 * 並確認伺服器 ReplayRunner 的 wallet.earn 重演結果和黃金檔的摘要雜湊一致。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { describe, expect, it } from 'vitest';
import golden from '../../tests/fixtures/replay-golden/replay-golden.json';
import { computeReplayGolden, REPLAY_GOLDEN_CASES } from '../../tests/determinism/replayGoldenCases';
import { runReplays } from '../src/commands/ReplayRunner';
import { commandResultHash } from '../../assets/scripts/shared/api/CommandResultHash';
import { RULE_VER } from '../../assets/scripts/shared/api/RuleVersion';
import type { CommandRecord } from '../../assets/scripts/shared/api/ServerProtocol';

describe('重演黃金檔（workerd）', () => {
    it('每個案例在 Workers 上算出的雜湊和黃金檔逐字相同', () => {
        const now = computeReplayGolden();
        expect(Object.keys(golden).sort()).toEqual(REPLAY_GOLDEN_CASES.map((c) => c.id).sort());
        expect(now).toEqual(golden);
    });

    it('ReplayRunner 重演 wallet.earn 的結果摘要等於黃金檔', () => {
        const expected = (golden as Record<string, string>)['command-result-hash-wallet-earn'].split(',');
        const rec = (seq: number, args: unknown): CommandRecord => ({
            seq, name: 'wallet.earn', args, idemKey: `golden-${seq}`, configVer: 'cfg-golden', ruleVer: RULE_VER, clientTime: 1_700_000_000_000 + seq,
            localResultHash: 'x',
        } as unknown as CommandRecord);
        const run = runReplays([
            { record: rec(1, { currency: 'gold', amount: 120 }) },
            { record: rec(2, { currency: 'food', amount: 7 }) },
            { record: rec(3, { currency: 'gold', amount: 0 }) },
        ], 10);
        expect(run.verdicts.map((v) => v.serverHash)).toEqual(expected);
        expect(commandResultHash('wallet.earn', {})).toBe(expected[2]);
    });
});
