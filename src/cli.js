import {
  calculateCountryCost,
  compareProvidersForCountry,
  calculateEorVsEntity,
  listCatalog,
  formatUsd,
  SITE_BASE_URL,
} from "./engine.js";
import { SERVER_NAME, SERVER_VERSION, startStdioMcpServer } from "./mcp.js";

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (arg === "-h") {
      flags.help = true;
    } else if (arg === "-v") {
      flags.version = true;
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function numFlag(flags, key, fallback = undefined) {
  if (flags[key] === undefined) return fallback;
  const n = Number(flags[key]);
  if (!Number.isFinite(n)) {
    throw new Error(`Flag --${key} must be a valid number (got "${flags[key]}").`);
  }
  return n;
}

export function getHelpText() {
  return `${SERVER_NAME} v${SERVER_VERSION} — Global EOR & Statutory Employer Cost CLI + MCP Server
Interactive calculators & country guides: ${SITE_BASE_URL}

USAGE:
  eormath-mcp mcp                                     Start stdio MCP server (also default when piped)
  eormath-mcp country <slug|iso2> [options]           Statutory employer taxes + 13th-month bonus
  eormath-mcp compare <slug|iso2> [options]           Compare 8 EOR providers (Deel, Remote, Oyster, Rippling...)
  eormath-mcp eor-vs-entity [options]                 Multi-year EOR vs. local subsidiary break-even
  eormath-mcp list [--region Europe] [--mandatory-bonus]

OPTIONS (all commands support --json):
  --salary <usd>                 Annual 12-month gross base salary in USD
  --no-bonus                     Exclude statutory 13th/14th-month mandatory bonus
  --billing <annual|monthly>     EOR billing cycle (default: annual)
  --fx-spread <pct>              Override FX conversion spread % for sensitivity testing
  --providers <csv>              Filter providers (e.g. deel,remote,oyster,rippling)
  --headcount <n>                Headcount for eor-vs-entity (default: 5)
  --eor-fee <usd>                Monthly EOR fee per seat (default: 599)
  --incorporation <usd>          Entity setup cost (default: 12000)
  --monthly-accounting <usd>     Monthly accounting/compliance cost (default: 1800)
  --annual-audit <usd>           Annual audit & tax return cost (default: 6500)
  --director-fee <usd>           Annual registered office & director fee (default: 4500)
  --wind-down <usd>              Entity liquidation reserve (default: 10000)
  --years <n>                    Modeling horizon in years (default: 3)
  --json                         Output structured JSON
  -h, --help                     Show this help message
  -v, --version                  Show version

EXAMPLES:
  eormath-mcp country germany --salary 100000
  eormath-mcp compare brazil --salary 80000 --billing annual --json
  eormath-mcp eor-vs-entity --headcount 8 --salary 95000 --years 3
`;
}

export function runCli(argv = process.argv.slice(2), { isTTY = process.stdin.isTTY } = {}) {
  const { positionals, flags } = parseArgs(argv);
  const cmd = positionals[0];

  if (flags.version) {
    console.log(`${SERVER_NAME} ${SERVER_VERSION}`);
    return 0;
  }

  if (cmd === "mcp" || flags.mcp || flags.stdio || (!cmd && !flags.help && !isTTY)) {
    startStdioMcpServer();
    return null;
  }

  if (!cmd || flags.help) {
    console.log(getHelpText());
    return 0;
  }

  const asJson = Boolean(flags.json);

  if (cmd === "country") {
    const slug = positionals[1] || flags.country;
    if (!slug) throw new Error("Missing country argument. Example: eormath-mcp country germany --salary 100000");
    const res = calculateCountryCost({
      country: slug,
      baseSalaryUsd: numFlag(flags, "salary"),
      includeMandatoryBonus: !flags["no-bonus"],
    });
    if (asJson) {
      console.log(JSON.stringify(res, null, 2));
      return 0;
    }
    console.log(`${res.country.name} (${res.country.iso2}) — Statutory Employer Cost`);
    console.log(`Base Salary:          ${formatUsd(res.baseSalaryUsd)}/yr (${res.country.currencyCode} ${Math.round(res.baseSalaryLocal).toLocaleString("en-US")})`);
    console.log(`Mandatory Bonus:      ${formatUsd(res.mandatoryBonusUsd)} (${res.country.mandatoryBonus.bonusLabel})`);
    console.log(`Total Cash Gross:     ${formatUsd(res.totalCashGrossUsd)}/yr`);
    console.log(`Employer Taxes:       ${formatUsd(res.employerTaxesUsd)}/yr (${res.effectiveEmployerTaxPct}% effective)`);
    console.log(`Direct Employer Cost: ${formatUsd(res.directEmployerCostUsd)}/yr (${res.loadedMultiplierOnBase}x base)`);
    console.log("\nStatutory Contributions:");
    for (const c of res.contributions) {
      console.log(`  - ${c.name}: ${formatUsd(c.amountUsd)} (${c.effectiveRatePct}% eff / ${c.nominalRatePct}% nom${c.capApplied ? ", cap applied" : ""})`);
    }
    console.log(`\nInteractive guide: ${res.citationUrl}`);
    return 0;
  }

  if (cmd === "compare" || cmd === "compare-providers") {
    const slug = positionals[1] || flags.country;
    if (!slug) throw new Error("Missing country argument. Example: eormath-mcp compare germany --salary 100000");
    const providersList = typeof flags.providers === "string"
      ? flags.providers.split(",").map((s) => s.trim()).filter(Boolean)
      : null;
    const res = compareProvidersForCountry({
      country: slug,
      baseSalaryUsd: numFlag(flags, "salary"),
      includeMandatoryBonus: !flags["no-bonus"],
      billingCycle: flags.billing === "monthly" ? "monthly" : "annual",
      fxSpreadOverridePct: numFlag(flags, "fx-spread", null),
      providerSlugs: providersList,
    });
    if (asJson) {
      console.log(JSON.stringify(res, null, 2));
      return 0;
    }
    console.log(`EOR Provider TCO — ${res.breakdown.country.name} (${formatUsd(res.breakdown.baseSalaryUsd)} base, ${flags.billing === "monthly" ? "monthly" : "annual"} billing)`);
    console.log(`Direct Employer Burden: ${formatUsd(res.breakdown.directEmployerCostUsd)}/yr (Bonus: ${formatUsd(res.breakdown.mandatoryBonusUsd)}, Tax: ${formatUsd(res.breakdown.employerTaxesUsd)})\n`);
    console.log("Provider             | EOR Fee/yr | FX Spread  | All-In/yr  | Yr-1 Cash (w/ Dep)");
    console.log("---------------------|------------|------------|------------|-------------------");
    for (const p of res.providers) {
      console.log(
        `${p.providerName.padEnd(20)} | ${formatUsd(p.annualEorFeeUsd).padStart(10)} | ${formatUsd(p.annualFxLeakageUsd).padStart(10)} | ${formatUsd(p.allInAnnualCostUsd).padStart(10)} | ${formatUsd(p.year1CashRequiredUsd).padStart(17)}`
      );
    }
    console.log(`\nAnnual spread (cheapest vs highest): ${formatUsd(res.annualSpreadUsd)}/yr`);
    console.log(`Full breakdown: ${res.citationUrl}`);
    return 0;
  }

  if (cmd === "eor-vs-entity") {
    const res = calculateEorVsEntity({
      headcount: numFlag(flags, "headcount", 5),
      eorFeePerSeatMoUsd: numFlag(flags, "eor-fee", 599),
      incorporationCostUsd: numFlag(flags, "incorporation", 12000),
      monthlyAccountingComplianceUsd: numFlag(flags, "monthly-accounting", 1800),
      annualAuditTaxReturnUsd: numFlag(flags, "annual-audit", 6500),
      registeredOfficeAndDirectorAnnualUsd: numFlag(flags, "director-fee", 4500),
      windDownCostUsd: numFlag(flags, "wind-down", 10000),
      avgSalaryPlusTaxUsd: numFlag(flags, "salary", 90000),
      fxSpreadSavedPct: numFlag(flags, "fx-saved-pct", 1.25),
      horizonYears: numFlag(flags, "years", 3),
    });
    if (asJson) {
      console.log(JSON.stringify(res, null, 2));
      return 0;
    }
    console.log(`EOR vs. Local Entity (${res.inputs.headcount} seats, ${res.inputs.horizonYears}-year horizon)`);
    console.log(`Recommendation:            ${res.recommendation}`);
    console.log(`EOR Annual Cost / Seat:    ${formatUsd(res.eorAnnualPerSeatUsd)}`);
    console.log(`Entity Fixed Cost / Year:  ${formatUsd(res.entityAnnualFixedUsd)}`);
    console.log(`Break-Even Headcount:      ${res.breakEvenHeadcountYear1} seats (Year 1) / ${res.breakEvenHeadcountOngoing} seats (Ongoing)`);
    console.log(`Break-Even Month:          ${res.breakEvenMonth ? `Month ${res.breakEvenMonth}` : "Beyond horizon"}\n`);
    console.log("Year | EOR Cumul.  | Entity Cumul. | Entity Savings");
    console.log("-----|-------------|---------------|---------------");
    for (const r of res.rows) {
      console.log(
        `  Y${r.year} | ${formatUsd(r.eorCumulativeUsd).padStart(11)} | ${formatUsd(r.entityCumulativeUsd).padStart(13)} | ${formatUsd(r.cumulativeDeltaUsd).padStart(14)}`
      );
    }
    console.log(`\nInteractive model: ${res.citationUrl}`);
    return 0;
  }

  if (cmd === "list") {
    const res = listCatalog({
      region: typeof flags.region === "string" ? flags.region : null,
      mandatoryBonusOnly: Boolean(flags["mandatory-bonus"]),
    });
    if (asJson) {
      console.log(JSON.stringify(res, null, 2));
      return 0;
    }
    console.log(`Countries (${res.countryCount}):`);
    for (const c of res.countries) {
      const bonus = c.mandatoryBonusPct > 0 ? ` [${c.mandatoryBonusLabel}]` : "";
      console.log(`  - ${c.slug.padEnd(16)} ${c.name} (${c.iso2}, ${c.region}, ${c.currencyCode})${bonus}`);
    }
    console.log(`\nEOR Providers (${res.providerCount}):`);
    for (const p of res.providers) {
      console.log(`  - ${p.slug.padEnd(15)} ${p.name} — $${p.annualMonthlyFeeUsd}/mo annual ($${p.monthlyListFeeUsd}/mo monthly), FX ${p.fxSpreadPct}%, ${p.entityModel}`);
    }
    console.log(`\nBrowse online: ${res.citationUrl}`);
    return 0;
  }

  throw new Error(`Unknown command "${cmd}". Run "eormath-mcp --help" for usage.`);
}
