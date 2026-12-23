import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { decodeLordDeeds, decodeLordDict, encodeLordDeeds, encodeLordDict, LORD_DEEDS_PER_GENERAL, STAY_SEC_CAP, type LordDeedRecord } from '../assets/scripts/shared/LordDeedsCodec';
import { exportText, FALLBACK_SEQ_BASE, normalizeLordDeedState, record, recent, resolveLordBondId, summary, type LordDeedState } from '../assets/scripts/shared/LordDeedsStore';

const DAY = 86400;
const at = (day: number, min = 0) => day * DAY + min * 60;

export function createLordDeedsStoreSuite(): TestSuite {
    const suite = new TestSuite('LordDeeds 編解碼與四介面（PROG-2-12772）');

    suite.test('編解碼往返：紀錄、次數、停留、字典與跳脫', () => {
        const recs: LordDeedRecord[] = [
            { kind: 'gift', target: 'a|b,c', result: 'success', season: 3, minute: 100, count: 1, stay: 0, seq: 5 },
            { kind: 'practice', target: '', result: '', season: 3, minute: 90, count: 4, stay: 120, seq: 6 },
            { kind: 'work', target: '_', result: 'fail', season: 2, minute: 500, count: 1, stay: 0, seq: 10 },
        ];
        const dict = ['a|b,c', '_'];
        const text = encodeLordDeeds(5, recs, dict);
        const back = decodeLordDeeds(text, dict);
        assert.isTrue(back.readable, '可讀');
        assert.equals(5, back.firstSeq, '首筆流水號');
        assert.equals(3, back.records.length, '筆數');
        assert.equals('a|b,c', back.records[0].target, '對象跳脫還原');
        assert.equals('_', back.records[2].target, '底線 id 還原');
        assert.equals(4, back.records[1].count, '次數');
        assert.equals(120, back.records[1].stay, '停留');
        assert.equals(90, back.records[1].minute, '分鐘（絕對值）');
        assert.equals(10, back.records[2].seq, '流水號依序推回：5 + 1 + 4');
    });

    suite.test('壞字串與不認得的版本：整串 opaque，原樣保留', () => {
        const bad = decodeLordDeeds('1|5|3|0|a|Z9!!');
        assert.isFalse(bad.readable, '壞紀錄 → opaque');
        const future = decodeLordDeeds('9|1|1|1||pz');
        assert.isFalse(future.readable, '未知版本 → opaque');
        assert.equals('9|1|1|1||pz', future.opaque ?? '', '原樣保留');
        const junk = decodeLordDeeds('not a lordDeed');
        assert.isFalse(junk.readable, '亂字 → opaque');
    });

    suite.test('未知動作代號原樣保留，編回去還是一樣', () => {
        const text = '1|1|1|0|Q__';
        const d = decodeLordDeeds(text, []);
        assert.isTrue(d.readable, 'Q 是未知動作但格式合法');
        assert.equals('Q', d.records[0].kind, '未知代號原樣');
        assert.equals(text, encodeLordDeeds(d.firstSeq, d.records, []), '編回相同');
    });

    suite.test('record：同人同季同動作同結果連續 → 合併，次數加、時間取最新', () => {
        const s: LordDeedState = {};
        record(s, 'g1', { kind: 'practice', season: 2, atSec: at(10, 5) });
        record(s, 'g1', { kind: 'practice', season: 2, atSec: at(10, 9) });
        const r = recent(s, 'g1', 5);
        assert.equals(1, r.length, '合併成一筆');
        assert.equals(2, r[0].count, '次數');
        assert.equals(at(10, 9) / 60, r[0].minute, '時間取最新');
        assert.equals(2, summary(s, 'g1').actions[0].count, '總結次數照加');
    });

    suite.test('record：結果不同或季不同不合併', () => {
        const s: LordDeedState = {};
        record(s, 'g1', { kind: 'battle', result: 'success', season: 2, atSec: at(1) });
        record(s, 'g1', { kind: 'battle', result: 'fail', season: 2, atSec: at(1) });
        record(s, 'g1', { kind: 'battle', result: 'fail', season: 3, atSec: at(2) });
        assert.equals(3, recent(s, 'g1', 10).length, '三筆各自保留');
    });

    suite.test('record：超過 100 筆丟最舊，流水號跟著調整', () => {
        const s: LordDeedState = {};
        for (let i = 0; i < LORD_DEEDS_PER_GENERAL + 5; i++) record(s, 'g1', { kind: 'work', season: i, atSec: at(i) });
        const d = decodeLordDeeds(s.lordDeeds!['g1']);
        assert.equals(LORD_DEEDS_PER_GENERAL, d.records.length, '封頂 100');
        assert.equals(6, d.firstSeq, '首筆流水號 = 1 + 丟掉的 5');
        assert.equals(6 + LORD_DEEDS_PER_GENERAL - 1, 6 + d.records.slice(0, -1).reduce((a, r) => a + r.count, 0) + d.records[d.records.length - 1].count - 1, '最後一筆流水號 = 首筆 + 其餘次數和 - 1');
        assert.equals(LORD_DEEDS_PER_GENERAL + 5, summary(s, 'g1').actions[0].count, '總結不受擠掉影響');
    });

    suite.test('record：只改被記的武將那一格', () => {
        const s: LordDeedState = {};
        record(s, 'g1', { kind: 'work', season: 1, atSec: at(1) });
        record(s, 'g2', { kind: 'work', season: 1, atSec: at(1) });
        const before = s.lordDeeds!['g1'];
        const beforeSum = s.lordSum!['g1'];
        record(s, 'g2', { kind: 'gift', season: 1, atSec: at(2), staySec: 30 });
        assert.equals(before, s.lordDeeds!['g1'], 'g1 明細不變');
        assert.equals(beforeSum, s.lordSum!['g1'], 'g1 總結不變');
    });

    suite.test('record：停留單次封頂，總結累計停留', () => {
        const s: LordDeedState = {};
        record(s, 'g1', { kind: 'practice', season: 1, atSec: at(1), staySec: STAY_SEC_CAP + 500 });
        record(s, 'g1', { kind: 'practice', season: 1, atSec: at(1), staySec: 60 });
        assert.equals(STAY_SEC_CAP + 60, summary(s, 'g1').stayTotalSec, '單次封頂後累計');
    });

    suite.test('record：未知動作與壞輸入被拒，狀態不變', () => {
        const s: LordDeedState = {};
        assert.equals(false, record(s, 'g1', { kind: 'nope', season: 1, atSec: 0 }).ok, '未知動作');
        assert.equals(false, record(s, 'g1', { kind: 'work', season: -1, atSec: 0 }).ok, '季為負');
        assert.equals(undefined, s.lordDeeds, '沒有寫入');
    });

    suite.test('壞明細：record 把原字串搬到保留鍵，另起新串（不再拒寫）', () => {
        const s: LordDeedState = { lordDeeds: { g1: '9|1|1|1||pz' } };
        assert.equals(true, record(s, 'g1', { kind: 'work', season: 1, atSec: 0 }).ok, '照常記');
        assert.equals('9|1|1|1||pz', s.lordDeeds!['g1~kept1'], '原字串保留');
    });

    suite.test('recent：最新在前；filter 可依動作過濾', () => {
        const s: LordDeedState = {};
        record(s, 'g1', { kind: 'work', season: 1, atSec: at(1) });
        record(s, 'g1', { kind: 'gift', season: 1, atSec: at(2) });
        record(s, 'g1', { kind: 'work', season: 2, atSec: at(3) });
        assert.equals('work', recent(s, 'g1', 1)[0].kind, '最新在前');
        assert.equals(2, recent(s, 'g1', 9, 'work').length, '過濾');
    });

    suite.test('summary：連續天數與喜愛度推算', () => {
        const s: LordDeedState = {};
        record(s, 'g1', { kind: 'gift', season: 1, atSec: at(1) });
        record(s, 'g1', { kind: 'gift', season: 1, atSec: at(2) });
        record(s, 'g1', { kind: 'gift', season: 1, atSec: at(5) });
        const sm = summary(s, 'g1');
        assert.equals(1, sm.curStreak, '第 5 日斷了，目前 1 日');
        assert.equals(2, sm.maxStreak, '最長連續 2');
        assert.equals(9, sm.favor, '3 次 × 權重 3');
    });

    suite.test('舊存檔沒有欄位：讀回空，不報錯', () => {
        assert.equals(undefined, normalizeLordDeedState({}).lordDeeds, '無 lordDeeds');
        assert.equals(0, recent({}, 'g1', 5).length, '沒有紀錄');
        assert.equals(0, summary({}, 'g1').actions.length, '空總結');
        assert.equals('', exportText({}, ['g1']).split('\t')[1], '匯出空欄');
    });

    suite.test('exportText：只含代號與數字', () => {
        const s: LordDeedState = {};
        record(s, 'g9', { kind: 'work', season: 1, atSec: at(1) });
        const line = exportText(s).split('\t');
        assert.equals('g9', line[0], 'id');
        assert.isTrue(/^[0-9a-z|,;_%-]*$/.test(line[2]), '明細只含代號與數字');
        assert.isTrue(/^[0-9a-z|,;_%-]*$/.test(line[1]), '小字典只含代號與數字');
    });


    suite.test('壞串：原字串一字不差搬到保留鍵，該武將另起新串，之後照常記', () => {
        const bad = 'garbage|!!';
        const s: LordDeedState = { lordDeeds: { g1: bad } };
        assert.equals(true, record(s, 'g1', { kind: 'work', season: 1, atSec: at(1) }).ok, '壞串後仍可記');
        assert.equals(bad, s.lordDeeds!['g1~kept1'], '原字串原樣保留');
        record(s, 'g1', { kind: 'gift', season: 1, atSec: at(2) });
        assert.equals(2, recent(s, 'g1', 9).length, '新串連續記兩筆');
        assert.equals(undefined, recent(s, 'g1~kept1', 9)[0], '保留鍵 recent 略過');
        assert.equals(0, exportText(s).split('\n').filter((l) => l.startsWith('g1~kept')).length, '保留鍵匯出略過');
    });

    suite.test('二次損壞：不覆蓋第一份保留，改用 kept2', () => {
        const s: LordDeedState = { lordDeeds: { g1: 'first|bad' } };
        record(s, 'g1', { kind: 'work', season: 1, atSec: at(1) });
        s.lordDeeds!['g1'] = 'second|bad';
        record(s, 'g1', { kind: 'work', season: 1, atSec: at(2) });
        assert.equals('first|bad', s.lordDeeds!['g1~kept1'], '第一份不動');
        assert.equals('second|bad', s.lordDeeds!['g1~kept2'], '第二份另存');
    });

    suite.test('只壞總結：明細可讀，流水號沿用、照常接續', () => {
        const s: LordDeedState = {};
        for (let i = 0; i < 3; i++) record(s, 'g1', { kind: 'work', season: i, atSec: at(i) });
        const before = decodeLordDeeds(s.lordDeeds!['g1']);
        s.lordSum!['g1'] = 'broken|sum';
        record(s, 'g1', { kind: 'work', season: 9, atSec: at(9) });
        const d = decodeLordDeeds(s.lordDeeds!['g1']);
        assert.equals(before.firstSeq, d.firstSeq, '明細可讀：流水號沿用，不跳號');
        assert.equals(4, d.records.reduce((a, r) => a + r.count, 0), '照常接續');
        assert.equals('broken|sum', s.lordSum!['g1~kept1'], '壞總結保留');
    });

    suite.test('兩份都壞：流水號改用大數基準，不從 1 開始', () => {
        const s: LordDeedState = { lordDeeds: { g1: 'bad1' }, lordSum: { g1: 'bad2' } };
        record(s, 'g1', { kind: 'work', season: 1, atSec: 500 });
        const d = decodeLordDeeds(s.lordDeeds!['g1']);
        assert.isTrue(d.firstSeq >= FALLBACK_SEQ_BASE, '起點在大數基準');
        assert.equals('bad1', s.lordDeeds!['g1~kept1'], '明細保留');
        assert.equals('bad2', s.lordSum!['g1~kept1'], '總結保留');
    });

    suite.test('保留鍵不可被當成武將寫入', () => {
        const s: LordDeedState = {};
        assert.equals(false, record(s, 'g1~kept1', { kind: 'work', season: 1, atSec: 0 }).ok, '拒寫');
    });

    suite.test('守門：推算值（stayMinutes、LordDeedSummary、lordBondSummary）只能在 LordDeedsStore 與 GameSession 出現', () => {
        const root = path.resolve(__dirname, '../assets/scripts');
        const allowed = new Set([
            path.resolve(root, 'shared/LordDeedsStore.ts'),
            path.resolve(root, 'core/managers/GameSession.ts'),
        ]);
        const hits: string[] = [];
        const walk = (dir: string): void => {
            for (const name of fs.readdirSync(dir)) {
                const full = path.join(dir, name);
                if (fs.statSync(full).isDirectory()) { walk(full); continue; }
                if (!name.endsWith('.ts') || allowed.has(path.resolve(full))) continue;
                const text = fs.readFileSync(full, 'utf8');
                if (/stayMinutes|LordDeedSummary|lordBondSummary/.test(text)) hits.push(path.relative(root, full));
            }
        };
        walk(root);
        assert.equals(0, hits.length, `推算值被外部讀取：${hits.join(', ')}`);
    });


    const roster = new Set(['cao-cao', 'guan-yu']);
    const mercs = new Map([['merc-uid-7', 'guan-yu']]);

    suite.test('送禮：傳傭兵 uid 與傳正式 id 落在同一個鍵', () => {
        const viaUid = resolveLordBondId('merc-uid-7', roster, mercs);
        const viaId = resolveLordBondId('guan-yu', roster, mercs);
        assert.equals('guan-yu', viaUid ?? '', 'uid 轉成正式 id');
        assert.equals(viaId, viaUid, '同一個鍵');
        const s: LordDeedState = {};
        record(s, viaUid!, { kind: 'gift', target: 'recipe-jade', season: 1, atSec: at(1) });
        assert.equals(1, recent(s, viaId!, 9).length, '兩種傳法查到同一份紀錄');
    });

    suite.test('裝備：傳未知代號不記（回 null），已知正式 id 原樣', () => {
        assert.equals(null, resolveLordBondId('nobody', roster, mercs), '查不到回 null');
        assert.equals('cao-cao', resolveLordBondId('cao-cao', roster, mercs) ?? '', '正式 id 原樣');
        const s: LordDeedState = {};
        record(s, 'cao-cao', { kind: 'equip', target: 'gear-sword-1', season: 2, atSec: at(2) });
        assert.equals('gear-sword-1', recent(s, 'cao-cao', 1)[0].target, '裝備代號記在對象欄');
    });

    const dictOf = (s: LordDeedState): string[] => decodeLordDict(s.lordDict).ids;

    suite.test('字典：整份共用，新對象追加在尾端，舊對象不重排', () => {
        const s: LordDeedState = {};
        record(s, 'g1', { kind: 'gift', target: 'recipe-x', season: 1, atSec: at(1) });
        record(s, 'g2', { kind: 'gift', target: 'recipe-y', season: 1, atSec: at(2) });
        record(s, 'g1', { kind: 'gift', target: 'recipe-x', season: 1, atSec: at(3) });
        assert.equals('recipe-x,recipe-y', dictOf(s).join(','), '依首次出現追加');
        assert.equals('recipe-x', recent(s, 'g1', 9)[0].target, 'g1 對象還原（同季同對象已合併）');
        assert.equals('recipe-y', recent(s, 'g2', 9)[0].target, 'g2 對象還原');
        assert.isFalse((s.lordDeeds!['g1'] ?? '').includes('recipe'), '明細字串不含字典文字');
    });

    suite.test('字典：沒有新對象時不重寫字典字串；record 只改該武將的明細', () => {
        const s: LordDeedState = {};
        record(s, 'g1', { kind: 'gift', target: 'recipe-x', season: 1, atSec: at(1) });
        const dictBefore = s.lordDict;
        record(s, 'g2', { kind: 'gift', target: 'recipe-x', season: 1, atSec: at(2) });
        assert.equals(dictBefore, s.lordDict, '沒新增對象 → 字典字串不變');
    });

    suite.test('壞字典：字典原字串搬到 lordDict~kept1，每位武將明細原樣搬到 <id>~keptN，另起新字典', () => {
        const s: LordDeedState = {};
        record(s, 'g1', { kind: 'gift', target: 'recipe-x', season: 1, atSec: at(1) });
        record(s, 'g2', { kind: 'gift', target: 'recipe-y', season: 1, atSec: at(2) });
        const oldDeeds1 = s.lordDeeds!['g1'];
        const oldDeeds2 = s.lordDeeds!['g2'];
        const oldDict = s.lordDict!;
        s.lordDict = oldDict.replace('recipe-x', 'recipe-z'); // 內容被改 → 檢查碼不符
        assert.equals(true, record(s, 'g1', { kind: 'work', season: 1, atSec: at(3) }).ok, '壞字典後照常記');
        assert.equals(oldDict.replace('recipe-x', 'recipe-z'), s.lordDeeds!['lordDict~kept1'], '壞字典原字串保留');
        assert.equals(oldDeeds1, s.lordDeeds!['g1~kept1'], 'g1 明細原樣搬走');
        assert.equals(oldDeeds2, s.lordDeeds!['g2~kept1'], 'g2 明細原樣搬走');
        assert.equals(1, recent(s, 'g1', 9).length, '新串只有新互動');
        assert.equals(0, recent(s, 'g2', 9).length, 'g2 新串尚無紀錄');
        assert.equals(2, summary(s, 'g1').actions.length, '總結不受影響（g1 有 gift 與 work 兩種）');
    });

    suite.test('壞字典連壞兩次：第二份保留用 kept2，不覆蓋第一份', () => {
        const s: LordDeedState = {};
        record(s, 'g1', { kind: 'gift', target: 'recipe-x', season: 1, atSec: at(1) });
        s.lordDict = 'broken|one';
        record(s, 'g1', { kind: 'gift', target: 'recipe-x', season: 1, atSec: at(2) });
        const second = s.lordDict!;
        assert.isTrue(decodeLordDict(second).readable, '重起的新字典可讀');
        s.lordDict = 'broken|two';
        record(s, 'g1', { kind: 'work', season: 1, atSec: at(3) });
        assert.equals('broken|one', s.lordDeeds!['lordDict~kept1'], '第一份不動');
        assert.equals('broken|two', s.lordDeeds!['lordDict~kept2'], '第二份另存');
        assert.isTrue(s.lordDeeds!['g1~kept2'] !== undefined, '明細第二份也另存');
        assert.equals(1, recent(s, 'g1', 9).length, '新串照常記');
    });

    suite.test('壞字典後流水號不撞號：新串接在舊總結之後', () => {
        const s: LordDeedState = {};
        for (let i = 0; i < 3; i++) record(s, 'g1', { kind: 'work', season: i, atSec: at(i) });
        s.lordDict = 'broken|x';
        record(s, 'g1', { kind: 'work', season: 9, atSec: at(9) });
        const d = decodeLordDeeds(s.lordDeeds!['g1']);
        assert.equals(4, d.firstSeq, '舊總結三次，新串從 4 起');
    });

    suite.test('匯出只帶該武將用到的對象（小字典）', () => {
        const s: LordDeedState = {};
        record(s, 'g1', { kind: 'gift', target: 'recipe-x', season: 1, atSec: at(1) });
        record(s, 'g2', { kind: 'gift', target: 'recipe-y', season: 1, atSec: at(2) });
        record(s, 'g2', { kind: 'gift', target: 'recipe-z', season: 1, atSec: at(3) });
        const line = exportText(s, ['g2']).split('\t');
        assert.equals('g2', line[0], 'id');
        assert.equals('recipe-y,recipe-z', decodeLordDict(line[1]).ids.join(','), '只帶 g2 用到的兩個');
        const back = decodeLordDeeds(line[2], decodeLordDict(line[1]).ids);
        assert.equals('recipe-y', back.records[0].target, '匯出的編號指小字典內的對象');
    });

    return suite;
}
