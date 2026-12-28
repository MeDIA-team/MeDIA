import { expect, test } from "@playwright/test"

import { openScreen } from "./_screen"

test("the first page shows the name of the app", async ({ page }) => {
  await openScreen(page, "/")
  await expect(page.getByRole("heading", { level: 1 })).toContainText("MeDIA")
})
