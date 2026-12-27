import assert from 'node:assert/strict';
import {
  getEffectiveMonthlyRate,
  calculateMortgagePayment,
  buildMortgageAmortizationSchedule,
  getMortgageSnapshotAsOf,
  calculateFamilyCashFlow,
  getEffectiveVariableRateInfo,
  getHouseholdHomeCarryingCost,
  getEarnerIncomeBreakdown,
  parseCsvRecords,
} from './financeMath.ts';
import { getFallbackBocRates } from './bocRates.ts';
import { computeAccountValueWithHoldings } from './yahooFinance.ts';
import {
  parseHoldingsImportText,
  parseMultipleHoldingsTexts,
  normalizeImportedSymbol,
} from './stockImportParser.ts';

// 1. Canadian fixed semi-annual compounding vs variable monthly compounding
const fixedMonthly = getEffectiveMonthlyRate(5.24, 'fixed');
const variableMonthly = getEffectiveMonthlyRate(5.24, 'variable');
assert.ok(fixedMonthly > 0, 'Fixed monthly rate should be positive');
assert.ok(fixedMonthly < variableMonthly, 'Canadian semi-annual fixed monthly rate should be slightly lower than monthly compounding');

// 2. Payment formula accuracy
const payment = calculateMortgagePayment(600000, 5.24, 300, 'fixed');
assert.ok(payment > 3500 && payment < 3700, `Expected payment ~$3572, got ${payment}`);
assert.equal(calculateMortgagePayment(0, 5.24, 300, 'fixed'), 0);
assert.equal(calculateMortgagePayment(600000, 5.24, 0, 'fixed'), 0);

// 3. Month-on-month amortization schedule integrity
const mortgage = {
  id: 'm1',
  name: 'Primary Home',
  address: '123 Maple St',
  propertyValue: '850000',
  currentBalance: '600000',
  originalAmount: '600000',
  interestRate: '5.24',
  monthlyPayment: String(payment),
  propertyTaxAnnual: '4800',
  homeInsuranceMonthly: '165',
  hoaMonthly: '0',
  startDate: '2023-05-15',
  termMonths: '300',
  loanType: 'fixed' as const,
  renewalDate: '2028-05-15',
  paymentFrequency: 'monthly' as const,
};

const sched = buildMortgageAmortizationSchedule(mortgage);
assert.ok(sched.length > 290 && sched.length <= 305, `Expected ~300 months, got ${sched.length}`);
assert.ok(sched[sched.length - 1].closingBalance < 0.01, 'Final balance must be paid off to zero');

for (let i = 0; i < sched.length; i++) {
  const row = sched[i];
  assert.ok(
    Math.abs((row.openingBalance - row.principalPaid) - row.closingBalance) < 0.01,
    `Month ${row.monthIndex}: opening - principal !== closing`
  );
  if (i > 0) {
    assert.ok(row.closingBalance <= sched[i - 1].closingBalance, 'Balance must strictly decrease month-on-month');
  }
}

// 4. Snapshot as of today deducts elapsed months automatically
const snap = getMortgageSnapshotAsOf(mortgage, new Date(2026, 11, 26)); // Dec 2026
assert.ok(snap.monthsElapsed > 40, `Expected >40 months elapsed from May 2023 to Dec 2026, got ${snap.monthsElapsed}`);
assert.ok(snap.liveBalance < 600000, 'Live balance must be less than original amount');
assert.ok(snap.principalPaidToDate > 0, 'Principal paid to date must be positive');
assert.ok(Math.abs(snap.equityToday - (850000 - snap.liveBalance)) < 0.01, 'Equity must equal value minus live balance');

// 5. Accelerated bi-weekly pays off faster with less total interest
const accelSched = buildMortgageAmortizationSchedule({ ...mortgage, paymentFrequency: 'accelerated' });
assert.ok(accelSched.length < sched.length, 'Accelerated bi-weekly must pay off sooner');
assert.ok(
  accelSched[accelSched.length - 1].cumulativeInterest < sched[sched.length - 1].cumulativeInterest,
  'Accelerated bi-weekly must incur less total interest'
);

