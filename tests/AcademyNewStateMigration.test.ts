/**
 * AcademyNewStateMigration 單元測試：學府新狀態（速學／天賦覺醒／機遇習得／奧義事件給予）的
 * 存檔遷移與往返測試。舊檔缺欄回初始狀態、往返後行為不變、型別錯誤的欄位回預設且不產生 NaN。
 */
import { assert, TestSuite } from './TestRunner';
import {
    createQuickLearnTrait,
    quickLearnTier,
    readQuickLearnTrait,
    recordSkillLearned,
    resetSeason,
} from '../assets/scripts/core/systems/nurture/AcademyQuickLearnTrait';
import {
    ACADEMY_TALENT_AWAKEN_RULES,
    createTalentAwakenState,
    readTalentAwakenState,
    rollTalentAwaken,
} from '../assets/scripts/core/systems/nurture/AcademyTalentAwaken';
import {
    createOpportunityState,
    pickOpportunitySkill,
    readOpportunityState,
} from '../assets/scripts/core/systems/nurture/AcademyOpportunitySkill';
import type { AcademyOpportunityCandidate } from '../assets/scripts/core/systems/nurture/AcademyOpportunitySkill';
import {
    grantSecretByEvent,
    isSecretTactic,
    listSecretIdsInPool,
} from '../assets/scripts/core/systems/nurture/AcademySecretEventGrant';
import type { SecretGrantResult } from '../assets/scripts/core/systems/nurture/AcademySecretEventGrant';

/** 模擬存檔往返：JSON 序列化再解析。 */
function roundTrip<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

/** 64 字元小寫 hex 種子（機遇習得要求的格式）。 */
function seedOf(n: number): string {
    return n.toString(16).padStart(64, '0');
}

/** 奧義事件給予成功時取得新集合，失敗則丟錯，方便測試鏈式呼叫。 */
function expectGranted(result: SecretGrantResult): Set<string> {
    if (!result.ok) {
        throw new Error(`預期事件給予成功，實際 reason=${result.reason}`);
    }
    return result.learned;
}

function reasonOf(result: SecretGrantResult): string {
    return result.ok ? 'ok' : result.reason;
}

