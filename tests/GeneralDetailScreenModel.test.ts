/**
 * GeneralDetailScreenModel.test.ts — 武將詳情新畫面的內容、排版與翻譯申請（PROG-2-12426）
 *
 * Unity 對照：對 ViewModel 與排版表寫 EditMode 測試，不開場景。
 */
import { estimateTextWidth } from '../assets/scripts/ui/core/PremiumKitLogic';
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { HistoricalPairTable } from '../assets/scripts/core/systems/HistoricalPairs';
import type { CanonicalTacticDefinition, CanonicalUltimateDefinition } from '../assets/scripts/shared/SkillRuntimeContract';
import type { PickerRect } from '../assets/scripts/ui/core/GeneralPickerLayout';
import {
    aptitudeHeight, bondRects, careerRects, generalDetailLayout, heroRects, heroStatTexts, infoRects, lifeRects, moveColumns, popupRects, skillSwitchRects, stageRects, starUpRects, statsRects, storyRects, tallRects,
} from '../assets/scripts/ui/general-detail/GeneralDetailLayout';
import {
    buildBonds, buildLife, buildPower, buildSkills, buildStage, buildStarUp, buildHeroInfo, buildStats, buildStory, pageOf, starSummary, type GeneralDetailContext,
} from '../assets/scripts/ui/general-detail/GeneralDetailModel';
import { statPowerOf } from '../assets/scripts/shared/StatPower';
import { GENERAL_DETAIL_TEXT, generalDetailTextKey, type GeneralDetailTextId } from '../assets/scripts/ui/general-detail/GeneralDetailUxText';

const ROOT = path.join(__dirname, '..');
const base = { epBonus: 0, extraEffects: {} };
const NAMES: Record<string, string> = { 'guan-yu': '關羽', 'liu-bei': '劉備', 'zhang-fei': '張飛', 'lu-meng': '呂蒙' };

function ctx(general: Record<string, unknown> = {}, more: Partial<GeneralDetailContext> = {}): GeneralDetailContext {
    return {
        general: { id: 'guan-yu', name: '關羽', faction: 'player', hp: 1200, ...general } as unknown as GeneralConfig,
        index: 0, total: 12,
        nameOf: (id) => NAMES[id] ?? id,
        inRoster: (id) => id !== 'lu-meng',
        table: HistoricalPairTable.load({ relations: [
            { ...base, relationId: 'R1', templateA: 'guan-yu', templateB: 'lu-meng', type: 'RIVAL', loreKey: 'L1' },
            { ...base, relationId: 'R2', templateA: 'guan-yu', templateB: 'liu-bei', type: 'SWORN', loreKey: 'L2' },
        ] }).table,
        relations: [], friendship: 35, autoStarUp: true, lifeRows: [], tactics: new Map(), ultimates: new Map(),
        ...more,
    };
}
const stars = (stageCap: number, stageCurrent = 1) => ({ bloodlineUltimate: { stageCap, stageCurrent } });

/** 每個框都在外框裡，而且兩兩不重疊 */
function tidy(name: string, rects: Array<PickerRect | null>, box: PickerRect): void {
    const list = rects.filter((r): r is PickerRect => !!r);
    list.forEach((a, i) => {
        assert.isTrue(a.w > 0 && a.h > 0 && a.x >= box.x - 0.5 && a.y >= box.y - 0.5 && a.x + a.w <= box.x + box.w + 0.5 && a.y + a.h <= box.y + box.h + 0.5, `${name} 第 ${i} 格出界 ${JSON.stringify(a)} / ${JSON.stringify(box)}`);
        list.slice(i + 1).forEach((b, k) => {
            const apart = a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5;
            assert.isTrue(apart, `${name} 第 ${i} 和 ${i + 1 + k} 格重疊`);
        });
    });
}

