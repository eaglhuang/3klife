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

/** 找出文字裡的季節詞：回傳 [{ season, phrase }] */
function seasonPhrasesIn(text) {
    const found = [];
    for (const season of SEASONS) {
        for (const phrase of SEASON_PHRASES[season]) {
            if (text.indexOf(phrase) >= 0) found.push({ season, phrase });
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
    return seasonPhrasesIn(rendered).filter((f) => f.season !== season);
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

module.exports = { SEASON_PHRASES, seasonPhrasesIn, checkTextForSeason, checkSeasonWords };
