import { expect, test } from "@playwright/test";

const SCREENS = [
  { file: "01-tableau-de-bord", path: "/", title: "Tableau de bord", figure: /21\s112,90/ },
  { file: "02-transactions", path: "/transactions", title: "Transactions", figure: /loyer/i },
  { file: "03-immobilisations", path: "/immobilisations", title: "Immobilisations", figure: /Gros/ },
  { file: "04-liasse", path: "/liasse", title: "Liasse", figure: /2033-B/ },
  { file: "05-export", path: "/export", title: "Export", figure: /912345675FEC20261231\.txt/ },
  { file: "06-parametres", path: "/parametres", title: "Paramètres", figure: /SIREN 912345675/ },
] as const;

for (const screen of SCREENS) {
  test(`capture ${screen.title}`, async ({ page }) => {
    await page.goto(screen.path);
    await expect(page.locator("h1")).toContainText(screen.title);
    await expect(page.locator("main")).toContainText(screen.figure);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `e2e/captures/${screen.file}.png`, fullPage: true, animations: "disabled" });
  });
}
