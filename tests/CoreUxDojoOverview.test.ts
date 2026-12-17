import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import type { SpiritCardEntry } from '../assets/scripts/core/systems/ReadModelValidators';
import { dojoOverviewScreen, dojoPages } from '../assets/scripts/ui/coreux/DojoOverviewLayout';
import { dojoOverviewView } from '../assets/scripts/ui/coreux/DojoOverviewModel';
import { DOJO_OVERVIEW_TEXT, dojoOverviewText } from '../assets/scripts/ui/coreux/DojoOverviewText';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = dojoOverviewText();
const names: Record<string, string> = { g1: '張飛', g2: '張遼', g3: '關羽', g4: '關平', g5: '趙雲' };
const rarity: Record<string, string> = { g1: 'rare', g2: 'legendary', g3: 'epic', g4: 'common' };
const card = (id: string, family: string, gen: string, bucket: 'DESTINY_SLOT' | 'CLAN_RELIC' = 'DESTINY_SLOT'): SpiritCardEntry => ({
    Spirit_ID: id, General_Template_ID: gen, Spirit_Family_Key: family, LineageScore: 1, Card_Role: 'MAIN', Family_Primary_Flag: true,
    Equipped_General_UID: null, Slot_Type: 'DESTINY', Display_Bucket: bucket, DualEquip_Allowed: false,
});
const src = (cards: SpiritCardEntry[]) => ({ cards, nameOf: (id: string) => names[id], rarityOf: (id: string) => rarity[id] });
const manyFamilies = (n: number) => Array.from({ length: n }, (_, i) => card(`s${i}`, `fam${i}`, i % 2 ? 'g3' : 'g1'));

