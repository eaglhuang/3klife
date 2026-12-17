import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { battleResultView, lineContradicts, rewardDestOf, safeWhyLine, type BattleResultInput } from '../assets/scripts/ui/coreux/BattleResultModel';
import { battleResultScreen } from '../assets/scripts/ui/coreux/BattleResultLayout';
import { BATTLE_RESULT_TEXT, battleResultText } from '../assets/scripts/ui/coreux/BattleResultText';
import { BATTLE_RESULT_SWITCH, wireExp, wireRewards } from '../assets/scripts/ui/coreux/BattleResultWire';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = battleResultText();
const report = (why: string): BattleResultInput['report'] => ({
    goals: [{ text: '打贏', ok: true }, { text: '兵損失不超過四成，主將平安', ok: true }, { text: '六成回合內打贏，沒有武將倒下', ok: false }],
    highlight: { id: 'zhang-fei', tag: '首功', line: '張飛，打出 620 傷害' },
    stats: [{ key: '最強一招', value: '斷喝，共 310 傷害' }, { key: '用了幾回合', value: '8 回合' }, { key: '打倒敵人', value: '14' }, { key: '派出部隊', value: '11' }],
    why,
});
const exp = (n: number) => wireExp(Array.from({ length: n }, (_, i) => ({ generalId: `g${i}`, name: ['張飛', '張郃', '廖化', '夏侯惇', '許褚', '典韋'][i % 6], levelAfter: 7 + i, gained: 80 - i * 5, levelUp: i === 1, mvp: i === 0, barRatio: 0.5 })));
const win = (nExp: number, rewards: { id: string; name: string; qty: number }[]): BattleResultInput => ({
    outcome: 'win', stars: 3, heroId: 'zhang-fei', talk: { name: '張飛', line: '俺就說吧，三兩下就打完了！' }, exp: exp(nExp), rewards: wireRewards(rewards),
    howToWin: [], whereLost: [], keep: [], report: report('我方打出 1,240、只承受 480，火力壓過敵軍。'), replayAllowed: true,
});
const lose = (): BattleResultInput => ({
    outcome: 'lose', stars: 0, heroId: 'zhang-he', talk: { name: '張郃', line: '別灰心，換個打法再來一次。' }, exp: [], rewards: [],
    howToWin: ['換一位更能打的主將，', '主將血量剩一半就先退後。'], whereLost: ['主將倒下，我軍潰敗。', '承受 860 傷害，我方只打出 520。'],
    keep: [{ label: '出戰的武將都拿到經驗', value: '+20 經驗' }], report: report('主將倒下，兵力被壓過。'), replayAllowed: true,
});
const GOLD4 = [{ id: 'food', name: '糧草', qty: 120 }, { id: 'gold', name: '黃金', qty: 80 }, { id: 'silver', name: '銀兩', qty: 30 }, { id: 'bamboo', name: '竹簡', qty: 1 }];
const cases: [string, BattleResultInput][] = [
    ['贏 3 位 4 獎勵', win(3, GOLD4)], ['贏 6 位 1 獎勵', win(6, [GOLD4[1]])], ['贏 沒有獎勵', win(2, [])], ['贏 6 獎勵', win(4, [...GOLD4, { id: 'treasury_gold', name: '府庫', qty: 50 }, { id: 'x', name: '虎符', qty: 2 }])],
    ['輸', lose()], ['平手', { ...lose(), outcome: 'draw', keep: [], report: report('雙方各自收兵。') }], ['輸 不能再打', { ...lose(), replayAllowed: false }],
];

