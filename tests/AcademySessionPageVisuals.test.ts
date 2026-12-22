/**
 * AcademySessionPageVisuals.test.ts — 學府修業新頁（coreux）補上的圖像化內容（PROG-2-12624）
 *
 * 涵蓋：新頁畫面清單含目前心情臉、五維圖示、期中／夏訓倒數各自一行（過期不顯示「還剩 0 回合」）、
 * 食堂入口鈕兩行（label=食堂、sub=菜名＋效果）、訓練後的「+N」、孩子立繪只放在空位；
 * 四種尺寸（390x844、844x390、1280x720、1920x1080）下項目不重疊、不超出畫面、食堂不含「…」（用實際最長菜名）。
 */
import { assert, TestSuite } from './TestRunner';
import canteenZhTW from '../assets/resources/i18n/parts/CANTEEN.zh-TW.json';
import { academySessionScreen, entrySub } from '../assets/scripts/ui/coreux/AcademySessionLayout';
import { academySessionInputOf, academySessionPageView, type AcademySessionExtra, type SessionEntryButton } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import type { UxButton, UxFrame, UxHead, UxIcon, UxImage, UxItem, UxText } from '../assets/scripts/ui/coreux/UxDraw';
import { uxTextWidth } from '../assets/scripts/ui/coreux/UxDraw';
import { sessionView } from '../assets/scripts/ui/core/AcademyFlowView';
import { academySessionExtraOf } from '../assets/scripts/ui/core/AcademySessionExtra';
import { stageModel } from '../assets/scripts/ui/core/AcademyStageView';
import { getAcademyCourseCards } from '../assets/scripts/core/systems/nurture/AcademyCoursePlacement';
import { CANTEEN_SEASONS, listCanteenDishes } from '../assets/scripts/core/systems/nurture/AcademyCanteenMenu';
import { createAcademySnapshot, type AcademyAdmission } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

const ADMISSION: AcademyAdmission = {
    worldSeed: 'world-visuals-1222',
    clanUuid: 'clan-visuals',
    childId: 'child-visuals',
    academyId: AcademyId.YINGCHUAN,
    admissionTurn: 48,
    initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
    controlMode: AcademyControlMode.MANUAL,
    childAge: 16,
};

const SIZES: readonly [number, number][] = [[390, 844], [844, 390], [1280, 720], [1920, 1080]];
const canteenNames = canteenZhTW as Record<string, string>;

/** 語系查詢：只認食堂菜名，其餘退回中文備援（lookup 回傳 key 本身＝查無） */
const lookup = (key: string): string => canteenNames[key] ?? key;

function snapshotAt(turn: number, patch: Partial<AcademyStateSnapshot> = {}): AcademyStateSnapshot {
    const s: AcademyStateSnapshot = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION, YINGCHUAN_GIMMICK)));
    s.currentTurn = turn;
    return Object.assign(s, patch);
}

function extraOf(snap: AcademyStateSnapshot, trainDeltas?: { stat: 'str' | 'int' | 'lea' | 'pol' | 'cha'; amount: number }[]): AcademySessionExtra {
    const view = sessionView({ snapshot: snap, childName: '少主', mode: trainDeltas ? 'settling' : 'idle', settle: null, notice: '', pickedCards: [] }, lookup);
    const stage = stageModel({ snapshot: snap, cards: getAcademyCourseCards(snap), selected: null, mode: 'idle' }, lookup);
    return academySessionExtraOf({ view, stage, mode: 'idle', ...(trainDeltas ? { trainDeltas } : {}) });
}

function screenOf(w: number, h: number, extra: AcademySessionExtra): { frame: UxFrame; items: UxItem[] } {
    const input = academySessionInputOf({ seasonNo: 1, currentWeek: 2, mentorName: '郭嘉', lineText: '今天的棋要慢慢下。', canTrain: true, canRest: true, extra } as never);
    return academySessionScreen(w, h, academySessionPageView(input, () => undefined));
}

const texts = (items: readonly UxItem[]): UxText[] => items.filter((i): i is UxText => i.k === 'text');
const icons = (items: readonly UxItem[]): UxIcon[] => items.filter((i): i is UxIcon => i.k === 'icon');
const buttons = (items: readonly UxItem[]): UxButton[] => items.filter((i): i is UxButton => i.k === 'button');

