/**
 * 學府課程卡（UIUX 三點，2026-12-26）：直拿是五張直式卡；橫拿照分鏡是右下五顆訓練圓鈕（版面另測 AcademyWideSession1226）。
 * 失敗率>0 標紅籤；引擎擋住（清談／事件未完成）寫原因且按了彈一句；「開始」與「修習」連點只送一次；
 * 橫拿教官頭像走人物 id、目標列與教官名不截斷。畫布照實機的方向設計尺寸與縮放策略換算。
 */
import { assert, TestSuite } from './TestRunner';
import { ResolutionPolicy } from 'cc';
import { pickResolutionPolicy } from '../assets/scripts/ui/core/AdaptiveResolution';
import { ACADEMY_MOBILE_PORTRAIT_TOP_RATIO, setAcademyMobileToastOn, setAcademyMobileToastTopRatio } from '../assets/scripts/core/systems/ToastPlacement';
import { academyMobileDataOf } from '../assets/scripts/ui/core/AcademyMobileData';
import { openAcademySessionPage } from '../assets/scripts/ui/coreux/AcademySessionPage';
import type { AcademySessionExtra } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import type { AcademyStatKey, MobileCourse } from '../assets/scripts/ui/coreux/AcademyMobileTypes';
import type { UxButton, UxFrame, UxItem, UxText } from '../assets/scripts/ui/coreux/UxDraw';
import { academyFlowBugRig, clearAcademyBlocks } from './AcademyFlowBugRig';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { yingchuanStateOf } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

const STATS: AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];
const NAMES = ['武力', '統率', '智力', '政治', '魅力'];
const SCREENS: ReadonlyArray<readonly [number, number]> = [[375, 812], [360, 640], [812, 375], [718, 354]];
const GOAL = '下一個目標：期中考評（第 18 回合）　還剩 17 回合';
const SPEAKER = '客卿名儒（水鏡先生）';

function extra(selected: number, course: Partial<MobileCourse> = {}): AcademySessionExtra {
    return {
        energyLine: '', hintLine: '', notice: '', guide: '再點一次或按修習開始',
        courses: STATS.map((stat, i) => ({
            action: `course:${stat}`, label: NAMES[i], detail: '', sub: '', rainbow: false, selected: i === selected, enabled: true,
            stat, value: 121, mentors: [{ id: 'SUP_HUA_TUO', name: '華佗', bond: 60 }],
        })),
        panel: null, shop: null, shopEntry: { label: '商店', enabled: true, visible: true },
        goalLines: [{ kind: 'goal', text: GOAL }],
        mobile: {
            studentId: 'zhao-yun', studentName: '趙雲', turnNo: 1, turnsLeft: 17, energy: 40, energyMax: 100, knowledge: 22, statCap: 500,
            stats: STATS.map((stat, i) => ({ stat, name: NAMES[i], value: 121, grade: 'C' })),
            courses: STATS.map((stat, i) => ({ stat, name: NAMES[i], gain: 19, failPct: i === 0 ? 12 : 0, bonusPct: 22, burst: false, mentors: [{ id: 'hua-tuo', name: '華佗', bonusPct: 22, burst: false }], ...course })),
            mentors: [{ id: 'shui-jing', name: SPEAKER, bond: 20, specialty: null, burst: false, stat: 'str' }],
        },
    };
}

type Screen = { frame: UxFrame; items: UxItem[]; css: number };

