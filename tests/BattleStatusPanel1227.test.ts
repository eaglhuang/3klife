/** 手機「戰況」三段（1227-b）：輸贏文字照判定、目標勾叉、版面不超框。假節點，不是真 Cocos，沒有實拍。 */
import { assert, TestSuite } from './TestRunner';
import { battleStatusWin, splitStatusGoals, type BattleStatusGoal, type BattleStatusRules } from '../assets/scripts/core/systems/BattleStatusModel';
import { FeatTracker, type FeatDef } from '../assets/scripts/core/systems/BattleFeats';

const tr = (_key: string, fallback: string, ...args: (string | number)[]): string => fallback.replace(/\{(\d)\}/g, (_m, i) => String(args[Number(i)]));
const base: BattleStatusRules = { turn: 1, limit: 30, outcome: 'enemy-win', campCapture: false, hasFoeGeneral: true };

type Loose = Record<string, any>;

/** 照面板需要的最小假節點 */
function fakeNode(name: string): Loose {
    const parts = new Map<unknown, Loose>();
    const node: Loose = {
        name, x: 0, y: 0, w: 0, h: 0, isValid: true,
        setPosition: (x: number, y: number) => { node.x = x; node.y = y; },
        getComponent: (type: unknown) => {
            if (!parts.has(type) && (type as { name?: string }).name === 'UITransform') parts.set(type, { setContentSize: (w: number, h: number) => { node.w = w; node.h = h; }, setAnchorPoint: () => {}, get height() { return node.h; } });
            return parts.get(type) ?? null;
        },
        addComponent: (type: unknown) => { const c: Loose = { show: () => Promise.resolve(), isValid: false }; parts.set(type, c); return c; },
    };
    return node;
}

function draw(orientation: 'portrait' | 'landscape', size: [number, number], goalCount: number, more = false): { rect: Loose; texts: Map<string, string>; buttons: string[]; keeps: string[] } {
    const { MaterialPlate } = require('../assets/scripts/ui/components/MaterialPlate');
    const { drawBattleStatusPanel } = require('../assets/scripts/ui/components/BattlePhoneStatusPanel');
    // 測試替身的 Mask 沒有 Type
    const mask = require('cc').Mask as { Type?: unknown };
    const maskType = mask.Type;
    mask.Type ??= { GRAPHICS_RECT: 0, GRAPHICS_ELLIPSE: 1 };
    const attach = MaterialPlate.attach;
    const keeps: string[] = [];
    MaterialPlate.attach = (_node: unknown, options: { keep?: string[] }) => { keeps.push(...(options.keep ?? [])); return null; };
    const texts = new Map<string, string>();
    const buttons: string[] = [];
    let rect: Loose = {};
    const goals: BattleStatusGoal[] = Array.from({ length: goalCount }, (_, i) => ({ name: `目標${i}`, silver: 20, state: i === 0 ? 'met' : i === 1 ? 'failed' : 'unmet', aim: false, claimed: false }));
    try {
        drawBattleStatusPanel({
            frame: { width: size[0], height: size[1], unitsPerPx: 1, layout: { orientation } } as never,
            top: 62, left: 8,
            box: (r: Loose) => { rect = r; return fakeNode('Panel') as never; },
            child: (_p: unknown, name: string) => fakeNode(name) as never,
            text: (_p: unknown, name: string) => {
                const label: Loose = { node: fakeNode(name), updateRenderData: () => {} };
                Object.defineProperty(label, 'string', { set: (v: string) => texts.set(name, v) });
                return label as never;
            },
            bar: () => {},
            button: (name: string) => { buttons.push(name); return fakeNode(name) as never; },
            turnPage: () => {},
        }, {
            header: '長板坡　第 28 / 30 回合', rules: { ...base, turn: 28 }, city: { hp: 500, max: 500 }, foe: { generalId: 'cao-cao', percent: 100 },
            goals, strategist: { generalId: 'li-yan', name: '李嚴', int: 80 }, line: '敵軍可能走第 2 路', details: ['危害 深水'], intel: 12,
        }, more);
    } finally { MaterialPlate.attach = attach; mask.Type = maskType; }
    return { rect, texts, buttons, keeps };
}

