/**
 * RedLetterWebParity — 紅顏書信網頁版與遊戲版（core）拼信逐字相同
 *
 * 比對方式：同一組情況、同一個種子、同一份 history／recent，
 * 分別走「遊戲 core（直接 import TS）」與「網頁打包後的 bundle（vm 沙盒）」，
 * 比較信文、段落、段落 id、往事、回法與信任，必須逐字一致。
 *
 * 另含最小防線：沒勾的往事不出現、第 1／3 封無往事時有替代開頭。
 * 單檔執行：npx ts-node --transpile-only --project tsconfig.test.json tests/RedLetterWebParity.test.ts
 */
import { assert, TestSuite } from './TestRunner';
import {
    composeRedLetter,
    makeRedLetterRng,
    type RedLetterComposeResult,
    type RedLetterContent,
    type RedLetterEventKind,
    type RedLetterSituation,
} from '../assets/scripts/core/systems/RedLetterComposer';
import type { RedLetterEntry } from '../assets/scripts/core/systems/RedLetterLogic';
import { canRomance } from '../assets/scripts/core/systems/RedLetterLogic';
import { computeAttitude, type RedLetterAttitudeResult } from '../assets/scripts/core/systems/RedLetterAttitude';

/** 遊戲端一律帶態度：依情況算態度（沒有互動紀錄，今天第 100 日） */
function attOf(sit: RedLetterSituation): RedLetterAttitudeResult {
    return computeAttitude({ friendship: sit.friendship, trust: sit.trust, mood: sit.mood as 'high' | 'normal' | 'low', lastInteractionDay: null, today: 100 });
}

const build = require('../tools_node/red-letter-web/build.js') as {
    readContent: () => { sample: unknown; segments: unknown; layout: unknown };
    buildCoreBundle: () => string;
    evalCoreBundle: (src: string) => {
        logic: unknown;
        composer: { composeRedLetter: (input: unknown) => RedLetterComposeResult; makeRedLetterRng: (seed: number) => () => number };
    };
};

const PERSONS = ['huang_yueying', 'sun_shangxiang'];
const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
const MOODS = ['high', 'normal', 'low'] as const;
const EVENTS: RedLetterEventKind[] = ['work', 'gift', 'battle', 'festival', 'neglect', 'quarrel'];

