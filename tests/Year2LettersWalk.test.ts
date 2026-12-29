/**
 * Year2LettersWalk.test.ts — 第二年四封劇情信（真資料、真文字）：從第 1 年走到第 2 年，
 * 春夏秋冬各一封都送到、標題與內文非空且不是鍵名、可回信、獎勵只發一次、存檔→讀檔後不重發。
 * 不用假句：文字走 I18nSystem.tr 的中文後備（Year2LettersZh.ts），主翻譯檔沒有這些鍵。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { newGame, withFlag } from './FirstYearSpringStreet.test';
import { academyFlowBugRig, clearAcademyBlocks } from './AcademyFlowBugRig';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import { YEAR2_LETTER_TABLE } from '../assets/scripts/core/systems/Year2Letters';
import { Year2LetterDesk, type LetterSurface } from '../assets/scripts/ui/scenes/lobby/Year2LetterDesk';
import { YEAR2_LETTERS_ZH } from '../assets/scripts/ui/scenes/lobby/Year2LettersZh';
import type { EventModalModel } from '../assets/scripts/ui/core/SeasonEventModalModel';

const flush = async (): Promise<void> => { for (let i = 0; i < 30; i++) await new Promise<void>((r) => setTimeout(r, 0)); };
const LETTER_TURNS: Record<string, number> = { spring: 2, summer: 11, autumn: 20, winter: 29 };

/** 清掉本程序裡其他測試可能塞進來的假句，讓這支測試吃真文字 */
function clearYear2Cache(): void {
    const i18n = services().i18n as unknown as { cache: Map<string, { strings: Record<string, string> }> };
    i18n.cache.forEach((entry) => {
        for (const k of Object.keys(entry.strings)) if (k.startsWith('ui.year2_letter.')) delete entry.strings[k];
    });
}

/** 讀信畫面：回信兩顆（textOnly 2）依 choose 選；其餘一律按第一顆 */
function surface(choose: 0 | 1): LetterSurface & { shown: EventModalModel[] } {
    const shown: EventModalModel[] = [];
    return { shown, show: async (m) => { shown.push(m); return m.textOnly === 2 ? choose : 0; }, dismiss: () => undefined };
}

const isKey = (text: string): boolean => text === '' || /^(ui|story|copy|season_show)\./.test(text);
const zh = (key: string): string => YEAR2_LETTERS_ZH[key];

/** 真資料推算的街坊交情總和（每封一次） */
function expectedFriendship(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const l of YEAR2_LETTER_TABLE.letters) for (const id of l.friendshipIds) out[id] = (out[id] ?? 0) + l.friendship;
    return out;
}

async function walkFirstToSecondYear(choose: 0 | 1): Promise<{ session: any; s: ReturnType<typeof surface>; turnOf: Array<{ letter: string; turn: number }>; base: Record<string, number>; h: any }> {
    const session = await newGame();
    FriendshipService.getInstance().loadSnapshot({});
    clearYear2Cache();
    const base: Record<string, number> = {};
    for (const id of Object.keys(expectedFriendship())) base[id] = FriendshipService.getInstance().get(id);
    const s = surface(choose);
    const h = await academyFlowBugRig();
    (h.ctrl as any)._deps.letters = new Year2LetterDesk(s, YEAR2_LETTER_TABLE);
    assert.isTrue(await h.ctrl.enroll());
    await flush();
    const turnOf: Array<{ letter: string; turn: number }> = [];
    let seen = 0;
    const replyTitle = services().i18n.tr('season_show.action.reply', '回信');
    for (let i = 0; i < 40; i++) {
        const snap = (h.ctrl as any)._snapshot();
        if (!snap || snap.graduated || snap.currentTurn >= 36) break;
        await h.ctrl.act({ actionType: 'REST' });
        await flush();
        await h.ctrl.confirm();
        await clearAcademyBlocks(h);
        // 第 2 年開頭的女神祈禱面板會擋住學府回合的停點，玩家會按掉
        if ((h.ctrl as any)._prayer) await h.ctrl.dismissPrayer();
        // 夏訓事件彈窗（第 2 年回合 20 前後會開）玩家按確定收掉
        if (h.ctrl.summerEventOpen) h.ctrl.closeSummerEvent();
        // 夏訓窗口（第 19～23 回合）每回合自動跳出方針選擇（_maybePromptSummerCamp）；玩家不選就按收起
        if ((h.ctrl as any)._summerSelectOpen) h.ctrl.closeSummerSelect();
        await flush();
        const now = (h.ctrl as any)._snapshot()?.currentTurn ?? 0;
        for (const m of s.shown.slice(seen)) {
            if (m.textOnly !== 1 || m.options[0].title !== replyTitle) continue; // 只計讀信那一張
            const letter = ['spring', 'summer', 'autumn', 'winter'].find((l) => m.heading === zh(`ui.year2_letter.${l}.title`));
            if (letter) turnOf.push({ letter, turn: now });
        }
        seen = s.shown.length;
    }
    return { session, s, turnOf, base, h };
}

