/**
 * red-letter-web/season-check.js — 季節詞與季節設定是否相符（純函式，audit 與測試共用）
 *
 * 規則：
 *   - 信文裡的季節詞（下表）只能屬於「這封信的季節」。
 *   - 段落池與主線原文都要能在四季任一季通過；要寫季節詞就用 {seasonWord}（由 segments.seasonWords 代入）。
 *   - 主線原文不寫死季節：寫死「春」的主線，在夏季設定下就會報錯。
 *
 * 用法：
 *   checkSeasonWords(content) → { errors: [{ where, season, text, found }] }
 *   content 形狀同 build.readContent()（sample、segments）。
 */
'use strict';

/** 各季的季節詞（只列明顯的季節用語；多字詞優先，避免誤判） */
const SEASON_PHRASES = {
    spring: ['春寒', '春天', '春日', '春風', '春雨', '春暖', '開春', '春意', '春光', '初春', '暮春', '踏青', '桃花', '新芽'],
    summer: ['暑氣', '暑熱', '酷暑', '盛夏', '夏天', '夏日', '夏夜', '初夏', '炎熱', '炎炎', '熱浪', '消暑', '蟬鳴'],
    autumn: ['秋風', '秋天', '秋日', '秋涼', '秋夜', '初秋', '深秋', '轉涼', '天涼', '涼意', '落葉', '紅葉', '桂花', '中秋', '菊花'],
    winter: ['冬寒', '冬天', '冬日', '寒冬', '冬夜', '隆冬', '下雪', '飄雪', '雪地', '雪花', '結霜', '結冰', '爐火', '火爐', '寒風', '臘月', '年關'],
};
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];

/**
 * 天氣字（總PM 第 2 點）：冷、熱、雪、雨季、盛夏、風大。只能在列出的季節說，其餘季節不選。
 * 同表見 RedLetterComposer.ts SEASON_SENSITIVE（兩處要一起改）。
 */
const SEASON_SENSITIVE = [
    { re: /天冷|好冷|冷風|天寒|寒意|添衣|添件衣|加件外衣|多加件|保暖/, allowed: ['spring', 'autumn', 'winter'], label: '冷' },
    { re: /天熱|好熱|太熱|熱死|悶熱|乘涼|夏天天熱/, allowed: ['summer'], label: '熱' },
    { re: /下雪|飄雪|積雪|雪地|雪花/, allowed: ['winter'], label: '雪' },
    { re: /雨季|梅雨|雨水多/, allowed: ['spring', 'summer'], label: '雨季' },
    { re: /風大|風很大|風太大/, allowed: ['spring', 'autumn', 'winter'], label: '風大' },
];

/** 天氣字：回傳文字裡違反本季的天氣字（[{ label }]） */
function weatherWrongIn(text, season) {
    return SEASON_SENSITIVE.filter((r) => r.re.test(text) && r.allowed.indexOf(season) < 0).map((r) => ({ season: r.label, phrase: r.label }));
}

/**
 * 點心／飲品名（總PM 裁定 1）：桂花糕、桂花酥、菊花茶、梅子湯這類食物名四季都有，不算季節詞。
 * 比對季節詞前先把這些名字從文字拿掉；只有講花開、花香（桂花開了、桂花香、賞桂）才仍標秋季。
 * 清單依 red-letter-segments.json 實際出現的食物名列，另加總PM 點名的菊花茶、梅子湯。
 */
const FOOD_NAMES_EXEMPT = ['桂花糕', '桂花酥', '菊花茶', '梅子湯', '酸梅湯'];

/** 找出文字裡的季節詞：先排除點心名（FOOD_NAMES_EXEMPT），回傳 [{ season, phrase }] */
function seasonPhrasesIn(text) {
    let scan = text;
    for (const food of FOOD_NAMES_EXEMPT) scan = scan.split(food).join('');
    const found = [];
    for (const season of SEASONS) {
        for (const phrase of SEASON_PHRASES[season]) {
            if (scan.indexOf(phrase) >= 0) found.push({ season, phrase });
        }
    }
    return found;
}

/**
 * 檢查一段文字在某一季是否相符：先代入 {seasonWord}，再找季節詞。
 * 只要出現「不是這一季」的季節詞就算錯。
 */
function checkTextForSeason(text, season, seasonWords) {
    const rendered = text.split('{seasonWord}').join(seasonWords[season] || '');
    return seasonPhrasesIn(rendered).filter((f) => f.season !== season).concat(weatherWrongIn(rendered, season));
}

/**
 * 全檢：主線原文與段落池、回法的反應句。每段都要在四季皆通過。
 * 回傳 { errors }；errors 為空即通過。
 */
function checkSeasonWords(content) {
    const errors = [];
    const seasonWords = content.segments.seasonWords;
    const check = (where, text, tag) => {
        if (typeof text !== 'string' || text.length === 0) return;
        // 段落有季節標籤（spring 等）就只需在該季通過；標 any 或沒標就要四季皆通過
        const seasons = tag && tag !== 'any' ? [tag] : SEASONS;
        for (const season of seasons) {
            const bad = checkTextForSeason(text, season, seasonWords);
            if (bad.length > 0) {
                errors.push({ where, season, text, found: bad.map((f) => f.phrase) });
            }
        }
    };

    for (const ch of content.sample.characters) {
        for (const letter of ch.letters) {
            check(`main.${ch.characterId}.${letter.letterNo}`, letter.bodyZh);
            if (letter.alternateOpening) check(`main.${ch.characterId}.${letter.letterNo}.alt`, letter.alternateOpening.bodyZh);
            for (const c of letter.choices) check(`main.${ch.characterId}.${letter.letterNo}.${c.id}.react`, c.reactZh);
        }
    }
    for (const [pid, slots] of Object.entries(content.segments.people)) {
        for (const [slot, list] of Object.entries(slots)) {
            for (const seg of list) check(`seg.${pid}.${slot}.${seg.id}`, seg.text, seg.season);
        }
    }
    for (const [pid, list] of Object.entries(content.segments.coldChoices || {})) {
        for (const c of list) check(`cold.${pid}.${c.id}.react`, c.reactZh);
    }
    for (const [pid, byChoice] of Object.entries(content.segments.reactVariants || {})) {
        for (const [choice, texts] of Object.entries(byChoice)) for (const t of texts) check(`variant.${pid}.${choice}`, t);
    }
    for (const [pid, list] of Object.entries(content.segments.genericChoices || {})) {
        for (const c of list) check(`generic.${pid}.${c.id}.react`, c.reactZh);
    }
    return { errors };
}

module.exports = { SEASON_PHRASES, SEASON_SENSITIVE, seasonPhrasesIn, weatherWrongIn, checkTextForSeason, checkSeasonWords };
