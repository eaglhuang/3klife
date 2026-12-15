// @spec-source → PROG-2-11601 新鮮感提示：敵方新兵種／敵將招式首見（一生一次、排隊、教學戰不出）
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { EVENT_NAMES, Faction } from '../assets/scripts/core/config/Constants';
import { FIRST_SIGHT_CONFIG, FirstSightTips, loadFirstSightSeen, saveFirstSightSeen, type SightStorage } from '../assets/scripts/core/systems/FirstSightTips';
import { BattleFirstSightHint } from '../assets/scripts/battle/views/BattleFirstSightHint';
import { coachBlockedZoneRects, DEFAULT_COACH_PLACEMENT } from '../assets/scripts/ui/core/BattleCoachPlacement';
import { TroopType } from '../assets/scripts/shared/CommonEnums';

const ROOT = path.resolve(__dirname, '..');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const CJK = /[㐀-鿿]/;

function memStorage(initial?: string): SightStorage & { raw(): string | null } {
    let value: string | null = initial ?? null;
    return { getItem: () => value, setItem: (_k, v) => { value = v; }, raw: () => value };
}
function makeTips(seen: string[] = []) {
    const saved: string[][] = [];
    const tips = new FirstSightTips(FIRST_SIGHT_CONFIG.tips, seen, ids => { saved.push([...ids]); });
    return { tips, saved };
}
function makeHint(seen: string[] = []) {
    const listeners = new Map<string, (d: unknown) => void>();
    let hint: { message: string; key?: string } | null = null;
    const shown: Array<string | null> = [];
    const { tips } = makeTips(seen);
    const view = new BattleFirstSightHint(
        { on: (name, fn) => { listeners.set(name, fn); return () => { listeners.delete(name); }; } },
        h => { hint = h as { message: string; key?: string } | null; shown.push(hint?.key ?? null); }, tips);
    return { view, emit: (n: string, d: unknown) => listeners.get(n)!(d), current: () => hint, shown, listeners };
}

