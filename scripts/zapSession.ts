// Prints the seeded Admin's session as a Cookie header value, for the
// logged-in ZAP scan (.github/workflows/security-weekly.yml).
import { config } from "dotenv";
import { ACCOUNTS, signIn } from "@/tests/authz/accounts";

// quiet: dotenv would print a banner into the header value
config({ path: ".env.local", quiet: true });

signIn(ACCOUNTS.admin.email).then((cookies) =>
  console.log([...cookies].map(([name, value]) => `${name}=${value}`).join("; ")),
);
