/**
 * SeasonShowTexts — 季末天下演出的畫面文字（key → 預設繁中），PROG-2-12240。
 *
 * 純資料，不依賴 cc。畫面層一律 tr(key, zhTW) 取用；新 key 走 i18n-requests/PROG-2-12240.json 申請，
 * 不直接改語系檔。UI 文字不得出現「AI」「系統」字樣（測試把關）。
 */
import { allTalkLines } from './SeasonShowStage';

const BASE: Record<string, string> = {
    'season_show.banner.entry': '{season}將至，天下事——',
    'season_show.demo.season': '冬季',
    'season_show.btn.skipSeg': '略過本段',
    'season_show.btn.skipAll': '全部略過',
    'season_show.btn.speed': '兩倍速',
    'season_show.btn.speedOn': '一倍速',
    'season_show.btn.ack': '知道了',
    'season_show.stamp.urgent': '急',
    'season_show.stamp.rumor': '傳',
    'season_show.stamp.confirmed': '證',
    'season_show.stamp.refuted': '訛',
    'season_show.talk.hint': '點一下人頭，聽聽他們說什麼',
    'season_show.more': '另有 {n} 事',
    'season_show.headline.title': '本季頭條',
    'season_show.reveal.confirmed': '此事後來證實了。',
    'season_show.reveal.refuted': '原來是訛傳。',
    'season_show.closeup.detail': '詳報',
    'season_show.rumor.truth': '聽說{city}有{kind}之事。',
    'season_show.rumor.flip': '據傳{city}{kind}，勝負恰好相反。',
    'season_show.rumor.swap': '據傳{city}{kind}的是另一方人馬。',
    'season_show.rumor.inflate': '據傳{city}{kind}，規模大得驚人。',
    'season_show.rumor.fabricated': '風聲說{city}出了大事。',
    'season_show.kind.war': '戰事',
    'season_show.kind.alliance': '結盟',
    'season_show.kind.truce': '議和',
    'season_show.kind.marriage': '結親',
    'season_show.kind.unrest': '民變',
    'season_show.kind.festival': '節慶',
    'season_show.kind.disaster': '天災',
    'season_show.kind.harvest': '豐收',
    'season_show.kind.city_attacked': '城池遇襲',
    'season_show.kind.city_captured': '失城',
    'season_show.kind.general_died': '名將殞落',
    'season_show.kind.general_captured': '名將被俘',
    'season_show.kind.price_surge': '物價大漲',
    'season_show.kind.raid': '外族劫掠',
    'season_show.kind.other': '天下有事',
    'season_show.action.defend': '調兵守城',
    'season_show.action.askAid': '求援',
    'season_show.action.ransom': '談判贖人',
    'season_show.action.rescue': '派人營救',
    'season_show.action.mourn': '前往祭奠',
    'season_show.action.relief': '開倉賑災',
    'season_show.action.shipGrain': '調糧',
    'season_show.action.sellHigh': '趁價高賣糧',
    'season_show.action.stockpile': '囤積',
    'season_show.action.viewMarket': '看行情',
    'season_show.action.reply': '回信',
    'season_show.action.verify': '派人查證',
};

/** 全部文字（含對話台詞） */
export function allShowTexts(): Record<string, string> {
    const out: Record<string, string> = { ...BASE };
    for (const l of allTalkLines()) out[l.key] = l.zhTW;
    return out;
}

const KNOWN_KINDS = new Set(Object.keys(BASE).filter((k) => k.startsWith('season_show.kind.')).map((k) => k.slice(17)));

export function kindKey(kind: string): string {
    return `season_show.kind.${KNOWN_KINDS.has(kind) ? kind : 'other'}`;
}

export function kindText(kind: string): string {
    return BASE[kindKey(kind)];
}

export function fmt(text: string, params: Record<string, string | number>): string {
    return text.replace(/\{(\w+)\}/g, (_m, k: string) => (k in params ? String(params[k]) : `{${k}}`));
}
