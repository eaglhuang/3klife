/**
 * BattleWeatherFx.test.ts — 戰場天氣視覺層資料與粒子推進（PROG-2-10393）
 */
import { assert, TestSuite } from './TestRunner';
import { Weather } from '../assets/scripts/shared/CommonEnums';
import {
    WEATHER_FX_MAX_BLOBS,
    WEATHER_FX_MAX_DOTS,
    WEATHER_FX_MAX_RIPPLES,
    WEATHER_FX_MAX_STREAKS,
    WEATHER_LINE_PX_MAX,
    WEATHER_LINE_PX_MIN,
    WEATHER_LINE_PX_PER_FRAME_H,
    WeatherFxConfig,
    WEATHER_MIN_STREAK_PX,
    collectStreaksByTone,
    isBlobOnScreen,
    isDotDrawable,
    weatherDrawLoad,
    applySmallScreen,
    clampStreakTail,
    createFlashState,
    flashEnvelope,
    parseFxColor,
    parseWeatherFxConfig,
    rippleAlphaNow,
    rippleProgress,
    resolveWeatherFxSpec,
    spawnWeatherParticles,
    stepFlash,
    stepWeatherParticles,
    streakDirection,
    weatherFxTierFor,
    weatherMinDesignSize,
    weatherPhysicalPx,
    weatherPlayfieldSize,
} from '../assets/scripts/battle/shared/BattleWeatherFx';

function loadJson(rel: string): unknown {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
}

const CONFIG = parseWeatherFxConfig(loadJson('assets/resources/data/battle-weather-fx.json')) as WeatherFxConfig;
const W = 1920;
const H = 1080;

