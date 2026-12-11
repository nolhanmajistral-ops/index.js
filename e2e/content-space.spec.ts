import { expect, test } from "@playwright/test";
import { onboard, register, uniqueEmail } from "./helpers";

/** Espace Contenu : onglets, anciennes adresses, abonnés saisis à la main, Studio IA → Idées, calendrier de la semaine. */
test("espace Contenu : réseaux manuels, Studio IA, idées et calendrier", async ({ page }) => {
  await register(page, uniqueEmail("contenu"));
  await onboard(page, { demo: false });

  // Aujourd'hui : Instagram pré-rempli (670), plus de « Configuration requise » pour Instagram.
  const igCard = page.locator(".card", { hasText: "Instagram" }).filter({ hasText: "Abonnés" }).first();
  await expect(igCard).toContainText("670");
  await expect(igCard).toContainText("Saisie manuelle");
  await expect(igCard).not.toContainText("Configuration requise");

  // Ancienne adresse /social → onglet Réseaux.
  await page.goto("/social");
  await expect(page).toHaveURL(/\/contents\/reseaux$/);
  await page.locator("html[data-hydrated]").waitFor();
  await expect(page.getByRole("link", { name: "Réseaux" }).first()).toHaveAttribute("aria-current", "page");
  await page.getByLabel("Abonnés TikTok aujourd'hui").fill("120");
  await page.getByRole("button", { name: "Enregistrer" }).nth(1).click();
  await expect(page.getByText(/TikTok : 120 abonnés enregistrés\./)).toBeVisible();
  await expect(page.getByText(/INSTAGRAM_|TIKTOK_|OAuth/)).toHaveCount(0);

  // Ancienne adresse /studio → onglet Studio IA ; exemple barber → génération → Enregistrer dans Idées.
  await page.goto("/studio?mode=stories");
  await expect(page).toHaveURL(/\/contents\/studio\?mode=stories$/);
  await page.locator("html[data-hydrated]").waitFor();
  await page.getByRole("button", { name: "Idée de Reel transformation" }).click();
  await expect(page.getByLabel("Ton idée ou ce qui s'est passé")).toHaveValue(/Transformation avant\/après/);
  await page.getByRole("button", { name: "Générer" }).click();
  await page.getByRole("button", { name: "Enregistrer dans Idées" }).click();
  await expect(page.getByText("Enregistré dans Idées.")).toBeVisible();

  await page.goto("/contents/ideas");
  await expect(page.getByText("Reel transformation avant/après")).toBeVisible();

  // Publications : calendrier de la semaine + rappel du meilleur créneau.
  await page.goto("/contents");
  await expect(page.getByText("Cette semaine", { exact: true })).toBeVisible();
  await expect(page.getByText("mardi 18h–18h30", { exact: true })).toBeVisible();
});
