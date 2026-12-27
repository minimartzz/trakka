import { createServerClient } from "@supabase/ssr";

// Accounts scripts/seed.ts creates in the throwaway local database. Shared by
// the authorization tests and the logged-in ZAP scan. scripts/localSupabase.sh
// and supabase/tests/rls.test.sql repeat these values, so change them together.
export const TRIBE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const TRIBE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

export const PASSWORD = "local-stack-only"; // betterleaks:allow

export const ACCOUNTS = {
  superAdmin: { email: "superadmin@trakka.test", tribe: TRIBE_A, roleId: 1 },
  admin: { email: "admin@trakka.test", tribe: TRIBE_A, roleId: 2 },
  member: { email: "member@trakka.test", tribe: TRIBE_A, roleId: 3 },
  outsider: { email: "outsider@trakka.test", tribe: TRIBE_B, roleId: 1 },
} as const;

// .env.local normally points at the hosted dev project, so everything that
// uses these accounts checks it is talking to the local stack first.
export function assertLocalStack() {
  for (const name of ["DATABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"]) {
    const { hostname } = new URL(process.env[name]!);
    if (hostname !== "127.0.0.1" && hostname !== "localhost") {
      throw new Error(`${name} points at ${hostname}, not the local stack`);
    }
  }
}

export async function signIn(email: string) {
  assertLocalStack();
  const cookies = new Map<string, string>();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY!,
    {
      cookies: {
        getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
        setAll: (toSet) =>
          toSet.forEach(({ name, value }) => cookies.set(name, value)),
      },
    },
  );
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: PASSWORD,
  });
  if (error) throw error;
  return cookies;
}
