import React, { useState, useMemo } from 'react';
import {
  Lightbulb,
  TrendingDown,
  TrendingUp,
  AlertCircle,
  ArrowRight,
  Wallet,
  ShieldCheck,
  Zap,
  Sliders,
  RotateCcw,
} from 'lucide-react';
import Card from './ui/Card';
import { PageHeader } from './ui/PageHeader';
import { InfoTooltip } from './ui/InfoTooltip';
import {
  BentoKpiStrip,
  BentoFunnelCard,
  BentoFolderStatusRow,
  BentoFolderStatus,
} from './ui/BentoPrimitives';
import { useFinance } from '../context/FinanceContext';
import {
  calculateFamilyCashFlow,
  getMortgageSnapshotAsOf,
  getRecurringBillMonthlyAmount,
  getHouseholdHomeCarryingCost,
  getYearMonthKey,
  formatMoney,
} from '../lib/financeMath';
import type { Page } from '../types';

interface AIInsightsProps {
  onNavigate?: (page: Page) => void;
}

interface Suggestion {
  id: string;
  type: 'success' | 'warning' | 'info' | 'critical';
  category: 'mortgage' | 'debt' | 'savings' | 'investment' | 'tax';
  title: string;
  description: string;
  impact: string;
  action: string;
  targetPage: Page;
  icon: any;
  steps?: string[];
  breakdown?: { label: string; value: string; highlight?: boolean }[];
  lenderTip?: string;
}

