# 大廳常用頁開關 10 次的殘留量測（假引擎，非真 Cocos）

底 3afd2d32f3，未套 r9。**這次量測沒有得出「前五名」，也不能當成「沒有外洩」的證據。**

- 目標 10 頁，實際量到 6 頁：LifeLettersPage、LifeWorkSendPage、PayrollGiftPanel、LifeCookingShopPanel、LifeStreetEventPanel、AcademyEnrollPage。
- 6 頁的借用數與舊 `loadSpriteFrame` 次數前後都是 0：假引擎下這些頁沒有走到讀圖，看不出圖片有沒有歸還。
- 節點數：5 頁回到原值。LifeStreetEventPanel 0→190 是量測手法造成的（它沒有 `close()`，真正的關閉鈕呼叫 `this.node.destroy()`，探針沒走到），不是外洩。
- 沒量到：LifeFindPage、LifeChildBornPage（假 `Color` 缺 `fromHEX`）、LifeProfilePage（假 `resources` 缺方法）、LifeSkillPracticePanel（拋錯，原因未查）。
- 完整的十頁（含名冊、商店、抽卡、圖鑑）在假引擎開不起來，要有準的數字需在真引擎量。
