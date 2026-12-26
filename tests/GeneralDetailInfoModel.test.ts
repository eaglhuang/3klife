/**
 * GeneralDetailInfoModel.test.ts — 武將「資料」頁的身分與生涯內容（PROG-2-12783）
 *
 * Unity 對照：對 Presenter 寫 EditMode 測試，不開場景。
 */
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { buildAptitudeInfoView, buildCareerView, buildIdentityRows, buildLineageInfoView, infoTextOf, loyaltyTagOf } from '../assets/scripts/ui/general-detail/GeneralDetailInfoModel';
import { assert, TestSuite } from './TestRunner';
import { loyaltyGaugeOf } from '../assets/scripts/core/systems/LoyaltyGauge';

const t = infoTextOf();
const cfg = (extra: Record<string, unknown> = {}) => ({ id: 'guan-yu', name: '關羽', ...extra } as unknown as GeneralConfig);
const hasUndefined = (values: string[]) => values.some((v) => v.includes('undefined') || v.includes('null'));

export function createGeneralDetailInfoSuite(): TestSuite {
    const suite = new TestSuite('GeneralDetailInfo（武將資料頁 身分／生涯 PROG-2-12783）');

    suite.test('身分：查不到的項目整列不顯示，不露未知與內部代碼', () => {
        const rows = buildIdentityRows(cfg(), t);
        assert.equals('姓名 官職', rows.map((r) => r.label).join(' '));
        assert.equals('姓名', rows[0].label);
        assert.equals('關羽', rows[0].value);
        assert.isTrue(!rows.some((r) => r.value === '未知' || r.value.includes('guan-yu')), '不可露未知或內部編號');
        assert.isTrue(!hasUndefined(rows.map((r) => r.value)), '不可有 undefined');
    });

    suite.test('身分：稱號只是自己的名字或沒填，官職寫未任官；真的稱號照舊', () => {
        const office = (title?: string) => buildIdentityRows(cfg({ title }), t).find((r) => r.label === '官職')?.value;
        assert.equals('未任官', office('【關羽】'));
        assert.equals('未任官', office());
        assert.equals('【美髯公】', office('【美髯公】'));
    });

    suite.test('忠誠：名冊武將多一列，偏低上色；轉蛋武將寫鎖定；看別人不列', () => {
        const row = (state?: { loyalty: number; isGachaHero: boolean }) => buildIdentityRows(cfg(), t, loyaltyGaugeOf(state)).find((r) => r.label === '忠誠');
        assert.equals('80／100', row({ loyalty: 80, isGachaHero: false })?.value);
        assert.equals(undefined, row({ loyalty: 80, isGachaHero: false })?.tint);
        assert.isTrue(row({ loyalty: 45, isGachaHero: false })?.tint !== row({ loyalty: 20, isGachaHero: false })?.tint);
        assert.equals('100　鎖定', row({ loyalty: 0, isGachaHero: true })?.value);
        assert.isTrue(!buildIdentityRows(cfg(), t).some((r) => r.label === '忠誠'));
    });

    suite.test('忠誠小籤：低於 50 才出現，沒有紀錄的（50）不掛', () => {
        const tag = (loyalty: number, isGachaHero = false) => loyaltyTagOf(loyaltyGaugeOf({ loyalty, isGachaHero }), t)?.text ?? null;
        assert.equals('忠誠 49', tag(49));
        assert.equals(null, tag(50));
        assert.equals(null, loyaltyTagOf(loyaltyGaugeOf(undefined), t));
        assert.equals(null, tag(10, true));
        assert.equals(null, loyaltyTagOf(undefined, t));
    });

    suite.test('生涯：沒打過仗不評退役等級，打過才有', () => {
        assert.equals('未知', buildCareerView(null, t, 'S1').retireLine);
        assert.equals('N', buildCareerView({ wins: 1, losses: 0 }, t, 'S1').retireLine);
    });

    suite.test('身分：陣營代碼顯示中文，模板與來源不列出', () => {
        const rows = buildIdentityRows(cfg({ faction: 'wei', templateId: 'GEN_WEI_CAO_CAO', source: '資料中心 master build' }), t);
        assert.equals('魏', rows.find((r) => r.label === '陣營')?.value);
        assert.isTrue(!rows.some((r) => r.value.includes('GEN_') || r.value.includes('master build')), '不可露模板代碼或來源');
    });

    suite.test('身分：年齡有值時顯示「N 歲」', () => {
        const rows = buildIdentityRows(cfg({ age: 42.7 }), t);
        assert.equals('42 歲', rows.find((r) => r.label === '年齡')?.value);
    });

    suite.test('身分：翻譯查得到時用翻譯，查不到用備援', () => {
        const lookup = (key: string) => (key === 'ui.general.ux.id_title' ? 'Title' : key);
        const rows = buildIdentityRows(cfg({ title: '亞聖' }), infoTextOf(lookup));
        assert.equals('Title', rows[1].label);
        assert.equals('亞聖', rows[1].value);
        assert.equals('陣營', buildIdentityRows(cfg({ faction: 'shu' }), infoTextOf(lookup)).find((r) => r.label === '陣營')?.label);
    });

    suite.test('生涯：沒有出征紀錄整頁顯示尚未出征、勝率 —', () => {
        const view = buildCareerView(null, t, 'S1');
        assert.isTrue(!view.hasRecord);
        assert.equals('尚未出征', view.careerLine);
        assert.equals('勝率 —', view.winRateText);
        assert.equals('尚未達成', view.milestonesLine);
        assert.equals('尚未出征', view.seasonLine);
    });

    suite.test('生涯：勝率與數字；千分位', () => {
        const view = buildCareerView({ wins: 3, losses: 1, kills: 1200, totalDamage: 15234 }, t, undefined);
        assert.isTrue(view.hasRecord);
        assert.equals(75, view.winRate);
        assert.equals('勝率 75%', view.winRateText);
        assert.equals('3 勝 1 敗 斬 1200 人', view.careerLine);
        assert.equals('15,234', view.stats.find((r) => r.label === '傷害總量')?.value);
        assert.equals('未知', view.seasonLine);
    });

    suite.test('生涯：本季只認目前賽季；上一季殘留不算', () => {
        const old = buildCareerView({ wins: 1, losses: 0, season: { seasonId: 'S0', wins: 1, losses: 0, kills: 2 } as never }, t, 'S1');
        assert.equals('尚未出征', old.seasonLine);
        const now = buildCareerView({ wins: 1, losses: 0, season: { seasonId: 'S1', wins: 2, losses: 1, kills: 5 } as never }, t, 'S1');
        assert.equals('2 勝 1 敗 斬 5 人', now.seasonLine);
    });

    suite.test('生涯：里程碑與退役評價有值就列出', () => {
        const view = buildCareerView({ wins: 1, losses: 0, milestones: ['m_first_win'] }, t, 'S1');
        assert.isTrue(view.milestonesLine !== '尚未達成');
        assert.isTrue(!hasUndefined([view.milestonesLine, view.retireLine]));
    });

    suite.test('適性：兵種只列資料有的，地形、天氣固定列出，缺的顯示未知', () => {
        const view = buildAptitudeInfoView(cfg({
            troopAptitude: { CAVALRY: 'A', INFANTRY: 'B' },
            terrainAptitude: { PLAIN: 'A' },
            weatherAptitude: { FOG: 'A' },
        }), t);
        assert.equals(JSON.stringify(['騎兵', '步兵']), JSON.stringify(view.troops.map((r) => r.label)));
        assert.equals(JSON.stringify(['A', 'B']), JSON.stringify(view.troops.map((r) => r.value)));
        assert.equals(5, view.terrain.length);
        assert.equals('A', view.terrain[0].value);
        assert.equals('未知', view.terrain[1].value);
        assert.equals(6, view.weather.length);
        assert.equals('霧', view.weather[2].label);
        assert.equals('A', view.weather[2].value);
        assert.isTrue(!hasUndefined([...view.troops, ...view.terrain, ...view.weather].map((r) => r.value)));
    });

    suite.test('適性：沒有兵種資料時放一列未知；等級不是 S～D 就當未知', () => {
        const empty = buildAptitudeInfoView(cfg(), t);
        assert.equals(JSON.stringify([{ label: '未知', value: '未知' }]), JSON.stringify(empty.troops));
        assert.equals('未知', empty.preferred.value);
        assert.equals('未知', empty.preferredBonus.value);
        const odd = buildAptitudeInfoView(cfg({ troopAptitude: { CAVALRY: 'S+' } }), t);
        assert.equals('未知', odd.troops[0].value);
    });

    suite.test('適性：偏好地形與加成，河視為水域，加成四捨五入成百分比', () => {
        const view = buildAptitudeInfoView(cfg({ preferredTerrain: 'river', terrainDefenseBonus: 0.15 }), t);
        assert.equals('水域', view.preferred.value);
        assert.equals('+15%', view.preferredBonus.value);
        assert.equals('0%', buildAptitudeInfoView(cfg({ terrainDefenseBonus: 0 }), t).preferredBonus.value);
    });

    suite.test('血統：EP、血統 ID、父母、覺醒；血統 ID 空值用備援，不露出 undefined', () => {
        const view = buildLineageInfoView(cfg({ ep: 92, epRating: 'S+', bloodlineId: 'BL_WEI_BAQUAN', parentsSummary: '父：曹嵩', awakeningTitle: '挾天子令諸侯' }), t);
        assert.equals('S+（92）', view.facts[0].value);
        assert.equals('父：曹嵩', view.facts[2].value);
        assert.equals('挾天子令諸侯', view.facts[3].value);
        const empty = buildLineageInfoView(cfg({ bloodlineId: undefined }), t);
        assert.equals('尚未判定', empty.facts[0].value);
        assert.equals('未定名血脈', empty.facts[1].value);
        assert.equals('尚未覺醒', empty.facts[3].value);
        assert.isTrue(!hasUndefined([...view.facts, ...empty.facts].map((r) => r.value)));
    });

    suite.test('血統：五基因列出名稱、類型與星數；未發現的基因不露內容', () => {
        const view = buildLineageInfoView(cfg({
            genes: [
                { id: 'gene_strategy', displayName: '權謀', type: '謀略', level: 4 },
                { id: 'gene_x', displayName: '隱藏', isLocked: true },
            ],
        }), t);
        assert.equals('權謀', view.genes[0].label);
        assert.equals('謀略 ★4', view.genes[0].value);
        assert.equals('尚未發現', view.genes[1].value);
        assert.equals('未知', buildLineageInfoView(cfg(), t).genes[0].label);
    });

    return suite;
}