export function createCoreUxBattleResultSuite(): TestSuite {
    const suite = new TestSuite('CoreUxBattleResult（戰果頁新版型 PROG-2-12455）');

    suite.test('獎勵每格都標明放到哪裡（金、銀兩、府庫、糧倉、背包）', () => {
        assert.equals('wallet,silver,treasury,granary,bag', ['gold', 'silver', 'treasury_gold', 'food', 'bamboo'].map(rewardDestOf).join());
        const v = battleResultView(win(3, [...GOLD4, { id: 'treasury_gold', name: '府庫', qty: 50 }]), 'main', t);
        assert.equals('進糧倉,進身上的金,進銀兩,進背包,進府庫', v.rewards.map((r) => r.dest).join());
        assert.equals('+120,+80,+30,×1,+50', v.rewards.map((r) => r.value).join());
    });

    suite.test('戰報第一行不與勝負矛盾：副標由勝負決定，矛盾的「為什麼」換成預設句', () => {
        assert.isTrue(lineContradicts('win', '主將倒下，我軍潰敗'));
        assert.isTrue(lineContradicts('lose', '取得大勝'));
        assert.isTrue(!lineContradicts('win', '火力壓過敵軍'));
        assert.equals(t('ui.bresult.fallback.win'), safeWhyLine('win', '我軍潰敗，再接再厲', t));
        assert.equals(t('ui.bresult.fallback.lose'), safeWhyLine('lose', '', t));
        assert.equals('大勝，三顆星', battleResultView(win(1, []), 'report', t).reportSub);
        assert.equals('這次沒打贏', battleResultView(lose(), 'report', t).reportSub);
        const lie = { ...win(1, []), report: report('主將倒下，我軍潰敗。') };
        assert.equals(t('ui.bresult.fallback.win'), battleResultView(lie, 'report', t).why);
        // 輸了卻說「三兩下就打完了」的話不放
        const talk = { ...lose(), talk: { name: '張飛', line: '俺就說吧，打贏了！' } };
        assert.equals(null, battleResultView(talk, 'main', t).talk);
    });

    suite.test('打贏有三顆星與經驗列；沒打贏沒有星、不放經驗', () => {
        const w = battleResultView(win(5, GOLD4), 'main', t);
        assert.equals('大勝', w.title);
        assert.equals('true,true,true', w.stars.join());
        assert.equals(4, w.exp.length);
        assert.equals(t('ui.bresult.exp.more', '1'), w.expMore);
        assert.equals(0, battleResultView(lose(), 'main', t).stars.length);
    });

    suite.test('各種螢幕：每個狀態都不出界、不重疊、字與按鈕夠大（含 390×844 與瀏海）', () => {
        const errors: string[] = [];
        for (const [name, input] of cases) {
            for (const mode of ['main', 'report'] as const) {
                for (const size of UX_TEST_SIZES) {
                    const { frame, items } = battleResultScreen(size.w, size.h, battleResultView(input, mode, t), t, size.insets);
                    for (const e of checkUxScreen(size, frame, items)) errors.push(`${name}/${mode} ${e}`);
                }
            }
        }
        assert.equals('', errors.slice(0, 12).join('\n'));
    });

    suite.test('主將大圖：直屏 390×844、橫屏 1920×886 都在畫面內不裁切，且夠大', () => {
        for (const [name, input] of cases.filter(([n]) => !n.includes('平手'))) {
            for (const [w, h] of [[390, 844], [1920, 886]]) {
                const { frame, items } = battleResultScreen(w, h, battleResultView(input, 'main', t), t);
                const hero = items.find((d) => d.k === 'image' && d.portrait);
                assert.isTrue(!!hero, `${name} 要有主將大圖`);
                const r = hero as { x: number; y: number; w: number; h: number };
                const s = frame.safe;
                assert.isTrue(r.x >= s.x - 0.5 && r.y >= s.y - 0.5 && r.x + r.w <= s.x + s.w + 0.5 && r.y + r.h <= s.y + s.h + 0.5, `${name} ${w}x${h} 主將大圖出界`);
                assert.isTrue(r.h * frame.scale >= (w < h ? 150 : 400), `${name} ${w}x${h} 主將太小 ${Math.round(r.h * frame.scale)}`);
            }
        }
    });

    suite.test('按鈕：贏的金鈕是回大廳；輸的金鈕是再打一場；年終守城不能再打', () => {
        const names = (i: BattleResultInput, mode: 'main' | 'report' = 'main') => battleResultScreen(390, 844, battleResultView(i, mode, t), t).items.flatMap((d) => (d.k === 'button' ? [`${d.action}${d.style === 'gold' ? '*' : ''}${d.disabled ? '(灰)' : ''}`] : [])).join();
        assert.equals('report,retry,lobby*', names(win(1, [])));
        assert.equals('report,lobby,retry*', names(lose()));
        assert.equals('report,lobby*', names({ ...lose(), replayAllowed: false }));
        assert.equals('back', names(win(1, []), 'report'));
    });

    suite.test('文字表與翻譯申請檔同值；開關預設關', () => {
        const file = path.resolve(__dirname, '../i18n-requests/PROG-2-12455.json');
        const req = JSON.parse(fs.readFileSync(file, 'utf8')) as { requests: { key: string; zhTW: string }[] };
        const keys = Object.keys(BATTLE_RESULT_TEXT);
        assert.equals(keys.length, req.requests.length);
        for (const r of req.requests) assert.equals((BATTLE_RESULT_TEXT as Record<string, string>)[r.key], r.zhTW);
        assert.equals(false, BATTLE_RESULT_SWITCH.enabled);
    });

    return suite;
}
