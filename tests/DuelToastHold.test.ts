/**
 * DuelToastHold — 單挑演出期間暫停戰場提示與招式名（PROG-2-10709）測試
 *
 * 規則：單挑開始，排隊中的提示收起、存著；演出中新來的也存著；結束後依先後補播；
 * 短暫狀態提示不補播；招式名在單挑中直接丟棄；壓暗層在單挑第一格就壓到雙方之下、棋盤之上。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { DuelToastHold } from '../assets/scripts/ui/core/DuelToastHold';

const ROOT = path.resolve(__dirname, '..');

interface Toast { message: string; transient?: boolean }

function read(rel: string): string {
    return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

export function createDuelToastHoldSuite(): TestSuite {
    const suite = new TestSuite('DuelToastHold (單挑期間暫停戰場提示 PROG-2-10709)');

    suite.test('單挑未開始時不攔提示', () => {
        const hold = new DuelToastHold<Toast>();
        assert.isFalse(hold.isActive);
        assert.isFalse(hold.offer({ message: 'a' }));
    });

    suite.test('單挑開始時排隊中的提示收起存著，演出中新來的也存著', () => {
        const hold = new DuelToastHold<Toast>();
        hold.begin([{ message: '我方已部署 張飛' }]);
        assert.isTrue(hold.isActive);
        assert.isTrue(hold.offer({ message: '敵方已部署 呂布' }));
        const out = hold.end();
        assert.equals(2, out.length, '單挑期間的提示應全部保留');
        assert.equals('我方已部署 張飛', out[0].message);
        assert.equals('敵方已部署 呂布', out[1].message);
    });

    suite.test('單挑結束後狀態歸零，之後的提示不再被攔', () => {
        const hold = new DuelToastHold<Toast>();
        hold.begin([{ message: 'x' }]);
        hold.end();
        assert.isFalse(hold.isActive);
        assert.isFalse(hold.offer({ message: 'y' }));
        assert.lengthEquals(0, hold.end());
    });

    suite.test('短暫狀態提示單挑期間不補播', () => {
        const hold = new DuelToastHold<Toast>();
        hold.begin([{ message: '舊的狀態', transient: true }, { message: '重要的' }]);
        assert.isTrue(hold.offer({ message: '狀態', transient: true }));
        const out = hold.end();
        assert.lengthEquals(1, out);
        assert.equals('重要的', out[0].message);
    });

    suite.test('同一句重複存著只留一次', () => {
        const hold = new DuelToastHold<Toast>();
        hold.begin([{ message: '同一句' }]);
        hold.offer({ message: '同一句' });
        assert.lengthEquals(1, hold.end());
    });

    suite.test('戰場提示元件在單挑期間暫停補播、結束時交還存著的提示', () => {
        const source = read('assets/scripts/ui/components/ToastMessageComposite.ts');
        assert.contains(source, 'public setDuelHold(on: boolean)');
        assert.contains(source, 'if (this._duel.offer(toast)) return;');
        assert.contains(source, 'if (this._duel.isActive) { this._holdUntilMs = 0; return; }');
        assert.contains(source, 'this._held = mergeHeldToasts(this._duel.end(), this._held);');
    });

    suite.test('部署面板轉送單挑暫停給戰場提示元件', () => {
        const source = read('assets/scripts/ui/components/DeployComposite.ts');
        assert.contains(source, 'public setDuelHold(on: boolean): void {');
        assert.contains(source, 'this.toast?.setDuelHold?.(on);');
    });

    suite.test('招式名橫幅單挑期間丟棄並清掉正在播的', () => {
        const source = read('assets/scripts/battle/views/SkillNameBanner.ts');
        assert.contains(source, 'if (this.duelHold) return;');
        assert.contains(source, 'public setDuelHold(on: boolean): void {');
    });

    suite.test('單挑演出開始與結束都會通知提示與招式名（戰鬥橋接）', () => {
        const source = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.contains(source, 'this.skillBanner.setDuelHold(true);');
        assert.contains(source, 'this.ctx.deployRuntime?.setDuelHold?.(true);');
        assert.contains(source, 'this.skillBanner.setDuelHold(false);');
        assert.contains(source, 'this.ctx.deployRuntime?.setDuelHold?.(false);');
    });

    suite.test('單挑第一格就把雙方壓到壓暗層之上（不等下一次排序）', () => {
        const source = read('assets/scripts/battle/views/SpineGeneralOverlay.ts');
        const start = source.indexOf('public async playDuel(');
        const end = source.indexOf('public abortDuel(', start);
        assert.isTrue(start >= 0 && end > start, '找不到 playDuel 區段');
        const body = source.slice(start, end);
        assert.contains(body, 'this.raiseDuelLayer(parent);');
        assert.contains(body, 'this.showDuelDim(parent);');
    });

    return suite;
}
