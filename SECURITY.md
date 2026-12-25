# Security

## Reporting a vulnerability

Please report it privately through [GitHub's private vulnerability reporting](https://github.com/minimartzz/trakka/security/advisories/new), not in a public issue. Include the steps to reproduce it and what an attacker could do with it.

Only the version running at [trakka.co](https://trakka.co) is supported.

## Security tools

### On a developer's machine

| Tool | What it does | When it runs |
| --- | --- | --- |
| Yarn 4 | Refuses package versions less than 3 days old, and blocks install scripts except for an allowlist | Every install |
| lefthook | Runs the git hooks below | Every commit and push |
| Betterleaks | Blocks secrets such as API keys | Before a commit, on staged changes |
| ESLint | Blocks new lint errors | Before a commit, on staged files |
| TypeScript and Vitest | Block type errors and failing tests | Before a push |

### In CI

These run on every push to `dev` or `main` and on every pull request to `main`, except where noted. "Blocks" means the check has to pass before merging to `main`.

| Tool | What it does | Blocks |
| --- | --- | --- |
| Build | Runs lint, typecheck, tests and a production build | Yes |
| Semgrep | Looks for insecure code, including server actions with no auth check | Yes, on findings `main` doesn't have |
| OSV-Scanner | Checks `yarn.lock` for known vulnerabilities | Yes, on vulnerabilities `main` doesn't have |
| Dependency review | Stops a pull request that adds a vulnerable package, and comments on it. Pull requests only | Yes |
| Betterleaks | Looks for secrets in commits that aren't on `main` yet | Yes |
| zizmor | Checks the GitHub Actions workflows for security mistakes | Yes |
| Supabase advisors | Flag database problems, such as tables without row-level security (RLS) | Yes, on errors |
| pgTAP | Tests that RLS blocks writes it should block | Yes |
| Authorization tests | Check the guards for each Tribe Role against a real database | Yes |
| ZAP baseline and Nuclei | Scan the running app, built inside CI | No, results go to the Security tab |

The database jobs use a throwaway Supabase built from `db/migrations`. CI holds no dev or prod credentials.

### Weekly

These run on Mondays, or on demand from the Actions tab.

| Tool | What it does | Where the results go |
| --- | --- | --- |
| ZAP active scan | Attacks the app inside CI, logged in as a seeded Admin | Security tab |
| Nuclei | Checks trakka.co for known vulnerabilities, at 10 requests a second and without intrusive templates | Security tab |
| TruffleHog | Looks through the full git history for secrets that still work | The job fails, and its public log names the file and line but not the secret |

### Always on, through GitHub

- **CodeQL:** scans the code on pushes, pull requests and weekly.
- **Dependabot:** alerts on vulnerable packages and opens pull requests to fix them. It also groups minor and patch updates weekly.
- **Secret scanning with push protection:** rejects pushes that contain a known type of secret.
