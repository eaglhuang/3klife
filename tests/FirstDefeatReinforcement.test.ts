/**
 * FirstDefeatReinforcement.test.ts — 新手首敗援兵（PROG-2-10408，做法書 first-defeat-reinforcement.md）
 *
 * 覆蓋：將敗門檻邊界、觸發／不觸發各情境（非第一年、已觸發過、教學戰、撤退、極速決戰、預覽、守城）、
 *       失敗原因提示優先序與上限、援兵只取大廳待命的同陣營武將。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    FAILURE_HINT_FALLBACK_KEY,
    FAILURE_HINT_KEY,
    FAILURE_HINT_MAX,
    GENERAL_DOWN_HP_RATIO,
    failureHintFlagsOf,
    failureHintKeysOf,
    isGeneralDown,
    pickFailureHints,
    pickReinforcement,
    reinforcementCandidatesOf,
    shouldTriggerFirstDefeatReinforcement,
    type FirstDefeatTriggerContext,
} from '../assets/scripts/core/systems/FirstDefeatReinforcement';
import type { AmiDefeatInput } from '../assets/scripts/core/systems/AmiDefeatTutor';

function baseCtx(over: Partial<FirstDefeatTriggerContext> = {}): FirstDefeatTriggerContext {
    return {
        result: 'enemy-win', retreated: false, cause: 'fortress', year: 1, flagUsed: false,
        isTutorial: false, isPreview: false, isDefense: false,
        playerGeneralHp: 100, playerGeneralMaxHp: 1000, ...over,
    };
}

/** 製造會觸發兵種相剋的戰報：我方全部步兵，敵方全部弓兵（弓剋步） */
function counterInput(over: Partial<AmiDefeatInput> = {}): AmiDefeatInput {
    const mine = [0, 1, 2].map((lane) => ({ type: 'infantry', lane }));
    const theirs = [0, 1, 2].map((lane) => ({ type: 'archer', lane }));
    return {
        playerDeploys: mine, enemyDeploys: theirs,
        playerGeneralStats: 240, enemyGeneralStats: 240, playerRank: 1, enemyRank: 1,
        enemyGeneralName: '呂布', ...over,
    };
}

