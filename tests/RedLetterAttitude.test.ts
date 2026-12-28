/**
 * RedLetterAttitude — 紅顏書信態度第二版測試
 * 涵蓋：態度四級分界、冷淡不提問、冷淡主線順延、重大事件本季或上一季窗口、優先序與避重、
 * 沒發生的事不出現、玩家常做的事門檻、近四季有互動時至少提到一段。
 * 單檔執行：npx ts-node --transpile-only --project tsconfig.test.json tests/RedLetterAttitude.test.ts
 */
import { assert, TestSuite } from './TestRunner';
import {
    computeAttitude,
    FINE_TONE_MAP,
    hasRecentInteraction,
    isKnownTone,
    lastInteractionOf,
    majorEventKey,
    pendingMajorEvent,
    playerHabit,
    type RedLetterMajorKind,
    standardTonesOf,
    STANDARD_TONES,
    topicPlanFor,
    type RedLetterAttitudeInput,
} from '../assets/scripts/core/systems/RedLetterAttitude';
import { majorForLetter, type RedLetterGameSource } from '../assets/scripts/core/systems/RedLetterGameBridge';
import {
    composeRedLetter,
    composeShortNote,
    quietOkForNoJoke,
    composeLetterWithNoteFallback,
    isSingleNoteSentence,
    closeTierFirst,
    majorCandidates,
    makeRedLetterRng,
    type RedLetterComposeInput,
    type RedLetterComposeResult,
    type RedLetterContent,
    type RedLetterEventKind,
    type RedLetterSituation,
} from '../assets/scripts/core/systems/RedLetterComposer';
import { canRomance } from '../assets/scripts/core/systems/RedLetterLogic';
import { ADULT_ONLY_AGE } from '../assets/scripts/shared/rules/AgeGate';
import type { RedLetterEntry, RedLetterInteraction } from '../assets/scripts/core/systems/RedLetterLogic';
import type { RedLetterSegmentEntry } from '../assets/scripts/core/systems/RedLetterComposer';
import { GENERIC_MAJOR_LINES } from '../assets/scripts/core/systems/RedLetterComposer';

const build = require('../tools_node/red-letter-web/build.js') as { readContent: () => unknown };
const CONTENT = build.readContent() as unknown as RedLetterContent;
const EVENTS: RedLetterEventKind[] = ['work', 'gift', 'battle', 'festival', 'neglect', 'quarrel'];

/** 測試用假內容：把主線態度句與重大事件句換成live文字（不改真實資料檔） */
function fakeLiveContent(): RedLetterContent {
    const c = JSON.parse(JSON.stringify(CONTENT)) as RedLetterContent;
    const ma = c.segments.mainAttitude ?? {};
    for (const lv of ['normal', 'friendly', 'close'] as const) {
        ma.sun_shangxiang = { ...(ma.sun_shangxiang ?? {}), [lv]: { open: `測試開頭${lv}`, close: `測試結尾${lv}` } };
    }
    c.segments.mainAttitude = ma;
    return c;
}

/** 測試用假內容：拿掉某種大事的全部專屬句，用來驗「沒有可用句時退通用句」 */
function contentWithoutMajor(kind: RedLetterMajorKind): RedLetterContent {
    const c = JSON.parse(JSON.stringify(CONTENT)) as RedLetterContent;
    for (const pool of Object.values(c.segments.extras ?? {})) pool.major = pool.major.filter((x) => x.major !== kind);
    return c;
}

/** 測試用假內容：拿掉分態度的「最近互動」句池，走固定句（總PM 裁定 1 的固定字句） */
function contentWithoutRecentPool(): RedLetterContent {
    const c = JSON.parse(JSON.stringify(CONTENT)) as RedLetterContent;
    delete c.segments.recentLines;
    return c;
}

/** 黃月英喪事的友好句（親近層沒有自己的池與 warm 句時，依取層順序用 friendly） */
/** 親近（close）自己的大事池也算友好池之外的正確來源（68 句匯入後，親近有自己的喪事句） */
function hyyFuneralClose(): string[] {
    return (CONTENT.segments.extras?.huang_yueying?.major ?? [])
        .filter((x) => x.major === 'funeral' && x.attitude === 'close').map((x) => x.text);
}
function hyyFuneralFriendly(): string[] {
    return (CONTENT.segments.extras?.huang_yueying?.major ?? [])
        .filter((x) => x.major === 'funeral' && x.attitude === 'friendly').map((x) => x.text);
}

function attInput(over: Partial<RedLetterAttitudeInput>): RedLetterAttitudeInput {
    return { friendship: 0, trust: 0, mood: 'normal', lastInteractionDay: null, today: 100, ...over };
}

function situationOf(personId: string, seq: number, events: RedLetterEventKind[]): RedLetterSituation {
    return {
        personId,
        seq,
        season: 'autumn',
        friendship: 60,
        trust: 50,
        mood: 'normal',
        events,
        playerAge: 25,
        personAge: 25,
    };
}

function composeWith(
    personId: string,
    seq: number,
    events: RedLetterEventKind[],
    extra: Partial<RedLetterComposeInput>,
    rngSeed: number,
): RedLetterComposeResult {
    return composeRedLetter({
        content: CONTENT,
        situation: situationOf(personId, seq, events),
        history: [] as RedLetterEntry[],
        recent: [],
        rng: makeRedLetterRng(rngSeed),
        ...extra,
    });
}

function coldAtt0() {
    return computeAttitude(attInput({ friendship: 0, trust: 0, lastInteractionDay: null }));
}

