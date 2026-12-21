import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { base64url } from "@/lib/auth/session";
import { createDemoDatabase, type Database } from "@/lib/db/client";
import { fiscalYears } from "@/lib/db/schema";
import { guideText } from "@/lib/mcp/guide";
import { checkAuthorize, exchangeToken, issueCode, redirectAllowed, registerClient, verifyAccessToken } from "@/lib/mcp/oauth";
import { handleMcp } from "@/lib/mcp/server";
import { loadWorkspace } from "@/lib/workspace";

const ORIGIN = "https://sololmnp.example";
const CONFIG = { secret: "s".repeat(40), email: "leo@example.com" };
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";

async function pkce() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  return { verifier, challenge };
}

async function authorize() {
  const client = await registerClient({ client_name: "Claude", redirect_uris: [CALLBACK] }, CONFIG);
  if ("error" in client) throw new Error(client.error);
  const { verifier, challenge } = await pkce();
  const check = await checkAuthorize(
    { client_id: client.client_id, redirect_uri: CALLBACK, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "xyz", resource: `${ORIGIN}/api/mcp` },
    ORIGIN,
    CONFIG,
  );
  if (!check.ok) throw new Error(check.error.error);
  const location = new URL(await issueCode(check.request, CONFIG));
  return { client, verifier, location, code: location.searchParams.get("code")! };
}

describe("OAuth du connecteur MCP", () => {
  it("n'accepte que les redirections de Claude et la boucle locale", () => {
    expect(redirectAllowed(CALLBACK, {})).toBe(true);
    expect(redirectAllowed("http://localhost:6274/oauth/callback", {})).toBe(true);
    expect(redirectAllowed("http://127.0.0.1:33418/callback", {})).toBe(true);
    expect(redirectAllowed("https://evil.example/callback", {})).toBe(false);
    expect(redirectAllowed("http://claude.ai/api/mcp/auth_callback", {})).toBe(false);
    expect(redirectAllowed("https://chatgpt.com/connector/oauth/x", { MCP_REDIRECT_ORIGINS: "https://chatgpt.com" })).toBe(true);
  });

  it("refuse l'enregistrement d'un client vers une URI inconnue", async () => {
    const result = await registerClient({ redirect_uris: ["https://evil.example/cb"] }, CONFIG);
    expect(result).toMatchObject({ error: "invalid_redirect_uri" });
  });

  it("échange le code contre des jetons avec PKCE, puis rafraîchit", async () => {
    const { client, verifier, location, code } = await authorize();
    expect(location.origin + location.pathname).toBe(CALLBACK);
    expect(location.searchParams.get("state")).toBe("xyz");
    const params = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: CALLBACK, client_id: client.client_id, code_verifier: verifier });
    const tokens = await exchangeToken(params, ORIGIN, CONFIG);
    if ("error" in tokens) throw new Error(tokens.error);
    expect(await verifyAccessToken(`Bearer ${tokens.access_token}`, ORIGIN, CONFIG)).toBe(true);
    expect(await verifyAccessToken(`Bearer ${tokens.access_token}`, "https://autre.example", CONFIG)).toBe(false);
    expect(await verifyAccessToken(`Bearer ${tokens.refresh_token}`, ORIGIN, CONFIG)).toBe(false);
    expect(await verifyAccessToken(`Bearer ${tokens.access_token}`, ORIGIN, { ...CONFIG, email: "autre@example.com" })).toBe(false);

    const refreshed = await exchangeToken(new URLSearchParams({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: client.client_id }), ORIGIN, CONFIG);
    expect(refreshed).toHaveProperty("access_token");
  });

  it("refuse un mauvais vérificateur, un autre client ou un code expiré", async () => {
    const { client, code, verifier } = await authorize();
    const base = { grant_type: "authorization_code", code, redirect_uri: CALLBACK, client_id: client.client_id };
    expect(await exchangeToken(new URLSearchParams({ ...base, code_verifier: "mauvais" }), ORIGIN, CONFIG)).toMatchObject({ error: "invalid_grant" });
    const other = await registerClient({ redirect_uris: [CALLBACK] }, CONFIG);
    if ("error" in other) throw new Error(other.error);
    expect(await exchangeToken(new URLSearchParams({ ...base, client_id: other.client_id, code_verifier: verifier }), ORIGIN, CONFIG)).toMatchObject({ error: "invalid_grant" });
    expect(await exchangeToken(new URLSearchParams({ ...base, code_verifier: verifier }), ORIGIN, CONFIG, Date.now() + 10 * 60_000)).toMatchObject({ error: "invalid_grant" });
  });

  it("ne redirige pas une demande dont le client est inconnu", async () => {
    const check = await checkAuthorize({ client_id: "faux", redirect_uri: "https://evil.example/cb", response_type: "code" }, ORIGIN, CONFIG);
    expect(check).toMatchObject({ ok: false, redirect: null });
  });
});

