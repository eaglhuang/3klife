/**
 * 學府修業主畫面橫拿新版（版面圖 A 的共用部分）：走修業頁自己的開頁函式，
 * 畫布尺寸照實機（方向設計尺寸＋縮放策略）算出「1 設計單位＝幾個 css px」後驗收。
 * 含打包版扣掉瀏海安全區後的尺寸（812×375→718×354、892×412→798×391）。
 */
import { assert, TestSuite } from './TestRunner';
import { ResolutionPolicy } from 'cc';
import { pickResolutionPolicy } from '../assets/scripts/ui/core/AdaptiveResolution';
import { ACADEMY_MOBILE_PORTRAIT_TOP_RATIO, setAcademyMobileToastOn, setAcademyMobileToastTopRatio } from '../assets/scripts/core/systems/ToastPlacement';
import { lessonStageLayout } from '../assets/scripts/ui/coreux/AcademyLessonTimeline';
import { openAcademySessionPage } from '../assets/scripts/ui/coreux/AcademySessionPage';
import type { AcademySessionExtra } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import type { AcademyStatKey } from '../assets/scripts/ui/coreux/AcademyMobileTypes';
import { MAIN_GLAZE } from '../assets/scripts/ui/coreux/AcademyMobileSkin';
import type { UxButton, UxFrame, UxImage, UxItem } from '../assets/scripts/ui/coreux/UxDraw';

const PHONES: ReadonlyArray<readonly [number, number]> = [[812, 375], [892, 412], [718, 354], [798, 391]];
const NO_INSET = { left: 0, right: 0, top: 0, bottom: 0 };
/** 版面圖的情況：畫布就是 812×375，左右安全區 47、下 21 */
const NOTCH = { left: 47, right: 47, top: 0, bottom: 21 };
const STATS: AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];
const NAMES = ['武力', '統率', '智力', '政治', '魅力'];

/** 手機畫面 fw×fh（css）→ 畫布可見設計尺寸與換算倍率 */
function canvas(fw: number, fh: number): { width: number; height: number; css: number } {
    const [dw, dh] = fw > fh ? [1920, 1080] : [1080, 1920];
    const policy = pickResolutionPolicy(fw, fh, dw, dh);
    const css = policy === ResolutionPolicy.FIXED_WIDTH ? fw / dw : policy === ResolutionPolicy.FIXED_HEIGHT ? fh / dh : Math.min(fw / dw, fh / dh);
    return { width: fw / css, height: fh / css, css };
}

function extra(selected: number, patch: Partial<AcademySessionExtra> = {}): AcademySessionExtra {
    return {
        energyLine: '', hintLine: '', notice: '', guide: '再點一次或按修習開始',
        courses: STATS.map((stat, i) => ({
            action: `course:${stat}`, label: NAMES[i], detail: '', sub: '', rainbow: false, selected: i === selected, enabled: true,
            stat, value: 121, gain: '+19', fail: '失敗率 0%', bonus: '教官 +22%', mentors: [{ id: 'guan-yu', name: '關羽', bond: 60 }, { id: 'zhang-fei', name: '張飛', bond: 20 }],
        })),
        panel: null, shop: null, shopEntry: { label: '商店', enabled: true, visible: true },
        entries: [
            { action: 'outing', label: '外出', sub: '', enabled: true, visible: true },
            { action: 'canteen', label: '食堂', sub: '胡麻餅　精力 +2', subName: '胡麻餅', subEffect: '精力 +2', enabled: true, visible: true },
            { action: 'summer', label: '夏訓', sub: '', enabled: true, visible: true },
            { action: 'ledger', label: '學識帳本', sub: '', enabled: true, visible: true },
        ],
        mood: { id: 'GOOD', label: '良好' },
        goalLines: [{ kind: 'goal', text: '期中考評（第18回合）　剩 13 回合' }],
        mobile: {
            studentId: 'zhao-yun', studentName: '趙雲', turnNo: 5, turnsLeft: 31, energy: 78, energyMax: 100, knowledge: 22, statCap: 500,
            stats: STATS.map((stat, i) => ({ stat, name: NAMES[i], value: 121, grade: 'C' })),
            courses: STATS.map((stat, i) => ({ stat, name: NAMES[i], gain: 19, failPct: 0, bonusPct: 22, burst: false, mentors: [] })),
            mentors: [{ id: 'shui-jing', name: '水鏡先生', bond: 20, specialty: null, burst: false, stat: 'str' }],
        },
        ...patch,
    };
}

