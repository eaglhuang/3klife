/**
 * AcademyRainbowMentorLines.test.ts — 彩圈羈絆訓練觸發的教官台詞（rainbow2）：
 * 情境 academy-mentor-resonance 每個「情境 × 性格」剛好 5 句（原 3 句 + 新增 2 句），
 * 新增的句子四語齊全、en／ja 確實是翻譯、簡中無夾英文、不含禁詞。
 */
import { assert, TestSuite } from './TestRunner';
import libraryJson from '../assets/resources/data/academy-lines/academy-lines.library.json';

const RESONANCE_CONTEXT = 'academy-mentor-resonance';
const PERSONALITIES = ['Loyal', 'Brave', 'Wise', 'Playful'];
const NEW_LINE_PREFIX = 'rainbow2-manual-v1';

interface LibLine {
    key: string;
    bucket: { personality: string };
    textZhTw: string;
    textEn: string;
    textJa: string;
    textZhCn: string;
    promptVersion?: string;
    extra?: { contextKey?: string };
}

const LIB = libraryJson as unknown as { count: number; lines: LibLine[] };

export function createAcademyRainbowMentorLinesSuite(): TestSuite {
    const suite = new TestSuite('AcademyRainbowMentorLines (彩圈羈絆訓練教官台詞)');

    suite.test('共鳴情境：4 種性格各一把鍵，每把鍵剛好 5 句', () => {
        const perKey = new Map<string, number>();
        const personalityByKey = new Map<string, string>();
        for (const line of LIB.lines) {
            if (line.extra?.contextKey !== RESONANCE_CONTEXT) continue;
            perKey.set(line.key, (perKey.get(line.key) ?? 0) + 1);
            personalityByKey.set(line.key, line.bucket.personality);
        }
        assert.equals(PERSONALITIES.length, perKey.size, '4 種性格 × 1 情境 = 4 把鍵');
        for (const [key, n] of perKey) {
            assert.equals(5, n, `${personalityByKey.get(key)} 句數`);
        }
        const seen = new Set(personalityByKey.values());
        for (const p of PERSONALITIES) assert.isTrue(seen.has(p), `${p} 有共鳴台詞`);
    });

    suite.test('新增的 8 句：四語齊全、en／ja 為真翻譯、簡中無夾英文、不含禁詞', () => {
        const added = LIB.lines.filter((l) => l.promptVersion === NEW_LINE_PREFIX);
        assert.equals(8, added.length, '新增 8 句（4 性格 × 2）');
        const hasCjk = (s: string) => /[぀-ヿ一-鿿]/.test(s);
        for (const line of added) {
            assert.isTrue(line.extra?.contextKey === RESONANCE_CONTEXT, `${line.textZhTw} 情境`);
            assert.isTrue(!!line.textZhTw && !!line.textEn && !!line.textJa && !!line.textZhCn, `${line.textZhTw} 四語齊全`);
            assert.isFalse(hasCjk(line.textEn), `${line.textEn} en 不含中日文`);
            assert.isTrue(line.textJa !== line.textZhTw && line.textJa !== line.textZhCn, `${line.textZhTw} ja 已翻譯`);
            assert.isFalse(/[A-Za-z]{2,}/.test(line.textZhCn), `簡中夾英文：${line.textZhCn}`);
            assert.isFalse(/AI|系統/.test(line.textZhTw), `${line.textZhTw} 不含禁詞`);
        }
    });

    suite.test('資料檔 count 與實際句數一致', () => {
        assert.equals(LIB.count, LIB.lines.length, 'count 與句數一致');
    });

    return suite;
}
