// @spec-source → docs/主戰場UI規格書.md §2.6 底部：輔助將領排、§2.1 3a 敵方軍師小 chip；PROG-2-10391
/**
 * BattleSupportRow.test.ts
 *
 * 鎖住戰場底部輔助將領排：
 *  1. 資料檔與程式預設一致、壞欄位逐欄退回預設。
 *  2. 四槽固定順序（軍師、參謀官、後勤官、＋1 預留）；空槽／已編入／失能；摘要句型；冷卻環與就緒。
 *  3. 版型依實際槽寬切換（16:9 完整、4:3 與手機橫式精簡、更窄僅頭像）；容器高 6.5% 並夾 60~96 px；底排為覆蓋式、不縮棋盤；軍師槽放主將時職稱為「主將」。
 *  4. 彈卡位置在槽上方且夾在畫面內；發動鈕只在就緒時出現；空槽不開卡。
 *  5. 四語系 key 齊全、無「AI」「系統」字樣；頂部不再有參謀官／後勤官 chip；接線與層級。
 */
import { TestSuite, assert } from './TestRunner';
import {
    DEFAULT_BATTLE_SUPPORT_ROW,
    SUPPORT_ROLES,
    buildSupportRowViews,
    buildSupportSlotView,
    clipTextToWidth,
    fitSupportFontSize,
    measureSupportText,
    parseBattleSupportRowConfig,
    supportCardLines,
    supportCardRect,
    supportCardSize,
    supportCardShowsActivate,
    supportLayoutModeOf,
    supportRowLayout,
    supportSlotOpensCard,
} from '../assets/scripts/core/systems/BattleSupportRow';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const read = (p: string): string => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = (p: string): any => JSON.parse(read(p));
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const CFG = DEFAULT_BATTLE_SUPPORT_ROW;
const GUAN = { id: 'g1', name: '關羽', str: 97, lea: 95, int: 75, pol: 62, tactics: ['青龍斬'], buffs: ['疾行(2)'] };

/** 三種實測比例：設計高 1080、可見寬隨比例變；rowWidth 為扣掉左右留白後的可用寬 */
const RATIOS = {
    '1920x1080': { visibleW: 1920, frameW: 1920, frameH: 1080 },
    '1440x1080': { visibleW: 1440, frameW: 1440, frameH: 1080 },
    '812x375': { visibleW: 1080 * 812 / 375, frameW: 812, frameH: 375 },
};
function layoutAt(key: keyof typeof RATIOS) {
    const r = RATIOS[key];
    return supportRowLayout(CFG, {
        rowWidthUnits: r.visibleW - CFG.leftInset - CFG.rightInset,
        visibleHeightUnits: 1080,
        screenHeightPx: r.frameH,
        unitsPerPx: 1080 / r.frameH,
    });
}