export function createBattleStatusPanel1227Suite(): TestSuite {
    const suite = new TestSuite('BattleStatusPanel1227 (戰況三段)');

    suite.test('一般關：剩 5 回合內紅條，之前淡色寫第幾回合；最後一回合另寫', () => {
        assert.equals('第 30 回合打完還沒贏就輸', battleStatusWin({ ...base, turn: 25 }, tr).deadline.text);
        assert.isFalse(battleStatusWin({ ...base, turn: 25 }, tr).deadline.urgent);
        assert.equals('剩 5 回合，沒打贏就輸', battleStatusWin({ ...base, turn: 26 }, tr).deadline.text);
        assert.isTrue(battleStatusWin({ ...base, turn: 26 }, tr).deadline.urgent);
        assert.equals('最後一回合，沒打贏就輸', battleStatusWin({ ...base, turn: 30 }, tr).deadline.text);
    });

    suite.test('撐到就贏、比戰果、敵營、沒有敵將：照各自判定寫', () => {
        const hold = battleStatusWin({ ...base, outcome: 'player-win', limit: 12, turn: 11 }, tr);
        assert.equals('撐過第 12 回合也算贏', hold.note);
        assert.equals('主將倒下或我城被破就輸', hold.deadline.text);
        assert.isFalse(hold.deadline.urgent);
        assert.equals('第 15 回合打完未分勝負就比戰果', battleStatusWin({ ...base, outcome: 'by-damage', limit: 15, turn: 15 }, tr).deadline.text);
        assert.equals('回合結束時站上敵營也算贏', battleStatusWin({ ...base, campCapture: true }, tr).note);
        assert.equals('打下敵城就贏', battleStatusWin({ ...base, hasFoeGeneral: false }, tr).title);
        assert.equals('打下任一個就贏', battleStatusWin(base, tr).title);
    });

    suite.test('目標分頁：第二目標排後面，超過上限的進「更多」', () => {
        const goal = (name: string, aim: boolean): BattleStatusGoal => ({ name, silver: aim ? 0 : 20, state: 'unmet', aim, claimed: false });
        const { shown, rest } = splitStatusGoals([goal('a', true), goal('b', false), goal('c', false), goal('d', false)], 3);
        assert.equals('b,c,d', shown.map((g) => g.name).join(','));
        assert.equals('a', rest.map((g) => g.name).join(','));
    });

    suite.test('戰功 goals()：目前符合打勾、回不來的打叉、主將生命可回復只算未達', () => {
        const { BattleFeatsDirector } = require('../assets/scripts/battle/views/BattleFeatsDirector');
        const director = Object.create(BattleFeatsDirector.prototype) as Loose;
        const def = (id: string, rule: FeatDef['rule'], value: number): FeatDef => ({ id, group: 'g', rule, value, bundleId: 'b', silver: 20 } as unknown as FeatDef);
        const tracker = new FeatTracker();
        Object.assign(director, { config: {}, tracker, feats: [def('swift', 'winWithinTurns', 10), def('healthy', 'winGeneralHpPercent', 60), def('kills', 'enemyKills', 3)],
            claimedKeys: () => new Set<string>(), encounterKey: () => 'e', seasonKey: () => 's' });
        const states = (turn: number, hp: number): string => (director.goals as (t: number, h: number) => BattleStatusGoal[]).call(director, turn, hp).map((g) => g.state).join(',');
        assert.equals('met,met,unmet', states(10, 0.8));
        assert.equals('failed,unmet,unmet', states(11, 0.5));
    });

    suite.test('直拿版面：寬 320、不超出螢幕；三段文字都在', () => {
        const { rect, texts, buttons } = draw('portrait', [390, 844], 3);
        assert.equals(320, rect.w);
        assert.isTrue(rect.y + rect.h <= 844 - 12);
        assert.equals('打下任一個就贏', texts.get('Title'));
        assert.equals('✔ 目標0', texts.get('Goal0'));
        assert.equals('✘ 目標1', texts.get('Goal1'));
        assert.equals('剩 3 回合，沒打贏就輸', texts.get('DeadlineText'));
        assert.equals('敵軍可能走第 2 路', texts.get('AdvisorLine'));
        assert.equals('More', buttons.join(','));
    });

    suite.test('橫拿版面：左緣 200、寬最多 560、下緣不超過 242；窄螢幕跟著縮', () => {
        for (const [w, h] of [[844, 390], [667, 375]] as [number, number][]) {
            const { rect } = draw('landscape', [w, h], 4);
            assert.equals(200, rect.x);
            assert.isTrue(rect.w <= 560 && rect.x + rect.w <= w, `${w} 寬`);
            assert.isTrue(rect.y >= 0 && rect.y + rect.h <= 242 && rect.h <= 250, `${w} 高`);
        }
    });

    suite.test('橫拿三項目標都在、頭像列在底板保留清單、面板不往上蓋回合鈕', () => {
        const { rect, texts, keeps } = draw('landscape', [844, 390], 3);
        assert.equals(62, rect.y);
        assert.isTrue(texts.has('Goal2'), '第三項');
        assert.equals('Face', keeps.join(','));
    });

    suite.test('「更多」頁的比對不含沒顯示的即時血量', () => {
        const { BattlePhoneHud } = require('../assets/scripts/ui/components/BattlePhoneHud');
        const hud = Object.create(BattlePhoneHud.prototype) as Loose;
        let hp = 500;
        hud._statusView = () => ({ header: 'h', city: { hp }, foe: { percent: hp }, line: String(hp), details: ['d'] });
        const sig = (more: boolean): string => { hud._more = more; return (hud._statusSignature as () => string).call(hud); };
        const [main, extra] = [sig(false), sig(true)];
        hp = 400;
        assert.isTrue(sig(false) !== main);
        assert.equals(extra, sig(true));
    });

    suite.test('「更多」頁：返回鈕、情報與危害、主將倒下條件', () => {
        const { texts, buttons } = draw('portrait', [390, 844], 4, true);
        assert.equals('Back', buttons.join(','));
        const body = texts.get('Body')!;
        for (const part of ['情報 12', '危害 深水', '目標3', '主將倒下或我城被破就輸', '李嚴']) assert.isTrue(body.includes(part), part);
    });

    return suite;
}