type Screen = { frame: UxFrame; items: UxItem[] };

/** 用修業頁自己的開頁函式開一頁；UxPage 換成替身，留下畫圖函式與按鈕回呼 */
function open(ex: AcademySessionExtra) {
    let draw!: (size: object) => Screen;
    let press!: (action: string) => void;
    const acts: string[] = [];
    let left = 0;
    const node = { isValid: true, on: () => undefined, destroy: () => undefined, getChildByName: () => null, addChild: () => undefined };
    openAcademySessionPage({} as never, {
        load: () => ({ seasonNo: 2, currentWeek: 1, mentorName: '水鏡先生', dialogue: '胸口熱烘烘的，手腳也輕得像要飛起來，主公，讓我先從槍法開始吧。', canTrain: true, canRest: true, extra: ex }),
        lookup: () => undefined, onAct: (a: string) => { acts.push(a); }, onLeave: () => { left++; },
    } as never, true, ((_p: unknown, _n: string, d: typeof draw, on: typeof press) => {
        draw = d; press = on;
        return { node, show: () => undefined, render: () => undefined, hide: () => undefined };
    }) as never);
    return {
        acts,
        left: () => left,
        press: (action: string) => press(action),
        screen: (width: number, height: number, insets = NO_INSET): Screen => draw({ width, height, insets, portrait: height > width }),
    };
}

const buttons = (s: Screen): UxButton[] => s.items.filter((i): i is UxButton => i.k === 'button');
const actions = (s: Screen): string[] => s.items.flatMap((i) => (i.k === 'button' && !i.disabled ? [i.action] : i.k === 'image' && i.action ? [i.action] : []));
const named = (s: Screen, name: string): UxButton => {
    const b = buttons(s).find((x) => x.name === name);
    if (!b) throw new Error(`沒有 ${name}`);
    return b;
};

/** 鈕 ≥44、字 ≥12 css px、鈕不重疊不出界；單行字框放不下行高時會被縮小，照縮後算 */
function check(tag: string, s: Screen, css: number): void {
    const k = s.frame.scale * css;
    const bs = buttons(s);
    for (const i of s.items) {
        if (i.k === 'button') {
            assert.isTrue(i.h * k >= 44 - 0.01 && i.w * k >= 44 - 0.01, `${tag} ${i.name} ${(i.w * k).toFixed(1)}×${(i.h * k).toFixed(1)}`);
            assert.isTrue(i.x >= -0.5 && i.y >= -0.5 && i.x + i.w <= s.frame.w + 0.5 && i.y + i.h <= s.frame.h + 0.5, `${tag} ${i.name} 出界`);
            if (i.label) assert.isTrue((i.size ?? 0) * k >= 12, `${tag} ${i.name} 字 ${((i.size ?? 0) * k).toFixed(1)}`);
            if (i.sub) assert.isTrue((i.subSize ?? 0) * k >= 12, `${tag} ${i.name} 副字`);
        }
        if (i.k === 'text') {
            const size = i.wrap ? i.size : Math.min(i.size, i.h / 1.25);
            assert.isTrue(size * k >= 12, `${tag} 「${i.text}」 ${(size * k).toFixed(1)}`);
        }
    }
    for (let a = 0; a < bs.length; a++) {
        for (let b = a + 1; b < bs.length; b++) {
            const p = bs[a], q = bs[b];
            assert.isFalse(p.x < q.x + q.w - 0.5 && q.x < p.x + p.w - 0.5 && p.y < q.y + q.h - 0.5 && q.y < p.y + p.h - 0.5, `${tag} 重疊 ${p.name}/${q.name}`);
        }
    }
}

