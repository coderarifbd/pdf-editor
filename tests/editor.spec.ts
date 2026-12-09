import path from "node:path";
import { expect, test } from "@playwright/test";

const fixtures = path.join(__dirname, "..", "fixtures");

async function upload(page: import("@playwright/test").Page, name: string) {
  await page.setInputFiles("#pdf-upload", path.join(fixtures, name));
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("an edited Helvetica page stays text and the chrome does not jump", async ({ page }) => {
  await upload(page, "01-simple.pdf");
  await expect(page.getByText("01-simple.pdf · 1 page")).toBeVisible();
  await expect(page.getByText("Ctrl+Z undoes. Ctrl+Y or Ctrl+Shift+Z redoes.")).toBeVisible();
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeDisabled();
  const sheet = page.locator("article").first();
  const before = await sheet.boundingBox();
  await page.getByRole("button", { name: "quick", exact: true }).hover();
  const after = await sheet.boundingBox();
  expect(Math.abs((before?.y ?? 0) - (after?.y ?? 0))).toBeLessThan(1);
  await expect(page.getByText(/Helvetica/)).toBeVisible();
  await page.getByRole("button", { name: "quick", exact: true }).click();
  await expect(undo).toBeDisabled();
  await expect(page.getByText(/Helvetica/)).toBeVisible();
  await page.getByLabel("Edit quick").fill("quickly");
  await page.keyboard.press("Enter");
  await expect(undo).toBeEnabled();
  const pending = page.waitForResponse((response) => response.url().includes("/api/pdf-export") && response.ok());
  await page.getByRole("button", { name: "Download PDF" }).click();
  const response = await pending;
  expect(response.headers()["content-type"]).toContain("application/pdf");
  expect(Number(response.headers()["content-length"] || 0)).toBeLessThan(8_000);
});

test("a bad upload keeps the open document and hides the traceback", async ({ page }) => {
  await upload(page, "01-simple.pdf");
  await expect(page.getByText("01-simple.pdf · 1 page")).toBeVisible();
  await upload(page, "10-not-a-pdf.pdf");
  await expect(page.getByText("That file is not a PDF.")).toBeVisible();
  await expect(page.getByText("01-simple.pdf · 1 page")).toBeVisible();
  await expect(page.getByText(/Traceback|pymupdf|extract-pdf-words/)).toHaveCount(0);
  await expect(page.getByText("Ctrl+Z undoes. Ctrl+Y or Ctrl+Shift+Z redoes.")).toBeVisible();
});

test("encrypted, scanned, and repaired PDFs get a clear message", async ({ page }) => {
  await upload(page, "08-encrypted.pdf");
  await expect(page.getByText("This PDF needs a password.")).toBeVisible();
  await page.getByPlaceholder("PDF password").fill("nope");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByText("That password did not open the PDF.")).toBeVisible();
  await page.getByPlaceholder("PDF password").fill("1234");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("button", { name: "Secret", exact: true })).toBeVisible();

  await upload(page, "11-scanned.pdf");
  await expect(page.getByText("This PDF has no editable text (scanned image). OCR is needed.")).toBeVisible();
  await expect(page.getByText("08-encrypted.pdf · 1 page")).toBeVisible();

  await upload(page, "09-truncated.pdf");
  await expect(page.getByRole("button", { name: "Repairable", exact: true })).toBeVisible();
});

test("a long word wraps inside its column and a rotated page is clickable", async ({ page }) => {
  await upload(page, "04-columns.pdf");
  await page.getByRole("button", { name: "quick", exact: true }).click();
  await page.getByLabel("Edit quick").fill("incomprehensibly-enormous-replacement");
  await page.keyboard.press("Enter");
  const boxes = await page.locator("article button[aria-label]").evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return { name: node.getAttribute("aria-label") || "", x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom };
    }),
  );
  const long = boxes.find((box) => box.name === "incomprehensibly-enormous-replacement");
  const right = boxes.find((box) => box.name === "must");
  expect(long && right).toBeTruthy();
  const overlaps = long!.right > right!.x + 1 && long!.x < right!.right && long!.bottom > right!.y + 1 && long!.y < right!.bottom;
  expect(overlaps).toBe(false);

  await upload(page, "05-rotate90.pdf");
  await page.getByRole("button", { name: "quick", exact: true }).click();
  await expect(page.getByLabel("Edit quick")).toBeVisible();
});