export function createCoreUxDojoOverviewSuite(): TestSuite {
    const suite = new TestSuite('CoreUxDojoOverview（道場總覽）');

    suite.test('一個家族一列：道場名、弟子數、最高稀有度；沒有資料的欄位不顯示', () => {
        const v = dojoOverviewView(src([card('a', 'zhang', 'g1'), card('b', 'zhang', 'g2', 'CLAN_RELIC'), card('c', 'guan', 'g5')]), t);
        assert.equals(2, v.rows.length);
        const zhang = v.rows.find((r) => r.familyKey === 'zhang');
        assert.equals(t('ui.dojo.row.name', '張'), zhang?.name);
        assert.equals(2, zhang?.disciples);
        assert.equals(t('ui.dojo.row.rarity', t('ui.dojo.rarity.legendary')), zhang?.rarity);
        assert.equals('rowSSR', zhang?.rarityStyle);
        assert.equals('', v.rows.find((r) => r.familyKey === 'guan')?.rarity);
    });

    suite.test('沒有英靈卡：沒有列，畫面只有一句話與去學府的鈕，沒有開發說明字', () => {
        const v = dojoOverviewView(src([]), t);
        assert.equals(0, v.rows.length);
        const s = dojoOverviewScreen(1920, 1080, v, 0, t);
        assert.isTrue(s.items.some((i) => i.k === 'button' && i.action === 'academy'));
        assert.isTrue(s.items.some((i) => i.k === 'text' && i.text === t('ui.dojo.empty')));
        const all = JSON.stringify(s.items);
        for (const bad of ['入口', '視角', '君主層', 'Marker', 'UnownedMarker']) assert.isFalse(all.includes(bad), bad);
    });

    suite.test('每列是一顆按鈕，點了回報該道場；超過一頁會換頁', () => {
        const v = dojoOverviewView(src(manyFamilies(9)), t);
        assert.equals(3, dojoPages(9, false));
        assert.equals(2, dojoPages(9, true));
        const first = dojoOverviewScreen(1920, 1080, v, 0, t).items.filter((i) => i.k === 'button' && i.name.startsWith('BtnDojo_'));
        assert.equals(4, first.length);
        assert.equals(`open:${v.rows[0].familyKey}`, (first[0] as { action: string }).action);
    });

    suite.test('各種螢幕：每一頁都不出界、不重疊、字與按鈕夠大', () => {
        const errors: string[] = [];
        for (const size of UX_TEST_SIZES) {
            for (const v of [dojoOverviewView(src(manyFamilies(9)), t), dojoOverviewView(src(manyFamilies(2)), t), dojoOverviewView(src([]), t)]) {
                const portrait = size.h > size.w;
                for (let p = 0; p < dojoPages(v.rows.length, portrait); p++) {
                    const s = dojoOverviewScreen(size.w, size.h, v, p, t, size.insets);
                    errors.push(...checkUxScreen(size, s.frame, s.items));
                }
            }
        }
        assert.equals('', errors.slice(0, 12).join('\n'));
    });

    suite.test('只有一頁時翻頁鈕與頁碼都不顯示（橫屏、直屏都一樣）', () => {
        for (const [w, h] of [[1920, 1080], [390, 844]]) {
            const v = dojoOverviewView(src(manyFamilies(2)), t);
            const items = dojoOverviewScreen(w, h, v, 0, t).items;
            assert.isFalse(items.some((i) => i.k === 'button' && (i.name === 'BtnDojoPrev' || i.name === 'BtnDojoNext')), `${w}x${h} 翻頁鈕`);
            assert.isFalse(items.some((i) => i.k === 'text' && /\d+ \/ \d+/.test(i.text)), `${w}x${h} 頁碼`);
        }
        const many = dojoOverviewScreen(390, 844, dojoOverviewView(src(manyFamilies(9)), t), 0, t).items;
        assert.isTrue(many.some((i) => i.k === 'button' && i.name === 'BtnDojoNext'));
    });

    suite.test('每列帶傳承者姓氏（名字第一個字）給沒有 Q 頭圖時畫；查不到名字是空字串', () => {
        const v = dojoOverviewView(src([card('a', 'zhang', 'g1'), card('b', 'nobody', 'missing')]), t);
        assert.equals('張', v.rows.find((r) => r.familyKey === 'zhang')?.surname);
        assert.equals('', v.rows.find((r) => r.familyKey === 'nobody')?.surname);
        const items = dojoOverviewScreen(390, 844, v, 0, t).items;
        const head = items.find((i) => i.k === 'head' && i.id === 'g1') as { label?: string } | undefined;
        assert.equals('張', head?.label);
    });

    suite.test('直屏列上的小字與副標至少 16、空狀態說明直屏 18、橫屏 40', () => {
        const rows = dojoOverviewScreen(390, 844, dojoOverviewView(src(manyFamilies(2)), t), 0, t).items;
        const sub = rows.find((i) => i.k === 'text' && i.text === t('ui.dojo.row.disciples', '1'));
        assert.equals(16, (sub as { size: number }).size);
        const head = rows.find((i) => i.k === 'text' && i.text === t('ui.dojo.sub'));
        assert.equals(16, (head as { size: number }).size);
        const empty = dojoOverviewScreen(390, 844, dojoOverviewView(src([]), t), 0, t).items.find((i) => i.k === 'text' && i.text === t('ui.dojo.empty'));
        assert.equals(18, (empty as { size: number }).size);
        const emptyL = dojoOverviewScreen(1920, 1080, dojoOverviewView(src([]), t), 0, t).items.find((i) => i.k === 'text' && i.text === t('ui.dojo.empty'));
        assert.equals(40, (emptyL as { size: number }).size);
    });

    suite.test('翻譯申請檔與備援表同值；沿用的舊字與正式語系檔同值', () => {
        const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
        const asked = new Map<string, string>(read('i18n-requests/PROG-2-12295-dojo-overview.json').requests.map((r: { key: string; zhTW: string }) => [r.key, r.zhTW]));
        const zh = read('assets/resources/i18n/zh-TW.json') as Record<string, string>;
        for (const [key, text] of Object.entries(DOJO_OVERVIEW_TEXT)) assert.equals(text, asked.get(key) ?? zh[key] ?? MORE[key], key);
    });
    return suite;
}
const MORE: Record<string, string> = { 'ui.more.item.dojo': '道場總覽' };