/** WCAG 對比 */
function contrast(a: string, b: string): number {
    const lum = (hex: string): number => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

/** 四支手機加版面圖的瀏海畫布 */
function each(run: (tag: string, width: number, height: number, insets: typeof NO_INSET, css: number) => void): void {
    for (const [fw, fh] of PHONES) {
        const c = canvas(fw, fh);
        run(`${fw}x${fh}`, c.width, c.height, NO_INSET, c.css);
    }
    const c = canvas(812, 375);
    const u = 1 / c.css;
    run('812x375 瀏海', c.width, c.height, { left: NOTCH.left * u, right: NOTCH.right * u, top: 0, bottom: NOTCH.bottom * u }, c.css);
}

export function createAcademyWideSession1226Suite(): TestSuite {
    const suite = new TestSuite('AcademyWideSession1226');

    suite.test('橫拿選了課（分鏡格 1）：鈕≥44、字≥12；返回在右上、五顆圓鈕與決定在右下、大立繪在中間', () => {
        const page = open(extra(0));
        each((tag, w, h, insets, css) => {
            const s = page.screen(w, h, insets);
            check(tag, s, css);
            const glaze = buttons(s).filter((b) => b.paint?.fill === MAIN_GLAZE.fill);
            assert.equals(1, glaze.length, `${tag} 主鈕數`);
            assert.equals('WideTrain', glaze[0].name);
            assert.isFalse(!!glaze[0].disabled, `${tag} 決定可按`);
            const safeTop = insets.top / s.frame.scale, safeRight = s.frame.w - insets.right / s.frame.scale;
            const leave = named(s, 'WideLeave');
            assert.isTrue(leave.y <= safeTop + 6 && leave.x + leave.w >= safeRight - 10, `${tag} 返回在右上`);
            const circles = [0, 1, 2, 3, 4].map((i) => named(s, `SessionCourse${i}`));
            assert.isTrue(circles.every((c) => c.w === c.h && c.x > s.frame.w * 0.45 && c.y > s.frame.h / 2), `${tag} 五顆圓鈕在右下`);
            assert.isTrue(circles[0].w > circles[1].w, `${tag} 選中的放大`);
            assert.isTrue(Math.abs(circles[4].x + circles[4].w - (leave.x + leave.w)) < 0.5, `${tag} 圓鈕靠右`);
            assert.isTrue(glaze[0].y >= circles[0].y + circles[0].h && glaze[0].x < circles[0].x + circles[0].w && glaze[0].x + glaze[0].w > circles[0].x, `${tag} 決定在選中圓鈕下方`);
            const hero = s.items.find((i): i is UxImage => i.k === 'image' && i.fit === 'hero')!;
            assert.isTrue(Math.abs(hero.x + hero.w / 2 - s.frame.w / 2) < s.frame.w * 0.1, `${tag} 立繪在中間`);
            assert.isTrue(hero.y + hero.h > s.frame.h && hero.h * s.frame.scale * css >= 300, `${tag} 立繪 ${hero.h}`);
            assert.isTrue(s.items.some((i) => i.k === 'text' && i.text.includes('胸口熱烘烘')), `${tag} 台詞`);
        });
    });

    suite.test('橫拿版面各區塊不重疊、不出安全區（含蓄勢、五位教官、有失敗率）', () => {
        const base = extra(1);
        const mobile = base.mobile!;
        const busy = {
            ...base,
            mobile: {
                ...mobile, turnsLeft: 36, knowledge: 9999,
                stats: mobile.stats.map((x) => ({ ...x, value: 1200 })), statCap: 1200,
                courses: mobile.courses.map((c, i) => ({ ...c, failPct: 35, burst: i === 1, mentors: [{ id: 'guan-yu', name: '關羽', bonusPct: 10, burst: i === 1 }, { id: 'zhang-fei', name: '張飛', bonusPct: 5, burst: false }] })),
                mentors: ['guan-yu', 'zhang-fei', 'zhao-yun', 'ma-chao', 'huang-zhong', 'lu-bu'].map((id, i) => ({ id, name: id, bond: i === 0 ? 100 : 40, specialty: 'str' as const, burst: i < 2, stat: 'str' as const })),
            },
        };
        for (const ex of [extra(0), busy, extra(-1)]) {
            const page = open(ex);
            each((tag, w, h, insets, css) => {
                const s = page.screen(w, h, insets);
                check(tag, s, css);
                const k = s.frame.scale;
                const safe = { x: insets.left / k, y: insets.top / k, r: s.frame.w - insets.right / k, b: s.frame.h - insets.bottom / k };
                const regions = (s as unknown as { regions: { name: string; rect: { x: number; y: number; w: number; h: number } }[] }).regions;
                assert.isTrue(regions.length >= 20, `${tag} 區塊 ${regions.length}`);
                for (let a = 0; a < regions.length; a++) {
                    const p = regions[a].rect;
                    assert.isTrue(p.x >= safe.x - 0.5 && p.y >= safe.y - 0.5 && p.x + p.w <= safe.r + 0.5 && p.y + p.h <= safe.b + 0.5, `${tag} ${regions[a].name} 出安全區`);
                    for (let b = a + 1; b < regions.length; b++) {
                        const q = regions[b].rect;
                        assert.isFalse(p.x < q.x + q.w - 0.5 && q.x < p.x + p.w - 0.5 && p.y < q.y + q.h - 0.5 && q.y < p.y + p.h - 0.5, `${tag} 重疊 ${regions[a].name}/${regions[b].name}`);
                    }
                }
            });
        }
    });

    suite.test('原有資訊都在：失敗率、本次預覽、蓄勢、心情、學識點、五維、教官加成', () => {
        const base = extra(0);
        const mobile = base.mobile!;
        const page = open({ ...base, mobile: { ...mobile, courses: mobile.courses.map((c, i) => ({ ...c, failPct: i === 0 ? 12 : i === 2 ? 30 : 0, burst: i === 0 })) } });
        const c = canvas(812, 375);
        const words = page.screen(c.width, c.height).items.flatMap((i) => (i.k === 'text' ? [i.text] : []));
        for (const want of ['失敗率 12%', '30%', '+19', '蓄勢爆發', '良好', '學識點', '22', '武力', '魅力', '121/500', '精力 78/100', '剩餘回合', '31']) {
            assert.isTrue(words.includes(want), `缺「${want}」：${words.join('|')}`);
        }
        assert.isTrue(words.some((t) => t.includes('教官 +22%')), '教官加成');
        assert.isTrue(words.some((t) => t.includes('第1週') || t.includes('第 1 週')), `季與週：${words.join('|')}`);
    });

    suite.test('主鈕是藍釉：白字對比 ≥4.5，字色同大廳主鈕（premium-kit porcelain.main）', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const kit = require('../assets/resources/ui-spec/skins/premium-kit-default.json');
        const find = (o: unknown): { color: string } | null => {
            if (!o || typeof o !== 'object') return null;
            const rec = o as Record<string, any>;
            if (rec.porcelain?.inks?.main) return rec.porcelain.inks.main;
            for (const v of Object.values(rec)) { const hit = find(v); if (hit) return hit; }
            return null;
        };
        assert.equals(find(kit)!.color.toLowerCase(), MAIN_GLAZE.text.toLowerCase());
        assert.isTrue(contrast(MAIN_GLAZE.fill, MAIN_GLAZE.text) >= 4.5);
    });

    suite.test('各動作接得到：選課、再點開始、修習、休息、商店、菜色進食堂、選單含外出與帳本、說明、暫離', () => {
        const page = open(extra(0));
        const c = canvas(812, 375);
        const main = actions(page.screen(c.width, c.height));
        for (const a of ['course:lea', 'course:int', 'course:pol', 'course:cha', 'train', 'rest', 'shop', 'canteen', 'menu', 'help', 'leave']) {
            assert.isTrue(main.includes(a), `畫面缺 ${a}`);
        }
        const s = page.screen(c.width, c.height);
        assert.equals('train', named(s, 'SessionCourse0').action, '再點選中課＝修習');
        assert.equals('canteen', named(s, 'WideDish').action);
        assert.isTrue(s.items.some((i) => i.k === 'text' && i.text === '精力 +2'), '菜色效果字');
        // 換課排最後：選課後 0.25 秒內的第二下不算開始
        for (const a of ['rest', 'shop', 'canteen', 'train', 'course:lea']) page.press(a);
        assert.equals('rest,shop,canteen,train,course:lea', page.acts.join(','));
        page.press('menu');
        each((tag, w, h, insets, css) => {
            const m = page.screen(w, h, insets);
            check(`${tag} 選單`, m, css);
            const got = actions(m);
            for (const a of ['outing', 'canteen', 'summer', 'ledger', 'menu']) assert.isTrue(got.includes(a), `${tag} 選單缺 ${a}`);
            assert.isFalse(got.includes('train') || got.includes('rest') || got.includes('leave'), `${tag} 選單底下還能按`);
        });
        page.press('menu');
        page.press('help');
        each((tag, w, h, insets, css) => {
            const help = page.screen(w, h, insets);
            check(`${tag} 說明`, help, css);
            assert.equals('help', named(help, 'WideHelpClose').action);
        });
        page.press('help');
        page.press('leave');
        assert.equals(1, page.left());
    });

    suite.test('沒選課：修習停用、提示在左欄；沒有食堂不畫小籤', () => {
        const page = open(extra(-1, { entries: [] }));
        each((tag, w, h, insets, css) => {
            const s = page.screen(w, h, insets);
            check(tag, s, css);
            assert.isTrue(!!named(s, 'WideTrain').disabled, `${tag} 修習應停用`);
            assert.isFalse(buttons(s).some((b) => b.name === 'WideDish'));
            assert.isTrue(s.items.some((i) => i.k === 'text' && i.text.includes('修習開始')), `${tag} 提示`);
        });
    });

    suite.test('結算卡與事件面板：可按項接得到、鈕≥44、字≥12', () => {
        const confirm = open(extra(-1, { panel: { title: '', body: '第 5 回合結束\n武力 +19', buttons: [{ action: 'confirm', label: '下一回合', enabled: true }] } }));
        const event = open(extra(0, { panel: { title: '名士品評', body: '有人質疑你的槍法，要怎麼回應？', buttons: [{ action: 'eventA', label: '當場演示', enabled: true }, { action: 'eventB', label: '一笑置之', enabled: true }] } }));
        each((tag, w, h, insets, css) => {
            const s = confirm.screen(w, h, insets);
            check(`${tag} 結算`, s, css);
            assert.equals('confirm', actions(s).filter((a) => a !== 'noop').join(','), `${tag} 結算時只剩下一回合`);
            assert.equals(0, buttons(s).length, `${tag} 結算沒有按鈕，點畫面繼續`);
            const e = event.screen(w, h, insets);
            check(`${tag} 事件`, e, css);
            const got = actions(e);
            for (const a of ['eventA', 'eventB', 'leave']) assert.isTrue(got.includes(a), `${tag} 事件缺 ${a}`);
            assert.isFalse(got.includes('train'), `${tag} 事件時不能修習`);
        });
    });

    suite.test('直拿照舊走手機版；轉橫換新版', () => {
        const page = open(extra(0));
        assert.isTrue(buttons(page.screen(390, 844)).some((b) => b.name === 'MobileDecide'));
        const c = canvas(812, 375);
        const wide = buttons(page.screen(c.width, c.height));
        assert.isTrue(wide.some((b) => b.name === 'WideTrain') && !wide.some((b) => b.name === 'MobileDecide'));
        // 直拿頁會改全域快訊位置，還原免得影響同一程序裡後面的測試
        setAcademyMobileToastTopRatio(ACADEMY_MOBILE_PORTRAIT_TOP_RATIO);
        setAcademyMobileToastOn(false);
    });

    suite.test('上課演出橫拿（分鏡格 2）：人物在左、友情彈字與成果卡在右、左下加速右下跳過；直拿單人身高不變', () => {
        each((tag, W, H, inset, css) => {
            for (const mentors of [0, 1, 3]) {
                const barH = 176;
                const lay = lessonStageLayout(W, H, inset, { barW: (v) => Math.min(v - 20, 370), barH, btnW: 150, btnH: 68, mentors, headroom: 170 });
                const u = lay.u;
                const titleBottom = H / 2 - inset.top - (8 + 72) * u;
                assert.isTrue(68 * u * css >= 44 && 16 * u * css >= 12, `${tag} 鈕或字太小`);
                assert.isTrue(lay.barY + (barH / 2) * u <= titleBottom, `${tag} 成果卡蓋到課名卡`);
                assert.isTrue(lay.groundY + lay.actors[0].h <= titleBottom, `${tag} 學員頭頂進到課名卡`);
                assert.isTrue(lay.groundY >= -H / 2 + inset.bottom, `${tag} 腳出界`);
                assert.isTrue(lay.barX + 185 * u <= W / 2 - inset.right, `${tag} 成果卡出界`);
                const rightmost = Math.max(...lay.actors.map((a) => a.x));
                assert.isTrue(lay.barX - 185 * u >= rightmost + 30 * u, `${tag} 成果卡蓋到人物`);
                assert.isTrue(lay.btnY + 34 * u <= lay.barY - (barH / 2) * u, `${tag} 按鈕疊到成果卡`);
                assert.isTrue(lay.speedX < 0 && lay.skipX > 0 && lay.skipX - lay.speedX >= 150 * u, `${tag} 加速在左下、跳過在右下`);
                assert.isTrue(lay.skipX + 75 * u <= W / 2 - inset.right, `${tag} 跳過鈕出界`);
                assert.isTrue(lay.groundY >= lay.btnY + 34 * u, `${tag} 人物踩到按鈕`);
                assert.isTrue(lay.friend!.x === lay.barX && lay.friend!.y > lay.barY + (barH / 2) * u, `${tag} 友情彈字應在成果卡上方`);
                // 實際結算細條高 64：彈字要在課名卡之下
                const thin = lessonStageLayout(W, H, inset, { barW: (v) => Math.min(v - 20, 370), barH: 64, btnW: 150, btnH: 68, mentors, headroom: 170 });
                assert.isTrue(thin.friend!.y < titleBottom, `${tag} 友情彈字進到課名卡`);
                assert.isTrue(lay.actors.length === mentors + 1 && lay.actors.every((a) => a.x < 0), `${tag} 人物應在左半`);
                assert.isTrue(lay.speedX - 75 * u >= -W / 2 + inset.left, `${tag} 加速鈕出界`);
            }
        });
        const tall = lessonStageLayout(1080, 2337, NO_INSET, { barW: (v) => Math.min(v - 20, 370), barH: 144, btnW: 150, btnH: 68, mentors: 0, headroom: 170 });
        const u = 1080 / 390;
        assert.equals(u, tall.u);
        assert.equals(0, tall.barX);
        assert.equals(2337 * 0.42, tall.actors[0].h);
        assert.equals(-540 + 87 * u, tall.speedX);
    });

    return suite;
}
