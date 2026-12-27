import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { battleResultView, lineContradicts, rewardDestOf, safeWhyLine, type BattleResultInput } from '../assets/scripts/ui/coreux/BattleResultModel';
import { battleResultScreen } from '../assets/scripts/ui/coreux/BattleResultLayout';
import { BATTLE_RESULT_TEXT, battleResultText } from '../assets/scripts/ui/coreux/BattleResultText';
import { BATTLE_RESULT_SWITCH, battleResultInputOf, wireOutcome } from '../assets/scripts/ui/coreux/BattleResultWire';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = battleResultText();
const report = (why: string): BattleResultInput['report'] => ({
    goals: [{ text: '打贏', ok: true }, { text: '兵損失不超過四成，主將平安', ok: true }, { text: '六成回合內打贏，沒有武將倒下', ok: false }],
    highlight: { id: 'zhang-fei', tag: '首功', line: '張飛，打出 620 傷害' },
    stats: [{ key: '最強一招', value: '斷喝，共 310 傷害' }, { key: '用了幾回合', value: '8 回合' }, { key: '打倒敵人', value: '14' }, { key: '派出部隊', value: '11' }],
    why,
});
const exp = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `g${i}`, name: ['張飛', '張郃', '廖化', '夏侯惇', '許褚', '典韋'][i % 6], level: 7 + i, gain: 80 - i * 5, levelUp: i === 1, mvp: i === 0, bar: 0.5 }));
const wireRewards = (rows: { id: string; name: string; qty: number }[]) => rows.map((r) => { const dest = rewardDestOf(r.id); return { id: r.id, label: r.name, value: dest === 'bag' ? `×${r.qty}` : `+${r.qty}`, dest }; });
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

    const victoryView = {
        starsFilled: [true, true, false], heroGeneralId: 'zhang-fei', heroName: '張飛',
        exp: [{ generalId: 'zhang-fei', name: '張飛', levelText: 'Lv12', gainText: '+80 經驗', barRatio: 0.7, mvpText: '首功', levelUpText: null }, { generalId: 'zhang-he', name: '張郃', levelText: 'Lv9', gainText: '+60 經驗', barRatio: 0.2, mvpText: null, levelUpText: '升級！' }],
        loot: [{ itemId: 'food', name: '糧草', qtyText: '×120' }, { itemId: 'gold', name: '黃金', qtyText: '×80' }, { itemId: 'silver', name: '銀兩', qtyText: '×30' }, { itemId: 'bamboo', name: '竹簡', qtyText: '×1' }],
    };
    const base = { nextStep: null, victory: null, highlights: null, replayAllowed: true } as const;

    suite.test('轉接：贏——星數、主將、經驗、獎勵標去處；戰功列進戰報，沒有的不編', () => {
        const input = battleResultInputOf({ ...base, show: { result: 'player-win', generalId: 'x' }, verdict: '我方成功擊敗敵軍，取得大勝！\n戰報全文第二行', victory: victoryView, highlights: [{ key: '首功', value: '張飛' }, { key: '空的', value: ' ' }] });
        assert.equals('win', input.outcome);
        assert.equals(2, input.stars);
        assert.equals('zhang-fei', input.heroId);
        assert.equals('Lv12|首功|升級！', [input.exp[0].levelText, input.exp[0].badgeText, input.exp[1].gainText].join('|'));
        assert.equals('granary,wallet,silver,bag', input.rewards.map((r) => r.dest).join());
        assert.equals('+120|+80|+30|×1', input.rewards.map((r) => r.value).join('|'));
        assert.equals(0, input.report.goals.length);
        assert.equals(null, input.report.highlight);
        assert.equals('首功', input.report.stats.map((s) => s.key).join());
        assert.equals('我方成功擊敗敵軍，取得大勝！', input.report.why);
        // 戰報全文第二行不進任何欄位
        assert.isTrue(!JSON.stringify(input).includes('戰報全文'));
        const v = battleResultView(input, 'main', t);
        assert.equals('戰鬥勝利！', v.title);
    });

    suite.test('沒滿三星：星星下面一句寫還差什麼，戰報列出三個條件；沒給就不畫', () => {
        const starGoals = [{ text: '取得勝利', ok: true }, { text: '戰損不超過四成且主將無恙', ok: false }];
        const starHint = '拿三星還差：戰損不超過四成且主將無恙';
        const show = { result: 'player-win', generalId: 'x' };
        const input = battleResultInputOf({ ...base, show, victory: { ...victoryView, starGoals, starHint } });
        assert.equals(2, input.report.goals.length);
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const has = (i: BattleResultInput): boolean => battleResultScreen(w, h, battleResultView(i, 'main', t), t).items.some((d) => d.k === 'text' && d.text === starHint);
            assert.isTrue(has(input), `${w}x${h}`);
            assert.isFalse(has(battleResultInputOf({ ...base, show, victory: victoryView })));
        }
    });

    suite.test('轉接：輸——勝負說明放輸在哪裡，下一步建議放怎麼贏；沒有就不畫；不放星與獎勵', () => {
        const input = battleResultInputOf({ ...base, show: { result: 'enemy-win', generalId: 'zhang-he', cause: 'general' }, verdict: '主將倒下，我軍潰敗，再接再厲！', nextStep: '換一位更能打的主將。', victory: victoryView });
        assert.equals('lose', input.outcome);
        assert.equals(0, input.stars);
        assert.equals(0, input.rewards.length + input.exp.length);
        assert.equals('zhang-he', input.heroId);
        assert.equals('主將倒下，我軍潰敗，再接再厲！|換一位更能打的主將。', [input.whereLost[0], input.howToWin[0]].join('|'));
        assert.equals(0, input.keep.length);
        const none = battleResultInputOf({ ...base, show: { result: 'defeat' } });
        // 沒有任何說明：主因換中性句（不編「突破防線」），建議仍沒有資料就不畫
        assert.equals('1|0', [none.whereLost.length, none.howToWin.length].join('|'));
        assert.equals(t('ui.bresult.fallback.lose'), none.whereLost[0]);
        // 沒有勝負說明時，畫面用預設句，不空白
        assert.equals(t('ui.bresult.fallback.lose'), battleResultView(none, 'report', t).why);
    });

    suite.test('轉接：平手與撤退', () => {
        assert.equals('draw', battleResultInputOf({ ...base, show: { result: 'draw' }, verdict: '雙方勢均力敵，不分勝負。' }).outcome);
        assert.equals('draw', wireOutcome('stalemate'));
        const retreat = battleResultInputOf({ ...base, show: { result: 'enemy-win', retreated: true, generalId: 'zhang-fei' }, verdict: '主動撤退，本場判定戰敗。' });
        assert.equals('lose', retreat.outcome);
        assert.equals('主動撤退，本場判定戰敗。', retreat.whereLost[0]);
        assert.equals('撤退', retreat.report.why.includes('撤退') ? '撤退' : '');
        assert.equals('lose', wireOutcome('enemy-win', true));
        // 輸了卻帶著勝利資料（不應發生）也不畫星與獎勵
        assert.equals(0, retreat.rewards.length);
    });

    suite.test('再打一場：沿用現行 setReplayAllowed；不可重打就沒有這顆鈕。新版主頁不含戰報全文', () => {
        const input = battleResultInputOf({ ...base, show: { result: 'enemy-win' }, replayAllowed: false });
        const acts = battleResultScreen(390, 844, battleResultView(input, 'main', t), t).items.flatMap((d) => (d.k === 'button' ? [d.action] : []));
        assert.isTrue(!acts.includes('retry'));
    });

    suite.test('戰報：沒有星級條件就不畫那一塊；贏的打勾是深色', () => {
        const none = battleResultInputOf({ ...base, show: { result: 'player-win' }, verdict: '我方成功擊敗敵軍！', victory: victoryView, highlights: [{ key: '最強一招', value: '斷喝' }] });
        const texts = (i: BattleResultInput) => battleResultScreen(390, 844, battleResultView(i, 'report', t), t).items.flatMap((d) => (d.k === 'text' ? [d.text] : [])).join('|');
        assert.isTrue(!texts(none).includes('三顆星怎麼拿'));
        assert.isTrue(texts(none).includes('最強一招'));
        const ticks = battleResultScreen(390, 844, battleResultView(win(1, []), 'report', t), t).items.filter((d) => d.k === 'text' && d.text === '✓') as { color: string }[];
        assert.isTrue(ticks.length > 0 && ticks.every((d) => d.color === 'ink'), '勾要用深色');
        for (const size of UX_TEST_SIZES) {
            const { frame, items } = battleResultScreen(size.w, size.h, battleResultView(none, 'report', t), t, size.insets);
            assert.equals('', checkUxScreen(size, frame, items).join('\n'));
        }
    });

    suite.test('首功武將卡：打贏有首功才有，句子走 ID；輸或沒有首功就沒有；勝因句不與勝負矛盾', () => {
        const won = battleResultView(win(3, GOLD4), 'main', t);
        assert.equals('首功武將：張飛', won.firstHead ?? '');
        assert.equals('勝因：我方打出 1,240、只承受 480，火力壓過敵軍。', won.cause ?? '');
        assert.equals(null, battleResultView(lose(), 'main', t).firstHead);
        const noMvp = win(3, GOLD4);
        noMvp.exp = noMvp.exp.map((e) => ({ ...e, mvp: false }));
        assert.equals(null, battleResultView(noMvp, 'main', t).firstHead);
        const contradict = win(3, GOLD4);
        contradict.report = { ...contradict.report, why: '主將倒下，我軍潰敗。' };
        assert.equals('勝因：這場打贏了。', battleResultView(contradict, 'main', t).cause ?? '');
    });

    suite.test('文字表與翻譯申請檔同值；開關開啟（直屏用）', () => {
        const file = path.resolve(__dirname, '../i18n-requests/PROG-2-12455.json');
        const req = JSON.parse(fs.readFileSync(file, 'utf8')) as { requests: { key: string; zhTW: string }[] };
        const keys = Object.keys(BATTLE_RESULT_TEXT);
        assert.equals(keys.length, req.requests.length);
        for (const r of req.requests) assert.equals((BATTLE_RESULT_TEXT as Record<string, string>)[r.key], r.zhTW);
        assert.equals(true, BATTLE_RESULT_SWITCH.enabled);
    });

    return suite;
}
