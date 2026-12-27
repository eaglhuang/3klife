/**
 * 未成年台詞年齡閘：用真資料掃「全部武將 × 全部開口來源」。
 * 17 歲與年齡不明播出的標記句＝0；18 歲照常。來源清單有新增時，這裡要跟著加。
 */
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import marks from '../assets/resources/data/minor-line-marks.json';
import { isLineBlockedFor, isMarkedLine, setActualAgeSource, setHouseholdAdultSource } from '../assets/scripts/core/systems/AdultGate';
import { LOBBY_LINE_SITUATIONS, LobbyLineService } from '../assets/scripts/core/dialogue/LobbyLineService';
import { AFFINITY_MISSION_KINDS, AFFINITY_STAGED_KINDS, AffinityLineService, type AffinityStageTable } from '../assets/scripts/core/dialogue/AffinityLineService';
import { RECRUIT_LINE_SITUATIONS, RecruitLineService } from '../assets/scripts/core/dialogue/RecruitLineService';
import { FESTIVAL_CALENDAR, FESTIVE_KEYS, FestiveLineService } from '../assets/scripts/core/dialogue/FestiveLineService';
import { GIFT_LEVELS, GIFT_TAGS, GIFT_TAGS_PARTIAL, GiftReactionService } from '../assets/scripts/core/dialogue/GiftReactionService';
import { LIFE_SKILL_LINE_KINDS, LifeSkillLineService } from '../assets/scripts/core/dialogue/LifeSkillLineService';
import { GeneralLineService } from '../assets/scripts/core/dialogue/GeneralLineService';
import { LordLineService } from '../assets/scripts/core/dialogue/LordLineService';
import { buildAcademyEncounterNarration } from '../assets/scripts/core/dialogue/AcademyEncounterNarration';
import { parseChatBook, pickChatLine, unlockedLines } from '../assets/scripts/core/systems/HallChatLines';
import { AvatarTalkPicker } from '../assets/scripts/core/systems/AvatarTalk';
import { pickEnemyLastWords, type EnemyLastWordsBook } from '../assets/scripts/core/systems/EnemyLastWords';
import { pickDuelLine, type DuelLineBook } from '../assets/scripts/battle/shared/DuelStaging';
import { lifeWeekSayText } from '../assets/scripts/core/life/LifeWeek';
import { formatGachaLine, parseGachaLines } from '../assets/scripts/ui/core/GachaLines';
import { loadingHeroText } from '../assets/scripts/ui/loading/LoadingHeroModel';

const ROOT = process.cwd();
const DATA = join(ROOT, 'assets/resources');
const cache = new Map<string, unknown>();
function read<T = Record<string, any>>(path: string): T {
    if (!cache.has(path)) {
        const file = join(DATA, `${path}.json`);
        cache.set(path, existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : null);
    }
    return cache.get(path) as T;
}
const loader = { load: async (path: string) => read(path), release: () => undefined };
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const roster = read<Array<{ id: string; historicalQuip?: string; gender?: string }>>('data/generals');
const IDS = roster.map((g) => g.id);
const STAGES = read<{ stages: AffinityStageTable }>('data/affinity-line-stages').stages;
const names = (dir: string): string[] => readdirSync(join(DATA, dir)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));

/** 讓隨機挑句把整池掃過一遍（單一池最多十來句） */
const DRAWS = 12;
let draw = 0;
const sweep = (): number => ((draw++ % DRAWS) + 0.5) / DRAWS;
function all(fn: () => string | null | undefined, emit: (line: string) => void): void {
    draw = 0;
    for (let i = 0; i < DRAWS; i++) { const line = fn(); if (line) emit(line); }
}

type Emit = (generalId: string, line: string) => void;
interface Source { name: string; run: (emit: Emit) => Promise<void> }

