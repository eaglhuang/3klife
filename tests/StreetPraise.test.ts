/**
 * StreetPraise.test.ts — 武將街頭讚嘆台詞（PROG-2-10373）
 *
 * 鎖住：資料格數完整（5 技能 × 4 個性 × 2 性別 × 2 句）、玩家可見文字不含禁詞、女將不自稱「某」、
 * 觸發條件（作品或 Lv3+）、稀有作品用第二句、全域冷卻、同武將冷卻、不連講、每季上限 3、換季歸零、快取鍵格式。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    createStreetPraiseState, decideStreetPraise, isStreetPraiseEligible, streetPraiseContextFields, streetPraiseLineKey,
    type StreetPraiseData, type StreetPraiseInput,
} from '../assets/scripts/core/dialogue/StreetPraise';
import { StreetPraiseHost, type StreetPraiseCandidate } from '../assets/scripts/ui/life/StreetPraiseHost';

const DATA_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'street-praise-lines.json');
const DATA = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8')) as StreetPraiseData;
const BANNED = ['AI', '系統', '血統', '遺傳'];
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
/** 四語系主檔：台詞是 i18n key，內容檢查要看實際文字 */
const STRINGS: Record<string, Record<string, string>> = {};
for (const loc of LOCALES) {
    STRINGS[loc] = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'i18n', `${loc}.json`), 'utf8'));
}

const BASE: StreetPraiseInput = { generalId: 'G1', personality: 'Brave', gender: 'male', skillId: 'spear_drill', skillLevel: 3 };
const WORK = (rarity: 'common' | 'rare'): StreetPraiseInput['work'] => ({ workId: 'W-1', rarity });

