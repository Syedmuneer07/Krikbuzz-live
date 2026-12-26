import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { SignupSchema } from "@krikbuzz/shared";
import { loadConfig } from "../../env.js";
import { verifiedTarget } from "../../lib/database-config.js";
import { newClient } from "../../lib/prisma.js";
import { hashPassword } from "./security.js";
import { repository, AuthError } from "./repository.js";

async function provision() {
  const config = loadConfig();
  if (
    !config.AUTH_ENABLED ||
    !config.DATABASE_ENABLED ||
    !process.stdin.isTTY ||
    !process.stdout.isTTY
  )
    throw Error();
  const url = verifiedTarget(process.env);
  let hidden = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!hidden) process.stdout.write(chunk);
      done();
    },
  });
  const prompt = createInterface({
    input: process.stdin,
    output,
    terminal: true,
    historySize: 0,
  });
  const cancel = new AbortController();
  prompt.on("SIGINT", () => cancel.abort());
  const ask = (label: string) =>
    prompt.question(label, { signal: cancel.signal });
  const db = newClient(url, 1);
  try {
    const name = await ask("Admin name: ");
    const email = await ask("Admin email: ");
    process.stdout.write("Password (hidden): ");
    hidden = true;
    const password = await ask("");
    process.stdout.write("\n");
    const input = SignupSchema.safeParse({ name, email, password });
    if (!input.success) {
      console.error("Invalid name, email or password.");
      process.exitCode = 1;
      return;
    }
    await repository(() => db).create({
      name: input.data.name,
      email: input.data.email,
      passwordHash: await hashPassword(password, config.BCRYPT_ROUNDS),
      role: "ADMIN",
    });
    console.log("Administrator created.");
  } finally {
    prompt.close();
    await db.$disconnect();
  }
}
provision().catch((error) => {
  console.error(
    error instanceof AuthError && error.status === 409
      ? "Account already exists. No changes made."
      : "Creation failed. Check the interactive terminal, verified development target and authentication settings.",
  );
  process.exitCode = 1;
});
