/**
 * TallyIdAliasMigration — 虎符舊 id 別名遷移測試（PROG-2-10864）
 *
 * 孫尚香梟姬符 id 由 tiger-tally-jiao-ji 統一為 tiger-tally-xiao-ji-fu；舊存檔的 deck、tallyCards、
 * inventoryRecords 要在讀檔時換成新 id，且重跑結果不變。
 */
import { migrateTallyTemplateAliases, resolveTallyTemplateId } from '../assets/scripts/core/storage/TallyIdAliasMigration';
import { migratePlayerSaveRaw } from '../assets/scripts/core/storage/PlayerSaveMigrations';
import { normalizeDeck, PLAYER_DECK_MAX_SIZE } from '../assets/scripts/core/services/PlayerDeckRules';
import { TestSuite, assert } from './TestRunner';

function legacyTallySave(): Record<string, unknown> {
    return {
        schemaVersion: 1,
        saveVersion: '1.1.0',
        deck: ['tiger-tally-jiao-ji', 'tiger-tally-bai-ma'],
        tallyCards: {
            'uid-1': {
                uid: 'uid-1',
                templateId: 'tiger-tally-jiao-ji',
                sourceGeneralUid: 'sun_shang_xiang',
                quality: 'SR',
                score: 10,
                source: 'reward',
                producedSeason: 1,
            },
            'uid-2': { uid: 'uid-2', templateId: 'tiger-tally-bai-ma', sourceGeneralUid: 'g2', quality: 'R', score: 1, source: 'death', producedSeason: 2 },
        },
        inventoryRecords: [
            {
                Inventory_ID: 'uid-1',
                Item_Type: 'TALLY',
                Attributes: { Source_Template_ID: 'tiger-tally-jiao-ji', Star: 1 },
            },
        ],
    };
}

export function createTallyIdAliasMigrationSuite(): TestSuite {
    const suite = new TestSuite('TallyIdAliasMigration (虎符舊 id 別名 PROG-2-10864)');

    suite.test('舊存檔：deck、tallyCards.templateId、inventoryRecords Source_Template_ID 皆換成新 id', () => {
        const migrated = migrateTallyTemplateAliases(legacyTallySave());
        assert.equals(JSON.stringify(migrated.deck), JSON.stringify(['tiger-tally-xiao-ji-fu', 'tiger-tally-bai-ma']), 'deck 應換新 id 且保留順序');
        const cards = migrated.tallyCards as Record<string, { templateId: string }>;
        assert.equals(cards['uid-1'].templateId, 'tiger-tally-xiao-ji-fu', 'tallyCards 舊 id 應換新');
        assert.equals(cards['uid-2'].templateId, 'tiger-tally-bai-ma', '非舊 id 不得被改動');
        const records = migrated.inventoryRecords as Array<{ Attributes: { Source_Template_ID: string; Star: number } }>;
        assert.equals(records[0].Attributes.Source_Template_ID, 'tiger-tally-xiao-ji-fu', 'inventoryRecords 舊 id 應換新');
        assert.equals(records[0].Attributes.Star, 1, '同物件其他欄位保留');
    });

    suite.test('已是新 id 的存檔不變（回傳同一參考，不重新配置）', () => {
        const save = legacyTallySave();
        save.deck = ['tiger-tally-xiao-ji-fu'];
        (save.tallyCards as Record<string, { templateId: string }>)['uid-1'].templateId = 'tiger-tally-xiao-ji-fu';
        save.inventoryRecords = [{ Attributes: { Source_Template_ID: 'tiger-tally-xiao-ji-fu' } }];
        const migrated = migrateTallyTemplateAliases(save);
        assert.isTrue(migrated.deck === save.deck, '無舊 id 時 deck 應為同一參考');
        assert.isTrue(migrated.tallyCards === save.tallyCards, '無舊 id 時 tallyCards 應為同一參考');
        assert.isTrue(migrated.inventoryRecords === save.inventoryRecords, '無舊 id 時 inventoryRecords 應為同一參考');
        assert.equals(JSON.stringify(migrated), JSON.stringify(save), '內容不變');
    });

    suite.test('重複遷移冪等：第二次結果與第一次相同', () => {
        const once = migrateTallyTemplateAliases(legacyTallySave());
        const twice = migrateTallyTemplateAliases(once);
        assert.equals(JSON.stringify(twice), JSON.stringify(once), '重跑應冪等');
    });

    suite.test('deck 同時含舊 id 與新 id 時遷移後去重，保留第一個出現的位置', () => {
        const save = legacyTallySave();
        save.deck = ['tiger-tally-jiao-ji', 'tiger-tally-bai-ma', 'tiger-tally-xiao-ji-fu'];
        const migrated = migrateTallyTemplateAliases(save);
        assert.equals(JSON.stringify(migrated.deck), JSON.stringify(['tiger-tally-xiao-ji-fu', 'tiger-tally-bai-ma']), '舊新並存應只剩一個新 id');
    });

    suite.test('滿 4 格卡組舊新並存去重後仍 ≤ 上限，且與 normalizeDeck 讀檔規則一致（不被截斷、不補空）', () => {
        const save = legacyTallySave();
        save.deck = ['tiger-tally-jiao-ji', 'tiger-tally-xiao-ji-fu', 'tiger-tally-bai-ma', 'tiger-tally-du-du'];
        const migrated = migrateTallyTemplateAliases(save);
        const deck = migrated.deck as string[];
        assert.equals(3, deck.length, '舊新並存應去重為 3 格');
        assert.isTrue(deck.length <= PLAYER_DECK_MAX_SIZE, '去重後不得超過卡組上限');
        assert.equals(JSON.stringify(deck), JSON.stringify(['tiger-tally-xiao-ji-fu', 'tiger-tally-bai-ma', 'tiger-tally-du-du']), '保留第一次出現的順序');
        assert.equals(JSON.stringify(normalizeDeck(deck)), JSON.stringify(deck), '讀檔 normalizeDeck 不應再改動遷移結果');
    });

    suite.test('resolveTallyTemplateId：舊 id 換新、新 id 與未知 id 原樣、原型鍵不誤判', () => {
        assert.equals(resolveTallyTemplateId('tiger-tally-jiao-ji'), 'tiger-tally-xiao-ji-fu');
        assert.equals(resolveTallyTemplateId('tiger-tally-xiao-ji-fu'), 'tiger-tally-xiao-ji-fu');
        assert.equals(resolveTallyTemplateId('unknown-id'), 'unknown-id');
        assert.equals(resolveTallyTemplateId('constructor'), 'constructor', 'Object 原型鍵不得被當成別名');
    });

    suite.test('經 migratePlayerSaveRaw 讀檔：版號 1.1.0 的舊 id 存檔仍會被換新（不靠版號步驟）', () => {
        const migrated = migratePlayerSaveRaw(legacyTallySave());
        assert.equals(JSON.stringify(migrated.deck), JSON.stringify(['tiger-tally-xiao-ji-fu', 'tiger-tally-bai-ma']));
        const again = migratePlayerSaveRaw(migrated);
        assert.equals(JSON.stringify(again), JSON.stringify(migrated), 'migratePlayerSaveRaw 重跑應冪等');
    });

    return suite;
}
