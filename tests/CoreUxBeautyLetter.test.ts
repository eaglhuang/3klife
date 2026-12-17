import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { parseOpeningOfferTable, type OpeningOffer } from '../assets/scripts/core/systems/OpeningOffer';
import { beautyLetterScreen } from '../assets/scripts/ui/coreux/BeautyLetterLayout';
import { BEAUTY_LETTER_SWITCH, beautyLetterSender, beautyLetterView } from '../assets/scripts/ui/coreux/BeautyLetterModel';
import { BEAUTY_LETTER_TEXT, beautyLetterText } from '../assets/scripts/ui/coreux/BeautyLetterText';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const ROOT = path.join(__dirname, '..');
const t = beautyLetterText();

function offers(): OpeningOffer[] {
    const parsed = parseOpeningOfferTable(JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/opening-offers.json'), 'utf8')));
    if (!parsed.ok) throw new Error('來信資料壞掉');
    return parsed.table.offers;
}

export function createCoreUxBeautyLetterSuite(): TestSuite {
    const suite = new TestSuite('CoreUxBeautyLetter（紅顏來信新版型 PROG-2-12467）');

    suite.test('開關預設關；信上有寫信的人、原本的信文、旅費，也講明還沒開放', () => {
        assert.isFalse(BEAUTY_LETTER_SWITCH.enabled);
        const [offer] = offers();
        const { items } = beautyLetterScreen(390, 844, beautyLetterView(offer, { id: 'da-qiao', name: '大喬' }), t);
        const all = JSON.stringify(items);
        for (const text of ['大喬寫給你的信', offer.quote, `旅費 ${offer.price}`, '還沒開放，現在按了不會收錢', '赴約', '婉拒']) assert.isTrue(all.includes(text), text);
    });

    suite.test('寫信的人：第一位還沒加入的；都加入了用第一位；沒人選就沒有', () => {
        const name = (id: string): string => id.toUpperCase();
        assert.equals('b', beautyLetterSender(['a', 'b'], new Set(['a']), name)?.id);
        assert.equals('a', beautyLetterSender(['a', 'b'], new Set(['a', 'b']), name)?.id);
        assert.isTrue(beautyLetterSender([], new Set(), name) === null);
    });

    suite.test('各尺寸版面（含瀏海）：現有兩封信與長信長名字', () => {
        const long = { ...offers()[0], quote: '聽說你最近打了好幾場勝仗，城裡的人都在講你的事。我也想來看看，順便帶幾道家鄉菜。路上要走好幾天，記得先把房間整理乾淨，不要又堆滿兵書。' };
        for (const offer of [...offers(), long]) {
            const view = beautyLetterView(offer, { id: 'zhu-rong', name: '祝融夫人大王' });
            const errors = UX_TEST_SIZES.flatMap((size) => {
                const s = beautyLetterScreen(size.w, size.h, view, t, size.insets);
                return checkUxScreen(size, s.frame, s.items);
            });
            assert.equals('', errors.slice(0, 12).join('\n'));
        }
    });

    suite.test('翻譯申請檔與備援表同值', () => {
        const { requests } = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n-requests/PROG-2-12467.json'), 'utf8')) as { requests: { key: string; zhTW: string }[] };
        for (const r of requests) assert.equals(BEAUTY_LETTER_TEXT[r.key as keyof typeof BEAUTY_LETTER_TEXT], r.zhTW);
        assert.equals(Object.keys(BEAUTY_LETTER_TEXT).length - 1, requests.length);
    });

    return suite;
}