export function createBattleSupportRowSuite(): TestSuite {
    const suite = new TestSuite('BattleSupportRow (戰場底部輔助將領排 PROG-2-10391)');

    const zh = json('assets/resources/i18n/zh-TW.json');
    const tr = (key: string, ...args: string[]): string => {
        let s: string = zh[key] ?? key;
        args.forEach((a, i) => { s = s.replace(`{${i}}`, a); });
        return s;
    };

    suite.test('資料檔與程式內預設一致；壞欄位逐欄退回預設', () => {
        const parsed = parseBattleSupportRowConfig(json('assets/resources/data/battle-support-row.json'));
        assert.equals(JSON.stringify(CFG), JSON.stringify(parsed));
        const p = parseBattleSupportRowConfig({ heightRatio: 'x', minHeightPx: -3, fullMinSlotPx: 350, fill: 'red', fillAlpha: 999, compactMinSlotPx: 900 });
        assert.equals(CFG.heightRatio, p.heightRatio);
        assert.equals(CFG.minHeightPx, p.minHeightPx);
        assert.equals(350, p.fullMinSlotPx);
        assert.equals(CFG.fill, p.fill);
        assert.equals(255, p.fillAlpha);
        assert.isTrue(p.compactMinSlotPx <= p.fullMinSlotPx, '精簡門檻不得高於完整門檻');
        assert.equals(JSON.stringify(CFG), JSON.stringify(parseBattleSupportRowConfig(null)));
    });

    suite.test('四槽固定順序：軍師、參謀官、後勤官、預留；沒給資料的一律是空槽', () => {
        assert.equals('strategist,staff,logistics,reserve', SUPPORT_ROLES.join(','));
        const views = buildSupportRowViews(tr, {});
        assert.equals(4, views.length);
        assert.equals('軍師,參謀官,後勤官,預留', views.map((v) => v.title).join(','));
        for (const v of views) {
            assert.equals('empty', v.state);
            assert.equals('未編入', v.name);
            assert.isFalse(supportSlotOpensCard(v), '空槽點了沒反應');
        }
    });

    suite.test('參謀官、後勤官摘要：上限／開局補點、糧上限；已編入可開卡', () => {
        const staff = buildSupportSlotView(tr, { role: 'staff', general: GUAN, tacticCapBonus: 12, tacticStartBonus: 6 });
        assert.equals('filled', staff.state);
        assert.equals('上限 +12 / 開局 +6', staff.summary);
        assert.equals('關羽', staff.name);
        assert.isTrue(supportSlotOpensCard(staff));
        const logi = buildSupportSlotView(tr, { role: 'logistics', general: GUAN, foodCapBonus: 480 });
        assert.equals('糧上限 +480', logi.summary);
    });

    suite.test('軍師摘要：有缺口顯示缺口、否則環境加成、都沒有顯示無加成', () => {
        const base = { role: 'strategist' as const, general: GUAN };
        assert.equals('環境 雨天 -10%\n缺 抗混亂、抗火', buildSupportSlotView(tr, { ...base, environmentText: '雨天 -10%', gaps: ['抗混亂', '抗火'] }).summary);
        assert.equals('缺 抗混亂', buildSupportSlotView(tr, { ...base, environmentText: '', gaps: ['抗混亂'] }).summary);
        assert.equals('環境 雨天 -10%、山地 +20%', buildSupportSlotView(tr, { ...base, environmentText: '雨天 -10%、山地 +20%', gaps: [] }).summary);
        assert.equals('環境無加成', buildSupportSlotView(tr, { ...base }).summary);
    });

    suite.test('冷卻環：沒有主動技不顯示、冷卻中有進度、就緒才可發動、失能隱藏環並帶原因', () => {
        const none = buildSupportSlotView(tr, { role: 'staff', general: GUAN });
        assert.equals(null, none.cooldownProgress);
        assert.isFalse(none.ready);
        const cooling = buildSupportSlotView(tr, { role: 'staff', general: GUAN, cooldown: { remaining: 2, total: 4 } });
        assert.equals(0.5, cooling.cooldownProgress);
        assert.isFalse(supportCardShowsActivate(cooling), '冷卻中不出發動鈕');
        const ready = buildSupportSlotView(tr, { role: 'staff', general: GUAN, cooldown: { remaining: 0, total: 4 } });
        assert.isTrue(ready.ready);
        assert.isTrue(supportCardShowsActivate(ready), '就緒才出發動鈕');
        const off = buildSupportSlotView(tr, { role: 'staff', general: GUAN, cooldown: { remaining: 0, total: 4 }, disabledReason: '被封技' });
        assert.equals('disabled', off.state);
        assert.equals(null, off.cooldownProgress);
        assert.isFalse(supportCardShowsActivate(off));
        assert.isTrue(supportSlotOpensCard(off), '失能仍可開卡看原因');
        assert.isTrue(supportCardLines(tr, off)[0].includes('被封技'));
    });

    suite.test('彈卡內容：屬性、戰法、狀態；沒有戰法與狀態顯示「無」', () => {
        const v = buildSupportSlotView(tr, { role: 'logistics', general: GUAN, foodCapBonus: 100 });
        const lines = supportCardLines(tr, v);
        assert.contains(lines.join('\n'), '武 97　統 95　智 75　政 62');
        assert.contains(lines.join('\n'), '戰法：青龍斬');
        assert.contains(lines.join('\n'), '狀態：疾行(2)');
        const bare = buildSupportSlotView(tr, { role: 'logistics', general: { id: 'x', name: '無名' } });
        assert.contains(supportCardLines(tr, bare).join('\n'), '戰法：無');
        assert.contains(supportCardLines(tr, bare).join('\n'), '武 -');
    });

    suite.test('版型：依實際槽寬切換，16:9 完整、4:3 與手機橫式精簡、更窄僅頭像', () => {
        assert.equals('full', layoutAt('1920x1080').mode);
        assert.equals('compact', layoutAt('1440x1080').mode);
        assert.equals('compact', layoutAt('812x375').mode);
        assert.equals('full', supportLayoutModeOf(CFG, CFG.fullMinSlotPx));
        assert.equals('compact', supportLayoutModeOf(CFG, CFG.fullMinSlotPx - 1));
        assert.equals('compact', supportLayoutModeOf(CFG, CFG.compactMinSlotPx));
        assert.equals('avatar', supportLayoutModeOf(CFG, CFG.compactMinSlotPx - 1));
    });

    suite.test('完整版三行文字、精簡版兩行、僅頭像只有職稱角標；槽內元素不超出槽', () => {
        const full = layoutAt('1920x1080').slotLayout;
        assert.isTrue(!!full.title && !!full.name && !!full.summary && !full.badge);
        const compact = layoutAt('1440x1080').slotLayout;
        assert.isTrue(!!compact.title && !!compact.name && !compact.badge && !compact.summary);
        // 軍師槽在完整與精簡版都保留兩行摘要（環境、缺口）
        for (const key of ['1920x1080', '1440x1080'] as const) {
            const st = layoutAt(key).strategistLayout;
            assert.isTrue(!!st.title && !!st.name && !!st.summary && !st.badge, `${key} 軍師槽缺摘要`);
            assert.isTrue(Math.abs(st.summary!.height - 2 * st.name!.height) < 0.01, `${key} 軍師摘要應為兩行`);
        }
        const avatar = supportRowLayout(CFG, { rowWidthUnits: 400, visibleHeightUnits: 1080, screenHeightPx: 1080, unitsPerPx: 1 }).slotLayout;
        assert.isTrue(!avatar.title && !avatar.name && !avatar.summary && !!avatar.badge);
        for (const key of Object.keys(RATIOS) as Array<keyof typeof RATIOS>) {
            const l = layoutAt(key);
            const checks: Array<[typeof l.slotLayout, number]> = [[l.slotLayout, l.slotWidth], [l.strategistLayout, l.strategistWidth]];
            for (const [sl, slotW] of checks) {
                for (const r of [sl.avatar, sl.title, sl.name, sl.summary, sl.badge]) {
                    if (!r) continue;
                    assert.isTrue(r.x >= 0 && r.y >= 0 && r.x + r.width <= slotW + 0.01 && r.y + r.height <= l.rowHeight + 0.01, `${key} 槽內元素超出槽`);
                }
            }
            // 軍師槽權重較寬；四槽加間距正好填滿可用寬
            assert.isTrue(l.strategistWidth > l.slotWidth, `${key} 軍師槽應較寬`);
            const last = l.slots[l.slots.length - 1];
            const used = last.x + last.width;
            const rowW = RATIOS[key].visibleW - CFG.leftInset - CFG.rightInset;
            assert.isTrue(Math.abs(used - rowW) < 0.01, `${key} 槽寬未填滿：${used} vs ${rowW}`);
        }
    });

    suite.test('812×375：軍師槽加寬後仍是精簡版，環境值（大風／水域／山地三項）不被省略號截斷（PROG-2-10581）', () => {
        const l = layoutAt('812x375');
        assert.equals('compact', l.mode);
        assert.isTrue(l.strategistWidth > l.slotWidth * CFG.strategistWeight, '精簡版軍師槽應比完整版權重更寬');
        const st = l.strategistLayout;
        const px = 1080 / 375;
        const env = '環境 大風 -10%、水域 -25%、山地 +10%';
        assert.equals(env, clipTextToWidth(env, st.summaryFont / px, st.summary!.width / px), `摘要字級 ${st.summaryFont / px}px 寬 ${st.summary!.width / px}px 仍被截斷`);
        assert.isTrue(CFG.compactStrategistWeight >= CFG.strategistWeight, '資料檔 compactStrategistWeight 不得小於完整版');
        assert.equals(JSON.stringify(CFG.compactStrategistWeight), JSON.stringify(json('assets/resources/data/battle-support-row.json').compactStrategistWeight));
    });

    suite.test('812×375：摘要縮字不截字（PROG-2-11517）：長環境與缺口行縮到放得下，字級不低於下限，不加省略號', () => {
        const phone = layoutAt('812x375');
        const px = 1080 / 375;
        const minFont = CFG.minFontPx * px;
        const st = phone.strategistLayout;
        const longLines = ['環境 大風 -10%、水域 -25%、山地 +10%、沙地 -5%、雪原 +15%', '缺 弓兵、騎兵、謀士、盾衛、長槍、重甲'];
        const font = fitSupportFontSize(longLines, st.summaryFont, st.summary!.width, minFont);
        assert.isTrue(font >= minFont - 0.001, `字級 ${font} 低於下限 ${minFont}`);
        assert.isTrue(font <= st.summaryFont + 0.001, '縮字不得放大');
        for (const line of longLines) {
            const fitted = measureSupportText(line, font);
            const atFloor = Math.abs(font - minFont) < 0.001;
            // 放不下時只能停在下限（呼叫端 CLAMP）；放得下時必須整行保留
            if (!atFloor) assert.isTrue(fitted <= st.summary!.width + 0.01, `縮字後仍超寬：${fitted} > ${st.summary!.width}`);
        }
        // 已經放得下的環境行：字級不變（不為了縮字而縮）
        const env = '環境 大風 -10%、水域 -25%、山地 +10%';
        assert.equals(st.summaryFont, fitSupportFontSize([env], st.summaryFont, st.summary!.width, minFont));
    });

    suite.test('fitSupportFontSize：放得下不改字級；放不下往下縮到下限為止', () => {
        assert.equals(20, fitSupportFontSize(['短'], 20, 100, 10));
        const shrunk = fitSupportFontSize(['一二三四五六七八九十'], 20, 100, 10);
        assert.isTrue(shrunk < 20 && shrunk >= 10, `應縮字，實際 ${shrunk}`);
        assert.isTrue(measureSupportText('一二三四五六七八九十', shrunk) <= 100 + 0.01, '縮字後應放得下');
        assert.equals(10, fitSupportFontSize(['一'.repeat(40)], 20, 100, 10), '到下限仍放不下時停在下限');
    });

    suite.test('空槽「未編入」：收合槽寬不變，文字框在槽內，字級放得下（PROG-2-11517）', () => {
        const zhText = json('assets/resources/i18n/zh-TW.json')['battle.support.empty'];
        assert.equals('未編入', zhText);
        const ratios: Array<keyof typeof RATIOS> = ['1920x1080', '1440x1080', '812x375'];
        for (const key of ratios) {
            const px = 1080 / RATIOS[key].frameH;
            const rowW = RATIOS[key].visibleW - CFG.leftInset - CFG.rightInset;
            const l = supportRowLayout(CFG, { rowWidthUnits: rowW, visibleHeightUnits: 1080, screenHeightPx: RATIOS[key].frameH, unitsPerPx: px }, [true, false, true, false]);
            // 空槽寬固定為收合寬，不因文字而變
            assert.isTrue(Math.abs(CFG.emptySlotPx * px - l.slots[1].width) < 0.01, `${key} 空槽寬應為收合寬`);
            const lbl = l.emptyLabel;
            assert.isTrue(lbl.x >= 0 && lbl.x + lbl.width <= l.slots[1].width + 0.01, `${key} 文字框超出空槽`);
            assert.isTrue(lbl.y >= 0 && lbl.y + lbl.height <= l.rowHeight + 0.01, `${key} 文字框超出槽高`);
            const font = fitSupportFontSize([zhText], l.slotLayout.titleFont, lbl.width, CFG.minFontPx * px);
            assert.isTrue(measureSupportText(zhText, font) <= lbl.width + 0.01, `${key} 「未編入」字級 ${font} 仍放不進空槽`);
        }
    });

    suite.test('空槽文字守門：Composite 空槽 badge 必須 SHRINK（en「Unassigned」812 實跑被 CLAMP 裁切）；en 空槽字串不得為空', () => {
        const src: string = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/components/BattleSupportRowComposite.ts'), 'utf8');
        const at = src.indexOf('// 空槽：收成窄框');
        assert.isTrue(at >= 0, '找不到空槽分支註解');
        const emptyBranch = src.slice(at, at + 1200);
        assert.isTrue(/slot\.badge\.overflow\s*=\s*Label\.Overflow\.SHRINK/.test(emptyBranch), '空槽 badge 應設 Label.Overflow.SHRINK');
        const en = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../assets/resources/i18n/en.json'), 'utf8'));
        assert.isTrue(typeof en['battle.support.empty'] === 'string' && en['battle.support.empty'].length > 0, 'en 空槽字串缺漏');
    });

    suite.test('容器高：畫面高 6.5%（1080 高約 70px），螢幕 px 夾在 60~96；手機橫式吃下限', () => {
        const hd = layoutAt('1920x1080');
        assert.isTrue(Math.abs(hd.rowHeight - 70.2) < 0.01, `1080 高應為 70.2，實際 ${hd.rowHeight}`);
        const phone = layoutAt('812x375');
        assert.isTrue(Math.abs(phone.rowHeight / (1080 / 375) - 60) < 0.01, '手機橫式取 60px 下限');
        const tall = supportRowLayout(CFG, { rowWidthUnits: 1500, visibleHeightUnits: 2160, screenHeightPx: 2160, unitsPerPx: 1 });
        assert.equals(96, tall.rowHeight);
    });

    suite.test('槽矩形：四等分含間距、由左至右不重疊、總寬不超過可用寬', () => {
        const l = layoutAt('1920x1080');
        assert.equals(4, l.slots.length);
        for (let i = 1; i < 4; i++) assert.isTrue(l.slots[i].x >= l.slots[i - 1].x + l.slots[i - 1].width, '槽重疊');
        const last = l.slots[3];
        assert.isTrue(Math.abs(last.x + last.width - (1920 - CFG.leftInset - CFG.rightInset)) < 0.01);
    });

    suite.test('底排覆蓋式：版面不再回報棋盤讓位，棋盤主相機視口維持全畫面（回歸 36ed40499）', () => {
        const l = layoutAt('1920x1080');
        assert.equals(undefined, (l as unknown as Record<string, unknown>).boardReserveRatio);
        assert.isTrue(l.rowHeight <= 72, '底排高度應約 64～72px');
    });

    suite.test('空槽收合：未編入的槽只留 emptySlotPx 寬的小圖示，釋放的寬全給已編入的槽（PROG-2-10919）', () => {
        const m = { rowWidthUnits: 1920 - CFG.leftInset - CFG.rightInset, visibleHeightUnits: 1080, screenHeightPx: 1080, unitsPerPx: 1 };
        const base = supportRowLayout(CFG, m);
        // 只有軍師槽已編入：三個空槽各 40px，軍師槽獨占剩餘寬
        const onlyStrategist = supportRowLayout(CFG, m, [true, false, false, false]);
        assert.equals(CFG.emptySlotPx, onlyStrategist.slots[1].width);
        assert.equals(CFG.emptySlotPx, onlyStrategist.slots[3].width);
        assert.isTrue(Math.abs(onlyStrategist.slots[3].x + onlyStrategist.slots[3].width - m.rowWidthUnits) < 0.01, '已編入槽應撐滿剩餘寬');
        assert.isTrue(onlyStrategist.slots[0].width > base.slots[0].width * 2, '空槽收合後已編入槽應明顯變寬');
        // 空槽不重疊、順序固定
        for (let i = 1; i < 4; i++) assert.isTrue(onlyStrategist.slots[i].x >= onlyStrategist.slots[i - 1].x + onlyStrategist.slots[i - 1].width, '空槽收合後槽重疊');
        // 空槽的小圖示置中且在槽內
        const icon = onlyStrategist.emptyIcon;
        assert.isTrue(icon.x >= 0 && icon.x + icon.width <= CFG.emptySlotPx + 0.01 && icon.y >= 0 && icon.y + icon.height <= onlyStrategist.rowHeight + 0.01, '空槽圖示超出槽');
        // 全部已編入 == 舊行為（省略 filled 參數）
        const allFilled = supportRowLayout(CFG, m, [true, true, true, true]);
        assert.equals(JSON.stringify(base.slots), JSON.stringify(allFilled.slots));
        assert.equals(base.mode, allFilled.mode);
        // 全部空槽：四個 40px 小圖示左側排列，不撐破容器
        const allEmpty = supportRowLayout(CFG, m, [false, false, false, false]);
        assert.isTrue(allEmpty.slots.every((r) => Math.abs(r.width - CFG.emptySlotPx) < 0.01), '全空時每槽應為小圖示寬');
        assert.isTrue(allEmpty.slots[3].x + allEmpty.slots[3].width <= m.rowWidthUnits + 0.01);
        // 812×375：空槽收合後已編入槽仍落在正確版型
        const phone = supportRowLayout(CFG, { rowWidthUnits: 1080 * 812 / 375 - CFG.leftInset - CFG.rightInset, visibleHeightUnits: 1080, screenHeightPx: 375, unitsPerPx: 1080 / 375 }, [true, false, true, false]);
        assert.isTrue(phone.slots[0].width > 0 && phone.slots[2].width > 0);
        assert.isTrue(Math.abs(CFG.emptySlotPx * 1080 / 375 - phone.slots[1].width) < 0.01, "812 空槽寬");
    });

    suite.test('空槽寬度來自資料檔 emptySlotPx（數值由資料決定，壞值退回預設 44 觸控下限）', () => {
        assert.equals(44, json('assets/resources/data/battle-support-row.json').emptySlotPx);
        assert.equals(44, parseBattleSupportRowConfig({ emptySlotPx: -3 }).emptySlotPx);
        assert.equals(56, parseBattleSupportRowConfig({ emptySlotPx: 56 }).emptySlotPx);
    });

    suite.test('窄容器夾限：容器寬不足以放下空槽時，槽寬不為負、不超出容器（PROG-2-10919 必修）', () => {
        const narrow = (rowWidth: number, filled?: boolean[]) => supportRowLayout(CFG, { rowWidthUnits: rowWidth, visibleHeightUnits: 1080, screenHeightPx: 1080, unitsPerPx: 1 }, filled);
        // 容器寬 50 < 三個空槽合計（3×44=132）：已編入槽寬不得為負
        const tight = narrow(50, [true, false, false, false]);
        for (const w of tight.slots.map((r) => r.width)) assert.isTrue(w >= 0, `槽寬為負：${w}`);
        assert.isTrue(tight.slotWidth >= 0 && tight.strategistWidth >= 0, '一般槽／軍師槽寬不得為負');
        const tightEnd = tight.slots[3].x + tight.slots[3].width;
        assert.isTrue(tightEnd <= 50 + 0.01, `槽超出容器：${tightEnd}`);
        // 容器寬 0 與全部空槽：全部非負，且不超出容器
        const zero = narrow(0, [false, false, false, false]);
        assert.isTrue(zero.slots.every((r) => r.width >= 0 && r.x >= 0), '容器寬 0 時槽不得為負');
        const allEmptyTight = narrow(60, [false, false, false, false]);
        assert.isTrue(allEmptyTight.slots.every((r) => r.width >= 0), '全空窄容器槽寬不得為負');
        assert.isTrue(allEmptyTight.slots[3].x + allEmptyTight.slots[3].width <= 60 + 0.01, '全空窄容器超出容器');
        // 負的容器寬（上游算錯時）也要夾到 0
        const negative = narrow(-20, [true, false, true, false]);
        assert.isTrue(negative.slots.every((r) => r.width >= 0), '負容器寬時槽寬不得為負');
        assert.isTrue(negative.mode === 'avatar', '極窄容器應落到僅頭像版');
    });

    suite.test('軍師槽放主將：職稱為「主將」、縮寫不沿用「軍」，一般軍師槽仍為軍師', () => {
        const cmd = buildSupportSlotView(tr, { role: 'strategist', general: GUAN, commander: true, environmentText: '平原 +20%' });
        assert.equals('主將', cmd.title);
        assert.equals('主', cmd.shortTitle);
        assert.equals('關羽', cmd.name);
        const plain = buildSupportSlotView(tr, { role: 'strategist', general: GUAN });
        assert.equals('軍師', plain.title);
        const notStrategist = buildSupportSlotView(tr, { role: 'staff', general: GUAN, commander: true });
        assert.equals('參謀官', notStrategist.title);
    });

    suite.test('英日且有發動鈕時彈卡加寬加高；其他語系與沒有鈕時維持原尺寸（PROG-2-11117）', () => {
        const cfg = DEFAULT_BATTLE_SUPPORT_ROW;
        for (const locale of ['ja', 'en']) {
            const long = supportCardSize(cfg, locale, true);
            assert.isTrue(long.longText && long.width > cfg.cardWidth && long.height > cfg.cardHeight, locale);
            assert.equals(cfg.cardHeight, supportCardSize(cfg, locale, false).height);
        }
        for (const locale of ['zh-TW', 'zh-CN']) assert.equals(cfg.cardWidth, supportCardSize(cfg, locale, true).width);
    });

    suite.test('彈卡位置：在槽上方、左右夾在畫面內', () => {
        const slot = { x: 0, y: 0, width: 300, height: 90 };
        const left = supportCardRect(slot, 90, 8, 1920, 300, 230, 8);
        assert.equals(98, left.y);
        assert.isTrue(8 + left.x >= 0, '不超出左緣');
        const farRight = supportCardRect({ x: 1500, y: 0, width: 300, height: 90 }, 90, 8, 1920, 300, 230, 8);
        assert.isTrue(8 + farRight.x + farRight.width <= 1920, '不超出右緣');
        const wide = supportCardRect(slot, 90, 8, 200, 300, 230, 8);
        assert.equals(200, wide.width);
    });

    suite.test('文字截字：超寬加省略號、不超寬原樣', () => {
        assert.equals('關羽', clipTextToWidth('關羽', 20, 100));
        const clipped = clipTextToWidth('Strategist of the Northern Army', 20, 100);
        assert.isTrue(clipped.endsWith('…') && clipped.length < 31);
        assert.equals('', clipTextToWidth('abc', 20, 0));
    });

    suite.test('四語系：底排與彈卡 key 齊全、不是占位、無「AI」「系統」字樣', () => {
        const keys = [
            ...SUPPORT_ROLES.map((r) => `battle.support.role.${r}`), ...SUPPORT_ROLES.map((r) => `battle.support.short.${r}`),
            'battle.support.empty', 'battle.support.summary.gap', 'battle.support.summary.env', 'battle.support.summary.envNone', 'battle.support.summary.sep',
            'battle.support.summary.staff', 'battle.support.summary.logistics', 'battle.support.badge.disabled',
            'battle.support.card.stats', 'battle.support.card.tactics', 'battle.support.card.buffs', 'battle.support.card.none',
            'battle.support.card.cooling', 'battle.support.card.disabled', 'battle.support.card.activate', 'battle.support.card.close',
            'battle.support.enemy.title', 'battle.support.enemy.side',
        ];
        for (const lang of LANGS) {
            const loc = json(`assets/resources/i18n/${lang}.json`);
            for (const k of keys) {
                assert.isTrue(typeof loc[k] === 'string' && loc[k].trim().length > 0, `${lang} 缺 ${k}`);
                assert.isFalse(/^\[?(TODO|XX|\?\?)/i.test(loc[k]), `${lang} ${k} 是占位`);
                assert.isFalse(/\bAI\b|系統|系统|システム/.test(loc[k]), `${lang} ${k} 出現 AI／系統字樣`);
            }
            assert.isTrue(loc['battle.support.summary.staff'].includes('{0}') && loc['battle.support.summary.staff'].includes('{1}'), `${lang} 參謀官摘要缺佔位`);
            assert.isTrue(loc['battle.support.card.stats'].includes('{3}'), `${lang} 屬性列缺佔位`);
        }
    });

    suite.test('頂部不再有參謀官／後勤官 chip；敵方軍師 chip 只在有軍師時才建立', () => {
        const hud = read('assets/scripts/ui/components/BattleHUDComposite.ts');
        assert.isFalse(/Chip.*(參謀官|後勤官)|(參謀官|後勤官).*Chip/.test(hud), '頂部不應有我方輔助將領 chip');
        assert.contains(hud, 'setEnemyStrategist(info: EnemyStrategistInfo | null)');
        assert.contains(hud, 'if (!this._enemyStrategist) return;');
        const chip = read('assets/scripts/ui/components/BattleEnemyStrategistChip.ts');
        assert.contains(chip, "if (!this._info) { this.node.active = false; return; }");
        assert.contains(chip, 'isEnemy: true');
        const scene = read('assets/scripts/battle/views/BattleScene.ts');
        assert.contains(scene, 'setEnemyStrategist?.(');
    });

    suite.test('接線與層級：疊在智謀條之上、不撐滿 Canvas、只有槽有觸控監聽、棋盤相機視口讓位', () => {
        const init = read('assets/scripts/battle/views/BattleUIInitializer.ts');
        assert.contains(init, 'export function ensureSupportRow');
        assert.contains(init, 'node.setSiblingIndex(belowNode.getSiblingIndex() + 1)');
        const scene = read('assets/scripts/battle/views/BattleScene.ts');
        assert.contains(scene, 'ensureSupportRow(canvas, this.sceneContext.strategistHud?.node ?? null)');
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.contains(bridge, 'this._syncSupportRow(hudInput.environmentBonus ?? \'\')');
        assert.contains(bridge, 'getSortieSupportSummary(pg.id)');
        const comp = read('assets/scripts/ui/components/BattleSupportRowComposite.ts');
        assert.contains(comp, 'root.on(Node.EventType.TOUCH_END');
        assert.isFalse(/BlockInputEvents/.test(comp), '底排不得攔截棋盤觸控');
        assert.isFalse(/cam.rects*=/.test(comp), '底排不得改動主相機視口（棋盤格須與地板美術貼合）');
        assert.contains(comp, 'BATTLE_SUPPORT_ROW_PATH');
    });

    return suite;
}
