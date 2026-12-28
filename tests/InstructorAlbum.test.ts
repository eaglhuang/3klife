/**
 * InstructorAlbum — 教官卡圖鑑（PROG-2-12645）：資料轉換、唯讀來源、篩選、版面（直式橫式、可捲到底）、文字申請檔
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ALBUM_AFFINITY_DIM, ALBUM_DIMS, ALBUM_DIM_ICON, ALBUM_NO_FILTER, albumDemoSource, albumProgress, albumSourceFromSaves, buildAlbumCards, filterAlbumCards,
    type AlbumData, type InstructorAlbumSource,
} from '../assets/scripts/core/gacha/InstructorAlbumModel';
import { SPEC_STAT_TO_TRAINING } from '../assets/scripts/core/models/MentorSupportSchema';
import { albumGeom, albumMaxScrollRow, albumNameParts } from '../assets/scripts/ui/coreux/AlbumLayout';
import { ALBUM_DRAG_TAP_PX, AlbumDragScroll, albumDragRow } from '../assets/scripts/ui/coreux/AlbumDrag';
import { AlbumFlow } from '../assets/scripts/ui/coreux/AlbumFlow';
import { ALBUM_TEXT } from '../assets/scripts/ui/coreux/AlbumText';
import { instructorAlbumDemoEnabled, instructorAlbumEnabled, INSTRUCTOR_ALBUM_ON } from '../assets/scripts/ui/coreux/AlbumPage';
import { checkUxScreen } from './coreux/uxScreenCheck';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string): any => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

const DATA: AlbumData = {
    cards: read('assets/resources/data/instructor-cards.json'),
    aliases: read('assets/resources/data/instructor-card-aliases.json'),
    artEntries: read('assets/resources/data/instructor-card-art-map.json').entries,
    academyCards: read('assets/resources/data/academy-support-cards.json').cards,
    mentorCards: read('assets/resources/data/mentor-support-cards.json'),
};
const TOTAL = DATA.cards.cards.length;

const SOURCE = (owned: Record<string, number>): InstructorAlbumSource => ({
    ownership: (id) => (id in owned ? { owned: true, star: owned[id], known: true } : { owned: false, star: 0, known: true }),
    shards: () => null,
});

const SIZES = [
    { w: 390, h: 844 }, { w: 844, h: 390 }, { w: 1280, h: 720 }, { w: 1920, h: 1080 },
    { w: 390, h: 844, insets: { left: 0, right: 0, top: 47, bottom: 34 } }, { w: 844, h: 390, insets: { left: 47, right: 47, top: 0, bottom: 21 } },
    { w: 360, h: 800 }, { w: 667, h: 375 }, { w: 768, h: 1024 },
];

export function createInstructorAlbumSuite(): TestSuite {
    const suite = new TestSuite('InstructorAlbum（教官卡圖鑑 PROG-2-12645）');

    suite.test('旗標預設關；網址 ?instructorAlbum=1 才開', () => {
        assert.equals(false, INSTRUCTOR_ALBUM_ON);
        assert.equals(false, instructorAlbumEnabled(''));
        assert.equals(false, instructorAlbumEnabled('?other=1'));
        assert.equals(true, instructorAlbumEnabled('?instructorAlbum=1'));
    });

    suite.test('測試資料模式：只由網址旗標開；有的彩色、沒有的變暗、有星等；畫面標明', () => {
        assert.equals(false, instructorAlbumDemoEnabled('?instructorAlbum=1'));
        assert.equals(true, instructorAlbumDemoEnabled('?instructorAlbumDemo=1', true));
        assert.equals(false, instructorAlbumDemoEnabled('?instructorAlbumDemo=1'));
        const cards = buildAlbumCards(DATA, albumDemoSource(DATA.cards));
        assert.isTrue(cards.some((c) => c.owned && c.star >= 3) && cards.some((c) => !c.owned));
        const flow = new AlbumFlow({ data: DATA, source: albumDemoSource(DATA.cards), demo: true });
        const items = flow.draw(390, 844).items;
        assert.isTrue(items.map((i) => (i.k === 'text' ? i.text : '')).join('|').includes('測試資料'));
        assert.isTrue(items.some((i) => i.k === 'head' && i.faded) && items.some((i) => i.k === 'head' && !i.faded));
    });

    suite.test('卡數與稀有度從資料來，每張都有名字；五維對映與既有表一致', () => {
        const cards = buildAlbumCards(DATA, SOURCE({}));
        assert.equals(TOTAL, cards.length);
        for (const c of cards) assert.isTrue(!!c.name && ['SSR', 'SR', 'R'].includes(c.rarity), c.cardId);
        for (const [k, v] of Object.entries(ALBUM_AFFINITY_DIM)) assert.equals(SPEC_STAT_TO_TRAINING[k], v, k);
        for (const d of ALBUM_DIMS) assert.isTrue(fs.existsSync(path.join(ROOT, `assets/resources/${ALBUM_DIM_ICON[d]}.png`)), d);
    });

    suite.test('頭像：有對應武將用武將，名士剪影（空字串）；教官線用武將 id', () => {
        const by = new Map(buildAlbumCards(DATA, SOURCE({})).map((c) => [c.cardId, c]));
        assert.equals('sima-hui', by.get('ICARD_SIMA_HUI')!.headId); // 1226 總PM：接上既有頭像
        assert.equals('', by.get('ICARD_ZHENG_XUAN')!.headId);
        assert.equals('hua-tuo', by.get('ICARD_HUA_TUO')!.headId);
        assert.equals('zhou-yu', by.get('ICARD_ZHOU_YU_MENTOR')!.headId);
    });

    suite.test('取得方式照資料：教官池以外的卡不標成教官池抽卡', () => {
        for (const c of buildAlbumCards(DATA, SOURCE({}))) {
            const entry = DATA.cards.cards.find((e) => e.cardId === c.cardId)!;
            assert.equals(entry.pools.includes('instructor') ? 'instructor' : 'heroine', c.acquire, c.cardId);
        }
    });

    suite.test('唯讀來源：庫存 ITEM_SUPCARD_* 與舊教官卡存檔經別名表對到新 id；星等取較高、夾 0–5', () => {
        const src = albumSourceFromSaves(DATA.cards, DATA.aliases,
            [{ itemId: 'ITEM_SUPCARD_ZHAO_YUN', quantity: 1, instance: { limitBreak: 3 } }, { itemId: 'ITEM_SUPCARD_SIMA_HUI', quantity: 0 }, { itemId: 'ITEM_SUPCARD_LU_ZHI', quantity: 1, instance: { limitBreak: 9 } }],
            [{ sourceGeneralId: 'zhao-yun', source: 'Gacha', stars: 4 }, { sourceGeneralId: 'guan-yu', source: 'Retire', stars: 5 }]);
        assert.equals(JSON.stringify({ owned: true, star: 3, known: true }), JSON.stringify(src.ownership('ICARD_ZHAO_YUN')));
        assert.equals(JSON.stringify({ owned: true, star: 4, known: true }), JSON.stringify(src.ownership('ICARD_ZHAO_YUN_MENTOR')));
        assert.equals(false, src.ownership('ICARD_SIMA_HUI').owned, '數量 0 不算');
        assert.equals(5, src.ownership('ICARD_LU_ZHI').star);
        assert.equals(false, src.ownership('ICARD_GUAN_YU_MENTOR').owned, '退役來源不算教官池抽到');
        assert.equals(false, src.ownership('ICARD_DA_QIAO_HEROINE').known, '紅顏池查不到持有紀錄');
        assert.equals(null, src.shards(), '碎片沒有存檔欄位，不編數字');
    });

    suite.test('篩選：稀有度、五維、已有／未有，且進度只算已有', () => {
        const cards = buildAlbumCards(DATA, SOURCE({ ICARD_ZHAO_YUN_MENTOR: 1, ICARD_ZHUGE_LIANG_MENTOR: 0 }));
        assert.equals(2, albumProgress(cards).owned);
        assert.equals(2, filterAlbumCards(cards, { ...ALBUM_NO_FILTER, owned: 'have' }).length);
        // 持有未知的卡（紅顏池）：已有／未有都不含，只在不篩或稀有度、五維篩選時出現
        const mixed = buildAlbumCards(DATA, {
            ownership: (id) => (id === 'ICARD_DA_QIAO_HEROINE' ? { owned: false, star: 0, known: false } : { owned: false, star: 0, known: true }),
            shards: () => null,
        });
        const u = mixed.find((c) => c.cardId === 'ICARD_DA_QIAO_HEROINE')!;
        assert.equals(false, u.known);
        assert.isTrue(!filterAlbumCards(mixed, { ...ALBUM_NO_FILTER, owned: 'none' }).some((c) => c.cardId === u.cardId));
        assert.isTrue(!filterAlbumCards(mixed, { ...ALBUM_NO_FILTER, owned: 'have' }).some((c) => c.cardId === u.cardId));
        assert.equals(mixed.length, filterAlbumCards(mixed, ALBUM_NO_FILTER).length);
        assert.isTrue(filterAlbumCards(mixed, { ...ALBUM_NO_FILTER, rarity: u.rarity }).some((c) => c.cardId === u.cardId));
        assert.isTrue(filterAlbumCards(mixed, { ...ALBUM_NO_FILTER, dim: u.dims[0] }).some((c) => c.cardId === u.cardId));
        const ssr = filterAlbumCards(cards, { ...ALBUM_NO_FILTER, rarity: 'SSR' });
        assert.isTrue(ssr.length > 0 && ssr.every((c) => c.rarity === 'SSR'));
        const int = filterAlbumCards(cards, { ...ALBUM_NO_FILTER, dim: 'int' });
        assert.isTrue(int.length > 0 && int.every((c) => c.dims.includes('int')));
    });

    suite.test('版面：各尺寸不出界、不重疊、不截字（首頁、捲到底、各篩選、詳情、說明）', () => {
        const errors: string[] = [];
        for (const size of SIZES) {
            const owned: Record<string, number> = {};
            DATA.cards.cards.slice(0, 20).forEach((c, i) => { owned[c.cardId] = i % 6; });
            const flow = new AlbumFlow({ data: DATA, source: SOURCE(owned) });
            const check = (label: string): void => {
                const s = flow.draw(size.w, size.h, size.insets);
                for (const e of checkUxScreen(size, s.frame, s.items)) errors.push(`${label} ${e}`);
            };
            check('首頁');
            const g = albumGeom(size.w, size.h, size.insets);
            for (let i = 0; i < 40; i++) { if (flow.act('scroll:1') === 'render') check(`捲${i}`); }
            check('到底');
            assert.equals(albumMaxScrollRow(TOTAL, g), flow.scrollRow, `${size.w}x${size.h} 捲到底`);
            flow.act('fr:SSR'); check('SSR');
            flow.act('fr:SSR'); flow.act('fd:str'); check('武');
            flow.act('fd:str'); flow.act('fo:none'); check('未有');
            flow.act('fo:none');
            flow.act('card:ICARD_ZHAO_YUN_MENTOR'); check('詳情');
            flow.act('overlayClose'); flow.act('card:ICARD_DA_QIAO_HEROINE'); check('詳情紅顏');
            flow.act('overlayClose'); flow.act('card:ICARD_SIMA_HUI'); check('詳情名士');
            flow.act('overlayClose'); flow.act('help'); check('說明');
        }
        assert.equals('', errors.slice(0, 12).join('\n'));
    });

    suite.test('版面：每個尺寸 45 張（資料張數）都排得出，最後一張在捲到底時可見', () => {
        for (const size of SIZES) {
            const flow = new AlbumFlow({ data: DATA, source: SOURCE({}) });
            flow.draw(size.w, size.h, size.insets);
            const seen = new Set<string>();
            const collect = (): void => { for (const i of flow.draw(size.w, size.h, size.insets).items) if (i.k === 'button' && i.name.startsWith('BtnAlbumCard')) seen.add(i.action); };
            collect();
            for (let i = 0; i < 40; i++) { flow.act('scroll:1'); collect(); }
            assert.equals(TOTAL, seen.size, `${size.w}x${size.h}`);
        }
    });

    suite.test('流程：篩選同一顆再點取消、換篩選回頂端、詳情開著時只收關閉', () => {
        const flow = new AlbumFlow({ data: DATA, source: SOURCE({}) });
        flow.draw(390, 844);
        flow.act('scroll:1');
        flow.act('fr:SR');
        assert.equals('SR', flow.filter.rarity);
        assert.equals(0, flow.scrollRow);
        flow.act('fr:SR');
        assert.equals(null, flow.filter.rarity);
        flow.act('card:ICARD_ZHAO_YUN');
        assert.equals('detail', flow.overlayKind);
        assert.equals('none', flow.act('fr:R'));
        assert.equals('render', flow.act('overlayClose'));
        assert.equals('close', flow.act('back'));
    });

    suite.test('頁面唯讀：圖鑑流程與頁面檔不含存檔寫入', () => {
        for (const f of ['AlbumFlow', 'AlbumPage', 'AlbumLayout']) {
            const src = fs.readFileSync(path.join(ROOT, `assets/scripts/ui/coreux/${f}.ts`), 'utf8');
            assert.isTrue(!/\.set\(|saveData|SAVE_VERSION|localStorage|grantItem|item\.grant/.test(src), f);
        }
    });

    suite.test('拖曳：換算成整列、往上拖＝往下捲、夾在 0 到最大列', () => {
        assert.equals(3, albumDragRow(2, -100, 100, 10));
        assert.equals(1, albumDragRow(2, 100, 100, 10));
        assert.equals(0, albumDragRow(2, 900, 100, 10));
        assert.equals(10, albumDragRow(2, -9000, 100, 10));
        assert.equals(0, albumDragRow(0, -40, 100, 0));
        assert.equals(2, albumDragRow(2, 30, 100, 10));
    });

    suite.test('拖曳：未過門檻不算拖曳、點擊照常；過門檻才捲，放手後仍擋點擊', () => {
        const d = new AlbumDragScroll();
        d.begin(500, 0);
        assert.equals(null, d.move(500 - ALBUM_DRAG_TAP_PX + 1, 100, 5));
        assert.equals(false, d.dragged);
        d.end();
        assert.equals(false, d.dragged);
        d.begin(500, 0);
        assert.equals(2, d.move(300, 100, 5));
        assert.equals(true, d.dragged);
        d.end();
        assert.equals(true, d.dragged);
        d.begin(100, 2);
        assert.equals(false, d.dragged);
    });

    suite.test('拖曳：超出邊界夾住；沒東西可捲時不算拖曳；放手後不再動', () => {
        const d = new AlbumDragScroll();
        d.begin(500, 1);
        assert.equals(5, d.move(-5000, 100, 5));
        assert.equals(null, d.move(-6000, 100, 5));
        d.end();
        assert.equals(null, d.move(0, 100, 5));
        d.begin(500, 0);
        assert.equals(null, d.move(100, 100, 0));
        assert.equals(false, d.dragged);
    });

    suite.test('流程：拖曳直接到列數（夾範圍）；詳情開著不動；「支援卡」鈕回傳 support', () => {
        const flow = new AlbumFlow({ data: DATA, source: SOURCE({}) });
        flow.draw(390, 844);
        const max = flow.maxScrollRow();
        assert.isTrue(max > 2);
        assert.equals('render', flow.scrollTo(2));
        assert.equals(2, flow.scrollRow);
        assert.equals('none', flow.scrollTo(2));
        assert.equals('render', flow.scrollTo(max + 50));
        assert.equals(max, flow.scrollRow);
        flow.act('card:ICARD_ZHAO_YUN');
        assert.equals('none', flow.scrollTo(0));
        flow.act('overlayClose');
        assert.equals('support', flow.act('support'));
        assert.equals(max, flow.scrollRow);
    });

    suite.test('卡名：「·」前是武將名、後是卡名；沒有「·」整串當名字', () => {
        assert.equals('祝融夫人', albumNameParts('祝融夫人·烤肉攤').main);
        assert.equals('烤肉攤', albumNameParts('祝融夫人·烤肉攤').sub);
        assert.equals('', albumNameParts('趙雲').sub);
        assert.equals('趙雲', albumNameParts('趙雲').main);
    });

    suite.test('格子：同名卡下方小字顯示卡名；未知持有（紅顏池）畫「？」角標；支援卡鈕在', () => {
        const flow = new AlbumFlow({ data: DATA, source: SOURCE({}), lookup: () => '祝融夫人·烤肉攤' });
        const items = flow.draw(390, 844).items;
        assert.isTrue(items.some((i) => i.k === 'text' && i.text === '烤肉攤'));
        assert.isTrue(items.some((i) => i.k === 'text' && i.text === '祝融夫人'));
        assert.isTrue(items.some((i) => i.k === 'button' && i.name === 'BtnAlbumSupport' && i.action === 'support'));
        // 第一頁可見的卡：角標數＝其中持有未知的張數（沒有的卡不畫角標）
        const g = flow.geom();
        const visible = buildAlbumCards(DATA, SOURCE({})).slice(0, g.rows * g.cols);
        assert.equals(visible.filter((c) => !c.known).length, items.filter((i) => i.k === 'text' && i.text === '？').length);
    });

    suite.test('翻譯申請檔與備援表同值；沿用舊字與正式語系檔同值', () => {
        const asked = new Map<string, string>(read('i18n-requests/PROG-2-12645.json').requests.map((r: { key: string; zhTW: string }): [string, string] => [r.key, r.zhTW]));
        const parts = fs.readdirSync(path.join(ROOT, 'assets/resources/i18n/parts')).filter((f) => f.endsWith('.zh-TW.json'));
        const zh: Record<string, string> = Object.assign({}, ...parts.map((f) => read(`assets/resources/i18n/parts/${f}`)), read('assets/resources/i18n/zh-TW.json'));
        for (const [key, text] of Object.entries(ALBUM_TEXT)) assert.equals(text, asked.get(key) ?? zh[key], key);
        const tr = read('i18n-requests/PROG-2-12645.translations.json').translations;
        for (const lang of ['en', 'zh-CN', 'ja']) for (const key of asked.keys()) assert.isTrue(!!tr[lang][key], `${lang} ${key}`);
    });

    return suite;
}
