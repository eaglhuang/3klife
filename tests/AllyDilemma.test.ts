/**
 * AllyDilemma.test.ts — 盟友兩難事件（PROG-2-11450，doc_spec_1596 §5.2）headless 測試
 *
 * 驗證：傾向公式方向（重信站被宣戰方、送禮偏向送禮方、詭計押強者、邦交差）、
 * 兩邊都不幫的機率（謹慎者較高、夾在上下限）、同種子同結果、幫玩家才走答應擲骰並帶加成、
 * 幫敵方的理由代碼與背盟扣好感（重信者 −8）、回信勸和不扣邦交、邦交統一夾取、
 * 台詞 key 四語齊全且每個結果有 2 句。
 */
import { TestSuite, assert } from './TestRunner';
import {
    ALLY_DILEMMA_TUNING, applyDilemmaRelations, dilemmaNeutralChance, dilemmaTilt, resolveAllyDilemma,
    type AllyDilemmaInput, type DilemmaAxes,
} from '../assets/scripts/core/systems/AllyDilemma';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'assets/resources/data/world-stage');

const NEUTRAL_AXES: DilemmaAxes = { honor: 50, greed: 50, cunning: 50, caution: 50 };

function input(overrides: Partial<AllyDilemmaInput> = {}): AllyDilemmaInput {
    return {
        battleId: 'battle-001',
        allyNationId: 'shu',
        enemyNationId: 'wei',
        axes: NEUTRAL_AXES,
        relationToPlayer: 40,
        relationToEnemy: 40,
        playerWasDeclaredOn: false,
        enemyGiftedAlly: false,
        playerStronger: false,
        ...overrides,
    };
}

/** 掃大量種子，統計各立場次數（決定性：種子由索引產生） */
function tally(base: Partial<AllyDilemmaInput>, n = 400): Record<string, number> {
    const counts: Record<string, number> = { help_player: 0, help_enemy: 0, neutral: 0 };
    for (let i = 0; i < n; i++) {
        counts[resolveAllyDilemma(input({ ...base, battleId: `seed-${i}` })).stance]++;
    }
    return counts;
}

