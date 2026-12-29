import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fillI18nArgs } from '../assets/scripts/core/systems/I18nSystem';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import {
    archiveYearEndHonorRecord,
    migrateHonorWallSaveSlice,
    updateSeasonHonorSnapshot,
} from '../assets/scripts/core/systems/HonorWallModel';
import { HonorWallCollectionController } from '../assets/scripts/ui/core/HonorWallCollectionController';
import { TestSuite } from './TestRunner';

export function createHonorWallCollectionControllerSuite(): TestSuite {
    const suite = new TestSuite('HonorWallCollectionController');
    suite.test('HonorWallCollectionController：規格斷言（原頂層 assert 全數保留）', () => {
        const mockT = (key: string, ...args: string[]): string => `${key}:${args.join(',')}`;

        // 1. 首年開局空歷史時，依然有「今年進行中」置頂預覽卡片，且 emptyNotice 顯示提示
        const ctrl = new HonorWallCollectionController();
        const initSlice = migrateHonorWallSaveSlice(null);
        ctrl.open(initSlice, 1, (id) => `徽章(${id})`);

        const emptyView = ctrl.getView(mockT);
        assert.equal(emptyView.open, true);
        assert.equal(emptyView.actives.yearCard0, true);
        assert.equal(emptyView.actives.emptyNotice, true);
        assert.equal(emptyView.progress.recordedYears, 0);
        assert.equal(emptyView.selectedYear, 1);

        // 2. 第 1 年每季快照 + 年末結算後，正式歸檔並更新獎勵徽章計數
        const q3 = updateSeasonHonorSnapshot(initSlice, {
            year: 1,
            playerRank: 2,
            playerScore: 1080,
            topThree: [],
            badgeUnlocked: null,
            speechSummaryKey: '',
        });
        const y1Done = archiveYearEndHonorRecord(q3, {
            year: 1,
            playerRank: 1,
            playerScore: 1450,
            topThree: [
                { rank: 1, familyName: '主公府', leaderGeneralId: 'zhao-yun', score: 1450, isPlayer: true },
                { rank: 2, familyName: '荀氏', leaderGeneralId: 'xun-yu', score: 1320, isPlayer: false },
                { rank: 3, familyName: '張氏', leaderGeneralId: 'zhang-zhao', score: 1180, isPlayer: false },
            ],
            badgeUnlocked: 'three_peat_famous_house',
            speechSummaryKey: 'ui.ceremony.speech.1',
        });

        ctrl.open(y1Done, 2, (id) => `徽章[${id}]`);
        ctrl.selectYear(1);
        const y1View = ctrl.getView(mockT);
        assert.equal(y1View.actives.emptyNotice, false);
        assert.equal(y1View.progress.recordedYears, 1);
        assert.equal(y1View.progress.unlockedBadges, 1);
        assert.equal(y1View.actives.badgeLabel, true);
        assert.equal(y1View.texts.badgeLabel.includes('徽章[three_peat_famous_house]'), true);

        console.log('HonorWallCollectionController.test.ts passed');
    });
    suite.test('PROG-2-12413：四語系的文字都要代入數字，不能露出 {year} 這類變數名', () => {
        const slice = archiveYearEndHonorRecord(migrateHonorWallSaveSlice(null), {
            year: 1,
            playerRank: 3,
            playerScore: 1450,
            topThree: [],
            badgeUnlocked: 'three_peat_famous_house',
            speechSummaryKey: 'ui.ceremony.speech.1',
        });
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = JSON.parse(readFileSync(join(__dirname, `../assets/resources/i18n/${locale}.json`), 'utf8')) as Record<string, string>;
            const t = (key: string, ...args: string[]): string => fillI18nArgs(table[key] ?? key, args);
            const ctrl = new HonorWallCollectionController();
            ctrl.open(slice, 2, () => '三連冠');
            ctrl.selectYear(1);
            const texts = ctrl.getView(t).texts;
            for (const name of Object.keys(texts)) assert.equal(/\{\w+\}/.test(texts[name]), false, `${locale} ${name}: ${texts[name]}`);
            assert.equal(texts.detailHeader.includes('1450'), true);
            assert.equal(texts.badgeLabel.includes('三連冠'), true);
        }
    });
    suite.test('5433 第 2、3 點：預覽年詳情不重複年卡文字；無前三名時不露出單一「-」', () => {
        const mockT = (key: string, ...args: string[]): string => `${key}:${args.join(',')}`;

        // 第 2 點：首年預覽卡同時出現在詳情標頭與年卡，只留年卡那一處
        const ctrl = new HonorWallCollectionController();
        ctrl.open(migrateHonorWallSaveSlice(null), 1, (id) => id);
        const previewView = ctrl.getView(mockT);
        assert.equal(previewView.actives.yearCard0, true);
        assert.equal(previewView.texts.detailHeader, '');
        assert.notEqual(previewView.texts.detailHeader, previewView.texts.yearCard0Label);

        // 第 3 點：已歸檔但沒有前三名資料時，不回單一「-」
        const archived = archiveYearEndHonorRecord(migrateHonorWallSaveSlice(null), {
            year: 1,
            playerRank: 3,
            playerScore: 900,
            topThree: [],
            badgeUnlocked: null,
            speechSummaryKey: '',
        });
        const noTop = new HonorWallCollectionController();
        noTop.open(archived, 2, (id) => id);
        noTop.selectYear(1);
        // 已結算舊年份無前三名：改顯示 top_three_none（經 services().i18n.tr，缺譯不露鍵名）；此處換掉 i18n，跑完還原
        const loader = services() as any;
        const oldI18n = Object.getOwnPropertyDescriptor(loader, 'i18n');
        Object.defineProperty(loader, 'i18n', { configurable: true, get: () => ({ tr: (key: string) => `[tr]${key}` }) });
        try {
            assert.notEqual(noTop.getView(mockT).texts.topThreeBody, '-');
            assert.equal(noTop.getView(mockT).texts.topThreeBody, '[tr]ui.honor_wall.top_three_none');
        } finally {
            if (oldI18n) Object.defineProperty(loader, 'i18n', oldI18n);
            else Reflect.deleteProperty(loader, 'i18n');
        }
    });
    suite.test('5433 前三名空值文案：進行中的預覽年用 top_three_empty，已結算年用 top_three_none', () => {
        const mockT = (key: string, ...args: string[]): string => `${key}:${args.join(',')}`;
        const loader = services() as any;
        const oldI18n = Object.getOwnPropertyDescriptor(loader, 'i18n');
        Object.defineProperty(loader, 'i18n', { configurable: true, get: () => ({ tr: (key: string) => `[tr]${key}` }) });
        try {
            // 進行中的預覽年（首年開局，無任何歸檔）→ top_three_empty
            const previewCtrl = new HonorWallCollectionController();
            previewCtrl.open(migrateHonorWallSaveSlice(null), 1, (id) => id);
            assert.equal(previewCtrl.getView(mockT).texts.topThreeBody, '[tr]ui.honor_wall.top_three_empty');

            // 已結算舊年份（非預覽、無前三名）→ top_three_none
            const settled = archiveYearEndHonorRecord(migrateHonorWallSaveSlice(null), {
                year: 1,
                playerRank: 2,
                playerScore: 500,
                topThree: [],
                badgeUnlocked: null,
                speechSummaryKey: '',
            });
            const settledCtrl = new HonorWallCollectionController();
            settledCtrl.open(settled, 2, (id) => id);
            settledCtrl.selectYear(1);
            assert.equal(settledCtrl.getView(mockT).texts.topThreeBody, '[tr]ui.honor_wall.top_three_none');
        } finally {
            if (oldI18n) Object.defineProperty(loader, 'i18n', oldI18n);
            else Reflect.deleteProperty(loader, 'i18n');
        }
    });
    return suite;
}