const SOURCES: Source[] = [
    { name: '大廳小人', run: async (emit) => {
        for (const locale of LOCALES) {
            const s = new LobbyLineService({ loader, locale: () => locale, random: sweep });
            for (const kind of LOBBY_LINE_SITUATIONS) {
                await s.ensure(kind);
                for (const id of IDS) all(() => s.pick(id, kind)?.text, (t) => emit(id, t));
            }
        }
    } },
    { name: '好感（含生活圈閒聊整批）', run: async (emit) => {
        for (const locale of LOCALES) {
            const s = new AffinityLineService({ loader, locale: () => locale, stages: STAGES, random: sweep });
            for (const kind of [...AFFINITY_STAGED_KINDS, ...AFFINITY_MISSION_KINDS]) {
                await s.ensure(kind);
                for (const id of IDS) for (const stage of STAGES) all(() => s.pick(id, kind, stage.minFriendship)?.text, (t) => emit(id, t));
            }
            for (const kind of AFFINITY_STAGED_KINDS) for (const id of IDS) for (const stage of STAGES) {
                for (const line of s.linesOf(id, kind, stage.minFriendship)) emit(id, line);
            }
        }
    } },
    { name: '招募／初見／升星／告別', run: async (emit) => {
        for (const locale of LOCALES) {
            const s = new RecruitLineService({ loader, locale: () => locale, random: sweep });
            for (const kind of RECRUIT_LINE_SITUATIONS) {
                await s.ensure(kind);
                for (const id of IDS) all(() => s.pick(id, kind)?.text, (t) => emit(id, t));
            }
        }
    } },
    { name: '節令（含通用句）', run: async (emit) => {
        for (const locale of LOCALES) {
            for (const key of FESTIVE_KEYS) {
                const md = FESTIVAL_CALENDAR.festivals['2026']?.[key] ?? FESTIVAL_CALENDAR.seasonStarts[key as 'spring']!;
                const [month, day] = md.split('-').map(Number);
                const s = new FestiveLineService({ loader, locale: () => locale, now: () => ({ year: 2026, month, day }), random: sweep });
                await s.ensure(key);
                for (const id of [...IDS, 'no-own-lines']) all(() => s.pick(id)?.text, (t) => emit(id, t));
            }
        }
    } },
    { name: '送禮', run: async (emit) => {
        for (const locale of LOCALES) {
            let receiver = '';
            const s = new GiftReactionService({ loader, locale: () => locale, random: sweep, receiver: () => receiver });
            for (const tag of [...GIFT_TAGS, ...GIFT_TAGS_PARTIAL]) {
                for (const id of IDS) {
                    // 個人加量句只有繁中掃（檔多）；其他語系掃標籤檔與通用句
                    receiver = locale === 'zh-TW' ? id : '';
                    await s.ensureTag(tag);
                    for (const level of GIFT_LEVELS) {
                        all(() => {
                            const pick = s.pick(id, tag, level);
                            // 收到酒的婉拒句是表裡唯一的豁免來源
                            return pick && !/^gift:tag_wine:[^:]+:disliked:/.test(pick.lineId) ? pick.text : null;
                        }, (t) => emit(id, t));
                    }
                }
            }
        }
    } },
    { name: '生活技能', run: async (emit) => {
        for (const locale of LOCALES) {
            const s = new LifeSkillLineService({ loader, locale: () => locale, generic: read('data/life-skill-lines-generic') as never, random: sweep });
            for (const skill of names('data/life-skill-lines/zh-TW')) {
                await s.enter(skill);
                for (const id of IDS) for (const kind of LIFE_SKILL_LINE_KINDS) all(() => s.lineFor(id, skill, kind), (t) => emit(id, t));
                s.leave(skill);
            }
        }
    } },
    { name: '抓放', run: async (emit) => {
        const s = new GeneralLineService({ locale: () => 'zh-TW', random: sweep });
        for (const id of names('data/grabdrop')) {
            const file = read<{ lines?: Record<string, unknown> }>(`data/grabdrop/${id}`);
            s.setFile('data/grabdrop', id, file);
            for (const key of Object.keys(file.lines ?? {})) all(() => s.line('data/grabdrop', id, ['lines', key]), (t) => emit(id, t));
        }
    } },
    { name: '抽卡', run: async (emit) => {
        const table = parseGachaLines(read('data/general-gacha-lines'));
        for (const id of IDS) { const line = formatGachaLine(table, id); if (line) emit(id, line.slice(1, -1)); }
    } },
    { name: '大廳聊天底稿', run: async (emit) => {
        const book = parseChatBook(read('data/hall-map/hall-chat-lines'))!;
        for (const id of IDS) {
            for (const line of unlockedLines(book, id, 100)) emit(id, line.text);
            all(() => pickChatLine(book, id, 100, null, sweep)?.line.text, (t) => emit(id, t));
        }
    } },
    { name: '頭像點擊（快取句／時事／底稿／通用）', run: async (emit) => {
        const wine = '來碗酒，今天的事先放下。';
        const pick = { text: wine, lineId: 'x' };
        const book = parseChatBook(read('data/hall-map/hall-chat-lines'))!;
        let now = 0;
        let layer = 0;
        const talk = new AvatarTalkPicker({
            cacheLine: () => (layer === 0 ? { text: wine } as never : null),
            festiveLine: () => (layer === 1 ? pick : null),
            currentEventLine: () => (layer === 2 ? pick : null),
            affinityLine: () => (layer === 3 ? pick : null),
            situationLine: () => (layer === 4 ? pick : null),
            provider: () => ({ source: 'local', getLines: (id: string) => (layer === 5 ? [{ id: 'w', text: wine }] : book.generals[id] ?? []) }),
            friendship: () => 100, translate: (k: string) => (layer === 6 ? wine : k), random: sweep, nowMs: () => (now += 100000), hour: () => 12,
        });
        for (const id of IDS) for (layer = 0; layer < 7; layer++) all(() => { const r = talk.speak(id); return r.kind === 'line' ? r.text : null; }, (t) => emit(id, t));
    } },
    { name: '週行程故事', run: async (emit) => {
        for (const kind of AFFINITY_STAGED_KINDS) {
            const file = read<Record<string, Record<string, string[]>>>(`data/affinity-lines/zh-TW/${kind}`);
            for (const id of IDS) for (const stage of Object.keys(file[id] ?? {})) {
                file[id][stage].forEach((_, index) => emit(id, lifeWeekSayText(file, id, { who: 'a', lib: kind, stage, index } as never)));
            }
        }
        for (const skill of names('data/life-skill-lines/zh-TW')) {
            const file = read(`data/life-skill-lines/zh-TW/${skill}`);
            for (const id of IDS) for (const part of LIFE_SKILL_LINE_KINDS) emit(id, lifeWeekSayText(file, id, { who: 'a', lib: 'skill', skill, part } as never));
        }
    } },
    { name: '列傳吐槽（載入頁）', run: async (emit) => {
        for (const g of roster) emit(g.id, loadingHeroText(g, {}).quote);
    } },
    { name: '載入頁台詞', run: async (emit) => {
        const table = parseGachaLines(read('data/general-gacha-lines'));
        for (const g of roster) emit(g.id, loadingHeroText(g, table).quote.replace(/^「|」$/g, ''));
    } },
    { name: '敵將戰後句', run: async (emit) => {
        const book = read<EnemyLastWordsBook>('data/enemy-last-words');
        for (const id of IDS) for (const personality of Object.keys(book.generic)) for (const outcome of ['defeat', 'victory'] as const) {
            for (let i = 0; i < DRAWS; i++) {
                draw = i;
                for (const line of pickEnemyLastWords({ book, generalId: id, personality, outcome, locale: 'zh-TW', random: sweep } as never)) emit(id, line);
            }
        }
    } },
    { name: '單挑叫陣', run: async (emit) => {
        const book = read<DuelLineBook>('data/duel-taunts');
        for (const g of roster) for (const personality of Object.keys(book.generic)) for (const kind of ['challenge', 'reply'] as const) {
            for (let turn = 0; turn < DRAWS; turn++) {
                const line = pickDuelLine(book, g.id, personality, g.gender, kind, turn);
                if (line) emit(g.id, line.text['zh-TW'] ?? '');
            }
        }
    } },
    { name: '諸侯互動', run: async (emit) => {
        for (const locale of LOCALES) {
            const s = new LordLineService({ loader, locale: () => locale, random: sweep });
            await s.ensure();
            const file = read<{ lords: Record<string, Record<string, object>>; generic: Record<string, object> }>(`data/dialogue/lord-lines/${locale}`);
            for (const lord of Object.keys(file.lords)) for (const kind of Object.keys(file.lords[lord])) {
                for (const phase of Object.keys(file.lords[lord][kind])) all(() => s.pick(lord, kind, phase as never), (t) => emit(lord.replace(/_/g, '-'), t));
            }
        }
    } },
    { name: '學府相遇旁白', run: async (emit) => {
        const library = read<{ lines: Array<{ textZhTw: string }> }>('data/academy-lines/academy-lines.library');
        const place = Object.keys(read<{ places: object }>('data/academy-outing-encounter').places)[0];
        for (const id of ['guo-jia', 'sun-shang-xiang']) for (const row of library.lines) {
            const out = buildAcademyEncounterNarration(
                { pickByContext: () => ({ text: row.textZhTw, lineId: 'l' }) } as never,
                { lastOutingEncounter: { generalId: id, titleKey: `ui.academy.encounter.${place}.title` } as never, personality: 'Loyal' },
            );
            if (out) emit(id, out.text);
        }
    } },
];

