import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    buildAcademyWhimsyCollectionDef,
    planWhimsyUnlockWrites,
} from '../assets/scripts/shared/collection/AcademyWhimsyCollection';
import {
    EMPTY_COLLECTION_STATE,
    type CollectionStateV1,
} from '../assets/scripts/shared/collection/CollectionRules';
import {
    ACADEMY_WHIMSY_PAGE_SIZE,
    AcademyWhimsyCollectionListController,
} from '../assets/scripts/ui/core/AcademyWhimsyCollectionListController';
import { TestSuite } from './TestRunner';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');
const I18N_DIR = path.join(__dirname, '..', 'assets', 'resources', 'i18n');

interface WhimsyConfigSample {
    collectionId: string;
    categories: Record<string, string>;
    entries: { id: string; category: string; paper: string; adult: string }[];
}

const CONFIG: WhimsyConfigSample = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, 'academy-whimsy-config.json'), 'utf8'),
);

const DEF = buildAcademyWhimsyCollectionDef(CONFIG.collectionId, CONFIG.entries);

const mockT = (key: string, ...args: string[]): string => `${key}:${args.join(',')}`;

export function createAcademyWhimsyCollectionSuite(): TestSuite {
    const suite = new TestSuite('AcademyWhimsyCollection');

    suite.test('buildAcademyWhimsyCollectionDef：童言圖鑑走 COL perGeneral，條目與設定檔一致、無階梯', () => {
        assert.equal(DEF.collectionId, 'collection.childWhimsy');
        assert.equal(DEF.scope, 'perGeneral');
        assert.equal(DEF.entries.length, 15);
        assert.deepEqual(DEF.entries.map((e) => e.entryId), CONFIG.entries.map((e) => e.id));
        assert.ok(DEF.entries.every((e) => e.rarity === 'common'));
        assert.deepEqual(DEF.tiers, []);
    });

    suite.test('planWhimsyUnlockWrites：怪答案出現時，回傳每位擁有者要寫入的解鎖項', () => {
        const writes = planWhimsyUnlockWrites(EMPTY_COLLECTION_STATE, DEF, 'whm_obj_01', ['parent-1', 'teacher-a']);
        assert.deepEqual(writes, [
            { collectionId: 'collection.childWhimsy', subject: 'parent-1', entryId: 'whm_obj_01' },
            { collectionId: 'collection.childWhimsy', subject: 'teacher-a', entryId: 'whm_obj_01' },
        ]);
    });

    suite.test('planWhimsyUnlockWrites：擁有者去重、略過空值，已解鎖者不再寫入（冪等）', () => {
        const state: CollectionStateV1 = {
            unlocked: { 'collection.childWhimsy@teacher-a': ['whm_amb_02', 'whm_obj_01'] },
            claimed: {},
        };
        const writes = planWhimsyUnlockWrites(state, DEF, 'whm_obj_01', ['parent-1', '', 'teacher-a', 'parent-1']);
        assert.deepEqual(writes, [
            { collectionId: 'collection.childWhimsy', subject: 'parent-1', entryId: 'whm_obj_01' },
        ]);
    });

    suite.test('planWhimsyUnlockWrites：不在圖鑑內的條目不產生寫入', () => {
        assert.deepEqual(planWhimsyUnlockWrites(EMPTY_COLLECTION_STATE, DEF, 'no_such_entry', ['parent-1']), []);
    });

    suite.test('AcademyWhimsyCollectionListController：未解鎖顯示問號，已解鎖顯示題目，分頁只載一頁', () => {
        const state: CollectionStateV1 = {
            unlocked: { 'collection.childWhimsy@parent-1': ['whm_obj_02'] },
            claimed: {},
        };
        const ctrl = new AcademyWhimsyCollectionListController();
        ctrl.open(DEF, state, 'parent-1', CONFIG.entries);
        const view = ctrl.getView(mockT);

        assert.equal(ACADEMY_WHIMSY_PAGE_SIZE, 6);
        assert.equal(view.pageCount, 3);
        assert.equal(view.page, 0);
        assert.equal(view.rows.length, 6);
        assert.equal(view.progressText, 'ui.academy_whimsy.progress:1,15');

        const unlockedRow = view.rows.find((r) => r.entryId === 'whm_obj_02');
        assert.ok(unlockedRow);
        assert.equal(unlockedRow.unlocked, true);
        assert.equal(unlockedRow.text, CONFIG.entries.find((e) => e.id === 'whm_obj_02')?.paper);

        const lockedRow = view.rows.find((r) => r.entryId === 'whm_obj_01');
        assert.ok(lockedRow);
        assert.equal(lockedRow.unlocked, false);
        assert.equal(lockedRow.text, 'ui.academy_whimsy.locked:');
        assert.equal(lockedRow.categoryLabel, 'ui.academy_whimsy.category.object:');

        ctrl.setPage(2);
        const last = ctrl.getView(mockT);
        assert.equal(last.page, 2);
        assert.equal(last.rows.length, 3);
        ctrl.setPage(99);
        assert.equal(ctrl.getView(mockT).page, 2);
    });

    suite.test('AcademyWhimsyCollectionListController：未開啟時不輸出清單', () => {
        const ctrl = new AcademyWhimsyCollectionListController();
        const view = ctrl.getView(mockT);
        assert.equal(view.open, false);
        assert.equal(view.rows.length, 0);
    });

    suite.test('i18n：學府童言文案四語系都有，且鍵值相同', () => {
        const keys = [
            'ui.academy_whimsy.title',
            'ui.academy_whimsy.locked',
            'ui.academy_whimsy.progress',
            'ui.academy_whimsy.page',
            'ui.academy_whimsy.category.object',
            'ui.academy_whimsy.category.ambition',
            'ui.academy_whimsy.category.math',
        ];
        const index = JSON.parse(fs.readFileSync(path.join(I18N_DIR, 'parts', 'index.json'), 'utf8')) as { parts: string[] };
        assert.ok(index.parts.includes('WHIMSY'), 'parts/index.json 需登記 WHIMSY 分檔');
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const file = `WHIMSY.${lang}.json`;
            const dict = JSON.parse(fs.readFileSync(path.join(I18N_DIR, 'parts', file), 'utf8')) as Record<string, string>;
            for (const key of keys) {
                assert.equal(typeof dict[key], 'string', `${file} 缺 ${key}`);
                assert.ok(dict[key].length > 0, `${file} ${key} 不可為空`);
            }
        }
    });

    return suite;
}