export function createAcademyNewStateMigrationSuite(): TestSuite {
    const suite = new TestSuite('AcademyNewStateMigration');

    // ---------- 速學 → 敏學（AcademyQuickLearnTrait） ----------

    suite.test('速學：舊檔缺欄（undefined／null／空物件）回初始狀態，不丟錯', () => {
        for (const raw of [undefined, null, {}]) {
            const state = readQuickLearnTrait(raw);
            assert.equals(0, state.points, '點數 0');
            assert.equals('NONE', state.tier, '等級 NONE');
        }
    });

    suite.test('速學：往返後點數與等級不變，之後再學會的結果與原狀態一致', () => {
        let original = createQuickLearnTrait();
        for (let i = 0; i < 4; i++) {
            original = recordSkillLearned(original, { hintLevel: 1 });
        }
        assert.equals('QUICK', quickLearnTier(original), '4 點應達速學');

        const restored = readQuickLearnTrait(roundTrip(original));
        assert.equals(original.points, restored.points, '往返後點數相同');
        assert.equals(quickLearnTier(original), quickLearnTier(restored), '往返後等級相同');

        const nextOriginal = recordSkillLearned(original, { hintLevel: 1 });
        const nextRestored = recordSkillLearned(restored, { hintLevel: 1 });
        assert.equals(nextOriginal.points, nextRestored.points, '再學會後點數一致');
        assert.equals(nextOriginal.tier, nextRestored.tier, '再學會後等級一致');
    });

    suite.test('速學：敏學狀態往返後，換季仍保留敏學等級且點數歸零', () => {
        let original = createQuickLearnTrait();
        for (let i = 0; i < 6; i++) {
            original = recordSkillLearned(original, { hintLevel: 1 });
        }
        assert.equals('SHARP', quickLearnTier(original), '6 點應升為敏學');

        const restored = readQuickLearnTrait(roundTrip(original));
        assert.equals('SHARP', quickLearnTier(restored), '往返後仍為敏學');

        const originalNextSeason = resetSeason(original);
        const restoredNextSeason = resetSeason(restored);
        assert.equals(0, originalNextSeason.points, '原狀態換季點數歸零');
        assert.equals(0, restoredNextSeason.points, '往返後換季點數歸零');
        assert.equals('SHARP', quickLearnTier(restoredNextSeason), '換季後等級保留');
    });

    suite.test('速學：型別錯誤或非法值（字串、負數、NaN、非整數、未知等級）回預設，不產生 NaN', () => {
        const badInputs: unknown[] = [
            { points: '3', tier: 'QUICK' },
            { points: -2, tier: 'SHARP' },
            { points: NaN, tier: 'SHARP' },
            { points: 1.5, tier: 'QUICK' },
            { points: 4, tier: 'LEGEND' },
        ];
        for (const raw of badInputs) {
            const state = readQuickLearnTrait(raw);
            assert.equals(0, state.points, `點數回 0：${JSON.stringify(raw)}`);
            assert.equals('NONE', state.tier, `等級回 NONE：${JSON.stringify(raw)}`);
            assert.isFalse(Number.isNaN(state.points), '點數不為 NaN');
        }
    });

    suite.test('速學：存檔點數與等級互相矛盾時，讀回以點數推導的等級為準（不低於推導值）', () => {
        const state = readQuickLearnTrait({ points: 7, tier: 'NONE' });
        assert.equals(7, state.points, '點數保留');
        assert.equals('SHARP', state.tier, '7 點推導為敏學，等級不得低於推導值');
    });

    // ---------- 天賦覺醒（AcademyTalentAwaken） ----------

    /** 找出一個能覺醒的種子（回合數 20 → 覺醒機率 25%，1000 個種子內必有命中）。 */
    function findAwakeningSeed(turns: number): number | null {
        for (let seed = 0; seed < 1000; seed++) {
            const result = rollTalentAwaken(createTalentAwakenState(), { trainingTurnsThisSeason: turns, seed });
            if (result.awakened) {
                return seed;
            }
        }
        return null;
    }

    suite.test('天賦覺醒：舊檔缺欄（undefined／null／空物件）回未覺醒的初始狀態', () => {
        for (const raw of [undefined, null, {}]) {
            const state = readTalentAwakenState(raw);
            assert.equals(0, state.awakenings, '覺醒次數 0');
            assert.isFalse(state.awakened, '未覺醒');
        }
    });

    suite.test('天賦覺醒：已覺醒狀態往返後，達上限不再擲骰，結果與原狀態一致', () => {
        const seed = findAwakeningSeed(20);
        if (seed === null) {
            throw new Error('找不到能覺醒的種子，請檢查覺醒機率設定');
        }
        // 種子由 findAwakeningSeed 以同一組輸入挑出，覺醒與否已由挑選保證，故不再斷言 awakened（恆真）。
        // 改斷言覺醒後次數 +1，這是 rollTalentAwaken 的狀態轉移，挑選流程並不保證它。
        const awakened = rollTalentAwaken(createTalentAwakenState(), { trainingTurnsThisSeason: 20, seed });
        assert.equals(1, awakened.state.awakenings, '覺醒後次數 +1');

        const restored = readTalentAwakenState(roundTrip(awakened.state));
        assert.equals(1, restored.awakenings, '往返後覺醒次數 1');
        assert.isTrue(restored.awakened, '往返後為已覺醒');

        const originalAgain = rollTalentAwaken(awakened.state, { trainingTurnsThisSeason: 20, seed });
        const restoredAgain = rollTalentAwaken(restored, { trainingTurnsThisSeason: 20, seed });
        assert.equals(originalAgain.awakened, restoredAgain.awakened, '再次擲骰結果一致');
        assert.equals(originalAgain.chancePct, restoredAgain.chancePct, '機率一致');
        assert.equals(originalAgain.state.awakenings, restoredAgain.state.awakenings, '狀態一致');
        assert.isFalse(restoredAgain.awakened, '一生上限 1 次，已覺醒者不再覺醒');
        assert.equals(0, restoredAgain.chancePct, '達上限時機率為 0');
    });

    suite.test('天賦覺醒：未覺醒狀態往返後，對同一組種子的擲骰結果與原狀態一致', () => {
        const original = createTalentAwakenState();
        const restored = readTalentAwakenState(roundTrip(original));
        for (let seed = 0; seed < 50; seed++) {
            const input = { trainingTurnsThisSeason: 10, seed };
            const a = rollTalentAwaken(original, input);
            const b = rollTalentAwaken(restored, input);
            assert.equals(a.awakened, b.awakened, `種子 ${seed} 覺醒結果一致`);
            assert.equals(a.chancePct, b.chancePct, `種子 ${seed} 機率一致`);
            assert.equals(a.state.awakenings, b.state.awakenings, `種子 ${seed} 狀態一致`);
        }
    });

    suite.test('天賦覺醒：型別錯誤、負數、NaN、非整數的覺醒次數一律回預設', () => {
        const badInputs: unknown[] = [
            { awakenings: '1' },
            { awakenings: -1 },
            { awakenings: NaN },
            { awakenings: 1.5 },
        ];
        for (const raw of badInputs) {
            const state = readTalentAwakenState(raw);
            assert.equals(0, state.awakenings, `覺醒次數回 0：${JSON.stringify(raw)}`);
            assert.isFalse(state.awakened, `未覺醒：${JSON.stringify(raw)}`);
            assert.isFalse(Number.isNaN(state.awakenings), '覺醒次數不為 NaN');
        }
    });

    suite.test('天賦覺醒：超過 maxAwakenings 的覺醒次數夾到上限（視為已用滿），不歸零', () => {
        const maxAwakenings = ACADEMY_TALENT_AWAKEN_RULES.maxAwakenings;
        const state = readTalentAwakenState({ awakenings: maxAwakenings + 1 });
        assert.equals(maxAwakenings, state.awakenings, '夾到 maxAwakenings');
        assert.isTrue(state.awakened, '視為已覺醒');
        const roll = rollTalentAwaken(state, { trainingTurnsThisSeason: 20, seed: 0 });
        assert.isFalse(roll.awakened, '已用滿，不會再覺醒');
    });

    // ---------- 機遇習得（AcademyOpportunitySkill） ----------

    const opportunityCandidates: AcademyOpportunityCandidate[] = [
        { id: 'skill-common', rarity: 'common', learned: false, secret: false },
        { id: 'skill-rare', rarity: 'rare', learned: false, secret: false },
        { id: 'skill-epic', rarity: 'epic', learned: false, secret: false },
        { id: 'skill-learned', rarity: 'common', learned: true, secret: false },
        { id: 'skill-secret', rarity: 'epic', learned: false, secret: true },
    ];

    suite.test('機遇習得：舊檔缺欄或非陣列（undefined／null／空物件／陣列本體）回初始狀態', () => {
        for (const raw of [undefined, null, {}, [], 'abc']) {
            const state = readOpportunityState(raw);
            assert.lengthEquals(0, state.grantedSeasons, `回空季紀錄：${JSON.stringify(raw)}`);
        }
    });

    suite.test('機遇習得：習得後往返，本季上限與其他季的擲骰結果與原狀態一致', () => {
        const first = pickOpportunitySkill(createOpportunityState(), {
            seasonIndex: 2,
            candidates: opportunityCandidates,
            seed: seedOf(0),
        });
        assert.equals('GRANTED', first.reason, '第一次應習得');

        const restored = readOpportunityState(roundTrip(first.state));
        assert.lengthEquals(1, restored.grantedSeasons, '往返後季紀錄長度 1');
        assert.equals(2, restored.grantedSeasons[0], '往返後記得第 2 季');

        // 第 2 季已用滿、第 3 季有未學會且非奧義的候選（與種子無關必定習得），所以 grantedIds 必非空。
        const grantedIds: string[] = [];
        for (let n = 0; n < 20; n++) {
            for (const seasonIndex of [2, 3]) {
                const input = { seasonIndex, candidates: opportunityCandidates, seed: seedOf(n) };
                const a = pickOpportunitySkill(first.state, input);
                const b = pickOpportunitySkill(restored, input);
                assert.equals(a.reason, b.reason, `季 ${seasonIndex} 種子 ${n} 原因一致`);
                assert.equals(a.granted, b.granted, `季 ${seasonIndex} 種子 ${n} 技能一致`);
                if (b.granted !== null) {
                    grantedIds.push(b.granted);
                }
            }
        }
        assert.isTrue(grantedIds.length > 0, '至少一次習得，否則下方排除檢查會空轉');
        for (const id of grantedIds) {
            assert.isFalse(id === 'skill-learned' || id === 'skill-secret', `不抽已學會或奧義：${id}`);
        }
        assert.equals(
            'SEASON_LIMIT_REACHED',
            pickOpportunitySkill(restored, { seasonIndex: 2, candidates: opportunityCandidates, seed: seedOf(0) }).reason,
            '往返後同季仍達上限',
        );
    });

    suite.test('機遇習得：型別錯誤的欄位回預設，列表內的壞項目被略過，結果不含 NaN', () => {
        const wholeFieldBad: unknown[] = [{ grantedSeasons: 'abc' }, { grantedSeasons: 42 }];
        for (const raw of wholeFieldBad) {
            assert.lengthEquals(0, readOpportunityState(raw).grantedSeasons, `整欄型別錯回空：${JSON.stringify(raw)}`);
        }

        const restored = readOpportunityState({ grantedSeasons: [1, 'x', -1, NaN, 1.5, 2] });
        assert.equals(2, restored.grantedSeasons.length, '只保留合法的非負整數');
        assert.equals(1, restored.grantedSeasons[0], '第一筆 1 保留');
        assert.equals(2, restored.grantedSeasons[1], '第二筆 2 保留');
        assert.isTrue(
            restored.grantedSeasons.every((s) => Number.isInteger(s) && s >= 0),
            '讀回的季序號全為非負整數，無 NaN',
        );
    });

    // ---------- 奧義只能由事件給予（AcademySecretEventGrant） ----------
    // 本模組沒有讀檔函式（不寫存檔），以下測試驗證它的空輸入與往返用法。

    const secretIds = ['secret-alpha', 'secret-beta'];

    suite.test('奧義事件給予：無讀檔函式，空集合與空奧義表呼叫不丟錯', () => {
        assert.isFalse(isSecretTactic('skill-x', []), '空奧義表時任何 id 都不是奧義');
        assert.equals('not-secret', reasonOf(grantSecretByEvent(new Set<string>(), 'skill-x', [], 'EVENT')), '空表視為非奧義');
        assert.lengthEquals(0, listSecretIdsInPool([], []), '空購買池無奧義');
        assert.equals(
            'ok',
            reasonOf(grantSecretByEvent(new Set<string>(), 'secret-alpha', secretIds, 'EVENT')),
            '空集合可接受事件給予',
        );
    });

    suite.test('奧義事件給予：學會清單存成陣列往返後，已學會判定與原集合一致，且不改動傳入集合', () => {
        const original = new Set<string>();
        const granted = expectGranted(grantSecretByEvent(original, 'secret-alpha', secretIds, 'EVENT'));
        assert.equals(0, original.size, '傳入集合不被改動');
        assert.equals(1, granted.size, '回傳的新集合含已給予的奧義');

        const restored = new Set<string>(roundTrip(Array.from(granted)) as string[]);
        assert.equals(
            'already-learned',
            reasonOf(grantSecretByEvent(restored, 'secret-alpha', secretIds, 'EVENT')),
            '往返後同一奧義判為已學會',
        );
        const alsoGranted = expectGranted(grantSecretByEvent(restored, 'secret-beta', secretIds, 'EVENT'));
        assert.equals(2, alsoGranted.size, '往返後可再給予另一個奧義');
        assert.equals(1, restored.size, '傳入的往返集合不被改動');
    });

    suite.test('奧義事件給予：非 EVENT 來源、非奧義 id、購買池混入奧義，皆依規則拒絕或回報', () => {
        const learned = new Set<string>();
        for (const source of ['PURCHASE', 'GRADUATION', 'INHERIT_MASTER'] as const) {
            assert.equals(
                'not-allowed-source',
                reasonOf(grantSecretByEvent(learned, 'secret-alpha', secretIds, source)),
                `來源 ${source} 不可給予奧義`,
            );
        }
        assert.equals(
            'not-secret',
            reasonOf(grantSecretByEvent(learned, 'skill-common', secretIds, 'EVENT')),
            '非奧義 id 不由本函式處理',
        );
        assert.equals(0, learned.size, '被拒絕時集合不變');

        const alreadyLearned = new Set<string>(['secret-alpha']);
        assert.equals(
            'not-allowed-source',
            reasonOf(grantSecretByEvent(alreadyLearned, 'secret-alpha', secretIds, 'PURCHASE')),
            '已學會的奧義遇非 EVENT 來源仍回報來源違規（來源判定先於已學會）',
        );

        const leaked = listSecretIdsInPool(['skill-a', 'secret-alpha', 'skill-b'], secretIds);
        assert.equals(1, leaked.length, '購買池中找出一個奧義');
        assert.equals('secret-alpha', leaked[0], '找出的是 secret-alpha');
    });

    return suite;
}
