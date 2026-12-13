import {
    RARE_AWAKEN_DEFAULTS,
    advanceRareSprout,
    resolveChildRareTrait,
    resolveRareAwakenChance,
} from '../assets/scripts/core/systems/LineageRareAwaken';
import { TestSuite, assert } from './TestRunner';

const suite = new TestSuite('LineageRareAwaken');

function fixed(value: number): () => number {
    return () => value;
}

suite.test('預設設定對應規格書 §3.3：覺醒 0.15、萌芽 3 次、夫妻 +0.10', () => {
    assert.equals(0.15, RARE_AWAKEN_DEFAULTS.awakenChance);
    assert.equals(3, RARE_AWAKEN_DEFAULTS.awakenStacks);
    assert.equals(0.1, RARE_AWAKEN_DEFAULTS.coupleBonus);
});

suite.test('一般傳承師覺醒機率為 awakenChance，夫妻傳承師再加 coupleBonus', () => {
    assert.equals(0.15, resolveRareAwakenChance(false));
    assert.equals(0.25, resolveRareAwakenChance(true));
});

suite.test('覺醒判定為嚴格小於：rng 落在機率以下才覺醒', () => {
    assert.isTrue(resolveChildRareTrait({ isCoupleMentor: false, rng: fixed(0.14) }).awakened);
    assert.isFalse(resolveChildRareTrait({ isCoupleMentor: false, rng: fixed(0.15) }).awakened);
});

suite.test('夫妻傳承師的覺醒門檻提高到 0.25', () => {
    assert.isTrue(resolveChildRareTrait({ isCoupleMentor: true, rng: fixed(0.2) }).awakened);
    assert.isFalse(resolveChildRareTrait({ isCoupleMentor: false, rng: fixed(0.2) }).awakened);
});

suite.test('未覺醒者進入萌芽，萌芽數從 1 開始', () => {
    const state = resolveChildRareTrait({ isCoupleMentor: false, rng: fixed(0.99) });
    assert.isFalse(state.awakened);
    assert.equals(1, state.stacks, '萌芽就算 1');
});

suite.test('覺醒判定只呼叫注入的 rng 一次（不自行取亂數）', () => {
    let calls = 0;
    const rng = () => {
        calls += 1;
        return 0.5;
    };
    resolveChildRareTrait({ isCoupleMentor: true, rng });
    assert.equals(1, calls);
});

suite.test('覺醒機率夾在 [0, 1]：超過 1 時必覺醒，低於 0 時永不覺醒', () => {
    const high = { awakenChance: 1.5, awakenStacks: 3, coupleBonus: 0.1 };
    const low = { awakenChance: -0.2, awakenStacks: 3, coupleBonus: 0.1 };
    assert.equals(1, resolveRareAwakenChance(false, high));
    assert.equals(0, resolveRareAwakenChance(false, low));
    assert.isTrue(resolveChildRareTrait({ isCoupleMentor: false, rng: fixed(0.999), config: high }).awakened);
    assert.isFalse(resolveChildRareTrait({ isCoupleMentor: false, rng: fixed(0), config: low }).awakened);
});

suite.test('萌芽疊代每次 +1，疊到 awakenStacks（3）時覺醒', () => {
    let state = resolveChildRareTrait({ isCoupleMentor: false, rng: fixed(0.99) });
    assert.equals(1, state.stacks, '未覺醒從萌芽 1 起算');
    state = advanceRareSprout(state);
    assert.equals(2, state.stacks);
    assert.isFalse(state.awakened);
    state = advanceRareSprout(state);
    assert.equals(3, state.stacks);
    assert.isTrue(state.awakened);
});

suite.test('已覺醒者再疊代不變，萌芽數也不再增加', () => {
    const awakened = { awakened: true, stacks: 0 };
    const next = advanceRareSprout(awakened);
    assert.isTrue(next.awakened);
    assert.equals(0, next.stacks);
});

suite.test('萌芽疊代門檻可由設定覆寫', () => {
    const config = { awakenChance: 0.15, awakenStacks: 1, coupleBonus: 0.1 };
    const state = advanceRareSprout({ awakened: false, stacks: 0 }, config);
    // 舊狀態萌芽 0（改版前）視為 1 起算，再 +1 得 2，達 awakenStacks(1) 即覺醒
    assert.isTrue(state.awakened);
    assert.equals(2, state.stacks);
});

export function createLineageRareAwakenSuite(): TestSuite {
    return suite;
}
