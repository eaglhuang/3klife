/**
 * SeasonShowEntry — 季末天下演出的入口輔助（PROG-2-12240）。
 *
 * - openSeasonShowOn(panel, input, extra)：給 WorldMapEntry／大廳結算後呼叫；等同 panel.openSeasonShow。
 * - 開發旗標（只有預覽模式有效）：網址參數 seasonShowDemo=1 → 模組載入 2.5 秒後自動開面板、載入城市資料，用範例資料演一輪（7456 驗收）。
 *   （獨立於 worldMapDemo；不經大廳入口，也不碰 LobbyScene。）
 */
import { PREVIEW } from 'cc/env';
import { JsonAsset, director, resources } from 'cc';
import { createWorldGeo } from '../../core/world/WorldGeo';
import { demoGraded, demoRevealed, demoRumors } from '../../core/world/SeasonShowDemoData';
import type { SeasonShowStageTuning, ShowScriptInput } from '../../core/world/SeasonShowStage';
import type { WorldMapPanel } from './WorldMapPanel';
import type { SeasonShowStartOptions } from './SeasonShowLayer';
import type { SeasonParadeLayer } from './SeasonParadeLayer';
import type { WorldGeo } from './anim/WorldMapContracts';
import { tr } from './anim/WorldMapI18n';

export function openSeasonShowOn(
    panel: WorldMapPanel,
    input: ShowScriptInput,
    extra: Pick<SeasonShowStartOptions, 'seasonLabel' | 'onFinish' | 'onAction'>,
): SeasonParadeLayer | null {
    return panel.openSeasonShow(input, extra);
}

export function seasonShowDemoFlagged(): boolean {
    if (!PREVIEW) return false;
    try {
        const search = (globalThis as { location?: { search?: string } }).location?.search ?? '';
        return /[?&]seasonShowDemo=1(&|$)/.test(search);
    } catch {
        return false;
    }
}

/** 範例資料自動演一輪。 */
export function runSeasonShowDemo(panel: WorldMapPanel): void {
    panel.show();
    resources.load('data/world-geo.v1', JsonAsset, (gErr, gAsset) => {
        if (!gErr && gAsset) {
            try {
                panel.setGeo(createWorldGeo(gAsset.json) as unknown as WorldGeo);
            } catch {
                /* 沒有城市資料就用備用位置 */
            }
        }
        resources.load('data/season-show-tuning', JsonAsset, (err, asset) => {
            if (err || !asset) return;
            openSeasonShowOn(panel, {
                tuning: asset.json as SeasonShowStageTuning,
                graded: demoGraded(),
                rumorRecords: demoRumors(),
                revealed: demoRevealed(),
            }, { seasonLabel: tr('season_show.demo.season', '冬季') });
        });
    });
}

/**
 * 模組載入時呼叫一次。
 * - 一律註冊 7456 console 掛鉤：__seasonShowDemo()（開面板並演一輪）。
 * - 有 ?seasonShowDemo=1 旗標：等進到大廳場景（最多 5 分鐘）後自動演一次。
 */
export function installSeasonShowDemoHook(mount: () => WorldMapPanel | null): void {
    const run = (): void => {
        const panel = mount();
        if (panel) runSeasonShowDemo(panel);
    };
    (globalThis as { __seasonShowDemo?: () => void }).__seasonShowDemo = run;
    if (!seasonShowDemoFlagged()) return;
    let tries = 0;
    const timer = setInterval(() => {
        tries++;
        const name = director.getScene()?.name ?? '';
        if (name.indexOf('Lobby') >= 0) {
            clearInterval(timer);
            setTimeout(run, 2500);
        } else if (tries > 300) {
            clearInterval(timer);
        }
    }, 1000);
}
