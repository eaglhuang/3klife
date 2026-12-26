// @spec-source → 武將台詞系統（PROG-2-9964）；應景台詞與送禮反應台詞（PROG-2-11273）
/**
 * DialogueFestiveGift.test.ts — 應景台詞（換季／節慶）與送禮反應台詞：
 * 資料完整性（四語系、每武將每時節 2 句、每禮物每等級有句）、禁字重掃（\b 邊界）、
 * 曆法判斷、依喜好等級挑句、缺武將退回通用句、語系缺檔退回 zh-TW、釋放。純邏輯，不依賴 cc。
 */
import * as fs from 'fs';
import * as path from 'path';
import {
    FESTIVE_KEYS,
    FESTIVE_LOCALES,
    FestiveLineService,
    festiveKeyOf,
    festiveLinePath,
    type FestivalCalendar,
    type FestiveKey,
} from '../assets/scripts/core/dialogue/FestiveLineService';
import {
    GIFT_LEVELS,
    GIFT_TAGS,
    GIFT_TAGS_PARTIAL,
    GiftReactionService,
    giftGeneralPath,
    giftTagPath,
    type GiftLevel,
    type GiftTag,
} from '../assets/scripts/core/dialogue/GiftReactionService';
import type { LobbyLineLoader } from '../assets/scripts/core/dialogue/LobbyLineService';
import { TestSuite, assert } from './TestRunner';
import { asAdults } from './AdultFixture';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data', 'dialogue');
const BAN = [/\bAI\b/i, /系統|系统|システム/, /\bgames?\b/i, /遊戲|游戏|ゲーム/, /玩家|プレイヤー/];

function readJson(rel: string): Record<string, unknown> {
    return JSON.parse(fs.readFileSync(path.join(DATA, rel), 'utf8')) as Record<string, unknown>;
}

class FakeLoader implements LobbyLineLoader {
    public readonly loaded: string[] = [];
    public readonly released: string[] = [];
    constructor(private readonly _files: Record<string, unknown>) {}
    async load(p: string): Promise<unknown | null> {
        const data = this._files[p];
        if (!data) return null;
        this.loaded.push(p);
        return data;
    }
    release(p: string): void { this.released.push(p); }
}

function seqRandom(values: number[]): () => number {
    let i = 0;
    return () => values[Math.min(i++, values.length - 1)];
}

const CAL: FestivalCalendar = {
    seasonStarts: { spring: '02-04', summer: '05-05', autumn: '08-07', winter: '11-07' },
    festivals: { '2026': { new_year: '02-17', dragon_boat: '06-19' } },
};