export function createFirstSightTipsSuite(): TestSuite {
    const suite = new TestSuite('FirstSightTips (新鮮感提示 PROG-2-11601)');

    suite.test('資料：每個兵種與每個已有的敵將招式各一句；四語系都有鍵、ja 有假名、en 無中文', () => {
        const troops = FIRST_SIGHT_CONFIG.tips.filter(t => t.kind === 'troop').map(t => t.ref).sort();
        assert.equals(JSON.stringify(Object.values(TroopType).sort()), JSON.stringify(troops));
        const skills = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/skills.json'), 'utf8')) as Array<{ id: string }>;
        const skillTips = new Set(FIRST_SIGHT_CONFIG.tips.filter(t => t.kind === 'skill').map(t => t.ref));
        for (const s of skills) assert.isTrue(skillTips.has(s.id), `缺招式提示 ${s.id}`);
        const ids = new Set(FIRST_SIGHT_CONFIG.tips.map(t => t.id));
        assert.equals(FIRST_SIGHT_CONFIG.tips.length, ids.size);
        const locale = (l: string): Record<string, string> => JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/i18n/parts/BTLSIGHT.${l}.json`), 'utf8'));
        const tw = locale('zh-TW');
        for (const tip of FIRST_SIGHT_CONFIG.tips) {
            assert.equals(tip.message, tw[tip.key]);
            assert.isTrue(tip.key.startsWith('battle.guide.sight.'));
            for (const l of LANGS) assert.isTrue(!!locale(l)[tip.key], `${l} 缺 ${tip.key}`);
            assert.isTrue(/[぀-ヿ]/.test(locale('ja')[tip.key]), 'ja 要有假名');
            assert.isTrue(!CJK.test(locale('en')[tip.key]));
        }
        const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n/parts/index.json'), 'utf8'));
        assert.isTrue(index.parts.includes('BTLSIGHT'));
    });

    suite.test('首見判定：敵方新兵種第一次出場才跳；沒定義的招式不跳也不算看過', () => {
        const { tips } = makeTips();
        assert.isTrue(tips.onEnemyTroop('archer'));
        assert.equals('troop:archer', tips.current!.id);
        assert.isFalse(tips.onEnemySkill('no-such-skill'));
        assert.isFalse(tips.onEnemyTroop('dragon'));
        assert.isFalse(tips.has('skill:no-such-skill'));
    });

    suite.test('一生一次：同場重複、關掉後再出現都不再跳；舊「已看過」清單載入後也不跳', () => {
        const { tips, saved } = makeTips();
        tips.onEnemyTroop('archer');
        assert.isFalse(tips.onEnemyTroop('archer'));
        tips.dismiss();
        assert.isFalse(tips.onEnemyTroop('archer'));
        assert.equals(null, tips.current);
        assert.equals(1, saved.length);
        const next = makeTips(saved[0]).tips;
        assert.isFalse(next.onEnemyTroop('archer'));
        assert.isTrue(next.onEnemyTroop('cavalry'));
    });

    suite.test('排隊：同時多項一次只顯示一條，收掉才換下一條；排隊中的不重複排', () => {
        const { tips } = makeTips();
        assert.isTrue(tips.onEnemyTroop('archer'));
        assert.isFalse(tips.onEnemyTroop('cavalry'));
        assert.isFalse(tips.onEnemySkill('lu-bu-rampage'));
        assert.isFalse(tips.onEnemyTroop('cavalry'));
        assert.equals(2, tips.pending);
        assert.equals('troop:archer', tips.current!.id);
        tips.dismiss();
        assert.equals('troop:cavalry', tips.current!.id);
        tips.dismiss();
        assert.equals('skill:lu-bu-rampage', tips.current!.id);
        tips.dismiss();
        assert.equals(null, tips.current);
    });

    suite.test('跳過：目前收掉、排隊的不再出；沒顯示過的下次仍算第一次', () => {
        const { tips, saved } = makeTips();
        tips.onEnemyTroop('archer'); tips.onEnemyTroop('cavalry');
        tips.skipAll();
        assert.equals(null, tips.current);
        assert.isFalse(tips.onEnemyTroop('shield'));
        const again = makeTips(saved[saved.length - 1]).tips;
        assert.isTrue(again.onEnemyTroop('cavalry'));
    });

    suite.test('本機存檔：讀寫來回一致；壞資料、沒有儲存空間都當沒看過且不丟錯', () => {
        const store = memStorage();
        saveFirstSightSeen(['troop:archer'], store);
        assert.equals('troop:archer', loadFirstSightSeen(store).join());
        assert.equals(0, loadFirstSightSeen(memStorage('{壞掉')).length);
        assert.equals(0, loadFirstSightSeen(memStorage('{"a":1}')).length);
        assert.equals(0, loadFirstSightSeen(null).length);
        saveFirstSightSeen(['x'], null);
    });

    suite.test('接線：只認敵方事件；我方部署、我方放招不跳；招式取 skillId 或 skillName', () => {
        const { view, emit, current } = makeHint();
        emit(EVENT_NAMES.UnitDeployed, { faction: Faction.Player, type: 'archer' });
        emit(EVENT_NAMES.GeneralSkillUsed, { faction: Faction.Player, skillId: 'zhang-fei-roar' });
        assert.equals(null, current());
        emit(EVENT_NAMES.GeneralSkillUsed, { faction: Faction.Enemy, skillName: 'zhang-fei-roar', generalName: '張飛' });
        assert.equals('battle.guide.sight.skill.zhang-fei-roar', current()!.key);
        emit('first-battle-guide-next', {});
        assert.equals(null, current());
        emit(EVENT_NAMES.UnitDeployed, { faction: Faction.Enemy, type: 'archer' });
        assert.equals('battle.guide.sight.troop.archer', current()!.key);
        view.dispose();
    });

    suite.test('開場就在場上的敵軍：畫面就緒後補報一次，重複兵種只排一次', () => {
        const { view, current, shown } = makeHint();
        view.noticeEnemyTroops(['archer', 'infantry', 'archer']);
        assert.equals('battle.guide.sight.troop.archer', current()!.key);
        assert.equals(1, shown.length);
        view.noticeEnemyTroops(['archer']);
        assert.equals(1, shown.length);
        view.dispose();
    });

    suite.test('接線：同時多項排隊、跳過收掉全部；浮窗不指向任何節點', () => {
        const { view, emit, current } = makeHint();
        emit(EVENT_NAMES.UnitDeployed, { faction: Faction.Enemy, type: 'archer' });
        emit(EVENT_NAMES.UnitDeployed, { faction: Faction.Enemy, type: 'cavalry' });
        assert.equals('battle.guide.sight.troop.archer', current()!.key);
        emit('first-battle-guide-previous', {});
        assert.equals('battle.guide.sight.troop.cavalry', current()!.key);
        assert.equals('', (current() as unknown as { target: string }).target);
        emit(EVENT_NAMES.UnitDeployed, { faction: Faction.Enemy, type: 'shield' });
        emit('first-battle-guide-skip', {});
        assert.equals(null, current());
        view.dispose();
    });

    suite.test('自動收起：autoDismissMs 後自己收掉並換下一條', () => {
        const realSet = globalThis.setTimeout, realClear = globalThis.clearTimeout;
        const pending: Array<{ fn: () => void; ms: number }> = [];
        (globalThis as { setTimeout: unknown }).setTimeout = ((fn: () => void, ms: number) => { pending.push({ fn, ms }); return pending.length; }) as unknown;
        (globalThis as { clearTimeout: unknown }).clearTimeout = (() => undefined) as unknown;
        try {
            const { view, emit, current } = makeHint();
            emit(EVENT_NAMES.UnitDeployed, { faction: Faction.Enemy, type: 'archer' });
            emit(EVENT_NAMES.UnitDeployed, { faction: Faction.Enemy, type: 'cavalry' });
            assert.equals(FIRST_SIGHT_CONFIG.autoDismissMs, pending[0].ms);
            assert.equals(8000, pending[0].ms);
            pending[0].fn();
            assert.equals('battle.guide.sight.troop.cavalry', current()!.key);
            pending[pending.length - 1].fn();
            assert.equals(null, current());
            view.dispose();
        } finally {
            (globalThis as { setTimeout: unknown }).setTimeout = realSet;
            (globalThis as { clearTimeout: unknown }).clearTimeout = realClear;
        }
    });

    suite.test('教學戰不出現、不與教學浮窗搶位：只在非教學非守城戰建立；部署帶保留區涵蓋本批提示', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/battle/views/BattleScene.ts'), 'utf8');
        assert.isTrue(/if \(!battleParams\.tutorial && !this\.defenseGuide\) \{\s*this\.firstSightHint = new BattleFirstSightHint/.test(src));
        assert.isTrue(coachBlockedZoneRects(DEFAULT_COACH_PLACEMENT, 'battle.guide.sight.troop.archer', 1920, 1080).length === 1);
        assert.isTrue(coachBlockedZoneRects(DEFAULT_COACH_PLACEMENT, 'battle.guide.early.tactic', 1920, 1080).length === 0);
        const logic = fs.readFileSync(path.join(ROOT, 'assets/scripts/core/systems/FirstSightTips.ts'), 'utf8');
        assert.isTrue(!/tween|Node\b|from 'cc'/.test(logic));
    });

    return suite;
}
