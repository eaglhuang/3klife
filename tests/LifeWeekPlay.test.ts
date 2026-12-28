// 一週劇情接畫面（1228-a）：播放狀態、整頁版面、看完只記結局旗標、看過不再出現。
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { asAdults } from './AdultFixture';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { normalizeStoryConfig } from '../assets/scripts/shared/story/StoryConfig';
import { isLifeWeekOpen, lifeWeekBestPair, resolveLifeWeekCast, lifeWeekSayFile, lifeWeekSays, lifeWeekSayText, normalizeLifeWeek, type LifeWeek, type LifeWeekRoster } from '../assets/scripts/core/life/LifeWeek';
import {
    isLifeWeekSeen, lifeWeekAct, lifeWeekEndFlag, lifeWeekScene, lifeWeekStoryId, nextLifeWeek, startLifeWeek,
    LIFE_WEEK_NEXT, LIFE_WEEK_PICK, type LifeWeekPlay,
} from '../assets/scripts/core/life/LifeWeekPlay';
import { lifeWeekScreen } from '../assets/scripts/ui/coreux/LifeWeekLayout';
import { lifeWeekPageView, type LifeWeekArt } from '../assets/scripts/ui/coreux/LifeWeekView';

const read = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
const week = normalizeLifeWeek(read('assets/resources/data/life-weeks/zf_zy.json')) as LifeWeek;
const art = read('assets/resources/data/life-weeks/art.json') as LifeWeekArt;
const ports = { t: (key: string) => key, genderOf: () => 'male' as const, nameOf: (id: string) => id, sayText: () => '一句台詞' };

const roster = (age: number): LifeWeekRoster => ({
    season: 1, available: () => true, ageOf: () => age, genderOf: () => 'male', flag: () => false, hasText: () => true,
});

/** 全部路線：每個選擇日都走兩邊 */
function routes(play: LifeWeekPlay = startLifeWeek(), seen: LifeWeekPlay[] = []): Array<{ path: LifeWeekPlay[]; end: string }> {
    const scene = lifeWeekScene(week, play)!;
    const trail = [...seen, play];
    if (scene.kind === 'ending') return [{ path: trail, end: scene.view.id }];
    const actions = scene.view.options.length ? scene.view.options.map((o) => `${LIFE_WEEK_PICK}${o.id}`) : [LIFE_WEEK_NEXT];
    return actions.reduce<Array<{ path: LifeWeekPlay[]; end: string }>>((all, a) => all.concat(routes(lifeWeekAct(week, play, a), trail)), []);
}

