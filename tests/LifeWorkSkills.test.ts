/**
 * LifeWorkSkills — 打工特技：技能 Lv2 推算解鎖（不存檔）、工錢／渡口／府庫糧／軍糧佳餚／布類送禮、季報提示
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { rollLifeWork, type LifeWorker } from '../assets/scripts/core/life/work/LifeWork';
import { seasonWorkLineOf, type SeasonWorkLine } from '../assets/scripts/core/life/work/GeneralShift';
import { applyTeamWorkSkills, dishLuck, hasWorkSkill, renewGiftBonus, WORK_SKILLS } from '../assets/scripts/core/life/work/WorkSkills';
import { seasonWorkReportLines } from '../assets/scripts/core/life/work/SeasonWorkReport';
import { parseSeasonPayrollConfig } from '../assets/scripts/core/economy/SeasonPayrollRule';
import type { LifeWorksLedger } from '../assets/scripts/core/life/LifeWorks';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import payrollJson from '../assets/resources/data/season-payroll.provisional.json';

const lv = (table: Record<string, number>) => (skillId: string): number => table[skillId] ?? 0;
const who = (table: Record<string, number>): LifeWorker => ({ generalId: 'nobody', personality: 'Loyal', levelOf: lv(table) });
const lineOf = (id: string, table: Record<string, number>): SeasonWorkLine =>
    seasonWorkLineOf(id, { away: 'none', quarrel: false, age: 30, levelOf: lv(table) })!;
const tr = (_k: string, zh: string, ...args: string[]): string => zh.replace(/\{(\d+)\}/g, (_m, i) => args[Number(i)] ?? '');

export function createLifeWorkSkillsSuite(): TestSuite {
    const suite = new TestSuite('LifeWorkSkills (打工特技)');

    suite.test('Lv2 才解鎖，由等級推算', () => {
        assert.isFalse(hasWorkSkill('abacus', lv({ trading: 1 })));
        assert.isTrue(hasWorkSkill('abacus', lv({ trading: 2 })));
    });

    suite.test('親派：打鐵、雜貨 +4，渡口不搞砸，沒解鎖照舊', () => {
        const gold = (venue: string, table: Record<string, number>) => rollLifeWork(venue, who(table), () => 0.5, undefined, 'ok')!.gold;
        assert.equals(gold('mkt_smithy', {}) + 4, gold('mkt_smithy', { smithing: 2 }));
        assert.equals(gold('mkt_grocery', {}) + 4, gold('mkt_grocery', { trading: 2 }));
        assert.equals('flop', rollLifeWork('out_ferry', who({}), () => 0, undefined, 'flop')!.grade);
        assert.equals('ok', rollLifeWork('out_ferry', who({ ferrying: 2 }), () => 0, undefined, 'flop')!.grade);
    });

    suite.test('自動上班：打鐵 +4；說書讓同店 +2（在外的不算）', () => {
        assert.equals(20, lineOf('dian-wei', { smithing: 2 }).gold);
        assert.equals(16, lineOf('dian-wei', {}).gold);
        const lines: SeasonWorkLine[] = [
            { generalId: 't', jobId: 'story', gold: 16, exp: { storytelling: 2 }, note: 'full', skills: ['rapt_audience'] },
            { generalId: 'u', jobId: 'tea', gold: 16, exp: {}, note: 'full' },
            { generalId: 'v', jobId: 'guard', gold: 16, exp: {}, note: 'full' },
            { generalId: 'w', jobId: 'tea', gold: 0, exp: {}, note: 'away' },
        ];
        assert.equals('18,18,16,0', applyTeamWorkSkills(lines).map((l) => l.gold).join(','));
    });

    suite.test('軍糧佳餚約四分之一且可重現；布類作品送禮 +2', () => {
        let hit = 0;
        for (let s = 0; s < 400; s++) if (dishLuck('zhang-fei', s)) hit++;
        assert.isTrue(hit > 70 && hit < 130, String(hit));
        assert.equals(2, renewGiftBonus([{ generalId: 'a', skillId: 'weaving', lv: 2 }]));
        assert.equals(0, renewGiftBonus([{ generalId: 'a', skillId: 'weaving', lv: 1 }]));
    });

    suite.test('換季：屯田解鎖的人讓府庫糧多 5，季報列出特技', async () => {
        const run = async (farming: number) => {
            const s = new GameSession();
            s.setRosterStore(new InMemoryRosterStore([{ id: 'sima-yi', name: '司馬懿', generalRank: 0, age: 30 } as unknown as GeneralConfig]));
            const book = s.lifeSkills;
            book.level = (_id: string, skillId: string) => (skillId === 'farming' ? farming : 0);
            const report = (await s.settleSeasonPayroll(parseSeasonPayrollConfig(payrollJson)!))!;
            return report;
        };
        const off = await run(0);
        const on = await run(2);
        assert.equals(off.foodLeft + 5, on.foodLeft);
        const text = seasonWorkReportLines(on.work, on.season, () => '司馬懿', tr).join('\n');
        assert.isTrue(text.includes('豐年手'), text);
    });

    suite.test('巧手翻新：同一收禮人每季只加一次，上一季的紀錄不擋', async () => {
        const s = new GameSession();
        s.setRosterStore(new InMemoryRosterStore([
            { id: 'sima-yi', name: '司馬懿' } as unknown as GeneralConfig,
            { id: 'zhang-fei', name: '張飛' } as unknown as GeneralConfig,
        ]));
        const works = (s as unknown as { _lifeWorks: LifeWorksLedger })._lifeWorks;
        const gift = async (to: string, makerLv: number): Promise<number> => {
            // 每次當成新的一季額度（本測試只看翻新加成，不看每季好感上限）
            (s as unknown as { _friendshipSeason: { season: number; net: Record<string, number> } })._friendshipSeason = { season: 0, net: {} };
            const w = works.addPracticeWork({ recipeId: 'r_cloth', name: '布', score: 50, generalId: 'da-qiao', skillId: 'weaving', lv: makerLv, familyName: '', year: 1, season: 1 })!;
            return (await s.giftLifeWork(to, w.uid))!.delta;
        };
        s.lordBondRecord('sima-yi', { kind: 'gift', result: 'success', season: 99, atSec: 1 });
        const plain = await gift('sima-yi', 1);
        assert.equals(plain + 2, await gift('sima-yi', 2));
        assert.equals(plain, await gift('sima-yi', 2));
        const other = await gift('zhang-fei', 1);
        assert.equals(other + 2, await gift('zhang-fei', 2));
    });

    suite.test('沒接上的 5 招不出現在招式清單與季報', () => {
        const unwired = ['對症下藥', '熟客滿座', '良馬相隨', '桃李盈門', '巡夜耳'];
        const all: SeasonWorkLine = {
            generalId: 'a', jobId: 'clinic', gold: 16, note: 'full',
            exp: { decoction: 2, tea_roast: 1, horse_care: 1, poetry: 1, archery: 1 },
            skills: Object.keys(WORK_SKILLS) as (keyof typeof WORK_SKILLS)[],
        };
        const text = seasonWorkReportLines([all], 1, () => '某', tr).join('\n') + JSON.stringify(WORK_SKILLS);
        for (const name of unwired) assert.isFalse(text.includes(name), name);
        // 五招的技能全到 Lv5，換季也不會發動任何招
        const levels = lv({ decoction: 5, tea_roast: 5, horse_care: 5, poetry: 5, archery: 5 });
        for (const id of ['liu-bei', 'ma-teng', 'zhang-fei', 'zhang-lu', 'tao-qian']) {
            assert.equals(undefined, seasonWorkLineOf(id, { away: 'none', quarrel: false, age: 30, levelOf: levels })!.skills, id);
        }
    });

    return suite;
}
