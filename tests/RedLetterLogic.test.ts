/**
 * RedLetterLogic — 紅顏往來 v66 A 段純邏輯測試
 * 涵蓋：寄信條件、回信決策與原因代碼、每人 20 封上限、年齡、信件序號與表情、
 * 選項紀錄、舊檔讀取、存讀一致、季好感上限（假介面）、台詞佔位符與寄出檢查。
 */
import { assert, TestSuite } from './TestRunner';
import {
    allowedRedLetterKinds,
    answerRedLetter,
    appendRedLetter,
    applyRedLetterGain,
    canRomance,
    checkRedLetterSendable,
    decideRedLetterReply,
    fromSave,
    hasInteractedWith,
    nextLetterBranch,
    parseRedLetterLine,
    RED_LETTER_CAP_PER_PERSON,
    RED_LETTER_SEASON_GAIN_CAP,
    recallCodeFor,
    redLetterLineId,
    resolveAgeForRomance,
    rollRedLetter,
    smileCountOf,
    toSave,
    type RedLetterInteraction,
    type RedLetterDraft,
    type RedLetterSeasonGainPort,
    type RedLettersState,
} from '../assets/scripts/core/systems/RedLetterLogic';
import { ADULT_ONLY_AGE } from '../assets/scripts/shared/rules/AgeGate';

const WORK: RedLetterInteraction = { personId: 'gen-a', kind: 'work', day: 10 };

/** 假季好感介面（不接 friendshipSeason） */
function fakeGainPort(initial: Record<string, number> = {}): RedLetterSeasonGainPort & { added: Record<string, number> } {
    const seasonGain: Record<string, number> = { ...initial };
    const added: Record<string, number> = {};
    return {
        added,
        seasonGainOf: (id: string) => seasonGain[id] ?? 0,
        addGain: (id: string, amount: number) => {
            seasonGain[id] = (seasonGain[id] ?? 0) + amount;
            added[id] = (added[id] ?? 0) + amount;
            return seasonGain[id];
        },
    };
}

function sendMany(state: RedLettersState, personId: string, n: number): RedLettersState {
    let s = state;
    for (let i = 0; i < n; i++) s = appendRedLetter(s, personId).state;
    return s;
}

