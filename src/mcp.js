import {
  calculateCountryCost,
  compareProvidersForCountry,
  calculateEorVsEntity,
  listCatalog,
  formatUsd,
} from "./engine.js";

export const SERVER_NAME = "eormath-mcp";
export const SERVER_VERSION = "1.0.0";
export const DEFAULT_PROTOCOL_VERSION = "2025-03-26";

export const TOOLS = [
  {
    name: "estimate_country_employer_cost",
    description:
      "Calculate statutory employer taxes, wage caps/thresholds, mandatory 13th/14th-month bonuses, and fully loaded employment multiplier for hiring in any of 42 countries (powered by EORMath.com).",
    inputSchema: {
      type: "object",
      properties: {
        country: {
          type: "string",
          description: "Country slug, ISO-2 code, or name (e.g., 'germany', 'DE', 'brazil', 'philippines', 'uk', 'india').",
        },
        base_salary_usd: {
          type: "number",
          description: "Annual 12-month gross base salary in USD. Defaults to the country's senior remote benchmark if omitted.",
        },
        include_mandatory_bonus: {
          type: "boolean",
          description: "Include statutory 13th/14th-month or vacation bonus if mandated by local labor law (default: true).",
          default: true,
        },
      },
      required: ["country"],
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "compare_eor_providers",
    description:
      "Compare all-in annual EOR TCO (statutory employer burden + platform fees + FX conversion spread + Year-1 deposit cash lockup) across Deel, Remote, Oyster HR, Rippling, Multiplier, RemoFirst, Pebl, and Papaya Global.",
    inputSchema: {
      type: "object",
      properties: {
        country: {
          type: "string",
          description: "Country slug, ISO-2 code, or name (e.g., 'germany', 'brazil', 'uk', 'singapore').",
        },
        base_salary_usd: {
          type: "number",
          description: "Annual 12-month gross base salary in USD.",
        },
        billing_cycle: {
          type: "string",
          enum: ["annual", "monthly"],
          description: "EOR billing commitment ('annual' or 'monthly', default: 'annual').",
          default: "annual",
        },
        include_mandatory_bonus: {
          type: "boolean",
          description: "Include statutory 13th/14th-month bonus (default: true).",
          default: true,
        },
        fx_spread_override_pct: {
          type: "number",
          description: "Optional custom FX conversion spread % to test sensitivity across providers.",
        },
        providers: {
          type: "array",
          items: { type: "string" },
          description: "Optional subset of provider slugs (e.g., ['deel', 'remote', 'oyster', 'rippling']).",
        },
      },
      required: ["country"],
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "compare_eor_vs_entity",
    description:
      "Model multi-year Employer of Record (EOR) vs. setting up a local subsidiary entity — returns Year-1 & ongoing break-even headcount, break-even month, cumulative savings, and wind-down sensitivity.",
    inputSchema: {
      type: "object",
      properties: {
        headcount: { type: "integer", description: "Number of employees in the target country (default: 5)." },
        eor_fee_per_seat_mo_usd: { type: "number", description: "Monthly EOR fee per employee in USD (default: 599)." },
        avg_salary_plus_tax_usd: { type: "number", description: "Average annual loaded salary + employer tax per seat in USD (default: 90000)." },
        incorporation_cost_usd: { type: "number", description: "One-time entity incorporation & legal setup cost in USD (default: 12000)." },
        monthly_accounting_compliance_usd: { type: "number", description: "Monthly local payroll/bookkeeping retainer in USD (default: 1800)." },
        annual_audit_tax_return_usd: { type: "number", description: "Annual statutory audit & corporate tax filing cost in USD (default: 6500)." },
        registered_office_and_director_annual_usd: { type: "number", description: "Annual registered address & resident director fees in USD (default: 4500)." },
        wind_down_cost_usd: { type: "number", description: "Estimated entity liquidation / wind-down reserve in USD (default: 10000)." },
        fx_spread_saved_pct: { type: "number", description: "FX spread % saved by funding payroll from a local entity bank account (default: 1.25)." },
        horizon_years: { type: "integer", description: "Modeling horizon in years (1–10, default: 3)." },
      },
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "list_eor_countries_and_providers",
    description:
      "List all 42 supported countries (with mandatory 13th/14th-month bonus flags) and 8 global EOR providers indexed by EORMath.com.",
    inputSchema: {
      type: "object",
      properties: {
        region: {
          type: "string",
          enum: ["Europe", "Americas", "APAC", "MEA"],
          description: "Optional region filter.",
        },
        mandatory_bonus_only: {
          type: "boolean",
          description: "If true, return only countries with statutory 13th/14th-month or vacation bonuses.",
          default: false,
        },
      },
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  },
];

export function callTool(name, args = {}) {
  switch (name) {
    case "estimate_country_employer_cost": {
      const res = calculateCountryCost({
        country: args.country,
        baseSalaryUsd: args.base_salary_usd,
        includeMandatoryBonus: args.include_mandatory_bonus ?? true,
      });
      const lines = [
        `# ${res.country.name} (${res.country.iso2}) Employer Cost Breakdown`,
        `- Base salary: ${formatUsd(res.baseSalaryUsd)}/yr (${res.country.currencyCode} ${Math.round(res.baseSalaryLocal).toLocaleString("en-US")})`,
        `- Mandatory bonus (${res.country.mandatoryBonus.bonusLabel}): ${formatUsd(res.mandatoryBonusUsd)}`,
        `- Statutory employer taxes: ${formatUsd(res.employerTaxesUsd)} (${res.effectiveEmployerTaxPct}% effective on cash gross)`,
        `- Direct employer cost: ${formatUsd(res.directEmployerCostUsd)}/yr (${res.loadedMultiplierOnBase}x base)`,
        `- Source & interactive calculator: ${res.citationUrl}`,
      ];
      return {
        content: [{ type: "text", text: lines.join("\n") + "\n\n```json\n" + JSON.stringify(res, null, 2) + "\n```" }],
        structuredContent: res,
      };
    }

    case "compare_eor_providers": {
      const res = compareProvidersForCountry({
        country: args.country,
        baseSalaryUsd: args.base_salary_usd,
        billingCycle: args.billing_cycle || "annual",
        includeMandatoryBonus: args.include_mandatory_bonus ?? true,
        fxSpreadOverridePct: args.fx_spread_override_pct ?? null,
        providerSlugs: args.providers ?? null,
      });
      const topRows = res.providers
        .map(
          (p, i) =>
            `${i + 1}. **${p.providerName}**: ${formatUsd(p.allInAnnualCostUsd)}/yr all-in (Fee ${formatUsd(p.annualEorFeeUsd)} + FX ${formatUsd(p.annualFxLeakageUsd)}, Year-1 cash w/ deposit ${formatUsd(p.year1CashRequiredUsd)})`
        )
        .join("\n");
      const text = [
        `# EOR Provider TCO Comparison — ${res.breakdown.country.name} (${formatUsd(res.breakdown.baseSalaryUsd)} base)`,
        `Direct employer cost (salary + mandatory bonus + statutory tax): ${formatUsd(res.breakdown.directEmployerCostUsd)}/yr`,
        "",
        topRows,
        "",
        `- Interactive breakdown: ${res.citationUrl}`,
        `- Full comparison matrix: ${res.compareUrl}`,
      ].join("\n");
      return {
        content: [{ type: "text", text }],
        structuredContent: res,
      };
    }

    case "compare_eor_vs_entity": {
      const res = calculateEorVsEntity({
        headcount: args.headcount,
        eorFeePerSeatMoUsd: args.eor_fee_per_seat_mo_usd,
        avgSalaryPlusTaxUsd: args.avg_salary_plus_tax_usd,
        incorporationCostUsd: args.incorporation_cost_usd,
        monthlyAccountingComplianceUsd: args.monthly_accounting_compliance_usd,
        annualAuditTaxReturnUsd: args.annual_audit_tax_return_usd,
        registeredOfficeAndDirectorAnnualUsd: args.registered_office_and_director_annual_usd,
        windDownCostUsd: args.wind_down_cost_usd,
        fxSpreadSavedPct: args.fx_spread_saved_pct,
        horizonYears: args.horizon_years,
      });
      const text = [
        `# EOR vs. Local Entity Analysis (${res.inputs.headcount} seats, ${res.inputs.horizonYears}-year horizon)`,
        `- Recommendation: ${res.recommendation}`,
        `- Year-1 break-even headcount: ${res.breakEvenHeadcountYear1} seats | Ongoing break-even: ${res.breakEvenHeadcountOngoing} seats`,
        `- Break-even month: ${res.breakEvenMonth ? `Month ${res.breakEvenMonth}` : "Beyond horizon"}`,
        `- Interactive model: ${res.citationUrl}`,
      ].join("\n");
      return {
        content: [{ type: "text", text }],
        structuredContent: res,
      };
    }

    case "list_eor_countries_and_providers": {
      const res = listCatalog({
        region: args.region ?? null,
        mandatoryBonusOnly: Boolean(args.mandatory_bonus_only),
      });
      const text = `Found ${res.countryCount} countries and ${res.providerCount} EOR providers. Reference: ${res.citationUrl}`;
      return {
        content: [{ type: "text", text: text + "\n\n```json\n" + JSON.stringify(res, null, 2) + "\n```" }],
        structuredContent: res,
      };
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

export function handleJsonRpcMessage(msg) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") {
    return {
      jsonrpc: "2.0",
      id: msg?.id ?? null,
      error: { code: -32600, message: "Invalid JSON-RPC 2.0 Request" },
    };
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, "id") && msg.id !== undefined;
  const { id, method, params } = msg;

  if (method === "notifications/initialized" || (typeof method === "string" && method.startsWith("notifications/"))) {
    return null;
  }

  if (method === "initialize") {
    const protocolVersion =
      typeof params?.protocolVersion === "string" && params.protocolVersion
        ? params.protocolVersion
        : DEFAULT_PROTOCOL_VERSION;
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      },
    };
  }

  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }

  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }

  if (method === "tools/call") {
    try {
      const toolName = params?.name;
      const toolArgs = params?.arguments ?? {};
      const result = callTool(toolName, toolArgs);
      return { jsonrpc: "2.0", id, result };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [{ type: "text", text: `Error: ${err instanceof Error ? err.message : String(err)}` }],
        },
      };
    }
  }

  if (!hasId) return null;
  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

