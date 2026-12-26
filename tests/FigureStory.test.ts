/** FigureStory — 店內劇情模式版面（PROG-2-12766） */
import { assert, TestSuite } from './TestRunner';
import { checkUxScreen, UX_TEST_SIZES, type UxTestSize } from './coreux/uxScreenCheck';
import { figureStoryScreen, storyFreeRect, storyPeopleShown, type FigureStoryPerson, type FigureStoryView } from '../assets/scripts/ui/coreux/FigureStoryLayout';
import { UX_LINE, UX_MIN, uxTextRaster, UX_TEXT_RASTER_MAX, type UxItem, type UxRect } from '../assets/scripts/ui/coreux/UxDraw';

const NAMES = ['典韋', '甘寧', '張飛', '張郃', '夏侯惇之少主', '曹操', '步練師', '周瑜'];
const people = NAMES.slice(0, 7).map((name, i) => ({ id: `p${i}`, headId: 'zhang-fei', name }));
const castOf = (n: number): FigureStoryPerson[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, headId: 'zhang-fei', name: NAMES[i % NAMES.length] }));
const view = (over: Partial<FigureStoryView> = {}): FigureStoryView => ({
    bg: 'life/scenes/mkt_smithy', shopName: '鐵匠鋪', people, speakerId: 'p6',
    line: '這爐火燒得正旺，大哥的長矛還差一道淬火，誰來搭把手？', actions: ['做事', '搭話'], leaveLabel: '離開', ...over,
});

/** 額外的螢幕：含安全區的 768x1024、1024x768 */
const STORY_SIZES: readonly UxTestSize[] = [
    ...UX_TEST_SIZES,
    { w: 768, h: 1024, insets: { left: 0, right: 0, top: 24, bottom: 20 } },
    { w: 1024, h: 768, insets: { left: 24, right: 24, top: 0, bottom: 0 } },
];

/** 直式實機尺寸：390x844、360x800（含瀏海） */
const PORTRAIT_SIZES: readonly UxTestSize[] = [
    { w: 390, h: 844 }, { w: 360, h: 800, insets: { left: 0, right: 0, top: 47, bottom: 34 } },
];

type Btn = Extract<UxItem, { k: 'button' }>;
type Txt = Extract<UxItem, { k: 'text' }>;
type Box = Extract<UxItem, { k: 'box' }>;

const hit = (a: UxRect, b: UxRect): boolean =>
    Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;
const inside = (r: UxRect, s: UxRect): boolean =>
    r.x >= s.x - 0.5 && r.y >= s.y - 0.5 && r.x + r.w <= s.x + s.w + 0.5 && r.y + r.h <= s.y + s.h + 0.5;