function open(ex: AcademySessionExtra) {
    let draw!: (size: object) => Omit<Screen, 'css'>;
    let press!: (action: string) => void;
    const acts: string[] = [];
    const toasts: string[] = [];
    const node = { isValid: true, on: () => undefined, destroy: () => undefined, getChildByName: () => null, addChild: () => undefined };
    openAcademySessionPage({} as never, {
        load: () => ({ seasonNo: 2, currentWeek: 1, mentorName: SPEAKER, dialogue: '今天練什麼？', canTrain: true, canRest: true, extra: ex }),
        lookup: () => undefined, onAct: (a: string) => { acts.push(a); }, onLeave: () => undefined, toast: (m: string) => { toasts.push(m); },
    } as never, true, ((_p: unknown, _n: string, d: typeof draw, on: typeof press) => {
        draw = d; press = on;
        return { node, show: () => undefined, render: () => undefined, hide: () => undefined };
    }) as never);
    const screen = (fw: number, fh: number): Screen => {
        const [dw, dh] = fw > fh ? [1920, 1080] : [1080, 1920];
        const policy = pickResolutionPolicy(fw, fh, dw, dh);
        const css = policy === ResolutionPolicy.FIXED_WIDTH ? fw / dw : policy === ResolutionPolicy.FIXED_HEIGHT ? fh / dh : Math.min(fw / dw, fh / dh);
        const out = draw({ width: fw / css, height: fh / css, insets: { left: 0, right: 0, top: 0, bottom: 0 }, portrait: fh > fw });
        // 直拿頁會改全域快訊位置，還原免得影響同一程序裡後面的測試
        setAcademyMobileToastTopRatio(ACADEMY_MOBILE_PORTRAIT_TOP_RATIO);
        setAcademyMobileToastOn(false);
        return { ...out, css };
    };
    return { acts, toasts, press: (a: string) => press(a), screen };
}

const buttons = (s: Screen): UxButton[] => s.items.filter((i): i is UxButton => i.k === 'button');
const texts = (s: Screen): UxText[] => s.items.filter((i): i is UxText => i.k === 'text');
const cards = (s: Screen): UxButton[] => buttons(s).filter((b) => /^(MobileCourse|SessionCourse)\d$/.test(b.name));

