import { copyFile, mkdir } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";

/** Curseur visible et libellé des touches spéciales, pour la vidéo du parcours. */
function overlay() {
  const install = () => {
    const cursor = document.createElement("div");
    cursor.style.cssText =
      "position:fixed;left:0;top:0;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;border:2px solid #2c4a7a;background:rgba(44,74,122,.18);pointer-events:none;z-index:2147483647;transition:transform .08s";
    const key = document.createElement("div");
    key.style.cssText =
      "position:fixed;right:24px;bottom:24px;padding:6px 12px;border-radius:6px;background:#161a23;color:#fff;font:500 14px 'IBM Plex Mono',monospace;pointer-events:none;z-index:2147483647;opacity:0;transition:opacity .15s";
    document.body.append(cursor, key);
    // Une navigation complète recharge la page : position et dernière touche passent par sessionStorage.
    const move = (x: number, y: number) => {
      cursor.style.left = `${x}px`;
      cursor.style.top = `${y}px`;
      sessionStorage.setItem("overlay-cursor", JSON.stringify([x, y]));
    };
    const [x, y] = JSON.parse(sessionStorage.getItem("overlay-cursor") ?? "[-40,-40]") as [number, number];
    move(x, y);
    window.addEventListener("mousemove", (event) => move(event.clientX, event.clientY), true);
    window.addEventListener("mousedown", () => (cursor.style.transform = "scale(.7)"), true);
    window.addEventListener("mouseup", () => (cursor.style.transform = ""), true);
    let timer = 0;
    const show = (name: string, at: number) => {
      const left = 1000 - (Date.now() - at);
      if (left <= 0) return;
      key.textContent = name;
      key.style.opacity = "1";
      clearTimeout(timer);
      timer = window.setTimeout(() => (key.style.opacity = "0"), left);
    };
    const last = JSON.parse(sessionStorage.getItem("overlay-key") ?? "null") as { name: string; at: number } | null;
    if (last) show(last.name, last.at);
    const names: Record<string, string> = { Enter: "↵ Entrée", Escape: "Échap", Tab: "⇥ Tab" };
    window.addEventListener("keydown", (event) => {
      const target = event.target as HTMLInputElement | null;
      if (target?.type === "password") return;
      const name = names[event.key] ?? (event.ctrlKey || event.metaKey ? `${event.metaKey ? "⌘" : "Ctrl"} ${event.key.toUpperCase()}` : null);
      if (!name) return;
      const at = Date.now();
      sessionStorage.setItem("overlay-key", JSON.stringify({ name, at }));
      show(name, at);
    }, true);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
  else install();
}

async function pointAt(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error("Élément invisible");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 18 });
}

async function click(page: Page, target: Locator) {
  await pointAt(page, target);
  await target.click();
}

test("parcours : import d'un relevé, liasse et FEC", async ({ browser }, info) => {
  const dir = info.outputPath("video");
  const context = await browser.newContext({ ...info.project.use, recordVideo: { dir, size: { width: 1440, height: 900 } } });
  await context.addInitScript(overlay);
  const page = await context.newPage();
  const pause = (ms = 900) => page.waitForTimeout(ms);

  await page.goto("/");
  await expect(page.locator("main")).toContainText(/21\s112,90/);
  await page.mouse.move(720, 450);
  await pause(1200);
  await pointAt(page, page.getByText("Résultat fiscal").first());
  await pause();

  await click(page, page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Transactions" }));
  await expect(page.locator("h1")).toContainText("Transactions");
  const search = page.getByRole("textbox", { name: "Rechercher un libellé" });
  await click(page, search);
  await search.pressSequentially("free", { delay: 90 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/q=free/);
  await pause();

  await click(page, page.getByRole("button", { name: "Ajouter" }));
  await expect(page.getByRole("dialog")).toBeVisible();
  await pause(700);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();

  await click(page, page.getByRole("link", { name: "Importer un relevé" }));
  const chooser = page.waitForEvent("filechooser");
  await click(page, page.getByText("Déposer un fichier CSV"));
  await (await chooser).setFiles("public/exemples/releve-merignac-decembre-2026.csv");
  await expect(page.getByText("Windows-1252", { exact: true })).toBeVisible();
  await expect(page.getByText("8 doublons", { exact: true })).toBeVisible();
  await pause(1400);
  const regularisation = page.locator("tr", { hasText: "REGULARISATION" }).getByRole("combobox");
  await pointAt(page, regularisation);
  await regularisation.selectOption("708000");
  await pause();
  const importButton = page.getByRole("button", { name: "Importer 2 lignes" });
  await click(page, importButton);
  await expect(page).toHaveURL(/\/transactions$/);
  await expect(page.locator("main")).toContainText("LEROY MERLIN");
  await pause();

  await click(page, page.getByRole("link", { name: "Immobilisations" }));
  await expect(page.locator("h1")).toContainText("Immobilisations");
  await click(page, page.locator("summary").first());
  await pause(1400);

  await click(page, page.getByRole("link", { name: "Liasse" }));
  await expect(page.locator("h1")).toContainText("Liasse 2026");
  await pointAt(page, page.locator("h1").getByRole("button", { name: "Explication" }));
  await pause(1800);
  await click(page, page.getByRole("link", { name: "2031", exact: true }));
  await expect(page).toHaveURL(/f=2031/);
  await pause();

  await click(page, page.getByRole("link", { name: "Export" }));
  await expect(page.getByText("Conforme", { exact: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await click(page, page.getByRole("link", { name: "Télécharger le FEC" }));
  expect((await download).suggestedFilename()).toBe("912345675FEC20261231.txt");
  await pause(1200);

  const video = page.video();
  await context.close();
  if (video) {
    await mkdir("e2e/captures", { recursive: true });
    await copyFile(await video.path(), "e2e/captures/parcours.webm");
  }
});