test("mixed styles keep tight punctuation and a shared line", async ({ page }) => {
  await upload(page, "02-mixed.pdf");
  await page.getByRole("button", { name: "red", exact: true }).click();
  await page.getByLabel("Edit red").fill("redder");
  await page.keyboard.press("Enter");
  const boxes = await page.locator("article button[aria-label]").evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return { name: node.getAttribute("aria-label") || "", x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom, height: rect.height };
    }),
  );
  const ordered = boxes.filter((box) => box.y < 400).sort((a, b) => a.y - b.y || a.x - b.x);
  const comma = ordered.find((box) => box.name === ",");
  const before = ordered.filter((box) => box.name !== "," && Math.abs(box.y - (comma?.y ?? 0)) < 12 && box.right <= (comma?.x ?? 0) + 2).sort((a, b) => b.right - a.right)[0];
  expect(comma && before).toBeTruthy();
  expect(comma!.x - before!.right).toBeLessThan(6);
  const big = boxes.find((box) => box.name === "big");
  const code = boxes.find((box) => box.name === "code");
  expect(big && code).toBeTruthy();
  expect(big!.y).toBeLessThan(code!.y);
  expect(big!.bottom).toBeGreaterThan(code!.y);
});

test("a longer signature name stays on its line", async ({ page }) => {
  await upload(page, "15-signature.pdf");
  await page.getByRole("button", { name: "Barbee", exact: true }).click();
  await page.getByLabel("Edit Barbee").fill("Barbeeeee");
  await page.keyboard.press("Enter");
  const boxes = await page.locator("article button[aria-label]").evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return { name: node.getAttribute("aria-label") || "", y: rect.y, right: rect.right };
    }),
  );
  const name = boxes.find((box) => box.name === "Barbeeeee");
  const by = boxes.find((box) => box.name === "By:");
  const dennis = boxes.find((box) => box.name === "DENNIS");
  expect(name && by && dennis).toBeTruthy();
  expect(Math.abs(name!.y - by!.y)).toBeLessThan(4);
  expect(name!.y).toBeLessThan(dennis!.y - 4);
});

test("a wrapped double-spaced line keeps the paragraph leading", async ({ page }) => {
  await upload(page, "16-doublespace.pdf");
  await page.getByRole("button", { name: "California", exact: true }).first().click();
  await page.getByLabel("Edit California").first().fill("dfsdafasdf-very-long");
  await page.keyboard.press("Enter");
  const boxes = await page.locator("article button[aria-label]").evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return { name: node.getAttribute("aria-label") || "", y: rect.y, height: rect.height };
    }),
  );
  const tops = [...new Set(boxes.map((box) => Math.round(box.y)))].sort((a, b) => a - b);
  expect(tops.length).toBeGreaterThan(2);
  const gaps = tops.slice(1).map((top, index) => top - tops[index]);
  const leading = gaps[0];
  expect(leading).toBeGreaterThan((boxes[0]?.height ?? 10) * 1.45);
  for (const gap of gaps) expect(Math.abs(gap - leading)).toBeLessThan(4);
});

test("find and replace is case sensitive for one word and the whole PDF", async ({ page }) => {
  await upload(page, "03-aligned.pdf");
  await expect(page.getByText("03-aligned.pdf · 1 page")).toBeVisible();
  const lower = page.getByRole("button", { name: "the", exact: true });
  const upper = page.getByRole("button", { name: "The", exact: true });
  const lowerCount = await lower.count();
  const upperCount = await upper.count();
  expect(lowerCount).toBeGreaterThan(1);
  expect(upperCount).toBeGreaterThan(0);

  await page.getByLabel("Find word").fill("The");
  await expect(page.locator("[data-find-match='true']")).toHaveCount(upperCount);
  await page.getByLabel("Find word").fill("the");
  await expect(page.getByTestId("find-count")).toHaveText(`1 of ${lowerCount}`);
  await expect(page.locator("[data-find-match='true']")).toHaveCount(lowerCount);
  await expect(page.locator("[data-find-current='true']")).toHaveAttribute("aria-label", "the");
  await expect(page.getByTestId("find-current")).toContainText("Showing “the” on page 1");

  const first = await page.locator("[data-find-current='true']").boundingBox();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByTestId("find-count")).toHaveText(`2 of ${lowerCount}`);
  const second = await page.locator("[data-find-current='true']").boundingBox();
  expect(first && second && (first.x !== second.x || first.y !== second.y)).toBeTruthy();

  await page.getByLabel("Replace with").fill("stream");
  await page.getByRole("button", { name: "Replace one" }).click();
  await expect(page.getByRole("button", { name: "stream", exact: true })).toHaveCount(1);
  await expect(lower).toHaveCount(lowerCount - 1);
  await expect(upper).toHaveCount(upperCount);
  await expect(page.getByText(/Replaced “the” on page 1/)).toBeVisible();
  await expect(page.locator("[data-find-current='true']")).toHaveAttribute("aria-label", "the");

  await page.getByRole("button", { name: "Replace all" }).click();
  await expect(lower).toHaveCount(0);
  await expect(page.getByRole("button", { name: "stream", exact: true })).toHaveCount(lowerCount);
  await expect(upper).toHaveCount(upperCount);
  const rest = lowerCount - 1;
  await expect(page.getByText(`Replaced ${rest} ${rest === 1 ? "word" : "words"} in the PDF.`)).toBeVisible();

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(lower).toHaveCount(lowerCount - 1);
  await expect(page.getByRole("button", { name: "stream", exact: true })).toHaveCount(1);
});

