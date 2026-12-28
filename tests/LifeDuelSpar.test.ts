/**
 * LifeDuelSpar.test.ts — 玩家切磋結算（DuelSpar，PROG-2-10231 qduel 預覽）
 */
import { TestSuite, assert } from './TestRunner';
import {
    resetSparSettlements, settleSpar, sparAcceptLevel, sparAcceptRate, sparFamilyChild,
    type SparGeneral, type SparSettleInput,
} from '../assets/scripts/core/life/duel/DuelSpar';
import { sparCandidateOf } from '../assets/scripts/core/life/duel/DuelSparFlow';
import { DUEL_SPAR_ZH } from '../assets/scripts/ui/life/cocos/DuelSparTextZh';
import { deriveGeneralStage } from '../assets/scripts/core/systems/GeneralStage';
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

    suite.test('家族登記：子嗣／養子女／家臣子嗣免傷，成年也算；配偶與無登記不算', () => {
        const reg: Record<string, { kind: string }> = {
            bio: { kind: 'biological' }, ado: { kind: 'adopted' }, ret: { kind: 'retainerChild' }, spo: { kind: 'spouse' },
        };
        const get = (id: string): { kind: string } | undefined => reg[id];
        assert.isTrue(sparFamilyChild(get, 'bio'));
        assert.isTrue(sparFamilyChild(get, 'ado'));
        assert.isTrue(sparFamilyChild(get, 'ret'));
        assert.isFalse(sparFamilyChild(get, 'spo'));
        assert.isFalse(sparFamilyChild(get, 'nobody'));
    });

    suite.test('成年子女輸了不受傷（認真與友好皆然）；非子女成年輸方仍可能受傷', () => {
        const adultChild: SparGeneral = { ...weak, stage: 'adult', isChild: true };
        for (const mode of ['serious', 'friendly'] as const) {
            for (let s = 1; s <= 120; s++) {
                resetSparSettlements();
                const r = settleSpar(input({ mode, seed: s, opp: adultChild }), quotaCounter());
                assert.isTrue(r.injury === null, `${mode} seed ${s} 成年子女不應受傷`);
            }
        }
        let hurt = 0;
        for (let s = 1; s <= 200; s++) {
            resetSparSettlements();
            const r = settleSpar(input({ mode: 'serious', seed: s, opp: { ...weak, stage: 'adult' } }), quotaCounter());
            if (r.injury) hurt += 1;
        }
        assert.isTrue(hurt > 0, '非子女的成年輸方應該有機會受傷，否則免傷測試失去意義');
    });

    suite.test('名冊子嗣標記會帶進切磋候選（isChild）', () => {
        const c = sparCandidateOf({ id: 'kid', name: '小子', str: 30, int: 30, age: 30, isChild: true }, deriveGeneralStage);
        assert.isTrue(c.general.isChild === true);
        const plain = sparCandidateOf({ id: 'old', name: '老將', str: 60, int: 60, age: 30 }, deriveGeneralStage);
        assert.isFalse(plain.general.isChild === true);
    });

    suite.test('接受率夾在 0～1；三級分界正確', () => {
        assert.equals(1, sparAcceptRate(90, 0.5));
        assert.equals(0, sparAcceptRate(0, -0.2));
        assert.equals('high', sparAcceptLevel(0.6));
        assert.equals('mid', sparAcceptLevel(0.3));
        assert.equals('low', sparAcceptLevel(0.29));
    });

    suite.test('輕傷機率文字不硬寫 10%：後備字帶 {0}，由係數代入', () => {
        const body = DUEL_SPAR_ZH['life.qduel.mode.body'];
        assert.isTrue(body.indexOf('{0}') >= 0);
        assert.isTrue(body.indexOf('10%') < 0);
    });

    return suite;
}
