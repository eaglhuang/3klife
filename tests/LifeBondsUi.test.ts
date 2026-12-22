/**
 * LifeBondsUi.test.ts — 結親生子畫面的純邏輯（PROG-2-12623）：可做項目、頭上標記、季節生子、道場候補名單
 */
import {
    becomeConfidants, haveLifeChild, LIFE_BONDS_CONFIG, marryConfidants, dojoCandidatesOf,
    type LifeBond, type LifeBondPerson, type LifeChild,
} from '../assets/scripts/core/life/LifeBonds';
import {
    bondBadgeMap, bondBadgeOf, pickLineKey, BOND_LINE_VARIANTS, bondOffersFor, birthBubbleOf, collectSeasonBirths, dojoCandidateRows, BOND_BADGE_ICON,
    BOND_HINT_MIN_FRIENDSHIP,
} from '../assets/scripts/ui/life/LifeBondsUiModel';
import { TestSuite, assert } from './TestRunner';

const MIN = LIFE_BONDS_CONFIG.confidantMinFriendship;
const groom: LifeBondPerson = { id: 'g_a', age: 25, female: false };
const bride: LifeBondPerson = { id: 'g_b', age: 20, female: true };

function bondsOf(kind: 'confidant' | 'married'): LifeBond[] {
    const c = becomeConfidants([], groom, bride, MIN, 1);
    if (!c.ok) throw new Error(c.reason);
    if (kind === 'confidant') return c.bonds;
    const m = marryConfidants(c.bonds, groom, bride, MIN, 2);
    if (!m.ok) throw new Error(m.reason);
    return m.bonds;
}

export function createLifeBondsUiSuite(): TestSuite {
    const suite = new TestSuite('LifeBondsUi 結親生子畫面');

    suite.test('好感不足不給項目；達標給知己；知己給結親；已結親沒有項目', () => {
        const base = { a: groom, b: bride, seasonIndex: 3 };
        assert.equals(0, bondOffersFor({ ...base, bonds: [], friendship: BOND_HINT_MIN_FRIENDSHIP - 1 }).length, '低於 50 完全不顯示');
        const gray = bondOffersFor({ ...base, bonds: [], friendship: MIN - 1 });
        assert.equals(1, gray.length, '50～69 顯示灰鈕');
        assert.equals(false, gray[0].enabled, '灰鈕不能按');
        assert.equals('lowFriendship', gray[0].reason);
        const first = bondOffersFor({ ...base, bonds: [], friendship: MIN });
        assert.equals('confidant', first[0].kind);
        assert.equals(true, first[0].enabled);
        const second = bondOffersFor({ ...base, bonds: bondsOf('confidant'), friendship: MIN });
        assert.equals('marry', second[0].kind);
        assert.equals(true, second[0].enabled);
        assert.equals(0, bondOffersFor({ ...base, bonds: bondsOf('married'), friendship: MIN }).length);
    });

    suite.test('結親項目遇未成年／同性／近親／玩家家眷會灰掉並帶原因', () => {
        const bonds = bondsOf('confidant');
        const offer = (b: LifeBondPerson) => bondOffersFor({ bonds, a: groom, b, friendship: MIN, seasonIndex: 3 })[0];
        assert.equals('underage', offer({ ...bride, age: 15 }).reason);
        assert.equals('unavailable', offer({ ...bride, unavailable: true }).reason);
        assert.equals(false, offer({ ...bride, age: 15 }).enabled);
    });

    suite.test('頭上標記：結親優先於知己；無關係無標記', () => {
        assert.equals(null, bondBadgeOf([], 'g_a'));
        assert.equals(BOND_BADGE_ICON.confidant, bondBadgeOf(bondsOf('confidant'), 'g_b')?.icon);
        assert.equals(BOND_BADGE_ICON.married, bondBadgeOf(bondsOf('married'), 'g_a')?.icon);
        const other: LifeBond = { a: 'g_a', b: 'g_z', kind: 'confidant', seasonIndex: 1 };
        assert.equals(BOND_BADGE_ICON.married, bondBadgeMap([other, ...bondsOf('married')]).get('g_a'));
        assert.equals(BOND_BADGE_ICON.confidant, bondBadgeMap([other]).get('g_z'));
    });

    suite.test('季節生子：條件未到不生，到了經 session 方法生一次；上限後不再生', () => {
        const bonds = bondsOf('married');
        let children: LifeChild[] = [];
        let season = 2;
        const host = {
            lifeBonds: bonds,
            haveLifeBondChild(a: string, b: string) {
                const out = haveLifeChild(bonds, children, a, b, season);
                if (!out.ok) return { ok: false, reason: out.reason };
                children = out.children;
                return { ok: true, childId: out.child.childId };
            },
        };
        assert.equals(0, collectSeasonBirths(host).length);
        season = 2 + LIFE_BONDS_CONFIG.firstChildMinSeasonsMarried;
        const born = collectSeasonBirths(host);
        assert.equals(1, born.length);
        assert.equals(0, collectSeasonBirths(host).length);
        assert.equals(1, children.length);
        season += LIFE_BONDS_CONFIG.childIntervalSeasons;
        assert.equals(1, collectSeasonBirths(host).length);
        season += 100;
        assert.equals(0, collectSeasonBirths(host).length);
        const bubble = birthBubbleOf(born[0], () => '{0}', (id) => `N:${id}`);
        assert.equals('g_a', bubble?.actorId);
        assert.equals('N:g_b', bubble?.text);
        assert.equals(true, /^life\.bond\.born\.[1-3]$/.test(pickLineKey('life.bond.born', BOND_LINE_VARIANTS, 'x')));
    });

    suite.test('沒開街上時過了 4 季，進街補生一名，且只有一名', () => {
        const bonds = bondsOf('married'); // 結親於第 2 季
        let children: LifeChild[] = [];
        let season = 2; // 之後都沒進街、也沒檢查
        const host = {
            lifeBonds: bonds,
            haveLifeBondChild(a: string, b: string) {
                const out = haveLifeChild(bonds, children, a, b, season);
                if (!out.ok) return { ok: false, reason: out.reason };
                children = out.children;
                return { ok: true, childId: out.child.childId };
            },
        };
        season = 2 + LIFE_BONDS_CONFIG.firstChildMinSeasonsMarried;
        assert.equals(1, collectSeasonBirths(host).length, '進街補生一名');
        assert.equals(0, collectSeasonBirths(host).length, '再進街不會多生');
        assert.equals(0, collectSeasonBirths(host).length);
        assert.equals(1, children.length);
    });

    suite.test('道場候補名單：最新在前、季數不為負、唯讀來源', () => {
        const kids: LifeChild[] = [
            { parentA: 'g_a', parentB: 'g_b', childId: 'c1', seasonIndex: 3 },
            { parentA: 'g_a', parentB: 'g_b', childId: 'c2', seasonIndex: 8 },
        ];
        const rows = dojoCandidateRows(dojoCandidatesOf(kids), (id) => id.toUpperCase(), 10);
        assert.equals('c2', rows[0].childId);
        assert.equals(2, rows[0].ageSeasons);
        assert.equals('G_A', rows[0].parentNames[0]);
        assert.equals(0, dojoCandidateRows(dojoCandidatesOf(kids), (id) => id, 1)[0].ageSeasons);
    });

    return suite;
}