export function createYear2LettersWalkSuite(): TestSuite {
    const suite = new TestSuite('Year2LettersWalk (第二年四封信・真資料真文字)');

    suite.test('資料：旗標已開；四封回合 2/11/20/29；每封的鍵在後備表裡都有字（女孩版本文除外，回落男版）', () => {
        assert.equals(true, YEAR2_LETTER_TABLE.enabled);
        assert.equals('2,11,20,29', YEAR2_LETTER_TABLE.letters.map((l) => l.turn).join());
        for (const l of YEAR2_LETTER_TABLE.letters) {
            const parts = ['title', 'reply_a', 'reply_b', 'ami_a', 'ami_b', l.childBody ? 'body_child' : 'body'];
            if (l.id === 'winter') parts.push('body');
            for (const p of parts) assert.isTrue(zh(`ui.year2_letter.${l.id}.${p}`) !== undefined && zh(`ui.year2_letter.${l.id}.${p}`) !== '', `${l.id}.${p} 沒有後備字`);
        }
    });

    suite.test('後備表＝總監核准檔 PROG-story-lines-1229b 的 25 句，一字不改', () => {
        const req = JSON.parse(readFileSync(join(__dirname, '..', 'i18n-requests', 'PROG-story-lines-1229b.json'), 'utf8')) as { requests: Array<{ key: string; zhTW: string }> };
        const rows = req.requests.filter((r) => r.key.startsWith('ui.year2_letter.'));
        assert.equals(25, rows.length);
        assert.equals(25, Object.keys(YEAR2_LETTERS_ZH).length);
        for (const r of rows) assert.equals(r.zhTW, zh(r.key), r.key);
    });

    suite.test('從第 1 年走到第 2 年：春(2)夏(11)秋(20)冬(29) 各一封，標題與內文都是真句子', () => withFlag(true, async () => {
        const { turnOf, s, h } = await walkFirstToSecondYear(0);
        assert.equals('spring:2,summer:11,autumn:20,winter:29', turnOf.map((t) => `${t.letter}:${t.turn}`).join());
        assert.equals(12, s.shown.length, '每封三次彈窗：讀信、回信、阿米回話');
        for (const m of s.shown) {
            assert.isFalse(isKey(m.heading), `標題是鍵名：${m.heading}`);
            assert.isFalse(isKey(m.line), `內文是鍵名或空：${m.line.slice(0, 20)}`);
        }
        assert.equals(zh('ui.year2_letter.winter.body'), s.shown[9].line, '沒有託付孩子時冬信用一般本文');
    }));

    suite.test('可回信：兩顆選項是真字；選第二顆也送阿米回話；獎勵每封只發一次（交情依真資料加總）', () => withFlag(true, async () => {
        const { session, s, base } = await walkFirstToSecondYear(1);
        const reply = s.shown.filter((m) => m.textOnly === 2);
        assert.equals(4, reply.length);
        assert.equals(zh('ui.year2_letter.spring.reply_b'), reply[0].options[1].title);
        assert.equals(zh('ui.year2_letter.winter.reply_a'), reply[3].options[0].title);
        assert.equals(zh('ui.year2_letter.spring.ami_b'), s.shown[2].line);
        const seenKeys = Object.keys(session.storyAuthority().meta().seen).filter((k) => k.startsWith('YEAR2_'));
        assert.equals('YEAR2_LETTER_autumn_b,YEAR2_LETTER_spring_b,YEAR2_LETTER_summer_b,YEAR2_LETTER_winter_b', seenKeys.sort().join());
        for (const [id, add] of Object.entries(expectedFriendship())) {
            assert.equals(base[id] + add, FriendshipService.getInstance().get(id), `${id} 交情`);
        }
    }));

    suite.test('存檔→讀檔後不重發：紀錄與交情不變，再進學府也不再彈信', () => withFlag(true, async () => {
        const { session, s, base, h } = await walkFirstToSecondYear(0);
        const before = s.shown.length;
        const friends = (): string => Object.keys(expectedFriendship()).map((id) => FriendshipService.getInstance().get(id)).join();
        const got = friends();
        await session.applySnapshot(session.createSnapshot());
        assert.equals(got, friends(), '交情隨存檔還原');
        await h.ctrl.openFromMenu();
        await flush();
        assert.equals(before, s.shown.length, '讀檔後不重發');
        assert.isFalse(new Year2LetterDesk(s, YEAR2_LETTER_TABLE).due(36));
        assert.equals(base[Object.keys(base)[0]] + expectedFriendship()[Object.keys(base)[0]], FriendshipService.getInstance().get(Object.keys(base)[0]));
    }));

    return suite;
}
