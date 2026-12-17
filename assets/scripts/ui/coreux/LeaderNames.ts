// @spec-source → 諸侯榜／季報共用：君主本名（PROG-2-12410）
/**
 * LeaderNames — 各國君主的本名，給榜單與季報顯示用。遊戲的武將名冊查不到時才用這張保底表。
 * 對應 nation-defs 的 leaderId；純資料，不依賴 cc。
 */
export const LEADER_NAME_ZH: Readonly<Record<string, string>> = {
    'cao-cao': '曹操', 'liu-bei': '劉備', 'sun-quan': '孫權', 'lu-bu': '呂布', 'yuan-shao': '袁紹',
    'liu-zhang': '劉璋', 'ma-teng': '馬騰', 'meng-huo': '孟獲', 'dong-zhuo': '董卓', 'sun-jian': '孫堅',
    'sun-ce': '孫策', 'liu-biao': '劉表', 'gongsun-zan': '公孫瓚', 'tao-qian': '陶謙', 'kong-rong': '孔融',
};

/** 君主本名（吳國那則寫的是孫策，故也收）；查不到回 undefined */
export function leaderNameZh(id: string): string | undefined {
    return LEADER_NAME_ZH[id];
}
