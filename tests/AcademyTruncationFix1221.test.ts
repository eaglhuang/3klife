/**
 * AcademyTruncationFix1221.test.ts — 學府截字與排隊修正（12/21 實測，PROG-2-12606 後續）
 *
 * 涵蓋：
 * 1. 橫屏事件／終考選項一列放不下時改每項一列（戰法名稱不截成「…」）
 * 2. 橫屏面板標題（如「名士品評異議」）最多兩行換行，不截字
 * 3. 橫屏夏訓方針選單的說明行先縮字級，整句放進一行（四方案不截）
 * 4. 校內事件在結算面板（settling）未關閉前不出現，確認結算後才開（事件排隊）
 */
import { assert, TestSuite } from './TestRunner';
import { academySessionScreen, fitOneLineSize } from '../assets/scripts/ui/coreux/AcademySessionLayout';
import type { AcademySessionPageView } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import type { UxItem, UxButton, UxText } from '../assets/scripts/ui/coreux/UxDraw';
import { uxTextWidth } from '../assets/scripts/ui/coreux/UxDraw';
import { sessionView } from '../assets/scripts/ui/core/AcademyFlowView';
import {
    AcademyAdmission,
    createAcademySnapshot,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId, AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

const STATS = { str: 30, lea: 40, int: 50, pol: 45, cha: 35 };
const ADMISSION: AcademyAdmission = {
    worldSeed: 'world-truncation-1221',
    clanUuid: 'clan-truncation',
    childId: 'child-truncation',
    academyId: AcademyId.YINGCHUAN,
    admissionTurn: 48,
    initialStats: { ...STATS },
    controlMode: AcademyControlMode.MANUAL,
    childAge: 16,
};

/** 最小可用的修業頁 view：只填 sessionFull 會讀的欄位，其餘用空值 */
function pageView(extra: Record<string, unknown>): AcademySessionPageView {
    const weeks = [1, 2, 3, 4].map((n) => ({ label: `第 ${n} 週`, stateLabel: n === 1 ? '修習中' : '未到', state: n === 1 ? 'current' : 'todo' }));
    const base = {
        title: '潁川學府 第一季',
        weeks,
        speakerLabel: '教官',
        dialogue: '今日的課程要看你自己怎麼選。',
        rest: { label: '休息', enabled: true },
        train: { label: '修習', enabled: true },
        leave: { label: '暫離', enabled: true },
        extra: {
            energyLine: '精力 80／100', hintLine: '', notice: '',
            entries: [], shopEntry: { visible: false, label: '技能提示', enabled: false, action: 'shop' },
            courses: [], guide: '', shop: null, menu: null, panel: null,
            ...extra,
        },
    };
    return base as unknown as AcademySessionPageView;
}

function buttonsNamed(items: readonly UxItem[], prefix: string): UxButton[] {
    return items.filter((i): i is UxButton => i.k === 'button' && i.name.startsWith(prefix));
}

function textsWith(items: readonly UxItem[], text: string): UxText[] {
    return items.filter((i): i is UxText => i.k === 'text' && i.text === text);
}

export function createAcademyTruncationFix1221Suite(): TestSuite {
    const suite = new TestSuite('AcademyTruncationFix1221 (學府截字與事件排隊 12/21)');

    suite.test('fitOneLineSize：放得下維持原字級，放不下縮字且不低於下限', () => {
        const short = '短句';
        assert.equals(29, fitOneLineSize(short, 500, 29, 20));
        const long = '智、政為主，適合謀士、內政路線，主修智 ×1.5、政 ×1.5、其餘 ×0.8';
        const size = fitOneLineSize(long, 400, 29, 20);
        assert.isTrue(size < 29 && size >= 20, `應縮字，實得 ${size}`);
        assert.isTrue(uxTextWidth(long, size) <= 400 || size === 20, '縮後應放進寬度（或已到下限）');
        assert.equals(20, fitOneLineSize(long.repeat(10), 50, 29, 20), '到下限就停，不低於下限');
    });

    suite.test('橫屏：一列放不下的終考／事件選項改每項一列，戰法名稱不截成「…」', () => {
        const longLabel = '借用潁川名士的戰法「奇正相生」再加一段說明';
        const view = pageView({
            panel: {
                title: '終考：王佐之策', body: '請選一項',
                buttons: [
                    { action: 'eventA', label: longLabel, enabled: true },
                    { action: 'eventB', label: '保守應對', enabled: true },
                ],
            },
        });
        const screen = academySessionScreen(1920, 1080, view);
        const opts = buttonsNamed(screen.items, 'SessionPanel');
        assert.equals(2, opts.length);
        for (const b of opts) assert.notContains(b.label ?? '', '…', `選項不應被截字：${b.label}`);
        assert.isTrue(opts[0].y !== opts[1].y, '長選項應改為每項一列（上下排列）');
        for (const b of opts) assert.isTrue(b.x + b.w <= 1920.5 && b.y + b.h <= 1080.5, '選項在畫面內');
    });

    suite.test('橫屏：面板標題（名士品評異議）換行顯示，不截字', () => {
        const title = '名士品評異議：眾人對今年的榜首各執一詞，你要替誰說話？';
        const view = pageView({
            panel: { title, body: '', buttons: [{ action: 'eventA', label: '附和榜首', enabled: true }] },
        });
        const screen = academySessionScreen(1920, 1080, view);
        const hits = textsWith(screen.items, title);
        assert.equals(1, hits.length, '標題應整句出現一次');
        assert.isTrue(hits[0].wrap === true, '標題要能換行');
        assert.isTrue(hits[0].h > 0, '標題要有高度');
    });

    suite.test('橫屏：夏訓方針選單說明行縮字放進一行，不截成「…」', () => {
        const view = pageView({
            menu: {
                title: '夏訓方針', lines: [],
                rows: [{
                    action: 'pick:WEN', title: '文院', desc: '智、政為主，適合謀士、內政路線',
                    effect: '主修智 ×1.5、政 ×1.5、其餘 ×0.8；外出事件 0 次', reason: '', enabled: true,
                }],
                close: { action: 'close', label: '返回', enabled: true },
            },
        });
        const screen = academySessionScreen(1920, 1080, view);
        const rows = buttonsNamed(screen.items, 'SessionMenuRow');
        assert.equals(1, rows.length);
        const row = rows[0];
        assert.notContains(row.sub ?? '', '…', '說明行不應被截');
        const subSize = row.subSize ?? 29;
        assert.isTrue(subSize <= 29, '說明字級不放大');
        assert.isTrue(uxTextWidth(row.sub ?? '', subSize) <= row.w - 16 + 0.5, '說明整句放進按鈕寬度內');
    });

    suite.test('事件排隊：結算面板未關閉（settling）時校內事件不蓋上來，確認後（interrupt）才出現', () => {
        const pending: AcademyStateSnapshot = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION, YINGCHUAN_GIMMICK)));
        pending.currentTurn = 7;
        pending.pendingInterrupt = 'SCHOOL_EVENT';
        pending.schoolEventPending = 'school_rnd_01';
        pending.interruptOptions = ['try_lift', 'ask_form'];

        const settling = sessionView({ snapshot: pending, childName: '少主', mode: 'settling', settle: null, notice: '', pickedCards: [] });
        assert.isFalse(settling.actives.btnAcEventA === true, '結算中不應開事件 A 鈕');
        assert.isFalse(settling.actives.btnAcEventB === true, '結算中不應開事件 B 鈕');
        assert.notEquals('演武場借槍', settling.texts.acGimmickTitle, '結算中不應把校內事件標題放進 A／B 區');

        const after = sessionView({ snapshot: pending, childName: '少主', mode: 'interrupt', settle: null, notice: '', pickedCards: [] });
        assert.equals('演武場借槍', after.texts.acGimmickTitle, '確認結算後事件要出現');
        assert.isTrue(after.actives.btnAcEventA === true && after.actives.btnAcEventB === true);
    });

    return suite;
}