export function createStreetPraiseSuite(): TestSuite {
    const suite = new TestSuite('StreetPraise (武將街頭讚嘆台詞 PROG-2-10373)');

    suite.test('資料格數完整：5 技能 × 4 個性 × 2 性別，每格兩句', () => {
        const skills = Object.keys(DATA.skills);
        assert.equals(5, skills.length);
        let cells = 0;
        for (const s of skills) for (const p of DATA.personalities) for (const g of DATA.genders) {
            const pair = DATA.lines[streetPraiseLineKey(s, p, g)];
            assert.isTrue(Array.isArray(pair) && pair.length === 2, `缺格或句數錯：${s}/${p}/${g}`);
            cells += 1;
        }
        assert.equals(40, cells);
        assert.equals(40, Object.keys(DATA.lines).length);
    });

    suite.test('每格台詞 key 在四語系都有文字（不留 key 本身）', () => {
        for (const [key, pair] of Object.entries(DATA.lines)) {
            for (const lineKey of pair) {
                for (const loc of LOCALES) {
                    const text = STRINGS[loc][lineKey];
                    assert.isTrue(typeof text === 'string' && text.trim().length > 0, `${loc} 缺少 ${lineKey}（${key}）`);
                }
            }
        }
    });

    suite.test('玩家可見文字不含禁詞（AI／系統／血統／遺傳）', () => {
        for (const [key, pair] of Object.entries(DATA.lines)) {
            for (const lineKey of pair) {
                for (const loc of LOCALES) {
                    const text = STRINGS[loc][lineKey];
                    for (const word of BANNED) assert.isFalse(text.includes(word), `${key} ${loc} 含禁詞「${word}」：${text}`);
                }
            }
        }
    });

    suite.test('女將台詞不自稱「某」', () => {
        for (const [key, pair] of Object.entries(DATA.lines)) {
            if (!key.endsWith('|female')) continue;
            for (const lineKey of pair) {
                const text = STRINGS['zh-TW'][lineKey];
                assert.isFalse(text.includes('某'), `${key} 自稱「某」：${text}`);
            }
        }
    });

    suite.test('觸發條件：無作品且 Lv2 不講；Lv3 或有作品才講', () => {
        assert.isFalse(isStreetPraiseEligible({ skillLevel: 2 }, DATA));
        assert.isTrue(isStreetPraiseEligible({ skillLevel: 3 }, DATA));
        assert.isTrue(isStreetPraiseEligible({ skillLevel: 1, work: WORK('common') }, DATA));
    });

    suite.test('不符合觸發時回 not_eligible；未知技能回 unknown_skill', () => {
        const low = decideStreetPraise({ ...BASE, skillLevel: 2 }, createStreetPraiseState(), DATA, 1, 0);
        assert.isFalse(low.ok);
        const unknown = decideStreetPraise({ ...BASE, skillId: 'nope' }, createStreetPraiseState(), DATA, 1, 0);
        assert.isFalse(unknown.ok);
        if (!unknown.ok) assert.equals('unknown_skill', unknown.reason);
    });

    suite.test('普通作品用第一句，稀有以上作品用第二句', () => {
        const pair = DATA.lines[streetPraiseLineKey('spear_drill', 'Brave', 'male')] as string[];
        const common = decideStreetPraise({ ...BASE, work: WORK('common') }, createStreetPraiseState(), DATA, 1, 0);
        const rare = decideStreetPraise({ ...BASE, work: WORK('rare') }, createStreetPraiseState(), DATA, 1, 0);
        assert.isTrue(common.ok && rare.ok);
        if (common.ok && rare.ok) {
            assert.equals(pair[0], common.textKey);
            assert.equals(pair[1], rare.textKey);
            assert.equals(0, common.lineVariant);
            assert.equals(1, rare.lineVariant);
        }
    });

    suite.test('全域冷卻：冷卻內不講，過了冷卻可再講', () => {
        const first = decideStreetPraise(BASE, createStreetPraiseState(), DATA, 1, 1_000_000);
        assert.isTrue(first.ok);
        if (!first.ok) return;
        const tooSoon = decideStreetPraise({ ...BASE, generalId: 'G2' }, first.nextState, DATA, 1, 1_000_000 + DATA.cooldownMs - 1);
        assert.isFalse(tooSoon.ok);
        if (!tooSoon.ok) assert.equals('global_cooldown', tooSoon.reason);
        const later = decideStreetPraise({ ...BASE, generalId: 'G2' }, first.nextState, DATA, 1, 1_000_000 + DATA.cooldownMs);
        assert.isTrue(later.ok);
    });

    suite.test('不連講：上一位說話的武將不能立刻再講，中間隔一位就可以', () => {
        const first = decideStreetPraise(BASE, createStreetPraiseState(), DATA, 1, 0);
        assert.isTrue(first.ok);
        if (!first.ok) return;
        const same = decideStreetPraise(BASE, first.nextState, DATA, 1, DATA.cooldownMs + 1);
        assert.isFalse(same.ok);
        if (!same.ok) assert.equals('same_as_last_speaker', same.reason);
        const other = decideStreetPraise({ ...BASE, generalId: 'G2' }, first.nextState, DATA, 1, DATA.cooldownMs + 1);
        assert.isTrue(other.ok);
        if (!other.ok) return;
        // G1 此時已不是上一位，但仍在同武將冷卻內
        const back = decideStreetPraise(BASE, other.nextState, DATA, 1, 2 * DATA.cooldownMs + 2);
        assert.isFalse(back.ok);
        if (!back.ok) assert.equals('general_cooldown', back.reason);
    });

    suite.test('每季上限 3 次；換季歸零', () => {
        let state = createStreetPraiseState();
        let now = 0;
        const ids = ['G1', 'G2', 'G3'];
        for (let i = 0; i < 3; i++) {
            const d = decideStreetPraise({ ...BASE, generalId: ids[i] }, state, DATA, 1, now);
            assert.isTrue(d.ok, `第 ${i + 1} 次應可講`);
            if (!d.ok) return;
            state = d.nextState;
            now += DATA.cooldownMs + 1;
        }
        const capped = decideStreetPraise({ ...BASE, generalId: 'G4' }, state, DATA, 1, now);
        assert.isFalse(capped.ok);
        if (!capped.ok) assert.equals('season_cap', capped.reason);
        const nextSeason = decideStreetPraise({ ...BASE, generalId: 'G4' }, state, DATA, 2, now);
        assert.isTrue(nextSeason.ok);
    });

    suite.test('同一句不連續重複（有第二句時避開上一句）', () => {
        const pair = DATA.lines[streetPraiseLineKey('spear_drill', 'Brave', 'male')] as string[];
        const state = { ...createStreetPraiseState(1), lastLine: pair[0], lastSpeakerId: null };
        const d = decideStreetPraise(BASE, state, DATA, 1, 0);
        assert.isTrue(d.ok);
        if (d.ok) assert.notEquals(pair[0], d.textKey);
    });

    suite.test('快取鍵：沿用 | 串接格式，帶武將、技能、個性、性別、稀有度與作品', () => {
        const d = decideStreetPraise({ ...BASE, work: WORK('rare') }, createStreetPraiseState(), DATA, 1, 0);
        assert.isTrue(d.ok);
        if (!d.ok) return;
        const parts = d.cacheKey.split('|');
        assert.equals('street_praise', parts[0]);
        assert.equals('G1', parts[1]);
        assert.equals('spear_drill', parts[2]);
        assert.equals('Brave', parts[3]);
        assert.equals('male', parts[4]);
        assert.equals('rare', parts[5]);
        assert.equals('W-1', parts[6]);
    });

    suite.test('決策是純函式：不改傳入的 state', () => {
        const state = createStreetPraiseState(1);
        const before = JSON.stringify(state);
        decideStreetPraise(BASE, state, DATA, 1, 0);
        assert.equals(before, JSON.stringify(state));
    });

    suite.test('台詞擴充欄位帶 lifeSkills 與作品稀有度', () => {
        const f = streetPraiseContextFields({ ...BASE, work: WORK('rare') });
        assert.equals('spear_drill', f.lifeSkills[0]);
        assert.equals('rare', f.workRarity as string);
        assert.equals(null, streetPraiseContextFields(BASE).workRarity);
    });

    suite.test('主機：依候選順序挑第一位可講的；冷卻中全部講不了回 null', () => {
        const host = new StreetPraiseHost(DATA);
        const cands: StreetPraiseCandidate[] = [
            { generalId: 'G1', personality: 'Brave', gender: 'male' },
            { generalId: 'G2', personality: 'Wise', gender: 'female' },
        ];
        const opp = { skillId: 'spear_drill', skillLevel: 3 };
        const first = host.tryPraiseAny(cands, opp, 1, 0);
        assert.isTrue(first !== null);
        if (first) assert.equals('G1', first.speakerId);
        assert.isTrue(host.tryPraiseAny(cands, opp, 1, 1) === null, '全域冷卻內不應有人講');
        const next = host.tryPraiseAny(cands, opp, 1, DATA.cooldownMs);
        assert.isTrue(next !== null);
        // G1 是上一位說話的人，所以輪到 G2
        if (next) assert.equals('G2', next.speakerId);
    });

    suite.test('主機：每季上限與換季歸零由主機狀態接住；被拒絕的嘗試不改狀態', () => {
        const host = new StreetPraiseHost(DATA);
        const opp = { skillId: 'archery', skillLevel: 5 };
        let now = 0;
        for (let i = 0; i < DATA.seasonCap; i++) {
            const hit = host.tryPraiseAny([{ generalId: `P${i}`, personality: 'Playful', gender: 'female' }], opp, 7, now);
            assert.isTrue(hit !== null, `第 ${i + 1} 次應可講`);
            now += DATA.cooldownMs + 1;
        }
        const before = JSON.stringify(host.snapshot());
        const capped = host.tryPraiseAny([{ generalId: 'PX', personality: 'Playful', gender: 'female' }], opp, 7, now);
        assert.isTrue(capped === null, '每季上限到了不應再講');
        assert.equals(before, JSON.stringify(host.snapshot()));
        const nextSeason = host.tryPraiseAny([{ generalId: 'PX', personality: 'Playful', gender: 'female' }], opp, 8, now);
        assert.isTrue(nextSeason !== null, '換季後應歸零');
    });

    suite.test('主機：找不到台詞格（技能不在表內）回 null 且不寫入狀態', () => {
        const host = new StreetPraiseHost(DATA);
        const before = JSON.stringify(host.snapshot());
        const hit = host.tryPraiseAny([{ generalId: 'G1', personality: 'Brave', gender: 'male' }], { skillId: 'nope', skillLevel: 9 }, 1, 0);
        assert.isTrue(hit === null);
        assert.equals(before, JSON.stringify(host.snapshot()));
    });

    return suite;
}
