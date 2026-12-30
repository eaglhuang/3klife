import { assert, TestSuite } from './TestRunner';
import { NAMED_GOSSIP, PERSONALITY_GOSSIP, WORLD_TREND_FALLBACK, WORLD_TRENDS, type SeasonChronicleState } from '../assets/scripts/core/systems/SeasonChronicle';
import { seasonReportScreen } from '../assets/scripts/ui/coreux/SeasonReportLayout';
import { chronicleNews, chronicleTrend, chronicleView, seasonReportOf, type ChronicleSource, type ChronicleView } from '../assets/scripts/ui/coreux/ChronicleModel';
import { chronicleText } from '../assets/scripts/ui/coreux/ChronicleText';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = chronicleText();
const people: Record<string, string> = { 'zhang-fei': '張飛', 'zhao-yun': '趙雲', 'sun-ce': '孫策', 'cao-cao': '曹操' };
const who = { nameOf: (id: string) => people[id] ?? '諸葛亮', idOfName: (name: string) => Object.keys(people).find((id) => people[id] === name) };
const season = (trend: string, gossip: string[]): SeasonChronicleState => ({ season: 6, trend, gossip, encounterId: null, encounterChoice: null, read: true });
const source = (pages: SeasonChronicleState[], streetWaiting: boolean): ChronicleSource => ({ ...who, pages, streetWaiting, seasonLabel: () => '第 2 年 春 季' });
const viewOf = (s: SeasonChronicleState, streetWaiting = false): ChronicleView => chronicleView(source([s], streetWaiting), 0, t);

