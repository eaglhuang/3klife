/**
 * AcademyHelpButton — 共用「？說明鈕」純邏輯（PROG-2-12589 卡 A）
 *
 * Unity 對照：EditMode Test 驗證說明鈕的 Presenter 產出與開關狀態。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_HELP_BUTTON_LABEL,
    ACADEMY_HELP_ENTRIES,
    ACADEMY_HELP_IDS,
    academyHelpModel,
    toggleAcademyHelp,
} from '../assets/scripts/ui/core/AcademyHelpButton';
import { stageModel } from '../assets/scripts/ui/core/AcademyStageView';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const ROOT = path.resolve(__dirname, '..');
/** 說明鍵分別由各卡的請求檔申請：stage／outing 在 12589，季事件說明在 12595（卡 B） */
const REQUEST_FILES = [
    path.join(ROOT, 'i18n-requests', 'PROG-2-12589.json'),
    path.join(ROOT, 'i18n-requests', 'PROG-2-12595.json'),
    // 修業頁右上「？」說明（session）：PROG-2-12624
    path.join(ROOT, 'i18n-requests', 'PROG-2-12624.json'),
];
const HELP_SOURCE = path.join(ROOT, 'assets', 'scripts', 'ui', 'core', 'AcademyHelpButton.ts');

/** 語系未載入時 lookup 原樣回傳鍵名 */
const identity = (key: string): string => key;

/** 測試用假語系：有鍵就回譯文，沒有就回鍵名 */
const fakeLookup = (key: string): string => {
    const table: Record<string, string> = {
        'ui.academy.help.stage.title': 'TITLE_STAGE',
        'ui.academy.help.stage.body': 'BODY {0} {1}',
    };
    return table[key] ?? key;
};

function loadRequestKeys(): string[] {
    return REQUEST_FILES.flatMap((file) => {
        const doc = JSON.parse(fs.readFileSync(file, 'utf8')) as { requests: { key: string; zhTW: string }[] };
        return doc.requests.map((r) => r.key);
    });
}

/** 最小快照：stageModel 只讀到的欄位，其餘用空值填滿 */
function minimalSnapshot(): AcademyStateSnapshot {
    return {
        childId: 'child-test',
        currentTurn: 1,
        mood: 50,
        stats: { str: 10, lea: 10, int: 10, pol: 10, cha: 10 },
        chronicles: [],
        pendingInterrupt: null,
        midtermMissed: false,
        lastTrainMentorEffect: null,
    } as unknown as AcademyStateSnapshot;
}

export function createAcademyHelpButtonSuite(): TestSuite {
    const suite = new TestSuite('AcademyHelpButton');

    suite.test('每個說明項目都有標題鍵與內文鍵，且鍵名符合 ui.academy.help.<id>.*', () => {
        for (const id of ACADEMY_HELP_IDS) {
            const entry = ACADEMY_HELP_ENTRIES[id];
            assert.equals(id, entry.id);
            assert.equals(`ui.academy.help.${id}.title`, entry.titleKey);
            assert.equals(`ui.academy.help.${id}.body`, entry.bodyKey);
        }
    });

    suite.test('說明文字鍵都已列在各卡的 i18n-requests 請求檔（12589／12595；禁止直接改 locale）', () => {
        const requested = loadRequestKeys();
        for (const id of ACADEMY_HELP_IDS) {
            const entry = ACADEMY_HELP_ENTRIES[id];
            assert.isTrue(requested.indexOf(entry.titleKey) >= 0, `missing request ${entry.titleKey}`);
            assert.isTrue(requested.indexOf(entry.bodyKey) >= 0, `missing request ${entry.bodyKey}`);
        }
    });

    suite.test('說明模型：按鈕符號為 ?，預設收起時仍帶出文字', () => {
        const model = academyHelpModel('stage', fakeLookup, false);
        assert.equals('?', ACADEMY_HELP_BUTTON_LABEL);
        assert.equals('?', model.buttonLabel);
        assert.isFalse(model.open);
        assert.equals('TITLE_STAGE', model.title);
    });

    suite.test('說明內文的佔位符由呼叫端帶入', () => {
        const model = academyHelpModel('stage', fakeLookup, true, 3, 7);
        assert.isTrue(model.open);
        assert.equals('BODY 3 7', model.body);
    });

    suite.test('語系查無時退回鍵名，不會得到空字串', () => {
        const model = academyHelpModel('outing', identity, false);
        assert.equals('ui.academy.help.outing.title', model.title);
        assert.equals('ui.academy.help.outing.body', model.body);
    });

    suite.test('toggle：沒開→開；開著同一個→收；開著別的→切換', () => {
        assert.equals('stage', toggleAcademyHelp(null, 'stage'));
        assert.equals(null, toggleAcademyHelp('stage', 'stage'));
        assert.equals('outing', toggleAcademyHelp('stage', 'outing'));
        assert.equals('stage', toggleAcademyHelp('outing', 'stage'));
    });

    suite.test('說明模組原始碼不含寫死的中文（文字一律走 i18n）', () => {
        const source = fs.readFileSync(HELP_SOURCE, 'utf8');
        assert.isFalse(/[\u4e00-\u9fff]/.test(source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')), 'hard-coded CJK found outside comments');
    });

    suite.test('主畫面 VM 帶出 help 面板：預設收起，helpOpen=stage 時展開', () => {
        const closed = stageModel({ snapshot: minimalSnapshot(), cards: [], selected: null, mode: 'idle' }, identity);
        assert.equals('stage', closed.help.id);
        assert.isFalse(closed.help.open);
        const opened = stageModel({ snapshot: minimalSnapshot(), cards: [], selected: null, mode: 'idle', helpOpen: 'stage' }, identity);
        assert.isTrue(opened.help.open);
    });

    return suite;
}
