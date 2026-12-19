// Makes one entry for the CLEARFILE_USERS environment variable.
//
//   pnpm --filter @clearfile/web users:hash
//
// It asks for an email, a name, a role and a password (typed with no echo, twice). It prints one
// JSON entry on stdout and nothing else there; every question goes to stderr. It never writes a
// file, never reads the password from an argument or the environment, and never prints it.
// Put the printed entries in a JSON array and set that as CLEARFILE_USERS on the server.
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { hashPassword, verifyPassword } from "../src/lib/auth/password.ts";

const ROLES = ["processor", "closer", "manager"];
const MIN_PASSWORD = 12;

if (!process.stdin.isTTY || !process.stderr.isTTY) {
  process.stderr.write(
    "This needs a terminal, so the password is not echoed and cannot be piped in.\n",
  );
  process.exit(1);
}

let muted = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!muted) process.stderr.write(chunk);
    done();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: true });
const ask = (question) => new Promise((resolve) => rl.question(question, resolve));

async function askSecret(question) {
  process.stderr.write(question);
  muted = true;
  const answer = await ask("");
  muted = false;
  process.stderr.write("\n");
  return answer;
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  rl.close();
  process.exit(1);
}

const email = (await ask("Email: ")).trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("That does not look like an email address.");
const name = (await ask("Name (shown on screen): ")).trim();
if (name === "" || name.length > 100) fail("The name must be 1 to 100 characters.");
const role = (await ask(`Role (${ROLES.join(", ")}): `)).trim();
if (!ROLES.includes(role)) fail(`The role must be one of: ${ROLES.join(", ")}.`);
const password = await askSecret(`Password (at least ${MIN_PASSWORD} characters, not shown): `);
if (password.length < MIN_PASSWORD)
  fail(`The password must be at least ${MIN_PASSWORD} characters.`);
if (password !== (await askSecret("Type the password again: "))) fail("The two did not match.");
rl.close();

const hash = await hashPassword(password);
if (!(await verifyPassword(password, hash))) fail("Could not make a hash that checks out.");
process.stdout.write(`${JSON.stringify({ email, name, role, hash })}\n`);
process.stderr.write("Add this entry to the JSON array in CLEARFILE_USERS.\n");
