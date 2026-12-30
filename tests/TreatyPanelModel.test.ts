/**
 * TreatyPanelModel.test.ts — 盟約畫面純邏輯（列資料、可否提議／解除、期限文字、四語 i18n 鍵）headless 測試
 *
 * 驗證：結盟／中立／交戰／不結盟四種狀態的列資料；提議與解除的可用性；
 * 剩餘期限與「無期限」；空清單；盟約畫面用到的 i18n 鍵四語齊全，且畫面不出現「AI」「系統」字樣。
 */
import { TestSuite, assert } from './TestRunner';
import {
    buildTreatyPanelModel, TREATY_CLAUSE_KEYS, TREATY_TERM_NONE_KEY, TREATY_TERM_SEASONS_KEY,
    type TreatyNationView, type TreatyPort,
} from '../assets/scripts/core/systems/TreatyPanelModel';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');

const NATIONS: readonly TreatyNationView[] = [
    { id: 'shu', name: '蜀', allied: true, atWar: false, relation: 70, remainingSeasons: 3, canAlly: true },
    { id: 'wu', name: '吳', allied: false, atWar: false, relation: 45, canAlly: true },
    { id: 'wei', name: '魏', allied: false, atWar: true, relation: -90, canAlly: true },
    { id: 'raiders', name: '盜賊群', allied: false, atWar: false, relation: 0, canAlly: false },
    { id: 'yuan', name: '袁氏', allied: true, atWar: false, relation: 80, canAlly: true },
];

function portOf(nations: readonly TreatyNationView[]): TreatyPort {
    return {
        listNations: () => nations,
        proposeAlliance: (id) => ({ ok: true, message: `提議 ${id}` }),
        dissolveAlliance: (id) => ({ ok: true, message: `解除 ${id}` }),
    };
}

const PANEL_KEYS = [
    'treaty.panel.title', 'treaty.panel.summary', 'treaty.panel.close',
    'treaty.status.allied', 'treaty.status.neutral', 'treaty.status.war', 'treaty.status.refuses',
    'treaty.clause.trade_discount', 'treaty.clause.none',
    'treaty.term.none', 'treaty.term.seasons',
    'treaty.btn.propose', 'treaty.btn.dissolve', 'treaty.empty',
];

const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];

export function createTreatyPanelModelSuite(): TestSuite {
    const suite = new TestSuite('TreatyPanelModel (盟約畫面純邏輯)');

    suite.test('四種狀態：結盟、中立、交戰中、不結盟，各自的提議／解除可用性正確', () => {
        const model = buildTreatyPanelModel(portOf(NATIONS));
        const byId = new Map(model.rows.map((r) => [r.id, r]));
        assert.equals('allied', byId.get('shu')!.status);
        assert.equals('neutral', byId.get('wu')!.status);
        assert.equals('war', byId.get('wei')!.status);
        assert.equals('refuses', byId.get('raiders')!.status);
        assert.equals(false, byId.get('shu')!.canPropose);
        assert.equals(false, byId.get('shu')!.canDissolve, '模組未提供解除時解除鍵停用');
        assert.equals(true, byId.get('wu')!.canPropose);
        assert.equals(false, byId.get('wu')!.canDissolve);
        assert.equals(false, byId.get('wei')!.canPropose);
        assert.equals(false, byId.get('wei')!.canDissolve);
        assert.equals(false, byId.get('raiders')!.canPropose);
        assert.equals(false, byId.get('raiders')!.canDissolve);
    });

    suite.test('模組提供 dissolvable 時結盟者才可解除', () => {
        const nations: TreatyNationView[] = [
            { id: 'shu', name: '蜀', allied: true, atWar: false, relation: 70, canAlly: true, dissolvable: true },
        ];
        const row = buildTreatyPanelModel(portOf(nations)).rows[0];
        assert.equals(true, row.canDissolve);
    });

    suite.test('結盟者列出條款；非結盟者條款為空', () => {
        const model = buildTreatyPanelModel(portOf(NATIONS));
        const shu = model.rows.find((r) => r.id === 'shu')!;
        const wu = model.rows.find((r) => r.id === 'wu')!;
        assert.equals(true, shu.clauseKeys.includes(TREATY_CLAUSE_KEYS.tradeDiscount));
        assert.equals(0, wu.clauseKeys.length);
    });

    suite.test('剩餘期限：有季數顯示季數參數；模組沒有期限機制時為「無期限」', () => {
        const model = buildTreatyPanelModel(portOf(NATIONS));
        const shu = model.rows.find((r) => r.id === 'shu')!;
        const yuan = model.rows.find((r) => r.id === 'yuan')!;
        assert.equals(TREATY_TERM_SEASONS_KEY, shu.termKey);
        assert.equals('3', shu.termArgs[0]);
        assert.equals(TREATY_TERM_NONE_KEY, yuan.termKey);
        assert.equals(0, yuan.termArgs.length);
    });

    suite.test('結盟國數量正確；空清單得到空列與 0', () => {
        const model = buildTreatyPanelModel(portOf(NATIONS));
        assert.equals(2, model.alliedCount);
        assert.equals(NATIONS.length, model.rows.length);
        const empty = buildTreatyPanelModel(portOf([]));
        assert.equals(0, empty.rows.length);
        assert.equals(0, empty.alliedCount);
    });

    suite.test('盟約畫面用到的 i18n 鍵四語齊全，且 zh-TW 文字不含「AI」「系統」', () => {
        const dicts = LANGS.map((lang) => ({
            lang,
            dict: JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', `${lang}.json`), 'utf8')) as Record<string, string>,
        }));
        for (const { lang, dict } of dicts) {
            for (const key of PANEL_KEYS) {
                assert.equals(true, typeof dict[key] === 'string' && dict[key].length > 0, `${lang} 缺 ${key}`);
            }
        }
        const zhTW = dicts.find((d) => d.lang === 'zh-TW')!.dict;
        for (const key of PANEL_KEYS) {
            assert.equals(false, /AI|系統/.test(zhTW[key]), `${key} 不可含 AI 或 系統`);
        }
    });

    return suite;
}
