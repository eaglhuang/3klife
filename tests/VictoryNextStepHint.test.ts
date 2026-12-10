/**
 * VictoryNextStepHint.test.ts — 首戰結算「下一步建議」（PROG-2-11580）
 *
 * 覆蓋：非首戰回 null、各條規則優先序、撤退判定為戰敗、星數門檻、
 *       由既有結算結果組事實（升級、道具、貨幣不算）、規則資料結構正確。
 */
import { TestSuite, assert } from './TestRunner';
import {
    NEXT_STEP_HINT_CONFIG,
    nextStepFactsFromRewards,
    resolveNextStepHint,
    type NextStepFacts,
} from '../assets/scripts/core/systems/VictoryNextStepHint';

function facts(over: Partial<NextStepFacts> = {}): NextStepFacts {
    return {
        isFirstBattle: true,
        outcome: 'win',
        retreated: false,
        stars: 3,
        leveledUp: false,
        gainedNewItem: false,
        ...over,
    };
}

export function createVictoryNextStepHintSuite(): TestSuite {
    const suite = new TestSuite('VictoryNextStepHint (首戰下一步建議 PROG-2-11580)');

    suite.test('非首戰一律回 null', () => {
        assert.isTrue(resolveNextStepHint(facts({ isFirstBattle: false })) === null, '非首戰應為 null');
        assert.isTrue(resolveNextStepHint(facts({ isFirstBattle: false, outcome: 'loss', retreated: true })) === null, '非首戰撤退也應為 null');
    });

    suite.test('首戰撤退（判定戰敗）給撤退建議，優先於一般戰敗', () => {
        const key = resolveNextStepHint(facts({ outcome: 'loss', retreated: true, stars: 0 }));
        assert.isTrue(key === 'result.nextStep.retreat', `撤退應命中 retreat，實得 ${key}`);
    });

    suite.test('首戰一般戰敗與平手各有建議', () => {
        assert.isTrue(resolveNextStepHint(facts({ outcome: 'loss', stars: 0 })) === 'result.nextStep.loss', '戰敗應命中 loss');
        assert.isTrue(resolveNextStepHint(facts({ outcome: 'draw', stars: 1 })) === 'result.nextStep.draw', '平手應命中 draw');
    });

    suite.test('首戰勝利：升級優先於道具，道具優先於星數', () => {
        assert.isTrue(resolveNextStepHint(facts({ leveledUp: true, gainedNewItem: true, stars: 1 })) === 'result.nextStep.levelUp', '升級應先於道具與星數');
        assert.isTrue(resolveNextStepHint(facts({ gainedNewItem: true, stars: 1 })) === 'result.nextStep.newItem', '道具應先於星數');
        assert.isTrue(resolveNextStepHint(facts({ stars: 2 })) === 'result.nextStep.threeStars', '未滿三星應建議再打拿三星');
    });

    suite.test('首戰三星且無升級無道具給大廳建議', () => {
        assert.isTrue(resolveNextStepHint(facts({ stars: 3 })) === 'result.nextStep.lobby', '三星無其他事件應為 lobby');
    });

    suite.test('firstBattleOnly 為 false 時整體關閉', () => {
        const off = { ...NEXT_STEP_HINT_CONFIG, firstBattleOnly: false };
        assert.isTrue(resolveNextStepHint(facts(), off) === null, 'firstBattleOnly=false 應回 null');
    });

    suite.test('由既有結算結果組事實：升級看 exp.levelUp，道具看 item/treasure（貨幣不算）', () => {
        const base = {
            outcome: 'win' as const,
            stars: 2 as const,
            exp: [{ generalId: 'g', levelUp: false } as never],
            loot: [{ kind: 'currency', id: 'gold', qty: 100 } as never],
        };
        const noItem = nextStepFactsFromRewards(base, { isFirstBattle: true, retreated: false });
        assert.isTrue(noItem.leveledUp === false && noItem.gainedNewItem === false, '無升級、只有貨幣應皆為 false');
        assert.isTrue(noItem.stars === 2 && noItem.outcome === 'win' && noItem.isFirstBattle, '星數、勝負、首戰應照抄');

        const withItem = nextStepFactsFromRewards({
            ...base,
            exp: [{ generalId: 'g', levelUp: true } as never],
            loot: [{ kind: 'treasure', id: 'chest', qty: 1 } as never],
        }, { isFirstBattle: true, retreated: false });
        assert.isTrue(withItem.leveledUp && withItem.gainedNewItem, '升級與寶物應為 true');
        assert.isTrue(resolveNextStepHint(withItem) === 'result.nextStep.levelUp', '組出的事實應命中升級建議');
    });

    suite.test('規則資料：每條規則有 id 與 result.nextStep 鍵，且 id 不重複', () => {
        const rules = NEXT_STEP_HINT_CONFIG.rules;
        assert.isTrue(rules.length > 0, '規則不可為空');
        const ids = new Set<string>();
        for (const r of rules) {
            assert.isTrue(!ids.has(r.id), `規則 id 重複：${r.id}`);
            ids.add(r.id);
            assert.isTrue(r.key.startsWith('result.nextStep.'), `規則 ${r.id} 鍵名不符：${r.key}`);
        }
        const last = rules[rules.length - 1];
        assert.isTrue(last.when.outcome !== undefined && last.when.outcome.includes('win'), '最後一條應為勝利兜底');
    });

    suite.test('i18n 分檔 NEXTSTEP：四語系成套、鍵集合與規則鍵一致、ja 不與 zh-TW 同形', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const fs = require('fs') as typeof import('fs');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const path = require('path') as typeof import('path');
        const partsDir = path.join(__dirname, '..', 'assets/resources/i18n/parts');
        const locales = ['zh-TW', 'zh-CN', 'en', 'ja'];
        const tables = locales.map((l) => JSON.parse(fs.readFileSync(path.join(partsDir, `NEXTSTEP.${l}.json`), 'utf8')) as Record<string, string>);
        const ruleKeys = [...new Set(NEXT_STEP_HINT_CONFIG.rules.map(r => r.key))].sort();
        const twKeys = Object.keys(tables[0]).sort();
        assert.equals(ruleKeys.join('|'), twKeys.join('|'), 'zh-TW 鍵集合應等於規則鍵');
        locales.forEach((l, i) => {
            assert.equals(twKeys.join('|'), Object.keys(tables[i]).sort().join('|'), `${l} 鍵集合與 zh-TW 不同`);
            for (const k of twKeys) {
                assert.isTrue(typeof tables[i][k] === 'string' && tables[i][k].length > 0, `${l} 缺字串：${k}`);
            }
        });
        for (const k of twKeys) {
            assert.isTrue(tables[3][k] !== tables[0][k], `ja 與 zh-TW 同形：${k}`);
        }
    });

    return suite;
}
