/**
 * LifeLordLinesZh — 主公插手吵架的中文後備（按鈕字、標題、三種台詞）。不 import cc。
 * key 格式：life.lord.ask（標題）、life.lord.choice.<stop|watch|fan>（按鈕）、
 * life.lord.<stop|watch|fan>.<actor|target>.<0|1>（台詞）。同步申請的翻譯鍵見 i18n-requests/life-lord-1223.json。
 */
export const LIFE_LORD_LINES_ZH: Readonly<Record<string, string>> = {
    'life.lord.ask': '主公要插手嗎？',
    // 點泡泡的插手三選一（翻譯鍵見 i18n-requests/life-peek-1224.json）
    'life.peek.title': '要插手嗎？',
    'life.street.popup.greet': '打招呼',
    'life.peek.cheer': '起鬨',
    'life.peek.ignore': '裝沒看到',
    'life.lord.title_pair': '{a} 和 {b} 吵起來了！',
    'life.lord.affinity.up': '好感 +{n}',
    'life.lord.affinity.down': '好感 -{n}',
    'life.lord.affinity.same': '好感不變',
    'life.lord.choice.stop': '勸架',
    'life.lord.choice.watch': '看戲',
    'life.lord.choice.fan': '搧風點火',
    'life.lord.stop.actor.0': '主公發話，這架就到此為止。',
    'life.lord.stop.actor.1': '看在主公面上，我不跟你計較了。',
    'life.lord.stop.target.0': '既然主公開口，我就算了。',
    'life.lord.stop.target.1': '好，給主公個面子，揭過去。',
    'life.lord.fan.actor.0': '主公都這麼說了，今天非跟他分個高下！',
    'life.lord.fan.actor.1': '有主公撐腰，我可不怕他！',
    'life.lord.fan.target.0': '好啊，連主公都站你那邊，咱們走著瞧！',
    'life.lord.fan.target.1': '哼，主公都不管了，我也不客氣！',
};
