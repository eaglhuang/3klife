import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createRivalWorld, NATION_DEFS } from '../assets/scripts/core/systems/RivalNations';
import { lordsBoardScreen, lordsPages } from '../assets/scripts/ui/coreux/LordsBoardLayout';
import { lordsBoardView } from '../assets/scripts/ui/coreux/LordsBoardModel';
import { LORDS_BOARD_TEXT, lordsBoardText } from '../assets/scripts/ui/coreux/LordsBoardText';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = lordsBoardText();
const ME = { id: 'zhao-yun', name: '趙雲', troops: 3000, generalCount: 5, territories: 3 };
const names: Record<string, string> = { 'cao-cao': '曹操', 'sun-quan': '孫權', 'gongsun-zan': '公孫瓚' };
const view = (me = ME, world = createRivalWorld(), rulerIds = {}) => lordsBoardView({ world, rulerIds, me, nameOf: (id) => names[id] }, t);

export function createCoreUxLordsBoardSuite(): TestSuite {
    const suite = new TestSuite('CoreUxLordsBoard（諸侯榜 PROG-2-12410）');

    suite.test('依國力排名，玩家也在榜上；阿米說的差距是真的', () => {
        const v = view();
        assert.equals(NATION_DEFS.length + 1, v.rows.length);
        assert.equals('曹操', v.rows[0].name);
        assert.equals(1, v.rows.filter((r) => r.me).length);
        const ahead = v.rows[v.myIndex - 1];
        const more = ahead.cities - ME.territories;
        assert.equals(more > 0 ? t('ui.lords.say.cities', String(v.myIndex + 1), ahead.name, String(more)) : t('ui.lords.say.army', String(v.myIndex + 1), ahead.name), v.say);
    });

    suite.test('滅亡的國家不上榜；換了君主就顯示新君主', () => {
        const world = createRivalWorld();
        const nations = world.nations.map((n) => (n.id === 'wu' ? { ...n, fallen: true } : n));
        const v = view(ME, { nations }, { wei: 'gongsun-zan' });
        assert.isFalse(v.rows.some((r) => r.id === 'sun-quan'));
        assert.equals('公孫瓚', v.rows[0].name);
    });

    suite.test('第一名、只剩一家也有話說；每個國家都有一句', () => {
        assert.equals(t('ui.lords.say.top', '曹操'), view({ ...ME, troops: 99999 }).say);
        assert.equals(t('ui.lords.say.alone'), view(ME, { nations: [] }).say);
        assert.isFalse(view().rows.some((r) => !r.line || r.line.startsWith('ui.')));
    });

    suite.test('諸侯亮點：查得到才有一行，查不到或玩家那列就是空字串', () => {
        const v = view();
        const cao = v.rows.find((r) => r.name === '曹操');
        assert.equals(t('world_map.lord_hl.01'), cao?.hl);
        assert.equals('', v.rows.find((r) => r.me)?.hl);
    });

    suite.test('諸侯名統一本人名、前幾名都查得到亮點（不再顯示「○○軍」）', () => {
        const v = view();
        for (const r of v.rows.filter((x) => !x.me)) {
            assert.equals(false, r.name.endsWith('軍'), `${r.id} 顯示成勢力名 ${r.name}`);
            assert.equals(true, r.hl !== '', `${r.name} 沒有亮點`);
        }
    });

    suite.test('各種螢幕：每一頁都不出界、不重疊、字與按鈕夠大', () => {
        const errors: string[] = [];
        const long = view({ ...ME, name: '夏侯惇', territories: 88 });
        for (const size of UX_TEST_SIZES) {
            for (const v of [long, view(ME, { nations: createRivalWorld().nations.slice(0, 2) }), view(ME, { nations: [] })]) {
                for (let p = 0; p < lordsPages(v.rows.length); p++) {
                    const s = lordsBoardScreen(size.w, size.h, v, p, t, size.insets);
                    errors.push(...checkUxScreen(size, s.frame, s.items));
                }
            }
        }
        assert.equals('', errors.slice(0, 12).join('\n'));
    });

    suite.test('翻譯申請檔與備援表同值；沿用的舊字與正式語系檔同值', () => {
        const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
        const asked = new Map<string, string>(read('i18n-requests/PROG-2-12410.json').requests.map((r: { key: string; zhTW: string }) => [r.key, r.zhTW]));
        const zh = read('assets/resources/i18n/zh-TW.json') as Record<string, string>;
        for (const [key, text] of Object.entries(LORDS_BOARD_TEXT)) assert.equals(text, asked.get(key) ?? zh[key], key);
    });

    return suite;
}
