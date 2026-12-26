'use strict';
/** 頁面內執行：讀主存檔的季別、兵力、糧、金（season-probe.js 用） */
module.exports = async () => {
    const db = await new Promise((r) => { const q = indexedDB.open('3KLifeData'); q.onsuccess = () => r(q.result); });
    let v = await new Promise((r) => { const q = db.transaction('kv').objectStore('kv').get('player.save'); q.onsuccess = () => r(q.result); });
    v = v?.value ?? v; if (typeof v === 'string') v = JSON.parse(v);
    return v ? { t: v.gameTime && [v.gameTime.currentYear, v.gameTime.currentSeason], mil: v.military, gold: v.gachaWallet?.gold, lead: v.leadGeneralId ?? null } : null;
};
