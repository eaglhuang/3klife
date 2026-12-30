/**
 * AcademyOnboardingGuide 單元測試：新遊戲第 1～6 回合每回合的下一步提示、
 * 第 6 回合後與跳過不再出現、onboardingDone 舊資料／缺值算已完成、四語系提示不含禁用字。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_ONBOARDING_CONFIG,
    createNewOnboardingDone,
    isOnboardingHintExpired,
    isOnboardingFinished,
    markOnboardingStepDone,
    normalizeOnboardingDone,
    parseAcademyOnboardingConfig,
    pickOnboardingHint,
    skipOnboarding,
    type AcademyOnboardingSnapshot,
} from '../assets/scripts/core/systems/nurture/AcademyOnboardingGuide';

const FULL = { energy: 100, maxEnergy: 100 };
const LOW = { energy: 20, maxEnergy: 100 };

function hint(turn: number, done: string[], snapshot: AcademyOnboardingSnapshot = FULL, actions = {}) {
    return pickOnboardingHint({ turn, onboardingDone: done, snapshot, actions });
}

export function createAcademyOnboardingGuideSuite(): TestSuite {
    const suite = new TestSuite('AcademyOnboardingGuide');

    suite.test('新遊戲第 1 回合先教訓練並高亮訓練區', () => {
        const h = hint(1, createNewOnboardingDone());
        assert.equals('train', h?.stepId ?? '', '第 1 回合訓練');
        assert.equals('acTrainBox', h?.highlightButtonId ?? '', '高亮按鈕');
        assert.equals('academy.onboard.train.hint', h?.hintKey ?? '', 'i18n 鍵');
    });

    suite.test('第 1～6 回合依序跟著提示做，每回合都有正確的下一步', () => {
        let done = createNewOnboardingDone();
        const expected: Array<[number, typeof FULL, string]> = [
            [1, FULL, 'train'],
            [2, LOW, 'rest'],
            [3, FULL, 'outing'],
            [4, FULL, 'midterm'],
            [5, FULL, 'ledger'],
        ];
        for (const [turn, snap, id] of expected) {
            const h = hint(turn, done, snap);
            assert.equals(id, h?.stepId ?? '', `第 ${turn} 回合`);
            done = markOnboardingStepDone(done, id);
        }
        assert.equals('midtermbar', hint(6, done)?.stepId ?? '', '心情正常時略過心情條，直接接期中條');
        assert.equals('mood', hint(6, done, { ...FULL, moodLow: true })?.stepId ?? '', '心情低落時才教心情條');
        for (const id of ['mood', 'midtermbar', 'shop', 'summer']) done = markOnboardingStepDone(done, id);
        assert.isTrue(hint(19, done) === null, '全部完成後不再出現');
    });

    suite.test('玩家都不照做時第 2～6 回合仍有提示，體力夠就先跳過休息', () => {
        assert.equals('outing', hint(2, ['train'])?.stepId ?? '', '第 2 回合體力夠 → 外出');
        assert.equals('rest', hint(2, ['train'], LOW)?.stepId ?? '', '第 2 回合體力低 → 休息');
        assert.equals('outing', hint(3, ['train', 'rest'])?.stepId ?? '', '第 3 回合');
        assert.equals('midterm', hint(4, ['train', 'rest', 'outing'])?.stepId ?? '', '第 4 回合');
        assert.equals('ledger', hint(6, ['train', 'rest', 'outing', 'midterm'])?.stepId ?? '', '第 6 回合');
    });

    suite.test('第 1 回合體力低也先教訓練；休息在第 2 回合前不出現', () => {
        assert.equals('train', hint(1, [], LOW)?.stepId ?? '', '先訓練');
        assert.equals('outing', hint(2, ['train'], FULL)?.stepId ?? '', '體力夠不教休息');
    });

    suite.test('做過的動作旗標視同完成該步驟', () => {
        const h = hint(3, [], FULL, { trained: true, rested: true, outed: true });
        assert.equals('midterm', h?.stepId ?? '', '已訓練／休息／外出 → 期中目標');
    });

    suite.test('第 7 回合起與回合超出範圍不再出現', () => {
        assert.isTrue(hint(20, []) === null, '第 20 回合');
        assert.isTrue(hint(0, []) === null, '回合 0');
    });

    suite.test('夏訓第 19 回合才出現，前面步驟都完成後才接到', () => {
        const done = ['train', 'rest', 'outing', 'midterm', 'ledger', 'mood', 'midtermbar', 'shop'];
        assert.equals('summer', hint(19, done)?.stepId ?? '', '第 19 回合夏訓');
        assert.isTrue(hint(18, done) === null, '第 18 回合還沒到夏訓');
    });

    suite.test('跳過後不再出現且存檔往返一致', () => {
        const done = skipOnboarding();
        assert.isTrue(isOnboardingFinished(done), '跳過算完成');
        for (let t = 1; t <= 6; t++) assert.isTrue(hint(t, done, LOW) === null, `第 ${t} 回合`);
        const loaded = normalizeOnboardingDone(JSON.parse(JSON.stringify(done)));
        assert.isTrue(hint(1, loaded) === null, '讀回後仍不出現');
    });

    suite.test('onboardingDone 缺值、舊資料或壞格式一律算已完成', () => {
        for (const raw of [undefined, null, 'x', 3, {}]) {
            assert.isTrue(isOnboardingFinished(normalizeOnboardingDone(raw)), `raw=${String(raw)}`);
        }
        assert.isTrue(hint(1, normalizeOnboardingDone(undefined)) === null, '舊存檔第 1 回合不出現');
    });

    suite.test('陣列格式只留已知步驟並去重；空陣列代表新遊戲', () => {
        assert.lengthEquals(2, normalizeOnboardingDone(['train', 'train', 'zzz', 3, 'rest']), '去重去未知');
        assert.lengthEquals(0, normalizeOnboardingDone([]), '空陣列保留為未完成');
        assert.lengthEquals(1, markOnboardingStepDone([], 'train'), '標記完成');
        assert.lengthEquals(0, markOnboardingStepDone([], 'nope'), '未知步驟忽略');
    });

    suite.test('設定驗證：壞資料 fail-fast', () => {
        assert.throws(() => parseAcademyOnboardingConfig(null), '非物件');
        assert.throws(() => parseAcademyOnboardingConfig({ lastTurn: 6, lowEnergyRatio: 2, steps: [{}] }), '比例越界');
        const dup = { id: 'a', minTurn: 1, buttonId: 'b', hintKey: 'k' };
        assert.throws(() => parseAcademyOnboardingConfig({ lastTurn: 6, lowEnergyRatio: 0.4, steps: [dup, dup] }), 'id 重複');
        assert.throws(() => parseAcademyOnboardingConfig({ lastTurn: 6, lowEnergyRatio: 0.4, steps: [{ ...dup, minTurn: 9 }] }), '回合越界');
    });

    suite.test('內建設定：最後回合 19、順序為訓練→休息→外出→期中→帳本→心情→期中條→知識商店→夏訓', () => {
        assert.equals(19, ACADEMY_ONBOARDING_CONFIG.lastTurn, '最後回合');
        assert.equals(
            'train,rest,outing,midterm,ledger,mood,midtermbar,shop,summer',
            ACADEMY_ONBOARDING_CONFIG.steps.map((s) => s.id).join(','),
            '順序',
        );
    });

    suite.test('四語系都有每步提示，且不含「AI」「系統」', () => {
        const dir = path.resolve(__dirname, '../assets/resources/i18n');
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = JSON.parse(fs.readFileSync(path.join(dir, `${lang}.json`), 'utf8')) as Record<string, string>;
            for (const step of ACADEMY_ONBOARDING_CONFIG.steps) {
                const text = dict[step.hintKey];
                assert.isTrue(typeof text === 'string' && text.length > 0, `${lang} 缺 ${step.hintKey}`);
                assert.isFalse(text.includes("AI") || /系統|系统|システム/.test(text) || text.toLowerCase().includes("system"), `${lang} ${step.id} 含禁用字`);
            }
        }
    });

    suite.test('同一步驟提示滿 hintMaxTurns 回合就視為看過，換下一步（不照做也不被一直催）', () => {
        const max = ACADEMY_ONBOARDING_CONFIG.hintMaxTurns;
        assert.isTrue(max >= 1, '設定檔要有上限回合');
        const done = ['train', 'rest'];
        const first = { outing: 3 };
        assert.equals('outing', pickOnboardingHint({ turn: 3 + max - 1, onboardingDone: done, snapshot: FULL, firstShownTurns: first })?.stepId ?? '', '還沒滿期仍提示');
        assert.equals('midterm', pickOnboardingHint({ turn: 3 + max, onboardingDone: done, snapshot: FULL, firstShownTurns: first })?.stepId ?? '', '滿期後換下一步');
        assert.isTrue(isOnboardingHintExpired(3, 3 + max));
        assert.isFalse(isOnboardingHintExpired(undefined, 99), '沒記錄過第一次提示不算滿期');
    });

    suite.test('hintMaxTurns 為 0 表示不限；負數或非整數設定直接報錯', () => {
        const cfg = { ...ACADEMY_ONBOARDING_CONFIG, hintMaxTurns: 0 };
        assert.isFalse(isOnboardingHintExpired(1, 99, cfg));
        let threw = false;
        try { parseAcademyOnboardingConfig({ lastTurn: 5, lowEnergyRatio: 0.4, hintMaxTurns: -1, steps: [{ id: 'a', minTurn: 1, buttonId: 'b', hintKey: 'k' }] }); } catch { threw = true; }
        assert.isTrue(threw);
    });

    suite.test('心情條只在心情低落時才出現，心情正常或未傳入都不框', () => {
        const done = ['train', 'rest', 'outing', 'midterm', 'ledger'];
        assert.equals('midtermbar', hint(5, done, FULL)?.stepId ?? '', '心情正常：略過心情條');
        assert.equals('midtermbar', hint(5, done, { ...FULL, moodLow: false })?.stepId ?? '', '心情明確不低落：略過');
        assert.equals('mood', hint(5, done, { ...FULL, moodLow: true })?.stepId ?? '', '心情低落：出現心情條');
    });

    suite.test('內建設定：心情步驟標記 requireLowMood，其他步驟都不要求心情低落', () => {
        for (const step of ACADEMY_ONBOARDING_CONFIG.steps) {
            assert.equals(step.id === 'mood', step.requireLowMood, step.id + ' requireLowMood');
        }
    });

    suite.test('商店提示要學識點夠了才出現；沒傳點數視為不夠', () => {
        const done = ['train', 'rest', 'outing', 'midterm', 'ledger', 'midtermbar'];
        const need = ACADEMY_ONBOARDING_CONFIG.steps.find((st) => st.id === 'shop')!.minKnowledgePoints;
        assert.isTrue(need > 0, '資料檔設了門檻');
        assert.equals('', hint(6, done, FULL)?.stepId ?? '', '沒傳點數：不提示商店');
        assert.equals('', hint(6, done, { ...FULL, knowledgePoints: need - 1 })?.stepId ?? '', '差一點不提示');
        assert.equals('shop', hint(6, done, { ...FULL, knowledgePoints: need })?.stepId ?? '', '夠了才提示');
    });

    return suite;
}