/** 只有畫面層、這裡跑不起來的出口：原始碼必須呼叫年齡閘 */
const UI_EXITS = [
    'ui/life/cocos/StreetQHeadProto.ts', 'ui/life/cocos/LifeVenueFigureLayer.ts', 'ui/life/cocos/LifeProtoScene.ts',
    'ui/life/cocos/LifeCityMapPanel.ts', 'ui/life/cocos/LifeStoryHost.ts', 'ui/life/cocos/LifeVenueCardHost.ts',
    'ui/life/LifeCityQHeadModel.ts', 'ui/world/SeasonParadeLayer.ts', 'ui/core/AcademyFlowController.ts',
    'ui/components/GeneralDetailOverviewMapper.ts', 'core/dialogue/StreetTalkService.ts',
    'ui/life/cocos/LifeSkillPracticePanel.ts', 'ui/components/GeneralListComposite.ts',
];

async function scan(age: number | undefined, source: Source): Promise<{ marked: string[]; count: number }> {
    const marked = new Set<string>();
    let count = 0;
    setActualAgeSource(() => age);
    setHouseholdAdultSource(null);
    try {
        await source.run((id, line) => {
            if (!line) return;
            count++;
            if (isMarkedLine(line)) marked.add(`${id}：${line}`);
        });
    } finally { setActualAgeSource(null); }
    return { marked: Array.from(marked), count };
}

