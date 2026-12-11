/**
 * AcademyHomeView.test.ts — 修業主畫面羊皮紙版（PROG-2-11370 施工卡 B＋C）
 *
 * 1. academyHomeView 產出的每個 key 都在 academy-session-main.json 的節點 id 裡
 * 2. 版面用到的 skinSlot／styleSlot 都在 academy-parchment-default skin 裡
 * 3. 本檔 zh-TW 預設的 ui.academy.ux.* 鍵四語系都有，佔位符個數一致
 * 4. 回合進度條比例、結算時下一回合鈕字
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { ACADEMY_HOME_FALLBACK_ZH_TW, academyHomeView } from '../assets/scripts/ui/core/AcademyHomeView';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const ROOT = path.resolve(__dirname, '..');
const readJson = <T>(rel: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) as T;

interface LayoutNode { id?: string; skinSlot?: string; styleSlot?: string; children?: LayoutNode[] }

function walk(node: LayoutNode, visit: (n: LayoutNode) => void): void {
    visit(node);
    for (const c of node.children ?? []) walk(c, visit);
}

const snap = { energy: 60, energyMax: 100, childAge: 16, currentTurn: 9, stats: {} } as unknown as AcademyStateSnapshot;
const input = (mode: 'idle' | 'settling') => ({
    snapshot: snap, childName: '趙統', academyId: AcademyId.YINGCHUAN, turnShown: 9, mode,
    moodLabels: { EXCELLENT: '絕佳', GOOD: '良好', NORMAL: '普通', LOW: '低落' },
});

export function createAcademyHomeViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyHomeView (學府主畫面羊皮紙版 PROG-2-11370)');
    const layout = readJson<{ root: LayoutNode }>('assets/resources/ui-spec/layouts/academy-session-main.json');
    const ids = new Set<string>();
    const slots: string[] = [];
    walk(layout.root, (n) => {
        if (n.id) ids.add(n.id);
        if (n.skinSlot) slots.push(n.skinSlot);
        if (n.styleSlot) slots.push(n.styleSlot);
    });

    suite.test('home view 的文字與進度條 key 都在版面節點 id 裡', () => {
        const view = academyHomeView(input('settling'), (k) => k);
        const missing = [...Object.keys(view.texts), ...Object.keys(view.fills)].filter((k) => !ids.has(k));
        assert.equals('', missing.join(','));
    });

    suite.test('版面用到的槽名都在羊皮紙 skin 裡；畫面指向該 skin', () => {
        const skin = readJson<{ slots: Record<string, unknown> }>('assets/resources/ui-spec/skins/academy-parchment-default.json');
        const missing = slots.filter((s) => !(s in skin.slots));
        assert.equals('', [...new Set(missing)].join(','));
        const screen = readJson<{ skin: string }>('assets/resources/ui-spec/screens/academy-session-screen.json');
        assert.equals('academy-parchment-default', screen.skin);
    });

    suite.test('主畫面五課程卡、休息、下一回合與頂列鈕都在版面裡；外出鈕不放', () => {
        for (const id of ['btnAcTrain_str', 'btnAcTrain_lea', 'btnAcTrain_int', 'btnAcTrain_pol', 'btnAcTrain_cha', 'btnAcRest',
            'btnAcConfirm', 'btnAcLeave', 'btnAcMode', 'acRadarBox', 'acGoalBox', 'acPortraitBox', 'acMoodBox', 'acStageHint']) {
            assert.isTrue(ids.has(id), `缺 ${id}`);
        }
        assert.isFalse(ids.has('btnAcOut'));
    });

    suite.test('回合進度條＝回合/36；結算中按鈕字為下一回合，閒置時不覆寫', () => {
        const settling = academyHomeView(input('settling'), (k) => k);
        assert.equals(9 / 36, settling.fills.acTurnFill);
        assert.equals('下一回合', settling.texts.acConfirmLabel);
        assert.equals('精力 60 / 100', settling.texts.acSessEnergy);
        assert.equals('16 歲 ・ 學府學子', settling.texts.acStudentAge);
        assert.isTrue(academyHomeView(input('idle'), (k) => k).texts.acConfirmLabel === undefined);
    });

    suite.test('語系：zh-TW 預設鍵四語系都有，佔位符個數一致', () => {
        const problems: string[] = [];
        const holders = (s: string): number => (s.match(/\{\d+\}/g) ?? []).length;
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const bundle = readJson<Record<string, string>>(`assets/resources/i18n/${lang}.json`);
            for (const [key, zh] of Object.entries(ACADEMY_HOME_FALLBACK_ZH_TW)) {
                if (typeof bundle[key] !== 'string' || bundle[key] === '') problems.push(`${lang}缺${key}`);
                else if (holders(bundle[key]) !== holders(zh)) problems.push(`${lang}佔位符${key}`);
            }
        }
        assert.equals('', problems.join(';'));
    });

    return suite;
}
