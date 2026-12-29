/**
 * Year2Letters.test.ts — 第二年四封劇情信：旗標、補送、二選一發獎一次、沒入學不收、有／無孩子
 */
import { assert, TestSuite } from './TestRunner';
import { newGame, withFlag } from './FirstYearSpringStreet.test';
import { academyFlowBugRig, clearAcademyBlocks } from './AcademyFlowBugRig';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import { FIRST_YEAR_ENTRUSTED_CHILD as CHILD } from '../assets/scripts/core/systems/FirstYearFlow';
import { dueYear2Letter, year2LetterStoryId, YEAR2_LETTER_TABLE } from '../assets/scripts/core/systems/Year2Letters';
import { Year2LetterDesk, type LetterSurface } from '../assets/scripts/ui/scenes/lobby/Year2LetterDesk';
import { YEAR2_LETTERS_ZH } from '../assets/scripts/ui/scenes/lobby/Year2LettersZh';
import type { EventModalModel } from '../assets/scripts/ui/core/SeasonEventModalModel';
import type { AcademyLetterDesk } from '../assets/scripts/ui/core/AcademyFlowController';

const ON = { ...YEAR2_LETTER_TABLE, enabled: true };
const NPCS = ['npc_01', 'npc_02', 'npc_04', 'npc_05', 'npc_09', 'npc_10', 'npc_14', 'npc_16', 'npc_22'];
const friends = (): number[] => NPCS.map((id) => FriendshipService.getInstance().get(id));
const flush = async (): Promise<void> => { for (let i = 0; i < 30; i++) await new Promise<void>((r) => setTimeout(r, 0)); };

/** 測試用翻譯表：鍵＋內容佔位（正式句子未核准，不放進遊戲） */
function fakeTexts(skip: readonly string[] = []): void {
    const i18n = services().i18n as unknown as { _locale: string; cache: Map<string, { strings: Record<string, string>; fonts: object }> };
    i18n.cache.clear();
    const strings: Record<string, string> = {};
    for (const l of ['spring', 'summer', 'autumn', 'winter']) {
        for (const part of ['title', 'body', 'body_child', 'body_child_f', 'reply_a', 'reply_b', 'ami_a', 'ami_b']) {
            const key = `ui.year2_letter.${l}.${part}`;
            if (!skip.includes(key)) strings[key] = `${l}.${part}${part.startsWith('body_child') ? ':{0}' : ''}`;
        }
    }
    i18n.cache.set(i18n._locale, { strings, fonts: {} });
}

/** 依序回答 picks；沒給的一律按第一顆 */
function surface(picks: Array<0 | 1 | null> = []): LetterSurface & { shown: EventModalModel[] } {
    const shown: EventModalModel[] = [];
    return { shown, show: async (m) => { shown.push(m); return picks.length > 0 ? picks.shift()! : 0; }, dismiss: () => undefined };
}

async function game(skip: readonly string[] = []): Promise<any> {
    const session = await newGame();
    FriendshipService.getInstance().loadSnapshot({});
    fakeTexts(skip);
    return session;
}

function addChild(session: any, gender: string): void {
    const kid = { ...session.roster[0], id: CHILD.id, name: '小名', gender, age: 8 };
    session._roster.replaceAll([...session.roster, kid]);
}

/** 學府流程接上劇情信：讀 session 的劇情紀錄，修業紀錄用 rig 自己的 */
async function academy(desk: AcademyLetterDesk) {
    const h = await academyFlowBugRig();
    (h.ctrl as any)._deps.letters = desk;
    assert.isTrue(await h.ctrl.enroll());
    await flush();
    return h;
}

const seenIds = (session: any): string[] => Object.keys(session.storyAuthority().meta().seen).filter((id) => id.startsWith('YEAR2_'));