const AIInsights: React.FC<AIInsightsProps> = ({ onNavigate }) => {
  const {
    investments,
    income,
    creditCards,
    debts,
    mortgages,
    recurringBills,
    transactions,
    budgets,
    preferences,
    canadaRates,
    rateShockBps,
  } = useFinance();

  const currency = preferences.currency;
  const rateOptions = useMemo(
    () => ({ bocRates: canadaRates, rateShockBps }),
    [canadaRates, rateShockBps]
  );

  // Interactive What-If Lab Sliders
  const [incomeDelta, setIncomeDelta] = useState(0);
  const [expenseCut, setExpenseCut] = useState(0);
  const [rateDeltaBps, setRateDeltaBps] = useState(0);
  const [recBucketFilter, setRecBucketFilter] = useState<'all' | BentoFolderStatus>('all');

  const liquidSavings = useMemo(
    () =>
      investments
        .filter((i) => i.type === 'savings')
        .reduce((s, i) => s + (parseFloat(i.value) || 0), 0),
    [investments]
  );

  const cashFlow = useMemo(
    () =>
      calculateFamilyCashFlow({
        income,
        mortgages,
        recurringBills,
        transactions,
        debts,
        creditCards,
        effectiveTaxRate: preferences.effectiveTaxRate,
        useNetIncome: preferences.useNetIncome,
        liquidSavings,
        rateOptions,
      }),
    [
      income,
      mortgages,
      recurringBills,
      transactions,
      debts,
      creditCards,
      preferences.effectiveTaxRate,
      preferences.useNetIncome,
      liquidSavings,
      rateOptions,
    ]
  );

  const whatIfCashFlow = useMemo(
    () =>
      calculateFamilyCashFlow({
        income,
        mortgages,
        recurringBills,
        transactions,
        debts,
        creditCards,
        effectiveTaxRate: preferences.effectiveTaxRate,
        useNetIncome: preferences.useNetIncome,
        liquidSavings,
        rateOptions: {
          bocRates: canadaRates,
          rateShockBps: rateShockBps + rateDeltaBps,
        },
      }),
    [
      income,
      mortgages,
      recurringBills,
      transactions,
      debts,
      creditCards,
      preferences.effectiveTaxRate,
      preferences.useNetIncome,
      liquidSavings,
      canadaRates,
      rateShockBps,
      rateDeltaBps,
    ]
  );

  const variableMortgageCount = useMemo(
    () =>
      mortgages.filter(
        (m) =>
          (m.loanType === 'variable' || m.loanType === 'heloc') &&
          (parseFloat(m.currentBalance) || 0) > 0
      ).length,
    [mortgages]
  );

  const cuttableMonthlySpend = Math.max(
    0,
    whatIfCashFlow.recurringBillsMonthly + whatIfCashFlow.variableSpendingMonthly
  );
  const maxExpenseCutSlider = Math.max(500, Math.ceil(cuttableMonthlySpend / 50) * 50);
  const effectiveExpenseCut = Math.min(expenseCut, cuttableMonthlySpend);
  const housingDeltaFromRate = whatIfCashFlow.housingMonthly - cashFlow.housingMonthly;

  const simulatedIncome = Math.max(0, whatIfCashFlow.effectiveIncomeUsed + incomeDelta);
  const simulatedExpenses = Math.max(0, whatIfCashFlow.totalMonthlyExpenses - effectiveExpenseCut);
  const simulatedNet = simulatedIncome - simulatedExpenses;
  const simulatedSavingsRate = simulatedIncome > 0 ? (simulatedNet / simulatedIncome) * 100 : 0;
  const netDeltaVsCurrent = simulatedNet - cashFlow.monthlyNetCashFlow;

  const homeCarrying = useMemo(
    () =>
      getHouseholdHomeCarryingCost(
        mortgages,
        income,
        preferences.effectiveTaxRate,
        preferences.useNetIncome,
        rateOptions
      ),
    [mortgages, income, preferences.effectiveTaxRate, preferences.useNetIncome, rateOptions]
  );

  const suggestions = useMemo<Suggestion[]>(() => {
    const list: Suggestion[] = [];

    // 0. Priority Alert: Family Monthly Deficit
    if (cashFlow.isDeficit) {
      list.push({
        id: 'family-monthly-deficit',
        type: 'critical',
        category: 'savings',
        title: `Action Needed: Monthly Deficit of -${formatMoney(cashFlow.monthlyDeficitAmount, currency)}`,
        description: `Your total monthly family outflows (${formatMoney(cashFlow.totalMonthlyExpenses, currency)}) exceed your ${
          preferences.useNetIncome ? 'after-tax take-home income' : 'gross income'
        } (${formatMoney(cashFlow.effectiveIncomeUsed, currency)}). Annual shortfall: -${formatMoney(
          cashFlow.monthlyDeficitAmount * 12,
          currency
        )}.`,
        impact:
          cashFlow.deficitRunwayMonths !== null
            ? `Runway: ~${cashFlow.deficitRunwayMonths.toFixed(1)} mo`
            : `-${formatMoney(cashFlow.monthlyDeficitAmount, currency)}/mo`,
        action: 'Open Full Family Report',
        targetPage: 'summary',
        icon: AlertCircle,
      });
    }

    // 1. Mortgage Refinance / Renewal Suggestion (Using live BoC-adjusted balance & rate)
    const benchmarkFixed = Math.max(3.75, Number((canadaRates.policyRate + 1.6).toFixed(2)));
    mortgages.forEach((m) => {
      const snap = getMortgageSnapshotAsOf(m, new Date(), rateOptions);
      const currentRate = snap.effectiveInterestRate || parseFloat(m.interestRate) || 0;
      const balance = snap.liveBalance;
      if (balance <= 0) return;

      const termMonths = snap.remainingMonths || parseInt(m.termMonths, 10) || 300;
      const renewalDate = m.renewalDate ? new Date(m.renewalDate) : null;
      const monthsToRenewal =
        renewalDate && !Number.isNaN(renewalDate.getTime())
          ? Math.max(0, Math.round((renewalDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24 * 30)))
          : 99;

      if (currentRate > benchmarkFixed + 0.5) {
        const monthlySavings = (balance * (currentRate - benchmarkFixed)) / 100 / 12;
        const yearlySavings = monthlySavings * 12;
        const remainingMonths = Math.min(termMonths, 60);
        const totalInterestSaved = monthlySavings * remainingMonths;
        const estClosingCosts = 1500;
        const rateGap = (currentRate - benchmarkFixed).toFixed(2);

        if (monthsToRenewal >= 6) {
          const estimatedPenalty = Math.round(balance * (m.loanType === 'variable' ? 0.0125 : 0.025));
          const breakEvenMo = monthlySavings > 0 ? Math.ceil((estClosingCosts + estimatedPenalty) / monthlySavings) : 99;
          list.push({
            id: `mortgage-${m.id}`,
            type: 'warning',
            category: 'mortgage',
            title: `Refinance Check: ${m.name}`,
            description: `Effective rate of ${currentRate.toFixed(2)}% is ${rateGap}% above current benchmark (~${benchmarkFixed.toFixed(
              2
            )}%). With ${monthsToRenewal} months until renewal, weigh the estimated ${formatMoney(
              estimatedPenalty,
              currency
            )} penalty against savings.`,
            impact: `~${formatMoney(monthlySavings, currency)}/mo · ${formatMoney(yearlySavings, currency)}/yr`,
            action: 'Inspect in Mortgage Analyzer',
            targetPage: 'mortgage',
            icon: TrendingDown,
            steps: [
              'Request a payout statement to confirm your exact 3-month interest or IRD penalty.',
              `Ask your current lender about a blend-and-extend near ${benchmarkFixed.toFixed(2)}% to waive penalties.`,
              `Verify break-even (~${breakEvenMo} months) fits your timeline for keeping this property.`,
            ],
            breakdown: [
              { label: 'Effective Rate', value: `${currentRate.toFixed(2)}%` },
              { label: 'Benchmark Rate', value: `${benchmarkFixed.toFixed(2)}%` },
              { label: 'Est. Monthly Savings', value: formatMoney(monthlySavings, currency), highlight: true },
              { label: 'Est. Penalty + Legal', value: formatMoney(estimatedPenalty + estClosingCosts, currency) },
              { label: 'Break-Even', value: `~${breakEvenMo} months` },
              {
                label: '5-Yr Net Benefit',
                value: formatMoney(totalInterestSaved - estClosingCosts - estimatedPenalty, currency),
                highlight: totalInterestSaved > estClosingCosts + estimatedPenalty,
              },
            ],
          });
        } else {
          list.push({
            id: `mortgage-${m.id}`,
            type: 'critical',
            category: 'mortgage',
            title: `Renewal Window Open: ${m.name}`,
            description: `Renews in ${monthsToRenewal} months at ${currentRate.toFixed(
              2
            )}%. You can lock a 120-day rate hold now and switch lenders at maturity with zero prepayment penalty.`,
            impact: `~${formatMoney(monthlySavings, currency)}/mo saved`,
            action: 'Compare Renewal Scenarios',
            targetPage: 'mortgage',
            icon: TrendingDown,
            breakdown: [
              { label: 'Months to Renewal', value: `${monthsToRenewal} mo` },
              { label: 'Balance at Renewal', value: formatMoney(snap.balanceAtRenewal || balance, currency) },
              { label: 'Est. Monthly Savings', value: formatMoney(monthlySavings, currency), highlight: true },
              { label: 'Prepayment Penalty', value: formatMoney(0, currency), highlight: true },
            ],
          });
        }
      }
    });

    // 2. Rental Cash-Flow Alert (if user tracks rental properties)
    if (homeCarrying.rental.count > 0 && homeCarrying.rental.netCashFlowMonthly < 0) {
      list.push({
        id: 'rental-negative-carry',
        type: 'warning',
        category: 'mortgage',
        title: 'Rental Property Monthly Top-Up',
        description: `Your ${homeCarrying.rental.count} rental property(ies) require ${formatMoney(
          Math.abs(homeCarrying.rental.netCashFlowMonthly),
          currency
        )}/mo out-of-pocket (${formatMoney(homeCarrying.rental.grossCostMonthly, currency)} carrying cost vs. ${formatMoney(
          homeCarrying.rental.rentalIncomeMonthly,
          currency
        )} rent), though you build +${formatMoney(homeCarrying.rental.principalBuiltMonthly, currency)}/mo in equity.`,
        impact: `${formatMoney(homeCarrying.rental.netCashFlowMonthly, currency)}/mo net cash`,
        action: 'Review Carrying Cost Basis',
        targetPage: 'mortgage',
        icon: TrendingUp,
      });
    }

    // 3. High-APR Revolving Credit Cards
    const highInterestCards = creditCards.filter(
      (cc) => (parseFloat(cc.apr) || 0) > 15 && (parseFloat(cc.balance) || 0) > 0
    );
    if (highInterestCards.length > 0) {
      const totalHighDebt = highInterestCards.reduce((sum, cc) => sum + (parseFloat(cc.balance) || 0), 0);
      const monthlyInt = highInterestCards.reduce(
        (sum, cc) => sum + ((parseFloat(cc.balance) || 0) * (parseFloat(cc.apr) || 0)) / 100 / 12,
        0
      );
      list.push({
        id: 'high-interest-debt',
        type: 'critical',
        category: 'debt',
        title: 'Eliminate High-APR Card Balances',
        description: `You carry ${formatMoney(totalHighDebt, currency)} across ${
          highInterestCards.length
        } card(s) above 15% APR, costing ~${formatMoney(monthlyInt, currency)}/mo in pure interest.`,
        impact: `Save ~${formatMoney(monthlyInt * 12, currency)}/yr`,
        action: 'Simulate Balance Transfer',
        targetPage: 'credit-card',
        icon: AlertCircle,
      });
    }

    // 4. Emergency Fund Runway (Standardized on actual totalMonthlyExpenses)
    const target3Mo = cashFlow.totalMonthlyExpenses * 3;
    if (cashFlow.totalMonthlyExpenses > 0 && liquidSavings < target3Mo) {
      const currentMonths = liquidSavings / cashFlow.totalMonthlyExpenses;
      list.push({
        id: 'emergency-fund',
        type: 'warning',
        category: 'savings',
        title: 'Build 3–6 Month Emergency Buffer',
        description: `Liquid savings (${formatMoney(liquidSavings, currency)}) cover ${currentMonths.toFixed(
          1
        )} months of total household outflows (${formatMoney(
          cashFlow.totalMonthlyExpenses,
          currency
        )}/mo). Recommended 3-month floor is ${formatMoney(target3Mo, currency)}.`,
        impact: `Gap: ${formatMoney(target3Mo - liquidSavings, currency)}`,
        action: 'Update Savings & Goals',
        targetPage: 'investments',
        icon: ShieldCheck,
      });
    }

    // 5. Registered Tax-Sheltered Room (uses contributedAmount when available, matching InvestmentsTracker)
    const tfsaTotal = investments
      .filter((i) => i.type === 'tfsa')
      .reduce((s, i) => s + (parseFloat(i.contributedAmount || i.value) || 0), 0);
    const tfsaRoom = parseFloat(preferences.registeredLimits?.tfsaRoom || '95000') || 95000;
    if (tfsaTotal < tfsaRoom) {
      list.push({
        id: 'tfsa-contribution',
        type: 'info',
        category: 'tax',
        title: 'Unused Tax-Free TFSA Room Available',
        description: `You have ~${formatMoney(
          tfsaRoom - tfsaTotal,
          currency
        )} in remaining TFSA contribution room (${formatMoney(tfsaTotal, currency)} used of ${formatMoney(
          tfsaRoom,
          currency
        )}).`,
        impact: '100% tax-free compounding',
        action: 'Open Investments & Room',
        targetPage: 'investments',
        icon: Wallet,
      });
    }

    // 6. Multi-Loan Payoff Strategy
    const activeNonMort =
      debts.filter((d) => (parseFloat(d.balance) || 0) > 0).length +
      creditCards.filter((c) => (parseFloat(c.balance) || 0) > 0).length;
    if (activeNonMort > 1) {
      list.push({
        id: 'debt-strategy-avalanche',
        type: 'success',
        category: 'debt',
        title: 'Rollover Debt Avalanche Plan',
        description: `With ${activeNonMort} active non-mortgage balances, directing extra cash to the highest-APR balance first minimizes total interest paid.`,
        impact: 'Fastest mathematical payoff',
        action: 'Open Loans & Credit Hub',
        targetPage: 'debt',
        icon: Zap,
      });
    }

    // 7. Budget Overruns (Current Month, case-insensitive category matching)
    const currMonthKey = getYearMonthKey();
    budgets.forEach((budget) => {
      const catKey = budget.category.toLowerCase();
      const txSpent = transactions
        .filter((tx) => (tx.category || '').toLowerCase() === catKey && (tx.date || '').slice(0, 7) === currMonthKey)
        .reduce((sum, tx) => sum + (parseFloat(tx.amount) || 0), 0);
      const billsSpent = recurringBills
        .filter((b) => (b.category || '').toLowerCase() === catKey)
        .reduce((sum, b) => sum + getRecurringBillMonthlyAmount(b), 0);
      const spent = txSpent + billsSpent + (catKey === 'housing' ? cashFlow.housingMonthly : 0);
      const limit = parseFloat(budget.limit) || 0;

      if (limit > 0 && spent > limit) {
        list.push({
          id: `budget-${budget.category}`,
          type: 'critical',
          category: 'savings',
          title: `Over Budget: ${budget.category}`,
          description: `Current month spend is ${formatMoney(spent, currency)}, exceeding your ${formatMoney(
            limit,
            currency
          )} limit.`,
          impact: `Over by ${formatMoney(spent - limit, currency)}`,
          action: 'Adjust Budget Limits',
          targetPage: 'budget',
          icon: AlertCircle,
        });
      }
    });

    return list;
  }, [
    cashFlow,
    currency,
    preferences.useNetIncome,
    preferences.registeredLimits,
    canadaRates.policyRate,
    mortgages,
    rateOptions,
    homeCarrying,
    creditCards,
    liquidSavings,
    investments,
    debts,
    budgets,
    transactions,
    recurringBills,
  ]);

  const monthlyIncome = cashFlow.effectiveIncomeUsed;
  const totalMonthlyOutflow = cashFlow.totalMonthlyExpenses;
  const savingsRate = cashFlow.savingsRate;
  const dtiDenominator = cashFlow.grossMonthlyIncome > 0 ? cashFlow.grossMonthlyIncome : monthlyIncome;
  const dtiRatio =
    dtiDenominator > 0
      ? ((cashFlow.housingMonthly + cashFlow.debtPaymentsMonthly) / dtiDenominator) * 100
      : 0;
  const emergencyRunway = totalMonthlyOutflow > 0 ? liquidSavings / totalMonthlyOutflow : 0;
  const totalLiveMortgageDebt = mortgages.reduce(
    (s, m) => s + getMortgageSnapshotAsOf(m, new Date(), rateOptions).liveBalance,
    0
  );
  const totalAssets =
    investments.reduce((s, i) => s + (parseFloat(i.value) || 0), 0) +
    mortgages.reduce((s, m) => s + (parseFloat(m.propertyValue) || 0), 0);
  const totalLiabilities =
    creditCards.reduce((s, c) => s + (parseFloat(c.balance) || 0), 0) +
    debts.reduce((s, d) => s + (parseFloat(d.balance) || 0), 0) +
    totalLiveMortgageDebt;
  const netWorthToIncome =
    cashFlow.grossMonthlyIncome > 0
      ? (totalAssets - totalLiabilities) / (cashFlow.grossMonthlyIncome * 12)
      : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Optimization & What-If Lab"
        subtitle="Stress-test household cash flow and act on personalized financial recommendations"
        icon={Lightbulb}
        accent="amber"
      />

      {/* Outcrowd Editorial Split Multi-Metric KPI Strip */}
      <BentoKpiStrip
        items={[
          {
            label: 'Net Savings Rate',
            value: `${savingsRate.toFixed(1)}%`,
            badge: savingsRate >= 20 ? 'Optimal' : savingsRate >= 5 ? 'Moderate' : 'Below floor',
            badgeTone: savingsRate >= 20 ? 'up' : savingsRate >= 5 ? 'neutral' : 'down',
            caption: 'target ≥ 20%',
            info: 'Share of monthly income remaining after housing, debt payments, recurring bills, and variable spending. Formula: (Monthly Net Cash Flow ÷ Monthly Income) × 100. Aim for 20%+.',
          },
          {
            label: 'Debt-to-Income (DTI)',
            value: `${dtiRatio.toFixed(1)}%`,
            badge: dtiRatio <= 36 ? 'Healthy' : dtiRatio <= 44 ? 'Watch' : 'Stretched',
            badgeTone: dtiRatio <= 36 ? 'up' : dtiRatio <= 44 ? 'neutral' : 'down',
            caption: 'lender cap ~44%',
            info: 'Total Debt Service (TDS) ratio: monthly housing (mortgage P&I, property tax, insurance, HOA) plus loan & credit card minimums divided by gross monthly income. Most Canadian lenders cap TDS at 44%.',
          },
          {
            label: 'Emergency Runway',
            value: `${emergencyRunway.toFixed(1)} mo`,
            badge: emergencyRunway >= 3 ? 'Covered' : 'Low buffer',
            badgeTone: emergencyRunway >= 3 ? 'up' : 'down',
            caption: 'target 3–6 mo',
            info: 'Months your liquid cash savings can cover total household monthly outflows if income stops. Formula: Liquid Savings ÷ Total Monthly Outflows. Target 3–6 months.',
          },
          {
            label: 'Net Worth / Income',
            value: `${netWorthToIncome.toFixed(1)}x`,
            badge: `${formatMoney(totalAssets - totalLiabilities, currency)}`,
            badgeTone: 'purple',
            caption: 'annual gross multiple',
            info: 'Total household Net Worth (Investments + Property Value minus Mortgages, Loans & Cards) divided by annual gross income — a quick benchmark of wealth accumulation.',
          },
        ]}
      />

      {/* Interactive Household What-If Simulator + Live Multi-Color Funnel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <Card
          className="lg:col-span-6"
          title="Interactive Household What-If Simulator"
          subtitle="Model side income, spending cuts, or Bank of Canada rate shifts live"
          headerAction={
            (incomeDelta !== 0 || expenseCut !== 0 || rateDeltaBps !== 0) && (
              <button
                type="button"
                onClick={() => {
                  setIncomeDelta(0);
                  setExpenseCut(0);
                  setRateDeltaBps(0);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#7C4DFF]"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </button>
            )
          }
        >
          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1.5">
                <span className="text-[#111827] dark:text-slate-200 flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-[#16A34A]" />
                  Monthly Take-Home Change
                  <InfoTooltip
                    title="Monthly Take-Home Change"
                    text="Simulate a raise, side income, bonus, or temporary income dip by adjusting monthly take-home cash flow."
                    align="left"
                  />
                </span>
                <span className={`tabular-nums ${incomeDelta < 0 ? 'text-rose-500' : 'text-[#16A34A]'}`}>
                  {incomeDelta >= 0 ? '+' : ''}
                  {formatMoney(incomeDelta, currency)}/mo
                </span>
              </div>
              <input
                type="range"
                min={-2000}
                max={4000}
                step={100}
                value={incomeDelta}
                onChange={(e) => setIncomeDelta(Number(e.target.value))}
                className="w-full accent-[#16A34A]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold mb-1.5">
                <span className="text-[#111827] dark:text-slate-200 flex items-center gap-1.5">
                  Monthly Expense Reduction
                  <InfoTooltip
                    title="Monthly Expense Reduction"
                    text={`Models trimming recurring bills and discretionary spending. Capped at your cuttable non-fixed spend (${formatMoney(cuttableMonthlySpend, currency)}/mo) so fixed housing and debt obligations stay realistic.`}
                    align="left"
                  />
                </span>
                <span className="tabular-nums text-[#1D9BF0]">
                  -{formatMoney(effectiveExpenseCut, currency)}/mo
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={maxExpenseCutSlider}
                step={50}
                value={Math.min(expenseCut, maxExpenseCutSlider)}
                onChange={(e) => setExpenseCut(Number(e.target.value))}
                className="w-full accent-[#1D9BF0]"
              />
              {expenseCut > cuttableMonthlySpend && cuttableMonthlySpend > 0 && (
                <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                  Capped at {formatMoney(cuttableMonthlySpend, currency)}/mo (total bills &amp; variable spending)
                </p>
              )}
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold mb-1.5">
                <span className="text-[#111827] dark:text-slate-200 flex items-center gap-1.5">
                  BoC Variable Mortgage Rate Shift
                  <InfoTooltip
                    title="BoC Variable Mortgage Rate Shift"
                    text="Stress-tests variable-rate mortgages and HELOCs against Bank of Canada Prime rate shifts (100 bps = 1.00%). Fixed-rate mortgages are unaffected until renewal."
                    align="left"
                  />
                </span>
                <span className={`tabular-nums ${rateDeltaBps > 0 ? 'text-rose-500' : rateDeltaBps < 0 ? 'text-[#16A34A]' : 'text-[#7C4DFF]'}`}>
                  {rateDeltaBps >= 0 ? '+' : ''}
                  {rateDeltaBps} bps
                </span>
              </div>
              <input
                type="range"
                min={-150}
                max={200}
                step={25}
                value={rateDeltaBps}
                onChange={(e) => setRateDeltaBps(Number(e.target.value))}
                className="w-full accent-[#7C4DFF]"
              />
              <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                {variableMortgageCount > 0
                  ? `Applies to ${variableMortgageCount} variable/HELOC mortgage${variableMortgageCount === 1 ? '' : 's'}${
                      rateDeltaBps !== 0
                        ? ` · Housing impact: ${housingDeltaFromRate >= 0 ? '+' : ''}${formatMoney(housingDeltaFromRate, currency)}/mo`
                        : ''
                    }`
                  : 'All current mortgages are fixed-rate (unaffected until renewal)'}
              </p>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-3 tabular-nums">
              <div className="p-3 rounded-2xl bg-[#F8F9FB] dark:bg-slate-800/60">
                <p className="text-[11px] text-slate-400 flex items-center gap-1">
                  Simulated Net
                  <InfoTooltip
                    title="Simulated Monthly Net"
                    text="Projected monthly surplus or deficit after applying your What-If income, expense, and BoC rate changes."
                    align="left"
                  />
                </p>
                <p
                  className={`text-base font-semibold mt-0.5 ${
                    simulatedNet > 0
                      ? 'text-[#16A34A] dark:text-emerald-400'
                      : simulatedNet < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-[#111827] dark:text-white'
                  }`}
                >
                  {simulatedNet >= 0 ? '+' : ''}
                  {formatMoney(simulatedNet, currency)}
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-[#F8F9FB] dark:bg-slate-800/60">
                <p className="text-[11px] text-slate-400 flex items-center gap-1">
                  New Save Rate
                  <InfoTooltip
                    title="Simulated Savings Rate"
                    text="Percentage of simulated monthly income retained as surplus. Negative values indicate a monthly deficit."
                    align="center"
                  />
                </p>
                <p
                  className={`text-base font-semibold mt-0.5 ${
                    simulatedSavingsRate >= 20
                      ? 'text-[#16A34A] dark:text-emerald-400'
                      : simulatedSavingsRate < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {simulatedSavingsRate.toFixed(1)}%
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-[#F8F9FB] dark:bg-slate-800/60">
                <p className="text-[11px] text-slate-400 flex items-center gap-1">
                  Delta / Yr
                  <InfoTooltip
                    title="Annual Cash-Flow Delta"
                    text="Annualized difference between your simulated monthly net cash flow and your current baseline (12 × monthly change)."
                    align="right"
                  />
                </p>
                <p
                  className={`text-base font-semibold mt-0.5 ${
                    netDeltaVsCurrent > 0
                      ? 'text-[#7C4DFF] dark:text-violet-400'
                      : netDeltaVsCurrent < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {netDeltaVsCurrent >= 0 ? '+' : ''}
                  {formatMoney(netDeltaVsCurrent * 12, currency)}
                </p>
              </div>
            </div>
          </div>
        </Card>

        <BentoFunnelCard
          className="lg:col-span-6"
          title="Simulated Cash-Flow Funnel"
          headerRight={
            <InfoTooltip
              title="Simulated Cash-Flow Funnel"
              text="Shows how your simulated monthly income steps down after fixed housing costs, debt payments, and remaining bills/variable spending to arrive at your simulated surplus or deficit."
              align="left"
              side="bottom"
            />
          }
          columnHeightClass="h-[208px]"
          insightNote={
            <>
              Compared to baseline ({formatMoney(cashFlow.monthlyNetCashFlow, currency)}/mo), your scenario shifts annual cash flow by{' '}
              <strong>
                {netDeltaVsCurrent >= 0 ? '+' : ''}
                {formatMoney(netDeltaVsCurrent * 12, currency)}/yr
              </strong>.
            </>
          }
          stages={(() => {
            const base = Math.max(1, simulatedIncome);
            const postHousing = Math.max(0, simulatedIncome - whatIfCashFlow.housingMonthly);
            const postDebt = Math.max(0, postHousing - whatIfCashFlow.debtPaymentsMonthly);
            const otherSpend = Math.max(
              0,
              simulatedExpenses - whatIfCashFlow.housingMonthly - whatIfCashFlow.debtPaymentsMonthly
            );
            return [
              {
                id: 'sim-inc',
                label: 'Sim. Income',
                valueFormatted: formatMoney(simulatedIncome, currency),
                heightPct: 100,
                isBaseline: true,
              },
              {
                id: 'sim-house',
                label: 'Post-Housing',
                valueFormatted: formatMoney(postHousing, currency),
                heightPct: Math.max(38, Math.min(86, (postHousing / base) * 100)),
                dropLabel: `${((whatIfCashFlow.housingMonthly / base) * 100).toFixed(1)}%`,
              },
              {
                id: 'sim-debt',
                label: 'Post-Debt',
                valueFormatted: formatMoney(postDebt, currency),
                heightPct: Math.max(28, Math.min(72, (postDebt / base) * 100)),
                dropLabel: `${((whatIfCashFlow.debtPaymentsMonthly / base) * 100).toFixed(1)}%`,
              },
              {
                id: 'sim-net',
                label: simulatedNet >= 0 ? 'Sim. Surplus' : 'Sim. Deficit',
                valueFormatted: `${simulatedNet < 0 ? '-' : ''}${formatMoney(Math.abs(simulatedNet), currency)}`,
                heightPct:
                  simulatedNet > 0
                    ? Math.max(20, Math.min(56, (simulatedNet / base) * 100))
                    : 22,
                dropLabel: `${((otherSpend / base) * 100).toFixed(1)}%`,
                isAdverse: simulatedNet < 0,
              },
            ];
          })()}
        />
      </div>

      {/* Outcrowd Folder-Tab Filter Strip for Recommendations */}
      {suggestions.length > 0 && (() => {
        const oppCount = suggestions.filter((s) => s.type === 'success' || s.type === 'info').length;
        const warnCount = suggestions.filter((s) => s.type === 'warning').length;
        const critCount = suggestions.filter((s) => s.type === 'critical').length;
        const tot = Math.max(1, suggestions.length);
        const onPct = Math.round((oppCount / tot) * 100);
        const riskPct = Math.round((warnCount / tot) * 100);
        const offPct = Math.max(0, 100 - onPct - riskPct);
        return (
          <Card
            title="Actionable Advisory Queue"
            subtitle="Click any folder tab to filter recommendations by urgency"
            headerAction={
              <InfoTooltip
                title="Actionable Advisory Queue"
                text="Automatically scans your balance sheet, mortgages, credit cards, TFSA room, and monthly budgets. Opportunities = tax & payoff wins; Watchlist = buffers & refinance checks; Urgent = deficits, high-APR debt, over-budget categories, or imminent renewals."
                align="right"
                side="bottom"
              />
            }
          >
            <div className="max-w-lg">
              <BentoFolderStatusRow
                onTrackPct={onPct}
                atRiskPct={riskPct}
                offTrackPct={offPct}
                activeFilter={recBucketFilter}
                onSelectFilter={setRecBucketFilter}
                labels={{
                  onTrack: `Opportunities (${oppCount})`,
                  atRisk: `Watchlist (${warnCount})`,
                  offTrack: `Urgent (${critCount})`,
                }}
              />
            </div>
          </Card>
        );
      })()}

      {/* Recommendations Bento Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
        {suggestions.length > 0 ? (
          suggestions
            .filter((s) => {
              if (recBucketFilter === 'all') return true;
              if (recBucketFilter === 'on_track') return s.type === 'success' || s.type === 'info';
              if (recBucketFilter === 'at_risk') return s.type === 'warning';
              return s.type === 'critical';
            })
            .map((suggestion) => (
            <Card
              key={suggestion.id}
              className="h-full"
            >
              <div className="flex items-start gap-3.5 h-full">
                <div
                  className={`p-2.5 rounded-xl shrink-0 ${
                    suggestion.type === 'critical'
                      ? 'bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400'
                      : suggestion.type === 'warning'
                      ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                      : suggestion.type === 'success'
                      ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                      : 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                  }`}
                >
                  <suggestion.icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0 flex flex-col h-full">
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                      suggestion.type === 'critical'
                        ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                        : suggestion.type === 'warning'
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                        : suggestion.type === 'success'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    }`}
                  >
                    {suggestion.category}
                  </span>
                  <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white mt-2">
                    {suggestion.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                    {suggestion.description}
                  </p>

                  {suggestion.breakdown && suggestion.breakdown.length > 0 && (
                    <div className="mt-3.5 rounded-xl overflow-hidden border border-slate-200/80 dark:border-slate-800">
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                        {suggestion.breakdown.map((row, i) => (
                          <div
                            key={i}
                            className={`flex items-center justify-between px-3 py-1.5 text-xs ${
                              row.highlight
                                ? 'bg-emerald-50/80 dark:bg-emerald-950/30'
                                : 'bg-white dark:bg-slate-900'
                            }`}
                          >
                            <span className="text-slate-500 dark:text-slate-400">{row.label}</span>
                            <span
                              className={`font-bold ${
                                row.highlight
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {row.value}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {suggestion.steps && suggestion.steps.length > 0 && (
                    <ol className="mt-3 space-y-1.5">
                      {suggestion.steps.map((step, i) => (
                        <li key={i} className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                          <span className="mt-0.5 shrink-0 w-4 h-4 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold flex items-center justify-center">
                            {i + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  )}

                  <div className="mt-auto pt-4 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-semibold text-slate-400">Impact</span>
                      <span className="text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                        {suggestion.impact}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate?.(suggestion.targetPage)}
                      className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#F4F5F7] dark:bg-slate-800 hover:bg-[#111827] hover:text-white dark:hover:bg-[#7C4DFF] text-[#111827] dark:text-white rounded-xl text-xs font-semibold transition-colors"
                    >
                      {suggestion.action}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </Card>
          ))
        ) : (
          <div className="col-span-full py-16 text-center bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
            <ShieldCheck className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Your Finances Look Great!</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              No urgent action items detected across your balance sheet or monthly cash flow.
            </p>
          </div>
        )}
      </div>

      {/* Live Rate & Macro Context Card */}
      <Card
        title="Live Canadian Rate & Portfolio Context"
        subtitle={`Bank of Canada Policy Rate ${canadaRates.policyRate.toFixed(2)}% · Prime Rate ${canadaRates.primeRate.toFixed(2)}%`}
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs sm:text-sm">
          <div className="p-4 rounded-2xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
            <p className="font-bold text-slate-900 dark:text-white mb-1 flex items-center gap-1.5">
              Bank of Canada Benchmark
              <InfoTooltip
                title="Bank of Canada Benchmark"
                text="Policy Rate sets the baseline for Canadian Prime Rate (typically Policy + 2.20%). Variable mortgages and HELOCs float directly with Prime."
                align="left"
              />
            </p>
            <p className="text-slate-600 dark:text-slate-300">
              Current Policy Rate is <strong>{canadaRates.policyRate.toFixed(2)}%</strong> and Prime is{' '}
              <strong>{canadaRates.primeRate.toFixed(2)}%</strong>. Use the slider above to stress-test variable rate changes.
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
            <p className="font-bold text-slate-900 dark:text-white mb-1 flex items-center gap-1.5">
              Home Carrying Cost Basis
              <InfoTooltip
                title="Home Carrying Cost Basis"
                text="Total monthly mortgage P&I, property tax, home insurance, and condo/HOA fees across all properties minus monthly rental income."
                align="center"
              />
            </p>
            <p className="text-slate-600 dark:text-slate-300">
              Net carrying cost across {homeCarrying.propertyCount} propert{homeCarrying.propertyCount === 1 ? 'y' : 'ies'} is{' '}
              <strong>{formatMoney(homeCarrying.netCarryingCostMonthly, currency)}/mo</strong> after{' '}
              {formatMoney(homeCarrying.rentalIncomeMonthly, currency)}/mo in rental income.
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
            <p className="font-bold text-slate-900 dark:text-white mb-1 flex items-center gap-1.5">
              Emergency &amp; Liquidity Target
              <InfoTooltip
                title="Emergency & Liquidity Target"
                text="Recommended 6-month liquid cash reserve calculated as 6 × your total monthly household outflows (housing, debt, bills, and variable spending)."
                align="right"
              />
            </p>
            <p className="text-slate-600 dark:text-slate-300">
              Based on {formatMoney(totalMonthlyOutflow, currency)}/mo in outflows, a 6-month reserve equals{' '}
              <strong>{formatMoney(totalMonthlyOutflow * 6, currency)}</strong>.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
};

export default AIInsights;