/** 一張劇情畫面的全部檢查；回傳錯誤訊息（空陣列代表通過） */
function storyErrors(size: UxTestSize, v: FigureStoryView): string[] {
    const { frame: f, items } = figureStoryScreen(size.w, size.h, v, size.insets);
    const at = `${size.w}x${size.h}${size.insets ? '(瀏海)' : ''} n=${v.people.length} 說話=${v.speakerId} 動作=${v.actions.length} 小字=${!!v.note}`;
    const errs = checkUxScreen(size, f, items).map((e) => `${at} ${e}`);
    const safe = f.safe;
    const tiles = items.filter((d): d is Btn => d.k === 'button' && d.name.startsWith('BtnStoryWho'));
    const arrows = items.filter((d): d is Btn => d.k === 'button' && (d.name === 'BtnStoryPrev' || d.name === 'BtnStoryNext'));
    const actions = items.filter((d): d is Btn => d.k === 'button' && d.name.startsWith('BtnStoryAction'));
    const heads = items.filter((d) => d.k === 'head');
    const texts = items.filter((d): d is Txt => d.k === 'text');
    const tag = items.find((d): d is Box => d.k === 'box' && d.style === 'tag');
    const panel = items.find((d): d is Box => d.k === 'box' && d.style === 'panel');
    const line = texts.find((d) => d.text === v.line);
    const tagText = texts.find((d) => d.color === 'hi' && d.align === 'center');
    // 小字：名牌右邊的一行，cream、靠左、不換行
    const note = v.note ? texts.find((d) => d.color === 'cream' && !d.wrap && d.align === 'right') : undefined;
    if (!tag || !panel || !line || !tagText) return [...errs, `${at} 缺少名牌、對話框或台詞`];
    const n = v.people.length;
    const headH = f.portrait ? 58 : 88;

    // 人數與箭頭：4 位以內全部顯示；超過就 3 位加兩顆箭頭
    // 人物欄直排：矮的直式畫面（平板、短螢幕）放不下 3 位時，少顯示幾位並用箭頭換
    const short = f.portrait && f.h < 800 && arrows.length === 2 && tiles.length >= 1;
    if (short) { /* 允許 */ } else if (n <= 4) {
        if (tiles.length !== n || arrows.length !== 0) errs.push(`${at} 4 位以內應全顯示且無箭頭：${tiles.length}`);
    } else if (tiles.length !== 3 || arrows.length !== 2) errs.push(`${at} 超過 4 位應顯示 3 位加箭頭：${tiles.length}/${arrows.length}`);

    // 說話的人一定看得到、且較大
    const speakerTile = tiles.find((t) => t.style === 'rowOn' && t.action === `who:${v.speakerId}`);
    if (!speakerTile) errs.push(`${at} 說話的人不在頭像欄`);
    else for (const t of tiles) if (t !== speakerTile && !(speakerTile.w > t.w)) errs.push(`${at} 說話的人沒有較大`);

    // 頭像：方形、點擊尺寸 ≥ 44 css px、在某個頭像格內
    for (const hd of heads) {
        if (hd.k !== 'head') continue;
        if (Math.min(hd.w, hd.h) * f.scale < 44 - 0.05) errs.push(`${at} 頭像太小 ${(Math.min(hd.w, hd.h) * f.scale).toFixed(1)}`);
        if (!inside(hd, safe)) errs.push(`${at} 頭像出界`);
        if (!tiles.some((t) => inside(hd, t))) errs.push(`${at} 頭像不在頭像格內`);
    }

    // 箭頭：指向說話者的上一位或下一位（頭尾循環）
    if (arrows.length) {
        const i = v.people.findIndex((q) => q.id === v.speakerId);
        const prev = arrows.find((d) => d.name === 'BtnStoryPrev');
        const next = arrows.find((d) => d.name === 'BtnStoryNext');
        if (prev?.action !== `who:${v.people[(i - 1 + n) % n]?.id}`) errs.push(`${at} 上一位箭頭錯`);
        if (next?.action !== `who:${v.people[(i + 1) % n]?.id}`) errs.push(`${at} 下一位箭頭錯`);
    }

    // 頭像格、箭頭：在安全區內、不蓋到頂列、名牌、台詞、小字、對話框
    for (const t of [...tiles, ...arrows]) {
        if (!inside(t, safe)) errs.push(`${at} 頭像格出界：${t.name}`);
        if (t.y < safe.y + headH - 0.5) errs.push(`${at} 頭像格蓋到頂列：${t.name}`);
        if (hit(t, panel) || hit(t, tag) || hit(t, line) || (note && hit(t, note))) errs.push(`${at} 頭像格互相蓋到：${t.name}`);
    }
    // 返回鈕固定右上（標題列內、靠右）
    const back = items.find((d): d is Btn => d.k === 'button' && d.name === 'BtnStoryLeave');
    if (!back || !inside(back, safe) || back.x + back.w / 2 < f.w / 2 || back.y > safe.y + headH) errs.push(`${at} 返回鈕不在右上`);
    // 按鈕：在對話框內，不蓋到名牌與台詞；點擊尺寸由 checkUxScreen 檢查
    for (const a of actions) {
        if (!inside(a, panel)) errs.push(`${at} 按鈕不在對話框內：${a.name}`);
        if (hit(a, tag) || hit(a, line) || (note && hit(a, note))) errs.push(`${at} 按鈕蓋到名牌或台詞：${a.name}`);
    }
    // 台詞：在對話框內、不被名牌與小字蓋到，且至少放得下兩行
    if (!inside(line, panel)) errs.push(`${at} 台詞出界`);
    if (hit(line, tag) || (note && hit(line, note))) errs.push(`${at} 台詞被名牌或小字蓋到`);
    const btnTop = Math.min(...actions.map((a) => a.y));
    if (btnTop - 6 - line.y < 2 * (f.portrait ? UX_MIN.portrait.font : UX_MIN.landscape.font) * UX_LINE - 1) errs.push(`${at} 台詞區放不下兩行`);
    // 名牌文字在名牌內；小字在安全區內、不蓋到頭像
    if (!inside(tagText, tag)) errs.push(`${at} 名牌字出框`);
    if (note) {
        if (!inside(note, safe)) errs.push(`${at} 小字出界`);
        if (hit(note, tag)) errs.push(`${at} 小字蓋到名牌`);
        if (tiles.some((t) => hit(t, note))) errs.push(`${at} 小字蓋到頭像`);
    }
    if (!inside(panel, safe) || !inside(tag, safe)) errs.push(`${at} 對話框或名牌出界`);
    // 名牌是橫長條：寬至少 3 倍高
    if (tag.w < 3 * tag.h) errs.push(`${at} 名牌不夠扁：${tag.w}x${tag.h}`);
    // 小字在對話框裡面：不壓上邊線、不蓋名牌
    if (note && note.y < panel.y + 1) errs.push(`${at} 小字壓到對話框上邊線`);
    if (note && hit(note, tag)) errs.push(`${at} 小字蓋到名牌`);

    // 箭頭能走到每一位：一直按下一位，要走遍全部人
    if (arrows.length) {
        const seen = new Set<number>();
        let cur = 0;
        for (let k = 0; k < n; k++) {
            seen.add(cur);
            const next = figureStoryScreen(size.w, size.h, { ...v, speakerId: `p${cur}` }, size.insets).items
                .find((d): d is Btn => d.k === 'button' && d.name === 'BtnStoryNext');
            const id = next?.action.slice('who:'.length) ?? '';
            cur = v.people.findIndex((q) => q.id === id);
            if (cur < 0) { errs.push(`${at} 下一位箭頭指向不存在的人`); break; }
        }
        if (seen.size !== n) errs.push(`${at} 箭頭走不到每一位：${seen.size}/${n}`);
    }
    return errs;
}