export function createCoreUxSeasonReportSuite(): TestSuite {
    const suite = new TestSuite('CoreUxSeasonReport（季度戰報新版型 PROG-2-12412）');

    suite.test('四格只吃季報現有事實：天下大事、新鮮事最多兩則、街上有人；沒有就不畫', () => {
        const full = seasonReportOf(viewOf(season(WORLD_TRENDS.wei, ['趙雲的故事', '趙雲的故事']), true), t);
        assert.equals(4, full.cards.length);
        assert.equals(t('ui.chronicle.world'), full.cards[0].label);
        const quiet = seasonReportOf(viewOf(season(WORLD_TRENDS.wei, [])), t);
        assert.equals(1, quiet.cards.length);
        const none = seasonReportOf(viewOf(season('', [])), t);
        assert.equals(0, none.cards.length);
    });

    suite.test('天下大勢沒有的時候（無勢力）不畫天下那一格', () => {
        const v = seasonReportOf(viewOf(season(WORLD_TREND_FALLBACK, [])), t);
        assert.equals(0, v.cards.length);
    });

    suite.test('人物：取第一則認得出人的新鮮事；認不出就沒有人物塊', () => {
        const gossip = Object.values(PERSONALITY_GOSSIP).flat().map((l) => l.split('{Name}').join('趙雲'));
        const v = seasonReportOf(viewOf(season(WORLD_TRENDS.wu, [gossip[0]])), t);
        assert.equals('zhao-yun', v.hero?.id ?? '');
        assert.equals('趙雲', v.hero?.name ?? '');
        const unknown = seasonReportOf(viewOf(season(WORLD_TRENDS.wu, ['沒有人名的舊句子'])), t);
        assert.equals(null, unknown.hero);
    });

    suite.test('確認按鈕只有一顆，名字固定', () => {
        const s = seasonReportScreen(844, 390, seasonReportOf(viewOf(season(WORLD_TRENDS.wu, [Object.values(NAMED_GOSSIP)[0]]), true), t), t);
        const buttons = s.items.flatMap((d) => (d.k === 'button' ? [d.name] : []));
        assert.equals('BtnSeasonReportNext', buttons.join());
    });

    suite.test('各種螢幕：每一格都不出界、字與按鈕夠大（有無人物、四格或零格）', () => {
        const errors: string[] = [];
        const gossip = Object.values(PERSONALITY_GOSSIP).flat().map((l) => l.split('{Name}').join('夏侯惇'));
        const views = [
            seasonReportOf(viewOf(season(WORLD_TRENDS.wei, [gossip[0], gossip[3]]), true), t),
            seasonReportOf(viewOf(season(WORLD_TRENDS.wei, [])), t),
            seasonReportOf(viewOf(season(WORLD_TRENDS.shu, ['很久以前的舊軼事，文字已經改過了，只好照原文整句放上來給你看看。', '舊軼事'])), t),
            seasonReportOf(viewOf(season('', [])), t),
        ];
        for (const size of UX_TEST_SIZES) {
            for (const v of views) {
                const s = seasonReportScreen(size.w, size.h, v, t, size.insets);
                errors.push(...checkUxScreen(size, s.frame, s.items));
            }
        }
        assert.equals('', [...new Set(errors)].slice(0, 12).join('\n'));
    });

    suite.test('直屏：所有文字都在確認鍵上方，最後一句不被壓住', () => {
        const long = seasonReportOf(viewOf(season(WORLD_TRENDS.wei, [NAMED_GOSSIP['zhang-fei'], '很久以前的舊軼事，文字已經改過了，只好照原文整句放上來給你看看。']), true), t);
        for (const size of UX_TEST_SIZES.filter((z) => z.h > z.w)) {
            const s = seasonReportScreen(size.w, size.h, long, t, size.insets);
            const btn = s.items.find((i) => i.k === 'button');
            assert.equals(true, !!btn);
            for (const i of s.items) {
                if (i.k !== 'text') continue;
                if (i.y >= (btn as { y: number }).y) continue; // 標題列與按鈕同列的字不算
                assert.equals(true, i.y + i.h <= (btn as { y: number }).y + 0.5);
            }
        }
    });

    suite.test('天下大事每一句都有主詞：名字查不到（空字串）也用本名，吳國用孫策', () => {
        const blank = { nameOf: () => '', idOfName: () => undefined };
        const subjects: Record<string, string> = { wei: '曹操', shu: '劉備', wu: '孫策', lvbu: '呂布', yuan: '袁紹', liuzhang: '劉璋', mateng: '馬騰', nanman: '孟獲', dongzhuo: '董卓', sunjian: '孫堅', liubiao: '劉表', gongsunzan: '公孫瓚', taoqian: '陶謙', kongrong: '孔融' };
        for (const nation of Object.keys(WORLD_TRENDS)) {
            const text = chronicleTrend(WORLD_TRENDS[nation], blank, t).text;
            assert.equals(true, text.startsWith(subjects[nation] ?? '@'), nation + ': ' + text);
        }
    });

    suite.test('街上那格獨佔一行時縮短，並排時不縮', () => {
        const two = Object.values(NAMED_GOSSIP).slice(0, 2);
        const alone = seasonReportScreen(390, 844, seasonReportOf(viewOf(season(WORLD_TRENDS.wei, two), true), t), t);
        const street = alone.items.filter((i) => i.k === 'box' && i.style === 'row').pop();
        assert.equals(76, street?.h ?? 0);
        const wide = seasonReportScreen(1920, 1080, seasonReportOf(viewOf(season(WORLD_TRENDS.wei, two), true), t), t);
        const wideStreet = wide.items.filter((i) => i.k === 'box' && i.style === 'row').pop() as { h: number } | undefined;
        assert.equals(120, wideStreet?.h ?? 0);
        const pair = seasonReportScreen(390, 844, seasonReportOf(viewOf(season(WORLD_TRENDS.wei, [NAMED_GOSSIP['zhang-fei']]), false), t), t);
        const rowsH = pair.items.filter((i) => i.k === 'box' && i.style === 'row').map((i) => (i as { h: number }).h);
        assert.equals(true, rowsH.every((h) => h === 118));
    });

    suite.test('人物塊說過的那則不再放進格子', () => {
        const line = Object.values(PERSONALITY_GOSSIP).flat().map((l) => l.split('{Name}').join('趙雲'))[0];
        const v = seasonReportOf(viewOf(season(WORLD_TRENDS.wu, [line, NAMED_GOSSIP['zhang-fei']])), t);
        assert.equals('趙雲', v.hero?.name ?? '');
        assert.equals(false, v.cards.some((c) => c.text === chronicleNews(line, who, t).text));
        assert.equals(true, v.cards.some((c) => c.name === '張飛'));
    });

    suite.test('天下大事一定有主詞：名冊查不到君主時用本名保底', () => {
        const noName = { nameOf: () => undefined, idOfName: () => undefined };
        assert.equals('曹操在許昌加緊練兵，還貼出告示找人才。中原很多好手都跑去報到了。', chronicleTrend(WORLD_TRENDS.wei, noName, t).text);
    });

    suite.test('季報的白話版與人物查表沿用（不另外一套）', () => {
        assert.equals('sun-ce', chronicleTrend(WORLD_TRENDS.wu, who, t).heroId);
        assert.equals('zhang-fei', chronicleNews(NAMED_GOSSIP['zhang-fei'], who, t).id);
    });

    return suite;
}
