/** 未滿 18 的角色不講喝酒／請酒／討酒句（1227-b 第三支） */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { isLineBlockedFor, MINOR_BLOCKED_LINES, setActualAgeSource } from '../assets/scripts/core/systems/AdultGate';
import { formatGachaLine, parseGachaLines } from '../assets/scripts/ui/core/GachaLines';
import { GeneralLineService } from '../assets/scripts/core/dialogue/GeneralLineService';
import { LobbyLineService } from '../assets/scripts/core/dialogue/LobbyLineService';
import { stageTraitOf } from '../assets/scripts/core/fun/FunStageLines';
import { GiftReactionService } from '../assets/scripts/core/dialogue/GiftReactionService';
import { playWorkOutput } from '../assets/scripts/core/life/skillplay/PlayWorkOutput';
import { LifeSkillLineService } from '../assets/scripts/core/dialogue/LifeSkillLineService';
import { brewlessRows } from '../assets/scripts/ui/life/LifeSkillPresenter';
import { classifyGrabDrop } from '../assets/scripts/ui/life/LifeGrabDrop';

const DATA = join(process.cwd(), 'assets/resources');
const read = (path: string): unknown => JSON.parse(readFileSync(join(DATA, `${path}.json`), 'utf-8'));
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const YOUTH = ['zhao-yun', 'guan-yu', 'zhuge-liang'];

/** 有酒字但可以留：勸戒、怕誤事、只聞不喝 */
const CAUTION = /不敢貪杯|聞聞|誤事|保持清醒|灌醉|心領|不會亂喝|酒菜不用|不想沾|太吵|不往酒館|忘光|熏出|朋友吧|老友|套我話/;

function strings(x: unknown, out: string[] = []): string[] {
    if (typeof x === 'string') out.push(x.trim());
    else if (x && typeof x === 'object') for (const v of Object.values(x as Record<string, unknown>)) strings(v, out);
    return out;
}

async function asAge(age: number | undefined, fn: () => void | Promise<void>): Promise<void> {
    setActualAgeSource(() => age);
    try { await fn(); } finally { setActualAgeSource(null); }
}

