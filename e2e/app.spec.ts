import { test, expect } from "@playwright/test";
test("workspace sweep", async ({ page: p }) => {
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  await p.goto("/");
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
    [1024, 768],
    [640, 760],
  ]) {
    await p.setViewportSize({ width, height });
    for (const name of [
      "Command Centre",
      "Factory View",
      "Traceability Graph",
      "Material Balance",
      "Distribution",
      "Evidence Centre",
      "Jira Tasks",
      "Timeline",
      "Scenarios",
      "ATLAS",
      "Incident Register",
      "Settings & Data",
    ]) {
      if (width <= 1050 && name !== "ATLAS")
        await p.getByLabel("Toggle navigation").click();
      await p
        .getByRole("button", { name, exact: true })
        .first()
        .click({ timeout: 4000 });
      await p.waitForTimeout(100);
      if (
        await p.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        )
      )
        throw new Error("Overflow " + name + " " + width);
      await p.screenshot({
        path:
          "test-results/views/" +
          width +
          "-" +
          name.replaceAll(" ", "") +
          ".png",
      });
    }
  }
  expect(errors).toEqual([]);
});
test("exercise", async ({ page: p }) => {
  await p.goto("/");
  const click = (name: string) =>
    p
      .getByRole("button", { name, exact: true })
      .first()
      .click({ timeout: 4000 });
  await expect(p.getByText("80 kg unaccounted for")).toBeVisible();
  for (const title of [
    "Late production record",
    "Recovery receipts",
    "Reviewed evidence",
  ]) {
    await click("Import records");
    await p.getByText(title, { exact: false }).first().click({ timeout: 3000 });
    await click("Confirm import");
    await expect(p.locator("dialog")).toHaveCount(0);
    if (title === "Recovery receipts") {
      await expect(p.getByText(/Duplicate receipt/).first()).toBeVisible();
      await p.mouse.move(0, 0);
      await p.getByRole("status").waitFor({ state: "hidden" });
      await expect(
        p.getByText(
          /Every Jira task is done and every kilogram is accounted for, yet 800 bottles still lack distinct recovery evidence/,
        ),
      ).toBeVisible();
      await expect(p.getByText("91.8%", { exact: true }).first()).toBeVisible();
      await p.screenshot({ path: "test-results/views/conflict.png" });
      const file = p.waitForEvent("download");
      await click("Export PDF");
      await (await file).saveAs("test-results/RC-014.pdf");
      await click("Distribution");
      await expect(
        p.getByText(/800 outstanding across 1 shipment$/),
      ).toBeVisible();
      const comparison = p.locator(".compare");
      await expect(comparison.getByText("Later claim")).toBeVisible();
      await expect(comparison.getByText("Recovery credit")).toBeVisible();
      await expect(comparison.getByText("0 bottles", { exact: true })).toBeVisible();
      await p.screenshot({
        path: "test-results/views/comparison.png",
        fullPage: true,
      });
      await click("Command Centre");
    }
  }
  await click("Review checklist");
  await click("Request human review");
  await p.reload();
  await expect(p.getByText("In review", { exact: true })).toBeVisible();
});