let db: Database;
let id = 0;

async function rpc(method: string, params: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  id += 1;
  const request = new Request(`${ORIGIN}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  return handleMcp(request, ORIGIN, async () => db);
}

async function call(name: string, args: Record<string, unknown> = {}) {
  const response = await rpc("tools/call", { name, arguments: args });
  const body = (await response.json()) as { result: { isError?: boolean; content: { text: string }[] } };
  const text = body.result.content[0]!.text;
  return { isError: body.result.isError ?? false, text, data: text.startsWith("{") ? JSON.parse(text) : text };
}

describe("serveur MCP sur la base de démo", () => {
  beforeEach(async () => {
    db = await createDemoDatabase();
  });

  it("répond à initialize et liste les outils", async () => {
    const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    expect(init.status).toBe(200);
    expect(init.headers.get("access-control-allow-origin")).toBe("*");
    const initBody = (await init.json()) as { result: { serverInfo: { name: string }; instructions: string } };
    expect(initBody.result.serverInfo.name).toBe("sololmnp");
    expect(initBody.result.instructions).toContain("SoloLMNP");
    const list = (await (await rpc("tools/list")).json()) as { result: { tools: { name: string; annotations: { readOnlyHint: boolean } }[] } };
    const names = list.result.tools.map((item) => item.name);
    expect(names).toEqual(expect.arrayContaining(["dossier", "synthese", "guide_lmnp", "ajouter_transactions", "ventiler_acquisition"]));
    expect(list.result.tools.find((item) => item.name === "synthese")!.annotations.readOnlyHint).toBe(true);
    expect(list.result.tools.find((item) => item.name === "ajouter_transactions")!.annotations.readOnlyHint).toBe(false);
  });

  it("lit le dossier et calcule une situation au premier semestre", async () => {
    const dossier = await call("dossier");
    expect(dossier.data.exercice).toMatchObject({ annee: 2026, du: "2026-01-01", au: "2026-12-31", statut: "Brouillon" });
    const full = await call("synthese");
    const half = await call("synthese", { au: "2026-06-30" });
    expect(half.data.periode).toEqual({ du: "2026-01-01", au: "2026-06-30", exercice_complet: false });
    expect(half.data.avertissement).toBeTruthy();
    expect(half.data.amortissements.dotation_comptable).toBeGreaterThan(0);
    expect(half.data.amortissements.dotation_comptable).toBeLessThan(full.data.amortissements.dotation_comptable);
    expect(half.data.recettes_locatives).toBeLessThan(full.data.recettes_locatives);
    expect((await call("synthese", { au: "2027-01-01" })).isError).toBe(true);
  });

  it("saisit une dépense du compte personnel avec sa contrepartie 108", async () => {
    const before = await call("synthese");
    const lines = [{ date: "2026-03-14", libelle: "Serrurier dépannage", montant: -185.4, compte: "615200", paye_par: "compte_personnel" }];
    const added = await call("ajouter_transactions", { lignes: lines });
    expect(added.data).toMatchObject({ enregistrees: 1, lignes_108000_ajoutees: 1 });
    const after = await call("synthese");
    expect(after.data.charges.total_hors_amortissements).toBeCloseTo(before.data.charges.total_hors_amortissements + 185.4, 2);
    expect(after.data.tresorerie_fin.banque).toBeCloseTo(before.data.tresorerie_fin.banque, 2);
    const again = await call("ajouter_transactions", { lignes: lines });
    expect(again.data).toMatchObject({ enregistrees: 0, doublons_ecartes: ["2026-03-14 Serrurier dépannage -185.4"] });
    const found = await call("transactions", { recherche: "serrurier depannage" });
    expect(found.data.lignes.map((item: { compte: string }) => item.compte).sort()).toEqual(["108000", "615200"]);
  });

  it("refuse tout le lot si une ligne est invalide", async () => {
    const result = await call("ajouter_transactions", {
      lignes: [
        { date: "2026-02-01", libelle: "Courtage", montant: -1200, compte: "622600" },
        { date: "2025-12-31", libelle: "Hors exercice", montant: -10, compte: "627000" },
        { date: "2026-02-02", libelle: "Compte inconnu", montant: -10.005, compte: "999999" },
      ],
    });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("Ligne 2");
    expect(result.text).toContain("Ligne 3");
    expect((await call("transactions", { recherche: "courtage" })).data.total).toBe(0);
  });

  it("simule puis enregistre une immobilisation", async () => {
    const args = { libelle: "Canapé", categorie: "mobilier", montant: 1290, mise_en_service: "2026-04-01" };
    const simulation = await call("ajouter_immobilisation", args);
    expect(simulation.data.simulation).toBe(true);
    expect(simulation.data.immobilisation.duree_mois).toBe(84);
    expect(simulation.data.immobilisation.plan.at(-1).valeur_nette).toBe(0);
    const count = (await loadWorkspace(db))!.assets.length;
    expect(count).toBe(8);
    const saved = await call("ajouter_immobilisation", { ...args, enregistrer: true });
    expect(saved.data.enregistree).toBe(true);
    const assets = await call("immobilisations");
    expect(assets.data.immobilisations).toHaveLength(9);
    expect(assets.data.immobilisations.at(-1)).toMatchObject({ libelle: "Canapé", valeur_brute: 1290 });
  });

  it("ventile une acquisition en simulation sans rien écrire", async () => {
    const result = await call("ventiler_acquisition", { groupe: "Studio", mise_en_service: "2026-07-01", prix: 150000, frais_incorpores: 11000, mobilier: 6000 });
    expect(result.data.simulation).toBe(true);
    expect(result.data.terrain_non_amortissable).toBe(22500);
    expect(result.data.valeur_totale).toBe(167000);
    expect(result.data.composants.map((item: { categorie: string }) => item.categorie)).toContain("mobilier");
    expect((await loadWorkspace(db))!.assets).toHaveLength(8);
    const bad = await call("ventiler_acquisition", {
      groupe: "Studio",
      mise_en_service: "2026-07-01",
      prix: 150000,
      grille: [{ libelle: "Bâti", categorie: "gros_oeuvre", quote_part_pourcentage: 90, duree_mois: 480 }],
    });
    expect(bad.isError).toBe(true);
  });

  it("ventile une échéance et protège un exercice Déclaré", async () => {
    const [line] = (await call("transactions", { compte: "627000", limite: 1 })).data.lignes;
    const split = await call("ventiler_transaction", {
      id: line.id,
      lignes: [
        { libelle: "Frais part 1", compte: "627000", montant: Math.round(line.montant * 50) / 100 },
        { libelle: "Frais part 2", compte: "622600", montant: Math.round((line.montant - Math.round(line.montant * 50) / 100) * 100) / 100 },
      ],
    });
    expect(split.isError).toBe(false);
    await db.update(fiscalYears).set({ status: "declare" });
    const refused = await call("ajouter_transactions", { lignes: [{ date: "2026-05-01", libelle: "Test", montant: -1, compte: "627000" }] });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain("Déclaré");
    expect((await call("ajouter_immobilisation", { libelle: "Lit", categorie: "mobilier", montant: 800, mise_en_service: "2026-02-01", enregistrer: true })).isError).toBe(true);
  });

  it("sert le guide par sujet", async () => {
    const result = await call("guide_lmnp", { sujet: "deux_comptes" });
    expect(result.text).toContain("compte_personnel");
    expect(guideText()).not.toMatch(/[\u2013\u2014]/);
  });
});

describe("garde du point MCP", () => {
  const saved = { ...process.env };
  beforeEach(async () => {
    db = await createDemoDatabase();
    Object.assign(process.env, { AUTH_EMAIL: CONFIG.email, GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret", AUTH_SECRET: CONFIG.secret });
  });
  afterEach(() => {
    for (const key of ["AUTH_EMAIL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "AUTH_SECRET"]) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it("exige un jeton d'accès et annonce les métadonnées OAuth", async () => {
    const denied = await rpc("tools/list");
    expect(denied.status).toBe(401);
    expect(denied.headers.get("www-authenticate")).toContain(`resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource"`);
    const { client, code, verifier } = await authorize();
    const tokens = await exchangeToken(
      new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: CALLBACK, client_id: client.client_id, code_verifier: verifier }),
      ORIGIN,
      CONFIG,
    );
    if ("error" in tokens) throw new Error(tokens.error);
    const allowed = await rpc("tools/list", {}, { authorization: `Bearer ${tokens.access_token}` });
    expect(allowed.status).toBe(200);
  });
});