export function createAllyDilemmaSuite(): TestSuite {
    const suite = new TestSuite('AllyDilemma (盟友兩難事件 PROG-2-11450)');

    suite.test('傾向公式：邦交差、重信站被宣戰方、送禮偏向送禮方、詭計押強者', () => {
        const base = dilemmaTilt(input());
        assert.isTrue(dilemmaTilt(input({ relationToPlayer: 90 })) > base, '盟友與玩家邦交高，偏向玩家');
        assert.isTrue(dilemmaTilt(input({ relationToEnemy: 90 })) < base, '盟友與敵方邦交高，偏向敵方');
        const honorHigh = { ...NEUTRAL_AXES, honor: 90 };
        assert.isTrue(dilemmaTilt(input({ axes: honorHigh, playerWasDeclaredOn: true })) > base, '重信＋我方是被宣戰者 → 偏向玩家');
        assert.isTrue(dilemmaTilt(input({ axes: honorHigh, playerWasDeclaredOn: false })) < base, '重信＋我方是宣戰者 → 偏向敵方');
        const greedHigh = { ...NEUTRAL_AXES, greed: 90 };
        assert.isTrue(dilemmaTilt(input({ axes: greedHigh, enemyGiftedAlly: true })) < base, '貪財＋敵方送過禮 → 偏向敵方');
        assert.equals(base, dilemmaTilt(input({ axes: greedHigh, enemyGiftedAlly: false })), '貪財但敵方沒送禮 → 不影響');
        const cunningHigh = { ...NEUTRAL_AXES, cunning: 90 };
        assert.isTrue(dilemmaTilt(input({ axes: cunningHigh, playerStronger: true })) > base, '詭計＋我方較強 → 押強者（玩家）');
        assert.isTrue(dilemmaTilt(input({ axes: cunningHigh, playerStronger: false })) < base, '詭計＋我方較弱 → 押強者（敵方）');
    });

    suite.test('兩邊都不幫的機率：謹慎者較高，夾在 min／max 之間', () => {
        const t = ALLY_DILEMMA_TUNING.neutralChance;
        const cautious = dilemmaNeutralChance({ caution: 100 });
        const bold = dilemmaNeutralChance({ caution: 0 });
        assert.isTrue(cautious > bold, '謹慎者更常置身事外');
        assert.inRange(cautious, t.min, t.max, '謹慎上限內');
        assert.inRange(bold, t.min, t.max, '大膽下限內');
    });

    suite.test('同一種子同結果（讀檔重擲不變）；不同種子會有不同結果', () => {
        const a = resolveAllyDilemma(input());
        const b = resolveAllyDilemma(input());
        assert.equals(a.stance, b.stance, '同種子立場相同');
        assert.equals(a.lines.stanceKey, b.lines.stanceKey, '同種子台詞相同');
        const counts = tally({});
        assert.isTrue(counts.help_player > 0 && counts.help_enemy > 0 && counts.neutral > 0, '三種立場都會出現');
    });

    suite.test('幫玩家：走答應擲骰並帶加成；幫敵方與兩邊都不幫：不走擲骰、有理由代碼', () => {
        let sawPlayer = false;
        let sawEnemy = false;
        let sawNeutral = false;
        for (let i = 0; i < 200; i++) {
            const r = resolveAllyDilemma(input({ battleId: `s-${i}` }));
            if (r.stance === 'help_player') {
                sawPlayer = true;
                assert.isTrue(r.proceedToAidRoll, '幫玩家要接答應擲骰');
                assert.equals(ALLY_DILEMMA_TUNING.aidAcceptBonus, r.aidAcceptBonus, '答應加成');
                assert.equals(null, r.reasonCode, '幫玩家沒有拒絕理由');
                assert.isFalse(r.peaceLetter, '幫玩家不寫勸和');
            } else {
                assert.isFalse(r.proceedToAidRoll, '拒絕不再擲答應');
                assert.equals(0, r.aidAcceptBonus, '拒絕沒有加成');
                if (r.stance === 'help_enemy') {
                    sawEnemy = true;
                    assert.equals('dilemma_help_enemy', r.reasonCode, '幫敵方理由代碼');
                } else {
                    sawNeutral = true;
                    assert.equals('neutral_stance', r.reasonCode, '兩邊都不幫理由代碼');
                    assert.equals(null, r.lines.peaceKey, '兩邊都不幫不寫勸和');
                }
            }
        }
        assert.isTrue(sawPlayer && sawEnemy && sawNeutral, '200 個種子應涵蓋三種立場');
    });

    suite.test('傾向越偏玩家，幫玩家的次數越多', () => {
        const favorPlayer = tally({ relationToPlayer: 95, relationToEnemy: -20, playerWasDeclaredOn: true, axes: { honor: 90 } as DilemmaAxes });
        const favorEnemy = tally({ relationToPlayer: -20, relationToEnemy: 95, playerWasDeclaredOn: false, axes: { honor: 90 } as DilemmaAxes });
        assert.isTrue(favorPlayer.help_player > favorEnemy.help_player, '偏玩家時幫玩家次數較多');
        assert.isTrue(favorEnemy.help_enemy > favorPlayer.help_enemy, '偏敵方時幫敵方次數較多');
    });

    suite.test('幫敵方：重信者背盟扣玩家 −8，一般者扣 −5；敵方邦交加；兩邊都不幫各扣 −1', () => {
        const t = ALLY_DILEMMA_TUNING;
        const findStance = (stance: string, axes: DilemmaAxes) => {
            for (let i = 0; i < 500; i++) {
                const r = resolveAllyDilemma(input({ battleId: `f-${i}`, axes }));
                if (r.stance === stance) return r;
            }
            throw new Error(`找不到 ${stance}`);
        };
        const enemyNormal = findStance('help_enemy', NEUTRAL_AXES);
        assert.equals(t.relationDeltas.help_enemy.allyToPlayer, enemyNormal.relationDeltas.allyToPlayer, '一般者背盟 −5');
        assert.equals(t.relationDeltas.help_enemy.allyToEnemy, enemyNormal.relationDeltas.allyToEnemy, '敵方邦交加');
        const enemyHonor = findStance('help_enemy', { ...NEUTRAL_AXES, honor: t.honorBetrayal.honorThreshold });
        assert.equals(t.honorBetrayal.allyToPlayerOnHelpEnemy, enemyHonor.relationDeltas.allyToPlayer, '重信者背盟 −8');
        const neutral = findStance('neutral', NEUTRAL_AXES);
        assert.equals(t.relationDeltas.neutral.allyToPlayer, neutral.relationDeltas.allyToPlayer, '中立扣玩家');
        assert.equals(t.relationDeltas.neutral.allyToEnemy, neutral.relationDeltas.allyToEnemy, '中立扣敵方');
    });

    suite.test('回信勸和只在幫敵方時可能出現，且不改邦交（扣分只看立場）', () => {
        let peace = 0;
        for (let i = 0; i < 500; i++) {
            const r = resolveAllyDilemma(input({ battleId: `p-${i}`, axes: { honor: 10 } as DilemmaAxes, relationToEnemy: 90, relationToPlayer: -50 }));
            if (r.peaceLetter) {
                peace++;
                assert.equals('help_enemy', r.stance, '勸和只跟幫敵方');
                assert.isTrue(r.lines.peaceKey !== null, '勸和有台詞 key');
            }
        }
        assert.isTrue(peace > 0, '500 個種子應有勸和');
    });

    suite.test('applyDilemmaRelations 統一夾取到 -100..100', () => {
        const r = resolveAllyDilemma(input({ battleId: 'clamp' }));
        const high = applyDilemmaRelations(100, 100, { ...r, relationDeltas: { allyToPlayer: 20, allyToEnemy: 20 } });
        assert.equals(100, high.relationToPlayer, '玩家側封頂');
        assert.equals(100, high.relationToEnemy, '敵方側封頂');
        const low = applyDilemmaRelations(-100, -100, { ...r, relationDeltas: { allyToPlayer: -20, allyToEnemy: -20 } });
        assert.equals(-100, low.relationToPlayer, '玩家側封底');
        assert.equals(-100, low.relationToEnemy, '敵方側封底');
    });

    suite.test('台詞 key：四語系齊全，每種結果都有 2 句（變體 1、2）', () => {
        const strings = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'ally-dilemma-strings.json'), 'utf8')) as Record<string, unknown>;
        const stances = ['torn', 'help_player', 'help_enemy', 'neutral', 'peace_letter'];
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = strings[lang] as Record<string, string>;
            assert.isTrue(!!table, `${lang} 存在`);
            for (const s of stances) {
                for (const v of [1, 2]) {
                    const key = `worldstage.allyaid.dilemma.${s}.${v}`;
                    assert.isTrue(typeof table[key] === 'string' && table[key].length > 0, `${lang} 缺 ${key}`);
                }
            }
        }
        for (let i = 0; i < 300; i++) {
            const r = resolveAllyDilemma(input({ battleId: `k-${i}`, axes: { honor: 10 } as DilemmaAxes, relationToEnemy: 90, relationToPlayer: -50 }));
            const zh = strings['zh-TW'] as Record<string, string>;
            assert.isTrue(zh[r.lines.tornKey] !== undefined, `torn key 可查：${r.lines.tornKey}`);
            assert.isTrue(zh[r.lines.stanceKey] !== undefined, `stance key 可查：${r.lines.stanceKey}`);
            if (r.lines.peaceKey) assert.isTrue(zh[r.lines.peaceKey] !== undefined, `peace key 可查：${r.lines.peaceKey}`);
        }
    });

    suite.test('數值 JSON 與結構：relationDeltas 三種立場齊全；tuning 機率上下限合理', () => {
        const t = ALLY_DILEMMA_TUNING;
        for (const s of ['help_player', 'help_enemy', 'neutral'] as const) {
            assert.isTrue(!!t.relationDeltas[s], `relationDeltas.${s} 存在`);
        }
        assert.isTrue(t.pHelpPlayerMin < t.pHelpPlayerMax, 'pHelpPlayer 上下限順序');
        assert.isTrue(t.neutralChance.min < t.neutralChance.max, 'neutralChance 上下限順序');
        assert.inRange(t.aidAcceptBonus, 0, 1, '答應加成為機率');
    });

    return suite;
}
