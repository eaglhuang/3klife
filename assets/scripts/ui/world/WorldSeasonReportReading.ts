/** 天下季報的閱讀頁資料（純 TS，不依賴 cc）：把 pickSeasonReport 挑的結果整理成文字列。 */
import type { WorldReportSeasonItem, WorldReportSeasonPick } from '../../core/world/WorldReportSeason';
import type { ReadingData, ReadingRow } from '../reading/ReadingPageModel';

/** 翻譯函式：查不到鍵就用繁中後備字 */
export type SeasonReportTr = (key: string, zhTW: string) => string;

const fill = (s: string, ...args: (string | number)[]): string =>
    args.reduce<string>((out, a, i) => out.split(`{${i}}`).join(String(a)), s);

/** 一場戰事的敘述：結果一句，主君倒與折損有紀錄才接在後面 */
export function seasonReportLine(item: WorldReportSeasonItem, tr: SeasonReportTr): string {
    let head: string;
    if (item.captured || item.outcome === 'captured') head = tr('world.season_report.captured', '{0}攻下了{1}的{2}');
    else if (item.outcome === 'repelled') head = tr('world.season_report.repelled', '{0}攻打{1}的{2}，被擋了回去');
    else if (item.outcome === 'withdrawn') head = tr('world.season_report.withdrawn', '{0}攻打{1}的{2}，撤兵了');
    else if (item.outcome === 'peace') head = tr('world.season_report.peace', '{0}攻打{1}的{2}，議和收兵');
    else head = tr('world.season_report.ongoing', '{0}攻打{1}的{2}');
    const parts = [fill(head, item.attackerName, item.defenderName, item.cityName)];
    if (item.lordFell) parts.push(tr('world.season_report.lord_fell', '此戰有主君倒下'));
    if (item.losses) parts.push(fill(tr('world.report.losses', '折損：攻方 {0}、守方 {1}'), item.losses.attacker, item.losses.defender));
    return parts.join('\n');
}

export function seasonReportReading(pick: WorldReportSeasonPick, tr: SeasonReportTr, backLabel: string): ReadingData {
    const row = (item: WorldReportSeasonItem): ReadingRow => ({ id: item.warId, text: seasonReportLine(item, tr) });
    const rows: ReadingRow[] = [];
    if (pick.show && pick.headline) {
        rows.push({ id: 'headline.title', kind: 'heading', text: tr('world.season_report.headline', '本季大事') }, row(pick.headline));
        if (pick.rest.length > 0) {
            rows.push({ id: 'rest.title', kind: 'heading', text: tr('world.season_report.rest', '其他戰事') }, ...pick.rest.map(row));
        }
    }
    return {
        sub: '',
        columns: rows.length > 0 ? [{ id: 'season', label: tr('world.season_report.title', '天下季報'), rows }] : [],
        back: { node: 'BtnSeasonReportBack', id: 'worldSeasonReport.back', action: 'back', label: backLabel },
        buttons: [],
        empty: tr('world.season_report.empty', '本季沒有戰事'),
    };
}
