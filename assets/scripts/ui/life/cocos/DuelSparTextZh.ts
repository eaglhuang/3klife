/**
 * DuelSparTextZh — 切磋彈窗的繁中後備字（i18n 缺 key 時使用；正式文字走 i18n-requests/qduel-spar-1231.json）。
 */
export const DUEL_SPAR_ZH: Readonly<Record<string, string>> = {
    'life.qduel.mode.title': '切磋模式',
    'life.qduel.mode.body': '點到為止：先把對方打到收手線者勝，輸方有 10% 機率輕傷（休養一季）。認真切磋：打到分出勝負，輸方可能受傷。子女與未成年不受傷。',
    'life.qduel.mode.serious': '認真切磋',
    'life.qduel.mode.friendly': '點到為止',
    'life.qduel.pick.title': '派誰上場',
    'life.qduel.stage.vs': '{0}　對　{1}',
    'life.qduel.pick.prev': '上一頁',
    'life.qduel.pick.next': '下一頁',
    'life.qduel.result.title': '切磋結果',
    'life.qduel.result.ok': '知道了',
    'life.qduel.result.win': '{0} 勝出（{1} 回合）。',
    'life.qduel.result.draw': '平手（{0} 回合）。',
    'life.qduel.result.note': '好感已結算；受傷者休養期間不能派出。',
    'life.qduel.block.declined': '對方婉拒了切磋，本次不扣次數。',
    'life.qduel.block.modeDisabled': '死鬥尚未開放。',
    'life.qduel.block.alreadySettled': '這場切磋已經結算過了。',
    'life.qduel.block.ownUnavailable': '這位武將現在不能應戰。',
    'life.qduel.block.ownSevereInjured': '重傷者無法應戰。',
    'life.qduel.block.unavailable': '對方現在不能應戰。',
    'life.qduel.block.severeInjured': '對方重傷，無法應戰。',
    'life.qduel.block.notRival': '只有宿敵之間才能死鬥。',
    'life.qduel.block.quarterCap': '這季已切磋過太多次。',
    'life.qduel.block.needPurchase': '本季互動次數用完，需花銀兩追加。',
    'life.qduel.block.capReached': '本季互動次數已經用完。',
};
