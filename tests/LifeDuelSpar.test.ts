/**
 * LifeDuelSpar.test.ts — 玩家切磋結算（DuelSpar，PROG-2-10231 qduel 預覽）
 */
import { TestSuite, assert } from './TestRunner';
import { resetSparSettlements, settleSpar, type SparGeneral, type SparSettleInput } from '../assets/scripts/core/life/duel/DuelSpar';
import type { DuelQuotaPort } from '../assets/scripts/core/life/duel/DuelInvite';

const strong: SparGeneral = { id: 'guanyu', force: 97, intellect: 75 };
const weak: SparGeneral = { id: 'weak', force: 40, intellect: 40 };

function quotaCounter(): DuelQuotaPort & { used: number } {
    const q = {
        used: 0,
        consume(): 'free' {
            q.used += 1;
            return 'free';
        },
    };
    return q;
}

function input(over: Partial<SparSettleInput> = {}): SparSettleInput {
    return { own: strong, opp: weak, mode: 'serious', seed: 1234, quarter: 3, atArena: false, affinity: 100, ...over };
}

export function createLifeDuelSparSuite(): TestSuite {
    const suite = new TestSuite('LifeDuelSpar 玩家切磋結算 (PROG-2-10231)');

    suite.test('同 seed 同結果（清記錄後重算一致）', () => {
        resetSparSettlements();
        const a = settleSpar(input(), quotaCounter());
        resetSparSettlements();
        const b = settleSpar(input(), quotaCounter());
        assert.equals(JSON.stringify(a), JSON.stringify(b));
    });

    suite.test('強者勝率高於弱者（200 個 seed）', () => {
        let wins = 0;
        for (let s = 1; s <= 200; s++) {
            resetSparSettlements();
            const r = settleSpar(input({ seed: s }), quotaCounter());
            if (r.winner === 'a') wins++;
        }
        assert.isTrue(wins > 150, `強者勝 ${wins}/200`);
    });

    suite.test('連按同一 seed＋季只結算一次，第二次不扣次數', () => {
        resetSparSettlements();
        const q = quotaCounter();
        const first = settleSpar(input({ seed: 77 }), q);
        const second = settleSpar(input({ seed: 77 }), q);
        assert.isTrue(first.started, '第一次應開打');
        assert.equals('alreadySettled', second.reason ?? '');
        assert.equals(1, q.used, '只扣一次互動');
    });

    suite.test('死鬥不開放給玩家', () => {
        resetSparSettlements();
        const q = quotaCounter();
        const r = settleSpar(input({ mode: 'deathmatch', opp: { ...weak, isRival: true } }), q);
        assert.equals('modeDisabled', r.reason ?? '');
        assert.equals(0, q.used);
    });

    suite.test('未成年輸方不受傷（認真與友好皆然）', () => {
        for (const mode of ['serious', 'friendly'] as const) {
            for (let s = 1; s <= 120; s++) {
                resetSparSettlements();
                const r = settleSpar(input({ mode, seed: s, opp: { ...weak, stage: 'unveiling' } }), quotaCounter());
                assert.isTrue(r.injury === null, `${mode} seed ${s} 未成年不應受傷`);
            }
        }
    });

    suite.test('主角落敗只演出，不寫傷勢', () => {
        for (let s = 1; s <= 60; s++) {
            resetSparSettlements();
            const r = settleSpar(input({ seed: s, own: { ...weak, isProtagonist: true }, opp: strong }), quotaCounter());
            assert.isTrue(r.injury === null, `seed ${s} 主角不應受傷`);
        }
    });

    suite.test('友好切磋的傷勢只會是輕傷，且只來自抽中的輸方', () => {
        let injured = 0;
        for (let s = 1; s <= 400; s++) {
            resetSparSettlements();
            const r = settleSpar(input({ mode: 'friendly', seed: s }), quotaCounter());
            if (r.injury) {
                injured++;
                assert.equals('light', r.injury.level);
                assert.isTrue(r.winner !== null, '有傷勢必有勝方');
            }
        }
        assert.isTrue(injured <= 400 * 0.3, `友好傷勢過多 ${injured}`);
    });

    suite.test('己方重傷不能切磋；對手不可邀約時不扣次數', () => {
        resetSparSettlements();
        const q = quotaCounter();
        const severe = settleSpar(input({ own: { ...strong, injury: 'severe' } }), q);
        assert.equals('ownSevereInjured', severe.reason ?? '');
        const unavailable = settleSpar(input({ opp: { ...weak, unavailable: true } }), q);
        assert.equals('unavailable', unavailable.reason ?? '');
        assert.equals(0, q.used);
    });

    suite.test('友好切磋：強者勝率高、平手比例低（DuelSim 收手一律平手，改由本層判勝）', () => {
        let wins = 0;
        let draws = 0;
        const N = 200;
        for (let s = 1; s <= N; s++) {
            resetSparSettlements();
            const r = settleSpar(input({ mode: 'friendly', seed: s }), quotaCounter());
            if (r.winner === 'a') wins++;
            if (r.winner === null) draws++;
        }
        assert.isTrue(wins > 150, `友好強者勝 ${wins}/${N}`);
        assert.isTrue(draws <= N * 0.05, `友好平手 ${draws}/${N}`);
    });

    suite.test('邀戰被拒：不扣次數、不結算；同 seed 可再邀', () => {
        resetSparSettlements();
        const q = quotaCounter();
        const declined = settleSpar(input({ affinity: 0, seed: 5 }), q);
        assert.equals('declined', declined.reason ?? '');
        assert.equals(0, q.used);
        const accepted = settleSpar(input({ affinity: 100, seed: 5 }), q);
        assert.isTrue(accepted.started, '拒絕後同 seed 再邀應可開打');
        assert.equals(1, q.used);
    });

    return suite;
}
