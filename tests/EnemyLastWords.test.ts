/**
 * EnemyLastWords — 戰後敵將台詞：挑句、陣亡不說、四語齊全、性別與性格分類（PROG-2-quote）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { enemyLastWordsStageLayoutOf } from '../assets/scripts/battle/views/EnemyLastWordsStage';
import { needDeployHintTop } from '../assets/scripts/core/systems/BattlePhoneLayout';
import {
    ENEMY_LAST_WORDS_LOCALES,
    enemyLastWordsOutcomeOf,
    genderTagOf,
    pickEnemyLastWords,
    type EnemyLastWordsBook,
} from '../assets/scripts/core/systems/EnemyLastWords';

const BOOK = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../assets/resources/data/enemy-last-words.json'), 'utf8')) as EnemyLastWordsBook;
const SEQ = (values: number[]): (() => number) => { let i = 0; return () => values[(i++) % values.length]; };

export function createEnemyLastWordsSuite(): TestSuite {
    const suite = new TestSuite('EnemyLastWords 戰後敵將台詞 (PROG-2-quote)');

    suite.test('戰果對應：玩家勝＝敗北；敵方勝＝勝利；平手與進行中不說', () => {
        assert.isTrue((enemyLastWordsOutcomeOf('player-win')) === ('defeat'), 'expect equal');
        assert.isTrue((enemyLastWordsOutcomeOf('enemy-win')) === ('victory'), 'expect equal');
        assert.isTrue((enemyLastWordsOutcomeOf('draw')) === (null), '平手不說話');
        assert.isTrue((enemyLastWordsOutcomeOf('ongoing')) === (null), 'expect equal');
    });

    suite.test('每場挑 2～3 句，且不重複', () => {
        for (const r of [0.1, 0.9]) {
            const lines = pickEnemyLastWords({ book: BOOK, generalId: 'lu-bu', personality: 'Brave', gender: '男', outcome: 'defeat', locale: 'zh-TW', random: () => r });
            assert.isTrue(lines.length >= 2 && lines.length <= 3, `句數應為 2～3，實際 ${lines.length}`);
            assert.isTrue(new Set(lines).size === lines.length, '同一場不可重複');
        }
    });

    suite.test('具名武將：呂布敗北句來自呂布自己的台詞', () => {
        const lines = pickEnemyLastWords({ book: BOOK, generalId: 'lu-bu', personality: 'Brave', gender: '男', outcome: 'defeat', locale: 'zh-TW', random: SEQ([0.2, 0.3, 0.4]) });
        const own = BOOK.generals['lu-bu'].defeat!.map((l) => l.text['zh-TW']);
        assert.isTrue(lines.length > 0 && lines.every((t) => own.includes(t)), '應全部取自呂布敗北句');
    });

    suite.test('通用台詞依性格分類，女性專屬句只給女性敵將', () => {
        const femaleLines = new Set(BOOK.generic.Playful!.defeat!.filter((l) => l.gender === 'female').map((l) => l.text['zh-TW']));
        const playfulSet = new Set(BOOK.generic.Playful!.defeat!.map((l) => l.text['zh-TW']));
        const seeds = [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95];
        let femaleHit = false;
        for (const seed of seeds) {
            const pool = (gender: string) => pickEnemyLastWords({ book: BOOK, generalId: 'unknown-x', personality: 'Playful', gender, outcome: 'defeat', locale: 'zh-TW', random: () => seed });
            const female = pool('女');
            const male = pool('男');
            if (female.some((t) => femaleLines.has(t))) femaleHit = true;
            assert.isTrue(male.every((t) => !femaleLines.has(t)), '男性敵將不可入選女性專屬句');
            assert.isTrue(female.every((t) => playfulSet.has(t)), '通用句應來自該性格的敗北池');
        }
        assert.isTrue(femaleHit, '女性敵將在多組隨機下應可入選女性專屬句');
    });

    suite.test('語系取值：指定語系無字回退 zh-TW；英文與日文可取到', () => {
        const en = pickEnemyLastWords({ book: BOOK, generalId: 'zhang-fei', personality: 'Brave', gender: '男', outcome: 'victory', locale: 'en', random: SEQ([0.4]) });
        assert.isTrue(en.length > 0 && /[A-Za-z]/.test(en[0]), '英文應回英文句');
        const fallback = pickEnemyLastWords({ book: { version: 1, generals: { x: { victory: [{ id: 'a', text: { 'zh-TW': '只有中文' } }] } }, generic: {} }, generalId: 'x', personality: undefined, gender: undefined, outcome: 'victory', locale: 'ja', random: () => 0.1 });
        assert.isTrue(JSON.stringify(fallback) === JSON.stringify(['只有中文']), 'fallback to zh-TW');
    });

    suite.test('性別標籤：男／女／其他', () => {
        assert.isTrue((genderTagOf('女')) === ('female'), 'expect equal');
        assert.isTrue((genderTagOf('男')) === ('male'), 'expect equal');
        assert.isTrue((genderTagOf(undefined)) === ('any'), 'expect equal');
    });

    suite.test('資料：四個具名武將各有敗北與勝利各 3 句以上，所有句子四語齊全', () => {
        for (const id of ['lu-bu', 'zhang-fei', 'guan-yu', 'cao-cao']) {
            for (const outcome of ['defeat', 'victory'] as const) {
                const list = BOOK.generals[id]?.[outcome] ?? [];
                assert.isTrue(list.length >= 3, `${id} ${outcome} 應至少 3 句`);
            }
        }
        const all = [
            ...Object.values(BOOK.generals).flatMap((g) => [...(g.defeat ?? []), ...(g.victory ?? [])]),
            ...Object.values(BOOK.generic).flatMap((g) => [...(g?.defeat ?? []), ...(g?.victory ?? [])]),
        ];
        for (const line of all) {
            for (const loc of ENEMY_LAST_WORDS_LOCALES) {
                assert.isTrue(!!line.text[loc]?.trim(), `${line.id} 缺少 ${loc}`);
            }
        }
    });

    suite.test('陣亡不說：戰死的敵將不出台詞（由呼叫端判斷，這裡確認勝負與陣亡分流的契約）', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/battle/views/BattleUIBridge.ts'), 'utf8');
        assert.isTrue(src.includes('!enemy.isDead()'), '戰後台詞應以敵將是否陣亡為條件');
        assert.isTrue(src.includes('_playEnemyLastWords(enemy, outcome)'), '結算前應播放敵將台詞');
    });

    suite.test('過場版面：直式半身像整張在畫面內、疊在面板上方，台詞欄為正寬度；橫式照舊', () => {
        for (const [w, h] of [[1920, 3697], [1920, 4155], [1080, 1920], [3069, 1080], [1920, 1080]]) {
            const L = enemyLastWordsStageLayoutOf(w, h);
            const top = L.panelY + L.bustBottom + L.bustH;
            assert.isTrue(top <= h / 2, `頭頂出畫面 ${w}x${h}`);
            assert.isTrue(L.bustW <= w, `立繪比畫面寬 ${w}x${h}`);
            assert.isTrue(L.panelY - L.panelH / 2 >= -h / 2, `面板出畫面 ${w}x${h}`);
            assert.isTrue(L.panelW / 2 - L.pad - L.textLeft > L.fontSize * 8, `台詞欄太窄 ${w}x${h}`);
        }
    });

    suite.test('部署提示：教學卡開著時排在卡片下面，不疊字', () => {
        const toast = { y: 66, h: 30 };
        assert.equals(100, needDeployHintTop(toast, null));
        assert.equals(100, needDeployHintTop(toast, 80));
        assert.equals(244, needDeployHintTop(toast, 240));
    });

    return suite;
}