/** 固定測試用的 PRNG（只用來產生測試情況，與拼信 rng 分開） */
function lcg(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function randomSituation(r: () => number, personId: string, seq: number): RedLetterSituation {
    const events = EVENTS.filter(() => r() < 0.4);
    return {
        personId,
        seq,
        season: SEASONS[Math.floor(r() * 4)],
        friendship: Math.floor(r() * 100),
        trust: Math.floor(r() * 100),
        mood: MOODS[Math.floor(r() * 3)],
        events,
        playerAge: r() < 0.5 ? null : 18 + Math.floor(r() * 20),
        personAge: r() < 0.5 ? null : 18 + Math.floor(r() * 20),
    };
}

function randomHistory(r: () => number, seq: number): RedLetterEntry[] {
    const out: RedLetterEntry[] = [];
    for (let s = 1; s < seq; s++) {
        out.push(r() < 0.8 ? { seq: s, choice: Math.floor(r() * 3) } : { seq: s });
    }
    return out;
}

/** 網頁版與遊戲版都走同一個 compose 流程，這裡把結果壓成可比對的字串 */
function digest(res: RedLetterComposeResult): string {
    return JSON.stringify({
        text: res.text,
        lines: res.lines,
        usedEvents: res.usedEvents,
        segIds: res.segIds,
        choices: res.choices,
        trust: res.trust,
        kinds: res.kinds,
        recentRelaxed: res.recentRelaxed,
        toneFallback: res.toneFallback,
        mode: res.mode,
    });
}

type Outcome = { ok: true; value: RedLetterComposeResult } | { ok: false; error: string };

/** 拼不出（必有段池子不夠）也要兩邊一致：比較結果或錯誤訊息 */
function safe(fn: () => RedLetterComposeResult): Outcome {
    try {
        return { ok: true, value: fn() };
    } catch (e) {
        return { ok: false, error: String(e) };
    }
}

function outKey(o: Outcome): string {
    return o.ok ? digest(o.value) : 'THROW ' + o.error;
}

export function createRedLetterWebParitySuite(): TestSuite {
    const suite = new TestSuite('RedLetterWebParity');
    const content = build.readContent() as unknown as RedLetterContent;
    const bundle = build.evalCoreBundle(build.buildCoreBundle());

    suite.test('同情況同種子：網頁 bundle 與遊戲 core 逐字相同（主線與六段拼信，共 400 組）', () => {
        const r = lcg(20261228);
        let compared = 0;
        for (let i = 0; i < 400; i++) {
            const personId = PERSONS[i % PERSONS.length];
            const seq = 1 + Math.floor(r() * 12);
            const situation = randomSituation(r, personId, seq);
            const history = randomHistory(r, seq);
            const recent: string[][] = [];
            const seed = 1000 + i * 37;

            const coreOut = composeRedLetter({
                content,
                situation,
                history,
                recent,
                rng: makeRedLetterRng(seed),
                attitude: attOf(situation),
            });
            const webOut = bundle.composer.composeRedLetter({
                content,
                situation,
                history,
                recent,
                rng: bundle.composer.makeRedLetterRng(seed),
                attitude: attOf(situation),
            });
            assert.equals(digest(coreOut), digest(webOut), `第 ${i} 組 ${personId} #${seq} 應逐字相同`);
            compared++;
        }
        assert.equals(400, compared, '比對組數');
    });

    suite.test('同情況同種子：連續多封（含 recent 與回法接續）網頁與遊戲一致', () => {
        for (const personId of PERSONS) {
            const situation: RedLetterSituation = {
                personId, seq: 1, season: 'autumn', friendship: 50, trust: 40, mood: 'normal',
                events: ['work', 'gift', 'festival'], playerAge: 25, personAge: 25,
            };
            const history: RedLetterEntry[] = [];
            const recentCore: string[][] = [];
            const recentWeb: string[][] = [];
            for (let seq = 1; seq <= 12; seq++) {
                const sit = { ...situation, seq };
                const seed = 7 + seq * 101;
                const oc = safe(() => composeRedLetter({ content, situation: sit, history, recent: recentCore, rng: makeRedLetterRng(seed), attitude: attOf(sit) }));
                const ow = safe(() => bundle.composer.composeRedLetter({
                    content, situation: sit, history, recent: recentWeb, rng: bundle.composer.makeRedLetterRng(seed), attitude: attOf(sit),
                }));
                assert.equals(outKey(oc), outKey(ow), `${personId} 第 ${seq} 封應逐字相同`);
                if (oc.ok) {
                    recentCore.push(oc.value.segIds);
                    history.push({ seq, choice: seq % 3 });
                }
                if (ow.ok) recentWeb.push(ow.value.segIds);
            }
        }
    });

    suite.test('沒勾的往事絕不出現在信裡（只檢查往事標籤是否為已勾的子集）', () => {
        const r = lcg(99);
        for (let i = 0; i < 200; i++) {
            const personId = PERSONS[i % 2];
            const seq = 1 + Math.floor(r() * 12);
            const sit = randomSituation(r, personId, seq);
            const res = composeRedLetter({ content, situation: sit, history: randomHistory(r, seq), recent: [], rng: makeRedLetterRng(i + 1), attitude: attOf(sit) });
            for (const used of res.usedEvents) {
                assert.isTrue(sit.events.indexOf(used) >= 0, `第 ${i} 組用到未勾的往事 ${used}`);
            }
            for (const k of EVENTS) {
                if (sit.events.indexOf(k) >= 0) continue;
                const label = content.segments.events[k].label;
                assert.isFalse(res.text.indexOf(label) >= 0, `第 ${i} 組出現未勾往事字句 ${k}`);
            }
        }
    });

    suite.test('第 1、3 封無往事時走替代開頭，不卡住、不留空', () => {
        for (const personId of PERSONS) {
            for (const seq of [1, 3]) {
                const sit: RedLetterSituation = {
                    personId, seq, season: 'spring', friendship: 60, trust: 40, mood: 'normal',
                    events: [], playerAge: null, personAge: null,
                };
                const res = composeRedLetter({ content, situation: sit, history: [], recent: [], rng: makeRedLetterRng(3), attitude: attOf(sit) });
                assert.isTrue(res.text.length > 0, `${personId} #${seq} 不應為空`);
                assert.isFalse(/\{(?!(smile|wink|sweat|think|sparkle|tea)\})\w+\}/.test(res.text), `${personId} #${seq} 不應留未替換佔位符`);
                assert.equals(0, res.usedEvents.length, `${personId} #${seq} 不應提往事`);
            }
        }
    });

    // 門檻規則：共用門檻 ADULT_ONLY_AGE=18（shared/rules/AgeGate.ts，087dcbd5ba 起由 20 改為 18）
    suite.test('姑娘貼圖：愛心眼只給滿 18 歲（共用門檻 ADULT_ONLY_AGE=18；不明 null 不給；30 為正常年齡可給）；不給時用小花替代', () => {
        const stickers = require('../tools_node/red-letter-web/stickers.js') as {
            heartEyesAllowed: (age: unknown, canRomanceFn: (a: unknown) => boolean) => boolean;
            stickerFor: (code: string, art: unknown, opts: { heartEyesOk: boolean }) => { key: string; file: string } | null;
            stickerForLetter: (args: Record<string, unknown>) => { key: string; file: string } | null;
        };
        const art = (content as unknown as { layout: { letterArt: unknown } }).layout.letterArt;
        assert.isFalse(stickers.heartEyesAllowed(null, canRomance as (a: unknown) => boolean), '不明年齡不給愛心眼');
        assert.isFalse(stickers.heartEyesAllowed(null, canRomance as (a: unknown) => boolean), 'null 為不明，不給愛心眼');
        assert.isTrue(stickers.heartEyesAllowed(30, canRomance as (a: unknown) => boolean), '30 為正常年齡（860d91f9 起不再當不明），滿 18 即給');
        assert.isFalse(stickers.heartEyesAllowed(17, canRomance as (a: unknown) => boolean), '未滿 18 不給愛心眼（ADULT_ONLY_AGE=18）');
        assert.isTrue(stickers.heartEyesAllowed(18, canRomance as (a: unknown) => boolean), '滿 18 才給愛心眼（ADULT_ONLY_AGE=18）');
        assert.isTrue(stickers.heartEyesAllowed(25, canRomance as (a: unknown) => boolean), '滿 20 才給愛心眼');

        const off = stickers.stickerFor('sparkle', art, { heartEyesOk: false });
        assert.equals('小花', off?.key, '愛心眼不給時應改用小花');
        const on = stickers.stickerFor('sparkle', art, { heartEyesOk: true });
        assert.equals('愛心眼', on?.key, '允許時 sparkle 用愛心眼');

        const base = { letterArt: art, personId: 'huang_yueying', seq: 3, text: '信文 {sparkle} 尾', canRomance: canRomance as (a: unknown) => boolean };
        for (const seq of [3, 6, 9]) {
            const hidden = stickers.stickerForLetter({ ...base, seq, personAge: null });
            assert.isFalse(hidden?.key === '愛心眼', `第 ${seq} 封年齡不明不應出現愛心眼`);
            const shown = stickers.stickerForLetter({ ...base, seq, personAge: 25 });
            assert.equals('愛心眼', shown?.key, `第 ${seq} 封滿 20 歲應出現愛心眼`);
        }
        assert.equals(null, stickers.stickerForLetter({ ...base, seq: 4, personAge: 25 }), '非每 3 封不附貼圖');
        assert.equals(null, stickers.stickerForLetter({ ...base, personId: 'sun_shangxiang', personAge: 25 }), '孫尚香本輪不套貼圖');
    });

    suite.test('貼圖名單：名單內的表情代號可畫成貼圖；名單外的大括號視為失敗', () => {
        const stickers = require('../tools_node/red-letter-web/stickers.js') as {
            stickerFor: (code: string, art: unknown, opts: { heartEyesOk: boolean }) => { key: string; file: string } | null;
        };
        const art = (content as unknown as { layout: { letterArt: unknown } }).layout.letterArt;
        const LIST = ['smile', 'wink', 'sweat', 'think', 'sparkle', 'tea'];
        // 與 audit.js PH_OUT 同一條規則：名單外的 {xxx} 才算失敗（表情代號放行）
        const outRe = /\{(?!(smile|wink|sweat|think|sparkle|tea)\})\w+\}/;
        for (const code of LIST) {
            assert.isTrue(stickers.stickerFor(code, art, { heartEyesOk: false }) !== null, `名單內 ${code} 應有貼圖`);
            assert.isFalse(outRe.test(`信文 {${code}} 尾`), `名單內 {${code}} 應通過`);
        }
        for (const bad of ['{foo}', '{lastWork}', '{prevReplyLine}']) {
            assert.isTrue(outRe.test(`信文 ${bad} 尾`), `名單外 ${bad} 應失敗`);
        }
        assert.equals(null, stickers.stickerFor('foo', art, { heartEyesOk: false }), '名單外代號不畫貼圖');
    });

    return suite;
}

if (require.main === module) {
    createRedLetterWebParitySuite()
        .run()
        .then((results) => {
            const failed = results.filter((r) => !r.passed);
            for (const f of failed) process.stdout.write(`FAIL ${f.caseName}: ${f.error ?? ''}\n`);
            process.stdout.write(`RedLetterWebParity: ${results.length - failed.length}/${results.length} passed\n`);
            process.exit(failed.length === 0 ? 0 : 1);
        });
}
