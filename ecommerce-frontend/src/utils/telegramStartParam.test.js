import { expect, it } from "vitest";
import { parseTelegramStartParam, telegramDestinationKey, telegramDestinationPath } from "./telegramStartParam";

it("accepts the exact Shop destination token", () => {
  const destination = parseTelegramStartParam("shop");
  expect(destination).toEqual({ type: "shop" });
  expect(telegramDestinationKey(destination)).toBe("shop");
  expect(telegramDestinationPath(destination)).toBe("/telegram-app/shop");
});
it.each(["Shop", "SHOP", "shop/", "shop_extra", "/product/54", "https://example.com"])("rejects malformed shop/destination token %s", raw => {
  expect(parseTelegramStartParam(raw)).toBeNull();
});
it.each(["1", "49", "9007199254740991"])("accepts positive safe integer %s", id => {
  expect(parseTelegramStartParam(`product_${id}`)).toEqual({ type: "product", productId: id });
});
it.each([undefined, null, 49, "", "product_", "product_0", "product_-1", "product_abc", "product_49_extra", "https://example.com", "../admin", "/product/49", "product_1?x=1", "product_1.5", "product_01", "product_49\n", " product_49", "product_9007199254740992", "product_999999999999999999999999"])("rejects %s", raw => {
  expect(parseTelegramStartParam(raw)).toBeNull();
});
