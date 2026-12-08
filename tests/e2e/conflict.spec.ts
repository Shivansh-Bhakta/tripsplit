import { test, expect } from "@playwright/test";

test("a traveller can review a concurrent change and save their own field without losing the other edit", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the live demo" }).click();
  await page.getByRole("button", { name: "Continue to trip" }).click();
  await page.getByRole("button", { name: "Route", exact: true }).click();
  const tripUrl = page.url();
  await page.getByRole("button", { name: "Edit Jaipur", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit stop" });
  await editor.getByLabel("Notes").fill("Meet at the station");
  const second = await context.newPage();
  await second.goto(tripUrl);
  await second.getByRole("button", { name: "Route", exact: true }).click();
  const mode = second.getByLabel("Mode from Jaipur");
  const [saved] = await Promise.all([
    second.waitForResponse(
      (response) =>
        response.url().endsWith("/stops") &&
        response.request().method() === "POST",
    ),
    mode.selectOption("bike"),
  ]);
  expect(saved.ok()).toBe(true);
  await page.bringToFront();
  await editor.getByRole("button", { name: "Save stop" }).click();
  const conflict = page.getByRole("dialog", {
    name: "Someone else changed this",
  });
  await expect(conflict).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(editor.getByLabel("Notes")).toHaveValue("Meet at the station");
  await editor.getByRole("button", { name: "Save stop" }).click();
  await conflict
    .getByRole("button", { name: "Apply my change anyway" })
    .click();
  await expect(editor).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "Route", exact: true }).click();
  await expect(page.getByLabel("Mode from Jaipur")).toHaveValue("bike");
  await expect(
    page.getByText("Meet at the station", { exact: true }),
  ).toBeVisible();
  await second.close();
});