interface Box { name: string; x: number; y: number; w: number; h: number; button: boolean }

/** 會被玩家看見或點到的項目（不含底圖、紙框）；立繪只算有 portrait 的圖片 */
function visibleBoxes(items: readonly UxItem[]): Box[] {
    const out: Box[] = [];
    items.forEach((it, i) => {
        if (it.k === 'text' || it.k === 'icon' || it.k === 'head') out.push({ name: `${it.k}#${i}:${it.k === 'text' ? it.text : it.k === 'icon' ? it.key : (it as UxHead).id}`, x: it.x, y: it.y, w: it.w, h: it.h, button: false });
        else if (it.k === 'button') out.push({ name: `button#${i}:${it.name}`, x: it.x, y: it.y, w: it.w, h: it.h, button: true });
        else if (it.k === 'image' && (it as UxImage).portrait) out.push({ name: `portrait#${i}`, x: it.x, y: it.y, w: it.w, h: it.h, button: false });
    });
    return out;
}

const inside = (a: Box, b: Box): boolean => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5;
const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

/** 回傳所有違規描述：重疊（按鈕完整包住的文字、圖示、頭像視為按鈕內容，不算）與超出畫面 */
function layoutProblems(frame: UxFrame, items: readonly UxItem[]): string[] {
    const boxes = visibleBoxes(items);
    const bad: string[] = [];
    for (const b of boxes) {
        if (b.x < -0.5 || b.y < -0.5 || b.x + b.w > frame.w + 0.5 || b.y + b.h > frame.h + 0.5) bad.push(`超出畫面：${b.name}`);
    }
    for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i];
            const b = boxes[j];
            if (!overlaps(a, b)) continue;
            if ((a.button && !b.button && inside(b, a)) || (b.button && !a.button && inside(a, b))) continue;
            bad.push(`重疊：${a.name} 與 ${b.name}`);
        }
    }
    return bad;
}

