import { test, expect, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { dayIn } from "../../lib/money";
const shot = "docs/screenshots/";
async function screen(page: Page, name: string) {
  if (!process.env.TRIPSPLIT_SCREENSHOTS) return;
  await mkdir(shot, { recursive: true });
  await page.screenshot({ path: shot + name + ".png", animations: "disabled" });
}
test("shared trip with new-device recovery, route sync, expense and final settlement", async ({
  page,
  browser,
}) => {
  const today = dayIn(new Date(), "Asia/Kolkata");
  await page.goto("/");
  await screen(page, "landing");
  await page.getByRole("link", { name: "Create a trip" }).click();
  await page.getByLabel("Trip name").fill("Rajasthan weekend");
  await page.getByLabel("Origin", { exact: true }).fill("Delhi");
  await page.getByLabel("Destination").fill("Udaipur");
  await page.getByLabel("Start date").fill(today);
  await page.getByLabel("End date").fill(today);
  await page.getByLabel("Your name").fill("Aman");
  await page.getByRole("button", { name: "Create trip" }).click();
  await expect(
    page.getByText(
      "Save this link. It is the only way to get back in on a new device.",
    ),
  ).toBeVisible();
  const invite = await page
    .getByRole("textbox", { name: "Shared invite" })
    .inputValue();
  const secretUrl = await page
    .getByRole("textbox", { name: "Private recovery link" })
    .inputValue();
  expect(new URL(secretUrl).hash.length).toBe(44);
  await page.getByRole("button", { name: "Continue to trip" }).click();
  await page.getByRole("button", { name: "Route", exact: true }).click();
  await page.getByRole("button", { name: "Add stop after Delhi" }).click();
  const editor = page.getByRole("dialog", { name: "Add stop" });
  await expect(editor).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  const addStop = page.getByRole("button", { name: "Add stop after Delhi" });
  await expect(addStop).toBeFocused();
  await addStop.press("Enter");
  await editor.getByLabel("Stop name").fill("Jaipur");
  await page.getByRole("button", { name: "Save stop" }).click();
  await expect(page.getByRole("heading", { name: "Jaipur" })).toBeVisible();
  await page.getByLabel("Mode from Jaipur").selectOption("train");
  await expect(page.getByLabel("Mode from Jaipur")).toHaveValue("train");
  const ctx = await browser.newContext(),
    second = await ctx.newPage();
  await second.goto(invite);
  await expect(second.getByText("I'm already a member")).toHaveCount(0);
  await second.getByLabel("Your name").fill("Riya");
  await second.getByRole("button", { name: "Join as a new member" }).click();
  await second.getByRole("button", { name: "Continue to trip" }).click();
  await second.getByRole("button", { name: "Route", exact: true }).click();
  await expect(second.getByLabel("Mode from Jaipur")).toHaveValue("train");
  await page.getByRole("button", { name: "Expenses", exact: true }).click();
  await page.getByRole("button", { name: "Add expense" }).click();
  await page.getByLabel("Amount (INR)").fill("2400");
  await page.getByLabel("Title", { exact: true }).fill("Jaipur dinner");
  await expect(page.getByLabel("Riya", { exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByText("Jaipur dinner", { exact: true })).toBeVisible();
  await second.getByRole("button", { name: "Expenses", exact: true }).click();
  await expect(
    second.getByText("Jaipur dinner", { exact: true }),
  ).toBeVisible();
  const other = await browser.newContext();
  const restored = await other.newPage();
  await restored.goto(secretUrl);
  await expect(restored).toHaveURL(/\/trip\//);
  await expect(
    restored.getByRole("heading", { name: "Rajasthan weekend" }),
  ).toBeVisible();
  await other.close();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Close trip", exact: true }).click();
  await page.getByRole("button", { name: "Confirm close" }).click();
  await expect(
    page.getByRole("heading", { name: "Settlement plan" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Final analysis" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Mark paid" }).click();
  await expect(page.getByText("Everyone is settled.")).toBeVisible();
  await ctx.close();
  await page.goto("/");
  await page.getByRole("button", { name: "Try the live demo" }).click();
  await expect(page.getByLabel("Private recovery link")).toBeVisible();
  await page.getByRole("button", { name: "Continue to trip" }).click();
  await expect(page.getByText("₹4,900").first()).toBeVisible();
  await screen(page, "overview");
  await page.getByRole("button", { name: "Analysis", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Settlement plan" }),
  ).toBeVisible();
  await screen(page, "analysis");
  await page.setViewportSize({ width: 360, height: 780 });
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await screen(page, "mobile");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});
