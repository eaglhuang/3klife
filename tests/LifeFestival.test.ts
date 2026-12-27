/**
 * LifeFestival — 春季節慶：依遊戲年份輪流、現實節日優先、節慶天氣與還原
 */
import { TestSuite, assert } from './TestRunner';
import { FESTIVAL_ACTS, FESTIVAL_WEATHER, festivalDecor, lifeFestivalOf } from '../assets/scripts/ui/life/LifeFestival';
import {
    FESTIVAL_ASK_SEC, FESTIVAL_REACT_SEC, FESTIVAL_RIDDLES, festivalButtons, festivalOutcome, festivalRound, petalAt, riddlesOfYear,
    FESTIVAL_WHY_SEC, festivalStageCenter, festivalWhyRect, HELD_RIDDLE_IDS, LANTERN_RIDDLES, pickRiddle, playableRiddles,
} from '../assets/scripts/ui/life/LifeFestivalPlay';
import { LANTERN_RIDDLE_ART, LANTERN_RIDDLE_KEYS } from '../assets/scripts/ui/life/cocos/LifeRiddleArt';
import type { RiddleArt } from '../assets/scripts/ui/life/cocos/LifeRiddleArt';
import riddleRequests from '../i18n-requests/life-riddles-1225.json';
import * as fs from 'fs';
import * as path from 'path';

type State = { seasonIndex: number; seatId: string | null; gameYear?: number; slotSeq?: number };
// 畫面檔用 require 載入，免得把 cc 替身拉進型別檢查
const { mapWeatherEffects, mapWeatherRains } = require('../assets/scripts/ui/life/cocos/LifeMapWeather') as {
    mapWeatherEffects(state: State, now: Date, search: string | null): readonly string[];
    mapWeatherRains(state: State, now: Date, search: string | null): boolean;
};

/** 用 cc 替身開一次元宵燈謎，收集畫出來的節點名與文字；替身缺的方法暫時補上、用完拿掉 */
function openRiddle(roll: number) {
    const cc = require('cc');
    const added: [Record<string, unknown>, string][] = [];
    const patch = (ctor: { prototype: Record<string, unknown> }, name: string, fn: unknown): void => {
        if (name in ctor.prototype) return;
        ctor.prototype[name] = fn;
        added.push([ctor.prototype, name]);
    };
    type Fake = { name: string; children: Fake[]; parent: Fake | null; getComponent(c: unknown): { string: string } | null };
    patch(cc.Node, 'addChild', function (this: Fake, child: Fake) { child.parent = this; this.children.push(child); });
    for (const m of ['setPosition', 'setScale', 'destroy']) patch(cc.Node, m, () => undefined);
    patch(cc.UITransform, 'setAnchorPoint', () => undefined);
    for (const m of ['clear', 'roundRect', 'stroke', 'fill']) patch(cc.Graphics, m, () => undefined);
    const random = Math.random;
    try {
        Math.random = () => roll;
        const { LifeFestivalGame } = require('../assets/scripts/ui/life/cocos/LifeFestivalGame');
        const game = new LifeFestivalGame({ paint: () => undefined, paintPath: () => undefined });
        const parent = new cc.Node('Host') as Fake;
        game.open('fest_sp_1', 1, { parent, w: 390, h: 844, bottom: -300, mail: null, reduceMotion: true, cast: () => [{ id: 'a', stage: {} }] });
        const round = game.round.riddle as { options: { zh: string }[]; art: unknown[] };
        const nodeNames: string[] = [];
        const labels: { text: string; inClue: boolean }[] = [];
        let clues = 0;
        const walk = (node: Fake, inClue: boolean): void => {
            nodeNames.push(node.name);
            const clue = inClue || node.name === 'Clue';
            if (node.name === 'Clue') clues++;
            const label = node.getComponent(cc.Label);
            if (label) labels.push({ text: label.string, inClue: clue });
            node.children.forEach((c) => walk(c, clue));
        };
        walk(parent, false);
        return { round, nodeNames, labels, clues };
    } finally {
        Math.random = random;
        for (const [proto, name] of added) delete proto[name];
    }
}