export function createAcademySessionPageVisualsSuite(): TestSuite {
    const suite = new TestSuite('AcademySessionPageVisuals (修業新頁圖像化 PROG-2-12624)');

    suite.test('新頁畫面含目前心情臉：只有一張，缺圖時退回心情文字', () => {
        const extra = extraOf(snapshotAt(3));
        assert.isTrue(!!extra.mood && extra.mood.id.length > 0 && extra.mood.label.length > 0, '資料要有心情檔與文字');
        for (const [w, h] of SIZES) {
            const moods = icons(screenOf(w, h, extra).items).filter((i) => i.group === 'mood');
            assert.equals(1, moods.length, `${w}x${h} 心情臉只有一張`);
            assert.equals(extra.mood!.id, moods[0].key);
            assert.equals(extra.mood!.label, moods[0].miss?.text, '缺圖時退回心情文字');
        }
    });

    suite.test('新頁畫面含五維圖示：五張各一維，數值與「+N」另外成字', () => {
        const extra = extraOf(snapshotAt(3));
        const rows = extra.courses;
        assert.isTrue(rows.every((c) => c.stat !== undefined && typeof c.value === 'number'), '課程資料帶五維代號與數值');
        for (const [w, h] of SIZES) {
            const stat = icons(screenOf(w, h, extra).items).filter((i) => i.group === 'stat').map((i) => i.key).sort();
            assert.equals('cha,int,lea,pol,str', stat.join(','), `${w}x${h} 五維圖示`);
        }
        const items = screenOf(390, 844, extra).items;
        const gain = rows.find((c) => c.gain)?.gain;
        assert.isTrue(!!gain && texts(items).some((t) => t.text === gain), '預估「+N」單獨成字');
    });

    suite.test('目標與倒數：期中、夏訓各自一行；已過期不顯示「還剩 0 回合」；沒有資料不佔位', () => {
        const before = extraOf(snapshotAt(19));
        assert.equals(1, before.goalLines!.length, '夏訓前只有目標一行');
        const camp = extraOf(snapshotAt(20, { summerCamp: { policy: 'WEN', turnsDone: 1, outingEventsLeft: 0 } } as Partial<AcademyStateSnapshot>));
        assert.equals('goal,summer', camp.goalLines!.map((g) => g.kind).join(','), '期中與夏訓各一行');
        for (const [w, h] of SIZES) {
            const items = screenOf(w, h, camp).items;
            for (const g of camp.goalLines!) assert.equals(1, texts(items).filter((t) => t.text === g.text).length, `${w}x${h} ${g.kind} 一行`);
        }
        const done = extraOf(snapshotAt(36));
        assert.isFalse(done.goalLines!.some((g) => g.text.indexOf('還剩 0') >= 0), '過期倒數不顯示還剩 0 回合');
        assert.isFalse(done.goalLines!.some((g) => g.kind === 'summer'), '沒有夏訓不產生夏訓行');
        for (const [w, h] of SIZES) {
            const all = texts(screenOf(w, h, done).items).map((t) => t.text).join('|');
            assert.isFalse(all.indexOf('還剩 0') >= 0, '畫面上沒有還剩 0 回合');
        }
    });

    suite.test('食堂入口鈕：label 只寫「食堂」，sub 放菜名＋效果（用資料欄位，不切譯文）', () => {
        const entry = extraOf(snapshotAt(5)).entries!.find((e) => e.action === 'canteen')!;
        assert.equals('食堂', entry.label);
        assert.isTrue(!!entry.subName && !!entry.subEffect, '菜名與效果各自成欄');
        assert.equals(`${entry.subName}　${entry.subEffect}`, entry.sub);
        for (const [w, h] of SIZES) {
            const btn = buttons(screenOf(w, h, extraOf(snapshotAt(5))).items).find((b) => b.action === 'canteen')!;
            assert.equals('食堂', btn.label);
            assert.isTrue((btn.sub ?? '').length > 0, '食堂第二行有字');
        }
    });

    suite.test('食堂用實際最長菜名：四種尺寸都不含「…」、放得進按鈕寬度', () => {
        const dishes = CANTEEN_SEASONS.flatMap((season) => listCanteenDishes(season));
        const nameOf = (d: { nameKey: string }): string => canteenNames[d.nameKey] ?? d.nameKey;
        const longest = [...dishes].sort((a, b) => uxTextWidth(nameOf(b), 1) - uxTextWidth(nameOf(a), 1))[0];
        const effect = longest.effect.stat === 'energy' ? '精力' : '心情';
        for (const dish of [longest, ...dishes]) {
            const name = nameOf(dish);
            const e: SessionEntryButton = {
                action: 'canteen', label: '食堂', enabled: true, visible: true,
                sub: `${name}　${effect} +${dish.effect.amount}`, subName: name, subEffect: `${effect} +${dish.effect.amount}`,
            };
            const extra: AcademySessionExtra = { ...extraOf(snapshotAt(5)), entries: [e] };
            for (const [w, h] of SIZES) {
                const screen = screenOf(w, h, extra);
                const btn = buttons(screen.items).find((b) => b.action === 'canteen')!;
                assert.notContains(btn.label ?? '', '…', `${name} 標題不截 ${w}x${h}`);
                assert.notContains(btn.sub ?? '', '…', `${name} 第二行不截 ${w}x${h}`);
                const size = btn.subSize ?? (screen.frame.portrait ? 13 : 29);
                assert.isTrue(uxTextWidth(btn.sub ?? '', size) <= btn.w - 12 + 0.5, `${name} 放進按鈕寬 ${w}x${h}`);
            }
        }
    });

    suite.test('entrySub：放不下整句時縮字到下限，仍放不下才把效果收掉只留菜名（不從譯文切字）', () => {
        const e = { sub: '桂花蜜糖蒸糕　心情 +1', subName: '桂花蜜糖蒸糕', subEffect: '心情 +1' };
        const roomy = entrySub(e, 13, 400);
        assert.equals(e.sub, roomy.text);
        assert.equals(13, roomy.size);
        const tight = entrySub(e, 13, 85);
        assert.equals('桂花蜜糖蒸糕', tight.text, '效果收掉只留菜名');
        assert.isTrue(tight.size >= 10 && tight.size <= 13, `縮字不低於下限：${tight.size}`);
        const plain = entrySub({ sub: '沒有分段資料的一整句很長很長很長很長' }, 13, 60);
        assert.isTrue(plain.text.length > 0, '沒有分段資料時才整句截斷');
    });

    suite.test('訓練後「+N」：只在結算中出現，每維一張圖示加一個「+N」字', () => {
        const idle = extraOf(snapshotAt(5));
        assert.equals(0, idle.trainDeltas!.length);
        const settling = extraOf(snapshotAt(5), [{ stat: 'str', amount: 3 }, { stat: 'int', amount: 2 }, { stat: 'cha', amount: 0 }]);
        assert.equals('+3,+2', settling.trainDeltas!.map((d) => d.text).join(','), '增加量為 0 的維度不列');
        for (const [w, h] of SIZES) {
            const items = screenOf(w, h, settling).items;
            for (const d of settling.trainDeltas!) assert.isTrue(texts(items).some((t) => t.text === d.text), `${w}x${h} 出現 ${d.text}`);
            assert.isTrue(icons(items).filter((i) => i.group === 'stat').length >= 2, '跳字每維一張圖示');
        }
    });

    suite.test('孩子立繪：放得下才放，不蓋住按鈕或文字；有面板時不放', () => {
        const extra = extraOf(snapshotAt(5));
        assert.isTrue((extra.portraitId ?? '') !== '');
        let placed = 0;
        for (const [w, h] of SIZES) {
            const items = screenOf(w, h, extra).items;
            const pics = items.filter((i): i is UxImage => i.k === 'image' && !!i.portrait);
            assert.isTrue(pics.length <= 1, '立繪最多一張');
            placed += pics.length;
            for (const p of pics) assert.isTrue(!!p.portrait!.contain, '立繪依比例縮進框內');
        }
        assert.isTrue(placed > 0, '至少有一種尺寸放得下立繪');
        const withPanel: AcademySessionExtra = { ...extra, panel: { title: '結算', body: '本回合結束', buttons: [{ action: 'confirm', label: '確認', enabled: true }] } };
        for (const [w, h] of SIZES) {
            assert.equals(0, screenOf(w, h, withPanel).items.filter((i) => i.k === 'image' && !!(i as UxImage).portrait).length, '面板開著不放立繪');
        }
    });

    suite.test('四種尺寸（390x844、844x390、1280x720、1920x1080）項目不重疊、不超出畫面', () => {
        const variants: [string, AcademySessionExtra][] = [
            ['一般', extraOf(snapshotAt(5))],
            ['夏訓中', extraOf(snapshotAt(21, { summerCamp: { policy: 'WEN', turnsDone: 1, outingEventsLeft: 0 } } as Partial<AcademyStateSnapshot>))],
            ['訓練後', extraOf(snapshotAt(5), [{ stat: 'str', amount: 3 }, { stat: 'int', amount: 2 }])],
        ];
        for (const [name, extra] of variants) {
            for (const [w, h] of SIZES) {
                const screen = screenOf(w, h, extra);
                assert.equals(0, layoutProblems(screen.frame, screen.items).length, `${name} ${w}x${h}：${layoutProblems(screen.frame, screen.items).slice(0, 4).join('；')}`);
            }
        }
    });

    suite.test('沒有新欄位的舊資料（只有文字課程）仍照舊排法，不報錯', () => {
        const legacy: AcademySessionExtra = {
            energyLine: '精力 80／100', hintLine: '', notice: '', guide: '',
            courses: [{ action: 'course:str', label: '武力 45', detail: '+3', sub: '郭嘉', rainbow: false, selected: false, enabled: true }],
            panel: null, shop: null, shopEntry: { label: '技能提示', enabled: false, visible: false },
        };
        for (const [w, h] of SIZES) {
            const items = screenOf(w, h, legacy).items;
            assert.equals(0, icons(items).length, '舊資料不畫圖示');
            assert.equals('武力 45　+3', buttons(items).find((b) => b.name === 'SessionCourse0')!.label);
        }
    });

    return suite;
}
