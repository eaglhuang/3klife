/**
 * CommandRating.test.ts — 綜合統兵評價：分級、原因只列真因素、換人換虎符跟著變、手機版面不重疊不超框。
 */
import { Label, Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { withNodes } from './UiKit.test';
import {
    COMMAND_GRADES, COMMAND_TROOPS, commandGradeOf, commandMultiplier, commandTroopInputOf, commandScore, rateCommand, type CommandTally,
} from '../assets/scripts/core/systems/CommandRatingSource';
import {
    COMMAND_REASON_ZH, commandChipSplit, commandChipText, commandDeckOf, commandRatingEnabled, commandReasonLine,
    commandRows, commandShownTroop, createCommandRatingView,
} from '../assets/scripts/ui/components/CommandRatingPanel';
import { bindHeldTallyInstances, buildTallyCardCatalog } from '../assets/scripts/core/config/TallyCardCatalog';
import { screenCssScale } from '../assets/scripts/shared/ReadableFontSize';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { Weather } from '../assets/scripts/shared/CommonEnums';
import { TROOP_COMMAND_CONFIG, TROOP_COMMAND_SOURCE_IDS, calculateTroopCommandMultiplier, type TroopCommandConfig } from '../assets/scripts/core/systems/TroopCommandBonus';
import { setTroopCommandConfigOverride, setTroopCommandOverride } from '../assets/scripts/core/config/TroopCommandSwitch';
import { troopCommandInputOfGeneral } from '../assets/scripts/battle/shared/TroopCommandInputs';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import generals from '../assets/resources/data/generals.json';
import landscape from '../assets/resources/ui-spec/layouts/sortie-setup-main.json';
import portrait from '../assets/resources/ui-spec/layouts/sortie-setup-main.portrait.json';

const officer = (extra: Record<string, unknown> = {}): GeneralConfig => ({
    id: 'g1', templateId: 'GEN_G1', name: '甲', gender: '男', age: 30, str: 60, int: 60, lea: 60, pol: 60, cha: 60, luk: 50, ...extra,
} as unknown as GeneralConfig);
const rider = officer({ str: 90, lea: 90, age: 45, troopAptitude: { CAVALRY: 'S', ARCHER: 'D' } });
const UR5: CommandTally = { quality: 'UR', star: 5 };
const keys = (g: GeneralConfig, ...args: Parameters<typeof rateCommand> extends [unknown, ...infer R] ? R : never): string =>
    rateCommand(g, ...args).reasons.map((r) => `${r.sign > 0 ? '+' : '-'}${r.key}`).join(' ');
const rank = (grade: string): number => COMMAND_GRADES.indexOf(grade as typeof COMMAND_GRADES[number]);

interface Spec { name?: string; type?: string; width?: number; height?: number; widget?: Record<string, number | boolean>; children?: Spec[] }
interface Rect { name: string; type: string; x: number; y: number; w: number; h: number }

/** 版面檔裡 sortieCard 底下各節點的矩形（左上原點、y 向下） */
function rectsOf(spec: Spec): { card: Rect; nodes: Rect[] } {
    const card = (spec as unknown as { root: Spec }).root.children!.find((c) => c.name === 'SortieSetupCard')!;
    const nodes: Rect[] = [];
    const walk = (node: Spec, px: number, py: number, pw: number): void => {
        for (const c of node.children ?? []) {
            const w = c.width ?? pw; const h = c.height ?? 0; const wd = c.widget ?? {};
            const x = typeof wd.left === 'number' ? px + wd.left : typeof wd.right === 'number' ? px + pw - wd.right - w : px + (pw - w) / 2;
            const y = py + (typeof wd.top === 'number' ? wd.top : 0);
            nodes.push({ name: c.name ?? '', type: c.type ?? '', x, y, w, h });
            walk(c, x, y, w);
        }
    };
    walk(card, 0, 0, card.width!);
    return { card: { name: 'card', type: 'panel', x: 0, y: 0, w: card.width!, h: card.height! }, nodes };
}
const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

export function createCommandRatingSuite(): TestSuite {
    const suite = new TestSuite('CommandRating (出征編制綜合統兵評價)');

    suite.test('開關：只有預覽版帶 commandRating=1；預設關', () => {
        assert.isTrue(commandRatingEnabled(true, '?commandRating=1'));
        assert.isFalse(commandRatingEnabled(true, ''));
        assert.isFalse(commandRatingEnabled(true, '?commandRating=10'));
        assert.isFalse(commandRatingEnabled(false, '?commandRating=1'));
        assert.isFalse(commandRatingEnabled());
    });

    suite.test('十級：分數越高級距越前，最低是 F、最高是 UR', () => {
        assert.equals('UR,SSS,SS,S,A,B,C,D,E,F', COMMAND_GRADES.join());
        let last = rank('F');
        for (let score = 0; score <= 1200; score += 5) {
            const now = rank(commandGradeOf(score));
            assert.isTrue(now <= last, `分數 ${score} 級距倒退`);
            last = now;
        }
        assert.equals('F', commandGradeOf(0));
        assert.equals('UR', commandGradeOf(99999));
    });

    suite.test('全中性的人沒有任何原因；精力不影響評級也不列原因', () => {
        assert.equals('', keys(officer(), 'cavalry'));
        const fresh = rateCommand(officer({ vitality: 100 }), 'cavalry');
        const tired = rateCommand(officer({ vitality: 1 }), 'cavalry');
        assert.equals(JSON.stringify(fresh), JSON.stringify(tired));
        assert.isFalse(Object.keys(COMMAND_REASON_ZH).some((k) => /vital|fatigue/.test(k)));
    });

    suite.test('適性、能力、年齡：加分扣分方向對，沒帶虎符不提虎符', () => {
        const up = keys(rider, 'cavalry');
        // 加分最多三條，影響大的排前
        assert.equals('+aptitude_top +str_high +lea_high', up);
        assert.isTrue(keys(officer({ age: 45 }), 'cavalry').includes('+age_peak'));
        assert.isFalse(up.includes('tally'));
        assert.isTrue(keys(rider, 'archer').includes('-aptitude_poor'));
        // 弓兵看智力，武力高不算原因
        assert.isFalse(keys(rider, 'archer').includes('str_high'));
        assert.isTrue(keys(officer({ age: 10 }), 'infantry').includes('-age_young'));
        assert.isTrue(rank(rateCommand(rider, 'cavalry').grade) < rank(rateCommand(rider, 'archer').grade));
    });

    suite.test('虎符、共鳴、軍師、天氣：有影響才列；換了分數跟著變', () => {
        const plain = commandScore(officer(), 'cavalry');
        assert.isTrue(commandScore(officer(), 'cavalry', { tally: UR5 }) > plain);
        assert.equals('+tally', keys(officer(), 'cavalry', { tally: UR5 }));
        assert.isTrue(keys(officer(), 'cavalry', { tally: { ...UR5, templateId: 'GEN_G1' } }).includes('+tally_resonance'));
        assert.isFalse(keys(officer(), 'cavalry', { tally: { ...UR5, templateId: 'OTHER' } }).includes('resonance'));
        assert.equals('+strategist', keys(officer(), 'cavalry', { strategist: { int: 90, pol: 90 } }));
        const rainy = officer({ weatherAptitude: { RAINY: 'D' } });
        assert.equals('-weather_bad', keys(rainy, 'cavalry', { weather: Weather.Rain }));
    });

    suite.test('卡組換虎符：只有同兵種那列變；小牌兵種跟卡組第一張，點過的優先', () => {
        const catalog = buildTallyCardCatalog();
        const cards = [catalog.get('tiger-tally-bai-ma')!];
        const held = { u1: { uid: 'u1', templateId: 'GEN_G1', troopType: 'cavalry', stars: 4, quality: 'SSR' as const } };
        const deck = commandDeckOf(bindHeldTallyInstances(cards, held), held);
        assert.equals('cavalry:SSR:4:GEN_G1', deck.map((t) => `${t.troop}:${t.quality}:${t.star}:${t.templateId}`).join());
        const without = commandRows(officer(), [], {});
        const withTally = commandRows(officer(), deck, {});
        assert.equals('cavalry,infantry,shield,archer,pikeman,navy', without.map((r) => r.troop).join());
        assert.isTrue(rank(withTally[0].grade) < rank(without[0].grade));
        assert.equals(without[1].grade, withTally[1].grade);
        assert.equals('cavalry', commandShownTroop(withTally, null, deck));
        assert.equals('archer', commandShownTroop(withTally, 'archer', deck));
        assert.equals('cavalry', commandShownTroop(commandRows(rider, [], {}), null, []));
    });

    suite.test('畫面文字沒有數字', () => {
        for (const row of commandRows(rider, [], { strategist: { int: 90, pol: 90 }, terrain: 'plain', weather: 'clear' })) {
            const text = [commandChipText(row), ...row.reasons.map((r) => commandReasonLine(row.troop, r))].join('');
            assert.isFalse(/[0-9０-９%]/.test(text), text);
        }
    });

    suite.test('實際名冊分布：沒帶虎符至少五級、單一級不超過四成', () => {
        const counts = new Map<string, number>();
        let total = 0;
        for (const g of generals as unknown as GeneralConfig[]) {
            for (const troop of ['cavalry', 'infantry', 'shield', 'archer', 'pikeman', 'navy'] as const) {
                const grade = rateCommand(g, troop).grade;
                counts.set(grade, (counts.get(grade) ?? 0) + 1);
                total++;
            }
        }
        assert.isTrue(counts.size >= 5, [...counts].join(' '));
        assert.isTrue(Math.max(...counts.values()) <= total * 0.4, [...counts].join(' '));
    });

    for (const [label, spec, width, height] of [['390×844', portrait, 390, 844], ['844×390', landscape, 844, 390]] as const) {
        suite.test(`版面 ${label}：小牌不超框、不壓到任何按鈕與文字、至少 44px`, () => {
            const { card, nodes } = rectsOf(spec as unknown as Spec);
            const design = (spec as unknown as { canvas: { designWidth: number; designHeight: number } }).canvas;
            const css = screenCssScale(width, height, design.designWidth, design.designHeight);
            const row = nodes.find((n) => n.name === 'SortieLeadStats')!;
            const split = commandChipSplit({ x: row.x + row.w / 2, y: -(row.y + row.h / 2), w: row.w, h: row.h }, css);
            const toRect = (name: string, b: { x: number; y: number; w: number; h: number }): Rect => ({ name, type: '', x: b.x - b.w / 2, y: -b.y - b.h / 2, w: b.w, h: b.h });
            const chip = toRect('chip', split.chip);
            assert.isTrue(chip.w * css >= 44 && chip.h * css >= 44, '觸控太小');
            assert.isTrue(chip.x >= 0 && chip.y >= 0 && chip.x + chip.w <= card.w && chip.y + chip.h <= card.h, '超框');
            assert.isFalse(overlaps(chip, toRect('row', split.row)), '壓到四維列');
            const hit = nodes.filter((n) => n.name !== 'SortiePanel' && n.name !== 'SortieLeadStats' && overlaps(chip, n)
                // 空名冊提示只在沒有主將時出現，那時小牌是藏起來的
                && n.name !== 'SortieEmptyHint').map((n) => n.name);
            assert.equals('', hit.join());
            assert.isTrue(split.row.w / 4 - 56 - 32 >= 45, '四維數字欄太窄');
        });

        suite.test(`掛載 ${label}：小牌點開、換兵種、彈窗內容不超框不重疊；沒有主將就收掉`, () => withNodes(() => {
            const host = new Node('Canvas'); host.addComponent(UITransform).setContentSize(width, height);
            const panel = new Node('panel'); panel.parent = host; panel.addComponent(UITransform).setContentSize(width, height);
            const stats = new Node('stats'); stats.parent = panel; stats.addComponent(UITransform).setContentSize(810, 96);
            stats.setPosition(0, 0, 0);
            const picked: string[] = [];
            const handle = createCommandRatingView(() => host, (t) => picked.push(t));
            const rows = commandRows(rider, [], { weather: 'clear' });
            handle.show(stats, { name: '甲', rows, current: 'cavalry' });
            handle.show(stats, { name: '甲', rows, current: 'cavalry' });
            const narrowed = stats.getComponent(UITransform)!.width;
            assert.isTrue(narrowed < 810 && narrowed > 400, '重畫兩次不可越縮越窄');
            const find = (root: Node, name: string): Node | null => (root.name === name ? root : root.children.reduce<Node | null>((hit, c) => hit ?? find(c, name), null));
            const tap = (node: Node): void => { node.emit(Node.EventType.TOUCH_START); node.emit(Node.EventType.TOUCH_END); };
            const textOf = (node: Node): string => (find(node, 'Caption') ?? node).getComponent(Label)!.string;
            const chip = find(panel, 'UiButton:commandRating.chip')!;
            assert.equals(commandChipText(rows[0]), textOf(chip));
            tap(chip);
            const popup = find(host, 'UiPopup:sortie.commandRating')!;
            const content = find(popup, 'Content')!;
            tap(find(content, 'UiButton:commandRating.troop_archer')!);
            assert.equals('archer', picked.join());
            const size = content.getComponent(UITransform)!;
            const boxes: Rect[] = [];
            const collect = (node: Node): void => {
                for (const c of node.children) {
                    if (c.name === 'Reasons') { collect(c); continue; }
                    const t = c.getComponent(UITransform)!;
                    boxes.push({ name: c.name, type: '', x: c.position.x - t.width / 2, y: c.position.y - t.height / 2, w: t.width, h: t.height });
                }
            };
            collect(content);
            assert.isTrue(boxes.length >= 6 + 3, `內容太少 ${boxes.length}`);
            for (const b of boxes) {
                assert.isTrue(Math.abs(b.x) <= size.width / 2 + 0.5 && b.x + b.w <= size.width / 2 + 0.5 && b.y >= -size.height / 2 - 0.5 && b.y + b.h <= size.height / 2 + 0.5, `超框 ${b.name}`);
                for (const o of boxes) if (o !== b) assert.isFalse(overlaps(b, o), `重疊 ${b.name} ${o.name}`);
            }
            handle.show(stats, null);
            assert.isFalse(chip.active);
            assert.isTrue(find(host, 'UiPopup:sortie.commandRating') === null || !find(host, 'UiPopup:sortie.commandRating')!.isValid);
            handle.close();
        }));
    }

    const weighted = (coef: number): TroopCommandConfig => ({
        ...TROOP_COMMAND_CONFIG, status: 'test', totalCap: 0.3,
        sources: Object.fromEntries(TROOP_COMMAND_SOURCE_IDS.map((id) => [id, { ...TROOP_COMMAND_CONFIG.sources[id], coef, cap: 0.3 }])) as TroopCommandConfig['sources'],
    });
    const sample = (): GeneralConfig => ({ ...(generals as unknown as GeneralConfig[])[0], generalFame: 1500, generalRank: 5 });

    const zeroWeights = (): TroopCommandConfig => weighted(0);
    suite.test('統軍加成：權重全 0 時分數與原因逐位元不變', () => {
        const g = sample();
        for (const troop of COMMAND_TROOPS) {
            assert.isTrue(Object.is(commandScore(g, troop), commandScore(g, troop, { troopCommand: zeroWeights() })), troop);
            assert.equals(JSON.stringify(rateCommand(g, troop)), JSON.stringify(rateCommand(g, troop, { troopCommand: zeroWeights() })));
        }
    });

    suite.test('統軍加成：權重調大後分數與等級往上、原因列得出', () => {
        const g = { ...sample(), troopInput: { academyGrade: 'S', equipGain: 600, meritCount: 10 } };
        const ctx = { troopCommand: weighted(1) };
        assert.isTrue(commandScore(g, 'infantry', ctx) > commandScore(g, 'infantry') * 1.29, '沒乘到總上限 0.3');
        const before = rateCommand(g, 'infantry');
        const after = rateCommand(g, 'infantry', ctx);
        assert.isTrue(COMMAND_GRADES.indexOf(after.grade) < COMMAND_GRADES.indexOf(before.grade), `等級沒變 ${before.grade}→${after.grade}`);
        assert.isTrue(after.reasons.some((r) => r.key === 'troop_command' && r.sign === 1));
    });

    suite.test('評價用的輸入＝戰場用的輸入：同一份開戰設定，逐欄與乘數都一致', () => {
        const lobby = { academyGrade: 'A', equipGain: 171, meritCount: 4 };
        const cfg = weighted(0.02);
        setTroopCommandOverride(true);
        setTroopCommandConfigOverride(cfg);
        try {
            services().initialize();
            for (const base of (generals as unknown as GeneralConfig[]).slice(0, 20)) {
                const config = { ...base, faction: Faction.Player, generalFame: 300, generalRank: 2, vitality: 60, troopInput: lobby } as GeneralConfig;
                const battle = new BattleController();
                battle.initBattle(new GeneralUnit(config), new GeneralUnit({ ...config, id: 'enemy', faction: Faction.Enemy }));
                assert.equals(battle.troopCommandMultiplierOf(Faction.Player), commandMultiplier(base, { troopCommand: cfg, battleConfig: config }), base.id);
                assert.equals(JSON.stringify(troopCommandInputOfGeneral(new GeneralUnit(config))), JSON.stringify(commandTroopInputOf(config)));
                const input = commandTroopInputOf(config);
                assert.equals(3, input.rank, '官階換算沿用戰場的舊值＋1');
                assert.equals('A', input.academyGrade ?? '');
                assert.isTrue(commandMultiplier(base, { troopCommand: cfg, battleConfig: config }) === calculateTroopCommandMultiplier(input, cfg).multiplier);
            }
        } finally {
            setTroopCommandOverride(null);
            setTroopCommandConfigOverride(null);
        }
    });

    suite.test('大廳接線：開關開著時出征編制掛上小牌、敵將顯示問號；沒有主將就收掉', () => withNodes(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const Module = require('module') as { _load: (request: string, ...rest: unknown[]) => unknown };
        const load = Module._load;
        const g = globalThis as { location?: { search?: string } };
        const oldLocation = g.location;
        const paths = [
            require.resolve('../assets/scripts/ui/scenes/lobby/LobbySortieSetup'),
            require.resolve('../assets/scripts/ui/components/CommandRatingPanel'),
        ];
        const cached = paths.map((p) => require.cache[p]);
        try {
            // 這兩個檔重新載入成預覽版（PREVIEW=true），其他模組不動
            Module._load = function (this: unknown, request: string, ...rest: unknown[]) {
                return request === 'cc/env' ? { DEV: false, EDITOR: false, PREVIEW: true } : load.call(this, request, ...rest);
            };
            paths.forEach((p) => { delete require.cache[p]; });
            g.location = { search: '?commandRating=1' };
            setTroopCommandOverride(true);
            const session = services().session as unknown as { getBattleConfig: (id: string, faction: unknown) => GeneralConfig | null };
            const asked: string[] = [];
            session.getBattleConfig = (id) => { asked.push(id); return null; };
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const lobby = require(paths[0]) as { refreshCommandRating: (ctx: unknown) => void };
            const host = new Node('Canvas'); host.addComponent(UITransform).setContentSize(1280, 720);
            const stats = new Node('stats'); stats.parent = host; stats.addComponent(UITransform).setContentSize(810, 96); stats.setPosition(0, 200, 0);
            const sub = new Node('sub').addComponent(Label); sub.string = '敵軍';
            let commander: GeneralConfig | null = sample();
            const ctx = {
                sortieHost: { binder: { getNode: (n: string) => (n === 'sortieLeadStats' ? stats : null), getLabel: () => sub } },
                sortie: { commander: () => commander, deckSlotCells: () => [] },
                currentEncounter: () => ({ enemyGeneralId: 'x', terrain: undefined }),
                encounterWeather: () => 'clear',
            };
            lobby.refreshCommandRating(ctx);
            const chips = (node: Node): Node[] => node.children.reduce<Node[]>(
                (out, c) => out.concat(c.name.startsWith('UiButton:') && c.active ? [c] : [], chips(c)), []);
            assert.equals(sample().id, asked.join(), '統軍輸入要走開戰設定 getBattleConfig');
            assert.equals(1, chips(host).length, '小牌沒掛上');
            assert.isTrue(sub.string.includes('？'), '敵將沒有顯示問號');
            commander = null;
            lobby.refreshCommandRating(ctx);
            assert.equals(0, chips(host).length, '沒有主將時小牌沒收');
        } finally {
            Module._load = load;
            g.location = oldLocation;
            setTroopCommandOverride(null);
            delete (services().session as unknown as { getBattleConfig?: unknown }).getBattleConfig;
            paths.forEach((p, i) => { if (cached[i]) require.cache[p] = cached[i]; else delete require.cache[p]; });
        }
    }));

    return suite;
}