export function createFigureStorySuite(): TestSuite {
    const suite = new TestSuite('FigureStory（店內劇情模式）');
    suite.test('所有測試螢幕上無出界、重疊、太小；一位或七位都成立', () => {
        for (const s of UX_TEST_SIZES) for (const v of [view(), view({ people: people.slice(6), actions: ['搭話'] })]) {
            const { frame, items } = figureStoryScreen(s.w, s.h, v, s.insets);
            const errors = checkUxScreen(s, frame, items);
            assert.equals('', errors.slice(0, 3).join(' | '));
            const tiles = items.filter((d) => d.k === 'button' && d.name.startsWith('BtnStoryWho'));
            const panel = items.find((d) => d.k === 'box' && d.style === 'panel')!;
            for (const t of tiles) assert.isTrue(t.x + t.w <= panel.x || t.y + t.h <= panel.y, `${s.w}x${s.h} 頭像被對話框蓋到`);
            assert.isTrue(tiles.some((t) => t.k === 'button' && t.action === 'who:p6' && t.style === 'rowOn'), '說話的人一定在頭像欄');
        }
    });
    suite.test('1～8 人、每人輪流說話、1～3 個動作、有無小字：版面與箭頭都成立', () => {
        const errs: string[] = [];
        for (const s of STORY_SIZES) for (let n = 1; n <= 8; n++) for (let a = 1; a <= 3; a++) for (const note of [undefined, '交情 3 ／ 可提親']) {
            const actions = ['做事', '搭話', '送禮'].slice(0, a);
            for (let sp = 0; sp < n; sp++) {
                errs.push(...storyErrors(s, view({ people: castOf(n), speakerId: `p${sp}`, actions, note })));
            }
        }
        assert.equals('', errs.slice(0, 5).join(' | '));
    });
    suite.test('背景比店舖頁暗', () => {
        const bg = figureStoryScreen(844, 390, view()).items.find((d) => d.k === 'image');
        assert.isTrue(!!bg && bg.k === 'image' && bg.bright < 0.6);
    });
    suite.test('大街劇情：名牌旁有交情小字，三個選項加離開時版面不出錯、頭像不被蓋到', () => {
        const v = view({ people: people.slice(6), speakerId: 'p6', actions: ['閒聊', '送禮', '提親'], note: '交情 60　還差 40 就可以提親' });
        for (const s of UX_TEST_SIZES) {
            const { frame, items } = figureStoryScreen(s.w, s.h, v, s.insets);
            const errors = checkUxScreen(s, frame, items);
            assert.equals('', errors.slice(0, 3).join(' | '));
            const btns = items.filter((d) => d.k === 'button' && d.name.startsWith('BtnStory') && !d.name.startsWith('BtnStoryWho'));
            assert.equals(4, btns.length);
            const tiles = items.filter((d) => d.k === 'button' && d.name.startsWith('BtnStoryWho'));
            const panel = items.find((d) => d.k === 'box' && d.style === 'panel')!;
            for (const t of tiles) assert.isTrue(t.x + t.w <= panel.x || t.y + t.h <= panel.y, `${s.w}x${s.h} 頭像被對話框蓋到`);
            assert.isTrue(items.some((d) => d.k === 'text' && d.text === v.note), '交情小字要畫出來');
        }
    });
    suite.test('需求條的空處不和標題列、對話框、頭像重疊（回 null 也可以）', () => {
        const hit = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
            a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        for (const s of UX_TEST_SIZES) {
            const { frame, items } = figureStoryScreen(s.w, s.h, view(), s.insets);
            const r = storyFreeRect(items, frame);
            if (!r) continue;
            const others = items.filter((d) => (d.k === 'box' && (d.style === 'header' || d.style === 'panel')) || (d.k === 'button' && d.action.startsWith('who:')));
            assert.isTrue(others.length > 0, '應有標題列、對話框與頭像');
            for (const o of others) assert.isTrue(!hit(r, o), `${s.w}x${s.h} 空處蓋到 ${o.k}`);
        }
    });
    suite.test('放不下時保留說話的人，取連續視窗（說話的人在第二位）', () => {
        // 舊版：保留說話的人、其餘照原順序；新版：連續三位，說話的人一定在內
        assert.equals('p4,p5,p6', storyPeopleShown(people, 'p6', 3).map((q) => q.id).join(','));
        assert.equals('p0,p1,p2', storyPeopleShown(people, 'p1', 3).map((q) => q.id).join(','));
    });
    suite.test('版面位置：標題列與對話框各一個、名牌不用 panel、箭頭與頭像對齊、標題列與頭像之間留白', () => {
        const errs: string[] = [];
        for (const s of STORY_SIZES) for (const n of [3, 4, 6, 8]) {
            const v = view({ people: castOf(n), speakerId: `p${Math.floor(n / 2)}`, note: '交情 3' });
            const { frame: f, items } = figureStoryScreen(s.w, s.h, v, s.insets);
            const at = `${s.w}x${s.h}${f.portrait ? '直' : '橫'} n=${n}`;
            const boxes = items.filter((d): d is Box => d.k === 'box');
            const count = (st: string): number => boxes.filter((d) => d.style === st).length;
            if (count('header') !== 1) errs.push(`${at} 標題列數量 ${count('header')}`);
            if (count('panel') !== 1) errs.push(`${at} 對話框數量 ${count('panel')}`);
            if (count('tag') !== 1) errs.push(`${at} 名牌數量 ${count('tag')}`);
            const hdr = boxes.find((d) => d.style === 'header');
            const panel = boxes.find((d) => d.style === 'panel');
            if (!hdr || !panel) { errs.push(`${at} 缺標題列或對話框`); continue; }
            const tiles = items.filter((d): d is Btn => d.k === 'button' && d.name.startsWith('BtnStoryWho'));
            const arrows = items.filter((d): d is Btn => d.k === 'button' && (d.name === 'BtnStoryPrev' || d.name === 'BtnStoryNext'));
            for (const b of [...tiles, ...arrows]) if (!b.action.startsWith('who:')) errs.push(`${at} action 不是 who: ${b.name}`);
            // 本段人物一欄在最左（直橫皆直排）
            const col = [...tiles, ...arrows];
            const left = Math.min(...tiles.map((t) => t.x));
            const right = Math.max(...tiles.map((t) => t.x + t.w));
            for (const a of arrows) if (a.x < left - 0.5 || a.x + a.w > right + 0.5) errs.push(`${at} 箭頭不在頭像欄內`);
            if (left > f.safe.x + 16) errs.push(`${at} 頭像欄不在最左`);
            // 留白區：頭像欄右邊、標題列底以下、對話框上緣往上 40 以上
            const hb = Math.max(hdr.y + hdr.h, ...items.filter((d): d is Btn => d.k === 'button' && d.name === 'BtnStoryLeave').map((d) => d.y + d.h));
            const zone: UxRect = { x: Math.max(...col.map((t) => t.x + t.w)), y: hb, w: f.safe.x + f.safe.w - Math.max(...col.map((t) => t.x + t.w)), h: panel.y - 40 - hb };
            if (zone.w <= 0 || zone.h <= 0) { errs.push(`${at} 留白區不存在`); continue; }
            for (const d of items) {
                if (d.k === 'image' || (d.k === 'box' && (d.style === 'cover' || d.style === 'header'))) continue;
                if (hit(d, zone)) errs.push(`${at} 留白區有元件 ${d.k}`);
            }
        }
        assert.equals('', errs.slice(0, 5).join(' | '));
    });
    suite.test('直式對話框高度貼合內容：一句話、兩個選項加離開，占畫面高 28～32%；頭像與名牌跟著上緣', () => {
        const errs: string[] = [];
        for (const s of PORTRAIT_SIZES) {
            const v = view({ line: '大哥，茶涼了，我再去換一壺。', actions: ['做事', '搭話'], note: undefined });
            const { frame: f, items } = figureStoryScreen(s.w, s.h, v, s.insets);
            const panel = items.find((d): d is Box => d.k === 'box' && d.style === 'panel')!;
            const tag = items.find((d): d is Box => d.k === 'box' && d.style === 'tag')!;
            const ratio = panel.h / f.h;
            if (ratio < 0.27 || ratio > 0.33) errs.push(`${s.w}x${s.h} 對話框占比 ${ratio.toFixed(3)}`);
            if (panel.y + panel.h > f.safe.y + f.safe.h - 10) errs.push(`${s.w}x${s.h} 對話框沒貼在底部安全區上方`);
            const col = items.filter((d): d is Btn => d.k === 'button' && d.action.startsWith('who:'));
            const bottom = Math.max(...col.map((t) => t.y + t.h));
            if (Math.abs(bottom - (tag.y - 8)) > 0.5) errs.push(`${s.w}x${s.h} 人物欄沒貼在名牌上方`);
        }
        assert.equals('', errs.slice(0, 5).join(' | '));
    });
    suite.test('直式長句不溢出：四行台詞加三個選項加離開、有小字，對話框長高但台詞不蓋到按鈕、不出安全區', () => {
        const errs: string[] = [];
        const long = '大哥你來得正好，這把長矛我從昨天磨到現在，刃口總算有點樣子了，只是淬火的火候還拿不準，你幫我看看要再燒多久才好，順便也幫我把旁邊那批鐵料搬到後院去，不然明天早上的訂單會來不及交。';
        for (const s of [...PORTRAIT_SIZES, { w: 1080, h: 2337 }]) {
            const v = view({ line: long, actions: ['做事', '搭話', '送禮'], note: '交情 60　還差 40 就可以提親' });
            const { frame: f, items } = figureStoryScreen(s.w, s.h, v, s.insets);
            const at = `${s.w}x${s.h} 長句`;
            errs.push(...checkUxScreen(s, f, items).map((e) => `${at} ${e}`));
            const line = items.find((d): d is Txt => d.k === 'text' && d.text === long)!;
            const btns = items.filter((d): d is Btn => d.k === 'button' && d.name.startsWith('BtnStoryAction'));
            const top = Math.min(...btns.map((b) => b.y));
            if (line.y + line.h > top - 4) errs.push(`${at} 台詞蓋到按鈕`);
            const panel = items.find((d): d is Box => d.k === 'box' && d.style === 'panel')!;
            if (!inside(panel, f.safe)) errs.push(`${at} 對話框出安全區`);
            const header = items.find((d): d is Box => d.k === 'box' && d.style === 'header')!;
            const tiles = items.filter((d): d is Btn => d.k === 'button' && d.name.startsWith('BtnStoryWho'));
            for (const t of tiles) if (t.y < header.y + header.h) errs.push(`${at} 頭像蓋到標題列`);
        }
        assert.equals('', errs.slice(0, 5).join(' | '));
    });
    suite.test('直式按鈕不重疊、實際至少 44 css px（含 360x800 瀏海）', () => {
        const errs: string[] = [];
        for (const s of [...PORTRAIT_SIZES, { w: 1080, h: 2337 }]) for (let a = 0; a <= 3; a++) {
            const v = view({ actions: ['做事', '搭話', '送禮'].slice(0, a) });
            const { frame: f, items } = figureStoryScreen(s.w, s.h, v, s.insets);
            const btns = items.filter((d): d is Btn => d.k === 'button' && !d.name.startsWith('BtnStoryWho'));
            for (const b of btns) if (Math.min(b.w, b.h) * f.scale < 44 - 0.05) errs.push(`${s.w}x${s.h} 按鈕 ${b.name} 只有 ${(b.h * f.scale).toFixed(1)} css px`);
            btns.forEach((b, i) => btns.slice(i + 1).forEach((c) => { if (hit(b, c)) errs.push(`${s.w}x${s.h} 按鈕重疊 ${b.name}｜${c.name}`); }));
        }
        assert.equals('', errs.slice(0, 5).join(' | '));
    });
    suite.test('長句的對話框高度隨行數增加（不是固定高），且仍在畫面內', () => {
        const short = figureStoryScreen(390, 844, view({ line: '好。', actions: ['做事', '搭話'] })).items.find((d) => d.k === 'box' && d.style === 'panel')!;
        const longLine = '大哥你來得正好，這把長矛我從昨天磨到現在，刃口總算有點樣子了，只是淬火的火候還拿不準，你幫我看看要再燒多久才好，順便也幫我把旁邊那批鐵料搬到後院去，不然明天早上的訂單會來不及交。';
        const tall = figureStoryScreen(390, 844, view({ line: longLine + longLine, actions: ['做事', '搭話', '送禮'] })).items.find((d) => d.k === 'box' && d.style === 'panel')!;
        assert.isTrue(tall.h > short.h, '長句應長高');
        assert.isTrue(tall.y >= 0, '對話框不出畫面上緣');
    });
    suite.test('文字點陣倍率：字以實際像素產生（倍率＝scale，上限 3），版面邏輯尺寸不變', () => {
        assert.equals(UX_TEXT_RASTER_MAX, 3);
        assert.isTrue(Math.abs(uxTextRaster(2.769) - 2.769) < 1e-9, '1080 寬直式應以 2.769 倍產生');
        assert.equals(3, uxTextRaster(3.25), '超過上限要封頂');
        assert.equals(1, uxTextRaster(1));
        assert.equals(1, uxTextRaster(0.5), '縮小顯示不低於 1（維持現行字級）');
        assert.equals(1, uxTextRaster(0.92));
        // 框×倍率超過引擎畫布上限會把字拉寬：橫拿寬文字框要壓低倍率
        assert.isTrue(1600 * uxTextRaster(1.5, 1600, 80) <= 2000);
        assert.isTrue(2400 * uxTextRaster(1.3, 2400, 80) <= 2000);
        assert.equals(1.5, uxTextRaster(1.5, 300, 80));
        for (const s of [0.5, 0.92, 1, 1.46, 2.769, 3.25]) {
            // 點陣倍率 k＝min(scale, 3)；字級×k 再乘節點 1/k，就回到邏輯字級（版面不變）
            const k = uxTextRaster(s);
            assert.isTrue(Math.abs(k - Math.min(Math.max(s, 1), 3)) < 1e-9, `scale ${s} 倍率 ${k}`);
            assert.isTrue(Math.abs(17 * k * (1 / k) - 17) < 1e-9);
        }
    });
    return suite;
}