test("find and replace matches a phrase on one line and reflows the new words", async ({ page }) => {
  await upload(page, "03-aligned.pdf");
  await expect(page.getByText("03-aligned.pdf · 1 page")).toBeVisible();
  await expect(page.getByRole("button", { name: "lazy", exact: true })).toHaveCount(1);
  const theBefore = await page.getByRole("button", { name: "the", exact: true }).count();

  await page.getByLabel("Find word").fill("the lazy");
  await expect(page.getByTestId("find-count")).toHaveText("1 of 1");
  await expect(page.locator("[data-find-match='true']")).toHaveCount(2);
  await expect(page.locator("[data-find-current='true']")).toHaveCount(2);

  // "the" also appears on other lines, but the phrase only matches next to "lazy".
  await page.getByLabel("Find word").fill("the river");
  await expect(page.getByTestId("find-count")).toHaveText("1 of 1");
  await page.getByLabel("Find word").fill("the lazy");

  await page.getByLabel("Replace with").fill("a very big");
  await page.getByRole("button", { name: "Replace one" }).click();
  await expect(page.getByRole("button", { name: "lazy", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "very", exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "big", exact: true })).toHaveCount(1);
  // The "the" in "the lazy" is the only word that went away.
  await expect(page.getByRole("button", { name: "the", exact: true })).toHaveCount(theBefore - 1);
  await expect(page.getByText(/Replaced “the lazy” on page 1/)).toBeVisible();

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "lazy", exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "very", exact: true })).toHaveCount(0);
  await expect(page.getByTestId("find-count")).toHaveText("1 of 1");

  // Two words can become one word: "the lazy" -> "sleepy".
  await page.getByLabel("Replace with").fill("sleepy");
  await page.getByRole("button", { name: "Replace all" }).click();
  await expect(page.getByRole("button", { name: "lazy", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "sleepy", exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "the", exact: true })).toHaveCount(theBefore - 1);
});

test("find matches a phrase whose last word has punctuation and keeps that punctuation", async ({ page }) => {
  await upload(page, "03-aligned.pdf");
  await expect(page.getByText("03-aligned.pdf · 1 page")).toBeVisible();

  // "bridge." is one word in the PDF, but "old bridge" should still find it.
  await page.getByLabel("Find word").fill("old bridge");
  await expect(page.getByTestId("find-count")).toHaveText("1 of 1");
  await expect(page.locator("[data-find-match='true']")).toHaveCount(2);

  await page.getByLabel("Replace with").fill("new river");
  await page.getByRole("button", { name: "Replace one" }).click();
  await expect(page.getByRole("button", { name: "river.", exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "bridge.", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "new", exact: true })).toHaveCount(1);
});

test("a 300-page PDF paints without mounting every word", async ({ page }) => {
  const started = Date.now();
  await upload(page, "14-pages-300.pdf");
  await expect(page.getByRole("button", { name: "quick", exact: true }).first()).toBeVisible();
  expect(Date.now() - started).toBeLessThan(2_000);
  await expect(page.getByText("14-pages-300.pdf · 300 pages")).toBeVisible();
  const count = await page.locator("article button[aria-label]").count();
  expect(count).toBeLessThan(5_000);
  expect(count).toBeGreaterThan(0);
});
