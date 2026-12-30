/**
 * AcademyLineBank.test.ts — 學府培育事件台詞庫（PROG-2-11449）：
 * 資料檔是中台匯入格式、快取鍵與中台算法一致、涵蓋全部情境與四種性格、
 * 本機 adapter 能用同一把鍵取回任一句（含輪流取句、語系退回、釋放）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    AcademyLineBank, ACADEMY_SHARED_GENERAL_ID, academyLineBucket, dialogueLibraryKey, isDialogueLibraryPayload,
    type AcademyLineLoader, type DialogueLibraryLine, type DialogueLibraryPayload,
} from '../assets/scripts/core/dialogue/AcademyLineBank';
import {
    DIALOGUE_INTERACTION_TYPES, DIALOGUE_MOODS, DIALOGUE_PERSONALITIES, DIALOGUE_SCENES,
} from '../assets/scripts/core/dialogue/DialogueContextBuilder';
import contextCatalog from '../assets/resources/data/academy-lines/academy-line-contexts.json';
import libraryJson from '../assets/resources/data/academy-lines/academy-lines.library.json';

const LIBRARY = libraryJson as unknown as DialogueLibraryPayload;
const BANNED = /AI|系統|模型|遊戲|玩家|血統|遺傳|培育/;

function makeLoader(payload: unknown): AcademyLineLoader & { loads: number; releases: number } {
    const loader = {
        loads: 0,
        releases: 0,
        load(): Promise<unknown | null> { loader.loads += 1; return Promise.resolve(payload); },
        release(): void { loader.releases += 1; },
    };
    return loader;
}

export function createAcademyLineBankSuite(): TestSuite {
    const suite = new TestSuite('AcademyLineBank (學府培育事件台詞庫與本機 adapter)');

    suite.test('快取鍵與中台 compute_cache_key 一致（Python 算出的對照值）', () => {
        const bucket = academyLineBucket({
            contextKey: 'academy-outing-spring', personality: 'Loyal', mood: 'joy', relationBucket: 3, interactionType: 'daily_chat', scene: 'lobby',
        });
        assert.equals('38258b92be9f3f116e9ecef6', dialogueLibraryKey(bucket), '與 npc-brain 算出的鍵相同');
        assert.equals(ACADEMY_SHARED_GENERAL_ID, bucket.generalId, '共用武將鍵');
    });

    suite.test('台詞庫是中台匯入格式，至少 500 句，每句的鍵都等於分桶重算結果', () => {
        assert.isTrue(isDialogueLibraryPayload(LIBRARY), '格式 3klife-dialogue-library');
        assert.equals(1, LIBRARY.version, 'version 1');
        assert.equals(LIBRARY.lines.length, LIBRARY.count ?? -1, 'count 與句數一致');
        assert.greaterOrEqual(500, LIBRARY.lines.length, '至少 500 句');
        for (const line of LIBRARY.lines) {
            assert.equals(dialogueLibraryKey(line.bucket), line.key, `${line.textZhTw} 的鍵`);
            assert.equals('active', line.status, '預設 active');
            assert.equals(line.bucket.generalId, line.generalId, 'generalId 與分桶一致');
        }
    });

    suite.test('每把鍵至少 3 句；簡中無夾英文單字、期中不出現補考、答應過不過量', () => {
        const perKey = new Map<string, number>();
        for (const line of LIBRARY.lines) perKey.set(line.key, (perKey.get(line.key) ?? 0) + 1);
        assert.equals(292, perKey.size, '292 把鍵都有句');
        for (const [key, n] of perKey) assert.isTrue(n >= 3, `${key} 只有 ${n} 句`);
        for (const line of LIBRARY.lines) {
            assert.isFalse(/[A-Za-z]{2,}/.test(line.textZhCn ?? ''), `簡中夾英文：${line.textZhCn}`);
            const all = [line.textZhTw, line.textZhCn, line.textEn, line.textJa].join(' ');
            assert.isFalse(/補考|补考|make-?up exam|再試験/i.test(all), `期中不補考（使用者裁定）：${line.textZhTw}`);
        }
        assert.isTrue(LIBRARY.lines.filter((l) => l.textZhTw.includes('答應過')).length <= 8, '答應過口頭禪不過量');
    });

    suite.test('情境目錄：互動類別、場景、心情、性格都在中台封閉集合內', () => {
        assert.equals(73, contextCatalog.contexts.length, '73 個情境（56＋學府節點 9＋學府新增 4＋教官擅長課堂 1＋教官交情小劇場 3）');
        const seen = new Set<string>();
        for (const ctx of contextCatalog.contexts) {
            assert.isFalse(seen.has(ctx.contextKey), `${ctx.contextKey} 不重複`);
            seen.add(ctx.contextKey);
            assert.isTrue(ctx.contextKey.startsWith('academy-'), `${ctx.contextKey} 前綴`);
            assert.isTrue((DIALOGUE_INTERACTION_TYPES as readonly string[]).includes(ctx.interactionType), `${ctx.contextKey} interactionType`);
            assert.isTrue((DIALOGUE_SCENES as readonly string[]).includes(ctx.scene), `${ctx.contextKey} scene`);
            assert.isTrue((DIALOGUE_MOODS as readonly string[]).includes(ctx.mood), `${ctx.contextKey} mood`);
            assert.inRange(ctx.relationBucket, 0, 4, `${ctx.contextKey} relationBucket`);
        }
        assert.equals(DIALOGUE_PERSONALITIES.join(','), contextCatalog.personalities.join(','), '四種性格與中台一致');
    });

    suite.test('每個「情境 × 性格」都有台詞，每鍵不超過中台上限 5 句', () => {
        const byKey = new Map<string, DialogueLibraryLine[]>();
        for (const line of LIBRARY.lines) {
            const list = byKey.get(line.key) ?? [];
            list.push(line);
            byKey.set(line.key, list);
        }
        for (const ctx of contextCatalog.contexts) {
            for (const personality of contextCatalog.personalities) {
                const key = dialogueLibraryKey(academyLineBucket({ ...ctx, personality }));
                const n = byKey.get(key)?.length ?? 0;
                assert.greaterOrEqual(1, n, `${ctx.contextKey}/${personality} 至少 1 句`);
                assert.isTrue(n <= 5, `${ctx.contextKey}/${personality} 不超過 5 句`);
            }
        }
    });

    suite.test('句子品質：長度、結尾標點、禁用字、不重複', () => {
        const seen = new Set<string>();
        for (const line of LIBRARY.lines) {
            const text = line.textZhTw;
            const len = Array.from(text).length;
            assert.inRange(len, 15, 36, `${text} 字數`);
            assert.isTrue(/[。！？」』…!?]$/.test(text), `${text} 結尾標點`);
            assert.isFalse(BANNED.test(text), `${text} 含禁用字`);
            assert.isFalse(seen.has(text), `${text} 重複`);
            seen.add(text);
        }
    });

    suite.test('四語欄位：有填的句子都是非空字串，英文不含 AI／system 字樣', () => {
        let translated = 0;
        for (const line of LIBRARY.lines) {
            const all = [line.textEn, line.textJa, line.textZhCn];
            if (all.every((t) => t == null)) continue;
            translated += 1;
            for (const t of all) assert.isTrue(typeof t === 'string' && t.trim().length > 0, `${line.textZhTw} 四語欄位完整`);
            assert.isFalse(/\bAI\b|system/i.test(line.textEn ?? ''), `${line.textZhTw} 英文禁用字`);
        }
        assert.equals(LIBRARY.lines.length, translated, '全部句子都已翻譯');
    });

    suite.test('adapter：載入後用鍵取回任一句，內容必為該鍵的句子', async () => {
        const loader = makeLoader(LIBRARY);
        const bank = new AcademyLineBank(loader, () => 0);
        assert.isTrue(await bank.ensure(), '載入成功');
        assert.isTrue(await bank.ensure(), '重複 ensure 為真');
        assert.equals(1, loader.loads, '只讀檔一次');
        const keys = bank.keys();
        assert.equals(292, keys.length, '73 情境 × 4 性格');
        for (const key of keys) {
            const pick = bank.pickByKey(key);
            assert.isTrue(!!pick, `${key} 取得到句子`);
            const texts = LIBRARY.lines.filter((l) => l.key === key).map((l) => l.textZhTw);
            assert.isTrue(texts.includes(pick!.text), `${key} 取回的句子屬於該鍵`);
        }
        assert.equals(null, bank.pickByKey('0000000000000000deadbeef'), '不存在的鍵回 null');
    });

    suite.test('adapter：同鍵輪流取句（已出現次數最少者優先），第二句起避開上一句', async () => {
        const bank = new AcademyLineBank(makeLoader(LIBRARY), () => 0);
        await bank.ensure();
        const key = bank.keyOfContext('academy-outing-spring', 'Loyal');
        assert.isTrue(!!key, '情境＋性格換得到鍵');
        const n = bank.countFor(key!);
        assert.greaterOrEqual(2, n, '至少兩句才能輪流');
        const first: string[] = [];
        for (let i = 0; i < n; i++) first.push(bank.pickByContext('academy-outing-spring', 'Loyal')!.text);
        assert.equals(n, new Set(first).size, `${n} 次取句各不相同`);
        const a = bank.pickByKey(key!)!;
        const b = bank.pickByKey(key!, 'zh-TW', a.lineId)!;
        assert.notEquals(a.lineId, b.lineId, '避開上一句');
    });

    suite.test('adapter：語系取對應譯文，缺譯文退回繁中；退役句不出', async () => {
        const lines: DialogueLibraryLine[] = [
            { ...LIBRARY.lines[0], textEn: 'hello', textJa: null, textZhCn: '你好', status: 'active' },
            { ...LIBRARY.lines[0], textZhTw: '這句已退役所以不該被取到。', status: 'retired' },
        ];
        const bank = new AcademyLineBank(makeLoader({ format: LIBRARY.format, version: 1, lines }), () => 0);
        await bank.ensure();
        const key = LIBRARY.lines[0].key;
        assert.equals('hello', bank.pickByKey(key, 'en')!.text, '英文');
        assert.equals('你好', bank.pickByKey(key, 'zh-CN')!.text, '簡中');
        assert.equals(LIBRARY.lines[0].textZhTw, bank.pickByKey(key, 'ja')!.text, '日文缺譯退回繁中');
        assert.equals(1, bank.countFor(key), '退役句不計入');
    });

    suite.test('adapter：壞資料不載入；releaseAll 釋放一次並清空', async () => {
        const bad = new AcademyLineBank(makeLoader({ format: 'other', lines: [] }));
        assert.isFalse(await bad.ensure(), '格式不對回 false');
        const loader = makeLoader(LIBRARY);
        const bank = new AcademyLineBank(loader);
        await bank.ensure();
        bank.releaseAll();
        bank.releaseAll();
        assert.equals(1, loader.releases, '只釋放一次');
        assert.isFalse(bank.ready, '釋放後未就緒');
        assert.equals(null, bank.pickByContext('academy-outing-spring', 'Loyal'), '釋放後取不到');
    });

    return suite;
}