export function createFestiveGiftLineSuite(): TestSuite {
    const suite = new TestSuite('DialogueFestiveGift (應景台詞／送禮反應 PROG-2-11273)');

    suite.test('資料：應景台詞每語系、每時節都有 234 位武將，每位各 2 句，四語系武將集合一致', () => {
        const base = FESTIVE_KEYS.map((k) => readJson(`season/zh-TW/${k}.json`));
        FESTIVE_KEYS.forEach((key, idx) => {
            const ids = Object.keys(base[idx]).sort();
            assert.isTrue(ids.length >= 234, `${key} 武將數`);
            for (const loc of FESTIVE_LOCALES) {
                const file = readJson(`season/${loc}/${key}.json`) as Record<string, string[]>;
                assert.equals(ids.join(','), Object.keys(file).sort().join(','), `${loc}/${key} 武將集合`);
                for (const gid of ids) {
                    assert.equals(2, file[gid].length, `${loc}/${key}/${gid} 句數`);
                    for (const line of file[gid]) assert.isTrue(line.trim().length > 0, `${loc}/${key}/${gid} 空句`);
                }
            }
        });
    });

    suite.test('資料：送禮反應 8 類 × 四語系；每位武將每等級都有句，四語系喜好等級一致', () => {
        for (const tag of GIFT_TAGS) {
            const base = readJson(`gift/zh-TW/${tag}.json`) as Record<string, { relation: string; lines: Record<string, string[]> }>;
            assert.isTrue(Object.keys(base).length >= 235, `${tag} 武將數`);
            for (const loc of FESTIVE_LOCALES) {
                const file = readJson(`gift/${loc}/${tag}.json`) as typeof base;
                for (const gid of Object.keys(base)) {
                    assert.equals(base[gid].relation, file[gid].relation, `${loc}/${tag}/${gid} 喜好等級不同`);
                    for (const lv of GIFT_LEVELS) assert.isTrue(file[gid].lines[lv].length > 0, `${loc}/${tag}/${gid}/${lv} 無句`);
                }
            }
        }
    });

    suite.test('資料：部分覆蓋的送禮 tag（gambling 等 9 類）四語系都有檔；只有喜好等級的句；喜好等級一致', () => {
        for (const tag of GIFT_TAGS_PARTIAL) {
            const base = readJson(`gift/zh-TW/${tag}.json`) as Record<string, { relation: string; lines: Record<string, string[]> }>;
            assert.isTrue(Object.keys(base).length > 0, `${tag} 無武將`);
            for (const gid of Object.keys(base)) {
                const rel = base[gid].relation;
                assert.isTrue(rel === 'loved' || rel === 'liked' || rel === 'disliked', `${tag}/${gid} relation 非法：${rel}`);
                assert.equals(2, base[gid].lines[rel].length, `${tag}/${gid} 句數`);
            }
            for (const loc of FESTIVE_LOCALES) {
                const file = readJson(`gift/${loc}/${tag}.json`) as typeof base;
                assert.equals(Object.keys(base).length, Object.keys(file).length, `${loc}/${tag} 武將數`);
                for (const gid of Object.keys(base)) {
                    assert.equals(base[gid].relation, file[gid].relation, `${loc}/${tag}/${gid} 喜好等級不同`);
                    assert.equals(2, file[gid].lines[file[gid].relation].length, `${loc}/${tag}/${gid} 句數`);
                }
            }
        }
        const gambling = readJson('gift/zh-TW/tag_gambling.json') as Record<string, { relation: string; lines: Record<string, string[]> }>;
        const disliked = Object.values(gambling).filter((e) => e.relation === 'disliked').length;
        assert.isTrue(disliked >= 135, `tag_gambling 討厭武將不足 135：${disliked}`);
    });

    suite.test('送禮：部分覆蓋 tag（tag_gambling）可載入，討厭者取到討厭句，未列武將退回通用句', async () => {
        const loader = new FakeLoader({
            'data/dialogue/generic/zh-TW': { season: {}, gift: { loved: ['通用愛'], liked: ['通用喜'], neutral: ['通用平'], disliked: ['通用厭'] } },
            'data/dialogue/gift/zh-TW/tag_gambling': {
                'cao-cao': { relation: 'disliked', lines: { loved: [], liked: [], neutral: [], disliked: ['骰子拿走。', '此物不入帳。'] } },
            },
        });
        const svc = new GiftReactionService({ loader, locale: () => 'zh-TW', random: seqRandom([0]) });
        assert.isTrue(await svc.ensureTag('tag_gambling'));
        assert.equals('disliked', svc.levelOf('cao-cao', 'tag_gambling') ?? '');
        assert.equals('骰子拿走。', svc.pick('cao-cao', 'tag_gambling')?.text ?? '');
        assert.equals('通用愛', svc.pick('nobody', 'tag_gambling', 'loved')?.text ?? '');
        assert.equals(null, svc.levelOf('nobody', 'tag_gambling'));
    });

    suite.test('資料：通用句每語系有應景各時節與四個送禮等級；全部資料無禁字', () => {
        for (const loc of FESTIVE_LOCALES) {
            const generic = readJson(`generic/${loc}.json`) as { season: Record<string, string[]>; gift: Record<string, string[]> };
            for (const k of FESTIVE_KEYS) {
                assert.isTrue((generic.season[k] ?? []).length > 0, `${loc} 通用應景句缺 ${k}`);
            }
            for (const lv of GIFT_LEVELS) assert.isTrue((generic.gift[lv] ?? []).length > 0, `${loc} 通用送禮句缺 ${lv}`);
        }
        const files: string[] = [];
        const walk = (dir: string): void => {
            for (const name of fs.readdirSync(dir)) {
                const p = path.join(dir, name);
                if (fs.statSync(p).isDirectory()) walk(p);
                else if (name.endsWith('.json')) files.push(p);
            }
        };
        walk(DATA);
        const hits: string[] = [];
        const strings = (v: unknown, out: string[]): string[] => {
            if (typeof v === 'string') out.push(v);
            else if (v && typeof v === 'object') for (const x of Object.values(v as Record<string, unknown>)) strings(x, out);
            return out;
        };
        for (const f of files) {
            // 只掃句子內容（值），不掃武將 id 鍵（例如 deng-ai 會誤中 AI）
            for (const line of strings(JSON.parse(fs.readFileSync(f, 'utf8')), [])) {
                for (const re of BAN) if (re.test(line)) hits.push(`${path.basename(f)} ${re}: ${line}`);
            }
        }
        assert.equals(0, hits.length, `禁字命中：${hits.slice(0, 5).join('; ')}`);
    });

    suite.test('曆法：節慶日優先，換季日次之，其他日回 null', () => {
        assert.equals('new_year', festiveKeyOf({ year: 2026, month: 2, day: 17 }, CAL));
        assert.equals('dragon_boat', festiveKeyOf({ year: 2026, month: 6, day: 19 }, CAL));
        assert.equals('spring', festiveKeyOf({ year: 2026, month: 2, day: 4 }, CAL));
        assert.equals('winter', festiveKeyOf({ year: 2026, month: 11, day: 7 }, CAL));
        assert.equals(null, festiveKeyOf({ year: 2026, month: 3, day: 20 }, CAL));
        assert.equals(null, festiveKeyOf({ year: 2027, month: 2, day: 17 }, CAL));
        assert.equals('data/dialogue/season/en/spring', festiveLinePath('en', 'spring'));
    });

    suite.test('應景：應景日會載入時節檔並依武將取句，避開上一句', async () => {
        const loader = new FakeLoader({
            'data/dialogue/generic/zh-TW': { season: { new_year: ['通用新年'] }, gift: {} },
            'data/dialogue/season/zh-TW/new_year': { 'da-qiao': ['甲句', '乙句'] },
        });
        const svc = new FestiveLineService({ loader, locale: () => 'zh-TW', now: () => ({ year: 2026, month: 2, day: 17 }), calendar: CAL, random: seqRandom([0, 0.99]) });
        assert.equals(null, svc.pick('da-qiao'));
        assert.isTrue(await svc.ensureCurrent());
        const first = svc.pick('da-qiao');
        assert.equals('甲句', first?.text ?? '');
        const second = svc.pick('da-qiao', first?.lineId ?? null);
        assert.equals('乙句', second?.text ?? '');
    });

    suite.test('應景：缺武將退回通用句；非應景日不載入、pick 回 null；語系缺檔退回 zh-TW', async () => {
        const loader = new FakeLoader({
            'data/dialogue/generic/zh-TW': { season: { lantern: ['通用元宵'] }, gift: {} },
            'data/dialogue/season/zh-TW/lantern': { 'da-qiao': ['大喬元宵'] },
        });
        const svc = new FestiveLineService({ loader, locale: () => 'ja', now: () => ({ year: 2026, month: 3, day: 3 }), calendar: { seasonStarts: {}, festivals: { '2026': { lantern: '03-03' } } } });
        assert.isTrue(await svc.ensureCurrent());
        assert.equals('大喬元宵', svc.pick('da-qiao')?.text ?? '');
        assert.equals('通用元宵', svc.pick('nobody')?.text ?? '');
        const off = new FestiveLineService({ loader: new FakeLoader({}), locale: () => 'en', now: () => ({ year: 2026, month: 4, day: 1 }), calendar: CAL });
        assert.isFalse(await off.ensureCurrent());
        assert.equals(null, off.pick('da-qiao'));
    });

    suite.test('應景：釋放時每個已載入檔各 release 一次', async () => {
        const loader = new FakeLoader({
            'data/dialogue/generic/zh-TW': { season: { spring: ['g'] }, gift: {} },
            'data/dialogue/season/zh-TW/spring': { a: ['x'] },
        });
        const svc = new FestiveLineService({ loader, locale: () => 'zh-TW', now: () => ({ year: 2026, month: 2, day: 4 }), calendar: CAL });
        assert.isTrue(await svc.ensure('spring' as FestiveKey));
        svc.releaseAll();
        assert.equals(2, loader.released.length);
    });

    suite.test('送禮：依武將喜好等級取句（未給等級用檔案 relation），等級句不跨等級', async () => {
        const loader = new FakeLoader({
            'data/dialogue/generic/zh-TW': { season: {}, gift: { loved: ['通用愛'], liked: ['通用喜'], neutral: ['通用平'], disliked: ['通用厭'] } },
            'data/dialogue/gift/zh-TW/tag_wine': {
                'lu-bu': { relation: 'disliked', lines: { loved: ['愛一'], liked: ['喜一'], neutral: ['平一'], disliked: ['厭一', '厭二'] } },
            },
        });
        const svc = new GiftReactionService({ loader, locale: () => 'zh-TW', random: seqRandom([0.99]) });
        assert.equals(null, svc.pick('lu-bu', 'tag_wine'));
        assert.isTrue(await svc.ensureTag('tag_wine' as GiftTag));
        assert.equals('disliked', svc.levelOf('lu-bu', 'tag_wine') ?? '');
        assert.equals('厭二', svc.pick('lu-bu', 'tag_wine')?.text ?? '');
        assert.equals('愛一', svc.pick('lu-bu', 'tag_wine', 'loved')?.text ?? '');
        assert.equals('喜一', svc.pick('lu-bu', 'tag_wine', 'liked' as GiftLevel)?.text ?? '');
        assert.equals('通用愛', svc.pick('nobody', 'tag_wine', 'loved')?.text ?? '');
        assert.equals('通用平', svc.pick('nobody', 'tag_wine')?.text ?? '');
        assert.equals(null, svc.levelOf('nobody', 'tag_wine'));
        assert.equals('data/dialogue/gift/en/tag_tea', giftTagPath('en', 'tag_tea'));
    });

    suite.test('送禮：避開上一句、語系缺檔退回 zh-TW、釋放', async () => {
        const loader = new FakeLoader({
            'data/dialogue/gift/zh-TW/tag_tea': { 'cao-cao': { relation: 'liked', lines: { loved: ['l'], liked: ['甲', '乙'], neutral: ['n'], disliked: ['d'] } } },
        });
        const svc = new GiftReactionService({ loader, locale: () => 'en', random: seqRandom([0]) });
        assert.isTrue(await svc.ensureTag('tag_tea'));
        const a = svc.pick('cao-cao', 'tag_tea');
        const b = svc.pick('cao-cao', 'tag_tea', undefined, a?.lineId ?? null);
        assert.isTrue(a?.lineId !== b?.lineId);
        svc.releaseAll();
        assert.equals(1, loader.released.length);
    });

    suite.test('送禮加量句（PROG-2-12453）：每位武將一檔、小於 6KB、只用既有標籤與等級、30 字內、不與標籤檔重複', () => {
        const dir = path.join(DATA, 'gift-general', 'zh-TW');
        const ids = new Set((JSON.parse(fs.readFileSync(path.join(DATA, '..', 'generals.json'), 'utf8')) as Array<{ id: string }>).map((g) => g.id));
        const base = new Set<string>();
        for (const tag of GIFT_TAGS) for (const e of Object.values(readJson(`gift/zh-TW/${tag}.json`)) as Array<{ lines: Record<string, string[]> }>) for (const l of Object.values(e.lines)) l.forEach((t) => base.add(t));
        const files = fs.readdirSync(dir).filter((n) => n.endsWith('.json'));
        assert.isTrue(files.length >= 235, `檔數 ${files.length}`);
        for (const name of files) {
            assert.isTrue(ids.has(name.slice(0, -5)), `${name} 不在武將名冊`);
            assert.isTrue(fs.existsSync(path.join(dir, `${name}.meta`)), `${name} 缺 meta`);
            assert.isTrue(fs.statSync(path.join(dir, name)).size < 6144, `${name} 過大`);
            const file = readJson(`gift-general/zh-TW/${name}`) as Record<string, Record<string, string[]>>;
            for (const [tag, levels] of Object.entries(file)) {
                assert.isTrue((GIFT_TAGS as readonly string[]).includes(tag), `${name}/${tag}`);
                for (const [lv, lines] of Object.entries(levels)) {
                    assert.isTrue((GIFT_LEVELS as readonly string[]).includes(lv), `${name}/${tag}/${lv}`);
                    for (const line of lines) assert.isTrue([...line].length <= 30 && line.trim().length > 0 && !base.has(line), `${name}/${tag}/${lv}：${line}`);
                }
            }
        }
    });

    const giftFiles = (): Record<string, unknown> => ({
        'data/dialogue/gift/zh-TW/tag_tea': { a: { relation: 'liked', lines: { loved: [], liked: ['舊'], neutral: [], disliked: [] } }, b: { relation: 'liked', lines: { loved: [], liked: ['乙舊'], neutral: [], disliked: [] } } },
        'data/dialogue/gift/en/tag_tea': { a: { relation: 'liked', lines: { loved: [], liked: ['old'], neutral: [], disliked: [] } } },
        'data/dialogue/gift/zh-TW/tag_wine': { a: { relation: 'liked', lines: { loved: [], liked: ['酒'], neutral: [], disliked: [] } } },
        [giftGeneralPath('a')]: { tag_tea: { liked: ['新一', '新二'], neutral: ['新平'] } },
        [giftGeneralPath('b')]: { tag_tea: { liked: ['乙新'] } },
    });

    suite.test('送禮加量句：只載入收禮武將的檔，連送三次三句都不同，第四次也不跟上一句重複', async () => {
        const loader = new FakeLoader(giftFiles());
        const svc = new GiftReactionService({ loader, locale: () => 'zh-TW', random: () => 0, receiver: () => 'a' });
        await svc.ensureTag('tag_tea');
        assert.isFalse(loader.loaded.includes(giftGeneralPath('b')));
        const said = [0, 1, 2, 3].map(() => svc.pick('a', 'tag_tea')?.text ?? '');
        assert.equals(3, new Set(said.slice(0, 3)).size, said.join('/'));
        assert.isTrue(said[3] !== said[2], said.join('/'));
    });

    suite.test('送禮加量句：換武將、換禮物會釋放上一份；全部釋放後載入與釋放次數相等', async () => {
        const loader = new FakeLoader(giftFiles());
        let who = 'a';
        const svc = new GiftReactionService({ loader, locale: () => 'zh-TW', receiver: () => who });
        await svc.ensureTag('tag_tea');
        who = 'b';
        await svc.ensureTag('tag_tea');
        assert.isTrue(loader.released.includes(giftGeneralPath('a')));
        await svc.ensureTag('tag_wine');
        assert.isTrue(loader.released.includes('data/dialogue/gift/zh-TW/tag_tea'));
        svc.releaseAll();
        assert.equals(loader.loaded.slice().sort().join(), loader.released.slice().sort().join());
        // 讀檔途中被全部釋放：晚到的加量檔要立刻還回去
        who = 'a';
        const job = svc.ensureTag('tag_wine');
        svc.releaseAll();
        await job;
        svc.releaseAll();
        assert.equals(loader.loaded.slice().sort().join(), loader.released.slice().sort().join());
    });

    suite.test('送禮加量句：英文有譯句就用譯句，沒有譯句才顯示中文；沒有個人檔照舊', async () => {
        const svc = new GiftReactionService({ loader: new FakeLoader(giftFiles()), locale: () => 'en', random: () => 0.99, receiver: () => 'a' });
        await svc.ensureTag('tag_tea');
        assert.equals('old', svc.pick('a', 'tag_tea')?.text ?? '');
        assert.equals('新平', svc.pick('a', 'tag_tea', 'neutral')?.text ?? '');
        const none = new GiftReactionService({ loader: new FakeLoader({ 'data/dialogue/gift/zh-TW/tag_tea': giftFiles()['data/dialogue/gift/zh-TW/tag_tea'] }), locale: () => 'zh-TW', receiver: () => 'a' });
        assert.isTrue(await none.ensureTag('tag_tea'));
        assert.equals('舊', none.pick('a', 'tag_tea')?.text ?? '');
    });

    suite.test('送禮加量句讀取：依目前語系讀 gift-general/<lang>，有檔用該語系', async () => {
        const loader = new FakeLoader({
            [giftGeneralPath('a', 'en')]: { tag_tea: { liked: ['en-line'] } },
            [giftGeneralPath('a', 'zh-TW')]: { tag_tea: { liked: ['zh-line'] } },
            'data/dialogue/gift/en/tag_tea': {},
        });
        const svc = new GiftReactionService({ loader, locale: () => 'en', random: () => 0, receiver: () => 'a' });
        await svc.ensureTag('tag_tea');
        assert.isTrue(loader.loaded.includes(giftGeneralPath('a', 'en')));
        assert.isFalse(loader.loaded.includes(giftGeneralPath('a', 'zh-TW')));
        assert.equals('en-line', svc.pick('a', 'tag_tea', 'liked')?.text ?? '');
        assert.equals('gift-general/en/a', giftGeneralPath('a', 'en').replace(/^.*data\/dialogue\//, ''));
    });

    suite.test('送禮加量句讀取：語系缺這位武將的檔退回繁中；沒有 zh-TW 也沒有的才不載入', async () => {
        const loader = new FakeLoader({
            [giftGeneralPath('a', 'zh-TW')]: { tag_tea: { liked: ['zh-line'] } },
            'data/dialogue/gift/ja/tag_tea': {},
        });
        const svc = new GiftReactionService({ loader, locale: () => 'ja', random: () => 0, receiver: () => 'a' });
        await svc.ensureTag('tag_tea');
        assert.isTrue(loader.loaded.includes(giftGeneralPath('a', 'zh-TW')));
        assert.equals('zh-line', svc.pick('a', 'tag_tea', 'liked')?.text ?? '');
        const none = new FakeLoader({ 'data/dialogue/gift/ja/tag_tea': {} });
        const svc2 = new GiftReactionService({ loader: none, locale: () => 'ja', random: () => 0, receiver: () => 'nobody' });
        await svc2.ensureTag('tag_tea');
        assert.equals(0, none.loaded.filter((p) => p.includes('gift-general')).length);
        assert.equals(null, svc2.pick('nobody', 'tag_tea', 'liked'));
    });

    suite.test('送禮加量句：曹植的兩句引唐詩四語都不出現（讀取端濾掉，同組有別句就用別句）', async () => {
        const locs = ['zh-TW', 'en', 'ja', 'zh-CN'];
        await Promise.all(locs.map(async (loc) => {
            const gen = readJson(`gift-general/${loc}/cao-zhi.json`) as Record<string, Record<string, string[]>>;
            const banned = [gen.tag_horse.liked[1], gen.tag_wine.liked[0]];
            const entry = { 'cao-zhi': { relation: 'liked', lines: { loved: [], liked: [], neutral: [], disliked: [] } } };
            const files: Record<string, unknown> = {
                [giftGeneralPath('cao-zhi', loc)]: gen,
                [giftTagPath(loc, 'tag_horse')]: entry,
                [giftTagPath(loc, 'tag_wine')]: entry,
                [`data/dialogue/generic/${loc}`]: { season: {}, gift: { loved: ['g'], liked: ['通', '通二'], neutral: ['n'], disliked: ['d'] } },
            };
            const svc = new GiftReactionService({ loader: new FakeLoader(files), locale: () => loc, random: seqRandom([0, 0.4, 0.8, 0.99]), receiver: () => 'cao-zhi' });
            // 標籤檔一次只留一類，所以馬、酒分開取句
            assert.isTrue(await svc.ensureTag('tag_horse' as GiftTag));
            const picks: string[] = [0, 1, 2, 3, 4, 5].map(() => svc.pick('cao-zhi', 'tag_horse', 'liked')?.text ?? '');
            assert.isTrue(await svc.ensureTag('tag_wine' as GiftTag));
            [0, 1, 2, 3, 4, 5].forEach(() => picks.push(svc.pick('cao-zhi', 'tag_wine', 'liked')?.text ?? ''));
            picks.forEach((t) => assert.isFalse(banned.includes(t), `${loc} 不得出現引唐詩句：${t}`));
            assert.isTrue(picks.every((t) => t !== ''), `${loc} 應仍有可挑句`);
        }));
    });

    suite.test('送禮加量句：退場句濾掉後只剩別句就用別句；只剩退場句則退回通用句', async () => {
        const mk = (liked: string[]) => new FakeLoader({
            [giftGeneralPath('cao-zhi', 'en')]: { tag_wine: { liked }, tag_horse: { liked: ['h0', 'h1'] } },
            'data/dialogue/gift/en/tag_wine': { 'cao-zhi': { relation: 'liked', lines: { loved: [], liked: [], neutral: [], disliked: [] } } },
            'data/dialogue/gift/en/tag_horse': { 'cao-zhi': { relation: 'liked', lines: { loved: [], liked: [], neutral: [], disliked: [] } } },
            'data/dialogue/generic/en': { season: {}, gift: { loved: ['g'], liked: ['generic-liked'], neutral: ['n'], disliked: ['d'] } },
        });
        const svc = new GiftReactionService({ loader: mk(['p0', 'p1']), locale: () => 'en', random: () => 0, receiver: () => 'cao-zhi' });
        await svc.ensureTag('tag_wine' as GiftTag);
        assert.equals('p1', svc.pick('cao-zhi', 'tag_wine', 'liked')?.text ?? '');
        const onlyPoem = new GiftReactionService({ loader: mk(['p0']), locale: () => 'en', random: () => 0, receiver: () => 'cao-zhi' });
        await onlyPoem.ensureTag('tag_wine' as GiftTag);
        assert.equals('generic-liked', onlyPoem.pick('cao-zhi', 'tag_wine', 'liked')?.text ?? '');
        const horse = new GiftReactionService({ loader: mk(['p0']), locale: () => 'en', random: () => 0, receiver: () => 'cao-zhi' });
        await horse.ensureTag('tag_horse' as GiftTag);
        assert.equals('h0', horse.pick('cao-zhi', 'tag_horse', 'liked')?.text ?? '');
    });

    return asAdults(suite); // 假武將沒有年齡；年齡另見 MinorLines.test
}
