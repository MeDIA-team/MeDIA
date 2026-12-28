import { expect, test } from "@playwright/test"

import { openScreen, viewLink } from "./_screen"

test("the first page is the Patients view", async ({ page }) => {
  await openScreen(page, "/")
  await expect(page).toHaveURL(/\/patients$/)
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("MeDIA")
  await expect(viewLink(page, "Patients")).toHaveAttribute("aria-current", "page")
})