// 6. Family Cash Flow — Deficit scenario (Net income default)
const deficitCF = calculateFamilyCashFlow({
  income: [{ id: 'i1', source_type: 'salary', source_name: 'Salary', amount: '8000', frequency: 'monthly' }],
  mortgages: [mortgage], // ~$3572 P&I + $400 tax + $165 ins = ~$4137
  recurringBills: [
    { id: 'b1', name: 'Groceries', category: 'Food', amount: '1200', frequency: 'monthly', essential: true },
    { id: 'b2', name: 'Childcare', category: 'Childcare & Family', amount: '1200', frequency: 'monthly', essential: true },
  ],
  transactions: [{ id: 't1', date: '2026-12-10', description: 'Dining', amount: '300', category: 'Food' }],
  debts: [{ id: 'd1', name: 'Car', balance: '10000', interest_rate: '6', minimum_payment: '400' }],
  creditCards: [],
  effectiveTaxRate: 25,
  useNetIncome: true,
  liquidSavings: 12000,
  monthKey: '2026-12',
});

assert.equal(deficitCF.grossMonthlyIncome, 8000);
assert.equal(deficitCF.netMonthlyIncome, 6000);
assert.equal(deficitCF.isDeficit, true);
assert.ok(deficitCF.monthlyDeficitAmount > 1000, `Expected deficit > $1000, got ${deficitCF.monthlyDeficitAmount}`);
assert.ok(Math.abs(deficitCF.annualNetCashFlow + deficitCF.monthlyDeficitAmount * 12) < 0.01);
assert.ok(deficitCF.deficitRunwayMonths !== null && deficitCF.deficitRunwayMonths > 0);

// 7. Family Cash Flow — Surplus scenario
const surplusCF = calculateFamilyCashFlow({
  income: [{ id: 'i1', source_type: 'salary', source_name: 'Dual Income', amount: '16000', frequency: 'monthly' }],
  mortgages: [mortgage],
  recurringBills: [{ id: 'b1', name: 'Groceries', category: 'Food', amount: '900', frequency: 'monthly', essential: true }],
  transactions: [],
  debts: [],
  creditCards: [],
  effectiveTaxRate: 25,
  useNetIncome: true,
  monthKey: '2026-12',
});
assert.equal(surplusCF.netMonthlyIncome, 12000);
assert.equal(surplusCF.isDeficit, false);
assert.ok(surplusCF.monthlySurplusAmount > 6000);

// 8. Bank of Canada rate hikes increase variable mortgage rate & payment, leaving fixed unchanged
const boc = getFallbackBocRates();
const varMortgage = {
  ...mortgage,
  id: 'm-var',
  name: 'Variable Home',
  loanType: 'variable' as const,
  interestRate: '5.50',
  startDate: '2025-03-15',
  monthlyPayment: String(calculateMortgagePayment(600000, 5.5, 300, 'variable')),
  variablePaymentType: 'adjustable' as const,
};

const varBaseSnap = getMortgageSnapshotAsOf(varMortgage, new Date(2026, 11, 26), { bocRates: boc, rateShockBps: 0 });
const varHikeSnap = getMortgageSnapshotAsOf(varMortgage, new Date(2026, 11, 26), { bocRates: boc, rateShockBps: 100 });
const fixedHikeSnap = getMortgageSnapshotAsOf(mortgage, new Date(2026, 11, 26), { bocRates: boc, rateShockBps: 100 });

assert.ok(varHikeSnap.effectiveInterestRate > varBaseSnap.effectiveInterestRate, 'BoC +100bps hike must raise variable rate');
assert.ok(varHikeSnap.currentMonthPayment > varBaseSnap.currentMonthPayment, 'Adjustable variable payment must increase on BoC hike');
assert.equal(fixedHikeSnap.effectiveInterestRate, 5.24, 'Fixed mortgage rate must not change on BoC hike');

// 9. Prime spread & static-payment trigger rate warning
const primeSpreadInfo = getEffectiveVariableRateInfo(
  { ...varMortgage, primeSpread: '-0.85' },
  { bocRates: boc, rateShockBps: 50 }
);
assert.equal(
  primeSpreadInfo.effectiveRate,
  Number((boc.primeRate - 0.85 + 0.5).toFixed(2)),
  'Prime spread + shock must compute exact effective rate'
);

