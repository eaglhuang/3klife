# avatar-release2-1228b.patch（底 a7d55c6ccf）
補兩處頭像借還：
- ui/world/WorldWarShowLayer.ts：行軍主將頭像改 borrowInto；換下一隊時先清貼圖並歸還（removeAllChildren 不銷毀節點，原本不會還）。
- ui/life/cocos/LifeDuo100Player.ts：雙人演出立繪改借，掛在面板根節點上，面板銷毀就還。
測試：AvatarRelease 新增「大地圖戰事演出」一條，拿掉改動會紅（持有 2、應為 1），套上 6 過。
tsc 0；全測 23614 過／4 紅（雲端缺圖：hall-bleed、阿米頭像、虎符框、武將圖清單）。
沒測：LifeDuo100Player 那處沒有專屬測試；沒跑引擎。
