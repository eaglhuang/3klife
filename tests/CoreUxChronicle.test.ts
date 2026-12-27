import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { gossipLineOf, NAMED_GOSSIP, PERSONALITY_GOSSIP, WORLD_TREND_FALLBACK, WORLD_TRENDS, type SeasonChronicleState } from '../assets/scripts/core/systems/SeasonChronicle';
import { chronicleScreen } from '../assets/scripts/ui/coreux/ChronicleLayout';
import { chronicleNews, chronicleTrend, chronicleView, type ChronicleSource } from '../assets/scripts/ui/coreux/ChronicleModel';
import { CHRONICLE_TEXT, chronicleText } from '../assets/scripts/ui/coreux/ChronicleText';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = chronicleText();
const people: Record<string, string> = { 'zhang-fei': '張飛', 'zhao-yun': '趙雲', 'gongsun-zan': '公孫瓚', 'sun-ce': '孫策', 'cao-cao': '曹操' };
const who = { nameOf: (id: string) => people[id] ?? '諸葛亮', idOfName: (name: string) => Object.keys(people).find((id) => people[id] === name) };
const season = (n: number, trend: string, gossip: string[]): SeasonChronicleState => ({ season: n, trend, gossip, encounterId: null, encounterChoice: null, read: true });
const source = (pages: SeasonChronicleState[], streetWaiting = true): ChronicleSource => ({ ...who, pages, streetWaiting, seasonLabel: (n) => `第 ${Math.floor(n / 4) + 1} 年 秋 季` });

export function createCoreUxChronicleSuite(): TestSuite {
    const suite = new TestSuite('CoreUxChronicle（三國季報兩頁 PROG-2-12412）');

    suite.test('現有的每一則天下大事與軼事都有白話版，人也認得出來', () => {
        const raw: string[] = [];
        for (const text of Object.values(WORLD_TRENDS)) {
            const v = chronicleTrend(text, who, t);
            if (v.text === text || !v.heroId || /\{\d\}/.test(v.text)) raw.push(text);
        }
        for (const lines of Object.values(PERSONALITY_GOSSIP)) {
            for (const line of lines) {
                const v = chronicleNews(line.split('{Name}').join('趙雲'), who, t);
                if (v.id !== 'zhao-yun' || v.name !== '趙雲' || line.includes(v.text)) raw.push(line);
            }
        }
        for (const id of Object.keys(NAMED_GOSSIP)) if (chronicleNews(NAMED_GOSSIP[id], who, t).text === NAMED_GOSSIP[id]) raw.push(id);
        assert.equals('', raw.join('\n'));
        assert.equals('張飛', chronicleNews(gossipLineOf({ id: 'zhang-fei', name: '張飛', age: 30 } as never, () => 0), who, t).name);
        assert.equals('sun-ce', chronicleTrend(WORLD_TRENDS.wu, who, t).heroId);
        assert.equals(t('ui.chronicle.trend.none'), chronicleTrend(WORLD_TREND_FALLBACK, who, t).text);
    });

    suite.test('認不出來的舊文字照原文顯示，不亂放人像', () => {
        assert.equals('|舊文', [chronicleTrend('舊文', who, t).heroId, chronicleTrend('舊文', who, t).text].join('|'));
        const v = chronicleNews('舊軼事', who, t);
        assert.equals('||舊軼事', [v.id, v.name, v.text].join('|'));
    });

    suite.test('翻頁：本季才有街上那一列；以前的最新一季不出現「新一季」', () => {
        const src = source([season(6, WORLD_TRENDS.wei, []), season(5, WORLD_TRENDS.wu, []), season(4, WORLD_TRENDS.shu, [])]);
        const names = (page: number) => chronicleScreen(844, 390, chronicleView(src, page, t), t).items.flatMap((d) => (d.k === 'button' ? [d.name + (d.disabled ? '(灰)' : '')] : [])).join();
        assert.equals('BtnChronicleBack,BtnChronicleStreet,BtnChronicleOlder,BtnChronicleDone', names(0));
        assert.equals('BtnChronicleBack,BtnChronicleOlder', names(1));
        assert.equals('BtnChronicleBack,BtnChronicleOlder(灰),BtnChronicleNewer', names(2));
        assert.isTrue(chronicleView(src, 1, t).label.includes('以前的'));
    });

    suite.test('各種螢幕：每則文字都不出界、不重疊、字與按鈕夠大', () => {
        const errors: string[] = [];
        const gossip = Object.values(PERSONALITY_GOSSIP).flat().map((l) => l.split('{Name}').join('夏侯惇')).concat(Object.values(NAMED_GOSSIP));
        const trends = [...Object.values(WORLD_TRENDS), WORLD_TREND_FALLBACK];
        const pages = trends.map((trend, i) => season(40 - i, trend, i === 1 ? [] : i === 2 ? [gossip[0]] : [gossip[i % gossip.length], gossip[(i * 3 + 1) % gossip.length]]));
        pages.push(season(1, WORLD_TRENDS.wei, ['很久以前的舊軼事，文字已經改過了，只好照原文整句放上來給你看看。', '舊軼事']));
        for (const size of UX_TEST_SIZES) {
            for (const street of [true, false]) {
                for (let i = 0; i < pages.length; i++) {
                    for (const list of [[pages[i]], [pages[i], pages[0]], pages]) {
                        const s = chronicleScreen(size.w, size.h, chronicleView(source(list, street), list === pages ? i : 0, t), t, size.insets);
                        errors.push(...checkUxScreen(size, s.frame, s.items));
                    }
                }
            }
        }
        assert.equals('', [...new Set(errors)].slice(0, 12).join('\n'));
    });

    suite.test('翻譯申請檔與備援表同值；沿用的舊字與正式語系檔同值', () => {
        const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
        const asked = new Map<string, string>(read('i18n-requests/PROG-2-12412.json').requests.map((r: { key: string; zhTW: string }) => [r.key, r.zhTW]));
        const zh = read('assets/resources/i18n/zh-TW.json') as Record<string, string>;
        for (const [key, text] of Object.entries(CHRONICLE_TEXT)) assert.equals(text, asked.get(key) ?? zh[key], key);
    });

    return suite;
}
