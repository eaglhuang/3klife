/**
 * AcademyAffix.test.ts — 學府詞綴雛型（輪替詞綴＋挑戰詞綴，feature flag 預設關閉，純函式）測試。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    ACADEMY_AFFIX_CONFIG,
    challengeRewardPercent,
    checkChallengeSelection,
    combineAffixEffects,
    courseTendencyOf,
    isAcademyAffixEnabled,
    parseAcademyAffixConfig,
    pickRotationAffix,
    resolveAcademyAffixes,
    rotationCandidates,
    type AcademyAffixConfig,
} from '../assets/scripts/core/systems/nurture/AcademyAffix';

const ACADEMIES = ['ACAD_YINGCHUAN', 'ACAD_YOUZHOU', 'ACAD_JIANGDONG', 'ACAD_LUOYANG', 'ACAD_LONGZHONG'];
const GRADES = ['S', 'A', 'B', 'C'];
const seedOf = (n: number): string => n.toString(16).padStart(64, '0');
const ON: AcademyAffixConfig = { ...ACADEMY_AFFIX_CONFIG, enabled: true };

function rawFiles(): { affix: Record<string, unknown>; pool: Record<string, unknown> } {
    const dir = path.join(__dirname, '..', 'assets', 'resources', 'data');
    return {
        affix: JSON.parse(fs.readFileSync(path.join(dir, 'academy-affixes.json'), 'utf8')),
        pool: JSON.parse(fs.readFileSync(path.join(dir, 'academy-affix-pools.json'), 'utf8')),
    };
}

export function createAcademyAffixSuite(): TestSuite {
    const suite = new TestSuite('AcademyAffix');

    suite.test('旗標預設關閉，resolve 回傳中性結果', () => {
        assert.isTrue(!isAcademyAffixEnabled(), '預設應關閉');
        const r = resolveAcademyAffixes({ prev: { academyId: 'ACAD_YINGCHUAN', grade: 'S' }, challengeIds: ['chl_frail'], seedHex: seedOf(1) });
        assert.isTrue(!r.enabled && r.rotationId === null && r.challengeIds.length === 0, '關閉時不套用任何詞綴');
        assert.equals(100, r.rewardPercent, '關閉時獎勵 100%');
        assert.equals(0, r.totals.injuryRatePct, '關閉時無效果');
    });

    suite.test('輪替詞綴淨點數為 0，挑戰詞綴淨點數 <= 0', () => {
        const rot = ACADEMY_AFFIX_CONFIG.affixes.filter((a) => a.kind === 'rotation');
        const chl = ACADEMY_AFFIX_CONFIG.affixes.filter((a) => a.kind === 'challenge');
        assert.isTrue(rot.length >= 10 && chl.length >= 5, '詞綴數量不足');
        for (const a of rot) assert.equals(0, a.netTenths, `${a.id} 輪替詞綴要淨 0`);
        for (const a of chl) assert.isTrue(a.netTenths <= 0, `${a.id} 挑戰詞綴不可淨有利`);
    });

    suite.test('新增 8 個輪替詞綴：存在、為輪替型、淨點數 0、皆已列入評級池', () => {
        const added = [
            'rot_gambler_luck', 'rot_spa_week', 'rot_careful_steps', 'rot_solo_week',
            'rot_aircon_heaven', 'rot_rollercoaster', 'rot_gossip_week', 'rot_quiet_mind',
        ];
        const byId = new Map(ACADEMY_AFFIX_CONFIG.affixes.map((a) => [a.id, a]));
        const pooled = new Set<string>(Object.values(ACADEMY_AFFIX_CONFIG.byGrade).flat());
        for (const id of added) {
            const a = byId.get(id);
            assert.isTrue(!!a, `${id} 應存在`);
            assert.equals('rotation', a!.kind, `${id} 應為輪替詞綴`);
            assert.equals(0, a!.netTenths, `${id} 輪替詞綴要淨 0`);
            assert.isTrue(pooled.has(id), `${id} 應列入評級池`);
        }
    });

    suite.test('每個學府×評級都有候選；B／C 池含冒險風格詞綴', () => {
        for (const ac of ACADEMIES) for (const g of GRADES) {
            assert.isTrue(rotationCandidates({ academyId: ac, grade: g }).length >= 3, `${ac}/${g} 候選不足`);
        }
        for (const g of ['B', 'C']) {
            const c = rotationCandidates({ academyId: 'ACAD_YINGCHUAN', grade: g });
            assert.isTrue(c.includes('rot_daredevil') || c.includes('rot_risk_taker'), `${g} 應有冒險詞綴`);
        }
    });

    suite.test('抽選確定性、避開上一屆詞綴、種子多時會出現多種結果', () => {
        const prev = { academyId: 'ACAD_YOUZHOU', grade: 'A' };
        assert.equals(pickRotationAffix(prev, seedOf(7), ON), pickRotationAffix(prev, seedOf(7), ON), '同種子同結果');
        const seen = new Set<string>();
        for (let i = 0; i < 60; i++) {
            const id = pickRotationAffix({ ...prev, prevAffixId: 'rot_iron_body' }, seedOf(i), ON);
            assert.isTrue(id !== 'rot_iron_body' && id !== null, '應避開上一屆詞綴');
            seen.add(id as string);
        }
        assert.isTrue(seen.size >= 3, '應出現至少 3 種詞綴');
    });

    suite.test('挑戰選擇檢查：未知、非挑戰、重複、超量、衝突', () => {
        assert.isTrue(checkChallengeSelection(['chl_scholar', 'chl_no_support']).ok, '合法組合');
        assert.equals('unknown', checkChallengeSelection(['nope']).reason);
        assert.equals('notChallenge', checkChallengeSelection(['rot_iron_body']).reason);
        assert.equals('duplicate', checkChallengeSelection(['chl_frail', 'chl_frail']).reason);
        assert.equals('tooMany', checkChallengeSelection(['chl_scholar', 'chl_frail', 'chl_no_support']).reason);
        assert.equals('conflict', checkChallengeSelection(['chl_scholar', 'chl_marathon']).reason);
        assert.equals('conflict', checkChallengeSelection(['chl_bad_luck', 'chl_frail']).reason);
    });

    suite.test('獎勵倍率：不利越多越高、無挑戰為 100、封頂', () => {
        assert.equals(100, challengeRewardPercent([]));
        assert.equals(160, challengeRewardPercent(['chl_frail']), '受傷 x2(-100)＋星 +1(+40)＝-60 → 160');
        assert.equals(140, challengeRewardPercent(['chl_no_support']));
        assert.equals(200, challengeRewardPercent(['chl_frail', 'chl_marathon']), '160+70 封頂 200');
        const capped = { ...ON, maxRewardPercent: 150 };
        assert.equals(150, challengeRewardPercent(['chl_frail'], capped), '應封頂');
    });

    suite.test('效果加總：目標展開、星數、支援卡', () => {
        const t = combineAffixEffects(['rot_strategy_focus', 'chl_scholar', 'chl_no_support']);
        assert.equals(10, t.courseGainPct.strategy, '策略 +30 -20');
        assert.equals(-50, t.courseGainPct.martial, '武藝 -30 -20');
        assert.equals(-20, t.courseGainPct.life, '生活 -20');
        assert.equals(30, t.fatigueGainPct);
        assert.equals(1, t.factorStarBonus);
        assert.isTrue(t.supportDisabled, '孤軍奮戰停用輔助卡');
    });

    suite.test('旗標開啟：整合 resolve（輪替＋挑戰＋重逢＋課程傾向）', () => {
        const r = resolveAcademyAffixes({
            prev: { academyId: 'ACAD_LUOYANG', grade: 'S', mentorId: 'GEN_ZHUGELIANG', factorColors: { blue: 1, red: 3, green: 2 } },
            challengeIds: ['chl_frail'], seedHex: seedOf(3),
        }, ON);
        assert.isTrue(r.enabled && r.rotationId !== null, '應抽到輪替詞綴');
        assert.equals('GEN_ZHUGELIANG', r.reunionMentorId, '師恩教官重逢');
        assert.equals('rest', r.courseTendency, '紅最多偏養生');
        assert.equals(160, r.rewardPercent);
        assert.isTrue(r.totals.injuryRatePct >= 100 - 30, '含體弱受傷率');
        const first = resolveAcademyAffixes({ seedHex: seedOf(3) }, ON);
        assert.isTrue(first.rotationId === null && first.reunionMentorId === null, '無前一屆不抽輪替');
        let threw = false;
        try { resolveAcademyAffixes({ challengeIds: ['chl_scholar', 'chl_marathon'], seedHex: seedOf(1) }, ON); } catch { threw = true; }
        assert.isTrue(threw, '衝突選擇應丟錯');
    });

    suite.test('課程傾向：平手依藍＞紅＞綠，全 0 為 null', () => {
        assert.equals('stats', courseTendencyOf({ blue: 2, red: 2, green: 2 }));
        assert.equals('tactics', courseTendencyOf({ green: 1 }));
        assert.equals(null, courseTendencyOf({}));
        assert.equals(null, courseTendencyOf(undefined));
    });

    suite.test('格式錯誤直接丟錯（點數不平衡、未知引用、衝突不對稱）', () => {
        const mutate = (fn: (a: Record<string, unknown>, p: Record<string, unknown>) => void): void => {
            const { affix, pool } = rawFiles();
            fn(affix, pool);
            let threw = false;
            try { parseAcademyAffixConfig(affix, pool); } catch { threw = true; }
            assert.isTrue(threw, '應丟錯');
        };
        const list = (a: Record<string, unknown>): Array<Record<string, any>> => a.affixes as Array<Record<string, any>>;
        mutate((a) => { list(a)[0].effects[0].value += 10; });
        mutate((a) => { list(a).find((x) => x.kind === 'challenge')!.effects.push({ type: 'factorStarBonus', target: 'all', value: 3 }); });
        mutate((_a, p) => { (p.byGrade as Record<string, string[]>).S.push('rot_nope'); });
        mutate((a) => { list(a).find((x) => x.id === 'chl_scholar')!.conflicts = []; });
        mutate((a) => { list(a)[1].id = list(a)[0].id; });
        const { affix, pool } = rawFiles();
        assert.equals(false, parseAcademyAffixConfig(affix, pool).enabled, '原始檔旗標為 false');
    });

    suite.test('ACADAFFIX 語系檔四語系鍵值完整，en 不含中日文字元', () => {
        const keys: string[] = [];
        for (const a of ACADEMY_AFFIX_CONFIG.affixes) keys.push(a.nameKey, a.descKey);
        const cjk = /[぀-ヿ㐀-鿿]/;
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const file = path.join(__dirname, '..', 'assets', 'resources', 'i18n', 'parts', `ACADAFFIX.${loc}.json`);
            const table = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
            for (const k of keys) {
                assert.isTrue(typeof table[k] === 'string' && table[k].length > 0, `${loc} 缺鍵 ${k}`);
                if (loc === 'en') assert.isTrue(!cjk.test(table[k]), `en 不應含中日文字元：${k}`);
            }
            assert.equals(keys.length, Object.keys(table).length, `${loc} 鍵數應與詞綴表相同`);
        }
    });

    return suite;
}
