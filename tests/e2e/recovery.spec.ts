import { test, expect } from "@playwright/test";
test("settings rotation invalidates the old link and a second device while keeping the initiating device signed in", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the live demo" }).click();
  const old = await page.getByRole("textbox", { name:"Private recovery link", exact:true }).inputValue();
  await page.getByRole("button", { name: "Continue to trip" }).click();
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await other.goto(old);
  await expect(
    other.getByRole("heading", { name: "Rajasthan Trip" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "View recovery link" }).click();
  expect(
    (await page.getByRole("textbox", { name:"Private recovery link", exact:true }).inputValue()) === old,
  ).toBe(true);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Regenerate recovery link" }).click();
  await expect(
    page.getByRole("heading", { name: "Your private recovery link" }),
  ).toBeVisible();
  const replacement = await page
    .getByRole("textbox", { name:"Private recovery link", exact:true })
    .inputValue();
  expect(replacement !== old).toBe(true);
  await page.getByRole("button", { name: "Continue to trip" }).click();
  await other.reload();
  await expect(
    other.getByRole("heading", { name: "Trip unavailable" }),
  ).toBeVisible();
  await other.goto(old);
  await expect(
    other.getByText("Unable to recover this membership."),
  ).toBeVisible();
  expect(await other.evaluate(() => location.hash)).toBe("");
  await other.goto(replacement);
  await expect(
    other.getByRole("heading", { name: "Rajasthan Trip" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await expect(
    page.getByText("Aman regenerated their recovery link").first(),
  ).toBeVisible();
  await ctx.close();
});
