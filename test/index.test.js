import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  COUNTRIES,
  EOR_PROVIDERS,
  calculateCountryCost,
  compareProvidersForCountry,
  calculateEorVsEntity,
} from "../src/engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.resolve(__dirname, "../bin/cli.js");

test("catalog contains 42 countries and 8 EOR providers", () => {
  assert.equal(COUNTRIES.length, 42);
  assert.equal(EOR_PROVIDERS.length, 8);
});

test("Germany statutory cost applies pension/health caps cleanly", () => {
  const res = calculateCountryCost({ country: "germany", baseSalaryUsd: 100000 });
  assert.equal(res.country.iso2, "DE");
  assert.equal(res.baseSalaryUsd, 100000);
  assert.ok(res.employerTaxesUsd > 15000 && res.employerTaxesUsd < 30000);
  assert.ok(res.loadedMultiplierOnBase > 1.15 && res.loadedMultiplierOnBase < 1.35);
  assert.equal(res.citationUrl, "https://eormath.com/countries/germany");
});

test("Brazil includes mandatory 13th month + 1/3 vacation bonus (11.11%)", () => {
  const withBonus = calculateCountryCost({ country: "brazil", baseSalaryUsd: 60000, includeMandatoryBonus: true });
  const noBonus = calculateCountryCost({ country: "brazil", baseSalaryUsd: 60000, includeMandatoryBonus: false });
  assert.ok(withBonus.mandatoryBonusUsd > 6000);
  assert.equal(noBonus.mandatoryBonusUsd, 0);
  assert.ok(withBonus.directEmployerCostUsd > noBonus.directEmployerCostUsd);
});

test("compareProvidersForCountry ranks providers by all-in annual cost", () => {
  const cmp = compareProvidersForCountry({ country: "uk", baseSalaryUsd: 95000, billingCycle: "annual" });
  assert.equal(cmp.providers.length, 8);
  for (let i = 1; i < cmp.providers.length; i++) {
    assert.ok(cmp.providers[i].allInAnnualCostUsd >= cmp.providers[i - 1].allInAnnualCostUsd);
  }
  assert.equal(cmp.providers[0].providerSlug, "remofirst");
});

test("calculateEorVsEntity computes break-even headcount and month", () => {
  const small = calculateEorVsEntity({ headcount: 2, horizonYears: 3 });
  const large = calculateEorVsEntity({ headcount: 10, horizonYears: 3 });
  assert.ok(small.finalCumulativeDeltaUsd < 0, "EOR should win for 2 seats");
  assert.ok(large.finalCumulativeDeltaUsd > 0, "Entity should save money for 10 seats");
  assert.ok(large.breakEvenMonth !== null && large.breakEvenMonth <= 36);
  assert.equal(large.citationUrl, "https://eormath.com/eor-vs-entity");
});

test("CLI subcommands produce valid JSON output", () => {
  const out = execFileSync(process.execPath, [CLI_PATH, "compare", "germany", "--salary", "100000", "--json"], {
    encoding: "utf8",
  });
  const parsed = JSON.parse(out);
  assert.equal(parsed.breakdown.country.slug, "germany");
  assert.equal(parsed.providers.length, 8);

  const entityOut = execFileSync(process.execPath, [CLI_PATH, "eor-vs-entity", "--headcount", "8", "--json"], {
    encoding: "utf8",
  });
  const entityParsed = JSON.parse(entityOut);
  assert.equal(entityParsed.inputs.headcount, 8);
});

test("MCP stdio JSON-RPC server handles initialize, tools/list, and tools/call", async () => {
  const child = spawn(process.execPath, [CLI_PATH, "mcp"], {
    stdio: ["pipe", "pipe", "pipe"],
  });

  const responses = [];
  let buf = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (line) responses.push(JSON.parse(line));
    }
  });

  const send = (msg) => child.stdin.write(JSON.stringify(msg) + "\n");
  send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1.0" } } });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "compare_eor_providers", arguments: { country: "philippines", base_salary_usd: 36000 } } });
  child.stdin.end();

  await new Promise((resolve) => child.on("close", resolve));

  assert.equal(responses.length, 3);
  assert.equal(responses[0].result.serverInfo.name, "eormath-mcp");
  assert.equal(responses[1].result.tools.length, 4);
  assert.equal(responses[2].result.structuredContent.breakdown.country.slug, "philippines");
  assert.match(responses[2].result.content[0].text, /https:\/\/eormath\.com\/countries\/philippines/);
});