export function createLifeFestivalSuite(): TestSuite {
    const suite = new TestSuite('LifeFestival（春季節慶）');
    const plain = new Date(2026, 11, 24);

    suite.test('春季依遊戲年份輪流，一次一個；其他季節不辦', () => {
        assert.equals('fest_sp_1,fest_sp_2,fest_sp_3,fest_sp_1', [1, 2, 3, 4].map((y) => lifeFestivalOf(y, 1, plain, 0)).join(','));
        for (const season of [2, 3, 4]) assert.equals(null, lifeFestivalOf(1, season, plain, 0));
    });

    suite.test('撞到現實節慶或換季日，以現實日期為準', () => {
        assert.equals(null, lifeFestivalOf(1, 1, new Date(2027, 1, 20), 0), '元宵');
        assert.equals(null, lifeFestivalOf(1, 1, new Date(2027, 1, 4), 0), '立春');
        assert.equals('fest_sp_1', lifeFestivalOf(1, 1, new Date(2027, 1, 21), 0));
    });

    suite.test('節慶天氣蓋過原本天氣，節慶結束還原', () => {
        const base = { seasonIndex: 1, seatId: null };
        const normal = mapWeatherEffects(base, plain, null).join(',');
        for (const year of [1, 2, 3]) {
            const id = lifeFestivalOf(year, 1, plain, 0)!;
            assert.equals(FESTIVAL_WEATHER[id].join(','), mapWeatherEffects({ ...base, gameYear: year }, plain, null).join(','));
            assert.equals(false, mapWeatherRains({ ...base, gameYear: year }, plain, null));
        }
        const summer = { seasonIndex: 2, seatId: null };
        assert.equals(mapWeatherEffects(summer, plain, null).join(','), mapWeatherEffects({ ...summer, gameYear: 2 }, plain, null).join(','));
        const spring = new Date(2027, 1, 4);
        assert.equals(mapWeatherEffects(base, spring, null).join(','), mapWeatherEffects({ ...base, gameYear: 2 }, spring, null).join(','), '撞期不蓋');
        assert.equals(normal, mapWeatherEffects(base, plain, null).join(','));
        assert.equals('rain', mapWeatherEffects({ ...base, gameYear: 2 }, plain, '?weather=rain').join(','));
    });

    suite.test('每個節慶有動作與布置，布置落在街寬內', () => {
        const ground = { x: -900, y: -300, w: 1800, h: 200 };
        for (const year of [1, 2, 3]) {
            const id = lifeFestivalOf(year, 1, plain, 0)!;
            assert.equals(3, FESTIVAL_ACTS[id].length);
            const items = festivalDecor(id, ground, 720);
            assert.equals(true, items.length > 0 && items.every((i) => i.x > ground.x && i.x < ground.x + ground.w));
        }
    });

    suite.test('燈謎至少 9 題、每次元宵換一批、答案在選項裡', () => {
        assert.equals(true, FESTIVAL_RIDDLES.length >= 9);
        assert.equals(FESTIVAL_RIDDLES.length, new Set(FESTIVAL_RIDDLES.map((r) => r.clue.join('+'))).size);
        const none = {}; // 舊表情燈謎（新題庫不夠時的後備）
        const key = (year: number): string => riddlesOfYear(year).map((r) => r.answer).join(',');
        assert.equals(3, new Set([key(1), key(4), key(7)]).size);
        assert.equals(key(1), key(10), '輪完從頭');
        for (const roll of [0, 0.5, 0.99]) {
            const round = festivalRound('fest_sp_1', 1, 1, () => roll, '', none);
            assert.equals(riddlesOfYear(1)[1].answer, round.options[round.answer]);
            assert.equals(3, new Set(round.options).size);
        }
    });

    /** 每個圖示都假裝有圖 */
    const allArt: Record<string, RiddleArt> = {};
    for (const r of LANTERN_RIDDLES) for (const i of r.icons) allArt[i] = { path: 'x', copies: 1 };

    suite.test('題庫燈謎：扣住題與缺圖題不出；可出題不足 10 題沿用舊題、滿 10 題換新', () => {
        assert.equals(30, LANTERN_RIDDLES.length);
        assert.equals(30 - HELD_RIDDLE_IDS.length, playableRiddles(allArt).length);
        assert.equals(true, playableRiddles(allArt).every((r) => HELD_RIDDLE_IDS.indexOf(r.id) < 0));
        assert.equals(true, playableRiddles().every((r) => r.icons.every((i) => !!LANTERN_RIDDLE_ART[i])));
        const artFor = (count: number): Record<string, RiddleArt> => {
            const art: Record<string, RiddleArt> = {};
            for (const q of LANTERN_RIDDLES.slice(0, count)) for (const i of q.icons) art[i] = allArt[i];
            return art;
        };
        assert.equals(9, playableRiddles(artFor(9)).length);
        const old = festivalRound('fest_sp_1', 1, 0, () => 0, '', artFor(9));
        assert.equals(undefined, old.riddle);
        assert.equals(true, old.clue.length > 0);
        assert.equals(10, playableRiddles(artFor(10)).length);
        assert.equals(true, !!festivalRound('fest_sp_1', 1, 0, () => 0, '', artFor(10)).riddle);
    });

    suite.test('抽題不和上一題連續重複', () => {
        const bank = playableRiddles(allArt);
        for (const list of [bank, bank.slice(0, 2)]) {
            for (const last of list) {
                for (const roll of [0, 0.5, 0.999]) assert.equals(false, pickRiddle(list, last.id, () => roll).id === last.id);
            }
        }
        let last = '';
        for (let n = 0; n < 40; n++) {
            const id = festivalRound('fest_sp_1', 1, n, () => (n % 3) / 3, last, allArt).riddle!.id;
            assert.equals(false, id === last);
            last = id;
        }
    });

    suite.test('答案在按鈕上、答完有解釋卡且不蓋按鈕列以下；鍵與中文都在請求檔', () => {
        const zh = new Map(riddleRequests.requests.map((r) => [r.key, r.zhTW]));
        assert.equals(riddleRequests.requests.length, zh.size, '鍵不重複');
        for (const q of LANTERN_RIDDLES) {
            const keys = LANTERN_RIDDLE_KEYS[q.id];
            assert.equals([...q.options, q.why].join('|'), keys.map((k) => zh.get(k)).join('|'));
        }
        for (const roll of [0, 0.5, 0.99]) {
            const round = festivalRound('fest_sp_1', 1, 0, () => roll, '', allArt);
            const q = LANTERN_RIDDLES.find((r) => r.id === round.riddle!.id)!;
            assert.equals(q.answer, round.riddle!.options[round.answer].zh);
            assert.equals(q.why, round.riddle!.why.zh);
        }
        assert.equals(true, FESTIVAL_WHY_SEC >= 4);
        for (const [w, h] of [[390, 844], [720, 1280], [1280, 720]]) {
            const bottom = -h * 0.35;
            const r = festivalWhyRect(w, h, bottom);
            assert.equals(true, r.x >= -w / 2 && r.x + r.w <= w / 2 && r.y >= bottom);
            assert.equals(true, r.y + r.h <= festivalStageCenter(h).y - Math.min(w, h) * 0.21, '不壓大圖示');
            // 最長的解釋換行後放得下
            const font = Math.round(Math.min(w, h) * 0.045);
            const perLine = Math.floor((r.w - font * 1.2) / font);
            const longest = Math.max(...LANTERN_RIDDLES.map((q) => q.why.length));
            assert.equals(true, Math.ceil(longest / perLine) * font * 1.3 <= r.h);
        }
        const view = fs.readFileSync(path.join(process.cwd(), 'assets/scripts/ui/life/cocos/LifeFestivalGame.ts'), 'utf8');
        assert.equals(true, view.includes('this.showWhy(round.riddle.why'));
    });

    suite.test('對照表的圖檔都存在，結尾和匯入型別相符', () => {
        for (const name of Object.keys(LANTERN_RIDDLE_ART)) {
            const res = LANTERN_RIDDLE_ART[name].path;
            const cut = res.lastIndexOf('/');
            const file = path.join(process.cwd(), 'assets/resources', `${res.slice(0, cut)}.png`);
            assert.equals(true, fs.existsSync(file), res);
            const meta = JSON.parse(fs.readFileSync(`${file}.meta`, 'utf8')) as { subMetas: Record<string, { name: string }> };
            assert.equals(true, Object.keys(meta.subMetas).some((k) => meta.subMetas[k].name === res.slice(cut + 1)), res);
        }
    });

    suite.test('現有圖可出 13 題，已換新題庫', () => {
        assert.equals('01,03,04,05,06,08,09,10,11,14,17,18,29', playableRiddles().map((r) => r.id.slice(4)).join(','));
        assert.equals(true, !!festivalRound('fest_sp_1', 1, 0, () => 0).riddle);
    });

    suite.test('謎面只有圖：作答前畫面上的節點名與文字都不露出圖示名', () => {
        const names: string[] = [];
        for (const r of LANTERN_RIDDLES) for (const i of r.icons) names.push(i);
        for (const k of Object.keys(LANTERN_RIDDLE_ART)) assert.equals(true, /^[\x21-\x7e]+$/.test(LANTERN_RIDDLE_ART[k].path), '圖檔路徑用英文名');
        const total = playableRiddles().length;
        for (let n = 0; n < total; n++) {
            const seen = openRiddle((n + 0.5) / total);
            const options = seen.round.options.map((o) => o.zh).sort().join('|');
            assert.equals(options, seen.labels.map((l) => l.text).sort().join('|'), '只有三顆選項有字');
            assert.equals(false, seen.labels.some((l) => l.inClue));
            assert.equals(seen.round.art.length, seen.clues);
            assert.equals(false, seen.nodeNames.some((node) => names.some((i) => node.indexOf(i) >= 0)));
        }
    });

    suite.test('猜中全場連跳；猜錯三種反應輪替', () => {
        const round = festivalRound('fest_sp_1', 1, 0, () => 0);
        assert.equals(true, festivalOutcome(round, round.answer, 0).everyone);
        const wrong = [0, 1, 2].map((m) => JSON.stringify(festivalOutcome(round, 1, m).beats));
        assert.equals(3, new Set(wrong).size);
    });

    suite.test('花瓣飄的方向就是答案', () => {
        for (const roll of [0, 0.5, 0.99]) {
            const round = festivalRound('fest_sp_2', 2, 0, () => roll);
            const end = petalAt(round.answer, 1, 0);
            const seen = end.x < -0.5 ? 0 : end.x > 0.5 ? 2 : end.y > 0.5 ? 1 : -1;
            assert.equals(round.answer, seen);
            assert.equals(false, JSON.stringify(festivalOutcome(round, seen, 0)) === JSON.stringify(festivalOutcome(round, (seen + 1) % 3, 0)));
        }
    });

    suite.test('三個攤位各演各的；限時 10 秒；直拿按鈕更大且在畫面內', () => {
        const round = festivalRound('fest_sp_3', 3, 0, () => 0);
        assert.equals(3, new Set([0, 1, 2].map((i) => JSON.stringify(festivalOutcome(round, i, 0).beats))).size);
        assert.equals(10, FESTIVAL_ASK_SEC);
        assert.equals(true, FESTIVAL_ASK_SEC + FESTIVAL_REACT_SEC <= 14);
        const tall = festivalButtons(720, 1280, -500);
        assert.equals(true, tall[0].w > festivalButtons(1280, 720, -250)[0].w);
        assert.equals(true, tall[0].x >= -360 && tall[2].x + tall[2].w <= 360);
    });

    suite.test('只辦每季開頭 3 天：第 3 天最後一個時段還在，第 4 天沒有、天氣還原', () => {
        assert.equals('fest_sp_2', lifeFestivalOf(2, 1, plain, 14), '第 3 天第一時段');
        assert.equals('fest_sp_2', lifeFestivalOf(2, 1, plain, 20), '第 3 天最後時段');
        assert.equals(null, lifeFestivalOf(2, 1, plain, 21), '第 4 天');
        const base = { seasonIndex: 1, seatId: null };
        const state = { ...base, gameYear: 2 };
        assert.equals('sakura', mapWeatherEffects({ ...state, slotSeq: 20 }, plain, null).join(','));
        // 正常春天要照常下雨
        const rainy = Array.from({ length: 200 }, (_, i) => new Date(2027, 2, 1 + i)).find((d) => mapWeatherRains({ ...state, slotSeq: 21 }, d, null))!; // 天氣種子含遊戲年，找雨天要用同一年
        assert.equals(false, mapWeatherRains({ ...state, slotSeq: 20 }, rainy, null));
        assert.equals(true, mapWeatherRains({ ...state, slotSeq: 21 }, rainy, null));
    });

    return suite;
}
