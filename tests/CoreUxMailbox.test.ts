import { assert, TestSuite } from './TestRunner';
import type { MindRequest, MindRequestKind } from '../assets/scripts/core/mind/MindTypes';
import { REPLY_DENY, REPLY_GRANT } from '../assets/scripts/core/mind/MindLineTemplates';
import type { SeasonDigestNote } from '../assets/scripts/core/systems/SeasonDigest';
import { buildDigestRows } from '../assets/scripts/ui/components/mind/SeasonDigestView';
import { mailboxNodeRect, mailboxOccupiedRects, mailboxScreen } from '../assets/scripts/ui/coreux/MailboxLayout';
import { mindMailState } from '../assets/scripts/ui/components/mind/MindRequestView';
import { keepMailOrder, letterItem, lifeLetterItem, mailOrder, nextMail, noteItem, quoteLine, type MailItem } from '../assets/scripts/ui/coreux/MailboxModel';
import { MAILBOX_TEXT, mailboxText } from '../assets/scripts/ui/coreux/MailboxText';
import { unreadLifeLetters, type LifeLetterMail } from '../assets/scripts/core/life/LifeLetters';
import { uxFrame, UX_MIN, type UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { checkUxScreen, UX_TEST_SIZES, type UxTestSize } from './coreux/uxScreenCheck';

/** 長信要檢查的尺寸（含 UX_TEST_SIZES 沒有的 1280x720、360x640） */
const LONG_LETTER_SIZES: readonly UxTestSize[] = [{ w: 844, h: 390 }, { w: 667, h: 375 }, { w: 1280, h: 720 }, { w: 390, h: 844 }, { w: 360, h: 640 }];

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

    suite.test('武將來信的按鈕：有 onFind 才有「去見一面」，兩顆並排（橫直屏）；沒有就只剩「知道了」', () => {
        const items = [life('g1')];
        const buttonsOf = (w: number, h: number, findable: boolean) => mailboxScreen(w, h, { items, openKey: 'life:g1', page: 0, answered: false, findable }, t)
            .items.flatMap((d) => (d.k === 'button' && d.name.startsWith('BtnLifeLetter') ? [d] : [])) as Array<Extract<UxItem, { k: 'button' }>>;
        assert.equals('BtnLifeLetterAck-0', buttonsOf(844, 390, false).map((d) => d.name).join(','));
        for (const [w, h] of [[844, 390], [390, 844]]) {
            const both = buttonsOf(w, h, true);
            assert.equals('BtnLifeLetterAck-0,BtnLifeLetterFind-0', both.map((d) => d.name).join(','));
            assert.equals('知道了,去見一面', both.map((d) => d.label).join(','));
            assert.equals(both[0].y, both[1].y);
            assert.isTrue(both[1].x > both[0].x);
        }
    });

    suite.test('來信列表有寄信人頭像，紀要沒有；沒給 findable 時打開來信也不出現「去見一面」', () => {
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

    suite.test('信箱入口狀態：未讀＝等你回＋未讀紀要＋未讀來信；有任何信件入口才顯示', () => {
        const life: LifeLetterMail[] = [
            { id: 'a', templateId: 'x', senderId: 'g1', targetId: null, season: 1, args: {}, read: false },
            { id: 'b', templateId: 'x', senderId: 'g1', targetId: null, season: 1, args: {}, read: true },
        ];
        const state = mindMailState([{ status: 'PENDING' }, { status: 'ACKED' }], [{ read: false }, { read: true }], life);
        assert.equals(3, state.unread);
        assert.isTrue(state.hasMail);
        assert.equals(0, mindMailState([], [], []).unread);
        assert.isFalse(mindMailState([], [], []).hasMail);
        assert.isTrue(mindMailState([{ status: 'ACKED' }], [], []).hasMail);
        assert.equals(0, mindMailState([{ status: 'ACKED' }], [{ read: true }], []).unread);
    });

    suite.test('按鈕換算成節點座標（畫布中心原點、左下角、y 向上）：橫屏、直屏、安全區各一組手算', () => {
        // 橫屏 1600x816、比例 1：左上 (100,50) 寬 200 高 60 → x=100-800=-700，y=816/2-50-60=298
        assert.equals('{"x":-700,"y":298,"w":200,"h":60}', JSON.stringify(mailboxNodeRect(uxFrame(1600, 816), { x: 100, y: 50, w: 200, h: 60 })));
        // 橫屏 800x408、比例 0.5（框仍是 1600x816）：x=0.5*(100-800)=-350，y=0.5*(408-50-60)=149，寬高各減半
        assert.equals('{"x":-350,"y":149,"w":100,"h":30}', JSON.stringify(mailboxNodeRect(uxFrame(800, 408), { x: 100, y: 50, w: 200, h: 60 })));
        // 直屏 390x844、比例 1：x=10-195=-185，y=844/2-20-40=362
        assert.equals('{"x":-185,"y":362,"w":100,"h":40}', JSON.stringify(mailboxNodeRect(uxFrame(390, 844), { x: 10, y: 20, w: 100, h: 40 })));
        // 安全區：寬 894、左邊瀏海 47 → 比例 0.5、框寬 1788，安全區左緣 x=47/0.5=94；(94,0) 寬 100 高 50
        // x=0.5*(94-894)=-400，y=0.5*(816/2-0-50)=179，寬 50、高 25
        assert.equals('{"x":-400,"y":179,"w":50,"h":25}', JSON.stringify(mailboxNodeRect(uxFrame(894, 408, { left: 47, right: 47, top: 0, bottom: 0 }), { x: 94, y: 0, w: 100, h: 50 })));
    });

    suite.test('信箱佔住的按鈕：關閉鈕與底部按鈕算，列表列不算', () => {
        const t2 = mailboxText();
        const list = mailboxScreen(844, 390, { items: [life('g1'), ...notes()], openKey: '', page: 0, answered: false }, t2);
        assert.isTrue(list.items.some((d) => d.k === 'button' && d.name.startsWith('MailRow')));
        assert.equals(1, mailboxOccupiedRects(list.frame, list.items).length);
        const opened = mailboxScreen(844, 390, { items: [life('g1'), ...notes()], openKey: 'life:g1', page: 0, answered: false, findable: true }, t2);
        assert.equals(3, mailboxOccupiedRects(opened.frame, opened.items).length);
    });

    suite.test('武將來信各種手機與平板：不出界、不重疊、字與按鈕大小過版面檢查（長信也一樣）', () => {
        // 長信：150 個字（不含換行）、5 個換行。短橫屏分欄放不下時整頁看信，字級不可低於 UX_MIN
        const long = Array.from({ length: 6 }, () => '某'.repeat(25)).join('\n');
        const items = [life('g1', {}, long), life('g2', { read: true }, long), ...notes()];
        for (const size of UX_TEST_SIZES) {
            for (const findable of [false, true]) {
                for (const openKey of ['', 'life:g1', 'life:g2']) {
                    const s = mailboxScreen(size.w, size.h, { items, openKey, page: 0, answered: false, findable }, t, size.insets);
                    assert.equals('', checkUxScreen(size, s.frame, s.items).join('\n'));
                }
            }
        }
        // 標題列不在這張卡的範圍：360x640 直屏的標題列（副標 11.6、返回鈕 42.7px）在舊版 77ca183261 就已經不合格（既有問題，見 PR 內文）。
        // 這裡只檢查來信自己的部分（信紙不溢出、內文字級、兩顆按鈕大小），把標題列的項目排除。
        for (const size of LONG_LETTER_SIZES) {
            const s = mailboxScreen(size.w, size.h, { items, openKey: 'life:g1', page: 0, answered: false, findable: true }, t, size.insets);
            const headerBox = s.items.find((d) => d.k === 'box' && d.style === 'header') as Extract<UxItem, { k: 'box' }> | undefined;
            const headerBottom = headerBox?.h ?? 0;
            const letterOnly = s.items.filter((d) => !('y' in d && 'h' in d && (d as { y: number; h: number }).y + (d as { y: number; h: number }).h <= headerBottom));
            assert.equals('', checkUxScreen(size, s.frame, letterOnly).join('\n'));
            const body = s.items.find((d) => d.k === 'text' && d.text === long) as Extract<UxItem, { k: 'text' }>;
            const min = size.h > size.w ? UX_MIN.portrait.font : UX_MIN.landscape.font;
            assert.isTrue(body.size >= min, `${size.w}x${size.h} 字級 ${body.size} 低於 ${min}`);
        }
    });

    suite.test('短信在橫屏仍左列表右信件；長信在橫屏放不下時整頁看信（列表隱藏）', () => {
        const short = life('g1', {}, '短信。');
        const sShort = mailboxScreen(844, 390, { items: [short], openKey: 'life:g1', page: 0, answered: false, findable: true }, t).items;
        assert.isTrue(sShort.some((d) => d.k === 'button' && d.name === 'MailRow-0'));
        const long = Array.from({ length: 6 }, () => '某'.repeat(25)).join('\n');
        const sLong = mailboxScreen(844, 390, { items: [life('g1', {}, long)], openKey: 'life:g1', page: 0, answered: false, findable: true }, t).items;
        assert.isFalse(sLong.some((d) => d.k === 'button' && d.name === 'MailRow-0'));
        assert.isTrue(sLong.some((d) => d.k === 'button' && d.name === 'BtnMailBack'));
    });

    suite.test('翻譯申請檔與程式裡的中文同值，沿用的舊文字真的存在', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const zh = require('../assets/resources/i18n/zh-TW.json') as Record<string, string>;
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const requests = [require('../i18n-requests/PROG-2-12399.json'), require('../i18n-requests/PROG-2-12771.json'), require('../i18n-requests/popup-queue-1226.json')] as Array<{ requests: Array<{ key: string; zhTW: string }> }>;
        const asked = new Map(requests.flatMap((r) => r.requests).map((r) => [r.key, r.zhTW]));
        for (const [key, text] of Object.entries(MAILBOX_TEXT)) {
            assert.equals(text, key.startsWith('ui.mailbox.') ? asked.get(key) : zh[key] ?? asked.get(key), key);
        }
        assert.equals('看下一封：張遼', t('ui.mailbox.next', '張遼'));
        assert.equals('已譯', mailboxText(() => '已譯')('ui.mailbox.back'));
    });

    suite.test('整頁白瓷：沒有深咖啡底，白底上的字用深色，標籤字維持淺色', () => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const drawn = mailboxScreen(w, h, { items: [life('g1'), ...notes()], openKey: 'life:g1', page: 0, answered: false, findable: true }, t).items;
            drawn.forEach((d, i) => {
                if (d.k === 'button') assert.isTrue(!!d.paint, d.name);
                if (d.k === 'box' && (d.style === 'header' || d.style === 'paper')) assert.isTrue(!!d.paint, d.style);
                if (d.k !== 'text' || (d.color !== 'cream' && d.color !== 'dim')) return;
                const before = drawn[i - 1];
                assert.equals(before?.k === 'box' && before.style === 'tag', !d.tint, d.text);
            });
        }
    });

    return suite;
}
