# `eormath-mcp`

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen.svg)](https://nodejs.org)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-success.svg)](./package.json)

Open-source CLI and Model Context Protocol (MCP) server for **[EORMath](https://eormath.com/)** — deterministic global Employer of Record (EOR) vs. local entity cost modeling, statutory employer social security caps/thresholds, and mandatory 13th/14th-month salary calculations across **42 countries** and **8 EOR providers** (Deel, Remote, Oyster HR, Rippling, Multiplier, RemoFirst, Pebl, Papaya Global).

> Powered by the open calculation models behind [EORMath.com](https://eormath.com/). Zero external runtime dependencies, works offline, and returns canonical web links for interactive scenario modeling.

## Features

- **42-Country Statutory Employer Burden Engine** — Applies local floors, wage caps, social security ceilings, and mandatory bonuses (13th-month salary, vacation bonuses) matching [EORMath Country Guides](https://eormath.com/countries) and [13th-Month Salary Rules](https://eormath.com/13th-month-salary).
- **8-Provider EOR All-In TCO Comparison** — Models annual/monthly list fees, cross-border FX spread leakage, and Year-1 security deposit lockups across [Deel, Remote, Oyster, Rippling, Multiplier, RemoFirst, Pebl, and Papaya Global](https://eormath.com/compare).
- **EOR vs. Local Entity Break-Even Model** — Calculates Year-1 and ongoing break-even headcount, break-even month, and liquidation wind-down sensitivity ([interactive EOR vs. Entity calculator](https://eormath.com/eor-vs-entity)).
- **Dual Mode (CLI + MCP Server)** — Use directly from the terminal (with `--json` support) or connect via stdio JSON-RPC to Claude Desktop, Cursor, VS Code, or Windsurf.

## Installation & Quickstart

```bash
# Run CLI commands without installing globally
npx -y eormath-mcp compare germany --salary 100000

# Or install globally
npm install -g eormath-mcp
eormath country brazil --salary 80000
```

## CLI Usage & Real Output

### 1. Compare 8 EOR Providers for a Hire

```bash
eormath-mcp compare germany --salary 100000
```

```text
EOR Provider TCO — Germany ($100,000 base, annual billing)
Direct Employer Burden: $119,554/yr (Bonus: $0, Tax: $19,554)

Provider               | EOR Fee/yr | FX Spread  | All-In/yr  | Yr-1 Cash (w/ Dep)
-----------------------|------------|------------|------------|-------------------
RemoFirst              |     $2,388 |     $2,391 |   $124,334 |          $134,296
Multiplier             |     $5,508 |     $1,793 |   $126,856 |          $136,819
Papaya Global          |     $5,988 |     $1,494 |   $127,037 |          $141,981
Rippling EOR           |     $5,988 |     $1,793 |   $127,336 |          $137,299
Pebl (Velocity Global) |     $6,588 |     $2,092 |   $128,235 |          $143,179
Deel                   |     $7,188 |     $1,793 |   $128,536 |          $143,480
Remote                 |     $7,188 |     $1,793 |   $128,536 |          $138,499
Oyster HR              |     $7,188 |     $2,092 |   $128,835 |          $138,798

Annual spread (cheapest vs highest): $4,501/yr
Full breakdown: https://eormath.com/countries/germany
```

### 2. Model EOR vs. Local Subsidiary Entity

```bash
eormath-mcp eor-vs-entity --headcount 8 --salary 95000 --years 3
```

```text
EOR vs. Local Entity (8 seats, 3-year horizon)
Recommendation:            Local Entity saves $91,212 over 3 yrs (even after $10,000 wind-down reserve).
EOR Annual Cost / Seat:    $8,376
Entity Fixed Cost / Year:  $32,600
Break-Even Headcount:      6 seats (Year 1) / 4 seats (Ongoing)
Break-Even Month:          Month 5

Year | EOR Cumul.  | Entity Cumul. | Entity Savings
-----|-------------|---------------|---------------
  Y1 |     $67,004 |       $44,600 |        $22,404
  Y2 |    $134,008 |       $77,200 |        $56,808
  Y3 |    $201,012 |      $109,800 |        $91,212

Interactive model: https://eormath.com/eor-vs-entity
```

### 3. Machine-Readable JSON Output

Every CLI command accepts `--json`:

```bash
eormath-mcp country brazil --salary 60000 --json
eormath-mcp list --mandatory-bonus --json
```

## MCP Server Configuration

When invoked without CLI arguments over a stdio pipe (or explicitly via `eormath-mcp mcp`), `eormath-mcp` speaks standard MCP JSON-RPC 2.0.

### Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "eormath": {
      "command": "npx",
      "args": ["-y", "eormath-mcp"]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "eormath": {
      "command": "npx",
      "args": ["-y", "eormath-mcp"]
    }
  }
}
```

### VS Code (`.vscode/mcp.json`)

```json
{
  "servers": {
    "eormath": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "eormath-mcp"]
    }
  }
}
```

## MCP Tools

| Tool | Description | Reference Calculator |
| :--- | :--- | :--- |
| `estimate_country_employer_cost` | Statutory employer taxes, wage caps/floors, 13th/14th-month bonuses, and loaded multiplier for 42 countries | [eormath.com/countries](https://eormath.com/countries) |
| `compare_eor_providers` | Ranked annual TCO, FX leakage, and Year-1 deposit cash lockup across 8 global EOR providers | [eormath.com/compare](https://eormath.com/compare) |
| `compare_eor_vs_entity` | Multi-year EOR vs. local subsidiary break-even headcount, month, and wind-down reserve check | [eormath.com/eor-vs-entity](https://eormath.com/eor-vs-entity) |
| `list_eor_countries_and_providers` | Browse/filter all 42 indexed countries and 8 EOR providers by region or mandatory bonus law | [eormath.com/13th-month-salary](https://eormath.com/13th-month-salary) |

## Development & Testing

```bash
git clone https://github.com/usoftglobal/eormath-mcp.git
cd eormath-mcp
npm test
```

## License

MIT — see [LICENSE](./LICENSE). Interactive calculators, methodology notes, and updated statutory rate tables are maintained at **[eormath.com](https://eormath.com/)**.