export function createMinorLinesSuite(): TestSuite {
    const suite = new TestSuite('MinorLines');

    suite.test('名單上的每一句都還在資料檔裡（改字要跟著改名單）', () => {
        const all: string[] = [];
        for (const l of LOCALES) {
            strings(read(`i18n/${l}`), all);
            strings(read(`data/lobby-lines/${l}/happy`), all);
            strings(read(`data/lobby-lines/${l}/gift_thanks`), all);
            strings(read(`data/dialogue/season/${l}/autumn`), all);
            strings(read(`data/affinity-lines/${l}/greet`), all);
            strings(read(`data/affinity-lines/${l}/thanks`), all);
        }
        strings(read('data/general-gacha-lines'), all);
        strings(read('data/life-city-qheads'), all);
        for (const id of YOUTH) strings(read(`data/grabdrop/${id}`), all);
        const known = new Set(all);
        assert.equals('', Array.from(MINOR_BLOCKED_LINES).filter((line) => !known.has(line)).join('／'));
    });

    suite.test('少年三人的大廳、抽卡、抓放句子裡，有酒字又不是勸戒的都擋住', () => {
        const missed: string[] = [];
        const gacha = parseGachaLines(read('data/general-gacha-lines'));
        for (const id of YOUTH) {
            const own = strings(read(`data/grabdrop/${id}`));
            for (const kind of ['greet', 'idle', 'happy', 'tired', 'gift_thanks']) {
                strings((read(`data/lobby-lines/zh-TW/${kind}`) as Record<string, unknown>)[id] ?? [], own);
            }
            strings((read('data/dialogue/season/zh-TW/autumn') as Record<string, unknown>)[id] ?? [], own);
            for (const kind of ['greet', 'request', 'thanks']) {
                strings((read(`data/affinity-lines/zh-TW/${kind}`) as Record<string, unknown>)[id] ?? [], own);
            }
            own.push(gacha[id]);
            // 送酒作品（item_wine 以外的含酒贈禮）已在 GameSession 擋；這裡只看講出口的句子
            for (const line of own) if (/酒|喝.{0,3}[杯盅碗壺罈]|這杯我請/.test(line) && !/喝杯茶/.test(line) && !CAUTION.test(line) && !MINOR_BLOCKED_LINES.has(line)) missed.push(line);
        }
        assert.equals('', missed.join('／'));
    });

    suite.test('15 歲不講、18 歲照講、年齡不明不講；一般句子不受影響', async () => {
        const wine = '有酒有友，夫復何求，哈哈哈！';
        await asAge(15, () => { assert.isTrue(isLineBlockedFor('guan-yu', wine)); assert.isTrue(!isLineBlockedFor('guan-yu', '好東西！')); });
        await asAge(18, () => { assert.isTrue(!isLineBlockedFor('guan-yu', wine)); });
        await asAge(undefined, () => { assert.isTrue(isLineBlockedFor('guan-yu', wine)); });
    });

    suite.test('大廳：少年抽不到喝酒句，退回同類別其他句', async () => {
        const service = new LobbyLineService({
            loader: { load: async (path: string) => read(path), release: () => undefined },
            locale: () => 'zh-TW',
        });
        await service.ensure('happy');
        await asAge(15, () => {
            for (let i = 0; i < 40; i++) {
                const pick = service.pick('guan-yu', 'happy');
                assert.isTrue(!!pick && !/酒/.test(pick.text));
            }
        });
    });

    suite.test('抽卡句、抓放句：少年拿不到；成人照舊', async () => {
        const gacha = parseGachaLines(read('data/general-gacha-lines'));
        const service = new GeneralLineService({ locale: () => 'zh-TW', random: () => 0 });
        service.setFile('data/grabdrop', 'guan-yu', read('data/grabdrop/guan-yu'));
        await asAge(15, () => {
            assert.equals(null, formatGachaLine(gacha, 'guan-yu'));
            assert.equals(null, service.line('data/grabdrop', 'guan-yu', ['lines', 'place_like.tavern']));
        });
        await asAge(30, () => {
            assert.isTrue(!!formatGachaLine(gacha, 'guan-yu'));
            assert.isTrue(!!service.line('data/grabdrop', 'guan-yu', ['lines', 'place_like.tavern']));
        });
    });

    suite.test('收到酒：少年只講婉拒那組（四語），成人照舊', async () => {
        for (const locale of LOCALES) {
            const service = new GiftReactionService({
                loader: { load: async (path: string) => read(path), release: () => undefined },
                locale: () => locale,
            });
            await service.ensureTag('tag_wine');
            for (const id of YOUTH) {
                await asAge(15, () => { assert.isTrue(!!service.pick(id, 'tag_wine', 'loved')?.lineId.includes(':disliked:')); });
                await asAge(30, () => { assert.isTrue(!!service.pick(id, 'tag_wine', 'loved')?.lineId.includes(':loved:')); });
            }
        }
    });

    suite.test('少年做菜不出酒：任何等級拿到的都是菜；成人照舊', async () => {
        const made = (id: string, level: number): string => playWorkOutput('cooking_brew', { outcome: 'success', bonusRatio: 1 }, level, id)?.name ?? '';
        for (let level = 0; level <= 6; level++) {
            await asAge(15, () => { for (const id of YOUTH) assert.isTrue(!!made(id, level) && !/酒|釀/.test(made(id, level))); });
        }
        await asAge(30, () => { assert.equals('陳年佳釀', made('guan-yu', 6)); });
    });

    suite.test('少年做菜時的台詞不提釀酒、喝酒（四語）', async () => {
        for (const locale of LOCALES) {
            let seed = 0;
            const service = new LifeSkillLineService({
                loader: { load: async (path: string) => { try { return read(path); } catch { return null; } }, release: () => undefined },
                generic: read('data/life-skill-lines-generic') as never,
                locale: () => locale,
                random: () => (seed = (seed + 0.137) % 1),
            });
            await service.enter('cooking_brew');
            await asAge(15, () => {
                for (const id of YOUTH) for (const kind of ['start', 'good', 'fail_or_idle'] as const) {
                    for (let i = 0; i < 30; i++) assert.isTrue(!/酒|釀|酿|醸|\bwines?\b|\bbrew/i.test(service.lineFor(id, 'cooking_brew', kind)));
                }
            });
        }
    });

    suite.test('少年的烹飪技能列叫做菜，其他技能與成人不變', async () => {
        const rows = [{ skillId: 'cooking_brew' }, { skillId: 'fishing' }] as never;
        await asAge(15, () => { assert.equals('做菜,', brewlessRows('guan-yu', rows).map((r) => r.nameText ?? '').join(',')); });
        await asAge(30, () => { assert.equals(',', brewlessRows('guan-yu', rows).map((r) => r.nameText ?? '').join(',')); });
    });

    suite.test('少年拖不進酒館，茶館照常', () => {
        const cfg = { dropRadius: 50, pairCooldownSec: 1, idleCancelSec: 1, longPressSec: 0.3, dragSlopDesign: 24 };
        const drop = (venue: string, minor: boolean): string => classifyGrabDrop(
            { id: 'a', busy: false, venuePref: {}, itemPref: {}, minor },
            [{ kind: 'venue', id: venue, dist: 0 }], cfg,
        ).kind;
        assert.equals('venue_refuse', drop('mkt_tavern', true));
        assert.equals('venue_enter', drop('mkt_teahouse', true));
        assert.equals('venue_enter', drop('mkt_tavern', false));
    });

    suite.test('明確未成年不抽愛熱鬧（會討酒）那組', () => {
        const g = { id: 'x', personality: { type: 'Playful' as const } };
        assert.equals('Loyal', stageTraitOf({ ...g, age: 15 }));
        assert.equals('Playful', stageTraitOf({ ...g, age: 30 }));
    });

    return suite;
}