export function createBattleWeatherFxSuite(): TestSuite {
    const suite = new TestSuite('BattleWeatherFx');

    suite.test('資料檔可解析，規格六種天氣都有設定', () => {
        assert.isTrue(CONFIG !== null, '解析成功');
        for (const code of Object.values(Weather)) {
            assert.isTrue(!!CONFIG.weathers[code], `${code} 有設定`);
            assert.isTrue(resolveWeatherFxSpec(CONFIG, code, 'high') !== null, `${code} 有視覺效果`);
        }
    });

    suite.test('整份壞掉回傳 null；缺欄位補預設；顏色格式錯回白色', () => {
        assert.isTrue(parseWeatherFxConfig(null) === null);
        assert.isTrue(parseWeatherFxConfig({}) === null);
        const c = parseWeatherFxConfig({ weathers: { RAINY: { streaks: { count: 5 } } } }) as WeatherFxConfig;
        assert.equals(5, c.weathers.RAINY.streaks?.count, '數量');
        assert.isTrue((c.weathers.RAINY.streaks?.width ?? 0) > 0, '寬度補預設');
        assert.equals(1, c.tiers.high.countScale);
        assert.equals(255, parseFxColor('red').r);
        assert.equals(0x1c, parseFxColor('#1c2c46').r);
    });

    suite.test('未知天氣或沒有效果回傳 null', () => {
        assert.isTrue(resolveWeatherFxSpec(CONFIG, 'SNOWY', 'high') === null);
        const c = parseWeatherFxConfig({ weathers: { EMPTY: {} } }) as WeatherFxConfig;
        assert.isTrue(resolveWeatherFxSpec(c, 'EMPTY', 'high') === null);
    });

    suite.test('低畫質粒子數少於高畫質、推進間隔約 30Hz；上限夾住', () => {
        const hi = resolveWeatherFxSpec(CONFIG, Weather.Rain, 'high')!;
        const lo = resolveWeatherFxSpec(CONFIG, Weather.Rain, 'low')!;
        assert.isTrue((lo.streaks?.count ?? 0) < (hi.streaks?.count ?? 0), '雨絲變少');
        assert.equals(0, hi.stepIntervalSec);
        assert.isTrue(lo.stepIntervalSec > 1 / 61 && lo.stepIntervalSec < 1 / 20, '約 30Hz');
        const big = parseWeatherFxConfig({ weathers: { X: { streaks: { count: 9999 }, dots: { count: 9999 }, blobs: { count: 9999 } } } }) as WeatherFxConfig;
        const s = resolveWeatherFxSpec(big, 'X', 'high')!;
        assert.equals(WEATHER_FX_MAX_STREAKS, s.streaks?.count);
        assert.equals(WEATHER_FX_MAX_DOTS, s.dots?.count);
        assert.equals(WEATHER_FX_MAX_BLOBS, s.blobs?.count);
    });

    suite.test('每種天氣的粒子總數受控（手機記憶體）：高畫質 ≤ 190、低畫質 ≤ 90', () => {
        for (const code of Object.values(Weather)) {
            for (const [tier, cap] of [['high', 190], ['low', 90]] as const) {
                const s = resolveWeatherFxSpec(CONFIG, code, tier)!;
                const total = (s.streaks?.count ?? 0) + (s.dots?.count ?? 0) + (s.blobs?.count ?? 0);
                assert.isTrue(total <= cap, `${code}/${tier} 共 ${total}`);
            }
        }
    });

    suite.test('畫質檔位：手機走 low，網址參數可強制', () => {
        assert.equals('high', weatherFxTierFor(false));
        assert.equals('low', weatherFxTierFor(true));
        assert.equals('low', weatherFxTierFor(false, 'low'));
        assert.equals('high', weatherFxTierFor(true, 'high'));
    });

    suite.test('固定種子：兩次撒點相同；數量、範圍與規格一致', () => {
        const spec = resolveWeatherFxSpec(CONFIG, Weather.Windy, 'high')!;
        const a = spawnWeatherParticles(spec, W, H, 7);
        const b = spawnWeatherParticles(spec, W, H, 7);
        assert.lengthEquals(spec.streaks!.count, a.streaks);
        assert.lengthEquals(spec.dots!.count, a.dots);
        assert.equals(a.streaks[3].x, b.streaks[3].x);
        for (const p of a.streaks) assert.inRange(p.len, spec.streaks!.length.min, spec.streaks!.length.max, '長度');
        for (const p of a.dots) assert.inRange(p.size, spec.dots!.size.min, spec.dots!.size.max, '大小');
    });

    suite.test('推進後粒子仍在區域邊界內（繞回）、數量不變', () => {
        for (const code of Object.values(Weather)) {
            const spec = resolveWeatherFxSpec(CONFIG, code, 'high')!;
            const ps = spawnWeatherParticles(spec, W, H, 3);
            const before = [ps.streaks.length, ps.dots.length, ps.blobs.length];
            for (let i = 0; i < 600; i++) stepWeatherParticles(ps, spec, W, H, 1 / 60);
            assert.equals(before.join(','), [ps.streaks.length, ps.dots.length, ps.blobs.length].join(','), `${code} 數量`);
            for (const p of ps.streaks) { assert.inRange(p.x, -W / 2 - 130, W / 2 + 130, `${code} 雨絲 x`); assert.inRange(p.y, -H / 2 - 130, H / 2 + 130, `${code} 雨絲 y`); }
            for (const p of ps.dots) { assert.inRange(p.x, -W / 2 - 25, W / 2 + 25, `${code} 點 x`); assert.inRange(p.y, -H / 2 - 25, H / 2 + 25, `${code} 點 y`); }
        }
    });

    suite.test('雨往下（y 變小）；大風往右（x 變大）', () => {
        const rain = resolveWeatherFxSpec(CONFIG, Weather.Rain, 'high')!;
        const rd = streakDirection(rain.streaks!.angleDeg);
        assert.isTrue(rd.dy < -0.9 && rd.dx > 0, '雨斜下');
        const wind = resolveWeatherFxSpec(CONFIG, Weather.Windy, 'high')!;
        const wd = streakDirection(wind.streaks!.angleDeg);
        assert.isTrue(wd.dx > 0.95, '風橫向');
    });

    suite.test('低畫質累積推進與逐幀推進位移一致', () => {
        const spec = resolveWeatherFxSpec(CONFIG, Weather.Rain, 'low')!;
        const a = spawnWeatherParticles(spec, W, H, 5);
        const b = spawnWeatherParticles(spec, W, H, 5);
        for (let i = 0; i < 6; i++) stepWeatherParticles(a, spec, W, H, 1 / 60);
        stepWeatherParticles(b, spec, W, H, 6 / 60);
        assert.isTrue(Math.abs(a.streaks[0].y - b.streaks[0].y) < 1e-6, '位移一致');
    });

    suite.test('雷閃：只在雷雨有資料；閃光時段內透明度不超過上限，結束回 0 並重排下一次', () => {
        assert.isTrue(resolveWeatherFxSpec(CONFIG, Weather.Rain, 'high')!.flash === null, '一般雨沒有雷閃');
        const spec = resolveWeatherFxSpec(CONFIG, Weather.Thunder, 'high')!.flash!;
        const st = createFlashState(spec, 11);
        let flashes = 0;
        let prevActive = false;
        let peak = 0;
        for (let i = 0; i < 60 * 60; i++) {
            const a = stepFlash(st, spec, 1 / 60);
            assert.inRange(a, 0, spec.alpha + 1e-9, '透明度');
            peak = Math.max(peak, a);
            if (a > 0 && !prevActive) flashes++;
            prevActive = a > 0;
        }
        assert.isTrue(flashes >= 5 && flashes <= 20, `60 秒閃 ${flashes} 次`);
        assert.isTrue(peak > spec.alpha * 0.7, '有大閃');
        assert.equals(0, flashEnvelope(0));
        assert.equals(0, flashEnvelope(1));
    });

    suite.test('雪與風沙資料可解析；雪只有小點、風沙有線條與小點，皆在上限內且近水平', () => {
        const snow = resolveWeatherFxSpec(CONFIG, 'SNOW', 'high');
        const sand = resolveWeatherFxSpec(CONFIG, 'SANDSTORM', 'high');
        assert.isTrue(snow !== null && snow.dots !== null && snow.streaks === null, '雪只有小點');
        assert.isTrue(sand !== null && sand.streaks !== null && sand.dots !== null, '風沙有線條與小點');
        assert.isTrue(snow!.dots!.count <= WEATHER_FX_MAX_DOTS, '雪點數不超過上限');
        assert.isTrue(sand!.streaks!.count <= WEATHER_FX_MAX_STREAKS && sand!.dots!.count <= WEATHER_FX_MAX_DOTS, '風沙不超過上限');
        const { dy } = streakDirection(sand!.streaks!.angleDeg);
        assert.isTrue(Math.abs(dy) < 0.2, '風沙線條近水平');
        const lowSnow = resolveWeatherFxSpec(CONFIG, 'SNOW', 'low');
        assert.isTrue(lowSnow !== null && lowSnow.dots!.count < snow!.dots!.count, '低畫質粒子變少');
    });

    suite.test('雪有外緣光暈且小點放大（PROG-2-10461 R5c）；風沙的線條與塵點夠粗夠快', () => {
        const snow = resolveWeatherFxSpec(CONFIG, 'SNOW', 'high');
        assert.isTrue(!!snow?.dots?.halo, '雪有光暈');
        assert.isTrue((CONFIG.weathers.SNOW.dots?.size.min ?? 0) >= 7, '雪小點至少 7 像素');
        const sand = resolveWeatherFxSpec(CONFIG, 'SANDSTORM', 'high');
        assert.isTrue((sand?.streaks?.speed.min ?? 0) >= 1300, '風沙線條速度夠快');
    });

    suite.test('小視窗分級：寬度 ≤ 門檻時線條加粗、小點放大、透明度提高；大視窗與無規則原樣', () => {
        assert.isTrue(CONFIG.smallScreen !== null, '資料檔有 smallScreen 規則');
        const base = resolveWeatherFxSpec(CONFIG, 'SANDSTORM', 'high')!;
        const small = applySmallScreen(base, CONFIG.smallScreen, 812)!;
        const big = applySmallScreen(base, CONFIG.smallScreen, 1920)!;
        assert.isTrue(small.streaks!.width > base.streaks!.width, '小視窗線寬變粗');
        assert.isTrue(small.dots!.size.min > base.dots!.size.min, '小視窗小點變大');
        assert.isTrue(small.streaks!.alpha.max >= base.streaks!.alpha.max && small.streaks!.alpha.max <= 1, '小視窗透明度提高但不超過 1');
        assert.isTrue(big === base, '大視窗原樣回傳');
        assert.isTrue(applySmallScreen(base, null, 812) === base, '無規則原樣回傳');
        assert.isTrue(applySmallScreen(null, CONFIG.smallScreen, 812) === null, '無規格回傳 null');
        assert.isTrue(parseWeatherFxConfig({ weathers: {}, smallScreen: { maxFrameWidth: 0 } })?.smallScreen === null, '門檻 0 視為未設定');
    });

    suite.test('大風：橫向線條數量足夠、近水平，並有暖色塵粒', () => {
        const wind = resolveWeatherFxSpec(CONFIG, 'WINDY', 'high');
        assert.isTrue(wind !== null && wind.streaks !== null && wind.dots !== null, '大風有線條與塵粒');
        assert.isTrue(wind!.streaks!.count >= 40, `大風線條至少 40 條（實際 ${wind!.streaks!.count}）`);
        const { dy } = streakDirection(wind!.streaks!.angleDeg);
        assert.isTrue(Math.abs(dy) < 0.2, '大風線條近水平');
        const low = resolveWeatherFxSpec(CONFIG, 'WINDY', 'low');
        assert.isTrue(low!.streaks!.count >= 24, `手機低畫質大風仍有至少 24 條（實際 ${low!.streaks!.count}）`);
    });

    suite.test('粒子種類依天氣：雨有雨絲與漣漪；晴只有浮塵；大風無漣漪', () => {
        const rain = resolveWeatherFxSpec(CONFIG, 'RAINY', 'high')!;
        assert.isTrue(rain.streaks !== null && rain.ripples !== null, '雨有雨絲＋漣漪');
        const sun = resolveWeatherFxSpec(CONFIG, 'SUNNY', 'high')!;
        assert.isTrue(sun.streaks === null && sun.ripples === null && sun.dots !== null, '晴只有浮塵');
        assert.isTrue(resolveWeatherFxSpec(CONFIG, 'WINDY', 'high')!.ripples === null, '大風沒有漣漪');
        const ps = spawnWeatherParticles(rain, W, H, 9);
        assert.equals(rain.ripples!.count, ps.ripples.length, '漣漪撒點數量等於規格');
        assert.equals(0, spawnWeatherParticles(sun, W, H, 9).streaks.length, '晴不撒線條');
    });

    suite.test('漣漪數量有硬上限；擴散完會重生且數量不變；透明度與半徑合理', () => {
        const bogus = parseWeatherFxConfig({ weathers: { RAINY: { ripples: { count: 500, color: '#ffffff' } } } }) as WeatherFxConfig;
        const capped = resolveWeatherFxSpec(bogus, 'RAINY', 'high')!;
        assert.equals(WEATHER_FX_MAX_RIPPLES, capped.ripples!.count, '超量資料被夾到上限');
        const rain = resolveWeatherFxSpec(CONFIG, 'RAINY', 'high')!;
        const ps = spawnWeatherParticles(rain, W, H, 4);
        const n = ps.ripples.length;
        for (let i = 0; i < 900; i++) stepWeatherParticles(ps, rain, W, H, 1 / 30);
        assert.equals(n, ps.ripples.length, '推進後漣漪數量不變');
        for (const p of ps.ripples) {
            assert.isTrue(p.age >= 0 && p.age < p.life, '年齡在壽命內');
            const a = rippleAlphaNow(p);
            assert.isTrue(a >= 0 && a <= 1, '透明度 0~1');
            assert.isTrue(rippleProgress(p) >= 0 && rippleProgress(p) <= 1, '進度 0~1');
        }
    });

    suite.test('線寬依畫面高度：1080 高約 2.4px、低高度夾在下限 2px、極高夾在上限 3.2px', () => {
        const at1080 = weatherPhysicalPx(1080, WEATHER_LINE_PX_PER_FRAME_H, WEATHER_LINE_PX_MIN, WEATHER_LINE_PX_MAX);
        assert.inRange(at1080, 2.3, 2.5, '1080 高物理線寬');
        assert.equals(WEATHER_LINE_PX_MIN, weatherPhysicalPx(375, WEATHER_LINE_PX_PER_FRAME_H, WEATHER_LINE_PX_MIN, WEATHER_LINE_PX_MAX), '375 高夾在下限');
        assert.equals(WEATHER_LINE_PX_MAX, weatherPhysicalPx(4000, WEATHER_LINE_PX_PER_FRAME_H, WEATHER_LINE_PX_MIN, WEATHER_LINE_PX_MAX), '超高夾在上限');
        assert.equals(WEATHER_LINE_PX_MIN, weatherPhysicalPx(0, WEATHER_LINE_PX_PER_FRAME_H, WEATHER_LINE_PX_MIN, WEATHER_LINE_PX_MAX), '取不到高度用下限');
        // 1080 且 scale=1：雨絲設計寬 1.8 → 有效線寬取兩者較大，應落在 2～3.2px
        const rainDesign = resolveWeatherFxSpec(CONFIG, 'RAINY', 'high')!.streaks!.width;
        const rainEffective = Math.max(rainDesign, weatherMinDesignSize(at1080, 1));
        assert.isTrue(rainEffective >= 2 && rainEffective <= 3.2, `1080 雨絲約 ${rainEffective.toFixed(2)}px`);
        // 812x375（scale≈0.347，倍率 2.5）：下限只往上托、不把既有加粗效果變細
        const scale = 375 / 1080;
        const mul = 2.5;
        const small = applySmallScreen(resolveWeatherFxSpec(CONFIG, 'WINDY', 'high')!, CONFIG.smallScreen, 812)!;
        const oldPhysical = small.streaks!.width * mul * scale;
        const lineMin = weatherMinDesignSize(weatherPhysicalPx(375, WEATHER_LINE_PX_PER_FRAME_H, WEATHER_LINE_PX_MIN, WEATHER_LINE_PX_MAX), scale);
        const newPhysical = Math.max(small.streaks!.width * mul, lineMin) * scale;
        assert.isTrue(newPhysical >= oldPhysical - 1e-9, `812 不變細：新 ${newPhysical.toFixed(2)}px ≥ 舊 ${oldPhysical.toFixed(2)}px`);
        assert.isTrue(newPhysical >= 2 - 1e-9, `812 物理線寬至少 2px（實際 ${newPhysical.toFixed(2)}px）`);
    });

    suite.test('粒子可視區：畫布比設計寬（812 黑邊）時只用設計範圍；畫布較小時用畫布', () => {
        assert.equals(1920, weatherPlayfieldSize(2340, 1080, 1920, 1080).w, '露出黑邊時寬度夾回設計寬');
        assert.equals(1080, weatherPlayfieldSize(2340, 1400, 1920, 1080).h, '高度也夾回設計高');
        assert.equals(1500, weatherPlayfieldSize(1500, 900, 1920, 1080).w, '畫布較窄用畫布寬');
        assert.equals(1600, weatherPlayfieldSize(1600, 900, 0, 0).w, '無設計解析度用畫布');
    });

    suite.test('尾巴與粒子不進黑邊：線條尾端夾在可視區內；大風與雨推進後頭尾都在區內', () => {
        const hw = 960;
        const hh = 540;
        const tail = clampStreakTail(-hw + 10, 0, 1, 0, 120, hw, hh);
        assert.equals(-hw, tail.x, '尾巴超出左緣時夾在左緣');
        const tail2 = clampStreakTail(0, hh - 5, 0, -1, 60, hw, hh);
        assert.equals(hh, tail2.y, '尾巴超出上緣時夾在上緣');
        for (const code of ['WINDY', 'RAINY', 'SUNNY', 'SANDSTORM', 'SNOW', 'FOG']) {
            const spec = resolveWeatherFxSpec(CONFIG, code, 'high')!;
            const ps = spawnWeatherParticles(spec, hw * 2, hh * 2, 11);
            for (let i = 0; i < 900; i++) stepWeatherParticles(ps, spec, hw * 2, hh * 2, 1 / 30);
            for (const p of ps.streaks) {
                assert.inRange(p.x, -hw, hw, `${code} 線條頭 x`);
                assert.inRange(p.y, -hh, hh, `${code} 線條頭 y`);
            }
            for (const p of ps.dots) {
                assert.inRange(p.x, -hw, hw, `${code} 小點 x`);
                assert.inRange(p.y, -hh, hh, `${code} 小點 y`);
            }
            for (const p of ps.blobs) {
                assert.inRange(p.x, -hw, hw, `${code} 霧團 x`);
            }
        }
    });

    suite.test('晴天浮塵略增但在低畫質上限內（手機 low 總數 ≤ 15）', () => {
        const sun = resolveWeatherFxSpec(CONFIG, 'SUNNY', 'high')!;
        assert.isTrue(sun.dots!.count >= 20, `晴天高畫質浮塵至少 20 顆（實際 ${sun.dots!.count}）`);
        const sunLow = resolveWeatherFxSpec(CONFIG, 'SUNNY', 'low')!;
        assert.isTrue(sunLow.dots!.count <= 15, `晴天手機 low 浮塵 ≤ 15（實際 ${sunLow.dots!.count}）`);
        assert.isTrue(sunLow.dots!.count <= WEATHER_FX_MAX_DOTS, '未超過小點硬上限');
    });

    suite.test('粒子上限由 json limits 控制；缺欄位或填壞用預設常數（PROG-2-11010）', () => {
        assert.equals(WEATHER_FX_MAX_STREAKS, CONFIG.limits.maxStreaks);
        assert.equals(WEATHER_FX_MAX_DOTS, CONFIG.limits.maxDots);
        assert.equals(WEATHER_FX_MAX_BLOBS, CONFIG.limits.maxBlobs);
        const bare = parseWeatherFxConfig({ weathers: {} })!;
        assert.equals(WEATHER_FX_MAX_STREAKS, bare.limits.maxStreaks);
        const bad = parseWeatherFxConfig({ weathers: {}, limits: { maxStreaks: 0, maxDots: 'x', maxBlobs: 3.9 } })!;
        assert.equals(WEATHER_FX_MAX_STREAKS, bad.limits.maxStreaks);
        assert.equals(WEATHER_FX_MAX_DOTS, bad.limits.maxDots);
        assert.equals(3, bad.limits.maxBlobs);
        const tight = parseWeatherFxConfig({ countScale: 1, limits: { maxStreaks: 20 }, weathers: { X: { streaks: { count: 99 } } } })!;
        assert.equals(20, resolveWeatherFxSpec(tight, 'X', 'high')!.streaks!.count);
    });

    suite.test('減少動態：雷閃透明度 ×0.4，其餘規格不變（PROG-2-12070）', () => {
        const base = resolveWeatherFxSpec(CONFIG, Weather.Thunder, 'high')!.flash!;
        const rm = resolveWeatherFxSpec(CONFIG, Weather.Thunder, 'high', { reduceMotion: true })!.flash!;
        assert.isTrue(Math.abs(rm.alpha - base.alpha * 0.4) < 1e-9, `${rm.alpha} vs ${base.alpha}`);
        assert.equals(base.durationSec, rm.durationSec, '時長不變');
    });

    suite.test('減少動態：粒子數與重繪圖元都下降、推進間隔至少 30Hz；種類不變（PROG-2-11010）', () => {
        for (const code of Object.values(Weather)) {
            for (const tier of ['high', 'low'] as const) {
                const base = resolveWeatherFxSpec(CONFIG, code, tier)!;
                const rm = resolveWeatherFxSpec(CONFIG, code, tier, { reduceMotion: true })!;
                assert.isTrue(rm.stepIntervalSec >= CONFIG.reduceMotion.stepIntervalSec, `${code}/${tier} 間隔`);
                assert.equals(!!base.streaks, !!rm.streaks, `${code}/${tier} 線條種類不變`);
                assert.equals(!!base.dots, !!rm.dots, `${code}/${tier} 小點種類不變`);
                assert.equals(!!base.blobs, !!rm.blobs, `${code}/${tier} 霧團種類不變`);
                assert.equals(!!base.ripples, !!rm.ripples, `${code}/${tier} 漣漪種類不變`);
                assert.equals(!!base.tint, !!rm.tint, `${code}/${tier} 色罩不變`);
                assert.equals(!!base.flash, !!rm.flash, `${code}/${tier} 雷閃不變`);
                assert.isTrue(weatherDrawLoad(rm).total <= weatherDrawLoad(base).total, `${code}/${tier} 圖元不增`);
                if (rm.streaks) assert.equals(base.streaks!.color.r, rm.streaks.color.r, '顏色不變');
            }
        }
        const rain = resolveWeatherFxSpec(CONFIG, Weather.Rain, 'high')!;
        const rainRm = resolveWeatherFxSpec(CONFIG, Weather.Rain, 'high', { reduceMotion: true })!;
        assert.isTrue(weatherDrawLoad(rainRm).total < weatherDrawLoad(rain).total * 0.6, '雨天減少動態圖元明顯下降');
    });

    suite.test('粒子分檔剔除：透明或夾制後趨近 0 的線條不畫；其餘一趟分到三檔（PROG-2-11010）', () => {
        const spec = resolveWeatherFxSpec(CONFIG, Weather.Rain, 'high')!;
        const ps = spawnWeatherParticles(spec, W, H, 7);
        const buckets: number[][] = [[], [], []];
        const n = collectStreaksByTone(ps, spec.streaks!, W / 2, H / 2, buckets);
        assert.equals(buckets[0].length + buckets[1].length + buckets[2].length, n);
        assert.isTrue(n <= ps.streaks.length && n > 0);
        // 重用同一組陣列：第二次呼叫不累加
        assert.equals(n, collectStreaksByTone(ps, spec.streaks!, W / 2, H / 2, buckets));
        assert.equals(n, buckets[0].length + buckets[1].length + buckets[2].length);
        // 頭停在右上角且往右上伸的尾巴夾回角落 → 長度 0 → 剔除
        const corner = { ...ps, streaks: [{ x: W / 2, y: H / 2, len: 30, speed: 1000, tone: 1 }] };
        const flat = { ...spec.streaks!, angleDeg: 0 };
        assert.equals(0, collectStreaksByTone(corner, flat, W / 2, H / 2, buckets));
        assert.isTrue(WEATHER_MIN_STREAK_PX > 0);
        // 整檔透明度為 0 不畫
        const clear = { ...spec.streaks!, alpha: { min: 0, max: 0 } };
        assert.equals(0, collectStreaksByTone(ps, clear, W / 2, H / 2, buckets));
    });

    suite.test('小點透明不畫、霧團完全離畫面不更新（PROG-2-11010）', () => {
        const spec = resolveWeatherFxSpec(CONFIG, 'SUNNY', 'high')!;
        const ps = spawnWeatherParticles(spec, W, H, 3);
        assert.isTrue(ps.dots.every((p) => isDotDrawable(spec.dots!, p)), '正常小點都畫');
        assert.isTrue(!isDotDrawable(spec.dots!, { ...ps.dots[0], alpha: 0 }), '全透明不畫');
        const blob = { x: 0, y: 0, size: 800, alpha: 0.2, vx: 0, vy: 0, phase: 0 };
        assert.isTrue(isBlobOnScreen(blob, W / 2, H / 2));
        assert.isTrue(!isBlobOnScreen({ ...blob, x: W }, W / 2, H / 2), '遠在畫面外');
    });

    suite.test('更新步進：同種子同步長結果一致，粒子數量不變（PROG-2-11010）', () => {
        const spec = resolveWeatherFxSpec(CONFIG, Weather.Thunder, 'low', { reduceMotion: true })!;
        const a = spawnWeatherParticles(spec, W, H, 11);
        const b = spawnWeatherParticles(spec, W, H, 11);
        for (let i = 0; i < 30; i++) {
            stepWeatherParticles(a, spec, W, H, 1 / 30);
            stepWeatherParticles(b, spec, W, H, 1 / 30);
        }
        assert.equals(a.streaks.length, spec.streaks!.count);
        assert.equals(JSON.stringify(a.streaks), JSON.stringify(b.streaks));
    });

    return suite;
}