const staticVarSnap = getMortgageSnapshotAsOf(
  { ...varMortgage, variablePaymentType: 'static', monthlyPayment: '2800' },
  new Date(2026, 11, 26),
  { bocRates: boc, rateShockBps: 300 }
);
assert.equal(staticVarSnap.triggerRateWarning, true, 'Static variable mortgage must trigger warning when interest exceeds payment');

// 10. Per-income After-Tax vs Pre-Tax with custom editable tax rate
const mixedIncomeCF = calculateFamilyCashFlow({
  income: [
    { id: 'inc-net', source_type: 'salary', source_name: 'Net Salary', amount: '6000', frequency: 'monthly', taxType: 'after_tax', taxRate: '0' },
    { id: 'inc-gross', source_type: 'freelance', source_name: 'Consulting', amount: '2000', frequency: 'monthly', taxType: 'pre_tax', taxRate: '30' },
  ],
  mortgages: [],
  recurringBills: [{ id: 'b1', name: 'Living', category: 'Food', amount: '2000', frequency: 'monthly', essential: true }],
  transactions: [],
  debts: [],
  creditCards: [],
  effectiveTaxRate: 25,
  useNetIncome: true,
  monthKey: '2026-12',
});
assert.equal(mixedIncomeCF.netMonthlyIncome, 7400, 'After-tax ($6000) + Pre-tax ($2000 @ 30% tax = $1400) must equal $7400');
assert.equal(mixedIncomeCF.estimatedMonthlyTax, 600, 'Only pre-tax source should have $600 tax deducted');
assert.equal(mixedIncomeCF.monthlySurplusAmount, 5400);

// 11. Household home carrying cost basis (Primary vs Rental + Rental Income)
const homeCarrying = getHouseholdHomeCarryingCost(
  [
    {
      ...mortgage,
      id: 'm-primary',
      name: 'Primary Residence',
      propertyUse: 'primary',
      monthlyPayment: '3000',
      propertyTaxAnnual: '4800', // $400/mo
      homeInsuranceMonthly: '150',
      hoaMonthly: '250',
    },
    {
      ...mortgage,
      id: 'm-rental',
      name: 'Rental Condo',
      propertyUse: 'rental',
      monthlyPayment: '1500',
      propertyTaxAnnual: '2400', // $200/mo
      homeInsuranceMonthly: '100',
      hoaMonthly: '200',
    },
  ],
  [
    { id: 'rent-1', source_type: 'rental', source_name: 'Rental Condo Rent', amount: '2400', frequency: 'monthly', taxType: 'after_tax', taxRate: '0' },
  ],
  25,
  true
);
assert.equal(homeCarrying.mortgagePI, 4500);
assert.equal(homeCarrying.otherHomeExpensesMonthly, 1300);
assert.equal(homeCarrying.grossCarryingCostMonthly, 5800);
assert.equal(homeCarrying.rentalIncomeMonthly, 2400);
assert.equal(homeCarrying.netCarryingCostMonthly, 3400, 'Gross $5800 - Rent $2400 = $3400 net cost basis');
assert.equal(homeCarrying.primary.count, 1);
assert.equal(homeCarrying.primary.grossCostMonthly, 3800);
assert.equal(homeCarrying.rental.count, 1);
assert.equal(homeCarrying.rental.grossCostMonthly, 2000);
assert.equal(homeCarrying.rental.netCashFlowMonthly, 400, 'Rent $2400 - Rental Cost $2000 = +$400/mo net rental cash flow');

// 12. Earner income breakdown
const earners = getEarnerIncomeBreakdown(
  [
    { id: 'e1', source_type: 'salary', source_name: 'Salary', amount: '6000', frequency: 'monthly', earner: 'Primary Earner', taxType: 'after_tax', taxRate: '0' },
    { id: 'e2', source_type: 'salary', source_name: 'Partner Salary', amount: '4000', frequency: 'monthly', earner: 'Partner', taxType: 'after_tax', taxRate: '0' },
  ],
  25
);
assert.equal(earners.length, 2);
assert.equal(earners[0].earner, 'Primary Earner');
assert.equal(earners[0].sharePercent, 60);

