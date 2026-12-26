// @spec-source → 選地區、選出身新畫面（總 PM 2026-12-17 審過 core-ux6 第 1～5 頁）
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PLAYER_SAVE_KEY, PlayerSaveService, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import {
    DEFAULT_REGION_ID, effectivePlayerSeat, ORIGIN_REGIONS, OriginPickState, originsForRegion, regionById, resolveRegionOriginPick,
} from '../assets/scripts/core/systems/OriginRegionPick';
import { PLAYER_ORIGIN_DEFS } from '../assets/scripts/core/systems/PlayerOriginPick';
import { ORIGIN_REGION_COPY, originPickText } from '../assets/scripts/ui/coreux/OriginPickText';
import { originPickScreen, spreadRegions } from '../assets/scripts/ui/coreux/OriginPickLayout';
import { UX_MIN, uxFitText, type UxItem } from '../assets/scripts/ui/coreux/UxDraw';

const SIZES: readonly [string, number, number][] = [['橫屏 1920×1080', 1920, 1080], ['橫屏 844×390', 844, 390], ['直屏 1080×1920', 1080, 1920], ['直屏 390×844', 390, 844]];

function overlap(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean {
    return a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
}

export function createOriginRegionPickSuite(): TestSuite {
    const suite = new TestSuite('OriginRegionPick');
    const t = originPickText();

    suite.test('13 州；冀州沒有當地出身，其餘 12 州各有一種當地出身', () => {
        assert.equals(13, ORIGIN_REGIONS.length);
        assert.isTrue(regionById('ji')?.localOriginId === null, '冀州不該有當地出身');
        assert.equals(12, ORIGIN_REGIONS.filter((r) => r.localOriginId).length);
        assert.equals(12, new Set(ORIGIN_REGIONS.map((r) => r.localOriginId).filter(Boolean)).size);
    });

    suite.test('每州都能選 12 種出身，當地那種排第一', () => {
        for (const r of ORIGIN_REGIONS) {
            const list = originsForRegion(r.id);
            assert.equals(12, list.length, `${r.id} 出身數`);
            assert.equals(12, new Set(list.map((d) => d.id)).size);
            if (r.localOriginId) assert.equals(r.localOriginId, list[0].id, `${r.id} 當地出身排第一`);
        }
        assert.equals('yu', DEFAULT_REGION_ID);
    });

    suite.test('流程：預設豫州＋士族；換州選回當地；三步走完才有結果；沒有跳過', () => {
        const s = new OriginPickState();
        assert.equals('region', s.stage);
        assert.equals('yu', s.regionId);
        assert.equals('gentry', s.originId);
        s.selectRegion('yang');
        assert.equals('merchant', s.originId);
        s.selectRegion('ji');
        assert.equals('gentry', s.originId, '冀州沒有當地出身，選設定檔第一種');
        s.stepRegion(-1);
        s.stepRegion(1);
        assert.equals('ji', s.regionId);
        s.selectOrigin('monk');
        assert.isFalse(s.next());
        assert.equals('origin', s.stage);
        assert.isFalse(s.next());
        assert.equals('confirm', s.stage);
        s.back();
        s.back();
        assert.equals('region', s.stage);
        const result = s.result();
        assert.equals('monk', result!.playerOriginId);
        assert.equals('ji', result!.seatId, '根據地與出身分開：冀州也能選和尚');
        assert.isTrue(resolveRegionOriginPick('nowhere', 'monk') === null);
        assert.isTrue(resolveRegionOriginPick('yu', 'nobody') === null);
    });

    suite.test('舊存檔相容：沒有根據地欄位時照出身推；有就用存的；壞掉退回舊算法', () => {
        assert.equals('yang', effectivePlayerSeat(null, 'merchant'));
        assert.equals('jing', effectivePlayerSeat(undefined, null), '沒出身預設荊州');
        assert.equals('ji', effectivePlayerSeat('ji', 'merchant'));
        const valid = new Set(['yu', 'yang']);
        assert.equals('yang', effectivePlayerSeat('ji', 'merchant', valid), '存的州不在州表就退回舊算法');
    });

    suite.test('存檔往返：新檔存根據地；舊檔（只有出身）讀回後根據地不變', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore());
        session.setPlayerOriginId('merchant');
        session.setPlayerSeatId('ji');
        const raw = JSON.parse(JSON.stringify(session.createSnapshot())) as PlayerSaveSnapshot;
        assert.equals('ji', raw.playerSeatId);
        await new PlayerSaveService(adapter).save(raw);
        const back = new GameSession();
        back.setRosterStore(new InMemoryRosterStore());
        back.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await back.load());
        assert.equals('ji', back.playerHallMapSeat);
        assert.equals('merchant', back.playerOriginId);

        const legacy = JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
        delete legacy.playerSeatId;
        const legacyAdapter = new MemoryStorageAdapter();
        await legacyAdapter.set(PLAYER_SAVE_KEY, legacy);
        const old = new GameSession();
        old.setRosterStore(new InMemoryRosterStore());
        old.setSaveService(new PlayerSaveService(legacyAdapter));
        assert.isTrue(await old.load());
        assert.isTrue(old.playerSeatId === null);
        assert.equals('yang', old.playerHallMapSeat, '舊檔商人仍在揚州');
        assert.isTrue((old.createSnapshot() as unknown as Record<string, unknown>).playerSeatId === undefined, '舊檔不憑空多寫欄位');
    });

    suite.test('文案檔：13 州都有介紹、12 種出身都有台詞，場景圖都存在', () => {
        const root = path.join(__dirname, '..', 'assets', 'resources', 'life', 'scenes');
        for (const r of ORIGIN_REGIONS) {
            const c = ORIGIN_REGION_COPY.regions[r.id];
            assert.isTrue(!!c && !!c.intro && !!c.famous, `${r.id} 缺介紹`);
            assert.isTrue(fs.existsSync(path.join(root, `${c.scene}.png`)), `${r.id} 場景圖 ${c.scene} 不存在`);
        }
        for (const d of PLAYER_ORIGIN_DEFS) {
            const c = ORIGIN_REGION_COPY.origins[d.id];
            assert.isTrue(!!c && !!c.picker && !!c.line, `${d.id} 缺台詞`);
            assert.isTrue(fs.existsSync(path.join(root, `${c.scene}.png`)), `${d.id} 場景圖 ${c.scene} 不存在`);
        }
        assert.equals(ORIGIN_REGION_COPY.origins.gentry.line, t('ui.origin.gentry.line', '豫州'));
        assert.equals('老家僕', t('ui.origin.gentry.picker'));
        assert.isTrue(t('ui.origin.region.yu.intro').length > 0);
    });

    const LANDSCAPE: readonly [number, number][] = [[1920, 1080], [1280, 720], [1024, 768], [932, 430], [844, 390], [800, 360], [667, 375]];
    const draw = (w: number, h: number, regionId: string, text = t) =>
        originPickScreen(w, h, { stage: 'region', regionId, originId: originsForRegion(regionId)[0].id }, text, PLAYER_ORIGIN_DEFS);
    const noBirth = originPickText(undefined, () => false);
    const birthOf = (items: UxItem[]) => items.find((i): i is Extract<UxItem, { k: 'text' }> => i.k === 'text' && i.text.includes('特別在哪：'));
    const cardImage = (items: UxItem[]) => items.filter((i) => i.k === 'image' && i.framed);

    suite.test('橫屏：13 州卡片圖都在且大小同原本；出生城三行在地圖下方，放得下、不重疊', () => {
        for (const [w, h] of LANDSCAPE) for (const r of ORIGIN_REGIONS) {
            const label = `${w}×${h}/${r.id}`;
            const { frame, items } = draw(w, h, r.id);
            const image = cardImage(items);
            assert.equals(1, image.length, `${label} 卡片圖`);
            assert.equals(JSON.stringify(cardImage(draw(w, h, r.id, noBirth).items)), JSON.stringify(image), `${label} 卡片圖被改`);
            const body = birthOf(items)!;
            assert.isTrue(!!body && body.text.includes('先遇到的麻煩：') && body.text.includes('適合玩法：'), `${label} 缺介紹`);
            assert.isTrue(uxFitText(body.text, body.w, body.h, body.size, UX_MIN.landscape.font).fits, `${label} 放不下`);
            assert.isTrue(body.y + body.h <= frame.safe.y + frame.safe.h, `${label} 超出畫面`);
            // 介紹與地圖按鈕、卡片圖、文字、按鈕互不重疊
            for (const i of items) {
                if (i === body || !(i.k === 'button' || i.k === 'text' || (i.k === 'image' && i.framed))) continue;
                assert.isFalse(overlap(body, i), `${label} 介紹壓到 ${i.k === 'button' ? i.name : i.k}`);
            }
            const spots = items.filter((i) => i.k === 'button' && i.name.startsWith('BtnRegion_'));
            spots.forEach((a, n) => spots.slice(n + 1).forEach((b) => assert.isFalse(overlap(a, b), `${label} 州按鈕重疊`)));
        }
    });

    suite.test('直屏照舊：不加三行，畫面和沒有介紹時完全相同', () => {
        for (const [w, h] of [[1080, 1920], [390, 844]]) for (const r of ORIGIN_REGIONS) {
            const { items } = draw(w, h, r.id);
            assert.isFalse(!!birthOf(items), `${r.id} 直屏不該有三行`);
            assert.equals(JSON.stringify(draw(w, h, r.id, noBirth).items), JSON.stringify(items));
            assert.equals(1, cardImage(items).length);
        }
    });

    suite.test('非繁中未翻譯：三行不顯示繁中；翻到了才顯示譯文', () => {
        const { items } = draw(844, 390, 'yu', noBirth);
        assert.isFalse(!!birthOf(items));
        const en = originPickText((k) => (k.endsWith('.special') ? 'Granary of the plains' : k), (k) => k.endsWith('.special'));
        const texts = draw(844, 390, 'yu', en).items.map((i) => (i.k === 'text' ? i.text : ''));
        assert.isTrue(texts.includes('Granary of the plains'));
        assert.isFalse(texts.some((x) => x.includes('適合玩法')));
        const opening = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/coreux/OriginRegionOpening.ts'), 'utf8');
        assert.isTrue(opening.includes("i18n.locale === 'zh-TW' || i18n.hasOwn(key)") && opening.includes('undefined, birthIntroReady)'));
    });

    suite.test('州按鈕在地圖上不重疊、都在範圍內（橫直屏）', () => {
        for (const [area, size] of [
            [{ x: 0, y: 0, w: 920, h: 640 }, { w: 130, h: UX_MIN.landscape.tap }],
            [{ x: 0, y: 0, w: 366, h: 300 }, { w: 54, h: UX_MIN.portrait.tap }],
        ] as const) {
            const spots = [...spreadRegions(ORIGIN_REGIONS, area, size).values()];
            assert.equals(13, spots.length);
            for (let i = 0; i < spots.length; i++) {
                assert.isTrue(spots[i].x >= area.x - 0.5 && spots[i].x + spots[i].w <= area.x + area.w + 0.5, '超出左右');
                assert.isTrue(spots[i].y >= area.y - 0.5 && spots[i].y + spots[i].h <= area.y + area.h + 0.5, '超出上下');
                for (let j = i + 1; j < spots.length; j++) assert.isFalse(overlap(spots[i], spots[j]), `州按鈕重疊 ${i}/${j}`);
            }
        }
    });

    suite.test('三步畫面（橫直屏）：字不小於下限、按鈕按得到、都在畫面內、按鈕不互相壓住', () => {
        const stages = ['region', 'origin', 'confirm'] as const;
        for (const [label, w, h] of SIZES) {
            for (const stage of stages) {
                for (const regionId of ['yu', 'ji', 'jiao']) {
                    const { frame, items } = originPickScreen(w, h, { stage, regionId, originId: originsForRegion(regionId)[0].id }, t, PLAYER_ORIGIN_DEFS);
                    const min = frame.portrait ? UX_MIN.portrait : UX_MIN.landscape;
                    const where = `${label}/${stage}/${regionId}`;
                    const buttons = items.filter((i): i is Extract<UxItem, { k: 'button' }> => i.k === 'button');
                    for (const i of items) {
                        if (i.k === 'text') assert.isTrue(i.size >= min.font - 0.01, `${where} 字太小 ${i.size}：${i.text.slice(0, 8)}`);
                        if (i.k === 'box' || i.k === 'image' || i.k === 'head') continue;
                    }
                    for (const b of buttons) {
                        assert.isTrue(b.h >= min.tap - 0.5 || b.name === 'BtnRegionPrev' || b.name === 'BtnRegionNext', `${where} 按鈕太矮 ${b.name} ${b.h}`);
                        if (b.name !== 'BtnConfirmNo' && b.name !== 'BtnConfirmYes') {
                            assert.isTrue(b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= frame.w + 0.5 && b.y + b.h <= frame.h + 0.5, `${where} 按鈕出界 ${b.name}`);
                        }
                    }
                    if (stage !== 'confirm') {
                        for (let i = 0; i < buttons.length; i++) for (let j = i + 1; j < buttons.length; j++) {
                            assert.isFalse(overlap(buttons[i], buttons[j]), `${where} 按鈕互相壓住 ${buttons[i].name}/${buttons[j].name}`);
                        }
                    }
                }
            }
        }
    });

    suite.test('第 1 步每州一顆按鈕；第 2 步 12 顆身分＋重選地區；確認步有再想想與就這樣', () => {
        const names = (stage: 'region' | 'origin' | 'confirm'): string[] => originPickScreen(1920, 1080, { stage, regionId: 'yu', originId: 'gentry' }, t, PLAYER_ORIGIN_DEFS)
            .items.filter((i) => i.k === 'button').map((i) => (i as { name: string }).name);
        assert.equals(13, names('region').filter((n) => n.startsWith('BtnRegion_')).length);
        assert.equals(12, names('origin').filter((n) => n.startsWith('BtnOrigin_') && n !== 'BtnOriginReselect' && n !== 'BtnOriginConfirm').length);
        assert.isTrue(names('origin').includes('BtnOriginReselect'));
        assert.isTrue(names('confirm').includes('BtnConfirmNo') && names('confirm').includes('BtnConfirmYes'));
        assert.isFalse(names('origin').some((n) => /skip/i.test(n)), '不該有跳過');
    });

    return suite;
}