export function createMinorLineGateSuite(): TestSuite {
    const suite = new TestSuite('MinorLineGate');

    for (const source of SOURCES) {
        suite.test(`${source.name}：17 歲與年齡不明播出的標記句＝0`, async () => {
            for (const age of [17, undefined]) {
                const got = await scan(age, source);
                assert.equals('', got.marked.slice(0, 5).join('／'), `age=${age} 漏 ${got.marked.length} 句：${got.marked.slice(0, 5).join('／')}`);
            }
        });
    }

    suite.test('18 歲照常：標記句照播（各來源原本有標記句的都還抽得到）', async () => {
        const silent = new Set(['載入頁台詞', '單挑叫陣', '敵將戰後句']);
        const none: string[] = [];
        for (const source of SOURCES) {
            const got = await scan(18, source);
            assert.isTrue(got.count > 0, `${source.name} 沒掃到任何句子`);
            if (got.marked.length === 0 && !silent.has(source.name)) none.push(source.name);
        }
        assert.equals('', none.join('、'));
    });

    suite.test('總PM點名的邀酒、曖昧、婚嫁句：17 擋、18 播', () => {
        const cases: Array<[string, string]> = [
            ['guo-jia', '來得巧，我這壺酒才剛溫好，一起嚐嚐吧。'],
            ['guo-jia', '主公今天笑得真好看，我心情也跟著好起來。'],
            ['guo-jia', '老朋友，陪我熬一夜吧，反正我也沒打算睡。'],
            ['lu-su', '主公，江東的大計，咱們榻上對飲再細談。'],
            ['sun-shang-xiang', '見到你我就放心了，最近心裡有點亂，陪我待一會兒吧。'],
            ['sun-shang-xiang', '看見喜歡的就買下，我出嫁帶的東西可不少，不差這點。'],
            ['zhuge-liang', '來，坐下歇歇，今天只有我們兩人。'],
        ];
        for (const [id, line] of cases) {
            for (const age of [17, undefined, 18]) {
                setActualAgeSource(() => age);
                try {
                    // 「主公今天笑得真好看」不在標記裡時，這一列會直接紅
                    assert.equals(age !== 18, isLineBlockedFor(id, line), `${id} ${age} ${line}`);
                } finally { setActualAgeSource(null); }
            }
        }
    });

    suite.test('審查抓到的邀酒／敬酒、婚嫁句（含提到配偶）：17 擋、18 播', () => {
        const cases: Array<[string, string]> = [
            ['gan-ning', '坐下吧，今晚就你我二人，痛快喝一場。'],
            ['sun-ce', '等你回來，咱們再痛快喝一場，不許賴帳！'],
            ['chen-wu', '等你回來，咱們再痛快喝一場。'],
            ['ma-teng', '別太久不回來，等你回來，我再陪你喝一場。'],
            ['wen-qin', '要去辦點事，等我回來，再一起痛快喝一場！'],
            ['ding-feng', '來來來，今天我請你喝一碗，咱們慶祝慶祝！'],
            ['zhu-rong', '新年到了，我想跟大夥痛快喝一場，剛好慶祝一下。'],
            ['guan-yu', '哈哈，夠義氣！這杯我敬你！'],
            ['guan-yu', '沒有你不行啊，回頭我請你痛快喝一頓！'],
            ['lu-su', '成了，這次的差事你辦得漂亮，我得敬你一杯。'],
            ['cai-yan', '主角請坐，我先敬你一杯，說話若有不妥，還請多包涵。'],
            ['zhao-yun', '對不住啊，魚兄，是我手太快了，晚上我多敬你一杯。'],
            ['xiahou-shi', '妾身夏侯氏，嫁給張飛之後，家裡大小事都是我在管。'],
            ['xu-shi', '妾身徐氏，吳郡出身，夫君是孫翊。'],
            ['guan-xing', '當年被關興打服，結果打著打著就成親，這劇情誰猜得到？'],
            ['xiahou-shi', '我姓夏侯，嫁的是張飛，兩家吵架我先勸誰？'],
            ['zhou-yu', '娶了吳主的長女，我進門都先敲三下，怕吵到岳父大人。'],
            ['xiahou-shi', '妾身是夏侯家的女兒嫁給張飛，一個人把兩家縫成一家，連暴躁老公也被我治得服服貼貼！'],
            ['wang-yi', '夫君在外頭奔波，我得把後方守穩才行。'],
            ['bian-fu-ren', '這一箭正中靶心，夫君見了一定誇我。'],
            ['gan-shi', '顏色正好，夫君見了一定喜歡。'],
            ['huang-yue-ying', '好啦，這首曲子總算彈順了，夫君聽了應該能睡個安穩覺。'],
            ['huang-yue-ying', '孔明又在書房裡念念有詞，不曉得今天算什麼陣。'],
            ['sun-shang-xiang', '我身邊侍衛排成一列，連劉備進門都先問能不能走。'],
        ];
        for (const [id, line] of cases) {
            for (const age of [17, undefined, 18]) {
                setActualAgeSource(() => age);
                setHouseholdAdultSource(null);
                try {
                    assert.equals(age !== 18, isLineBlockedFor(id, line), `${id} ${age} ${line}`);
                } finally { setActualAgeSource(null); }
            }
        }
    });

    suite.test('邊界句不標記（待總PM裁）：親近語氣、按摩', () => {
        for (const line of [
            '你來啦，我正想著你呢，坐下說話吧。',
            '你的事我都放在心上，有什麼儘管講。',
            '這穴位怎麼找不準，別急別急，我再摸摸看，不能扎偏了。',
            '來得正好，陪我喝杯茶如何？',
        ]) assert.isFalse(isMarkedLine(line), line);
    });

    suite.test('表裡逐句標記的原句都還在資料檔裡（改台詞要跟著改表）', () => {
        const known = new Set<string>();
        const walk = (x: unknown): void => {
            if (typeof x === 'string') known.add(x.trim());
            else if (x && typeof x === 'object') Object.values(x).forEach(walk);
        };
        const dir = (path: string): void => {
            for (const e of readdirSync(path, { withFileTypes: true })) {
                if (e.isDirectory()) dir(join(path, e.name));
                else if (e.name.endsWith('.json') && e.name !== 'minor-line-marks.json') walk(JSON.parse(readFileSync(join(path, e.name), 'utf-8')));
            }
        };
        dir(join(DATA, 'data'));
        dir(join(DATA, 'i18n'));
        const table = marks as { lines: Record<string, string[]>; householdInvite: string[] };
        const lost = Object.values(table.lines).flat().concat(table.householdInvite).filter((line) => !known.has(line));
        assert.equals('', lost.slice(0, 5).join('／'), `${lost.length} 句找不到：${lost.slice(0, 5).join('／')}`);
    });

    suite.test('畫面層的開口點都經過年齡閘', () => {
        const missing = UI_EXITS.filter((f) => !/isLineBlockedFor\(|_usable\(/.test(readFileSync(join(ROOT, 'assets/scripts', f), 'utf-8')));
        assert.equals('', missing.join('、'));
    });

    return suite;
}
