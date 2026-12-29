import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target).join(", ")}`)).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "the page must not scroll sideways").toBeLessThanOrEqual(0);
}

test("a buyer orders from two sellers and one of them runs short", async ({ page }) => {
  const buyer = `E2E ${test.info().project.name} ${Date.now()}`;
  await page.goto("/");
  await page.getByLabel("Quantity of Jasmine rice").fill("10");
  await expect(page.getByRole("list", { name: "Prices for Jasmine rice" }).getByText("(your price)")).toBeAttached();
  await page.getByLabel("Quantity of Free-range eggs").fill("5000");
  await expectAccessible(page);

  await page.getByRole("link", { name: "Review cart" }).click();
  await expect(page.getByRole("row", { name: /Jasmine rice/ })).toContainText("165");
  await page.getByLabel("Restaurant name").fill(buyer);
  await expectAccessible(page);

  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page.getByText("You only pay for the confirmed parts")).toBeVisible();
  await expect(page.getByRole("region", { name: "Riverside Farm" })).toContainText("you asked for 5000");
  await expect(page.getByText("You pay")).toContainText("1,650");
  await expectAccessible(page);

  await page.getByRole("link", { name: "All orders" }).click();
  await expect(page.getByRole("link", { name: new RegExp(buyer) })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("link", { name: "Seller desk" }).click();
  await page.getByLabel("Act as").selectOption({ label: "Riverside Farm" });
  const row = page.getByRole("region", { name: "Orders" }).getByRole("listitem").filter({ hasText: buyer });
  await expect(row).toContainText("Not available");
  await expect(row).not.toContainText("Jasmine rice");
  await expectAccessible(page);
});

test("the cart can be filled and ordered with the keyboard alone, and survives a reload", async ({ page }) => {
  await page.goto("/");
  const fishSauce = page.getByLabel("Quantity of Fish sauce");
  await fishSauce.focus();
  await page.keyboard.type("1");
  await page.reload();
  await expect(fishSauce).toHaveValue("1");

  await page.getByRole("link", { name: "Review cart" }).focus();
  await page.keyboard.press("Enter");
  await page.getByLabel("Restaurant name").focus();
  await page.keyboard.type("Keyboard Kitchen");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Every seller has set your items aside.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Cart (0)" })).toBeVisible();
});

test("a seller adds stock", async ({ page }) => {
  await page.goto("/seller");
  await page.getByLabel("Act as").selectOption({ label: "Golden Grain Trading" });
  const row = page.getByRole("region", { name: "Stock" }).getByRole("listitem").filter({ hasText: "Sticky rice" });
  await row.getByLabel("Add stock of Sticky rice").fill("7");
  await row.getByRole("button", { name: "Add" }).click();
  await expect(row.getByLabel("Add stock of Sticky rice")).toHaveValue("");
  await expect(row).toContainText(/\d+ in stock/);
});
