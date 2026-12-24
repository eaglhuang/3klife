/**
 * WorkMiniGameText — 打工小遊戲文字的繁中保底（不依賴 cc）。
 *
 * 用途：i18n 尚未載入或缺鍵時，畫面改顯示這裡的繁中原文，不露出 key。
 * 原文與 i18n-requests/work-mini-smithy-1223b.json、work-mini-fishing-1224.json、work-mini-feel-1224.json、work-mini-herb-1224.json、work-mini-tea-1224.json、work-mini-tutorial-1224.json的 zhTW 欄一致；
 * tests/WorkMiniGameText.test.ts 會逐條比對，改一邊就會紅。
 * life.shop_game.leave 已在四語檔內，這裡只留保底。
 */

export const WORK_MINI_ZH_TW: Readonly<Record<string, string>> = {
    'life.shop_game.leave': '離開',
    'work.mini.smithy.title': '鐵匠打工',
    'work.mini.smithy.howto_short': '火星走到綠區時按「錘」，六下內打完，正中綠心得 2 分、擦邊 1 分。',
    'work.mini.smithy.pay': '工錢：搞砸 {0}、普通 {1}、很好 {2}（歸打工的武將）。',
    'work.mini.smithy.progress': '第 {0}／{1} 下・剩 {2} 秒',
    'work.mini.smithy.hit': '錘',
    'work.mini.smithy.result.0': '搞砸了……',
    'work.mini.smithy.result.1': '還算像樣。',
    'work.mini.smithy.result.2': '打得漂亮！',
    'work.mini.smithy.reward': '領到工錢 {0}',
    'work.mini.fishing.title': '釣魚打工',
    'work.mini.fishing.howto_short': '魚咬鉤時按「收竿」，咬鉤後一秒內收，正中得 2 分、擦邊 1 分。',
    'work.mini.fishing.pay': '工錢：搞砸 {0}、普通 {1}、很好 {2}（歸打工的武將）。',
    'work.mini.fishing.progress': '第 {0}／{1} 次・剩 {2} 秒',
    'work.mini.fishing.wait': '等魚上鉤……',
    'work.mini.fishing.bite': '魚咬鉤了！快收竿！',
    'work.mini.fishing.hit': '收竿',
    'work.mini.fishing.result.0': '魚都跑光了……',
    'work.mini.fishing.result.1': '釣到幾條，還行。',
    'work.mini.fishing.result.2': '滿載而歸！',
    'work.mini.fishing.reward': '領到工錢 {0}',
    'work.mini.feel.perfect': '正中！',
    'work.mini.feel.good': '還行',
    'work.mini.feel.miss': '沒敲到',
    'work.mini.feel.big': '大成功！',
    'work.mini.feel.combo': '連擊 {0}',
    'work.mini.herb.title': '採藥打工',
    'work.mini.herb.howto_short': '草叢冒出藥草就點一下採下；點到毒草要扣分，連採藥草有連擊加分。',
    'work.mini.herb.pay': '工錢：搞砸 {0}、普通 {1}、很好 {2}（歸打工的武將）。',
    'work.mini.herb.progress': '已採 {0}／{1} 株・剩 {2} 秒',
    'work.mini.herb.pick': '採到！',
    'work.mini.herb.poison': '誤採毒草！',
    'work.mini.herb.empty': '撲空了',
    'work.mini.herb.result.0': '採壞了……',
    'work.mini.herb.result.1': '採到一些，還行。',
    'work.mini.herb.result.2': '滿籃藥草！',
    'work.mini.herb.reward': '領到工錢 {0}',
    'work.mini.tutorial.demo': '示範',
    'work.mini.tutorial.skip': '點此跳過',
    'work.mini.smithy.tutorial.ok': '綠心正中',
    'work.mini.smithy.tutorial.ng': '太早了',
    'work.mini.fishing.tutorial.ok': '咬鉤就收',
    'work.mini.fishing.tutorial.ng': '太慢了',
    'work.mini.herb.tutorial.ok': '冒出就採',
    'work.mini.herb.tutorial.ng': '別採毒草',
    'work.mini.tea.title': '茶藝打工',
    'work.mini.tea.howto_short': '沿圓圈拖手指畫圈攪拌，把白沫打勻；一圈太快沫會散，太慢會超時。',
    'work.mini.tea.pay': '工錢：搞砸 {0}、普通 {1}、很好 {2}（歸打工的武將）。',
    'work.mini.tea.progress': '已打 {0}／{1} 圈・剩 {2} 秒',
    'work.mini.tea.hint': '放開＝暫停',
    'work.mini.tea.scatter': '太快了，沫散了',
    'work.mini.tea.timeout': '太慢了，超時',
    'work.mini.tea.result.0': '茶湯糊了……',
    'work.mini.tea.result.1': '茶湯還行。',
    'work.mini.tea.result.2': '茶香四溢！',
    'work.mini.tea.reward': '領到工錢 {0}',
    'work.mini.tea.tutorial.ok': '沫打勻了',
    'work.mini.tea.tutorial.ng': '太快了',
};

/** 取保底繁中原文；查不到回傳 key 本身。 */
export function workMiniZhTw(key: string): string {
    return Object.prototype.hasOwnProperty.call(WORK_MINI_ZH_TW, key) ? WORK_MINI_ZH_TW[key] : key;
}
