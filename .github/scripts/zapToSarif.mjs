// Converts a ZAP JSON report to SARIF, so findings go to the
// Security tab. This repo is public: its logs and artifacts are too, but code
// scanning alerts are only visible to people with write access.
// Usage: node .github/scripts/zapToSarif.mjs <zap.json> <out.sarif>
import { readFileSync, writeFileSync } from "node:fs";

const [input, output] = process.argv.slice(2);
// ZAP riskcode: 0 informational, 1 low, 2 medium, 3 high
const LEVELS = ["note", "note", "warning", "error"];

const alerts = JSON.parse(readFileSync(input, "utf8")).site.flatMap(
  (site) => site.alerts,
);
const rules = new Map(
  alerts.map((alert) => [
    alert.pluginid,
    {
      id: alert.pluginid,
      name: alert.name,
      shortDescription: { text: alert.name },
      help: { text: `${alert.desc}\n\n${alert.solution}` },
    },
  ]),
);
const results = alerts.flatMap((alert) =>
  alert.instances.map(({ uri, method, param, attack }) => ({
    ruleId: alert.pluginid,
    level: LEVELS[Number(alert.riskcode)],
    message: {
      text: [
        `${alert.name}: ${method} ${uri}`,
        param && `Parameter: ${param}`,
        attack && `Attack: ${attack}`,
      ]
        .filter(Boolean)
        .join("\n"),
    },
    // Code scanning needs a file path, so use the route
    locations: [
      {
        physicalLocation: {
          artifactLocation: {
            uri: new URL(uri).pathname.replace(/^\/+/, "") || "index",
          },
          region: { startLine: 1 },
        },
      },
    ],
  })),
);

writeFileSync(
  output,
  JSON.stringify({
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      { tool: { driver: { name: "ZAP", rules: [...rules.values()] } }, results },
    ],
  }),
);
console.log(`${results.length} findings sent to the Security tab`);
