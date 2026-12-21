// Génère AUTH_PASSWORD_HASH (scrypt) à coller dans les variables d'environnement Vercel.
import { randomBytes, scrypt } from "node:crypto";
import { createInterface } from "node:readline/promises";

const N = 16384;
const R = 8;
const P = 1;

async function ask() {
  if (process.argv[2]) return process.argv[2];
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const value = await rl.question("Mot de passe : ");
  rl.close();
  return value;
}

const password = await ask();
if (password.length < 12) {
  console.error("12 caractères minimum.");
  process.exit(1);
}
const salt = randomBytes(16);
scrypt(password.normalize("NFKC"), salt, 32, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 }, (error, key) => {
  if (error) throw error;
  console.log(["scrypt", N, R, P, salt.toString("base64url"), key.toString("base64url")].join(":"));
  console.log(`AUTH_SECRET suggéré : ${randomBytes(32).toString("base64url")}`);
});
