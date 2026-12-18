import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(readFileSync(path.join(__dirname, "data/catalog.json"), "utf8"));

export const SITE_BASE_URL = "https://eormath.com";
export const COUNTRIES = catalog.countries;
export const EOR_PROVIDERS = catalog.providers;

const COUNTRY_BY_SLUG = new Map();
for (const c of COUNTRIES) {
  COUNTRY_BY_SLUG.set(c.slug.toLowerCase(), c);
  COUNTRY_BY_SLUG.set(c.iso2.toLowerCase(), c);
  COUNTRY_BY_SLUG.set(c.name.toLowerCase(), c);
}

const PROVIDER_BY_SLUG = new Map();
for (const p of EOR_PROVIDERS) {
  PROVIDER_BY_SLUG.set(p.slug.toLowerCase(), p);
  PROVIDER_BY_SLUG.set(p.shortName.toLowerCase(), p);
  PROVIDER_BY_SLUG.set(p.name.toLowerCase(), p);
}

export function round2(n) {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function formatUsd(value, decimals = 0) {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function findCountry(query) {
  if (!query || typeof query !== "string") return null;
  const key = query.trim().toLowerCase();
  if (COUNTRY_BY_SLUG.has(key)) return COUNTRY_BY_SLUG.get(key);
  return (
    COUNTRIES.find(
      (c) =>
        c.slug.toLowerCase().includes(key) ||
        c.name.toLowerCase().includes(key) ||
        c.iso2.toLowerCase() === key
    ) || null
  );
}

export function findProvider(query) {
  if (!query || typeof query !== "string") return null;
  const key = query.trim().toLowerCase();
  if (PROVIDER_BY_SLUG.has(key)) return PROVIDER_BY_SLUG.get(key);
  return (
    EOR_PROVIDERS.find(
      (p) => p.slug.toLowerCase().includes(key) || p.name.toLowerCase().includes(key)
    ) || null
  );
}

export function calculateCountryCost({
  country,
  baseSalaryUsd,
  includeMandatoryBonus = true,
}) {
  const resolved = typeof country === "string" ? findCountry(country) : country;
  if (!resolved) {
    throw new Error(`Unknown country "${country}". Run list command to see all ${COUNTRIES.length} supported countries.`);
  }

  const safeSalaryUsd = Math.max(
    0,
    Number.isFinite(baseSalaryUsd) ? Number(baseSalaryUsd) : resolved.defaultSalaryUsd
  );
  const fx =
    Number.isFinite(resolved.usdToLocalRate) && resolved.usdToLocalRate > 0
      ? resolved.usdToLocalRate
      : 1;
  const baseSalaryLocal = safeSalaryUsd * fx;

  const bonusPct =
    includeMandatoryBonus && resolved.mandatoryBonus.bonusPctOfAnnualBase > 0
      ? resolved.mandatoryBonus.bonusPctOfAnnualBase
      : 0;

  const mandatoryBonusUsd = safeSalaryUsd * (bonusPct / 100);
  const mandatoryBonusLocal = mandatoryBonusUsd * fx;

  const totalCashGrossUsd = safeSalaryUsd + mandatoryBonusUsd;
  const totalCashGrossLocal = baseSalaryLocal + mandatoryBonusLocal;

  const contributions = resolved.employerContributions.map((item) => {
    const eligibleLocal = item.appliesToBonus ? totalCashGrossLocal : baseSalaryLocal;
    const floor = item.thresholdLocal ?? 0;
    const ceiling = item.annualCapLocal ?? Infinity;
    const taxableBandLocal = Math.max(0, Math.min(eligibleLocal, ceiling) - floor);
    const amountLocal = taxableBandLocal * (item.ratePct / 100);
    const amountUsd = amountLocal / fx;

    const capApplied = item.annualCapLocal !== undefined && eligibleLocal > item.annualCapLocal;
    const thresholdApplied = item.thresholdLocal !== undefined && item.thresholdLocal > 0;
    const effectiveRatePct = totalCashGrossLocal > 0 ? (amountLocal / totalCashGrossLocal) * 100 : 0;

    return {
      name: item.name,
      category: item.category,
      nominalRatePct: item.ratePct,
      effectiveRatePct: round2(effectiveRatePct),
      capApplied,
      thresholdApplied,
      amountLocal: round2(amountLocal),
      amountUsd: round2(amountUsd),
      note: item.note,
    };
  });

  const employerTaxesLocal = contributions.reduce((sum, c) => sum + c.amountLocal, 0);
  const employerTaxesUsd = employerTaxesLocal / fx;
  const effectiveEmployerTaxPct =
    totalCashGrossUsd > 0 ? (employerTaxesUsd / totalCashGrossUsd) * 100 : 0;

  const directEmployerCostUsd = totalCashGrossUsd + employerTaxesUsd;
  const directEmployerCostLocal = totalCashGrossLocal + employerTaxesLocal;

  const loadedMultiplierOnBase = safeSalaryUsd > 0 ? directEmployerCostUsd / safeSalaryUsd : 1;
  const loadedMultiplierOnCash = totalCashGrossUsd > 0 ? directEmployerCostUsd / totalCashGrossUsd : 1;

  return {
    country: {
      slug: resolved.slug,
      name: resolved.name,
      iso2: resolved.iso2,
      region: resolved.region,
      currencyCode: resolved.currencyCode,
      usdToLocalRate: resolved.usdToLocalRate,
      statutoryLeaveDays: resolved.statutoryLeaveDays,
      publicHolidays: resolved.publicHolidays,
      typicalOnboardingDays: resolved.typicalOnboardingDays,
      eorComplexity: resolved.eorComplexity,
      mandatoryBonus: resolved.mandatoryBonus,
      sourceNotes: resolved.sourceNotes,
    },
    baseSalaryUsd: round2(safeSalaryUsd),
    baseSalaryLocal: round2(baseSalaryLocal),
    mandatoryBonusUsd: round2(mandatoryBonusUsd),
    mandatoryBonusLocal: round2(mandatoryBonusLocal),
    totalCashGrossUsd: round2(totalCashGrossUsd),
    totalCashGrossLocal: round2(totalCashGrossLocal),
    employerTaxesUsd: round2(employerTaxesUsd),
    employerTaxesLocal: round2(employerTaxesLocal),
    effectiveEmployerTaxPct: round2(effectiveEmployerTaxPct),
    directEmployerCostUsd: round2(directEmployerCostUsd),
    directEmployerCostLocal: round2(directEmployerCostLocal),
    loadedMultiplierOnBase: Number(loadedMultiplierOnBase.toFixed(4)),
    loadedMultiplierOnCash: Number(loadedMultiplierOnCash.toFixed(4)),
    contributions,
    citationUrl: `${SITE_BASE_URL}/countries/${resolved.slug}`,
    bonusGuideUrl: `${SITE_BASE_URL}/13th-month-salary`,
  };
}

export function calculateProviderTco({
  breakdown,
  provider,
  billingCycle = "annual",
  fxSpreadOverridePct = null,
}) {
  const monthlyEorFeeUsd =
    billingCycle === "monthly" ? provider.monthlyListFeeUsd : provider.annualMonthlyFeeUsd;
  const annualEorFeeUsd = monthlyEorFeeUsd * 12;

  const isUsdPayroll = breakdown.country.currencyCode === "USD";
  const safeOverride =
    fxSpreadOverridePct !== null &&
    fxSpreadOverridePct !== undefined &&
    Number.isFinite(fxSpreadOverridePct)
      ? Math.max(0, Number(fxSpreadOverridePct))
      : null;

  const fxSpreadPctUsed = isUsdPayroll
    ? 0
    : safeOverride !== null
      ? safeOverride
      : provider.fxSpreadPct;

  const annualFxLeakageUsd = breakdown.directEmployerCostUsd * (fxSpreadPctUsed / 100);
  const monthlyPayrollPlusTaxUsd = breakdown.directEmployerCostUsd / 12;
  const depositLockupUsd = monthlyPayrollPlusTaxUsd * provider.depositMonths;
  const eorOverheadUsd = annualEorFeeUsd + annualFxLeakageUsd;
  const allInAnnualCostUsd = breakdown.directEmployerCostUsd + eorOverheadUsd;
  const year1CashRequiredUsd = allInAnnualCostUsd + depositLockupUsd;

  return {
    providerSlug: provider.slug,
    providerName: provider.name,
    entityModel: provider.entityModel,
    countriesCovered: provider.countriesCovered,
    billingCycle,
    monthlyEorFeeUsd: round2(monthlyEorFeeUsd),
    annualEorFeeUsd: round2(annualEorFeeUsd),
    fxSpreadPctUsed: round2(fxSpreadPctUsed),
    annualFxLeakageUsd: round2(annualFxLeakageUsd),
    depositMonths: provider.depositMonths,
    depositLockupUsd: round2(depositLockupUsd),
    eorOverheadUsd: round2(eorOverheadUsd),
    allInAnnualCostUsd: round2(allInAnnualCostUsd),
    year1CashRequiredUsd: round2(year1CashRequiredUsd),
    providerUrl: `${SITE_BASE_URL}/providers/${provider.slug}`,
  };
}

export function compareProvidersForCountry({
  country,
  baseSalaryUsd,
  includeMandatoryBonus = true,
  billingCycle = "annual",
  fxSpreadOverridePct = null,
  providerSlugs = null,
}) {
  const breakdown = calculateCountryCost({
    country,
    baseSalaryUsd,
    includeMandatoryBonus,
  });

  const targetProviders =
    Array.isArray(providerSlugs) && providerSlugs.length > 0
      ? providerSlugs
          .map((slug) => findProvider(slug))
          .filter(Boolean)
      : EOR_PROVIDERS;

  if (targetProviders.length === 0) {
    throw new Error("No matching EOR providers found.");
  }

  const providers = targetProviders
    .map((provider) =>
      calculateProviderTco({
        breakdown,
        provider,
        billingCycle,
        fxSpreadOverridePct,
      })
    )
    .sort((a, b) => a.allInAnnualCostUsd - b.allInAnnualCostUsd);

  return {
    breakdown,
    providers,
    cheapestAllIn: providers[0],
    mostExpensiveAllIn: providers[providers.length - 1],
    annualSpreadUsd: round2(
      providers[providers.length - 1].allInAnnualCostUsd - providers[0].allInAnnualCostUsd
    ),
    citationUrl: `${SITE_BASE_URL}/countries/${breakdown.country.slug}`,
    compareUrl: `${SITE_BASE_URL}/compare`,
  };
}

export function calculateEorVsEntity({
  headcount = 5,
  eorFeePerSeatMoUsd = 599,
  incorporationCostUsd = 12000,
  monthlyAccountingComplianceUsd = 1800,
  annualAuditTaxReturnUsd = 6500,
  registeredOfficeAndDirectorAnnualUsd = 4500,
  windDownCostUsd = 10000,
  avgSalaryPlusTaxUsd = 90000,
  fxSpreadSavedPct = 1.25,
  horizonYears = 3,
} = {}) {
  const safeNonNeg = (n, fallback) =>
    Number.isFinite(Number(n)) ? Math.max(0, Number(n)) : fallback;

  const hc = Math.max(1, Number.isFinite(Number(headcount)) ? Math.floor(Number(headcount)) : 5);
  const feeMo = safeNonNeg(eorFeePerSeatMoUsd, 599);
  const incorp = safeNonNeg(incorporationCostUsd, 12000);
  const acctMo = safeNonNeg(monthlyAccountingComplianceUsd, 1800);
  const auditYr = safeNonNeg(annualAuditTaxReturnUsd, 6500);
  const directorYr = safeNonNeg(registeredOfficeAndDirectorAnnualUsd, 4500);
  const windDown = safeNonNeg(windDownCostUsd, 10000);
  const salaryTax = safeNonNeg(avgSalaryPlusTaxUsd, 90000);
  const fxSaved = safeNonNeg(fxSpreadSavedPct, 1.25);
  const years = Math.max(1, Math.min(10, Number.isFinite(Number(horizonYears)) ? Math.floor(Number(horizonYears)) : 3));

  const eorAnnualPerSeatUsd = feeMo * 12 + salaryTax * (fxSaved / 100);
  const eorAnnualFixedUsd = hc * eorAnnualPerSeatUsd;
  const entityAnnualFixedUsd = acctMo * 12 + auditYr + directorYr;

  const breakEvenHeadcountYear1 = Math.ceil(
    (incorp + entityAnnualFixedUsd) / Math.max(1, eorAnnualPerSeatUsd)
  );
  const breakEvenHeadcountOngoing = Math.ceil(
    entityAnnualFixedUsd / Math.max(1, eorAnnualPerSeatUsd)
  );

  const totalMonths = Math.max(12, years * 12);
  let eorCum = 0;
  let entityCum = incorp;
  let breakEvenMonth = null;

  for (let m = 1; m <= totalMonths; m++) {
    eorCum += eorAnnualFixedUsd / 12;
    entityCum += entityAnnualFixedUsd / 12;
    if (breakEvenMonth === null && entityCum <= eorCum) {
      breakEvenMonth = m;
    }
  }

  const rows = [];
  let yEorCum = 0;
  let yEntityCum = 0;
  for (let y = 1; y <= years; y++) {
    const eorAnnual = eorAnnualFixedUsd;
    const entityAnnual = entityAnnualFixedUsd + (y === 1 ? incorp : 0);
    yEorCum += eorAnnual;
    yEntityCum += entityAnnual;
    rows.push({
      year: y,
      eorAnnualUsd: round2(eorAnnual),
      entityAnnualUsd: round2(entityAnnual),
      eorCumulativeUsd: round2(yEorCum),
      entityCumulativeUsd: round2(yEntityCum),
      cumulativeDeltaUsd: round2(yEorCum - yEntityCum),
    });
  }

  const finalDelta = rows[rows.length - 1]?.cumulativeDeltaUsd ?? 0;
  const recommendation =
    finalDelta > windDown
      ? `Local Entity saves ${formatUsd(finalDelta)} over ${years} yrs (even after ${formatUsd(windDown)} wind-down reserve).`
      : finalDelta > 0
        ? `Entity narrowly beats EOR on direct cash over ${years} yrs (${formatUsd(finalDelta)}), but a ${formatUsd(windDown)} wind-down reserve erodes the margin — EOR preserves exit optionality.`
        : `EOR wins by ${formatUsd(Math.abs(finalDelta))} over ${years} yrs while eliminating incorporation, local director, and wind-down liabilities.`;

  return {
    inputs: {
      headcount: hc,
      eorFeePerSeatMoUsd: feeMo,
      incorporationCostUsd: incorp,
      monthlyAccountingComplianceUsd: acctMo,
      annualAuditTaxReturnUsd: auditYr,
      registeredOfficeAndDirectorAnnualUsd: directorYr,
      windDownCostUsd: windDown,
      avgSalaryPlusTaxUsd: salaryTax,
      fxSpreadSavedPct: fxSaved,
      horizonYears: years,
    },
    eorAnnualPerSeatUsd: round2(eorAnnualPerSeatUsd),
    entityAnnualFixedUsd: round2(entityAnnualFixedUsd),
    breakEvenHeadcountYear1,
    breakEvenHeadcountOngoing,
    breakEvenMonth,
    finalCumulativeDeltaUsd: round2(finalDelta),
    recommendation,
    rows,
    citationUrl: `${SITE_BASE_URL}/eor-vs-entity`,
  };
}

export function listCatalog({ region = null, mandatoryBonusOnly = false } = {}) {
  let countries = COUNTRIES;
  if (region) {
    const r = region.trim().toLowerCase();
    countries = countries.filter((c) => c.region.toLowerCase() === r);
  }
  if (mandatoryBonusOnly) {
    countries = countries.filter((c) => c.mandatoryBonus.hasMandatoryBonus);
  }
  return {
    countryCount: countries.length,
    providerCount: EOR_PROVIDERS.length,
    countries: countries.map((c) => ({
      slug: c.slug,
      name: c.name,
      iso2: c.iso2,
      region: c.region,
      currencyCode: c.currencyCode,
      defaultSalaryUsd: c.defaultSalaryUsd,
      mandatoryBonusPct: c.mandatoryBonus.bonusPctOfAnnualBase,
      mandatoryBonusLabel: c.mandatoryBonus.bonusLabel,
      url: `${SITE_BASE_URL}/countries/${c.slug}`,
    })),
    providers: EOR_PROVIDERS.map((p) => ({
      slug: p.slug,
      name: p.name,
      annualMonthlyFeeUsd: p.annualMonthlyFeeUsd,
      monthlyListFeeUsd: p.monthlyListFeeUsd,
      fxSpreadPct: p.fxSpreadPct,
      depositMonths: p.depositMonths,
      entityModel: p.entityModel,
      countriesCovered: p.countriesCovered,
      url: `${SITE_BASE_URL}/providers/${p.slug}`,
    })),
    citationUrl: `${SITE_BASE_URL}/countries`,
  };
}