export function createSuite(): TestSuite {
    const suite = new TestSuite('AcademyCourseCard1226', 1);

    suite.test('直拿五張直式卡：≥44、字≥12 css px、不重疊、暫離在左下', () => {
        const page = open(extra(0));
        for (const [w, h] of SCREENS.filter(([a, b]) => b > a)) {
            const tag = `${w}x${h}`;
            const s = page.screen(w, h);
            const k = s.frame.scale * s.css;
            const five = cards(s);
            assert.equals(5, five.length, tag);
            for (let i = 0; i < 5; i++) {
                const c = five[i];
                assert.isTrue(c.h > c.w && c.w * k >= 44 && c.h * k >= 120, `${tag} 卡 ${(c.w * k).toFixed(0)}×${(c.h * k).toFixed(0)}`);
                if (i) assert.isTrue(c.x >= five[i - 1].x + five[i - 1].w, `${tag} 卡重疊`);
            }
            assert.isTrue(five[0].y < five[1].y, `${tag} 選中卡上浮`);
            // 按下下沉：整張卡同一個按壓群組，影子按住時藏起
            for (let i = 0; i < 5; i++) {
                const group = `course:${i}`;
                assert.equals(group, five[i].sink, `${tag} 卡 ${i} 群組`);
                assert.isTrue(s.items.some((x) => x.sink === group && x.sinkHide) && s.items.filter((x) => x.sink === group).length > 8, `${tag} 卡 ${i} 影與內容`);
            }
            assert.equals('train', five[0].action);
            for (const t of texts(s)) {
                const size = t.wrap ? t.size : Math.min(t.size, t.h / 1.25);
                assert.isTrue(size * k >= 12 - 0.01, `${tag} 「${t.text}」${(size * k).toFixed(1)}`);
            }
            for (const word of ['開始', '121→140', '+19']) assert.isTrue(texts(s).some((t) => t.text === word), `${tag} 缺 ${word}`);
            const leave = buttons(s).find((b) => b.action === 'leave')!;
            assert.isTrue(leave.x + leave.w < s.frame.w / 2 && leave.y > s.frame.h / 2, `${tag} 暫離在左下`);
            assert.equals(1, texts(s).filter((t) => t.text === '失敗率12%').length, `${tag} 只有有風險的課有紅籤`);
        }
    });

    suite.test('引擎擋住時：卡仍可按、寫原因、按了彈一句、不送任何動作、修習停用', () => {
        for (const [blocked, label] of [['DEBATE', '先清談'], ['EVENT', '先處理事件']] as const) {
            const page = open(extra(0, { blocked }));
            for (const [w, h] of SCREENS) {
                const s = page.screen(w, h);
                assert.equals(5, cards(s).length, `${w} 五堂課`);
                for (const c of cards(s)) assert.isTrue(c.action.startsWith('blocked:') && !c.disabled && !!c.dim, `${w} ${c.name}`);
                assert.equals(5, texts(s).filter((t) => t.text === label).length, `${w} 原因字`);
                assert.isTrue(!!buttons(s).find((b) => b.name === 'MobileDecide' || b.name === 'WideTrain')!.disabled, `${w} 修習停用`);
            }
            page.press('blocked:int');
            assert.equals('', page.acts.join(','));
            assert.equals('請先完成清談或事件，才能訓練或休息', page.toasts.join(','));
        }
    });

    suite.test('卡片資料照引擎實際擋住狀態：清談／事件未完成才帶 blocked', async () => {
        const h = await academyFlowBugRig();
        assert.isTrue(await h.ctrl.enroll());
        await clearAcademyBlocks(h);
        const snap = JSON.parse(JSON.stringify(h.port.record!.committed)) as AcademyStateSnapshot;
        const of = () => academyMobileDataOf({ snapshot: snap, cards: [], studentName: '少主', lookup: (key: string) => key }).courses.map((c) => c.blocked ?? '-').join(',');
        const g = yingchuanStateOf(snap);
        g.eventPending = null; g.debatePending = false;
        assert.equals('-,-,-,-,-', of());
        g.debatePending = true;
        assert.equals('DEBATE,DEBATE,DEBATE,DEBATE,DEBATE', of());
        g.eventPending = 'EVT_XUN_LIBRARY';
        assert.equals('EVENT,EVENT,EVENT,EVENT,EVENT', of());
    });

    suite.test('「開始」與「修習」連點只送一次', () => {
        // 連點防護看真實時間：時間停住，慢機器也不會超過間隔
        const realNow = Date.now;
        const frozen = realNow();
        Date.now = () => frozen;
        try {
            const page = open(extra(0));
            for (const [w, h] of [[375, 812], [812, 375]]) {
                page.screen(w, h);
                const before = page.acts.length;
                page.press('train');
                page.press('train');
                page.press('train');
                assert.isTrue(page.acts.length - before <= 1, `${w} 送了 ${page.acts.length - before} 次`);
            }
            assert.equals('train', page.acts.join(','));
        } finally { Date.now = realNow; }
    });

    suite.test('橫拿：教官頭像用人物 id、目標列與教官名不截斷', () => {
        const page = open(extra(0));
        for (const [w, h] of [[812, 375], [718, 354]]) {
            const s = page.screen(w, h);
            const art = s.items.filter((i) => (i.k === 'image' && i.path.includes('hua_tuo')) || (i.k === 'head' && i.id === 'hua-tuo'));
            assert.equals(5, art.length, `${w} 五張卡都有頭像`);
            assert.isFalse(s.items.some((i) => (i.k === 'head' && i.id.startsWith('SUP_')) || (i.k === 'image' && i.path.includes('SUP_'))), `${w} 不可拿支援卡 id 找圖`);
            const goal = texts(s).find((t) => t.text.includes('期中考評'))!;
            assert.isTrue(!goal.text.includes('…') && goal.text.includes('還剩 17 回合'), goal.text);
            assert.isTrue(texts(s).some((t) => t.text.includes(SPEAKER) && !t.text.includes('…')), `${w} 教官名`);
        }
    });

    return suite;
}
