/**
 * red-letter-web/stickers.js — 信尾大貼圖與小圓臉的選圖規則（純函式，網頁與測試共用）
 *
 * 規則：
 *   - 信裡的表情代號（{smile} 等）仍由 A 段邏輯給；這裡只把代號對應到貼圖檔名。
 *   - 愛心眼只給滿 18 歲（ADULT_ONLY_AGE）：由呼叫端傳入 canRomance（core 的 canRomance；年齡 null 為不明 → false，30 為正常年齡）。
 *     不給時，愛心眼位置改用「小花」替代。
 *   - 信尾貼圖只在「每 stickerEvery 封」且信裡有表情代號時才附。
 *
 * 資料來源：data/life-core/red-letter-layout.json → letterArt（build.js 注入 window.RED_LETTER_DATA）。
 * 本檔同時以 UMD 形式載入：node（測試）用 module.exports；瀏覽器用 window.RedLetterStickers。
 */
(function (root) {
    'use strict';

    var EMO_RE = /\{(smile|wink|sweat|think|sparkle|tea)\}/;

    /** 小圓臉：目前為自製 SVG 替代（Codex 補畫前），見 red-letter-layout.json emoji.source */
    var FACE_SUBSTITUTE_NOTE = '替代：自製 SVG 小圓臉';

    /**
     * 能否使用愛心眼貼圖。canRomance 由呼叫端傳入（core 的 RedLetterLogic.canRomance）。
     * 不明年齡（null）與未滿 20 皆為 false。
     */
    function heartEyesAllowed(personAge, canRomance) {
        return !!canRomance(personAge);
    }

    /**
     * 代號 → 貼圖檔名。letterArt 由 layout 傳入。
     * opts.heartEyesOk 為 false 時，愛心眼改用 heartEyes.fallback。
     * 回傳 { key, file } 或 null（無此代號）。
     */
    function stickerFor(code, letterArt, opts) {
        var key = letterArt.codeToSticker[code];
        if (!key) return null;
        if (key === letterArt.heartEyes.key && !(opts && opts.heartEyesOk)) key = letterArt.heartEyes.fallback;
        var file = letterArt.stickerFiles[key];
        return file ? { key: key, file: file } : null;
    }

    /** 信文裡第一個表情代號（沒有則 null） */
    function firstEmoCode(text) {
        var m = EMO_RE.exec(text || '');
        return m ? m[1] : null;
    }

    /**
     * 這一封要不要附信尾貼圖，並回傳要用的貼圖；不附則 null。
     * 條件：人物有 stickers 設定、seq 為 stickerEvery 的倍數、信文有表情代號。
     */
    function stickerForLetter(args) {
        var art = args.letterArt;
        if (!art || !art.people[args.personId] || !art.people[args.personId].stickers) return null;
        if (!(args.seq > 0) || args.seq % art.stickerEvery !== 0) return null;
        var code = firstEmoCode(args.text);
        if (!code) return null;
        return stickerFor(code, art, { heartEyesOk: heartEyesAllowed(args.personAge, args.canRomance) });
    }

    var api = {
        FACE_SUBSTITUTE_NOTE: FACE_SUBSTITUTE_NOTE,
        heartEyesAllowed: heartEyesAllowed,
        stickerFor: stickerFor,
        firstEmoCode: firstEmoCode,
        stickerForLetter: stickerForLetter
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.RedLetterStickers = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
