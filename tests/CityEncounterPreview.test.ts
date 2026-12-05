// @spec-source → 三國季報動態合成與市井奇遇微抉擇狀態機規格書.md (doc_spec_1171)；PROG-2-10751
/**
 * CityEncounterPreview.test.ts — 市井奇遇選項白話預告：由效果推導、不改數值、走 i18n 查表。
 */
import { assert, TestSuite } from './TestRunner';
import { CITY_ENCOUNTERS, type CityEncounterEffect } from '../assets/scripts/core/systems/SeasonChronicle';
import { cityEncounterEffectPreview } from '../assets/scripts/core/systems/CityEncounterPreview';
import { seasonChronicleView } from '../assets/scripts/ui/core/SeasonChroniclePopupController';

export function createCityEncounterPreviewSuite(): TestSuite {
    const suite = new TestSuite('PROG-2-10751 奇遇選項白話預告');

    suite.test('沒有花費也沒有給予：寫明沒有明顯變化', () => {
        assert.equals('沒有花費，也沒有明顯變化', cityEncounterEffectPreview({}));
    });

    suite.test('只花資源：列出資源名稱，不寫數字', () => {
        const text = cityEncounterEffectPreview({ costGold: 100, costWood: 50 });
        assert.equals('大概會花黃金、木材（木材可從打勝仗的戰利品拿到）', text);
        assert.isFalse(/\d/.test(text), '預告不含數字');
    });

    suite.test('花費加給予：先講花費再講得到的方向', () => {
        const text = cityEncounterEffectPreview({ costGold: 50, costWood: 50, leadStr: 3 });
        assert.equals('大概會花黃金、木材，主將武力會增加（木材可從打勝仗的戰利品拿到）', text);
    });

    suite.test('只給予不花資源：以「不花資源」開頭', () => {
        const text = cityEncounterEffectPreview({ maxVitality: 5, elderLifespan: 1, fame: 30 });
        assert.equals('不花資源，全軍精力上限會提高、老將壽命會延長、世家聲望會提升', text);
    });

    suite.test('只有需要木材的選項才補來源說明；不扣木材就不出現', () => {
        assert.isFalse(cityEncounterEffectPreview({ costGold: 100 }).includes('戰利品'), '只扣黃金不提來源');
        assert.isFalse(cityEncounterEffectPreview({ costFood: 30, maxVitality: 5 }).includes('戰利品'), '扣糧草不提來源');
        assert.isTrue(cityEncounterEffectPreview({ costWood: 1 }).endsWith('（木材可從打勝仗的戰利品拿到）'), '扣木材要提來源');
    });

    suite.test('每個奇遇選項的預告都由效果推導，且覆蓋資料中的每一項花費與效果', () => {
        for (const def of CITY_ENCOUNTERS) {
            for (const option of def.options) {
                const text = cityEncounterEffectPreview(option.effect);
                assert.isTrue(text.length > 0, `${def.id} 預告不可為空`);
                const effect = option.effect as CityEncounterEffect;
                if ((effect.costGold ?? 0) > 0) assert.isTrue(text.includes('黃金'), `${def.id} 應提到黃金`);
                if ((effect.costWood ?? 0) > 0) assert.isTrue(text.includes('木材'), `${def.id} 應提到木材`);
                if ((effect.costFood ?? 0) > 0) assert.isTrue(text.includes('糧草'), `${def.id} 應提到糧草`);
                if ((effect.leadStr ?? 0) > 0) assert.isTrue(text.includes('武力'), `${def.id} 應提到武力`);
                if ((effect.leadCavalryGrades ?? 0) > 0) assert.isTrue(text.includes('騎兵適性'), `${def.id} 應提到騎兵適性`);
            }
        }
    });

    suite.test('查表：有 i18n 結果時採用，查不到時退回 zh-TW 預設', () => {
        const lookup = (key: string, ...args: string[]): string => (key === 'season_chronicle.preview.costs' ? `Likely costs ${args[0]}` : key);
        assert.equals('Likely costs 黃金', cityEncounterEffectPreview({ costGold: 1 }, lookup));
        assert.isTrue(cityEncounterEffectPreview({ costWood: 1 }, (key) => (key === 'season_chronicle.preview.wood_source' ? 'WOOD-SRC' : key)).endsWith('（WOOD-SRC）'), '來源說明走 i18n 查表');
        assert.equals('大概會花黃金', cityEncounterEffectPreview({ costGold: 1 }, (key) => key));
    });

    suite.test('季報待抉擇：兩個選項各自一行預告，不再沿用手寫備註', () => {
        const state = { season: 1, trend: '天下紛擾', gossip: [], encounterId: 'BLACKSMITH' as const, encounterChoice: null, read: false };
        const view = seasonChronicleView(state, '春', null, { page: 0, archived: 0 }, { gold: 500, food: 10, wood: 80 });
        const lines = view.texts.encounterNote.split('\n');
        assert.equals('出資重鑄：大概會花黃金、木材，主將武力會增加（木材可從打勝仗的戰利品拿到）', lines[0]);
        assert.equals('打發離去：沒有花費，也沒有明顯變化', lines[1]);
        assert.isTrue(lines[2].includes('木材 80'), '仍列出持有量');
    });

    return suite;
}
