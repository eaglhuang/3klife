/** 市集行情面板的繁中後備字（主翻譯檔補上鍵之後自然不用）；鍵名與 i18n-requests/PROG-2-11914.json 一致 */
export const MARKET_BOARD_ZH: Readonly<Record<string, string>> = {
    'life.market_board.entry': '市集行情',
    'life.market_board.title': '本季市集行情',
    'life.market_board.close': '關閉',
    'life.market_board.buy_price': '買價 {0} 兩',
    'life.market_board.sell_price': '收購 {0} 兩',
    'life.market_board.hold': '持有 {0}',
    'life.market_board.trend.up': '本季漲',
    'life.market_board.trend.down': '本季跌',
    'life.market_board.trend.flat': '本季平',
    'life.market_board.empty': '本季雜貨鋪沒有上架的貨',
};

/** 代入 {0}、{1}… 的參數 */
export function fillMarketBoardArgs(text: string, args: readonly string[]): string {
    return args.reduce((s, v, i) => s.split(`{${i}}`).join(v), text);
}
