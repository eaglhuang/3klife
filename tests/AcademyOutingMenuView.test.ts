/**
 * AcademyOutingMenuView — 外出／療養選單畫面（清單、可否前往、回呼、版面與語系對照）
 *
 * 涵蓋：五列固定順序（市場、茶館、山丘、庭園、療養）、名稱沿用四去處新名（河畔、寺廟已併入）、
 * 心情／體力預期變化與引擎資料一致、不能去要有原因、點選只回呼 onPick(id)、不改快照、
 * 每個節點 id 都在版面裡、版面與 skin 槽齊全、四語系文案齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_OUTING_MENU_ITEM_IDS,
    ACADEMY_OUTING_MENU_SLOTS,
    ACADEMY_OUTING_MENU_FALLBACK_ZH_TW,
    academyOutingMenuView,
    buildAcademyOutingMenuModel,
    pickAcademyOutingMenuItem,
    type AcademyOutingMenuPickId,
} from '../assets/scripts/ui/core/AcademyOutingMenuView';
import { buildAcademyOutingPreview } from '../assets/scripts/core/systems/nurture/AcademyOutingPreview';
import { ACADEMY_OUTING_RECUPERATE_RULES } from '../assets/scripts/core/systems/nurture/AcademyOutingRecuperate';
import { seasonIndexOf } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const RES = path.resolve(__dirname, '../assets/resources');
const SPEC = path.join(RES, 'ui-spec');

interface LayoutNode {
    name?: string;
    id?: string;
    type?: string;
    skinSlot?: string;
    styleSlot?: string;
    children?: LayoutNode[];
}

function readJson<T>(file: string): T {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function layoutNodes(): LayoutNode[] {
    const out: LayoutNode[] = [];
    const walk = (n: LayoutNode): void => {
        out.push(n);
        for (const c of n.children ?? []) walk(c);
    };
    walk(readJson<{ root: LayoutNode }>(path.join(SPEC, 'layouts/academy-outing-menu-main.json')).root);
    return out;
}

function fresh(turn = 1): AcademyStateSnapshot {
    const s = createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
    });
    s.currentTurn = turn;
    return s;
}

const identity = (key: string): string => key;

export function createAcademyOutingMenuViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingMenuView (外出／療養選單畫面)');

    suite.test('清單固定五列：市場、茶館、山丘、庭園、療養；名稱用四去處既有名稱，不再出現河畔、寺廟', () => {
        const m = buildAcademyOutingMenuModel(fresh());
        assert.equals('market,teahouse,hill,garden,recuperate', m.items.map((i) => i.id).join(','), '順序');
        assert.equals('market,teahouse,hill,garden,recuperate', ACADEMY_OUTING_MENU_ITEM_IDS.join(','), '常數順序');
        assert.equals(ACADEMY_OUTING_MENU_SLOTS, m.items.length, '列數');
        for (const id of ['market', 'teahouse', 'hill', 'garden']) {
            const item = m.items.find((i) => i.id === id);
            assert.equals(`ui.academy.outing.place.${id}`, item?.nameKey ?? '', `${id} 名稱鍵`);
        }
        assert.isTrue(!m.items.some((i) => /river|temple/.test(i.id + i.nameKey)), '不列河畔、寺廟');
        assert.equals('ui.academy.outingmenu.recuperate.name', m.items[4].nameKey, '療養名稱鍵');
    });

    suite.test('預期心情／體力變化：外出沿用本季四去處預覽，療養沿用療養規則', () => {
        const snap = fresh(1);
        const m = buildAcademyOutingMenuModel(snap);
        const preview = buildAcademyOutingPreview(snap);
        for (const p of preview.places) {
            const item = m.items.find((i) => i.id === p.placeId);
            assert.equals(p.moodRange.min, item?.mood.min as number, `${p.placeId} 心情下限`);
            assert.equals(p.moodRange.max, item?.mood.max as number, `${p.placeId} 心情上限`);
            assert.equals(p.energyRange.min, item?.energy.min as number, `${p.placeId} 體力下限`);
            assert.equals(p.energyRange.max, item?.energy.max as number, `${p.placeId} 體力上限`);
        }
        const rec = ACADEMY_OUTING_RECUPERATE_RULES.recuperate;
        assert.equals(rec.moodDelta, m.items[4].mood.min, '療養心情');
        assert.equals(rec.moodDelta, m.items[4].mood.max, '療養心情上限');
        assert.equals(rec.energyGain.min, m.items[4].energy.min, '療養體力下限');
        assert.equals(rec.energyGain.max, m.items[4].energy.max, '療養體力上限');
    });

    suite.test('可否前往：新學員可去市場、茶館、山丘；庭園要羈絆；沒有負面狀態不能療養', () => {
        const m = buildAcademyOutingMenuModel(fresh());
        const by = (id: string) => m.items.find((i) => i.id === id)!;
        for (const id of ['market', 'teahouse', 'hill']) {
            assert.isTrue(by(id).enabled, `${id} 可去`);
            assert.equals('', by(id).reasonKey ?? '', `${id} 無原因`);
        }
        assert.isTrue(!by('garden').enabled, '庭園未達羈絆');
        assert.equals('ui.academy.outingmenu.reason.tutorBond', by('garden').reasonKey ?? '', '庭園原因');
        assert.isTrue(!by('recuperate').enabled, '無負面狀態');
        assert.equals('ui.academy.outingmenu.reason.noNegative', by('recuperate').reasonKey ?? '', '療養原因');
        const bonded = buildAcademyOutingMenuModel(fresh(), { tutorBondUnlocked: true });
        assert.isTrue(bonded.items.find((i) => i.id === 'garden')!.enabled, '羈絆達標後庭園可去');
    });

    suite.test('本季已外出：四去處全停用並寫出原因；有負面狀態時療養可選', () => {
        const snap = fresh(1);
        snap.outingUsedSeasons = [seasonIndexOf(snap.currentTurn) + 1];
        snap.negativeStatuses = ['心浮氣躁'];
        const m = buildAcademyOutingMenuModel(snap, { tutorBondUnlocked: true });
        for (const id of ['market', 'teahouse', 'hill', 'garden']) {
            const item = m.items.find((i) => i.id === id)!;
            assert.isTrue(!item.enabled, `${id} 本季不可去`);
            assert.equals('ui.academy.outingmenu.reason.seasonLimit', item.reasonKey ?? '', `${id} 原因`);
        }
        assert.isTrue(m.items[4].enabled, '療養可選');
        assert.equals(0, m.seasonLeft, '本季剩餘次數');
    });

    suite.test('畫面：每列有名稱、說明、效果字；不能去的列有原因字且啟用旗標為假', () => {
        const snap = fresh(1);
        const view = academyOutingMenuView(buildAcademyOutingMenuModel(snap), identity);
        const mood = buildAcademyOutingMenuModel(snap).items[0];
        assert.equals('集市', view.texts.outingItemName0, '市場名稱（後備字）');
        assert.isTrue(view.texts.outingItemEffect0.indexOf(`+${mood.mood.min}`) >= 0, '效果含心情數字');
        assert.isTrue(view.texts.outingItemEffect0.indexOf(`+${mood.energy.min}`) >= 0, '效果含體力數字');
        assert.equals(true, view.enabled.outingItem0, '市場可點');
        assert.equals(false, view.actives.outingItemReason0, '可去不顯示原因');
        assert.equals(false, view.enabled.outingItem3, '庭園不可點');
        assert.equals(true, view.actives.outingItemReason3, '庭園顯示原因');
        assert.equals('羈絆未達門檻', view.texts.outingItemReason3, '庭園原因字');
        assert.equals('沒有負面狀態，不需要療養', view.texts.outingItemReason4, '療養原因字');
        assert.equals('本季剩餘 1 次', view.texts.outingMenuSeasonLeft, '剩餘次數');
    });

    suite.test('效果字：範圍相同寫單一值，不同寫起訖', () => {
        const view = academyOutingMenuView(buildAcademyOutingMenuModel(fresh(1)), identity);
        const rec = ACADEMY_OUTING_RECUPERATE_RULES.recuperate;
        assert.equals(`心情 +${rec.moodDelta}　體力 +${rec.energyGain.min}～+${rec.energyGain.max}`, view.texts.outingItemEffect4, '療養效果字');
    });

    suite.test('點選只回呼 onPick(id)：可去的列回呼並回 true，不能去或不存在的 id 不回呼', () => {
        const model = buildAcademyOutingMenuModel(fresh());
        const picked: AcademyOutingMenuPickId[] = [];
        assert.isTrue(pickAcademyOutingMenuItem(model, 'teahouse', (id) => picked.push(id)), '茶館可選');
        assert.isTrue(!pickAcademyOutingMenuItem(model, 'garden', (id) => picked.push(id)), '庭園不能選');
        assert.isTrue(!pickAcademyOutingMenuItem(model, 'recuperate', (id) => picked.push(id)), '療養不能選');
        assert.isTrue(!pickAcademyOutingMenuItem(model, 'nowhere' as AcademyOutingMenuPickId, (id) => picked.push(id)), '不存在');
        assert.equals('teahouse', picked.join(','), '只回呼一次且為茶館');
    });

    suite.test('建立清單與畫面都不改傳入的快照', () => {
        const snap = fresh(3);
        snap.negativeStatuses = ['心浮氣躁'];
        const before = JSON.stringify(snap);
        academyOutingMenuView(buildAcademyOutingMenuModel(snap, { tutorBondUnlocked: true }), identity);
        assert.equals(before, JSON.stringify(snap), '快照不變');
    });

    suite.test('版面：畫面輸出的每個節點 id 都在 academy-outing-menu-main.json 裡，且槽位齊全', () => {
        const ids = new Set(layoutNodes().map((n) => n.id).filter((v): v is string => typeof v === 'string'));
        const view = academyOutingMenuView(buildAcademyOutingMenuModel(fresh()), identity);
        for (const key of [...Object.keys(view.texts), ...Object.keys(view.actives), ...Object.keys(view.enabled)]) {
            assert.isTrue(ids.has(key), `版面缺節點 ${key}`);
        }
        for (let i = 0; i < ACADEMY_OUTING_MENU_SLOTS; i++) {
            assert.isTrue(ids.has(`outingItem${i}`), `缺按鈕 outingItem${i}`);
        }
        assert.isTrue(ids.has('outingMenuClose'), '缺關閉鈕');
    });

    suite.test('版面：skinSlot／styleSlot 都有定義，screen 指向存在的 layout 與 skin', () => {
        const skin = readJson<{ slots: Record<string, unknown> }>(path.join(SPEC, 'skins/academy-outing-menu-default.json'));
        for (const n of layoutNodes()) {
            if (n.skinSlot) assert.isTrue(n.skinSlot in skin.slots, `skin 缺 ${n.skinSlot}`);
            if (n.styleSlot) assert.isTrue(n.styleSlot in skin.slots, `skin 缺 ${n.styleSlot}`);
        }
        const screen = readJson<{ layout: string; skin: string; uiId: string }>(path.join(SPEC, 'screens/academy-outing-menu-screen.json'));
        assert.equals('academy-outing-menu-main', screen.layout, 'screen layout');
        assert.equals('academy-outing-menu-default', screen.skin, 'screen skin');
        assert.equals('AcademyOutingMenu', screen.uiId, 'uiId');
    });

    suite.test('語系：本畫面用到的鍵四語系都有，且繁中後備字與 zh-TW 主檔一致', () => {
        const keys = Object.keys(ACADEMY_OUTING_MENU_FALLBACK_ZH_TW);
        assert.isTrue(keys.length > 0, '有後備字');
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = readJson<Record<string, string>>(path.join(RES, `i18n/${lang}.json`));
            for (const k of keys) {
                assert.isTrue(typeof dict[k] === 'string' && dict[k].length > 0, `${lang} 缺 ${k}`);
            }
        }
        const tw = readJson<Record<string, string>>(path.join(RES, 'i18n/zh-TW.json'));
        for (const k of keys) {
            assert.equals(tw[k], ACADEMY_OUTING_MENU_FALLBACK_ZH_TW[k], `後備字與 zh-TW 不同：${k}`);
        }
    });

    return suite;
}