export function createGeneralDetailModelSuite(): TestSuite {
    const suite = new TestSuite('GeneralDetail（武將詳情新畫面 PROG-2-12426）');

    for (const [w, h] of [[1920, 886], [1920, 1080], [2400, 1080], [780, 1688], [1080, 2400], [768, 1024]]) {
        suite.test(`排版 ${w}×${h}：不出界、不重疊`, () => {
            const L = generalDetailLayout(w, h);
            const all = { x: 0, y: 0, w: L.w, h: L.h };
            tidy('整頁', [L.back, L.title, L.sub, L.nth, L.prev, L.next, ...L.tabs, L.panel, L.more, L.main], all);
            tidy('頭部小牌', [...L.tags, L.loyaltyTag], all);
            tidy('內頁', [L.tall, L.wide], all);
            if (L.portrait) {
                const v = heroRects(L);
                tidy('大畫面', [v.tally, v.cards, v.cardsBar, v.back, ...v.stats, v.gear, v.main, v.star], all);
                const c = heroRects(L, true);
                tidy('大畫面（有上限說明）', [...c.stats, c.capNote, c.gear, c.main, c.star], all);
                tidy('框上資訊', [...v.stars, v.rarity, v.rank, v.name, v.line, v.power], v.frame);
                tidy('右側鈕', [...v.side, v.next, v.prev], all);
                const info = infoRects({ ...L, panel: tallRects(L).lifePanel });
                tidy('資料頁', [...info.subs, info.body, ...(info.old ? [info.old] : [])], tallRects(L).lifePanel);
                tidy('兵種適性', v.aptitudes, v.frame);
                tidy('忠誠小籤', [v.loyaltyTag, ...v.aptitudes, v.prev, v.next], all);
                const career = careerRects(info.body);
                tidy('生涯頁', [career.line, career.rate, career.bar, ...career.stats, ...career.tail, career.board], info.body);
                if (w !== 768) assert.isTrue(career.board.h * L.scale >= 44, `排行榜鈕太矮 ${w}×${h}`);
                assert.isTrue(Math.min(v.art.y + v.art.h, v.clip.y + v.clip.h) - v.art.y >= L.h * 0.6, '立繪不到六成');
            }
            const st = statsRects(L);
            tidy('能力', [...st.stats, st.troops], L.panel);
            const so = storyRects(L);
            tidy('故事', [so.rumorHead, so.rumor, so.bitsHead, so.progress, ...so.bits, so.bio], L.panel);
            const s = starUpRects(L);
            tidy('升星', [s.stars, s.cards, s.bar, s.line, s.head, ...s.steps, s.use], L.tall);
            const g = stageRects(L);
            tidy('星階', [g.head, ...g.steps, g.needHead, ...g.needs, g.note], L.tall);
            const m = moveColumns(L);
            tidy('戰法', [...skillSwitchRects(L), m.tactics.head, m.tactics.pager, ...m.tactics.cells, m.ultimates.head, m.ultimates.pager, ...m.ultimates.cells], L.panel);
            const f = lifeRects(L);
            tidy('生活技能', [...skillSwitchRects(L), ...f.cells, f.note, f.pager], L.panel);
            const b = bondRects(L);
            tidy('關係', [b.head, b.value, b.bar, b.hint, b.all, b.others, b.pager, ...b.cells], L.panel);
            tidy('沒有關係', [b.others, b.empty], L.panel);
            const p = popupRects(L, true);
            tidy('小視窗', [p.title, p.left, p.relation, p.right, p.body, p.close, p.go], p.box);
            const q = popupRects(L, false);
            tidy('招式小視窗', [q.title, q.body, q.wide], q.box);
        });
    }

    suite.test('能力：六項照順序，運氣沒公開就寫未知；兵種適性合成一行，沒資料不列', () => {
        const view = buildStats(ctx({ str: 92, lea: 88, int: 76, pol: 65, cha: 84, luk: 50, troopAptitude: { CAVALRY: 'S', INFANTRY: 'A', ARCHER: '—' } }));
        assert.equals('武力 統率 智力 政治 魅力 運氣', view.stats.map((s) => s.label).join(' '));
        assert.equals('278 266 230 196 254 未知', view.stats.map((s) => s.value).join(' '));
        assert.equals('騎兵 S・步兵 A', view.troopsText);
        assert.equals('', buildStats(ctx({ troopAptitude: {} })).troopsText);
        assert.equals('', view.capNote);
        const over = buildStats(ctx({ str: 92, lea: 500, int: 76, pol: 65, cha: 84, luk: 50 }));
        assert.isTrue(/^\d+\*$/.test(over.stats[1].value), over.stats[1].value);
        assert.equals('* 超過戰場上限 362', over.capNote);
        assert.equals('50', buildStats(ctx({ str: 50, lea: 50, int: 50, pol: 50, cha: 50, luk: 50, lukVisible: true })).stats[5].value);
    });

    suite.test('戰力：全武將都算，最高×3＋次高×2＋其餘×0.5；呂布 1676', () => {
        const lubu = { str: 100, lea: 95, int: 36, pol: 22, cha: 72 };
        const view = buildPower(lubu as unknown as GeneralConfig)!;
        assert.equals('1,676|null', `${view.value}|${view.grade}`);
        // 實力換算不截頂（真實值）：130 × 3.02 = 393；戰場上限 362 只在戰場單位與畫面標註用
        assert.equals(393, statPowerOf({ str: 130 }, 'str'));
        assert.equals(null, buildPower({ str: 90 } as unknown as GeneralConfig));
    });

    suite.test('戰力：結業生讀實力層不再乘，有評級章', () => {
        const layers = { str: { prowess: 410 }, lea: { prowess: 240 }, int: { prowess: 366 }, pol: { prowess: 226 }, cha: { prowess: 145 } };
        const view = buildPower({ str: 72, lea: 62, int: 70, pol: 56, cha: 71, dualLayerStats: layers, graduationRating: 'A' } as unknown as GeneralConfig)!;
        // 410×3＋366×2＋(240＋226＋145)×0.5
        assert.equals('2,268|A', `${view.value}|${view.grade}`);
    });

    suite.test('故事：沒有生平就不寫；沒有傳聞也照樣排版', () => {
        assert.equals('', buildStory(ctx()).bio);
        assert.equals('', buildStory(ctx({ historicalAnecdote: '  ' })).bio);
    });

    suite.test('子嗣沒有星數列，也沒有升星頁', () => {
        const child = ctx({ fatherId: 'liu-bei' });
        assert.equals(null, starSummary(child));
        assert.equals(null, buildStarUp(child));
    });

    suite.test('升星：第一年寫自動升，之後寫要選；滿 5 星不放去轉蛋', () => {
        const first = buildStarUp(ctx({ ...stars(2), starUpCards: 1 }))!;
        assert.equals('同名卡 1／2', first.cardsText);
        assert.equals('再抽到 1 張關羽，就會自動升到 3 星。', first.line);
        assert.equals('done,now,later,later', first.steps.map((s) => s.tone).join(','));
        assert.equals('還差 1 張。抽到時選「升星」，就升到 3 星。', buildStarUp(ctx({ ...stars(2), starUpCards: 1 }, { autoStarUp: false }))!.line);
        const full = buildStarUp(ctx(stars(5)))!;
        assert.isFalse(full.canGacha);
        assert.equals('已滿 5 星', full.cardsText);
    });

    suite.test('星階：星數不夠先講星；條件到了才可點；全亮沒有按鈕', () => {
        const short = buildStage(ctx(stars(1)));
        assert.equals('還差 1 星', short.action!.label);
        assert.isFalse(short.action!.enabled);
        const ready = buildStage(ctx({ ...stars(2), battleRecord: { wins: 100, losses: 0 } }));
        assert.equals(ready.action!.enabled, ready.steps[1].state === '可點亮', '按鈕和格子說法一致');
        assert.equals(ready.action!.enabled, ready.needs.every((n) => n.value.indexOf('夠了') >= 0), '按鈕和條件說法一致');
        assert.equals(null, buildStage(ctx(stars(5, 5))).action);
    });

    suite.test('技能：只列已打開的奧義，剩幾招寫清楚；說明取第一句', () => {
        const def = { id: 't1', displayName: '突擊', descKey: 'tactic.desc.t1' } as unknown as CanonicalTacticDefinition;
        const ult = (id: string, at: number) => ({ id, name: `奧義${at}`, description: '砍一刀。再砍一刀。', unlockReincarnation: at }) as unknown as CanonicalUltimateDefinition;
        const view = buildSkills(ctx({ learnedTactics: ['t1'], rebirthCount: 1, ultimateSlots: [{ slot: 1, ultimateId: 'u1' }, { slot: 2, ultimateId: 'u2' }] }, {
            lookup: (key) => (key === 'tactic.desc.t1' ? '衝過去，一路撞開前面三格的敵人，撞到的都會停一下。打很痛。' : key),
            tactics: new Map([['t1', def]]), ultimates: new Map([['u1', ult('u1', 1)], ['u2', ult('u2', 2)]]),
        }));
        assert.equals('突擊|衝過去，一路撞開前面三格的敵人|衝過去，一路撞開前面三格的敵人，撞到的都會停一下。打很痛。', [view.tactics[0].name, view.tactics[0].brief, view.tactics[0].full].join('|'));
        assert.equals('奧義1', view.ultimates.map((u) => u.name).join(','));
        assert.equals('奧義 1／2', view.ultimateTitle);
        // 學府提前送的那一格，轉數還不到也要列出來
        const gifted = buildSkills(ctx({ rebirthCount: 1, ultimateSlots: [{ slot: 1, ultimateId: 'u1' }, { slot: 2, ultimateId: 'u2', isUnlocked: true }] }, {
            ultimates: new Map([['u1', ult('u1', 1)], ['u2', ult('u2', 2)]]),
        }));
        assert.equals('奧義 2／2', gifted.ultimateTitle);
        assert.equals('還有 1 招，復生後會一招一招打開。', view.leftNote);
        assert.equals('還沒學生活技能。到大街的店裡練就會了。', buildLife(ctx()).note);
    });

    suite.test('關係：交情寫下一段要多少；負的只寫數字；不在名冊的不能點過去', () => {
        const view = buildBonds(ctx());
        assert.equals('點頭之交 35／60 到 60 變好友，到 80 變摯友', `${view.stage} ${view.valueText} ${view.hint}`);
        const liu = view.rows.find((r) => r.id === 'liu-bei')!;
        assert.isTrue(liu.canOpen && liu.comboText.indexOf('26%') > 0, liu.comboText);
        const lu = view.rows.find((r) => r.id === 'lu-meng')!;
        assert.equals('宿敵||false', `${lu.relation}|${lu.comboText}|${lu.canOpen}`);
        const bad = buildBonds(ctx({}, { friendship: -20 }));
        assert.equals('-20|0', `${bad.valueText}|${bad.ratio}`);
        assert.equals('', buildBonds(ctx({}, { friendship: 100 })).hint);
    });

    suite.test('分頁：超出範圍夾回來，空清單也有一頁', () => {
        assert.equals('[5]|1|2', (({ items, page, pages }) => `${JSON.stringify(items)}|${page}|${pages}`)(pageOf([1, 2, 3, 4, 5], 9, 4)));
        assert.equals(1, pageOf([], 0, 4).pages);
    });

    suite.test('資料頁：子分頁、舊版頁鈕都至少 44 高；大畫面側欄六顆（資料、技能、關係、故事、送禮、更多）', () => {
        for (const [w, h] of [[780, 1688], [1080, 2400], [768, 1024]]) {
            const L = generalDetailLayout(w, h);
            const info = infoRects({ ...L, panel: tallRects(L).lifePanel });
            assert.isTrue(info.subs.every((r) => r.h >= 44) && !!info.old && info.old.h >= 44, `${w}×${h} 按鈕太矮`);
            assert.equals(6, heroRects(L).side.length);
            const body = info.body;
            assert.isTrue(!!info.old && body.y + body.h <= info.old.y, `${w}×${h} 內容區蓋到舊版頁鈕`);
            assert.isTrue(aptitudeHeight({ troops: 7, terrain: 5, weather: 6 }) <= body.h, `${w}×${h} 適性超出內容區`);
        }
    });

    suite.test('稱號等於名字就不再寫一次；真的稱號去掉括號', () => {
        const name = ctx({}).general.name;
        assert.equals('', buildHeroInfo(ctx({ title: `【${name}】` })).title);
        assert.equals('美髯公', buildHeroInfo(ctx({ title: '【美髯公】' })).title);
    });

    suite.test('直屏送禮、更多兩顆圓鈕不壓到下方內容格，手指點得到', () => {
        for (const [w, h] of [[375, 812], [390, 844], [430, 932], [768, 1024]]) {
            const L = generalDetailLayout(w, h);
            const R = tallRects(L);
            assert.isTrue(R.gift.y >= R.nth.y + R.nth.h && R.gift.y + R.gift.h <= R.more.y, `${w}×${h} 疊到`);
            assert.isTrue(R.more.y + R.more.h <= R.lifePanel.y, `${w}×${h} 壓到內容格`);
            assert.isTrue(Math.min(R.gift.h, R.more.h) * L.scale >= 44, `${w}×${h} 太小`);
        }
    });

    suite.test('翻譯申請檔（兩份合起來）和畫面備援文字同值，不多不少', () => {
        const files = ['PROG-2-12426.json', 'PROG-2-12473.json', 'PROG-2-12783.json', 'PROG-r52-career-ep-detail.json'].map((name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n-requests', name), 'utf8')) as { requests: Array<{ key: string; zhTW: string }> });
        const requests = new Map(files.flatMap((file) => file.requests).map((r) => [r.key, r.zhTW] as const));
        const ids = Object.keys(GENERAL_DETAIL_TEXT) as GeneralDetailTextId[];
        assert.equals(ids.length, requests.size, '鍵數不同');
        for (const id of ids) assert.equals(GENERAL_DETAIL_TEXT[id], requests.get(generalDetailTextKey(id)), `${id} 不同`);
    });

    for (const amount of [500, 25]) {
        suite.test(`能力頁五維數值 ${amount}：文字估寬不出欄、相鄰欄不重疊`, () => {
            const view = buildStats(ctx({ str: amount, lea: amount, int: amount, pol: amount, cha: amount, luk: 50 }));
            const values = view.stats.slice(0, 5).map((row) => row.value);
            if (amount === 500) assert.equals('500* 500* 500* 500* 500*', values.join(' '));
            else assert.isTrue(values.every((v) => v.length === 2 && v.indexOf('*') < 0), values.join(' '));
            for (const [w, h] of [[780, 1688], [1080, 2400], [768, 1024]]) {
                const cells = heroRects(generalDetailLayout(w, h), view.capNote !== '').stats;
                for (const labels of [['武', '統', '智', '政', '魅'], ['STR', 'LEA', 'INT', 'POL', 'CHA']]) {
                    const spans = heroStatTexts(cells, labels, values).map((text, i) => {
                        const labelW = estimateTextWidth(labels[i], 32);
                        const valueW = estimateTextWidth(values[i], 48);
                        // 同一行：標籤左緣到數字右緣；上下排：兩者置中取較寬
                        if (text.inline) return { left: text.label.x, right: text.value.x + valueW };
                        const half = Math.max(labelW, valueW) / 2;
                        return { left: cells[i].x + cells[i].w / 2 - half, right: cells[i].x + cells[i].w / 2 + half };
                    });
                    spans.forEach((span, i) => {
                        const cell = cells[i];
                        assert.isTrue(span.left >= cell.x - 0.5 && span.right <= cell.x + cell.w + 0.5, `${w}×${h} ${labels[i]}${values[i]} 出欄 ${JSON.stringify(span)} / ${JSON.stringify(cell)}`);
                        if (i > 0) assert.isTrue(spans[i - 1].right <= span.left + 0.5, `${w}×${h} 第 ${i - 1} 和 ${i} 欄重疊`);
                    });
                }
            }
        });
    }

    return suite;
}
