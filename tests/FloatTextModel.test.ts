/**
 * FloatTextModel — shared floating-number text: format, role, text build, track, stacking, width.
 */
import { assert, TestSuite } from './TestRunner';
import {
    ActiveFloat, buildFloatText, estimateFloatWidth, FLOAT_BOX_FACTOR, FLOAT_ROLE_HEX, FLOAT_STACK, FLOAT_UNIVERSAL,
    floatFrame, formatFloatValue, FloatTextRequest, planFloatText, resolveFloatRole,
} from '../assets/scripts/ui/core/FloatTextModel';

function req(value: number, at: number, extra: Partial<FloatTextRequest> = {}): FloatTextRequest {
    return { value, origin: { x: 0, y: 0 }, at, ...extra };
}

function runPlan(list: readonly ActiveFloat[], r: FloatTextRequest, now: number): ActiveFloat[] {
    return [...planFloatText(list, r, now).active];
}

export function createFloatTextModelSuite(): TestSuite {
    const suite = new TestSuite('FloatTextModel (飄字：格式、顏色角色、文字、軌跡、堆疊)');

    suite.test('formatFloatValue：正負、零、四捨五入、非有限值丟錯', () => {
        assert.equals('+12', formatFloatValue(12));
        assert.equals('-3', formatFloatValue(-3));
        assert.equals('0', formatFloatValue(0));
        assert.equals('0', formatFloatValue(-0.2));
        assert.equals('+3', formatFloatValue(2.6));
        let threw = false;
        try { formatFloatValue(Number.NaN); } catch { threw = true; }
        assert.isTrue(threw, 'NaN 應丟錯');
    });

    suite.test('resolveFloatRole：明確角色優先，否則依正負號', () => {
        assert.equals('gain', resolveFloatRole(undefined, 5));
        assert.equals('loss', resolveFloatRole(undefined, -1));
        assert.equals('info', resolveFloatRole(undefined, 0));
        assert.equals('critical', resolveFloatRole('critical', -9));
        assert.equals('loss', resolveFloatRole('orange', -9), '未知角色退回正負號');
    });

    suite.test('顏色表：四個角色各有色、彼此不同、沒有橘色系（R 高、G 中、B 低）', () => {
        const hexes = [FLOAT_ROLE_HEX.gain, FLOAT_ROLE_HEX.loss, FLOAT_ROLE_HEX.info, FLOAT_ROLE_HEX.critical];
        for (const h of hexes) assert.isTrue(/^#[0-9A-Fa-f]{6}$/.test(h), `色碼格式錯：${h}`);
        assert.equals(4, new Set(hexes).size, '四個角色色碼應不同');
        const r = (h: string): number => parseInt(h.slice(1, 3), 16);
        const g = (h: string): number => parseInt(h.slice(3, 5), 16);
        const b = (h: string): number => parseInt(h.slice(5, 7), 16);
        for (const h of hexes) {
            const orange = r(h) > 200 && g(h) > 100 && g(h) < 170 && b(h) < 80;
            assert.isFalse(orange, `${h} 偏橘`);
        }
    });

    suite.test('buildFloatText：有鍵時數字固定為 {0}，參數依序接在後面，不做字串相加', () => {
        const calls: string[][] = [];
        const translate = (key: string, ...args: string[]): string => {
            calls.push([key, ...args]);
            return `<${key}:${args.join('|')}>`;
        };
        const text = buildFloatText({ value: 5, label: { key: 'ui.float.gain', args: ['糧草'] } }, translate);
        assert.equals('<ui.float.gain:+5|糧草>', text);
        assert.equals(1, calls.length);
        assert.equals('ui.float.gain', calls[0][0]);
    });

    suite.test('buildFloatText：無鍵時用 literal（MAX、Lv）或數字', () => {
        const never = (): string => { throw new Error('translator should not run'); };
        assert.equals('MAX', buildFloatText({ value: 0, literal: FLOAT_UNIVERSAL.max }, never));
        assert.equals('Lv 5', FLOAT_UNIVERSAL.lv(5));
        assert.equals('-2', buildFloatText({ value: -2 }, never));
        assert.equals('-2', buildFloatText({ value: -2, label: undefined, literal: undefined }, never));
    });

    suite.test('floatFrame：上升單調、0.7 秒前不淡出、結束時透明且 done', () => {
        const start = floatFrame(0);
        assert.equals(0, start.dy);
        assert.equals(1, start.alpha);
        assert.isFalse(start.done);
        assert.equals(1, floatFrame(0.7).alpha);
        const mid = floatFrame(0.95);
        assert.isTrue(Math.abs(mid.alpha - 0.5) < 1e-9, `0.95 秒應半透明，實際 ${mid.alpha}`);
        assert.isTrue(floatFrame(0.5).dy < floatFrame(0.9).dy, '上升應隨時間增加');
        const end = floatFrame(1.2);
        assert.isTrue(end.done);
        assert.equals(0, end.alpha);
        assert.isTrue(Math.abs(end.dy - 60) < 1e-9, '結束時上升 60');
    });

    suite.test('planFloatText：同點第二筆往上錯開一格，遠處不錯開', () => {
        const first = planFloatText([], req(3, 0), 0);
        assert.equals(0, first.spawned.slot);
        const second = planFloatText(first.active, req(4, 0.1, { label: { key: 'k' } }), 0.1);
        assert.equals(1, second.spawned.slot, '同點不同鍵應錯開');
        const far = planFloatText(second.active, req(4, 0.1, { origin: { x: 500, y: 0 } }), 0.1);
        assert.equals(0, far.spawned.slot, '遠處應用第 0 格');
    });

    suite.test('planFloatText：同點、同鍵、同角色、時間窗內合併數值；過窗或不同鍵不合併', () => {
        const label = { key: 'ui.float.gain', args: ['糧草'] };
        const a = planFloatText([], req(3, 0, { label }), 0);
        const b = planFloatText(a.active, req(5, 0.2, { label: { key: 'ui.float.gain', args: ['糧草'] } }), 0.2);
        assert.isTrue(b.merged, '時間窗內應合併');
        assert.equals(8, b.spawned.value);
        assert.equals(1, b.active.length);
        const late = planFloatText(b.active, req(1, 1.0, { label }), 1.0);
        assert.isFalse(late.merged, '過了合併窗應另開');
        const other = planFloatText(a.active, req(2, 0.1, { label: { key: 'ui.float.other' } }), 0.1);
        assert.isFalse(other.merged, '不同鍵不合併');
        const loss = planFloatText(a.active, req(-2, 0.1, { label }), 0.1);
        assert.isFalse(loss.merged, '不同角色不合併');
    });

    suite.test('planFloatText：過期項目會被清掉；超過上限時丟最舊的，新的保留', () => {
        const first = planFloatText([], req(1, 0), 0);
        const expired = planFloatText(first.active, req(1, 5, { origin: { x: 300, y: 0 } }), 5);
        assert.equals(1, expired.active.length, '過期的 0 秒那筆應被清掉');

        let list: readonly ActiveFloat[] = [];
        let lastEvicted: readonly ActiveFloat[] = [];
        for (let i = 0; i < FLOAT_STACK.maxActive + 1; i++) {
            const plan = planFloatText(list, req(i + 1, 0.01 * i, { origin: { x: i * 200, y: 0 } }), 0.01 * i);
            list = plan.active;
            lastEvicted = plan.evicted;
        }
        assert.equals(FLOAT_STACK.maxActive, list.length, '上限內');
        assert.equals(1, lastEvicted.length, '第 7 筆應丟一筆');
        assert.equals(0, lastEvicted[0].origin.x, '丟的應是最舊的');
        assert.equals(FLOAT_STACK.maxActive + 1, list[list.length - 1].value, '新筆保留');
    });

    suite.test('runPlan 輔助：同點錯開的格數用最小空格', () => {
        let list: ActiveFloat[] = [];
        list = runPlan(list, req(1, 0), 0);
        list = runPlan(list, req(-1, 0.05, { label: { key: 'a' } }), 0.05);
        list = runPlan(list, req(1, 0.1, { label: { key: 'b' } }), 0.1);
        const slots = list.map((f) => f.slot).sort();
        assert.equals('0,1,2', slots.join(','));
    });

    suite.test('estimateFloatWidth：ASCII 0.6 em、CJK 1 em，乘以 1.5 倍字寬', () => {
        const ascii = estimateFloatWidth('+5', 34);
        assert.isTrue(Math.abs(ascii - 0.6 * 2 * 34 * FLOAT_BOX_FACTOR) < 1e-9, `ASCII 寬 ${ascii}`);
        const cjk = estimateFloatWidth('攻擊', 34);
        assert.isTrue(Math.abs(cjk - 2 * 34 * FLOAT_BOX_FACTOR) < 1e-9, `CJK 寬 ${cjk}`);
    });

    return suite;
}
