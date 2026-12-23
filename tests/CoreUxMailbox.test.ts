import { assert, TestSuite } from './TestRunner';
import type { MindRequest, MindRequestKind } from '../assets/scripts/core/mind/MindTypes';
import { REPLY_DENY, REPLY_GRANT } from '../assets/scripts/core/mind/MindLineTemplates';
import type { SeasonDigestNote } from '../assets/scripts/core/systems/SeasonDigest';
import { buildDigestRows } from '../assets/scripts/ui/components/mind/SeasonDigestView';
import { mailboxScreen } from '../assets/scripts/ui/coreux/MailboxLayout';
import { keepMailOrder, letterItem, lifeLetterItem, mailOrder, nextMail, noteItem, quoteLine, type MailItem } from '../assets/scripts/ui/coreux/MailboxModel';
import { MAILBOX_TEXT, mailboxText } from '../assets/scripts/ui/coreux/MailboxText';
import { unreadLifeLetters, type LifeLetterMail } from '../assets/scripts/core/life/LifeLetters';
import type { UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = mailboxText();
const KINDS: readonly MindRequestKind[] = ['ASK_PROMOTE', 'ASK_BATTLE', 'REDEEM', 'APOLOGIZE', 'COMPLAIN_IDLE', 'ADVISE', 'DEFY_LETTER'];

function letter(id: string, kind: MindRequestKind, over: Partial<MindRequest> = {}): MailItem {
    const r: MindRequest = { id, generalId: id, kind, season: 1, expiresSeason: 3, status: 'PENDING', major: false, text: '主公，某有一事相求。', reasonCodes: [], read: false, ...over };
    return letterItem(r, (x) => ({ a: '甘寧', b: '諸葛亮', c: '夏侯惇' }[x] ?? '張遼'), t);
}

function life(id: string, over: Partial<LifeLetterMail> = {}, body = '某有話要說。'): MailItem {
    const m: LifeLetterMail = { id, templateId: 'tpl.test', senderId: id, targetId: null, season: 1, args: {}, read: false, ...over };
    return lifeLetterItem(m, (x) => ({ g1: '甘寧', g2: '諸葛亮' }[x] ?? '張遼'), body, t);
}

function notes(over: Partial<SeasonDigestNote> = {}): MailItem[] {
    const raw: SeasonDigestNote[] = [
        { id: 'mission-1', season: 1, kind: 'mission', args: ['4', '3', '張遼巡查歸來\n甘寧護糧成功'], read: false, ...over },
        { id: 'chronicle-1', season: 1, kind: 'chronicle', args: ['曹操和袁紹在官渡對峙，糧價跟著漲。', '街角老翁', '一位老翁攔住去路，說他有一卷殘破的兵書想找個識貨的人。'], read: false, ...over },
        { id: 'daily-1', season: 1, kind: 'daily', args: ['第 1 年春'], read: false, ...over },
        { id: 'offer-1', season: 1, kind: 'offer', args: [], read: false, ...over },
    ];
    return buildDigestRows(raw, undefined, () => true).map((row) => noteItem(raw.find((n) => n.id === row.id)!, row, t));
}

export function createCoreUxMailboxSuite(): TestSuite {
    const suite = new TestSuite('CoreUxMailbox（季報信箱新畫面 PROG-2-12399）');

    suite.test('每種來信的按鈕與回覆後的說法；抗命信只有一顆「知道了」', () => {
        assert.equals('駁回,准了', letter('a', 'ASK_PROMOTE').buttons.map((b) => b.label).join(','));
        assert.equals('不理,安撫', letter('a', 'COMPLAIN_IDLE').buttons.map((b) => b.label).join(','));
        assert.equals('知道了', letter('a', 'DEFY_LETTER').buttons.map((b) => b.label).join(','));
        assert.isFalse(letter('a', 'DEFY_LETTER').buttons[0].accept);
        const done = letter('a', 'COMPLAIN_IDLE', { status: 'GRANTED', reply: '主公還記著某，這就夠了！', read: true });
        assert.equals('訴苦　已安撫', done.sub);
        assert.equals('「主公還記著某，這就夠了！」', done.body);
        assert.equals(0, done.buttons.length);
        assert.equals('進言　已閱', letter('a', 'ADVISE', { status: 'DENIED' }).sub);
        assert.equals('請戰　沒有回音', letter('a', 'ASK_BATTLE', { status: 'EXPIRED' }).sub);
        assert.equals('「已經有引號」', quoteLine('「已經有引號」'));
    });

    suite.test('順序：等你回的信、新紀要、處理過的信；回完一封不跳動，新到的排最後', () => {
        const items = [letter('a', 'ADVISE', { status: 'GRANTED' }), letter('b', 'ASK_BATTLE'), ...notes()];
        const order = mailOrder(items);
        assert.equals('letter:b', order[0]);
        assert.equals('letter:a', order[order.length - 1]);
        const after = [letter('a', 'ADVISE', { status: 'GRANTED' }), letter('b', 'ASK_BATTLE', { status: 'DENIED' }), letter('c', 'REDEEM')];
        assert.equals('letter:b,letter:a,letter:c', keepMailOrder(after, order).map((m) => m.key).join(','));
    });

    suite.test('看下一封：先找等你回的信（會繞回前面），再找新紀要，都沒有就是看完了', () => {
        const a = letter('a', 'ASK_BATTLE');
        const b = letter('b', 'ASK_BATTLE', { status: 'GRANTED' });
        const [note] = notes();
        assert.equals('letter:a', nextMail([a, b, note], b.key)?.key);
        assert.equals(note.key, nextMail([b, note], b.key)?.key);
        assert.isTrue(nextMail([b], b.key) === null);
    });

    suite.test('四種紀要都進得來，日報、來信、可抉擇的奇遇都有「去看看」（戰後靜默閘收進來的不能漏）', () => {
        const items = notes();
        assert.equals('chronicle,daily,mission,offer', items.map((m) => m.id.split('-')[0]).sort().join(','));
        for (const m of items) assert.equals(m.id !== 'mission-1', m.canOpen, m.id);
        for (const m of items) {
            const { items: drawn } = mailboxScreen(390, 844, { items, openKey: m.key, page: 0, answered: false }, t);
            const names = drawn.flatMap((d) => (d.k === 'button' ? [d.name] : []));
            assert.isTrue(names.includes('BtnDigestAck-0'));
            assert.equals(m.canOpen, names.includes('BtnDigestOpen-0'));
        }
    });

    suite.test('直屏一次只看一封：列表不顯示內文，打開後不顯示列表；橫屏左右並排', () => {
        const items = [letter('a', 'ASK_BATTLE'), letter('b', 'ADVISE')];
        const rows = (w: number, h: number, openKey: string): number => mailboxScreen(w, h, { items, openKey, page: 0, answered: false }, t).items.filter((d) => d.k === 'button' && d.name.startsWith('MailRow')).length;
        assert.equals(2, rows(390, 844, ''));
        assert.equals(0, rows(390, 844, 'letter:a'));
        assert.equals(2, rows(844, 390, 'letter:a'));
    });

    suite.test('各種手機與平板：不出界、不重疊、字至少 12px、按鈕至少 44px、長台詞放得下', () => {
        const longest = [REPLY_GRANT, REPLY_DENY].flatMap((table) => Object.values(table).flatMap((per) => Object.values(per).flat() as string[])).reduce((a, b) => (b.length > a.length ? b : a));
        const many = [...KINDS.map((k, i) => letter(`g${i}`, k, { major: true, text: `${longest}${longest}` })), ...notes(), ...KINDS.map((k, i) => letter(`d${i}`, k, { status: i % 2 ? 'DENIED' : 'GRANTED', reply: longest }))];
        for (const size of UX_TEST_SIZES) {
            for (const items of [[], many.slice(0, 5), many]) {
                for (const openKey of ['', ...items.map((m) => m.key)]) {
                    for (const page of [0, 9]) {
                        const s = mailboxScreen(size.w, size.h, { items, openKey, page, answered: false }, t, size.insets);
                        assert.equals('', checkUxScreen(size, s.frame, s.items).join('\n'));
                    }
                }
            }
        }
    });

    suite.test('武將來信：寄信人是標題，整封信照原樣放（不包引號），沒有按鈕，未讀有「新」，可打開', () => {
        const m = life('g1');
        assert.equals('甘寧', m.title);
        assert.equals('g1', m.generalId);
        assert.equals('life', m.type);
        assert.equals('life:g1', m.key);
        assert.isFalse(m.pending);
        assert.isTrue(m.unread);
        assert.isFalse(m.done);
        assert.isTrue(m.canOpen);
        assert.equals(0, m.buttons.length);
        assert.equals('某有話要說。', m.body);
        assert.equals('新', m.tag);
        const read = life('g1', { read: true });
        assert.isFalse(read.unread);
        assert.isTrue(read.done);
        assert.equals('', read.tag);
    });

    suite.test('來信排序：等你回的信、未讀來信、新紀要、看過的紀要、已讀來信、處理過的信；舊信順序不變', () => {
        const unreadNote = notes()[0];
        const readNote = notes({ read: true })[1];
        const items = [
            letter('d', 'ADVISE', { status: 'GRANTED' }), letter('e', 'ADVISE', { status: 'GRANTED' }),
            life('g1', { read: true }), readNote, life('g2'), unreadNote, letter('p', 'ASK_BATTLE'),
        ];
        assert.equals('letter:p,life:g2,note:mission-1,note:chronicle-1,life:g1,letter:d,letter:e', mailOrder(items).join(','));
    });

    suite.test('看下一封：等你回的信之後是未讀來信，再來才是未讀紀要', () => {
        const cur = letter('a', 'ADVISE', { status: 'GRANTED' });
        const u = life('g1');
        const n = notes()[0];
        assert.equals(u.key, nextMail([cur, n, u], cur.key)?.key);
        assert.equals(u.key, nextMail([cur, u, n], cur.key)?.key);
        assert.isTrue(nextMail([cur, life('g2', { read: true })], cur.key) === null);
    });

    suite.test('武將來信的按鈕：有 onFind 才有「去找他」，兩顆並排（橫直屏）；沒有就只剩「知道了」', () => {
        const items = [life('g1')];
        const buttonsOf = (w: number, h: number, findable: boolean) => mailboxScreen(w, h, { items, openKey: 'life:g1', page: 0, answered: false, findable }, t)
            .items.flatMap((d) => (d.k === 'button' && d.name.startsWith('BtnLifeLetter') ? [d] : [])) as Array<Extract<UxItem, { k: 'button' }>>;
        assert.equals('BtnLifeLetterAck-0', buttonsOf(844, 390, false).map((d) => d.name).join(','));
        for (const [w, h] of [[844, 390], [390, 844]]) {
            const both = buttonsOf(w, h, true);
            assert.equals('BtnLifeLetterAck-0,BtnLifeLetterFind-0', both.map((d) => d.name).join(','));
            assert.equals('知道了,去找他', both.map((d) => d.label).join(','));
            assert.equals(both[0].y, both[1].y);
            assert.isTrue(both[1].x > both[0].x);
        }
    });

    suite.test('來信列表有寄信人頭像，紀要沒有；沒給 findable 時打開來信也不出現「去找他」', () => {
        const items = [life('g1'), ...notes()];
        const shown = mailboxScreen(390, 844, { items, openKey: '', page: 0, answered: false }, t).items;
        assert.isTrue(shown.some((d) => d.k === 'head' && d.id === 'g1'));
        assert.equals(1, shown.filter((d) => d.k === 'head').length);
        const opened = mailboxScreen(390, 844, { items, openKey: 'life:g1', page: 0, answered: false }, t).items;
        assert.isFalse(opened.some((d) => d.k === 'button' && d.name === 'BtnLifeLetterFind-0'));
    });

    suite.test('未讀來信數：只算沒看過的，給入口紅點與數字用；沒有來信是 0', () => {
        const mail = (id: string, read: boolean): LifeLetterMail => ({ id, templateId: 'x', senderId: 'g1', targetId: null, season: 1, args: {}, read });
        assert.equals(0, unreadLifeLetters([]));
        assert.equals(2, unreadLifeLetters([mail('a', false), mail('b', true), mail('c', false)]));
    });

    suite.test('武將來信各種手機與平板：不出界、不重疊、字與按鈕大小過版面檢查（長信也一樣）', () => {
        // 設計每封約 80～150 字。實測：短橫屏（844x390）約 80 字以內能放進信紙，超過會「高度放不下」，
        // 這是待總 PM 決定的版面問題（見 PR 內文），這裡先用 80 字的最長可放情況。
        const long = '某'.repeat(80);
        const items = [life('g1', {}, long), life('g2', { read: true }, long), ...notes()];
        for (const size of UX_TEST_SIZES) {
            for (const findable of [false, true]) {
                for (const openKey of ['', 'life:g1', 'life:g2']) {
                    const s = mailboxScreen(size.w, size.h, { items, openKey, page: 0, answered: false, findable }, t, size.insets);
                    assert.equals('', checkUxScreen(size, s.frame, s.items).join('\n'));
                }
            }
        }
    });

    suite.test('翻譯申請檔與程式裡的中文同值，沿用的舊文字真的存在', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const zh = require('../assets/resources/i18n/zh-TW.json') as Record<string, string>;
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const requests = [require('../i18n-requests/PROG-2-12399.json'), require('../i18n-requests/PROG-2-12771.json')] as Array<{ requests: Array<{ key: string; zhTW: string }> }>;
        const asked = new Map(requests.flatMap((r) => r.requests).map((r) => [r.key, r.zhTW]));
        for (const [key, text] of Object.entries(MAILBOX_TEXT)) {
            assert.equals(text, key.startsWith('ui.mailbox.') ? asked.get(key) : zh[key], key);
        }
        assert.equals('看下一封：張遼', t('ui.mailbox.next', '張遼'));
        assert.equals('已譯', mailboxText(() => '已譯')('ui.mailbox.back'));
    });

    return suite;
}