export function createFirstDefeatReinforcementSuite(): TestSuite {
    const suite = new TestSuite('FirstDefeatReinforcement (新手首敗援兵 PROG-2-10408)');

    suite.test('將敗門檻：嚴格小於 20% 才算，剛好 20% 不算', () => {
        assert.equals(0.2, GENERAL_DOWN_HP_RATIO);
        assert.isTrue(isGeneralDown(199, 1000), '19.9% 應為將敗');
        assert.isFalse(isGeneralDown(200, 1000), '剛好 20% 不算將敗');
        assert.isFalse(isGeneralDown(201, 1000), '20.1% 不算將敗');
        assert.isTrue(isGeneralDown(0, 1000), '倒下（0 生命）為將敗');
    });

    suite.test('將敗門檻：上限非正數或生命非有限值一律不算', () => {
        assert.isFalse(isGeneralDown(0, 0), '上限 0 不算');
        assert.isFalse(isGeneralDown(10, -5), '上限為負不算');
        assert.isFalse(isGeneralDown(Number.NaN, 1000), '生命為 NaN 不算');
    });

    suite.test('觸發：第一年、敵方獲勝、主將低於 20%、未觸發過、非教學戰', () => {
        assert.isTrue(shouldTriggerFirstDefeatReinforcement(baseCtx()));
    });

    suite.test('不觸發：主將生命在門檻以上（200/1000 邊界）', () => {
        assert.isFalse(shouldTriggerFirstDefeatReinforcement(baseCtx({ playerGeneralHp: 200 })));
    });

    suite.test('不觸發：非第一年（第二年起）', () => {
        assert.isFalse(shouldTriggerFirstDefeatReinforcement(baseCtx({ year: 2 })));
        assert.isFalse(shouldTriggerFirstDefeatReinforcement(baseCtx({ year: 0 })));
    });

    suite.test('不觸發：旗標已寫入（只觸發一次）', () => {
        assert.isFalse(shouldTriggerFirstDefeatReinforcement(baseCtx({ flagUsed: true })));
    });

    suite.test('不觸發：教學戰、預覽、年終守城（守方是玩家）', () => {
        assert.isFalse(shouldTriggerFirstDefeatReinforcement(baseCtx({ isTutorial: true })));
        assert.isFalse(shouldTriggerFirstDefeatReinforcement(baseCtx({ isPreview: true })));
        assert.isFalse(shouldTriggerFirstDefeatReinforcement(baseCtx({ isDefense: true })));
    });

    suite.test('不觸發：玩家主動撤退、極速決戰、勝利或平手', () => {
        assert.isFalse(shouldTriggerFirstDefeatReinforcement(baseCtx({ retreated: true })));
        assert.isFalse(shouldTriggerFirstDefeatReinforcement(baseCtx({ cause: 'auto' })));
        assert.isFalse(shouldTriggerFirstDefeatReinforcement(baseCtx({ result: 'player-win' })));
        assert.isFalse(shouldTriggerFirstDefeatReinforcement(baseCtx({ result: 'draw' })));
    });

    suite.test('失敗原因：兵種相剋成立時才出現 counter 提示', () => {
        const flags = failureHintFlagsOf(counterInput(), { terrainWeak: false, supplyShort: false });
        assert.isTrue(flags.counter, '全步兵對全弓兵應判為相剋');
        const calm = failureHintFlagsOf(
            { ...counterInput(), playerDeploys: [{ type: 'archer', lane: 0 }], enemyDeploys: [{ type: 'archer', lane: 0 }] },
            { terrainWeak: false, supplyShort: false },
        );
        assert.isFalse(calm.counter, '同兵種對打不算相剋');
    });

    suite.test('失敗原因：陣型（敵軍有部署的路線我方全空）達門檻才成立', () => {
        const emptyLanes = counterInput({
            playerDeploys: [{ type: 'infantry', lane: 0 }],
            enemyDeploys: [{ type: 'infantry', lane: 0 }, { type: 'infantry', lane: 1 }, { type: 'infantry', lane: 2 }],
        });
        assert.isTrue(failureHintFlagsOf(emptyLanes, { terrainWeak: false, supplyShort: false }).formation);
        const covered = counterInput({
            playerDeploys: [{ type: 'infantry', lane: 0 }, { type: 'infantry', lane: 1 }, { type: 'infantry', lane: 2 }],
            enemyDeploys: [{ type: 'infantry', lane: 0 }],
        });
        assert.isFalse(failureHintFlagsOf(covered, { terrainWeak: false, supplyShort: false }).formation);
    });

    suite.test('失敗原因：地形不利、補給不足暫不顯示，即使呼叫端傳 true 也不成立（PROG-2-11829）', () => {
        const flags = failureHintFlagsOf(counterInput(), { terrainWeak: true, supplyShort: true });
        assert.isFalse(flags.terrain);
        assert.isFalse(flags.supply);
        assert.isFalse(pickFailureHints(flags).includes('terrain'));
        assert.isFalse(pickFailureHints(flags).includes('supply'));
    });

    suite.test('失敗原因：提示最多 3 條，依 相剋→地形→陣型→補給 優先序', () => {
        const all = { counter: true, terrain: true, formation: true, supply: true };
        const picked = pickFailureHints(all);
        assert.equals(FAILURE_HINT_MAX, picked.length);
        assert.equals('counter', picked[0]);
        assert.equals('terrain', picked[1]);
        assert.equals('formation', picked[2]);
    });

    suite.test('失敗原因：沒有成立的條目就少顯示，不硬補', () => {
        assert.lengthEquals(0, pickFailureHints({ counter: false, terrain: false, formation: false, supply: false }));
        assert.lengthEquals(1, pickFailureHints({ counter: false, terrain: false, formation: false, supply: true }));
    });

    suite.test('援兵：只取大廳待命的同陣營武將，順序取第一位', () => {
        const picked = pickReinforcement([
            { id: 'a', name: '出征中', sameFaction: true, inStandby: false },
            { id: 'b', name: '敵將', sameFaction: false, inStandby: true },
            { id: 'c', name: '待命同陣營', sameFaction: true, inStandby: true },
            { id: 'd', name: '也待命', sameFaction: true, inStandby: true },
        ]);
        assert.equals('c', picked!.id);
    });

    suite.test('援兵：沒有符合條件的武將回 null（演出改用通用援軍文案）', () => {
        assert.equals(null, pickReinforcement([]));
        assert.equals(null, pickReinforcement([{ id: 'x', name: 'x', sameFaction: true, inStandby: false }]));
    });

    suite.test('失敗原因文案：有 1～3 條實際原因時維持原行為（逐條對應 i18n 鍵，不加通用文案）', () => {
        assert.equals(FAILURE_HINT_KEY.counter, failureHintKeysOf(['counter'])[0]);
        assert.lengthEquals(1, failureHintKeysOf(['supply']));
        const three = failureHintKeysOf(['counter', 'formation', 'supply']);
        assert.lengthEquals(3, three);
        assert.equals(FAILURE_HINT_KEY.formation, three[1]);
        assert.isFalse(three.indexOf(FAILURE_HINT_FALLBACK_KEY) >= 0, '有實際原因時不顯示通用文案');
    });

    suite.test('失敗原因文案：完全沒有實際原因（空陣列）時只給一條通用白話文案', () => {
        assert.equals(FAILURE_HINT_FALLBACK_KEY, failureHintKeysOf([])[0]);
        assert.lengthEquals(1, failureHintKeysOf([]));
        const none = pickFailureHints(failureHintFlagsOf(counterInput({ playerDeploys: [], enemyDeploys: [] }), { terrainWeak: false, supplyShort: false }));
        assert.lengthEquals(1, failureHintKeysOf(none));
        assert.equals(FAILURE_HINT_FALLBACK_KEY, failureHintKeysOf(none)[0]);
    });

    suite.test('失敗原因文案：邊界，四條全成立時只取前 3 條（上限），不會出現通用文案', () => {
        const keys = failureHintKeysOf(pickFailureHints({ counter: true, terrain: true, formation: true, supply: true }));
        assert.lengthEquals(FAILURE_HINT_MAX, keys);
        assert.isFalse(keys.indexOf(FAILURE_HINT_FALLBACK_KEY) >= 0);
    });

    suite.test('失敗原因文案：通用文案四語系都有，且 zh-TW 文字照規格', () => {
        const locales = ['zh-TW', 'zh-CN', 'en', 'ja'];
        for (const locale of locales) {
            const file = path.join(__dirname, '..', 'assets', 'resources', 'i18n', `${locale}.json`);
            const dict = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
            assert.isTrue(typeof dict[FAILURE_HINT_FALLBACK_KEY] === 'string' && dict[FAILURE_HINT_FALLBACK_KEY].length > 0, `${locale} 缺通用文案`);
        }
        const zh = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'i18n', 'zh-TW.json'), 'utf8')) as Record<string, string>;
        assert.equals('這仗打得吃力，下次先看看兵種、陣型和糧草。', zh[FAILURE_HINT_FALLBACK_KEY]);
    });

    suite.test('援兵名字：有大廳待命武將時，演出用的援將名是該武將（不是通用文案）', () => {
        const roster = [{ id: 'G_ZHANG', name: '張飛' }, { id: 'G_ZHAO', name: '趙雲' }];
        const picked = pickReinforcement(reinforcementCandidatesOf(roster, ['G_ZHANG']));
        assert.equals('G_ZHAO', picked!.id);
        assert.equals('趙雲', picked!.name);
    });

    suite.test('援兵名字：名冊全在出征卡組中、或名冊為空，回 null 改用通用文案', () => {
        assert.equals(null, pickReinforcement(reinforcementCandidatesOf([{ id: 'G_ZHANG', name: '張飛' }], ['G_ZHANG'])));
        assert.equals(null, pickReinforcement(reinforcementCandidatesOf([], [])));
    });

    return suite;
}