// 13. Quote-aware & negative-sign CSV statement parser
const csvSample = `Date,Description,Amount
2026-12-01,"AMAZON.CA, TORONTO ON",-84.50
2026-12-02,"COSTCO WHOLESALE, MISSISSAUGA",-215.25
2026-12-05,"PAYMENT - THANK YOU",300.00`;
const parsedTxs = parseCsvRecords(csvSample);
assert.equal(parsedTxs.length, 2, 'Payment row must be filtered out while negative purchases are retained');
assert.equal(parsedTxs[0].amount, '84.50');
assert.equal(parsedTxs[0].category, 'Shopping');
assert.equal(parsedTxs[1].category, 'Food');

// 14. Multi-currency stock holdings FX valuation
const mixedAccountVal = computeAccountValueWithHoldings(
  [
    { id: 'h1', symbol: 'VFV.TO', shares: 10, lastPrice: 140, currency: 'CAD', fxToPortfolio: 1 },
    { id: 'h2', symbol: 'AAPL', shares: 10, lastPrice: 200, currency: 'USD', fxToPortfolio: 1.38 },
  ],
  '240',
  'CAD'
);
assert.equal(mixedAccountVal, 1400 + 2760 + 240, 'CAD + FX-converted USD holdings + cash must equal 4400');

// 15. Brokerage CSV import with preamble, quoted thousands, Exchange=.TO normalization, and Total Book Cost division
const brokerageCsv = [
  'Account Summary: TFSA - 99281722',
  'As of Date: 2026-12-27',
  '',
  'Security Description,Symbol,Exchange,Open Quantity,Book Cost,Currency',
  '"Vanguard S&P 500 Index ETF",VFV,TSX,"1,200","$156,000.00",CAD',
  '"Apple Inc.",NASDAQ:AAPL,NASDAQ,20,"$3,600.00",USD',
  '"Berkshire Hathaway Class B",BRK.B,NYSE,5,"$2,250.00",USD',
  '"Cash Balance",CASH,TSX,0,0,CAD',
].join('\n');
const parsedBrokerage = parseHoldingsImportText(brokerageCsv);
assert.equal(parsedBrokerage.rows.length, 3);
assert.equal(parsedBrokerage.rows[0].symbol, 'VFV.TO');
assert.equal(parsedBrokerage.rows[0].shares, 1200);
assert.equal(parsedBrokerage.rows[0].avgCost, 130, 'Total Book Cost $156,000 / 1,200 shares = $130/share');
assert.equal(parsedBrokerage.rows[1].symbol, 'AAPL');
assert.equal(parsedBrokerage.rows[1].avgCost, 180);
assert.equal(parsedBrokerage.rows[2].symbol, 'BRK-B');

// 16. Headerless pasted lines + duplicate tax-lot weighted average cost merging
const pastedLots = [
  'AAPL, 10, 180.00',
  'AAPL, 30, 200.00',
  'XEQT.TO 150 32.50',
].join('\n');
const parsedLots = parseHoldingsImportText(pastedLots);
assert.equal(parsedLots.rows.length, 2);
const aaplMerged = parsedLots.rows.find((r) => r.symbol === 'AAPL')!;
assert.equal(aaplMerged.shares, 40);
assert.equal(aaplMerged.avgCost, 195, '(10*180 + 30*200)/40 = 195');

// 17. Multi-file import with completely different brokerage column schemas
const multiParsed = parseMultipleHoldingsTexts([
  'Ticker,Shares,Avg Cost\nMSFT,12,410.50',
  'Quantity,Security Name,Symbol,Average Price\n85,"Shopify Inc",SHOP.CA,112.00',
]);
assert.equal(multiParsed.rows.length, 2);
assert.equal(multiParsed.rows[0].symbol, 'MSFT');
assert.equal(multiParsed.rows[1].symbol, 'SHOP.TO');
assert.equal(multiParsed.rows[1].shares, 85);

// 18. Symbol normalizer edge cases
assert.equal(normalizeImportedSymbol('TSXV:HIVE'), 'HIVE.V');
assert.equal(normalizeImportedSymbol('VFV', undefined, true, 'CAD'), 'VFV.TO');
assert.equal(normalizeImportedSymbol('AAPL', 'NASDAQ', true, 'USD'), 'AAPL');

console.log('ALL FINANCE MATH & STOCK IMPORT TESTS PASSED (18/18)');
