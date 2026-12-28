/**
 * VictoryNextStepHint.test.ts — 首戰結算「下一步建議」（PROG-2-11580）
 *
 * 覆蓋：非首戰回 null、各條規則優先序、撤退判定為戰敗、星數門檻、
 *       由既有結算結果組事實（升級、道具、貨幣不算）、規則資料結構正確。
 */
import { TestSuite, assert } from './TestRunner';
import {
    NEXT_STEP_HINT_CONFIG,
    nextStepFactsFromDefeat,
    nextStepFactsFromRewards,
    resolveNextStepHint,
    type DefeatCauseId,
    type NextStepFacts,
} from '../assets/scripts/core/systems/VictoryNextStepHint';
import { diagnoseDefeat, type DefeatStats } from '../assets/scripts/core/systems/DefeatDiagnosis';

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

/** 每種敗因對應的建議鍵（與規則 JSON 一致） */
const DEFEAT_KEYS: Readonly<Record<DefeatCauseId, string>> = {
    'no-sortie': 'result.nextStep.defeat.noSortie',
    'general-fell': 'result.nextStep.defeat.generalFell',
    'under-deploy': 'result.nextStep.defeat.underDeploy',
    'idle-ultimate': 'result.nextStep.defeat.idleUltimate',
    'outmatched': 'result.nextStep.defeat.outmatched',
    'time-up': 'result.nextStep.defeat.timeUp',
    'close-fight': 'result.nextStep.defeat.closeFight',
};

/** 打得很正常的一場戰敗統計；各案例只改要觸發的那一項 */
function normalLoss(over: Partial<DefeatStats> = {}): DefeatStats {
    return {
        playerTurns: 10, playerDeploys: 20, deployLimitPerTurn: 2, generalSortied: true,
        ultimatesUsed: 2, spFullIdleTurns: 0, enemyDeploys: 20,
        playerGeneralStats: 200, enemyGeneralStats: 200, ...over,
    };
}

export function createVictoryNextStepHintSuite(): TestSuite {
    const suite = new TestSuite('VictoryNextStepHint (首戰下一步建議 PROG-2-11580)');

    suite.test('非首戰的勝利、平手回 null', () => {
        assert.isTrue(resolveNextStepHint(facts({ isFirstBattle: false })) === null, '非首戰勝利應為 null');
        assert.isTrue(resolveNextStepHint(facts({ isFirstBattle: false, outcome: 'draw' })) === null, '非首戰平手應為 null');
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

    suite.test('戰敗每種敗因各有建議，首戰與非首戰都給（scope=any）', () => {
        const stats: Record<DefeatCauseId, Partial<DefeatStats>> = {
            'no-sortie': { generalSortied: false },
            'general-fell': { cause: 'general' },
            'under-deploy': { playerDeploys: 4 },
            'idle-ultimate': { spFullIdleTurns: 3 },
            'outmatched': { enemyGeneralStats: 400 },
            'time-up': { cause: 'time-up' },
            'close-fight': {},
        };
        for (const id of Object.keys(DEFEAT_KEYS) as DefeatCauseId[]) {
            const diagnosis = diagnoseDefeat(normalLoss(stats[id]));
            assert.equals(diagnosis[0].id, id, `統計應以 ${id} 為第一敗因`);
            for (const isFirstBattle of [true, false]) {
                const key = resolveNextStepHint(nextStepFactsFromDefeat(diagnosis, { isFirstBattle, retreated: false }));
                assert.equals(key, DEFEAT_KEYS[id], `${id}（首戰=${isFirstBattle}）應給 ${DEFEAT_KEYS[id]}`);
            }
        }
    });

    suite.test('戰敗敗因建議優先於首戰通用戰敗句；沒有診斷時首戰、非首戰都給通用句', () => {
        const withCause = nextStepFactsFromDefeat([{ id: 'under-deploy' }], { isFirstBattle: true, retreated: false });
        assert.equals(resolveNextStepHint(withCause), 'result.nextStep.defeat.underDeploy', '首戰有敗因應給敗因建議');
        const noDiag = nextStepFactsFromDefeat([], { isFirstBattle: true, retreated: false });
        assert.equals(resolveNextStepHint(noDiag), 'result.nextStep.loss', '首戰無診斷應退回通用戰敗句');
        const noDiagLater = nextStepFactsFromDefeat([], { isFirstBattle: false, retreated: false });
        assert.equals(resolveNextStepHint(noDiagLater), 'result.nextStep.loss', '非首戰極速決戰打輸給通用戰敗句');
        const retreatLater = nextStepFactsFromDefeat([], { isFirstBattle: false, retreated: true });
        assert.equals(resolveNextStepHint(retreatLater), 'result.nextStep.loss', '非首戰主動撤退給通用戰敗句');
    });

    suite.test('戰場結算：主動撤退、極速決戰打輸沒有敗因，走通用戰敗句', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { BattleUIBridge } = require('../assets/scripts/battle/views/BattleUIBridge');
        const bridge = Object.create(BattleUIBridge.prototype);
        for (const data of [{ result: 'enemy-win', retreated: true }, { result: 'enemy-win', cause: 'auto' }]) {
            const diagnosis = bridge._diagnoseDefeat(data);
            assert.equals(diagnosis.length, 0);
            const next = nextStepFactsFromDefeat(diagnosis, { isFirstBattle: false, retreated: data.retreated === true });
            assert.equals(resolveNextStepHint(next), 'result.nextStep.loss');
        }
    });

    suite.test('敗因建議只在戰敗成立：勝利帶敗因欄位不會命中', () => {
        const key = resolveNextStepHint(facts({ outcome: 'win', defeatCause: 'time-up' }));
        assert.isTrue(key !== null && !key.startsWith('result.nextStep.defeat.'), `勝利不應命中敗因建議，實得 ${key}`);
    });

    suite.test('每種敗因都有對應規則，鍵名與上表一致', () => {
        for (const id of Object.keys(DEFEAT_KEYS) as DefeatCauseId[]) {
            const rule = NEXT_STEP_HINT_CONFIG.rules.find(r => r.when.defeatCause?.includes(id));
            assert.isTrue(rule !== undefined, `缺少 ${id} 的規則`);
            assert.equals(rule?.key, DEFEAT_KEYS[id], `${id} 規則鍵不符`);
            assert.equals(rule?.scope, 'any', `${id} 規則應為 scope=any`);
        }
    });

    return suite;
}