export function startStdioMcpServer(input = process.stdin, output = process.stdout) {
  let buffer = "";
  const send = (payload) => {
    if (!payload) return;
    output.write(JSON.stringify(payload) + "\n");
  };

  const processLine = (raw) => {
    const line = raw.trim();
    if (!line) return;
    try {
      const parsed = JSON.parse(line);
      send(handleJsonRpcMessage(parsed));
    } catch {
      send({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      });
    }
  };

  input.setEncoding("utf8");
  input.on("data", (chunk) => {
    buffer += chunk;
    while (buffer.length > 0) {
      if (buffer.startsWith("Content-Length:")) {
        const headerEnd = buffer.indexOf("\r\n\r\n");
        if (headerEnd === -1) break;
        const header = buffer.slice(0, headerEnd);
        const match = header.match(/Content-Length:\s*(\d+)/i);
        if (!match) {
          buffer = buffer.slice(headerEnd + 4);
          continue;
        }
        const len = Number(match[1]);
        const bodyStart = headerEnd + 4;
        if (Buffer.byteLength(buffer.slice(bodyStart), "utf8") < len) break;
        const bodyBuf = Buffer.from(buffer.slice(bodyStart), "utf8");
        const bodyStr = bodyBuf.subarray(0, len).toString("utf8");
        buffer = bodyBuf.subarray(len).toString("utf8");
        processLine(bodyStr);
      } else {
        const nl = buffer.indexOf("\n");
        if (nl === -1) break;
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 1);
        processLine(line);
      }
    }
  });
}