export function createRedLetterAttitudeSuite(): TestSuite {
    const suite = new TestSuite('RedLetterAttitude');

    suite.test('態度四級分界：69 冷淡、70 普通（交情 ×0.5）', () => {
        assert.equals('cold', computeAttitude(attInput({ friendship: 69 })).level);
        assert.equals('normal', computeAttitude(attInput({ friendship: 70 })).level);
    });

    suite.test('態度四級分界：普通 → 友好 → 親近', () => {
        // 交情 100（50）＋ 信任 50（10）＝ 60 → 友好；信任 49 → 59.8 → 普通
        assert.equals('friendly', computeAttitude(attInput({ friendship: 100, trust: 50 })).level);
        assert.equals('normal', computeAttitude(attInput({ friendship: 100, trust: 49 })).level);
        // 交情 100＋信任 100（20）＝ 70；加上 7 天內互動（+30）＝ 100 → 親近；沒有互動 → 友好
        assert.equals('close', computeAttitude(attInput({ friendship: 100, trust: 100, lastInteractionDay: 95 })).level);
        assert.equals('friendly', computeAttitude(attInput({ friendship: 100, trust: 100 })).level);
    });

    suite.test('心情低落會把態度往下拉，原因會寫出來', () => {
        const low = computeAttitude(attInput({ friendship: 80, trust: 50, mood: 'low', lastInteractionDay: 99 }));
        const normal = computeAttitude(attInput({ friendship: 80, trust: 50, mood: 'normal', lastInteractionDay: 99 }));
        assert.isTrue(low.score < normal.score, '低落分數較低');
        assert.isTrue(low.reasons.some((r) => r.indexOf('低落') >= 0), '原因列出心情');
    });

    suite.test('話題計畫：冷淡 ≤2 段、不提問、可能不回；親近以你為主並會關心', () => {
        const cold = topicPlanFor('cold');
        assert.isTrue(cold.maxParagraphs <= 2, '冷淡至多 2 段');
        assert.isFalse(cold.allowQuestion, '冷淡不提問');
        assert.isTrue(cold.mayNoReply, '冷淡可能不回');
        assert.equals(1, cold.selfShare, '冷淡只講自己');
        const close = topicPlanFor('close');
        assert.isTrue(close.selfShare < 0.5, '親近以你為主');
        assert.isTrue(close.caresFirst, '親近會主動關心');
    });

    suite.test('冷淡信：整封不提問、不回法段、至多 2 段（多種子）', () => {
        for (let seed = 1; seed <= 40; seed++) {
            const r = composeWith('huang_yueying', 9, ['work', 'battle'], {
                attitude: computeAttitude(attInput({ friendship: 10, trust: 10 })),
            }, seed);
            assert.isTrue(r.lines.length <= 2, `seed ${seed}: 段數 ${r.lines.length}`);
            assert.isTrue(r.lines.every((l) => l.slot !== 'question' && l.slot !== 'reply'), `seed ${seed}: 不提問也不接回法`);
        }
    });

    suite.test('冷淡主線順延：不產生信文、序號不推進（postponed）', () => {
        const r = composeRedLetter({
            content: CONTENT,
            situation: situationOf('huang_yueying', 2, []),
            history: [],
            recent: [],
            rng: makeRedLetterRng(1),
            attitude: computeAttitude(attInput({ friendship: 5 })),
        });
        assert.isTrue(r.postponed, '冷淡主線順延');
        assert.equals('', r.text, '無信文');
    });

    suite.test('主線非冷淡：依態度加開頭與結尾（假內容注入）', () => {
        const r = composeRedLetter({
            content: fakeLiveContent(),
            situation: situationOf('sun_shangxiang', 1, []),
            history: [],
            recent: [],
            rng: makeRedLetterRng(1),
            attitude: computeAttitude(attInput({ friendship: 90, trust: 50 })),
        });
        assert.isFalse(r.postponed, '非冷淡不順延');
        assert.equals('attitude-open', r.lines[0].slot, '有態度開頭');
        assert.equals('attitude-close', r.lines[r.lines.length - 1].slot, '有態度結尾');
    });

    suite.test('主線非冷淡：真實內容仍是佔位時，態度句整句略過、不出空白段、不外露佔位字', () => {
        const r = composeRedLetter({
            content: CONTENT,
            situation: situationOf('sun_shangxiang', 1, []),
            history: [],
            recent: [],
            rng: makeRedLetterRng(1),
            attitude: computeAttitude(attInput({ friendship: 90, trust: 50 })),
        });
        assert.isFalse(r.lines.some((l) => l.slot === 'attitude-open' || l.slot === 'attitude-close'), '佔位態度句不進信');
        assert.isTrue(r.lines.every((l) => l.text.trim().length > 0), '無空白段');
        assert.isTrue(r.text.indexOf('待 Antigravity') < 0, '佔位字樣不外露');
    });

    suite.test('重大事件：依優先序取一件、提過就不再重提', () => {
        const events = [
            { kind: 'battle-win' as const, day: 80 },
            { kind: 'promotion' as const, day: 95 },
        ];
        const p = pendingMajorEvent(events, 100, []);
        assert.equals('battle-win', p!.kind, '勝仗優先於升遷');
        const after = pendingMajorEvent(events, 100, [majorEventKey(events[0])]);
        assert.equals('promotion', after!.kind, '提過的不再提，改取另一件');
        assert.isTrue(pendingMajorEvent(events, 100, events.map(majorEventKey)) === null, '全部提過則無');
    });

    suite.test('重大事件只看本季或上一季；窗外與未來事件不提', () => {
        const today = 9 * 90 + 10; // 第 9 季第 11 日
        assert.isTrue(pendingMajorEvent([{ kind: 'wedding', day: 9 * 90 + 1 }], today, []) !== null, '本季內');
        assert.isTrue(pendingMajorEvent([{ kind: 'wedding', day: 8 * 90 + 80 }], today, []) !== null, '上一季內');
        assert.isTrue(pendingMajorEvent([{ kind: 'wedding', day: 7 * 90 + 89 }], today, []) === null, '前兩季（窗外）不提');
        assert.isTrue(pendingMajorEvent([{ kind: 'wedding', day: 1 }], 400, []) === null, '遠於兩季不提');
        assert.isTrue(pendingMajorEvent([{ kind: 'wedding', day: today + 5 }], today, []) === null, '未來事件不提');
    });

    suite.test('重大事件依優先序只取一件：喪事 > 成婚 > 戰敗 > 勝仗；同級取最近', () => {
        const today = 9 * 90 + 10;
        const pick = (evs: Array<{ kind: RedLetterMajorKind; day: number }>) => pendingMajorEvent(evs, today, [])!.kind;
        assert.equals('funeral', pick([{ kind: 'battle-win', day: 9 * 90 + 5 }, { kind: 'funeral', day: 8 * 90 + 1 }]), '喪事壓過較新的勝仗');
        assert.equals('wedding', pick([{ kind: 'battle-loss', day: 9 * 90 + 5 }, { kind: 'wedding', day: 8 * 90 + 1 }]), '成婚壓過戰敗');
        assert.equals('battle-loss', pick([{ kind: 'battle-win', day: 9 * 90 + 5 }, { kind: 'battle-loss', day: 8 * 90 + 1 }]), '戰敗壓過勝仗');
        assert.equals('battle-win', pick([{ kind: 'promotion', day: 9 * 90 + 5 }, { kind: 'battle-win', day: 8 * 90 + 1 }]), '勝仗壓過升遷');
        const p = pendingMajorEvent([{ kind: 'battle-win', day: 9 * 90 + 2 }, { kind: 'battle-win', day: 9 * 90 + 7 }], today, []);
        assert.equals(9 * 90 + 7, p!.day, '同級取最近');
    });

    suite.test('majorForLetter：沒有候選（null）不提；窗外不提；最近兩封已有大事不提；較早的大事信不擋', () => {
        const today = 9 * 90 + 10;
        const src = (evs: unknown) => ({ majorEvents: () => evs }) as unknown as RedLetterGameSource;
        const plain = [{ seq: 1 }, { seq: 2 }];
        assert.isTrue(majorForLetter({} as RedLetterGameSource, 'x', today, plain) === null, '沒有 majorEvents 介面回 null');
        assert.isTrue(majorForLetter(src(null), 'x', today, plain) === null, '沒有紀錄（null）不提');
        assert.isTrue(majorForLetter(src([]), 'x', today, plain) === null, '空陣列不提');
        assert.isTrue(majorForLetter(src([{ kind: 'funeral', day: 7 * 90 }]), 'x', today, plain) === null, '窗外不提');
        assert.isTrue(majorForLetter(src([{ kind: 'funeral', day: 9 * 90 + 1 }]), 'x', today, [{ seq: 1, major: true }, { seq: 2 }]) === null, '最近兩封已有大事不再提');
        const older = majorForLetter(src([{ kind: 'funeral', day: 9 * 90 + 1 }]), 'x', today, [{ seq: 1, major: true }, { seq: 2 }, { seq: 3 }]);
        assert.equals('funeral', older!.kind, '大事信已不在最近兩封，不擋');
    });

    suite.test('沒發生的重大事件不會出現在信裡', () => {
        for (let seed = 1; seed <= 30; seed++) {
            const r = composeWith('sun_shangxiang', 9, [], {
                attitude: computeAttitude(attInput({ friendship: 90, trust: 80, lastInteractionDay: 99 })),
                major: null,
            }, seed);
            assert.isTrue(r.segIds.every((id) => id.indexOf('att.major.') !== 0), `seed ${seed}: 無重大事件段`);
            assert.equals(null, r.majorKey, `seed ${seed}: majorKey 為 null`);
        }
    });

    suite.test('重大事件有發生時，信裡提到且記下 key（注入假重大事件句）', () => {
        const c = JSON.parse(JSON.stringify(CONTENT)) as RedLetterContent;
        const fakeSeg = { id: 'seg.hyy.major.test.school-grad', tone: 'warm', text: '測試重大事件句', major: 'school-grad', season: 'any', trustRange: [0, 100], canFollowTones: ['calm', 'warm', 'lively', 'dry', 'tender'] };
        c.segments.extras!.huang_yueying.major = [fakeSeg as unknown as RedLetterSegmentEntry];
        const pending = pendingMajorEvent([{ kind: 'school-grad', day: 90 }], 100, []);
        const r = composeRedLetter({
            content: c,
            situation: situationOf('huang_yueying', 9, []),
            history: [],
            recent: [],
            rng: makeRedLetterRng(5),
            attitude: computeAttitude(attInput({ friendship: 90, trust: 80, lastInteractionDay: 99 })),
            major: pending,
        });
        assert.equals(pending!.key, r.majorKey, 'majorKey 回傳');
        assert.isTrue(r.segIds.indexOf('seg.hyy.major.test.school-grad') >= 0, '信中有重大事件段');
        assert.isTrue(r.mentioned, '算作提到');
    });

    suite.test('重大事件專屬句仍佔位：改用通用事實句（第 8 點），不出佔位字、不出空白段', () => {
        // 黃月英 funeral 已補 friendly 句，親近層依序會先用它；通用句備援改用拿掉喪事專屬句的假內容驗
        const pending = pendingMajorEvent([{ kind: 'funeral', day: 90 }], 100, []);
        const r = composeRedLetter({
            content: contentWithoutMajor('funeral'),
            situation: situationOf('huang_yueying', 9, []),
            history: [],
            recent: [],
            rng: makeRedLetterRng(5),
            attitude: computeAttitude(attInput({ friendship: 90, trust: 80, lastInteractionDay: 99 })),
            major: pending,
        });
        assert.equals(pending!.key, r.majorKey, '通用事實句也算提到，記 key');
        assert.isTrue(r.text.indexOf(GENERIC_MAJOR_LINES['funeral']) >= 0, '信中有通用事實句');
        assert.isTrue(r.text.indexOf('待 Antigravity') < 0, '佔位字樣不外露');
        assert.isTrue(r.lines.every((l) => l.text.trim().length > 0), '無空白段');
    });

    suite.test('過世那封：安靜句（友好句或通用句）、不出貼圖、不出玩笑與邀約', () => {
        const pending = pendingMajorEvent([{ kind: 'funeral', day: 90 }], 100, []);
        for (let seed = 1; seed <= 40; seed++) {
            const real = seed <= 20;
            const r = composeRedLetter({
                content: real ? CONTENT : contentWithoutMajor('funeral'),
                situation: { ...situationOf('huang_yueying', 9, []), mood: 'high' },
                history: [],
                recent: [],
                rng: makeRedLetterRng(seed),
                attitude: computeAttitude(attInput({ friendship: 90, trust: 80, lastInteractionDay: 99 })),
                major: pending,
            });
            const want = real ? [...hyyFuneralFriendly(), ...hyyFuneralClose()] : [GENERIC_MAJOR_LINES.funeral];
            assert.isTrue(want.length > 0 && want.some((t) => r.text.indexOf(t) >= 0), `seed ${seed} 應有過世${real ? '友好' : '通用'}句`);
            assert.isFalse(/\{(smile|wink|sweat|think|sparkle|tea)\}/.test(r.text), `seed ${seed} 過世信不附貼圖代號`);
            assert.isFalse(/邀|來玩|一起|改天|下次/.test(r.text), `seed ${seed} 過世信不邀約`);
        }
    });

    suite.test('心情沒有值：不選有心情色彩（lively）的句子', () => {
        const lively = new Set<string>();
        for (const pool of Object.values(CONTENT.segments.people.huang_yueying)) {
            for (const seg of pool as RedLetterSegmentEntry[]) if (seg.tone === 'lively') lively.add(seg.id);
        }
        assert.isTrue(lively.size > 0, '池子內要有 lively 句，測試才有意義');
        for (let seed = 1; seed <= 30; seed++) {
            const sit = { ...situationOf('huang_yueying', 9, []), mood: undefined as unknown as RedLetterSituation['mood'] };
            const r = composeRedLetter({
                content: CONTENT,
                situation: sit,
                history: [],
                recent: [],
                rng: makeRedLetterRng(seed),
                attitude: computeAttitude(attInput({ friendship: 90, trust: 80, lastInteractionDay: 99 })),
            });
            for (const l of r.lines) assert.isFalse(lively.has(l.segId), `seed ${seed} 心情缺值不應選 lively 句 ${l.segId}`);
        }
    });

    suite.test('玩家常做的事：近 30 天同種 ≥3 次才算；不足或太舊不算', () => {
        const mk = (kind: RedLetterInteraction['kind'], day: number): RedLetterInteraction => ({ personId: 'x', kind, day });
        const three = [mk('work', 90), mk('work', 95), mk('work', 99)];
        assert.equals('work', playerHabit(three, 100)!.kind, '3 次即成習慣');
        assert.isTrue(playerHabit(three.slice(1), 100) === null, '2 次不算');
        assert.isTrue(playerHabit([mk('work', 10), mk('work', 11), mk('work', 12)], 100) === null, '太舊不算');
    });

    suite.test('沒有習慣或沒有提起時，信裡沒有習慣段', () => {
        const r = composeWith('huang_yueying', 9, ['work'], {
            attitude: computeAttitude(attInput({ friendship: 90, trust: 80, lastInteractionDay: 99 })),
        }, 3);
        assert.isTrue(r.segIds.every((id) => id.indexOf('att.habit.') !== 0), '無習慣段');
        assert.equals(null, r.habitKind, 'habitKind 為 null');
    });

    suite.test('未勾的往事不出現（態度版，多種子）', () => {
        for (let seed = 1; seed <= 30; seed++) {
            const r = composeWith('huang_yueying', 9, ['work'], {
                attitude: computeAttitude(attInput({ friendship: 90, trust: 80, lastInteractionDay: 99 })),
            }, seed);
            for (const ev of EVENTS) {
                if (ev === 'work') continue;
                assert.notContains(r.text, CONTENT.segments.events[ev].label, `seed ${seed}: 不得出現 ${ev}`);
            }
        }
    });

    suite.test('近四季有互動：態度版每封至少提到一段（多種子）', () => {
        assert.isTrue(hasRecentInteraction([{ personId: 'x', kind: 'gift', day: 50 }], 100), '四季內有互動');
        for (let seed = 1; seed <= 30; seed++) {
            for (const pid of ['huang_yueying', 'sun_shangxiang']) {
                const r = composeWith(pid, 9, ['battle'], {
                    attitude: computeAttitude(attInput({ friendship: 40, trust: 40, lastInteractionDay: 99 })),
                    hasRecentInteraction: true,
                }, seed);
                assert.isTrue(r.mentioned, `seed ${seed} ${pid}: 應提到`);
            }
        }
    });

    suite.test('語氣對照：標準語氣回傳自己；細語氣查表；未知為空；每個細語氣對到 1～2 個標準語氣', () => {
        assert.equals('lively', standardTonesOf('lively')[0], '標準語氣回傳自己');
        assert.equals('lively', standardTonesOf('playful')[0], 'playful → lively');
        assert.equals('dry', standardTonesOf('dry_humor')[0], 'dry_humor → dry');
        assert.isTrue(standardTonesOf('gentle').indexOf('calm') >= 0 && standardTonesOf('gentle').indexOf('tender') >= 0, 'gentle → calm/tender');
        assert.equals(0, standardTonesOf('no_such_tone').length, '未知語氣為空');
        for (const fine of Object.keys(FINE_TONE_MAP)) {
            const n = FINE_TONE_MAP[fine].length;
            assert.isTrue(n >= 1 && n <= 2, `${fine} 對到 1～2 個`);
            for (const t of FINE_TONE_MAP[fine]) {
                assert.isTrue((STANDARD_TONES as readonly string[]).indexOf(t) >= 0, `${fine} 對到的必須是標準語氣`);
            }
        }
        assert.isTrue(isKnownTone('playful') && isKnownTone('calm') && !isKnownTone('mystery'), 'isKnownTone');
    });

    suite.test('資料檢查：段落語氣都在標準 5 個或對照表內（列出不認得的句號）', () => {
        const bad: string[] = [];
        const badFollow: string[] = [];
        const walk = (node: unknown, path: string): void => {
            if (Array.isArray(node)) {
                node.forEach((x, i) => walk(x, `${path}[${i}]`));
                return;
            }
            if (!node || typeof node !== 'object') return;
            const o = node as Record<string, unknown>;
            const label = typeof o.id === 'string' ? o.id : path;
            if (typeof o.tone === 'string' && !isKnownTone(o.tone)) bad.push(`${label}=${o.tone}`);
            if (Array.isArray(o.canFollowTones)) {
                for (const t of o.canFollowTones as string[]) {
                    if (t === 'start') continue; // 句首哨兵，不是段落語氣
                    if (!isKnownTone(t)) badFollow.push(`${label} canFollow=${t}`);
                }
            }
            for (const k of Object.keys(o)) walk(o[k], `${path}.${k}`);
        };
        walk(CONTENT.segments, 'segments');
        assert.equals(0, bad.length, `未知語氣句號：${bad.slice(0, 20).join(', ')}`);
        assert.equals(0, badFollow.length, `未知 canFollowTones：${badFollow.slice(0, 20).join(', ')}`);
    });

    suite.test('互動段必出現：近四季有互動的封，互動段一定在信裡（多種子、六種事件、兩位紅顏）', () => {
        const kinds: RedLetterEventKind[] = ['work', 'gift', 'battle', 'festival', 'neglect', 'quarrel'];
        for (let seed = 1; seed <= 30; seed++) {
            for (const pid of ['huang_yueying', 'sun_shangxiang']) {
                for (const ev of kinds) {
                    const r = composeWith(pid, 9, [ev], {
                        attitude: computeAttitude(attInput({ friendship: 60, trust: 50, lastInteractionDay: 99 })),
                        hasRecentInteraction: true,
                    }, seed);
                    assert.isTrue(r.lines.some((l) => l.slot === 'memory'), `seed ${seed} ${pid} ${ev}: 必須有互動段`);
                }
            }
        }
    });

    suite.test('冷淡句「沒什麼特別的事」：有當季大事時不選；無大事時可選（多種子）', () => {
        const SENT_ID = 'seg.hyy.cold.open.02';
        const coldAtt = computeAttitude(attInput({ friendship: 0, trust: 0, lastInteractionDay: null }));
        assert.equals('cold', coldAtt.level, '前置：態度為冷淡');
        const major = { kind: 'battle-win' as const, day: 50, key: majorEventKey({ kind: 'battle-win', day: 50 }) };
        let pickedWithout = 0;
        for (let seed = 1; seed <= 200; seed++) {
            const noMajor = composeWith('huang_yueying', 9, ['work'], { attitude: coldAtt, major: null }, seed);
            if (noMajor.lines.some((l) => l.segId === SENT_ID)) pickedWithout++;
            const withMajor = composeWith('huang_yueying', 9, ['work'], { attitude: coldAtt, major }, seed);
            assert.isFalse(withMajor.lines.some((l) => l.segId === SENT_ID), `seed ${seed}: 有大事時不應選此句`);
        }
        assert.isTrue(pickedWithout > 0, `無大事時應可選到此句（200 種子中選到 ${pickedWithout} 次）`);
    });

    suite.test('總PM-A：「當季有大事」以 90 天為界；90～360 天的大事不擋「沒什麼特別的事」', () => {
        const SENT_ID = 'seg.hyy.cold.open.02';
        const coldAtt = computeAttitude(attInput({ friendship: 0, trust: 0, lastInteractionDay: null }));
        const old = { kind: 'battle-win' as const, day: 50, key: majorEventKey({ kind: 'battle-win', day: 50 }), ageDays: 200 };
        const recent = { ...old, ageDays: 30 };
        let pickedWithOld = 0;
        for (let seed = 1; seed <= 200; seed++) {
            const r = composeWith('huang_yueying', 9, ['work'], { attitude: coldAtt, major: old }, seed);
            if (r.lines.some((l) => l.segId === SENT_ID)) pickedWithOld++;
            const rr = composeWith('huang_yueying', 9, ['work'], { attitude: coldAtt, major: recent }, seed);
            assert.isFalse(rr.lines.some((l) => l.segId === SENT_ID), `seed ${seed}: 90 天內有大事時不應選此句`);
        }
        assert.isTrue(pickedWithOld > 0, `90～360 天的大事不應擋此句（200 種子中選到 ${pickedWithOld} 次）`);
    });

    suite.test('總PM-B：愛慕句全部關著（ROMANCE_LINES_ENABLED=false），任何態度、種子都不被選', () => {
        const friendly = computeAttitude(attInput({ friendship: 100, trust: 100, lastInteractionDay: 95 }));
        const prev = [{ seq: 8, choice: 0, mode: 'composed' }] as unknown as RedLetterEntry[];
        for (let seed = 1; seed <= 200; seed++) {
            for (const att of [friendly, coldAtt0()]) {
                const r = composeWith('sun_shangxiang', 9, ['gift', 'work'], { attitude: att, history: prev, major: null }, seed);
                assert.isFalse(/眼光真不錯|多看兩遍|更帥給你看/.test(r.text), `seed ${seed}: 愛慕句不應出現`);
            }
        }
    });

    suite.test('總PM-C4：心情對不上不選（心情好不寫懶懶的；心情低落不寫歡樂）', () => {
        const att = computeAttitude(attInput({ friendship: 100, trust: 100, lastInteractionDay: 95 }));
        for (let seed = 1; seed <= 200; seed++) {
            const hi = composeWith('huang_yueying', 9, ['work'], { attitude: att, situation: { ...situationOf('huang_yueying', 9, ['work']), mood: 'high' } }, seed);
            assert.isFalse(/懶懶|不太愛說話|不愛說話/.test(hi.text), `seed ${seed}: 心情好不應寫懶懶的`);
            const lo = composeWith('huang_yueying', 9, ['work'], { attitude: att, situation: { ...situationOf('huang_yueying', 9, ['work']), mood: 'low' } }, seed);
            assert.isFalse(/大好|歡樂|哈哈|開心|高興/.test(lo.text), `seed ${seed}: 心情低落不應寫歡樂`);
        }
    });

    suite.test('總PM-C1/C2：順序 open → reply；reply 只一句且點出上次實選的話題；沒有上次回信就不出現', () => {
        const att = computeAttitude(attInput({ friendship: 100, trust: 100, lastInteractionDay: 95 }));
        // 上一封用有題目的 seq 6（sample 1～6 封有題目；seq≤6 為主線原文不拼信）；本封 seq 7 拼信
        const prev = [{ seq: 6, choice: 0, mode: 'main' }] as unknown as RedLetterEntry[];
        let withReply = 0;
        for (let seed = 1; seed <= 200; seed++) {
            const r = composeWith('huang_yueying', 7, ['work'], { attitude: att, history: prev }, seed);
            const idx = r.lines.findIndex((l) => l.slot === 'reply');
            if (idx >= 0) {
                withReply++;
                assert.equals('open', r.lines[0].slot, `seed ${seed}: 第一段必須是 open`);
                assert.equals(1, idx, `seed ${seed}: reply 必須緊接 open`);
                const sentences = r.lines[idx].text.split(/[。！？]/).filter((x) => x.trim() !== '');
                assert.equals(1, sentences.length, `seed ${seed}: reply 只一句`);
                assert.isTrue(/^(你之前回我「|說到你挑的那一條，)/.test(r.lines[idx].text), `seed ${seed}: reply 點出上次話題`);
            }
            const none = composeWith('huang_yueying', 7, ['work'], { attitude: att, history: [] }, seed);
            assert.isFalse(none.lines.some((l) => l.slot === 'reply'), `seed ${seed}: 沒有上次回信不出現 reply`);
        }
        assert.isTrue(withReply > 0, '應有種子產生 reply');
    });

    suite.test('總PM-C1/C2 補充：上一封沒有題目（seq 8 無題）→ 不放回應句（查不到就不出）', () => {
        const att = computeAttitude(attInput({ friendship: 100, trust: 100, lastInteractionDay: 95 }));
        const noQ = [{ seq: 8, choice: 0, mode: 'main' }] as unknown as RedLetterEntry[];
        for (let seed = 1; seed <= 200; seed++) {
            const r = composeWith('huang_yueying', 9, ['work'], { attitude: att, history: noQ }, seed);
            assert.isFalse(r.lines.some((l) => l.slot === 'reply'), `seed ${seed}: 上一封無題目不應出現 reply`);
        }
    });

    suite.test('總PM-C3：冷淡的信至少兩句（疏遠的開頭＋自己的事）', () => {
        const cold = computeAttitude(attInput({ friendship: 0, trust: 0, lastInteractionDay: null }));
        for (let seed = 1; seed <= 200; seed++) {
            for (const ev of [[], ['neglect'], ['quarrel', 'work']] as RedLetterEventKind[][]) {
                const r = composeWith('sun_shangxiang', 9, ev, { attitude: cold, major: null }, seed);
                assert.isTrue(r.lines.length >= 2, `seed ${seed} 事件 ${ev.join(',')}: 冷淡信只有 ${r.lines.length} 句`);
            }
        }
    });

    suite.test('總PM-5：輸出沒有殘留佔位大括號（表情代號除外）', () => {
        const att = computeAttitude(attInput({ friendship: 100, trust: 100, lastInteractionDay: 95 }));
        const prev = [{ seq: 8, choice: 0, mode: 'composed' }] as unknown as RedLetterEntry[];
        for (let seed = 1; seed <= 120; seed++) {
            const r = composeWith('sun_shangxiang', 9, ['battle', 'work', 'gift'], { attitude: att, history: prev }, seed);
            const left = r.text.replace(/\{(smile|wink|sweat|think|sparkle|tea)\}/g, '').match(/\{[^}]*\}/g);
            assert.isTrue(left === null, `seed ${seed}: 殘留 ${left}`);
        }
    });

    suite.test('舊行為（不傳 attitude）結果不帶態度欄位', () => {
        const r = composeWith('huang_yueying', 9, ['work'], {}, 7);
        assert.equals(null, r.attitude, '無態度');
        assert.equals(null, r.plan, '無話題計畫');
        assert.isFalse(r.postponed, '不順延');
    });

    // ───── 最近互動一句（總PM 裁定 1）：送禮／出戰／差事／過節；30 天內「前些日子」、更久「之前」；冷淡不用 ─────
    const FRIENDLY = computeAttitude(attInput({ friendship: 100, trust: 50, lastInteractionDay: 95, today: 100 }));
    // 最近互動句必須綁定互動紀錄（id＋day）；沒綁定不輸出（見 RedLetterBindingReverse）
    // 有分態度的句池（recentLines）時用句池；固定字句的裁定改用拿掉句池的假內容驗
    const recentOf = (kind: 'gift' | 'battle' | 'work' | 'festival', ago: number) => composeWith(
        'sun_shangxiang', 8, [], { content: contentWithoutRecentPool(), attitude: FRIENDLY, lastInteraction: { kind, ago, id: 'r1', day: 100 - ago } }, 11,
    ).text;

    suite.test('最近互動：有分態度句池時，四種互動都從該人物×態度的句池取句', () => {
        for (const kind of ['gift', 'battle', 'work', 'festival'] as const) {
            const pool = CONTENT.segments.recentLines?.sun_shangxiang?.[FRIENDLY.level]?.[kind] ?? [];
            const text = composeWith('sun_shangxiang', 8, [], { attitude: FRIENDLY, lastInteraction: { kind, ago: 5, id: 'r1', day: 95 } }, 11).text;
            assert.isTrue(pool.length > 0 && pool.some((t) => text.indexOf(t) >= 0), `${kind} 應取句池內的句子`);
        }
    });

    suite.test('最近互動：送禮（30 天內）說「前些日子收到你的東西，我收著呢。」', () => {
        assert.isTrue(recentOf('gift', 5).indexOf('前些日子收到你的東西，我收著呢。') >= 0, '送禮 30 天內');
    });

    suite.test('最近互動：出戰（30 天內）說「上回跟你一起出戰，路上的事我還記得。」', () => {
        assert.isTrue(recentOf('battle', 5).indexOf('上回跟你一起出戰，路上的事我還記得。') >= 0, '出戰 30 天內');
    });

    suite.test('最近互動：差事（30 天內）說「上回那件差事，多虧有你一起。」', () => {
        assert.isTrue(recentOf('work', 5).indexOf('上回那件差事，多虧有你一起。') >= 0, '差事 30 天內');
    });

    suite.test('最近互動：過節（30 天內）說「上回過節有你在，熱鬧多了。」', () => {
        assert.isTrue(recentOf('festival', 5).indexOf('上回過節有你在，熱鬧多了。') >= 0, '過節 30 天內');
    });

    suite.test('最近互動：30 天以上（四季內）送禮句的「前些日子」改為「之前」，其餘字不動', () => {
        const far = recentOf('gift', 31);
        assert.isTrue(far.indexOf('之前收到你的東西，我收著呢。') >= 0, '31 天改為之前');
        assert.isFalse(far.indexOf('前些日子') >= 0, '31 天不說前些日子');
        assert.isTrue(recentOf('gift', 30).indexOf('前些日子收到你的東西') >= 0, '剛好 30 天仍說前些日子');
        assert.isTrue(recentOf('battle', 60).indexOf('上回跟你一起出戰，路上的事我還記得。') >= 0, '出戰 60 天句不變');
    });

    suite.test('最近互動：超過四季（360 天）不說；冷淡不說', () => {
        assert.isFalse(recentOf('gift', 361).indexOf('收著呢') >= 0, '超過四季不說');
        const COLD = coldAtt0();
        const cold = composeWith('sun_shangxiang', 8, [], { attitude: COLD, lastInteraction: { kind: 'gift', ago: 5 } }, 11).text;
        assert.isFalse(cold.indexOf('收著呢') >= 0, '冷淡不用送禮句');
        assert.isFalse(cold.indexOf('上回跟你一起出戰') >= 0, '冷淡不用出戰句');
    });

    suite.test('最近互動：取日期最近的一筆（lastInteractionOf）', () => {
        const ints: RedLetterInteraction[] = [
            { personId: 'sun_shangxiang', kind: 'gift', day: 40 },
            { personId: 'sun_shangxiang', kind: 'battle', day: 90 },
            { personId: 'sun_shangxiang', kind: 'work', day: 70 },
        ];
        assert.equals('battle', lastInteractionOf(ints, 100)?.kind, '最近的是出戰（第 90 日）');
        assert.equals(null, lastInteractionOf([], 100), '沒有紀錄為 null');
    });

    suite.test('貼圖名單：輸出沒有名單外的大括號（與 audit 同規則）', () => {
        const res = composeWith('huang_yueying', 9, ['work', 'gift'], { attitude: FRIENDLY, lastInteraction: { kind: 'work', ago: 3 } }, 5);
        assert.isFalse(/\{(?!(smile|wink|sweat|think|sparkle|tea)\})\w+\}/.test(res.text), '名單外大括號不得出現');
    });

    suite.test('重大事件句池：有專屬句先用專屬句；沒有專屬句的人物／事件用通用句備援', () => {
        const pendingOwn = pendingMajorEvent([{ kind: 'school-enter', day: 90 }], 100, []);
        // 親近層取層順序：自己→warm→friendly→通用。funeral 已補 friendly 句，通用句備援改用拿掉喪事專屬句的假內容驗
        const pendingGen = pendingMajorEvent([{ kind: 'funeral', day: 90 }], 100, []);
        for (let seed = 1; seed <= 20; seed++) {
            const rOwn = composeRedLetter({
                content: CONTENT,
                situation: situationOf('huang_yueying', 9, []),
                history: [],
                recent: [],
                rng: makeRedLetterRng(seed),
                attitude: computeAttitude(attInput({ friendship: 50, trust: 50, lastInteractionDay: null })),
                major: pendingOwn,
            });
            const ownPool = (CONTENT.segments.extras?.huang_yueying?.major ?? []).filter((x) => x.major === 'school-enter' && x.attitude === 'normal').map((x) => x.text);
            assert.isTrue(ownPool.length === 2 && ownPool.some((t) => rOwn.text.indexOf(t) >= 0), `seed ${seed}: 專屬句優先（普通句池內任一句）`);
            assert.isTrue(rOwn.text.indexOf(GENERIC_MAJOR_LINES['school-enter']) < 0, `seed ${seed}: 有專屬句時不用通用句`);
            assert.isTrue(rOwn.text.indexOf('待 Antigravity') < 0, `seed ${seed}: 不外露佔位`);
            const rGen = composeRedLetter({
                content: contentWithoutMajor('funeral'),
                situation: situationOf('huang_yueying', 9, []),
                history: [],
                recent: [],
                rng: makeRedLetterRng(seed),
                attitude: computeAttitude(attInput({ friendship: 90, trust: 80, lastInteractionDay: 99 })),
                major: pendingGen,
            });
            assert.isTrue(rGen.text.indexOf(GENERIC_MAJOR_LINES.funeral) >= 0, `seed ${seed}: 無專屬句時用通用句`);
            assert.isTrue(rGen.text.indexOf('待 Antigravity') < 0, `seed ${seed}: 通用句備援不外露佔位`);
            const rFriendly = composeRedLetter({
                content: CONTENT,
                situation: situationOf('huang_yueying', 9, []),
                history: [],
                recent: [],
                rng: makeRedLetterRng(seed),
                attitude: computeAttitude(attInput({ friendship: 90, trust: 80, lastInteractionDay: 99 })),
                major: pendingGen,
            });
            assert.isTrue([...hyyFuneralFriendly(), ...hyyFuneralClose()].some((t) => rFriendly.text.indexOf(t) >= 0), `seed ${seed}: 親近有自己的句用自己的句，否則用 friendly 句`);
        }
    });

    suite.test('態度句池：冷淡只拿 cold 句，絕不拿 warm（無標籤）句；缺 cold 時用通用句', () => {
        const warm = { id: 'w', tone: 'warm', text: 'WARM句', major: 'wedding' } as RedLetterSegmentEntry;
        const cold = { id: 'c', tone: 'calm', text: 'COLD句', major: 'wedding', attitude: 'cold' } as RedLetterSegmentEntry;
        const onlyWarm = majorCandidates([warm], 'wedding', 'cold');
        assert.equals(1, onlyWarm.length, '只有 warm 時冷淡應退通用句');
        assert.equals('major.generic.wedding', onlyWarm[0].id, '冷淡缺句用通用句');
        assert.equals(GENERIC_MAJOR_LINES.wedding, onlyWarm[0].text, '通用句文字');
        const withCold = majorCandidates([warm, cold], 'wedding', 'cold');
        assert.equals(1, withCold.length, '冷淡有 cold 句時只回 cold');
        assert.equals('c', withCold[0].id, '冷淡只拿 cold');
    });

    suite.test('態度句池：友好只拿 friendly 句，缺則通用句；普通只拿 normal 句，不退到無標籤（warm）句', () => {
        const warm = { id: 'w', tone: 'warm', text: 'WARM句', major: 'promotion' } as RedLetterSegmentEntry;
        const fr = { id: 'f', tone: 'warm', text: 'FR句', major: 'promotion', attitude: 'friendly' } as RedLetterSegmentEntry;
        const cold = { id: 'c', tone: 'calm', text: 'COLD句', major: 'promotion', attitude: 'cold' } as RedLetterSegmentEntry;
        assert.equals('major.generic.promotion', majorCandidates([warm], 'promotion', 'friendly')[0].id, '友好缺句用通用句');
        assert.equals('f', majorCandidates([warm, fr, cold], 'promotion', 'friendly')[0].id, '友好只拿 friendly');
        const nm = { id: 'n', tone: 'calm', text: 'NORMAL句', major: 'promotion', attitude: 'normal' } as RedLetterSegmentEntry;
        assert.equals('n', majorCandidates([warm, fr, cold, nm], 'promotion', 'normal')[0].id, '普通只拿 normal');
        assert.equals('major.generic.promotion', majorCandidates([warm, fr, cold], 'promotion', 'normal')[0].id, '普通缺句用通用句（不退到 warm）');
    });

    suite.test('態度句池（真實資料）：冷淡與友好在每個人物每種大事都不拿到無標籤句', () => {
        const kinds = ['school-enter', 'school-grad', 'battle-win', 'wedding', 'city-lost', 'promotion', 'funeral'] as const;
        for (const pid of ['huang_yueying', 'sun_shangxiang'] as const) {
            const pool = CONTENT.segments.extras?.[pid]?.major ?? [];
            for (const kind of kinds) {
                for (const lv of ['cold', 'friendly', 'normal'] as const) {
                    const got = majorCandidates(pool, kind, lv);
                    assert.isTrue(got.length > 0, `${pid} ${kind} ${lv} 應有句（專屬或通用）`);
                    for (const s of got) {
                        assert.isTrue(s.attitude === lv || s.id.startsWith('major.generic.'), `${pid} ${kind} ${lv} 不應拿到 ${s.id}`);
                    }
                }
            }
        }
    });

    suite.test('親近取句順序：自己的池 → warm（無標籤）→ friendly → 通用句；佔位句不算', () => {
        const own = { id: 'o', tone: 'calm', text: 'OWN句', major: 'wedding', attitude: 'close' } as RedLetterSegmentEntry;
        const warm = { id: 'w', tone: 'warm', text: 'WARM句', major: 'wedding' } as RedLetterSegmentEntry;
        const any = { id: 'a', tone: 'warm', text: 'ANY句', major: 'wedding', attitude: 'any' } as RedLetterSegmentEntry;
        const fr = { id: 'f', tone: 'warm', text: 'FR句', major: 'wedding', attitude: 'friendly' } as RedLetterSegmentEntry;
        const cold = { id: 'c', tone: 'calm', text: 'COLD句', major: 'wedding', attitude: 'cold' } as RedLetterSegmentEntry;
        const ph = { id: 'p', tone: 'calm', text: '待 Antigravity 補', major: 'wedding', attitude: 'close' } as RedLetterSegmentEntry;
        assert.equals('o', majorCandidates([warm, fr, own], 'wedding', 'close')[0].id, '有自己的親近池先用自己的');
        assert.equals(1, majorCandidates([warm, fr, own, cold], 'wedding', 'close').length, '自己的池有句時只回自己的層');
        assert.equals('w', majorCandidates([warm, fr, cold], 'wedding', 'close')[0].id, '沒有自己的池用 warm');
        assert.equals('a', majorCandidates([any, fr], 'wedding', 'close')[0].id, 'any 算 warm 層');
        assert.equals('f', majorCandidates([fr, cold], 'wedding', 'close')[0].id, '只剩 friendly 用 friendly');
        assert.equals('major.generic.wedding', majorCandidates([cold, ph], 'wedding', 'close')[0].id, '沒有可用層（佔位句不算）退通用句');
        assert.equals('major.generic.wedding', majorCandidates([], 'wedding', 'close')[0].id, '全空用通用句');
        const tiers = closeTierFirst([fr, warm, own]).map((s) => s.id).join(',');
        assert.equals('o', tiers, 'closeTierFirst 只留第一層');
        assert.equals('w,a', closeTierFirst([fr, warm, any]).map((s) => s.id).join(','), 'warm 層含無標籤與 any');
        assert.equals(0, closeTierFirst([cold]).length, '冷淡句不進親近層');
    });

    suite.test('親近取句（真實資料）：每個人物每種大事依序取層（自己→warm→friendly→通用），不取到佔位句', () => {
        const kinds = ['school-enter', 'school-grad', 'battle-win', 'wedding', 'city-lost', 'promotion', 'funeral'] as const;
        for (const pid of ['huang_yueying', 'sun_shangxiang'] as const) {
            const pool = CONTENT.segments.extras?.[pid]?.major ?? [];
            for (const kind of kinds) {
                const live = pool.filter((s) => s.major === kind && s.text.indexOf('待 Antigravity') < 0);
                const own = live.filter((s) => s.attitude === 'close');
                const warm = live.filter((s) => !s.attitude || s.attitude === 'any');
                const fr = live.filter((s) => s.attitude === 'friendly');
                const want = (own.length ? own : warm.length ? warm : fr).map((s) => s.id).join(',');
                const got = majorCandidates(pool, kind, 'close');
                if (own.length + warm.length + fr.length === 0) {
                    assert.equals('major.generic.' + kind, got[0].id, `${pid} ${kind} 親近無句用通用句`);
                } else {
                    assert.equals(want, got.map((s) => s.id).join(','), `${pid} ${kind} 親近取層順序`);
                }
                for (const s of got) assert.isTrue(s.text.indexOf('待 Antigravity') < 0, `${pid} ${kind} 不取到佔位句`);
            }
        }
    });

    suite.test('親近 600 種子：信裡不出現佔位字；大事句只來自親近池、warm、friendly 或通用句', () => {
        const closeAtt = computeAttitude(attInput({ friendship: 100, trust: 100, mood: 'high', lastInteractionDay: 100 }));
        assert.equals('close', closeAtt.level, '測試輸入應為親近');
        const kinds: RedLetterMajorKind[] = ['school-enter', 'school-grad', 'battle-win', 'wedding', 'city-lost', 'promotion', 'funeral'];
        const allowed = new Set<string>(Object.values(GENERIC_MAJOR_LINES));
        for (const pid of ['huang_yueying', 'sun_shangxiang'] as const) {
            for (const s of CONTENT.segments.extras?.[pid]?.major ?? []) {
                if (s.text.indexOf('待 Antigravity') >= 0) continue;
                if (s.attitude === undefined || s.attitude === 'any' || s.attitude === 'close' || s.attitude === 'friendly') allowed.add(s.text);
            }
        }
        let placeholderHits = 0;
        let badMajor = 0;
        let majorHits = 0;
        for (let seed = 1; seed <= 600; seed++) {
            const kind = kinds[seed % kinds.length];
            for (const pid of ['huang_yueying', 'sun_shangxiang'] as const) {
                const pending = pendingMajorEvent([{ kind, day: 90 }], 100, []);
                const r = composeRedLetter({
                    content: CONTENT,
                    situation: situationOf(pid, 9, []),
                    history: [],
                    recent: [],
                    rng: makeRedLetterRng(seed),
                    attitude: closeAtt,
                    major: pending,
                });
                if (r.text.indexOf('待 Antigravity') >= 0) placeholderHits++;
                for (const l of r.lines) {
                    if (l.slot !== 'major') continue;
                    majorHits++;
                    if (!allowed.has(l.text)) badMajor++;
                }
            }
        }
        assert.equals(0, placeholderHits, '親近信不得出現佔位字');
        assert.equals(0, badMajor, '親近大事句只來自允許的層或通用句');
        assert.isTrue(majorHits > 0, '親近信應實際有大事句');
    });

    suite.test('普通、冷淡 600 種子：warm（無標籤）句出現 0 次；普通信的重大事件句都來自普通句池或通用句', () => {
        const kinds: RedLetterMajorKind[] = ['school-enter', 'school-grad', 'battle-win', 'wedding', 'city-lost', 'promotion', 'funeral'];
        const normalAtt = computeAttitude(attInput({ friendship: 50, trust: 50, lastInteractionDay: null }));
        const coldAtt = computeAttitude(attInput({ friendship: 0, trust: 0, lastInteractionDay: null }));
        assert.equals('normal', normalAtt.level, '測試輸入應為普通');
        assert.equals('cold', coldAtt.level, '測試輸入應為冷淡');
        const warmSet = new Set<string>();
        for (const pid of ['huang_yueying', 'sun_shangxiang'] as const) {
            for (const s of CONTENT.segments.extras?.[pid]?.major ?? []) {
                if (!s.attitude && s.text.indexOf('待 Antigravity') < 0) warmSet.add(s.text);
            }
        }
        let warmHits = 0;
        let normalPoolHits = 0;
        for (let seed = 1; seed <= 600; seed++) {
            const kind = kinds[seed % kinds.length];
            for (const pid of ['huang_yueying', 'sun_shangxiang'] as const) {
                for (const att of [normalAtt, coldAtt]) {
                    const pending = pendingMajorEvent([{ kind, day: 90 }], 100, []);
                    const r = composeRedLetter({
                        content: CONTENT,
                        situation: situationOf(pid, 9, []),
                        history: [],
                        recent: [],
                        rng: makeRedLetterRng(seed),
                        attitude: att,
                        major: pending,
                    });
                    for (const l of r.lines) {
                        if (warmSet.has(l.text)) warmHits++;
                    }
                    if (att.level === 'normal' && r.lines.some((l) => l.slot === 'major' && l.segId.indexOf('major.generic.') !== 0)) normalPoolHits++;
                }
            }
        }
        assert.equals(0, warmHits, '普通、冷淡信不得出現 warm（無標籤）句');
        assert.isTrue(normalPoolHits > 0, '普通信應實際用到普通句池');
    });

    suite.test('大事句綁定：匯入的態度句都有大事編號（1～14）與大事種類，且不含大括號', () => {
        for (const pid of ['huang_yueying', 'sun_shangxiang'] as const) {
            const att = (CONTENT.segments.extras?.[pid]?.major ?? []).filter((s) => !!s.attitude);
            for (const s of att) {
                const rank = (s as unknown as { majorRank?: number }).majorRank;
                assert.isTrue(typeof rank === 'number' && rank >= 1 && rank <= 14, `${s.id} 需有大事編號`);
                assert.isTrue(!!s.major, `${s.id} 需有大事種類`);
                assert.isFalse(/[{}]/.test(s.text), `${s.id} 不得含大括號`);
            }
        }
    });

    suite.test('愛慕句：年齡不明或未滿 18 不出；只存放於 romanceLinesAge18Plus，不進任何槽位', () => {
        assert.isFalse(canRomance(null), '年齡不明不出');
        assert.isFalse(canRomance(undefined), '年齡未傳不出');
        assert.isFalse(canRomance(ADULT_ONLY_AGE - 1), '未滿共用門檻不出（愛慕門檻沿用 canRomance／ADULT_ONLY_AGE）');
        assert.isTrue(canRomance(ADULT_ONLY_AGE), '達門檻可');
        const romance = (CONTENT.segments as unknown as { romanceLinesAge18Plus?: Record<string, Array<{ minAge: number; text: string }>> }).romanceLinesAge18Plus;
        assert.isTrue(!!romance, '愛慕句檔需存在');
        const all = [...(romance?.huang_yueying ?? []), ...(romance?.sun_shangxiang ?? [])];
        assert.equals(4, all.length, '愛慕句應為 4 句');
        for (const r of all) assert.equals(18, r.minAge, '每句需標滿 18 歲');
        const pools = JSON.stringify(CONTENT.segments.extras) + JSON.stringify(CONTENT.segments.people);
        for (const r of all) assert.isFalse(pools.indexOf(r.text) >= 0, '愛慕句不得出現在一般句池');
    });

    // ───── 短箋（獨立類型：固定兩句，大事優先，同態度收尾，無開場無問句） ─────
    const NOTE_LEVELS: Array<'cold' | 'normal' | 'friendly' | 'close'> = ['cold', 'normal', 'friendly', 'close'];
    const NOTE_ATT = {
        cold: computeAttitude(attInput({ friendship: 0, trust: 0, lastInteractionDay: null })),
        normal: computeAttitude(attInput({ friendship: 100, trust: 49 })),
        friendly: computeAttitude(attInput({ friendship: 100, trust: 50 })),
        close: computeAttitude(attInput({ friendship: 100, trust: 100, lastInteractionDay: 95 })),
    };
    const NOTE_TRUST = { cold: 0, normal: 49, friendly: 50, close: 100 };
    const NOTE_MAJOR = { kind: 'battle-win' as RedLetterMajorKind, day: 90, key: 'battle-win@90', ageDays: 10 };
    const NOTE_RECENT = { kind: 'gift' as const, ago: 5, id: 'ix1', day: 95 };
    function noteWith(personId: string, level: 'cold' | 'normal' | 'friendly' | 'close', seed: number, extra: Partial<RedLetterComposeInput>): RedLetterComposeResult {
        return composeShortNote({
            content: CONTENT,
            // 基礎信任與態度一致（冷淡句池只收 trust 0～20，同拼信的信任區間規則）
            situation: { ...situationOf(personId, 20, []), trust: NOTE_TRUST[level] },
            history: [] as RedLetterEntry[],
            recent: [],
            rng: makeRedLetterRng(seed),
            attitude: NOTE_ATT[level],
            ...extra,
        });
    }
    function sentenceMarks(t: string): number {
        return (t.match(/[。！？]/g) ?? []).length;
    }
    function segAttitude(personId: string, slot: 'close' | 'status', id: string): string | undefined {
        const pool = CONTENT.segments.people[personId][slot];
        return pool.find((s) => s.id === id)?.attitude;
    }

    suite.test('短箋：段數與改寫、句數規則 — 有大事、最近互動、近況三種組合都剛好兩句、每句一個句末標點', () => {
        for (const pid of ['huang_yueying', 'sun_shangxiang']) {
            for (const level of NOTE_LEVELS) {
                for (let seed = 1; seed <= 25; seed++) {
                    const variants: Array<Partial<RedLetterComposeInput>> = [
                        { major: NOTE_MAJOR },
                        { lastInteraction: NOTE_RECENT },
                        {},
                    ];
                    for (const extra of variants) {
                        const r = noteWith(pid, level, seed, extra);
                        assert.equals('note', r.mode, `${pid}/${level} 應為短箋`);
                        assert.equals(2, r.lines.length, `${pid}/${level} seed ${seed} 應剛好兩句`);
                        for (const ln of r.lines) {
                            assert.isTrue(isSingleNoteSentence(ln.text), `單句：${ln.text}`);
                            assert.equals(1, sentenceMarks(ln.text), `每段一個句末標點：${ln.text}`);
                        }
                        assert.equals(2, sentenceMarks(r.text), `整封共兩個句末標點：${r.text}`);
                    }
                }
            }
        }
    });

    suite.test('短箋：態度一致 — 收尾句的態度與本封態度相同；冷淡整封只用冷淡句', () => {
        for (const pid of ['huang_yueying', 'sun_shangxiang']) {
            for (const level of NOTE_LEVELS) {
                for (let seed = 1; seed <= 25; seed++) {
                    const r = noteWith(pid, level, seed, { major: seed % 2 ? NOTE_MAJOR : null, lastInteraction: seed % 3 ? NOTE_RECENT : null });
                    const close = r.lines[1];
                    assert.equals('close', close.slot, '第二句必為收尾');
                    assert.equals(level, segAttitude(pid, 'close', close.segId), `收尾句態度需為 ${level}：${close.segId}`);
                    if (level === 'cold') {
                        for (const ln of r.lines) {
                            if (ln.segId.indexOf('major.generic.') === 0) continue;
                            if (ln.slot === 'status') assert.equals('cold', segAttitude(pid, 'status', ln.segId), `冷淡近況句需為 cold：${ln.segId}`);
                        }
                    }
                }
            }
        }
    });

    suite.test('短箋：有大事必寫，且大事優先放第一句（各態度、多種子）', () => {
        for (const pid of ['huang_yueying', 'sun_shangxiang']) {
            for (const level of NOTE_LEVELS) {
                for (let seed = 1; seed <= 25; seed++) {
                    const r = noteWith(pid, level, seed, { major: NOTE_MAJOR, lastInteraction: NOTE_RECENT });
                    assert.equals('major', r.lines[0].slot, `${pid}/${level} seed ${seed} 有大事應為第一句`);
                    assert.equals(NOTE_MAJOR.key, r.majorKey, '大事鍵需記錄');
                    assert.isTrue(r.lines[0].text.length > 0, '大事句不可空');
                }
            }
        }
    });

    suite.test('短箋：沒有大事時第一句為最近互動句（近四季內），否則近況句；冷淡不用最近互動', () => {
        for (const pid of ['huang_yueying', 'sun_shangxiang']) {
            for (const level of ['normal', 'friendly', 'close'] as const) {
                const r = noteWith(pid, level, 3, { lastInteraction: NOTE_RECENT });
                assert.equals('recent', r.lines[0].slot, `${pid}/${level} 應為最近互動句`);
                assert.isTrue(!!r.lines[0].interactionRef, '最近互動句需綁定紀錄');
                const none = noteWith(pid, level, 3, {});
                assert.equals('status', none.lines[0].slot, `${pid}/${level} 沒大事、沒互動應為近況句`);
            }
            const cold = noteWith(pid, 'cold', 3, { lastInteraction: NOTE_RECENT });
            assert.equals('status', cold.lines[0].slot, '冷淡不寫最近互動句');
        }
    });

    suite.test('短箋：無開場、無問句、無回法、無往事段；也不帶表情代號', () => {
        for (const pid of ['huang_yueying', 'sun_shangxiang']) {
            for (const level of NOTE_LEVELS) {
                for (let seed = 1; seed <= 25; seed++) {
                    const r = noteWith(pid, level, seed, { major: seed % 2 ? NOTE_MAJOR : null, lastInteraction: NOTE_RECENT, hasRecentInteraction: true });
                    for (const ln of r.lines) {
                        assert.isFalse(['open', 'question', 'reply', 'memory', 'body'].indexOf(ln.slot) >= 0, `不得有 ${ln.slot} 段`);
                    }
                    assert.isFalse(r.text.indexOf('？') >= 0, `不得有問句：${r.text}`);
                    assert.isFalse(/\{[^}]*\}/.test(r.text), `不得帶代號：${r.text}`);
                    assert.equals(0, r.usedEvents.length, '短箋不提往事');
                }
            }
        }
    });

    suite.test('短箋：只在正常信拼不出來時才寫；拼得出來寫正常信；沒有態度拼不出來就丟錯', () => {
        const normal = composeLetterWithNoteFallback({ content: CONTENT, situation: situationOf('huang_yueying', 9, []), history: [], recent: [], rng: makeRedLetterRng(2), attitude: NOTE_ATT.normal });
        assert.equals('composed', normal.mode, '拼得出來應為正常信');
        // 把必有的開頭池清空：正常信拼不出來，改寫短箋
        const broken = fakeLiveContent();
        broken.segments.people.huang_yueying.open = [];
        const fb = composeLetterWithNoteFallback({ content: broken, situation: situationOf('huang_yueying', 9, []), history: [], recent: [], rng: makeRedLetterRng(2), attitude: NOTE_ATT.normal });
        assert.equals('note', fb.mode, '拼不出來應改寫短箋');
        assert.equals(2, fb.lines.length, '短箋仍剛好兩句');
        let threwNoAtt = false;
        try { composeLetterWithNoteFallback({ content: broken, situation: situationOf('huang_yueying', 9, []), history: [], recent: [], rng: makeRedLetterRng(2) }); } catch { threwNoAtt = true; }
        assert.isTrue(threwNoAtt, '無態度且拼不出來應丟錯');
    });

    // ───── 第二批小修：7 天內互動不用久未聯絡句；喪事、敗仗日常段只用安靜句；孫尚香吵架句接一句她自己的事 ─────
    const STALE_RE = /好幾天沒收到|你不來找我|你沒來|沒見你來|沒來找我|好久沒(聽你|找你|見你|收到)/;
    suite.test('7 天內互動過：信中不出現久未聯絡句（好幾天沒收到、你不來找我 等）', () => {
        for (const pid of ['huang_yueying', 'sun_shangxiang']) {
            const att = computeAttitude(attInput({ friendship: 100, trust: 100, lastInteractionDay: 99 }));
            for (let seed = 1; seed <= 30; seed++) {
                for (const events of [[], ['neglect'], ['neglect', 'gift']] as RedLetterEventKind[][]) {
                    const r = composeWith(pid, 9, events, { attitude: att, lastInteraction: { kind: 'gift', ago: 3, id: 'r1', day: 97 } }, seed);
                    assert.isFalse(STALE_RE.test(r.text), `${pid} seed ${seed} 久未聯絡句：${r.text}`);
                }
            }
        }
    });

    suite.test('喪事、失城：日常段只用安靜句（不含玩笑、熱絡、邀約字眼），沒有就省略', () => {
        for (const kind of ['funeral', 'city-lost'] as const) {
            for (const pid of ['huang_yueying', 'sun_shangxiang']) {
                for (let seed = 1; seed <= 30; seed++) {
                    const major = { kind, day: 90, key: `${kind}@90`, ageDays: 10 };
                    const r = composeWith(pid, 9, ['work', 'gift'], { attitude: FRIENDLY, major, lastInteraction: { kind: 'gift', ago: 5, id: 'r1', day: 95 } }, seed);
                    for (const line of r.lines) {
                        if (line.slot === 'major') continue;
                        assert.isTrue(quietOkForNoJoke({ text: line.text, tone: 'calm' }), `${kind} ${pid} seed ${seed} 日常段非安靜句：${line.text}`);
                    }
                }
            }
        }
    });

    suite.test('孫尚香「吵了一架」後接一句她自己的事（保持冷）', () => {
        const q = (CONTENT.segments.people.sun_shangxiang.memory ?? []).find((x) => x.id === 'seg.ssx.cold.memory.quarrel.02');
        assert.isTrue(!!q, '找到吵架句');
        assert.isTrue(q!.text.indexOf('吵了一架') >= 0 && q!.text.split('。').filter((x) => x).length >= 2, '吵架句後面接了一句');
        assert.equals('cold', q!.attitude, '仍是冷淡句');
    });

    suite.test('短箋：沒有態度不組（丟錯）', () => {
        let threw = false;
        try {
            composeShortNote({ content: CONTENT, situation: situationOf('huang_yueying', 20, []), history: [], recent: [], rng: makeRedLetterRng(1) });
        } catch {
            threw = true;
        }
        assert.isTrue(threw, '無態度應丟錯');
    });

    return suite;
}

if (require.main === module) {
    createRedLetterAttitudeSuite()
        .run()
        .then((results) => {
            const failed = results.filter((r) => !r.passed);
            for (const f of failed) process.stdout.write(`FAIL ${f.caseName}: ${f.error ?? ''}\n`);
            process.stdout.write(`RedLetterAttitude: ${results.length - failed.length}/${results.length} passed\n`);
            process.exit(failed.length === 0 ? 0 : 1);
        });
}