export function createLifeWeekPlaySuite(): TestSuite {
    const suite = new TestSuite('LifeWeekPlay (一週劇情接畫面 1228-a)');

    suite.test('八條路線都走到結局，四個結局都到得了；每條 6 天加結局', () => {
        const all = routes();
        assert.equals(8, all.length);
        assert.isTrue(all.every((r) => r.path.length === week.days.length + 1));
        assert.equals(week.endings.map((e) => e.id).sort().join(), Array.from(new Set(all.map((r) => r.end))).sort().join());
    });

    suite.test('不合這一幕的動作不動狀態', () => {
        const start = startLifeWeek();
        assert.isTrue(lifeWeekAct(week, start, LIFE_WEEK_NEXT) === start, '選擇日不能按下一天跳過');
        assert.isTrue(lifeWeekAct(week, start, `${LIFE_WEEK_PICK}nobody`) === start);
    });

    suite.test('整頁版面：直橫兩種，每一幕的鈕都在畫面內、夠大、不互疊', () => {
        for (const route of routes()) {
            for (const play of route.path) {
                const view = lifeWeekPageView(week, lifeWeekScene(week, play)!, art, ports);
                assert.isTrue(view.actors.every((a) => a.headId.length > 0));
                for (const [w, h] of [[375, 812], [812, 375]]) {
                    const { frame, items } = lifeWeekScreen(w, h, view);
                    const buttons = items.filter((i) => i.k === 'button');
                    for (const b of buttons) {
                        assert.isTrue(b.x >= 0 && b.y >= 0 && b.x + b.w <= frame.w + 1e-6 && b.y + b.h <= frame.h + 1e-6);
                        assert.isTrue(b.h * frame.scale >= 44 - 1e-6, `${w}x${h} ${(b.h * frame.scale).toFixed(1)}`);
                    }
                    const low = buttons.slice(1);
                    for (let i = 1; i < low.length; i++) assert.isTrue(low[i - 1].x + low[i - 1].w <= low[i].x);
                }
            }
        }
    });

    suite.test('道具圖都存在', () => {
        for (const route of routes()) for (const play of route.path) {
            for (const prop of lifeWeekPageView(week, lifeWeekScene(week, play)!, art, ports).props) {
                assert.isTrue(fs.existsSync(path.join(__dirname, '..', 'assets/resources', `${prop.path}.png`)), prop.path);
            }
        }
    });

    suite.test('條件不合不出現；看過任一結局就不再出現', () => {
        assert.equals(null, nextLifeWeek([week], roster(15), {}));
        assert.equals('zf_zy', nextLifeWeek([week], roster(18), {})?.id);
        assert.isFalse(isLifeWeekSeen(week, {}));
        assert.equals(null, nextLifeWeek([week], roster(18), { [lifeWeekEndFlag('zf_zy', 'drunk')]: true }));
    });

    suite.test('武將開口：引用台詞庫那一句；缺句整則不出現；形狀不對讀不進來', () => {
        const raw = JSON.parse(JSON.stringify(read('assets/resources/data/life-weeks/zf_zy.json'))) as { days: Array<{ variants: Array<Record<string, unknown>> }> };
        raw.days[0].variants[0].says = [{ who: 'a', lib: 'greet', stage: 'friend', index: 0 }, { who: 'b', lib: 'skill', skill: 'fishing', part: 'start' }];
        const spoken = normalizeLifeWeek(raw) as LifeWeek;
        const refs = lifeWeekSays(spoken);
        assert.equals(2, refs.length);
        for (const { say, generalId } of refs) {
            const { dir, name } = lifeWeekSayFile(say);
            for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
                assert.isTrue(lifeWeekSayText(read(`assets/resources/data/${dir}/${lang}/${name}.json`), generalId, say).length > 0, `${lang} ${generalId}`);
            }
        }
        const view = lifeWeekPageView(spoken, lifeWeekScene(spoken, startLifeWeek())!, art, ports);
        assert.equals(2, view.lines.length);
        for (const [w, h] of [[375, 812], [812, 375]]) {
            const { frame, items } = lifeWeekScreen(w, h, view);
            assert.isTrue(items.every((i) => i.y >= 0 && i.y + i.h <= frame.h + 1e-6), `${w}x${h}`);
        }
        assert.isTrue(isLifeWeekOpen(spoken, { ...roster(18), hasSay: () => true }));
        assert.isFalse(isLifeWeekOpen(spoken, { ...roster(18), hasSay: () => false }));
        raw.days[0].variants[0].says = [0, 1, 2].map((index) => ({ who: 'a', lib: 'greet', stage: 'friend', index }));
        assert.equals(null, normalizeLifeWeek(raw), '一個畫面最多兩句');
        raw.days[0].variants[0].says = [{ who: 'nobody', lib: 'greet', stage: 'friend', index: 0 }];
        assert.equals(null, normalizeLifeWeek(raw));
        raw.days[0].variants[0].says = [{ who: 'a', lib: 'greet', index: 0 }];
        assert.equals(null, normalizeLifeWeek(raw));
    });

    suite.test('室友兩則：代入六人裡交情最深的兩位（同性別）；只在第一年春天；台詞六位都查得到', () => {
        const youths = (read('assets/resources/data/life-weeks/index.json') as { youths: string[] }).youths;
        assert.equals(6, youths.length);
        const female = ['huang-yue-ying', 'cai-yan', 'sun-shang-xiang'];
        const genderOf = (id: string) => (female.indexOf(id) >= 0 ? 'female' as const : 'male' as const);
        const best = (friend: Record<string, number>, street: string[] = [], out: string[] = []) =>
            lifeWeekBestPair(youths, (id) => friend[id] ?? 0, genderOf, (id) => out.indexOf(id) < 0, (id) => street.indexOf(id) >= 0)!;
        assert.equals('lu-su,zhao-yun', Object.values(best({ 'lu-su': 9, 'cai-yan': 5 })).join(), '第二位要同性別');
        assert.equals('cai-yan,huang-yue-ying', Object.values(best({}, ['cai-yan'])).join(), '同分時街上的優先');
        assert.equals('guo-jia,lu-su', Object.values(best({}, [], ['zhao-yun', 'huang-yue-ying', 'cai-yan', 'sun-shang-xiang'])).join());
        const spring = { ...roster(15), owned: undefined, season: 1, seasonsElapsed: 4 };
        for (const id of ['opening_roommates_01', 'opening_roommates_02']) {
            const raw = normalizeLifeWeek(read(`assets/resources/data/life-weeks/${id}.json`))!;
            for (const chosen of youths) {
                const story = resolveLifeWeekCast(raw, chosen, youths.find((x) => x !== chosen && genderOf(x) === genderOf(chosen))!);
                for (const { say, generalId } of lifeWeekSays(story)) {
                    const { dir, name } = lifeWeekSayFile(say);
                    for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
                        const text = lifeWeekSayText(read(`assets/resources/data/${dir}/${lang}/${name}.json`), generalId, say);
                        assert.isTrue(text.length > 0 && text.indexOf('酒') < 0, `${lang} ${generalId} ${name}`);
                    }
                }
            }
            const story = resolveLifeWeekCast(raw, 'zhao-yun', 'guo-jia');
            assert.equals(id === 'opening_roommates_01', isLifeWeekOpen(story, spring), '第二則要看過第一則');
            assert.isTrue(isLifeWeekOpen(story, { ...spring, flag: () => true }));
            assert.isFalse(isLifeWeekOpen(story, { ...spring, flag: () => true, seasonsElapsed: 0 }), '第一年春天還不出現');
            assert.isFalse(isLifeWeekOpen(story, { ...spring, flag: () => true, seasonsElapsed: 8 }), '第三年春天不再出現');
            assert.isFalse(isLifeWeekOpen(story, { ...spring, flag: () => true, season: 2, seasonsElapsed: 5 }));
        }
        const story = resolveLifeWeekCast(normalizeLifeWeek(read('assets/resources/data/life-weeks/opening_roommates_01.json'))!, 'zhao-yun', 'guan-yu');
        let play = lifeWeekAct(story, startLifeWeek(), 'pick:together');
        const second = lifeWeekPageView(story, lifeWeekScene(story, play)!, art, ports);
        assert.equals('life.week.opening_roommates_01.d1.together.note', second.lines[0]);
        assert.equals('zhao-yun-young,guan-yu-young', second.actors.map((a) => a.headId).join(), '少年故事用少年圖');
        const adult = lifeWeekPageView(week, lifeWeekScene(week, startLifeWeek())!, art, ports);
        assert.isTrue(adult.actors.every((a) => !a.shared && a.headId.indexOf('young') < 0));
        for (const action of ['next', 'pick:together', 'next', 'pick:together', 'next']) play = lifeWeekAct(story, play, action);
        play = lifeWeekAct(story, play, 'next');
        const end = lifeWeekPageView(story, lifeWeekScene(story, play)!, art, ports);
        assert.equals('life.week.opening_roommates_01.end.chaotic_buddies.title', end.dayLabel);
        assert.equals('life.week.opening_roommates_01.end.chaotic_buddies', end.caption);
        for (const [w, h] of [[375, 812], [812, 375]]) {
            const { frame, items } = lifeWeekScreen(w, h, second);
            assert.isTrue(items.every((i) => i.y >= 0 && i.y + i.h <= frame.h + 1e-6), `${w}x${h}`);
        }
    });

    suite.test('訪客可當配角，但至少一位要在自己名冊', () => {
        assert.isTrue(isLifeWeekOpen(week, { ...roster(18), owned: (id) => id === 'zhao-yun' }));
        assert.isFalse(isLifeWeekOpen(week, { ...roster(18), owned: () => false }));
    });

    suite.test('看完用 story.trigger 記旗標，存檔讀回仍在；不加存檔欄位', async () => {
        const storage = new MemoryStorageAdapter();
        const config = normalizeStoryConfig(read('assets/resources/data/story-config.json'));
        const rig = () => {
            const store = new PlayerSaveService(storage);
            const bundle = createLocalApi(store, { now: () => 1_000 });
            const session = new GameSession();
            session.setRosterStore(new InMemoryRosterStore([]));
            session.setSaveService(store);
            bundle.setStoryAuthority(session.storyAuthority());
            bundle.setStoryConfig(config);
            return { session, bundle };
        };
        const first = rig();
        await first.session.save();
        const before = Object.keys(first.session.createSnapshot()).sort().join();
        for (const e of week.endings) {
            const out = await first.bundle.api.cmd('story.trigger', { storyId: lifeWeekStoryId(week.id, e.id), refId: '0' });
            assert.isTrue(out.ok, e.id);
        }
        await first.session.save();
        const back = rig();
        assert.isTrue(await back.session.load());
        const flags = back.session.storyAuthority().meta().flags;
        for (const e of week.endings) assert.isTrue(!!flags[lifeWeekEndFlag(week.id, e.id)], e.id);
        const added = Object.keys(back.session.createSnapshot()).filter((k) => before.split(',').indexOf(k) < 0);
        assert.isTrue(added.every((k) => k === 'storyMeta'), added.join());
        assert.equals(0, back.session.storyAuthority().meta().queue.length, '紀錄劇本不留在打斷佇列');
    });

    return asAdults(suite); // 這組測台詞內容，年齡另見 MinorLineGate.test
}