export function createRedLetterLogicSuite(): TestSuite {
    const suite = new TestSuite('RedLetterLogic (紅顏往來 v66 A 段)');

    // ── 寄信條件 ──
    suite.test('沒互動過的人不寄（即使擲到機會）', () => {
        assert.isFalse(hasInteractedWith('gen-b', [WORK], 20), '無互動');
        assert.isFalse(rollRedLetter('gen-b', [WORK], 20, () => 0), '無互動就 false');
    });

    suite.test('互動過的人才有機會：擲骰小於機率才寄', () => {
        assert.isTrue(hasInteractedWith('gen-a', [WORK], 20), '打工算互動');
        assert.isTrue(rollRedLetter('gen-a', [WORK], 20, () => 0.01), '骰低於機率寄');
        assert.isFalse(rollRedLetter('gen-a', [WORK], 20, () => 0.99), '骰高於機率不寄');
    });

    suite.test('太舊的互動不算（只算最近 4 季＝360 天）', () => {
        const old: RedLetterInteraction[] = [{ personId: 'gen-a', kind: 'work', day: 10 }];
        assert.isTrue(hasInteractedWith('gen-a', old, 10 + 360), '剛好 360 天內算');
        assert.isFalse(hasInteractedWith('gen-a', old, 10 + 361), '超過 4 季不算');
        assert.isFalse(rollRedLetter('gen-a', old, 10 + 361, () => 0), '太舊就不擲來信');
        const future: RedLetterInteraction[] = [{ personId: 'gen-a', kind: 'work', day: 50 }];
        assert.isFalse(hasInteractedWith('gen-a', future, 10), '未來日不算');
    });

    suite.test('互動來源涵蓋打工、送禮、戰役、節日', () => {
        const kinds: RedLetterInteraction[] = [
            { personId: 'p1', kind: 'work', day: 1 },
            { personId: 'p2', kind: 'gift', day: 1 },
            { personId: 'p3', kind: 'battle', day: 1 },
            { personId: 'p4', kind: 'festival', day: 1 },
        ];
        for (const it of kinds) {
            assert.isTrue(hasInteractedWith(it.personId, kinds, 1), `${it.kind} 可觸發`);
        }
    });

    // ── 回信決策 ──
    suite.test('近況忙：不回，原因 busy，提示代碼不含遺失', () => {
        const d = decideRedLetterReply({
            personId: 'gen-a', personality: 'Loyal', friendship: 80,
            status: { busy: true, giftedDaysAgo: null },
        });
        assert.isFalse(d.replies, '不回');
        assert.equals('busy', d.reason, '原因代碼');
        assert.equals('hint.wait-busy', d.hint ?? '', '下次提示');
        assert.isTrue(d.replyDays === null, '不回無天數');
        assert.isFalse((d.hint ?? '').indexOf('遺失') >= 0, '不寫遺失');
    });

    suite.test('交情不夠：不回，原因 low-bond', () => {
        const d = decideRedLetterReply({
            personId: 'gen-a', personality: 'Wise', friendship: 5,
            status: { busy: false, giftedDaysAgo: null },
        });
        assert.isFalse(d.replies, '不回');
        assert.equals('low-bond', d.reason, '原因代碼');
        assert.equals('hint.meet-first', d.hint ?? '', '提示：先見一面');
    });

    suite.test('剛收過禮：不回，原因 just-gifted；隔夠天數就回', () => {
        const base = { personId: 'gen-a', personality: 'Brave' as const, friendship: 50 };
        const soon = decideRedLetterReply({ ...base, status: { busy: false, giftedDaysAgo: 1 } });
        assert.equals('just-gifted', soon.reason, '剛收禮');
        assert.isFalse(soon.replies, '不回');
        assert.equals('hint.gap-gift', soon.hint ?? '', '提示：隔幾天再送');

        const later = decideRedLetterReply({ ...base, status: { busy: false, giftedDaysAgo: 5 } });
        assert.isTrue(later.replies, '隔夠天數回');
        assert.equals('ok', later.reason, '原因 ok');
        assert.isTrue(later.hint === null, '回信不給提示');
    });

    suite.test('回信天數依個性與交情，範圍 1～4', () => {
        const status = { busy: false, giftedDaysAgo: null };
        const loyal = decideRedLetterReply({ personId: 'g', personality: 'Loyal', friendship: 60, status });
        const wise = decideRedLetterReply({ personId: 'g', personality: 'Wise', friendship: 60, status });
        const wiseLow = decideRedLetterReply({ personId: 'g', personality: 'Wise', friendship: 20, status });
        assert.equals(1, loyal.replyDays ?? -1, '忠誠快回');
        assert.equals(2, wise.replyDays ?? -1, '智慧慢一天');
        assert.equals(3, wiseLow.replyDays ?? -1, '交情低多一天');
        assert.isTrue((wiseLow.replyDays ?? 0) <= 4, '不超過 4 天');
    });

    // ── 每人 20 封上限 ──
    suite.test('每人最多 20 封，超過丟最舊，保留最新 20 封', () => {
        const s = sendMany({}, 'gen-a', 25);
        const box = s['gen-a'];
        assert.equals(RED_LETTER_CAP_PER_PERSON, box.letters.length, '上限 20');
        // 規則：首封（seq 1）最後才丟；超過 20 封先丟最舊的未讀小事信（seq 2～6 共 5 封），故 seq 1 保留、7 起保留
        assert.equals(1, box.letters[0].seq, '首封保留（最後才丟）');
        assert.equals(7, box.letters[1].seq, '小事信 2～6 被丟，7 起保留');
        assert.equals(25, box.letters[box.letters.length - 1].seq, '最新保留');
        assert.equals(25, box.count, '總寄出數不受上限影響');
    });

    // ── 年齡 ──
    suite.test('年齡：18 歲可以浪漫（共用常數 ADULT_ONLY_AGE=18）', () => {
        assert.equals(18, ADULT_ONLY_AGE, '門檻 18（shared/rules/AgeGate.ts）');
        assert.isTrue(canRomance(18), '18 歲可浪漫');
        assert.isTrue(allowedRedLetterKinds(25, 18).indexOf('proposal') >= 0, '雙方 18 以上可提親');
    });

    suite.test('年齡：17 歲與未知年齡不可浪漫，只剩普通問候', () => {
        assert.isFalse(canRomance(17), '17 歲不可');
        assert.isFalse(canRomance(undefined), '未知不可');
        assert.isFalse(canRomance(null), 'null 不可');
        assert.equals(1, allowedRedLetterKinds(25, 17).length, '只剩 greeting');
        assert.equals('greeting', allowedRedLetterKinds(25, undefined)[0], '未知只給問候');
    });

    suite.test('年齡：有年齡資料就判斷，30 是正常年齡（不因數字是 30 而視為不明）', () => {
        assert.equals(30, resolveAgeForRomance(30) ?? -1, '30 是年齡');
        assert.isTrue(canRomance(30), '30 歲可寫浪漫');
        assert.isTrue(resolveAgeForRomance(undefined) === null, 'undefined 不明');
        assert.isTrue(resolveAgeForRomance(NaN) === null, 'NaN 不明');
        assert.isTrue(resolveAgeForRomance(null) === null, 'null 不明');
        assert.equals(22, resolveAgeForRomance(22) ?? -1, '正常年齡保留');
    });

    suite.test('年齡邊界：17 不可浪漫，18 才可（ADULT_ONLY_AGE=18）', () => {
        assert.equals(18, ADULT_ONLY_AGE, '門檻 18');
        assert.isFalse(canRomance(17), '17 歲不可浪漫');
        assert.isTrue(canRomance(18), '18 歲可浪漫');
        assert.equals(1, allowedRedLetterKinds(17, 17).length, '雙方 17 只給問候');
        assert.equals(1, allowedRedLetterKinds(17, 30).length, '玩家 17 只給問候');
        assert.equals(1, allowedRedLetterKinds(30, 17).length, '對方 17 只給問候');
        assert.equals(1, allowedRedLetterKinds(17, 18).length, '一方 17、另一方 18 不可愛慕，只給問候');
        assert.equals(1, allowedRedLetterKinds(18, 17).length, '一方 18、另一方 17 不可愛慕，只給問候');
        assert.equals(4, allowedRedLetterKinds(18, 18).length, '雙方 18 才有 4 種');
    });

    suite.test('年齡：愛慕類需雙方滿 18；17 與未成年只給友情；年齡不明只走友情；友情不限年齡', () => {
        assert.equals(4, allowedRedLetterKinds(18, 18).length, '雙方滿 18 歲：問候＋愛慕來信、愛慕送禮、提親共 4（ADULT_ONLY_AGE 算出）');
        assert.equals(1, allowedRedLetterKinds(17, 25).length, '玩家 17 歲只給友情');
        assert.equals(1, allowedRedLetterKinds(25, 17).length, '對方 17 歲只給友情');
        assert.equals(1, allowedRedLetterKinds(12, 25).length, '未成年只給友情');
        assert.equals(1, allowedRedLetterKinds(undefined, 25).length, '玩家年齡不明只給友情');
        assert.equals(1, allowedRedLetterKinds(25, null).length, '對方年齡不明只給友情');
        assert.equals('greeting', allowedRedLetterKinds(0, 0)[0], '友情信不限年齡');
    });

    // ── 信件序號與表情 ──
    suite.test('信件序號 1、2 無表情；3 起有表情', () => {
        assert.equals(0, smileCountOf(1), '第 1 封無表情');
        assert.equals(0, smileCountOf(2), '第 2 封無表情');
        assert.equals(1, smileCountOf(3), '第 3 封起 1 次');
        assert.isTrue(smileCountOf(6) > smileCountOf(3), '之後次數漸增');
    });

    suite.test('信件順序與表情：第 1、2 封無表情；第 3、6、9、12 封次數 1、2、3、4 漸增', () => {
        assert.equals(0, smileCountOf(1), '第 1 封無表情');
        assert.equals(0, smileCountOf(2), '第 2 封無表情');
        assert.equals(1, smileCountOf(3), '第 3 封 1 次');
        assert.equals(2, smileCountOf(6), '第 6 封 2 次');
        assert.equals(3, smileCountOf(9), '第 9 封 3 次');
        assert.equals(4, smileCountOf(12), '第 12 封 4 次');
        // 實際寄信流程：appendRedLetter 給的序號也要對得上表情
        let s: RedLettersState = {};
        const counts: number[] = [];
        for (let i = 0; i < 4; i++) {
            const r = appendRedLetter(s, 'gen-a');
            s = r.state;
            counts.push(smileCountOf(r.seq));
        }
        assert.equals('0,0,1,1', counts.join(','), '寄出 1～4 封的表情數');
    });

    // ── 選項與存讀 ──
    suite.test('選項紀錄：回答後分支與「提起的往事」代碼正確', () => {
        let s = sendMany({}, 'gen-a', 3);
        const r = answerRedLetter(s, 'gen-a', 3, 1, 3);
        assert.isTrue(r.ok, '合法選項');
        s = r.state;
        assert.equals(1, nextLetterBranch(s, 'gen-a') ?? -1, '下一封沿用選項 1');
        assert.equals('recall.gen-a.3.1', recallCodeFor(s, 'gen-a') ?? '', '提起第 3 封選項 1 的往事');
    });

    suite.test('選項超出範圍或選項數不合法會被擋', () => {
        const s = sendMany({}, 'gen-a', 1);
        assert.isFalse(answerRedLetter(s, 'gen-a', 1, 3, 3).ok, '選項 3 超出 3 選');
        assert.isFalse(answerRedLetter(s, 'gen-a', 1, 0, 4).ok, '4 選不合法');
        assert.isFalse(answerRedLetter(s, 'gen-a', 9, 0, 2).ok, '信不存在');
    });

    suite.test('存讀一致：toSave 後 fromSave 相同（含選項紀錄）', () => {
        let s = sendMany({}, 'gen-a', 4);
        s = answerRedLetter(s, 'gen-a', 4, 2, 3).state;
        s = sendMany(s, 'gen-b', 2);
        const saved = toSave(s);
        const loaded = fromSave(JSON.parse(JSON.stringify(saved)));
        assert.equals(JSON.stringify(s), JSON.stringify(loaded), '來回一致');
    });

    suite.test('選項記憶：存檔再讀回後，選項仍在並影響下一封分支與往事', () => {
        let s = sendMany({}, 'gen-a', 3);
        s = answerRedLetter(s, 'gen-a', 3, 2, 3).state;
        const loaded = fromSave(JSON.parse(JSON.stringify(toSave(s))));
        assert.equals(2, loaded['gen-a'].letters[2].choice ?? -1, '讀回仍記得選項 2');
        assert.equals(2, nextLetterBranch(loaded, 'gen-a') ?? -1, '讀回後下一封沿用選項 2');
        assert.equals('recall.gen-a.3.2', recallCodeFor(loaded, 'gen-a') ?? '', '讀回後提起第 3 封選項 2 的往事');
        // 再寄一封，新信不帶選項，分支仍沿用最近回答的選項
        const next = appendRedLetter(loaded, 'gen-a');
        assert.isTrue(next.state['gen-a'].letters[3].choice === undefined, '新信未回答不帶選項');
        assert.equals(2, nextLetterBranch(next.state, 'gen-a') ?? -1, '分支仍為 2');
    });

    suite.test('舊檔缺 redLetters 欄位：fromSave(undefined) 給空預設值，不出錯', () => {
        assert.equals(0, Object.keys(fromSave(undefined)).length, 'undefined 空');
        assert.equals(0, Object.keys(fromSave(null)).length, 'null 空');
        assert.equals(0, Object.keys(fromSave('壞資料')).length, '壞型別空');
    });

    suite.test('舊檔缺欄位：讀出空預設後寫回（toSave）不出錯，新信可正常寄', () => {
        const empty = fromSave(undefined);
        const saved = toSave(empty);
        assert.equals(0, Object.keys(saved).length, '寫回為空物件');
        const sent = appendRedLetter(fromSave(undefined), 'gen-a');
        assert.equals(1, sent.seq, '第一封序號為 1');
        assert.equals(1, toSave(sent.state)['gen-a'].count, '寫回後 count 正確');
    });

    suite.test('讀檔容錯：壞條目略過，超過 20 封仍裁成最新 20', () => {
        const raw = {
            'gen-a': {
                count: 22,
                letters: [{ seq: 'x' }, { seq: 1 }, null, ...Array.from({ length: 22 }, (_, i) => ({ seq: i + 1 }))],
            },
        };
        const loaded = fromSave(raw);
        assert.equals(RED_LETTER_CAP_PER_PERSON, loaded['gen-a'].letters.length, '裁成 20');
        assert.equals(22, loaded['gen-a'].letters[19].seq, '最新保留');
    });

    // ── 季好感上限 ──
    suite.test('季上限 +20：用假介面測，超過即截斷', () => {
        const port = fakeGainPort();
        const r1 = applyRedLetterGain(port, 'gen-a', 15);
        assert.equals(15, r1.applied, '第一次全收');
        const r2 = applyRedLetterGain(port, 'gen-a', 10);
        assert.equals(5, r2.applied, '只剩 5');
        assert.isTrue(r2.capped, '標記截斷');
        const r3 = applyRedLetterGain(port, 'gen-a', 3);
        assert.equals(0, r3.applied, '已滿不加');
        assert.equals(RED_LETTER_SEASON_GAIN_CAP, port.added['gen-a'], '總加入不超過 20');
    });

    suite.test('季上限：每人獨立計算，非正整數不加', () => {
        const port = fakeGainPort({ 'gen-b': 20 });
        assert.equals(20, applyRedLetterGain(port, 'gen-a', 20).applied, 'gen-a 不受 gen-b 影響');
        assert.equals(0, applyRedLetterGain(port, 'gen-b', 5).applied, 'gen-b 已滿');
        assert.equals(0, applyRedLetterGain(port, 'gen-c', 0).applied, '0 不加');
        assert.equals(0, applyRedLetterGain(port, 'gen-c', 2.5).applied, '小數不加');
    });

    // ── 台詞佔位符與寄出檢查 ──
    suite.test('佔位符解析：{smile}、{lastWork} 正確；未知佔位符列出', () => {
        const p = parseRedLetterLine('前幾日{lastWork}，{smile}多謝你。{foo}');
        const kinds = p.tokens.map((t) => t.kind);
        assert.isTrue(kinds.indexOf('lastWork') >= 0, '有 lastWork');
        assert.isTrue(kinds.indexOf('smile') >= 0, '有 smile');
        assert.equals('foo', p.unknown[0] ?? '', '未知列出');
    });

    suite.test('每句台詞有穩定編號 letter.{personId}.{序號}.{行}', () => {
        assert.equals('letter.gen-a.3.2', redLetterLineId('gen-a', 3, 2), '編號格式');
    });

    /** 寄信檢查用的基底草稿：友情信、雙方 25 歲、窗口內有一次打工 */
    function draftOf(over: Partial<RedLetterDraft>): RedLetterDraft {
        return {
            personId: 'gen-a', seq: 3, kind: 'greeting',
            lines: [{ id: redLetterLineId('gen-a', 3, 1), text: '{lastWork}之後，{smile}' }],
            memory: { lastWork: 'work' }, playerAge: 25, personAge: 25,
            interactions: [WORK], today: 20,
            ...over,
        };
    }

    suite.test('缺往事紀錄的信不可寄出（回傳 false 與原因）', () => {
        const noMemory = checkRedLetterSendable(draftOf({ memory: null }));
        assert.isFalse(noMemory.ok, '無往事不可寄');
        assert.equals('no-memory', noMemory.reason ?? '', '原因 no-memory');

        assert.isTrue(checkRedLetterSendable(draftOf({})).ok, '有真實往事可寄');

        const bad = draftOf({ lines: [{ id: 'x', text: '{bogus}' }] });
        assert.equals('unknown-placeholder', checkRedLetterSendable(bad).reason ?? '', '未知佔位擋下');
    });

    suite.test('缺往事紀錄的信不寄：memory 無 lastWork 且台詞用到 {lastWork} 時擋下', () => {
        const lines = [{ id: redLetterLineId('gen-a', 4, 1), text: '{lastWork}那日多謝。' }];
        const r = checkRedLetterSendable(draftOf({ seq: 4, lines, memory: {} }));
        assert.isFalse(r.ok, '無 lastWork 不可寄');
        assert.equals('no-memory', r.reason ?? '', '原因 no-memory');
        assert.equals('letter.gen-a.4.1', r.detail ?? '', '回報出問題的台詞行');

        const noLines = checkRedLetterSendable(draftOf({ seq: 4, lines: [] }));
        assert.isFalse(noLines.ok, '無台詞不可寄');
        assert.equals('no-lines', noLines.reason ?? '', '原因 no-lines');
    });

    suite.test('lastWork 沒有真實紀錄就不可用（no-real-record）；太舊的打工也不算', () => {
        const fake = checkRedLetterSendable(draftOf({ interactions: [] }));
        assert.isFalse(fake.ok, '無互動紀錄不可寄');
        assert.equals('no-real-record', fake.reason ?? '', '原因 no-real-record');

        const giftOnly = checkRedLetterSendable(draftOf({ interactions: [{ personId: 'gen-a', kind: 'gift', day: 10 }] }));
        assert.equals('no-real-record', giftOnly.reason ?? '', '只送禮不能當打工往事');

        const stale = checkRedLetterSendable(draftOf({ today: 10 + 361 }));
        assert.equals('no-real-record', stale.reason ?? '', '超過 4 季的打工不算');
    });

    suite.test('種類與年齡一起看：愛慕類信在年齡不足時擋下（kind-age-blocked）', () => {
        const romance = checkRedLetterSendable(draftOf({ kind: 'romance-letter', playerAge: 17, personAge: 25 }));
        assert.equals('kind-age-blocked', romance.reason ?? '', '17 歲不可寫愛慕');
        const oneSide = checkRedLetterSendable(draftOf({ kind: 'romance-letter', playerAge: 17, personAge: 18 }));
        assert.equals('kind-age-blocked', oneSide.reason ?? '', '一方 17、另一方 18 不可寫愛慕');
        const ok = checkRedLetterSendable(draftOf({ kind: 'romance-letter', playerAge: 18, personAge: 18 }));
        assert.isTrue(ok.ok, '雙方 18 歲可寫愛慕');
        const friend = checkRedLetterSendable(draftOf({ kind: 'greeting', playerAge: 12, personAge: undefined }));
        assert.isTrue(friend.ok, '友情信不限年齡');
    });

    suite.test('信箱超過 20 封：先丟已讀小事信；第一封與大事信保留到最後', () => {
        let s: RedLettersState = {};
        s = appendRedLetter(s, 'gen-a').state;
        s = appendRedLetter(s, 'gen-a', true).state;
        for (let i = 0; i < 18; i++) s = appendRedLetter(s, 'gen-a').state;
        // 目前 20 封：seq 1（首封）、seq 2（大事）、其餘小事；把 seq 3 標為已讀
        s = answerRedLetter(s, 'gen-a', 3, 0, 2).state;
        const after = appendRedLetter(s, 'gen-a').state['gen-a'].letters.map((l) => l.seq);
        assert.equals(20, after.length, '仍是 20 封');
        assert.isFalse(after.includes(3), '已讀小事信先丟');
        assert.isTrue(after.includes(1), '第一封保留');
        assert.isTrue(after.includes(2), '大事信保留');
    });

    suite.test('回信選項上限 3：4 個選項不可回答', () => {
        const s = appendRedLetter({}, 'gen-a').state;
        assert.isFalse(answerRedLetter(s, 'gen-a', 1, 3, 4).ok, '4 選項不合法');
        assert.isTrue(answerRedLetter(s, 'gen-a', 1, 2, 3).ok, '3 選項可回');
    });

    return suite;
}