export function createYear2LettersSuite(): TestSuite {
    const suite = new TestSuite('Year2Letters');

    suite.test('資料：旗標已開；四封回合 2/11/20/29、每封兩個選項都有看過紀錄劇本', async () => {
        assert.equals(true, YEAR2_LETTER_TABLE.enabled);
        assert.equals('2,11,20,29', YEAR2_LETTER_TABLE.letters.map((l) => l.turn).join());
        const config = require('../assets/resources/data/story-config.json') as { stories: Array<{ id: string; repeatable: boolean }> };
        for (const l of YEAR2_LETTER_TABLE.letters) {
            for (const o of ['a', 'b'] as const) assert.equals(false, config.stories.find((s) => s.id === year2LetterStoryId(l.id, o))?.repeatable);
        }
        assert.equals('spring', dueYear2Letter(YEAR2_LETTER_TABLE, 36, {})?.id ?? '');
    });

    suite.test('旗標關：不彈、不記、不發', () => withFlag(true, async () => {
        const session = await game();
        const s = surface();
        const h = await academy(new Year2LetterDesk(s, { ...YEAR2_LETTER_TABLE, enabled: false }));
        await h.ctrl.qaFastForward(12);
        await clearAcademyBlocks(h);
        await flush();
        assert.equals(0, s.shown.length);
        assert.equals(0, seenIds(session).length);
        assert.equals(0, friends().reduce((a, b) => a + b, 0));
    }));

    suite.test('沒入學：沒有修業畫面就不收', () => withFlag(true, async () => {
        const session = await game();
        const s = surface();
        const h = await academyFlowBugRig();
        (h.ctrl as any)._deps.letters = new Year2LetterDesk(s, ON);
        await h.ctrl.openFromMenu();
        await flush();
        assert.equals(0, s.shown.length);
        assert.equals(0, seenIds(session).length);
    }));

    suite.test('第 2 回合彈春信；讀信再二選一，獎勵與選項無關、只發一次；重開學府不重彈', () => withFlag(true, async () => {
        const results: string[] = [];
        for (const pick of [0, 1] as const) {
            const session = await game();
            const s = surface([0, pick]);
            const h = await academy(new Year2LetterDesk(s, ON));
            assert.equals(0, s.shown.length, '第 1 回合不送');
            await h.ctrl.act({ actionType: 'REST' });
            await flush();
            assert.equals(0, s.shown.length, '結算還沒確認不送');
            await h.ctrl.confirm();
            await flush();
            assert.equals(3, s.shown.length);
            assert.equals('spring.body', s.shown[0].line);
            assert.equals(1, s.shown[0].textOnly);
            assert.equals('spring.reply_a|spring.reply_b', s.shown[1].options.map((o) => o.title).join('|'));
            assert.equals(pick === 0 ? 'spring.ami_a' : 'spring.ami_b', s.shown[2].line);
            assert.equals(year2LetterStoryId('spring', pick === 0 ? 'a' : 'b'), seenIds(session).join());
            results.push(friends().join());
            await h.ctrl.openFromMenu();
            await flush();
            assert.equals(3, s.shown.length);
        }
        assert.equals(results[0], results[1]);
        assert.equals('8,8,0,0,0,0,0,0,0', results[0]);
    }));

    suite.test('回合被跳過：下一個停點依序補送四封，結業前送完；夏冬回體力 20', () => withFlag(true, async () => {
        const session = await game();
        const s = surface();
        const energies: number[] = [];
        const desk = new Year2LetterDesk(s, ON);
        const h = await academy({ due: () => false, deliver: async () => null, close: () => undefined });
        await h.ctrl.qaFastForward(30);
        await clearAcademyBlocks(h);
        h.port.record!.committed.energy = 10;
        (h.ctrl as any)._deps.letters = {
            due: (turn: number) => desk.due(turn), close: () => desk.close(),
            deliver: async (turn: number) => { energies.push(h.port.record!.committed.energy); return desk.deliver(turn); },
        } as AcademyLetterDesk;
        await h.ctrl.openFromMenu();
        await flush();
        assert.equals(12, s.shown.length);
        assert.equals('spring.title,summer.title,autumn.title,winter.title', [0, 3, 6, 9].map((i) => s.shown[i].heading).join());
        assert.equals('10,10,30,30', energies.join());
        assert.equals(50, h.port.record!.committed.energy);
        assert.equals(4, seenIds(session).length);
        // npc_01 春 8＋冬 6；npc_02 春秋各 8＋冬 6
        assert.equals('14,22,8,8,14,6,8,6,8', friends().join());
        assert.equals('winter.body', s.shown[9].line, '沒有託付孩子');
    }));

    suite.test('有託付孩子：冬信用孩子版本文、親子好感 +3；女孩有自己的句子；存讀檔不重發', () => withFlag(true, async () => {
        for (const [gender, part] of [['男', 'body_child'], ['女', 'body_child_f']] as const) {
            const session = await game();
            addChild(session, gender);
            const before = session.childFavor(CHILD.id);
            const s = surface();
            const desk = new Year2LetterDesk(s, ON);
            for (let i = 0; i < 4; i++) assert.isTrue((await desk.deliver(29)) !== null);
            assert.equals(`winter.${part}:小名`, s.shown[s.shown.length - 1].line);
            assert.equals(before + 3, session.childFavor(CHILD.id));
            const got = friends().join();
            await session.applySnapshot(session.createSnapshot());
            fakeTexts();
            assert.equals(false, desk.due(36));
            assert.equals(null, await desk.deliver(36));
            assert.equals(got, friends().join(), '街坊代號的交情有進存檔');
            assert.equals(before + 3, session.childFavor(CHILD.id));
        }
    }));

    suite.test('中途收掉或缺句子：不記、不發，之後還會再送', () => withFlag(true, async () => {
        const session = await game();
        for (const picks of [[null], [0, null]] as Array<Array<0 | null>>) {
            const desk = new Year2LetterDesk(surface(picks), ON);
            assert.equals(null, await desk.deliver(2));
            assert.isTrue(desk.due(2));
        }
        fakeTexts(['ui.year2_letter.spring.ami_b']);
        const zhKey = 'ui.year2_letter.spring.ami_b';
        const zhAmi = YEAR2_LETTERS_ZH[zhKey];
        delete (YEAR2_LETTERS_ZH as Record<string, string>)[zhKey]; // 後備表也要拿掉，缺字才會整封不出
        const s = surface();
        const gone = await new Year2LetterDesk(s, ON).deliver(2);
        (YEAR2_LETTERS_ZH as Record<string, string>)[zhKey] = zhAmi;
        assert.equals(null, gone);
        assert.equals(0, s.shown.length);
        assert.equals(0, seenIds(session).length);
        assert.equals(0, friends().reduce((a, b) => a + b, 0));
    }));

    return suite;
}
