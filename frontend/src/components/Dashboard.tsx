import React, { useState, useMemo } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  Target,
  AlertTriangle,
  ArrowUpRight,
  ArrowRight,
  ShieldCheck,
  Plus,
  X,
  LayoutGrid,
  Pencil,
  FileText,
  Building2,
  Scale,
  CalendarClock,
  Sparkles,
  PieChart as PieChartIcon,
  Activity,
  Gauge,
  CheckCircle2,
  Receipt,
  Flame,
  Landmark,
  RotateCcw,
} from 'lucide-react';
import Card from './ui/Card';
import { PageHeader, SegmentedTabs } from './ui/PageHeader';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import { useFinance } from '../context/FinanceContext';
import {
  calculateFamilyCashFlow,
  getMortgageSnapshotAsOf,
  getUpcomingRecurringBills,
  getUpcomingMortgageRenewals,
  buildTwelveMonthProjection,
  getHouseholdHomeCarryingCost,
  categorizeStatementDescription,
  getYearMonthKey,
  formatMonthKeyLabel,
  formatMoney,
} from '../lib/financeMath';
import { getHoldingFxFactor } from '../lib/yahooFinance';
import type { Page } from '../types';

interface DashboardProps {
  onNavigate?: (page: Page) => void;
}

type BalanceSheetTab = 'assets' | 'liabilities' | 'housing';

interface AdvisoryAction {
  id: string;
  priority: 'critical' | 'high' | 'opportunity';
  badge: string;
  title: string;
  detail: string;
  impactLabel: string;
  ctaLabel: string;
  targetPage: Page;
}

const EXPENSE_CATEGORIES = [
  'Food',
  'Housing',
  'Transportation',
  'Utilities',
  'Childcare & Family',
  'Healthcare',
  'Insurance',
  'Shopping',
  'Entertainment',
  'Other',
];

const Dashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const {
    investments,
    income,
    creditCards,
    debts,
    mortgages,
    recurringBills,
    transactions,
    budgets,
    goals,
    addGoal,
    updateGoal,
    removeGoal,
    addTransaction,
    preferences,
    updatePreferences,
    canadaRates,
    rateShockBps,
    setRateShockBps,
  } = useFinance();

  const currency = preferences.currency;
  const currentMonthKey = getYearMonthKey();

  // Executive Dashboard View Controls
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(currentMonthKey);
  const [balanceSheetTab, setBalanceSheetTab] = useState<BalanceSheetTab>('assets');
  const [includeMarketGrowth, setIncludeMarketGrowth] = useState<boolean>(true);

  // Goal Modal State
  const [showAddGoal, setShowAddGoal] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [newGoal, setNewGoal] = useState<{
    name: string;
    target: string;
    current: string;
    color: string;
    linkedType: 'savings' | 'investments' | 'custom';
  }>({ name: '', target: '', current: '', color: '#4F46E5', linkedType: 'custom' });

  // Quick Log Expense Modal State
  const [showQuickExpense, setShowQuickExpense] = useState(false);
  const [quickTx, setQuickTx] = useState({
    description: '',
    amount: '',
    category: 'Food',
    categoryTouched: false,
    date: new Date().toISOString().split('T')[0],
  });

  const rateOptions = useMemo(
    () => ({ bocRates: canadaRates, rateShockBps }),
    [canadaRates, rateShockBps]
  );

  // Available months from transaction history + current month (with transaction counts)
  const monthTxCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    transactions.forEach((t) => {
      const mk = (t.date || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(mk)) {
        counts[mk] = (counts[mk] || 0) + 1;
      }
    });
    return counts;
  }, [transactions]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentMonthKey, ...Object.keys(monthTxCounts)]);
    return Array.from(set).sort((a, b) => b.localeCompare(a)).slice(0, 12);
  }, [monthTxCounts, currentMonthKey]);

  // Live amortized mortgage balances as of today (with live BoC variable rate options)
  const mortgageSnaps = useMemo(
    () => mortgages.map((m) => ({ m, snap: getMortgageSnapshotAsOf(m, new Date(), rateOptions) })),
    [mortgages, rateOptions]
  );
  const totalLiveMortgageBalance = mortgageSnaps.reduce((sum, x) => sum + x.snap.liveBalance, 0);

  // Core Balance Sheet: Assets
  const totalPropertyValue = mortgages.reduce((sum, m) => sum + (parseFloat(m.propertyValue) || 0), 0);
  const totalInvestmentsValue = investments.reduce((sum, inv) => sum + (parseFloat(inv.value) || 0), 0);
  const liquidSavings = investments
    .filter((i) => i.type === 'savings')
    .reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
  const investedAssets = Math.max(0, totalInvestmentsValue - liquidSavings);

  const registeredTotal = investments
    .filter((i) => i.type === 'tfsa' || i.type === 'rrsp' || i.type === 'resp')
    .reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
  const nonRegAndOtherInvested = Math.max(0, investedAssets - registeredTotal);

  // Live Stock & ETF Holdings Pulse across all accounts
  const stockHoldingsSummary = useMemo(() => {
    const flat = investments.flatMap((inv) =>
      (inv.holdings || []).map((h) => {
        const fx = getHoldingFxFactor(h, currency);
        const price = h.lastPrice ?? h.avgCost ?? 0;
        const valuePortfolio = h.shares * price * fx;
        const dayDeltaPortfolio =
          h.lastPrice !== undefined && h.previousClose !== undefined
            ? h.shares * (h.lastPrice - h.previousClose) * fx
            : 0;
        return {
          holding: h,
          accountName: inv.name,
          valuePortfolio,
          dayDeltaPortfolio,
        };
      })
    );
    const totalValue = flat.reduce((s, x) => s + x.valuePortfolio, 0);
    const dayMove = flat.reduce((s, x) => s + x.dayDeltaPortfolio, 0);
    const prevBase = Math.max(1, totalValue - dayMove);
    const dayMovePct = totalValue > 0 ? (dayMove / prevBase) * 100 : 0;
    const topHoldings = [...flat].sort((a, b) => b.valuePortfolio - a.valuePortfolio).slice(0, 4);
    return { count: flat.length, totalValue, dayMove, dayMovePct, topHoldings };
  }, [investments, currency]);

  // Weighted Portfolio Expected Return (%)
  const weightedPortfolioReturn = useMemo(() => {
    if (totalInvestmentsValue <= 0) return 0;
    const weightedSum = investments.reduce(
      (s, inv) => s + (parseFloat(inv.value) || 0) * (parseFloat(inv.return_rate) || 0),
      0
    );
    return weightedSum / totalInvestmentsValue;
  }, [investments, totalInvestmentsValue]);

  const weightedInvestedOnlyReturn = useMemo(() => {
    const nonSavings = investments.filter((i) => i.type !== 'savings');
    const sumVal = nonSavings.reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
    if (sumVal <= 0) return weightedPortfolioReturn;
    return (
      nonSavings.reduce(
        (s, i) => s + (parseFloat(i.value) || 0) * (parseFloat(i.return_rate) || 0),
        0
      ) / sumVal
    );
  }, [investments, weightedPortfolioReturn]);

  // Core Balance Sheet: Liabilities & Cost of Debt
  const totalCreditBalance = creditCards.reduce((sum, cc) => sum + (parseFloat(cc.balance) || 0), 0);
  const totalCreditLimit = creditCards.reduce((sum, cc) => sum + (parseFloat(cc.credit_limit) || 0), 0);
  const totalLoansBalance = debts.reduce((sum, d) => sum + (parseFloat(d.balance) || 0), 0);
  const nonMortgageDebt = totalCreditBalance + totalLoansBalance;

  const totalAssets = totalInvestmentsValue + totalPropertyValue;
  const totalDebts = nonMortgageDebt + totalLiveMortgageBalance;
  const netWorth = totalAssets - totalDebts;
  const realEstateEquity = totalPropertyValue - totalLiveMortgageBalance;

  // All liabilities ranked by interest rate (APR) for capital cost analysis
  const rankedLiabilities = useMemo(() => {
    const items: {
      id: string;
      name: string;
      category: 'Credit Card' | 'Loan / LOC' | 'Mortgage';
      balance: number;
      apr: number;
      monthlyInterest: number;
      page: Page;
    }[] = [];

    creditCards.forEach((cc) => {
      const bal = parseFloat(cc.balance) || 0;
      const apr = parseFloat(cc.apr) || 0;
      if (bal > 0) {
        items.push({
          id: `cc-${cc.id}`,
          name: cc.card_name,
          category: 'Credit Card',
          balance: bal,
          apr,
          monthlyInterest: (bal * (apr / 100)) / 12,
          page: 'credit-card',
        });
      }
    });

    debts.forEach((d) => {
      const bal = parseFloat(d.balance) || 0;
      const apr = parseFloat(d.interest_rate) || 0;
      if (bal > 0) {
        items.push({
          id: `debt-${d.id}`,
          name: d.name,
          category: 'Loan / LOC',
          balance: bal,
          apr,
          monthlyInterest: (bal * (apr / 100)) / 12,
          page: 'debt',
        });
      }
    });

    mortgageSnaps.forEach(({ m, snap }) => {
      if (snap.liveBalance > 0) {
        items.push({
          id: `mort-${m.id}`,
          name: m.name,
          category: 'Mortgage',
          balance: snap.liveBalance,
          apr: snap.effectiveInterestRate,
          monthlyInterest: (snap.liveBalance * (snap.effectiveInterestRate / 100)) / 12,
          page: 'mortgage',
        });
      }
    });

    return items.sort((a, b) => b.apr - a.apr);
  }, [creditCards, debts, mortgageSnaps]);

  const weightedDebtApr = useMemo(() => {
    if (totalDebts <= 0) return 0;
    const weighted = rankedLiabilities.reduce((s, item) => s + item.balance * item.apr, 0);
    return weighted / totalDebts;
  }, [rankedLiabilities, totalDebts]);

  const highestAprDebt = rankedLiabilities[0] || null;
  const highCostDebts = rankedLiabilities.filter((d) => d.category !== 'Mortgage' && d.apr >= 7.5);
  const annualHighCostInterest = highCostDebts.reduce((s, d) => s + d.monthlyInterest * 12, 0);

  // Family Cash Flow for selected month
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
        monthKey: selectedMonthKey,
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
      selectedMonthKey,
      rateOptions,
    ]
  );

  // Home carrying cost basis (Mortgages + Tax/Insurance/HOA vs Rental Income)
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

  const monthlyIncome = cashFlow.effectiveIncomeUsed;
  const totalMonthlyOutflow = cashFlow.totalMonthlyExpenses;
  const monthlySurplus = cashFlow.monthlyNetCashFlow;
  const savingsRate = cashFlow.savingsRate;
  const debtRatio = totalAssets > 0 ? (totalDebts / totalAssets) * 100 : 0;
  const equityRatio = totalAssets > 0 ? Math.max(0, 100 - debtRatio) : 0;

  // Institutional Underwriting & Solvency Ratios (Canadian CMHC / Wealth Management Standards)
  const grossMonthlyIncome = cashFlow.grossMonthlyIncome;
  const gdsRatio = grossMonthlyIncome > 0 ? (cashFlow.housingMonthly / grossMonthlyIncome) * 100 : 0;
  const tdsRatio =
    grossMonthlyIncome > 0
      ? ((cashFlow.housingMonthly + cashFlow.debtPaymentsMonthly) / grossMonthlyIncome) * 100
      : 0;
  const creditUtilization = totalCreditLimit > 0 ? (totalCreditBalance / totalCreditLimit) * 100 : 0;
  const essentialRunwayMonths =
    cashFlow.essentialMonthly > 0
      ? liquidSavings / cashFlow.essentialMonthly
      : totalMonthlyOutflow > 0
      ? liquidSavings / totalMonthlyOutflow
      : 0;
  const totalRunwayMonths = totalMonthlyOutflow > 0 ? liquidSavings / totalMonthlyOutflow : 0;

  const totalMonthlyInterestBurn =
    homeCarrying.interestCostMonthly +
    rankedLiabilities
      .filter((l) => l.category !== 'Mortgage')
      .reduce((s, l) => s + l.monthlyInterest, 0);

  // Composite Financial Health Score (0 - 100)
  const utilScore = creditUtilization <= 10 ? 20 : creditUtilization <= 30 ? 17 : creditUtilization <= 50 ? 10 : 4;
  const tdsScore = tdsRatio <= 36 ? 20 : tdsRatio <= 42 ? 15 : tdsRatio <= 50 ? 9 : 4;
  const debtToAssetScore = debtRatio <= 35 ? 20 : debtRatio <= 60 ? 16 : debtRatio <= 80 ? 10 : 4;
  const emergencyScore =
    essentialRunwayMonths >= 6 ? 20 : essentialRunwayMonths >= 3 ? 16 : essentialRunwayMonths >= 1 ? 9 : 3;
  const cashflowScore = !cashFlow.isDeficit && savingsRate >= 20 ? 20 : !cashFlow.isDeficit && savingsRate >= 10 ? 16 : !cashFlow.isDeficit ? 12 : 3;
  const healthScore = utilScore + tdsScore + debtToAssetScore + emergencyScore + cashflowScore;

  // Registered Tax-Sheltered Contribution Room
  const registeredRoom = useMemo(() => {
    const tfsaUsed = investments
      .filter((i) => i.type === 'tfsa')
      .reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
    const rrspUsed = investments
      .filter((i) => i.type === 'rrsp')
      .reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
    const respUsed = investments
      .filter((i) => i.type === 'resp')
      .reduce((s, i) => s + (parseFloat(i.value) || 0), 0);

    const tfsaLimit = parseFloat(preferences.registeredLimits?.tfsaRoom || '95000') || 95000;
    const defaultRrsp = Math.max(32490, Math.round(grossMonthlyIncome * 12 * 0.18));
    const rrspLimit =
      parseFloat(preferences.registeredLimits?.rrspRoom || String(Math.max(defaultRrsp, rrspUsed))) ||
      defaultRrsp;
    const respLimit = parseFloat(preferences.registeredLimits?.respRoom || '50000') || 50000;

    return {
      tfsaUsed,
      tfsaLimit,
      tfsaRemaining: Math.max(0, tfsaLimit - tfsaUsed),
      rrspUsed,
      rrspLimit,
      rrspRemaining: Math.max(0, rrspLimit - rrspUsed),
      respUsed,
      respLimit,
      respRemaining: Math.max(0, respLimit - respUsed),
    };
  }, [investments, preferences.registeredLimits, grossMonthlyIncome]);

  // Budget Guardrails: Actual Category Spend vs Monthly Budget Limits
  const budgetVariances = useMemo(() => {
    const spentMap = new Map<string, number>();
    cashFlow.categoryTotals.forEach((c) => spentMap.set(c.category.toLowerCase(), c.amount));

    return budgets
      .map((b) => {
        const limit = parseFloat(b.limit) || 0;
        if (limit <= 0) return null;
        const spent = spentMap.get(b.category.toLowerCase()) || 0;
        const pct = (spent / limit) * 100;
        return {
          category: b.category,
          limit,
          spent,
          variance: limit - spent,
          pct,
          isOver: spent > limit,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null && (x.spent > 0 || x.isOver))
      .sort((a, b) => b.pct - a.pct);
  }, [budgets, cashFlow.categoryTotals]);

  const overBudgetItems = budgetVariances.filter((b) => b.isOver);

  // 12-Month Net Worth Trajectory (Conservative Baseline vs Expected with Portfolio Compounding)
  const baseProjection = useMemo(
    () =>
      buildTwelveMonthProjection(
        netWorth,
        cashFlow.monthlyNetCashFlow,
        mortgages,
        rateOptions
      ),
    [netWorth, cashFlow.monthlyNetCashFlow, mortgages, rateOptions]
  );

  const enrichedProjection = useMemo(() => {
    const annualRate = Math.max(0, weightedInvestedOnlyReturn) / 100;
    const monthlyGrowthRate = Math.pow(1 + annualRate, 1 / 12) - 1;

    return baseProjection.map((pt, idx) => {
      const compoundGain =
        idx === 0 || investedAssets <= 0
          ? 0
          : Math.round(investedAssets * (Math.pow(1 + monthlyGrowthRate, idx) - 1));
      return {
        ...pt,
        conservativeNetWorth: pt.netWorth,
        expectedNetWorth: pt.netWorth + compoundGain,
        activeNetWorth: includeMarketGrowth ? pt.netWorth + compoundGain : pt.netWorth,
        investmentGain: compoundGain,
      };
    });
  }, [baseProjection, weightedInvestedOnlyReturn, investedAssets, includeMarketGrowth]);

  const finalPoint = enrichedProjection[enrichedProjection.length - 1];
  const projected12MoCash = finalPoint ? finalPoint.cashDelta : 0;
  const projected12MoPrincipal = finalPoint ? finalPoint.principalPaid : 0;
  const projected12MoMarketGain =
    finalPoint && includeMarketGrowth ? finalPoint.investmentGain : 0;
  const projected12MoDelta =
    enrichedProjection.length > 1
      ? finalPoint.activeNetWorth - enrichedProjection[0].activeNetWorth
      : 0;

  // 30-Day Upcoming Bills & Mortgage Renewals
  const allUpcomingBills = useMemo(
    () => getUpcomingRecurringBills(recurringBills),
    [recurringBills]
  );
  const upcomingBills30d = useMemo(
    () => allUpcomingBills.filter((b) => b.daysUntilDue <= 30),
    [allUpcomingBills]
  );
  const upcoming30dCashNeeded = useMemo(
    () => upcomingBills30d.reduce((s, b) => s + (parseFloat(b.bill.amount) || 0), 0),
    [upcomingBills30d]
  );
  const upcomingRenewals = useMemo(
    () => getUpcomingMortgageRenewals(mortgages, rateOptions),
    [mortgages, rateOptions]
  );

  // CFO Priority Advisory Feed (Top 3 Quantified Actions)
  const advisoryActions = useMemo<AdvisoryAction[]>(() => {
    const list: AdvisoryAction[] = [];

    if (cashFlow.isDeficit) {
      list.push({
        id: 'deficit-alert',
        priority: 'critical',
        badge: 'Cash-Flow Deficit',
        title: `Close ${formatMoney(cashFlow.monthlyDeficitAmount, currency)}/mo negative cash flow`,
        detail:
          cashFlow.deficitRunwayMonths !== null
            ? `Liquid savings cover ${cashFlow.deficitRunwayMonths.toFixed(1)} months of deficit. Trimming ${formatMoney(Math.min(cashFlow.discretionaryMonthly, cashFlow.monthlyDeficitAmount), currency)}/mo in discretionary spend stabilizes liquidity.`
            : `Outflows exceed monthly income by ${formatMoney(Math.abs(cashFlow.annualNetCashFlow), currency)}/yr.`,
        impactLabel: `+${formatMoney(cashFlow.monthlyDeficitAmount * 12, currency)}/yr preserved`,
        ctaLabel: 'Model in What-If Lab',
        targetPage: 'insights',
      });
    }

    if (highCostDebts.length > 0 && annualHighCostInterest > 100) {
      const top = highCostDebts[0];
      list.push({
        id: 'high-apr-debt',
        priority: 'critical',
        badge: `${top.apr.toFixed(1)}% APR Drag`,
        title: `Eliminate high-cost debt (${top.name}${highCostDebts.length > 1 ? ` + ${highCostDebts.length - 1} more` : ''})`,
        detail: `Carrying ${formatMoney(highCostDebts.reduce((s, d) => s + d.balance, 0), currency)} in high-APR balances burns ${formatMoney(annualHighCostInterest / 12, currency)}/mo in non-deductible interest.`,
        impactLabel: `Save ${formatMoney(annualHighCostInterest, currency)}/yr risk-free`,
        ctaLabel: 'Open Payoff Planner',
        targetPage: top.page,
      });
    }

    if (overBudgetItems.length > 0) {
      const worst = overBudgetItems[0];
      const totalOver = overBudgetItems.reduce((s, b) => s + Math.abs(b.variance), 0);
      list.push({
        id: 'budget-overrun',
        priority: 'high',
        badge: 'Budget Variance',
        title: `${overBudgetItems.length} ${overBudgetItems.length === 1 ? 'category' : 'categories'} exceeding monthly guardrail`,
        detail: `${worst.category} is at ${formatMoney(worst.spent, currency)} vs ${formatMoney(worst.limit, currency)} limit (${worst.pct.toFixed(0)}%).`,
        impactLabel: `${formatMoney(totalOver, currency)}/mo over limit`,
        ctaLabel: 'Inspect Budget',
        targetPage: 'budget',
      });
    }

    if (essentialRunwayMonths < 3 && cashFlow.essentialMonthly > 0) {
      const target3Mo = cashFlow.essentialMonthly * 3;
      const gap = Math.max(0, target3Mo - liquidSavings);
      list.push({
        id: 'emergency-gap',
        priority: 'high',
        badge: `${essentialRunwayMonths.toFixed(1)} Mo Reserve`,
        title: 'Build liquid emergency buffer to 3+ months of essentials',
        detail: `Essential obligations total ${formatMoney(cashFlow.essentialMonthly, currency)}/mo, while liquid savings sit at ${formatMoney(liquidSavings, currency)}.`,
        impactLabel: `${formatMoney(gap, currency)} to 3-mo floor`,
        ctaLabel: 'Manage Cash Reserve',
        targetPage: 'investments',
      });
    }

    const urgentRenewal = upcomingRenewals.find((r) => r.daysToRenewal <= 365);
    if (urgentRenewal) {
      list.push({
        id: 'mortgage-renewal',
        priority: 'high',
        badge: `Renews in ${Math.max(0, urgentRenewal.monthsToRenewal)} mo`,
        title: `Prepare rate strategy for ${urgentRenewal.mortgage.name}`,
        detail: `Projected maturity balance of ${formatMoney(urgentRenewal.balanceAtRenewal, currency)} on ${urgentRenewal.renewalLabel}. Stress-test fixed vs variable scenarios early.`,
        impactLabel: `${formatMoney(urgentRenewal.balanceAtRenewal, currency)} exposure`,
        ctaLabel: 'Run Rate Scenarios',
        targetPage: 'mortgage',
      });
    }

    if (
      !cashFlow.isDeficit &&
      monthlySurplus > 200 &&
      (registeredRoom.tfsaRemaining > 0 || registeredRoom.rrspRemaining > 0)
    ) {
      const annualSurplus = monthlySurplus * 12;
      const rrspContrib = Math.min(annualSurplus, registeredRoom.rrspRemaining);
      const estTaxRefund = rrspContrib * (preferences.effectiveTaxRate / 100);
      list.push({
        id: 'tax-shelter-room',
        priority: 'opportunity',
        badge: 'Tax Alpha',
        title: 'Deploy monthly surplus into unused TFSA / RRSP room',
        detail: `You have ${formatMoney(registeredRoom.tfsaRemaining, currency)} TFSA room and ${formatMoney(registeredRoom.rrspRemaining, currency)} RRSP room available.`,
        impactLabel:
          estTaxRefund > 250
            ? `Up to ~${formatMoney(estTaxRefund, currency)} RRSP tax refund`
            : `${formatMoney(annualSurplus, currency)}/yr tax-free compounding`,
        ctaLabel: 'Allocate to Portfolio',
        targetPage: 'investments',
      });
    }

    if (tdsRatio > 40) {
      list.push({
        id: 'tds-watch',
        priority: 'high',
        badge: `TDS ${tdsRatio.toFixed(1)}%`,
        title: 'Total Debt Service ratio exceeds 40% underwriting guideline',
        detail: `Housing + debt obligations consume ${tdsRatio.toFixed(1)}% of gross income (standard lender cap is 40–44%).`,
        impactLabel: 'Target <= 40% TDS',
        ctaLabel: 'Review Liabilities',
        targetPage: 'debt',
      });
    }

    return list.slice(0, 3);
  }, [
    cashFlow,
    currency,
    highCostDebts,
    annualHighCostInterest,
    overBudgetItems,
    essentialRunwayMonths,
    liquidSavings,
    upcomingRenewals,
    monthlySurplus,
    registeredRoom,
    preferences.effectiveTaxRate,
    tdsRatio,
  ]);

  // 50 / 30 / 20 Cash-Flow Allocation Breakdown
  const incomeBase = Math.max(1, monthlyIncome, totalMonthlyOutflow);
  const essentialPct = (cashFlow.essentialMonthly / incomeBase) * 100;
  const discretionaryPct = (cashFlow.discretionaryMonthly / incomeBase) * 100;
  const savedPct = monthlySurplus > 0 ? (monthlySurplus / incomeBase) * 100 : 0;

  const outflowPillars: {
    label: string;
    amount: number;
    pctOfIncome: number;
    barColor: string;
    dotColor: string;
    sub: string;
    page: Page;
  }[] = [
    {
      label: 'Housing (PITI + HOA)',
      amount: cashFlow.housingMonthly,
      pctOfIncome: (cashFlow.housingMonthly / incomeBase) * 100,
      barColor: 'bg-indigo-600',
      dotColor: 'bg-indigo-600',
      sub: `${mortgages.length} ${mortgages.length === 1 ? 'property' : 'properties'}`,
      page: 'mortgage',
    },
    {
      label: 'Recurring Bills',
      amount: cashFlow.recurringBillsMonthly,
      pctOfIncome: (cashFlow.recurringBillsMonthly / incomeBase) * 100,
      barColor: 'bg-emerald-600',
      dotColor: 'bg-emerald-600',
      sub: `${recurringBills.length} scheduled`,
      page: 'budget',
    },
    {
      label: 'Variable Spending',
      amount: cashFlow.variableSpendingMonthly,
      pctOfIncome: (cashFlow.variableSpendingMonthly / incomeBase) * 100,
      barColor: 'bg-amber-500',
      dotColor: 'bg-amber-500',
      sub: formatMonthKeyLabel(selectedMonthKey),
      page: 'budget',
    },
    {
      label: 'Loan & Card Minimums',
      amount: cashFlow.debtPaymentsMonthly,
      pctOfIncome: (cashFlow.debtPaymentsMonthly / incomeBase) * 100,
      barColor: 'bg-rose-500',
      dotColor: 'bg-rose-500',
      sub: `${debts.length + creditCards.filter((c) => (parseFloat(c.balance) || 0) > 0).length} active`,
      page: 'debt',
    },
  ];

  // Institutional Ratio Rows
  const institutionalRatios = [
    {
      label: 'GDS (Housing / Gross)',
      value: `${gdsRatio.toFixed(1)}%`,
      benchmark: '<= 32%',
      pctBar: Math.min(100, (gdsRatio / 45) * 100),
      status: gdsRatio <= 32 ? 'good' : gdsRatio <= 39 ? 'warn' : 'bad',
    },
    {
      label: 'TDS (All Debt / Gross)',
      value: `${tdsRatio.toFixed(1)}%`,
      benchmark: '<= 40%',
      pctBar: Math.min(100, (tdsRatio / 55) * 100),
      status: tdsRatio <= 40 ? 'good' : tdsRatio <= 44 ? 'warn' : 'bad',
    },
    {
      label: 'Net Savings Rate',
      value: `${savingsRate.toFixed(1)}%`,
      benchmark: '>= 20%',
      pctBar: Math.max(0, Math.min(100, (savingsRate / 30) * 100)),
      status: savingsRate >= 20 ? 'good' : savingsRate >= 5 ? 'warn' : 'bad',
    },
    {
      label: 'Essential Liquidity',
      value: `${essentialRunwayMonths.toFixed(1)} mo`,
      benchmark: '6.0 mo',
      pctBar: Math.min(100, (essentialRunwayMonths / 6) * 100),
      status: essentialRunwayMonths >= 6 ? 'good' : essentialRunwayMonths >= 3 ? 'warn' : 'bad',
    },
    {
      label: 'Card Utilization',
      value: `${creditUtilization.toFixed(1)}%`,
      benchmark: '<= 30%',
      pctBar: Math.min(100, creditUtilization),
      status: creditUtilization <= 15 ? 'good' : creditUtilization <= 30 ? 'warn' : 'bad',
    },
  ] as const;

  const handleQuickExpenseSubmit = async () => {
    const amt = parseFloat(quickTx.amount);
    if (!quickTx.description.trim() || !Number.isFinite(amt) || amt <= 0) return;
    const dateVal = quickTx.date || new Date().toISOString().split('T')[0];
    await addTransaction({
      date: dateVal,
      description: quickTx.description.trim(),
      amount: amt.toFixed(2),
      category: quickTx.category,
    });
    const txMonth = dateVal.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(txMonth)) {
      setSelectedMonthKey(txMonth);
    }
    setQuickTx({
      description: '',
      amount: '',
      category: 'Food',
      categoryTouched: false,
      date: new Date().toISOString().split('T')[0],
    });
    setShowQuickExpense(false);
  };

  return (
    <div className="space-y-5">
      {/* ZONE 1: Executive Header & Quick Actions */}
      <PageHeader
        title="Executive Financial Command Center"
        subtitle={`${preferences.householdName} · Solvency ratios, balance sheet architecture & monthly cash-flow intelligence`}
        icon={LayoutGrid}
        accent="indigo"
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowQuickExpense(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Receipt className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>Log Expense</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.('insights')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <span>What-If Lab</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.('summary')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-slate-900 dark:bg-indigo-600 text-white hover:opacity-95 transition-opacity shadow-sm"
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
              <span>Family Report</span>
            </button>
          </>
        }
      />

      {/* Executive Context & Stress-Test Control Bar */}
      <div className="saas-card px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Period Scope */}
          <div className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#F4F6F9] dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/80">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Period
            </span>
            <select
              aria-label="Select cash-flow month"
              value={selectedMonthKey}
              onChange={(e) => setSelectedMonthKey(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-900 dark:text-white outline-none tabular-nums"
            >
              {availableMonths.map((mk) => {
                const txCount = monthTxCounts[mk] || 0;
                return (
                  <option key={mk} value={mk} className="bg-white dark:bg-slate-900">
                    {formatMonthKeyLabel(mk)}
                    {mk === currentMonthKey ? ' (Current)' : ''}
                    {txCount > 0 ? ` · ${txCount} tx` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {/* After-Tax vs Pre-Tax Basis Switch */}
          <div
            role="group"
            aria-label="Income tax basis"
            className="inline-flex p-1 rounded-xl bg-[#F4F6F9] dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/80 text-xs"
          >
            <button
              type="button"
              onClick={() => updatePreferences({ useNetIncome: true })}
              className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                preferences.useNetIncome
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              After-Tax (Net)
            </button>
            <button
              type="button"
              onClick={() => updatePreferences({ useNetIncome: false })}
              className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                !preferences.useNetIncome
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Pre-Tax (Gross)
            </button>
          </div>
        </div>

        {/* Live Bank of Canada Macro & Instant Rate Stress Simulator */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => onNavigate?.('mortgage')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#F4F6F9] dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors tabular-nums"
            title="Bank of Canada overnight policy rate & prime lending benchmark"
          >
            <Landmark className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            <span className="font-medium text-slate-500 dark:text-slate-400">BoC</span>
            <span className="font-bold">{canadaRates.policyRate.toFixed(2)}%</span>
            <span className="text-slate-300 dark:text-slate-600">·</span>
            <span className="font-medium text-slate-500 dark:text-slate-400">Prime</span>
            <span className="font-bold">
              {(canadaRates.primeRate + rateShockBps / 100).toFixed(2)}%
            </span>
          </button>

          <div
            role="group"
            aria-label="Variable rate stress shock"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F4F6F9] dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/80 tabular-nums"
          >
            <span className="px-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Rate Stress:
            </span>
            {[
              { bps: -50, label: '-50' },
              { bps: 0, label: 'Base' },
              { bps: 50, label: '+50' },
              { bps: 100, label: '+100 bps' },
            ].map((opt) => (
              <button
                key={opt.bps}
                type="button"
                onClick={() => setRateShockBps(opt.bps)}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  rateShockBps === opt.bps
                    ? opt.bps > 0
                      ? 'bg-amber-500 text-white shadow-sm'
                      : opt.bps < 0
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-slate-900 dark:bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
            {rateShockBps !== 0 && (
              <button
                type="button"
                onClick={() => setRateShockBps(0)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                title="Reset stress test"
                aria-label="Reset rate stress test"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Critical Deficit Alert Banner */}
      {cashFlow.isDeficit && (
        <div
          role="alert"
          className="p-4 sm:p-5 bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/70 rounded-[20px] shadow-[0_2px_12px_-4px_rgba(220,38,38,0.08)] flex flex-col sm:flex-row sm:items-center gap-4"
        >
          <div
            className="w-10 h-10 bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 ring-1 ring-red-200/70 dark:ring-red-900 rounded-2xl flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
              Monthly Cash-Flow Deficit: -{formatMoney(cashFlow.monthlyDeficitAmount, currency)}/mo ({formatMoney(cashFlow.annualNetCashFlow, currency)}/yr)
            </p>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
              Outflows ({formatMoney(totalMonthlyOutflow, currency)}) exceed{' '}
              {preferences.useNetIncome ? 'after-tax take-home pay' : 'gross income'} ({formatMoney(monthlyIncome, currency)}).
              {cashFlow.deficitRunwayMonths !== null
                ? ` Liquid savings cover ~${cashFlow.deficitRunwayMonths.toFixed(1)} months at current burn.`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate?.('insights')}
            className="px-4 py-2 bg-red-600 text-white text-xs sm:text-sm rounded-xl font-semibold hover:bg-red-700 transition-colors shrink-0"
          >
            Simulate Fixes
          </button>
        </div>
      )}

      {/* ZONE 2: 4 Clickable Executive KPI Scorecards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Net Worth & Equity */}
        <button
          type="button"
          onClick={() => onNavigate?.('summary')}
          className="saas-card p-5 text-left hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors group"
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center"
              aria-hidden="true"
            >
              <Scale className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 tabular-nums">
              {equityRatio.toFixed(0)}% equity
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-3.5 flex items-center justify-between">
            <span>Household Net Worth</span>
            <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-indigo-500" />
          </p>
          <p className="text-2xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatMoney(netWorth, currency)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums truncate">
            {formatMoney(totalAssets, currency)} assets · {formatMoney(totalDebts, currency)} liabilities
          </p>
        </button>

        {/* KPI 2: Monthly Free Cash Flow */}
        <button
          type="button"
          onClick={() => onNavigate?.('budget')}
          className="saas-card p-5 text-left hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors group"
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                cashFlow.isDeficit
                  ? 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
              }`}
              aria-hidden="true"
            >
              {cashFlow.isDeficit ? <TrendingDown className="w-4 h-4" /> : <TrendingUp className="w-4 h-4" />}
            </div>
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full tabular-nums ${
                savingsRate >= 20
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : cashFlow.isDeficit
                  ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                  : 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              {savingsRate.toFixed(1)}% save rate
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-3.5 flex items-center justify-between">
            <span>{cashFlow.isDeficit ? 'Monthly Cash Deficit' : 'Monthly Free Cash Flow'}</span>
            <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-emerald-500" />
          </p>
          <p
            className={`text-2xl font-heading font-bold tabular-nums mt-0.5 ${
              cashFlow.isDeficit
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {monthlySurplus > 0 ? '+' : ''}
            {formatMoney(monthlySurplus, currency)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums truncate">
            In {formatMoney(monthlyIncome, currency)} · Out {formatMoney(totalMonthlyOutflow, currency)}
          </p>
        </button>

        {/* KPI 3: Investable Portfolio & Live Stocks */}
        <button
          type="button"
          onClick={() => onNavigate?.('investments')}
          className="saas-card p-5 text-left hover:border-blue-300 dark:hover:border-blue-700 transition-colors group"
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center"
              aria-hidden="true"
            >
              <PieChartIcon className="w-4 h-4" />
            </div>
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full tabular-nums ${
                stockHoldingsSummary.count > 0
                  ? stockHoldingsSummary.dayMove >= 0
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                  : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
              }`}
            >
              {stockHoldingsSummary.count > 0
                ? `${stockHoldingsSummary.dayMove >= 0 ? '+' : ''}${stockHoldingsSummary.dayMovePct.toFixed(2)}% today`
                : `${weightedPortfolioReturn.toFixed(1)}% avg yield`}
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-3.5 flex items-center justify-between">
            <span>Liquid &amp; Invested Capital</span>
            <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-blue-500" />
          </p>
          <p className="text-2xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatMoney(totalInvestmentsValue, currency)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums truncate">
            {stockHoldingsSummary.count > 0
              ? `Stocks ${formatMoney(stockHoldingsSummary.totalValue, currency)} · Cash ${formatMoney(liquidSavings, currency)}`
              : `Invested ${formatMoney(investedAssets, currency)} · Cash ${formatMoney(liquidSavings, currency)}`}
          </p>
        </button>

        {/* KPI 4: Debt Service & Cost of Capital */}
        <button
          type="button"
          onClick={() => onNavigate?.(nonMortgageDebt > 0 ? 'debt' : 'mortgage')}
          className="saas-card p-5 text-left hover:border-amber-300 dark:hover:border-amber-700 transition-colors group"
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center"
              aria-hidden="true"
            >
              <Flame className="w-4 h-4" />
            </div>
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full tabular-nums ${
                tdsRatio <= 40
                  ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
              }`}
            >
              {weightedDebtApr.toFixed(2)}% avg APR
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-3.5 flex items-center justify-between">
            <span>Monthly Interest Cost</span>
            <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-amber-500" />
          </p>
          <p className="text-2xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatMoney(totalMonthlyInterestBurn, currency)}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/mo</span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums truncate">
            Non-mortgage debt: {formatMoney(nonMortgageDebt, currency)} · TDS {tdsRatio.toFixed(0)}%
          </p>
        </button>
      </div>

      {/* ZONE 3: CFO Priority Action Brief (Quantified Decision Intelligence) */}
      {advisoryActions.length > 0 && (
        <Card
          title="Priority Financial Recommendations"
          subtitle="Ranked by annual dollar impact across liquidity, cost of debt, tax shelters & budget variance"
          headerAction={
            <button
              type="button"
              onClick={() => onNavigate?.('insights')}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
            >
              Full Optimization Lab <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          }
        >
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            {advisoryActions.map((act) => {
              const toneStyles =
                act.priority === 'critical'
                  ? {
                      card: 'border-rose-200/80 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20',
                      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300',
                      impact: 'text-rose-700 dark:text-rose-300',
                    }
                  : act.priority === 'high'
                  ? {
                      card: 'border-amber-200/80 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20',
                      badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300',
                      impact: 'text-amber-800 dark:text-amber-300',
                    }
                  : {
                      card: 'border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20',
                      badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300',
                      impact: 'text-emerald-700 dark:text-emerald-300',
                    };

              return (
                <div
                  key={act.id}
                  className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 ${toneStyles.card}`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${toneStyles.badge}`}>
                        {act.badge}
                      </span>
                      <span className={`text-[11px] font-bold tabular-nums ${toneStyles.impact}`}>
                        {act.impactLabel}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                      {act.title}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {act.detail}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate?.(act.targetPage)}
                    className="self-start inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                  >
                    <span>{act.ctaLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* ZONE 4: Primary Analytics Grid — 12-Month Wealth Trajectory (8 cols) + Institutional Solvency Ratios (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card
          title="12-Month Net Worth Trajectory & Wealth Drivers"
          subtitle="Decomposes forward net worth change into cash savings, mortgage principal paydown & portfolio compounding"
          className="lg:col-span-8"
          headerAction={
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeMarketGrowth}
                  onChange={(e) => setIncludeMarketGrowth(e.target.checked)}
                  className="rounded border-slate-300 accent-indigo-600"
                />
                <span>Include {weightedInvestedOnlyReturn.toFixed(1)}% portfolio growth</span>
              </label>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full tabular-nums ${
                  projected12MoDelta >= 0
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                }`}
              >
                12M Est: {projected12MoDelta >= 0 ? '+' : ''}
                {formatMoney(projected12MoDelta, currency)}
              </span>
            </div>
          }
        >
          {/* 3 Wealth Creation Driver Pills */}
          <div className="grid grid-cols-3 gap-2.5 mb-4">
            <div className="p-2.5 sm:p-3 rounded-xl bg-[#F4F6F9]/90 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800">
              <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                12M Cash Surplus
              </p>
              <p
                className={`text-sm sm:text-base font-heading font-bold tabular-nums mt-0.5 ${
                  projected12MoCash >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {projected12MoCash >= 0 ? '+' : ''}
                {formatMoney(projected12MoCash, currency)}
              </p>
            </div>
            <div className="p-2.5 sm:p-3 rounded-xl bg-[#F4F6F9]/90 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800">
              <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                12M Principal Built
              </p>
              <p className="text-sm sm:text-base font-heading font-bold tabular-nums text-indigo-600 dark:text-indigo-400 mt-0.5">
                +{formatMoney(projected12MoPrincipal, currency)}
              </p>
            </div>
            <div className="p-2.5 sm:p-3 rounded-xl bg-[#F4F6F9]/90 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800">
              <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                12M Market Compounding
              </p>
              <p className="text-sm sm:text-base font-heading font-bold tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
                {includeMarketGrowth ? `+${formatMoney(projected12MoMarketGain, currency)}` : 'Excluded'}
              </p>
            </div>
          </div>

          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={enrichedProjection} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="nwProjFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#4F46E5" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} vertical={false} />
                <XAxis dataKey="month" stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#64748B"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                  domain={['auto', 'auto']}
                  tickFormatter={(v) => `${Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      currency={currency}
                      formatter={(v) => formatMoney(v, currency)}
                    />
                  }
                />
                {includeMarketGrowth && (
                  <Area
                    type="monotone"
                    dataKey="conservativeNetWorth"
                    stroke="#94A3B8"
                    strokeWidth={1.75}
                    strokeDasharray="4 4"
                    fill="none"
                    name="Conservative Baseline (0% Mkt)"
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="activeNetWorth"
                  stroke="#4F46E5"
                  strokeWidth={2.5}
                  fill="url(#nwProjFill)"
                  name={includeMarketGrowth ? 'Expected Net Worth' : 'Projected Net Worth'}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Institutional Financial Ratios & Capital Arbitrage Scorecard */}
        <Card
          title="Solvency & Underwriting Ratios"
          subtitle="Benchmarked against Canadian lender & wealth targets"
          className="lg:col-span-4"
        >
          <div className="space-y-4">
            {/* Composite Health Ring */}
            <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-[#F4F6F9] dark:bg-slate-800/60">
              <div className="relative w-16 h-16 shrink-0">
                <svg className="w-16 h-16 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    className="stroke-slate-200 dark:stroke-slate-700"
                    strokeWidth="11"
                    fill="none"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    stroke={healthScore >= 80 ? '#10B981' : healthScore >= 60 ? '#4F46E5' : '#F59E0B'}
                    strokeWidth="11"
                    fill="none"
                    strokeDasharray={`${(healthScore / 100) * 251.3} 251.3`}
                    strokeLinecap="round"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-lg font-heading font-bold tabular-nums text-slate-900 dark:text-white leading-none">
                    {healthScore}
                  </span>
                  <span className="text-[8px] font-bold text-slate-400 uppercase mt-0.5">/ 100</span>
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {healthScore >= 80
                      ? 'Prime Financial Standing'
                      : healthScore >= 60
                      ? 'Resilient Foundation'
                      : 'Attention Recommended'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                  Total cash runway: <strong className="text-slate-800 dark:text-slate-200">{totalRunwayMonths.toFixed(1)} mo</strong> all-in
                </p>
              </div>
            </div>

            {/* 5 Institutional Ratios */}
            <div className="space-y-2.5">
              {institutionalRatios.map((r) => {
                const barTone =
                  r.status === 'good'
                    ? 'bg-emerald-500'
                    : r.status === 'warn'
                    ? 'bg-amber-500'
                    : 'bg-rose-500';
                const valTone =
                  r.status === 'good'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : r.status === 'warn'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-rose-600 dark:text-rose-400';

                return (
                  <div key={r.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="font-medium text-slate-700 dark:text-slate-300">{r.label}</span>
                      <span className="flex items-center gap-2">
                        <span className="text-[10px] text-slate-400">Target {r.benchmark}</span>
                        <span className={`font-bold ${valTone}`}>{r.value}</span>
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className={`h-full rounded-full ${barTone}`} style={{ width: `${r.pctBar}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Capital Allocation Arbitrage Signal */}
            <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-[#F4F6F9]/60 dark:bg-slate-800/40 text-xs space-y-1">
              <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                <span className="flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
                  Next-Dollar Allocation Signal
                </span>
              </div>
              {highestAprDebt && highestAprDebt.apr > weightedPortfolioReturn ? (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug tabular-nums">
                  <strong>Pay down {highestAprDebt.name} ({highestAprDebt.apr.toFixed(1)}% APR)</strong> — beats expected portfolio return ({weightedPortfolioReturn.toFixed(1)}%) by{' '}
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    +{(highestAprDebt.apr - weightedPortfolioReturn).toFixed(1)}%
                  </strong>{' '}
                  guaranteed.
                </p>
              ) : (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug tabular-nums">
                  <strong>Invest in TFSA / RRSP ({weightedPortfolioReturn.toFixed(1)}% est.)</strong> — exceeds your weighted debt cost ({weightedDebtApr.toFixed(1)}% APR).
                </p>
              )}
            </div>
          </div>
        </Card>
      </div>

      {/* ZONE 5: Household Balance Sheet Architecture (6 cols) + Monthly Cash-Flow & Budget Guardrails (6 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Consolidated Interactive Balance Sheet (Replaces 3 redundant stacked 4-col cards) */}
        <Card
          title="Household Balance Sheet & Housing P&L"
          subtitle="Assets, registered room, APR-ranked liabilities & real estate carrying cost"
          className="lg:col-span-6"
          headerAction={
            <SegmentedTabs
              tabs={[
                { id: 'assets', label: 'Assets' },
                { id: 'liabilities', label: 'Liabilities' },
                { id: 'housing', label: 'Home P&L' },
              ]}
              activeTab={balanceSheetTab}
              onChange={setBalanceSheetTab}
            />
          }
        >
          <div className="space-y-4">
            {/* Proportional Capital Structure Bar */}
            {totalAssets + totalDebts > 0 && (
              <div className="p-3.5 rounded-2xl bg-[#F4F6F9] dark:bg-slate-800/60 space-y-2">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Assets: <strong>{formatMoney(totalAssets, currency)}</strong>
                  </span>
                  <span className="font-semibold text-rose-600 dark:text-rose-400">
                    Debt: <strong>{formatMoney(totalDebts, currency)}</strong> ({debtRatio.toFixed(0)}%)
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
                  {totalPropertyValue > 0 && (
                    <div
                      className="h-full bg-indigo-600"
                      style={{ width: `${(totalPropertyValue / Math.max(1, totalAssets)) * 100}%` }}
                      title={`Real Estate: ${formatMoney(totalPropertyValue, currency)}`}
                    />
                  )}
                  {registeredTotal > 0 && (
                    <div
                      className="h-full bg-emerald-500"
                      style={{ width: `${(registeredTotal / Math.max(1, totalAssets)) * 100}%` }}
                      title={`Registered (TFSA/RRSP/RESP): ${formatMoney(registeredTotal, currency)}`}
                    />
                  )}
                  {nonRegAndOtherInvested > 0 && (
                    <div
                      className="h-full bg-blue-500"
                      style={{ width: `${(nonRegAndOtherInvested / Math.max(1, totalAssets)) * 100}%` }}
                      title={`Non-Registered / Equities: ${formatMoney(nonRegAndOtherInvested, currency)}`}
                    />
                  )}
                  {liquidSavings > 0 && (
                    <div
                      className="h-full bg-cyan-400"
                      style={{ width: `${(liquidSavings / Math.max(1, totalAssets)) * 100}%` }}
                      title={`Liquid Cash: ${formatMoney(liquidSavings, currency)}`}
                    />
                  )}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-indigo-600" /> Real Estate
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" /> Registered
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-blue-500" /> Non-Reg / Stocks
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-cyan-400" /> Liquid Cash
                  </span>
                </div>
              </div>
            )}

            {/* TAB 1: ASSETS, REGISTERED ROOM & TOP STOCKS */}
            {balanceSheetTab === 'assets' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
                  <button
                    type="button"
                    onClick={() => onNavigate?.('mortgage')}
                    className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 text-left transition-colors"
                  >
                    <span className="text-slate-500 dark:text-slate-400 block">Real Estate Value</span>
                    <span className="text-base font-heading font-bold text-slate-900 dark:text-white mt-0.5 block">
                      {formatMoney(totalPropertyValue, currency)}
                    </span>
                    <span className="text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold">
                      Net Equity: {formatMoney(realEstateEquity, currency)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate?.('investments')}
                    className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700 text-left transition-colors"
                  >
                    <span className="text-slate-500 dark:text-slate-400 block">Registered Shelters</span>
                    <span className="text-base font-heading font-bold text-slate-900 dark:text-white mt-0.5 block">
                      {formatMoney(registeredTotal, currency)}
                    </span>
                    <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                      TFSA room: {formatMoney(registeredRoom.tfsaRemaining, currency)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate?.('investments')}
                    className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 text-left transition-colors"
                  >
                    <span className="text-slate-500 dark:text-slate-400 block">Non-Reg &amp; Equities</span>
                    <span className="text-base font-heading font-bold text-slate-900 dark:text-white mt-0.5 block">
                      {formatMoney(nonRegAndOtherInvested, currency)}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      RRSP room: {formatMoney(registeredRoom.rrspRemaining, currency)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate?.('investments')}
                    className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:border-cyan-300 dark:hover:border-cyan-700 text-left transition-colors"
                  >
                    <span className="text-slate-500 dark:text-slate-400 block">Liquid Cash Reserve</span>
                    <span className="text-base font-heading font-bold text-slate-900 dark:text-white mt-0.5 block">
                      {formatMoney(liquidSavings, currency)}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {essentialRunwayMonths.toFixed(1)} mo essential cover
                    </span>
                  </button>
                </div>

                {/* Top Stock Holdings Snapshot */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
                      Stock &amp; ETF Holdings ({stockHoldingsSummary.count})
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate?.('investments')}
                      className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      {stockHoldingsSummary.count > 0 ? 'Manage / Import CSV' : '+ Import Stocks CSV'}
                    </button>
                  </div>
                  {stockHoldingsSummary.topHoldings.length > 0 ? (
                    <div className="grid grid-cols-2 gap-2">
                      {stockHoldingsSummary.topHoldings.map(({ holding, valuePortfolio }) => {
                        const pct = holding.dayChangePercent ?? 0;
                        return (
                          <div
                            key={holding.id}
                            className="px-3 py-2 rounded-xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 flex items-center justify-between gap-2 text-xs tabular-nums"
                          >
                            <div className="min-w-0">
                              <span className="font-mono font-bold text-slate-900 dark:text-white block truncate">
                                {holding.symbol}
                              </span>
                              <span
                                className={`text-[10px] font-semibold ${
                                  pct >= 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                {pct >= 0 ? '+' : ''}
                                {pct.toFixed(2)}%
                              </span>
                            </div>
                            <span className="font-bold text-slate-900 dark:text-white shrink-0">
                              {formatMoney(valuePortfolio, currency)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                      No individual tickers linked yet — import your brokerage CSV in Investments for live daily tracking.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: LIABILITIES RANKED BY APR & INTEREST COST */}
            {balanceSheetTab === 'liabilities' && (
              <div className="space-y-2.5">
                {rankedLiabilities.length > 0 ? (
                  <>
                    <div className="max-h-60 overflow-y-auto space-y-2 pr-0.5">
                      {rankedLiabilities.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onNavigate?.(item.page)}
                          className="w-full p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:border-rose-300 dark:hover:border-rose-800 flex items-center justify-between gap-3 text-left transition-colors tabular-nums"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {item.name}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  item.apr >= 15
                                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                                    : item.apr >= 7
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                {item.apr.toFixed(2)}% APR
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {item.category} · Interest cost: {formatMoney(item.monthlyInterest, currency)}/mo
                            </p>
                          </div>
                          <span className="text-sm font-heading font-bold text-slate-900 dark:text-white shrink-0">
                            {formatMoney(item.balance, currency)}
                          </span>
                        </button>
                      ))}
                    </div>
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs tabular-nums">
                      <span className="text-slate-500 dark:text-slate-400">
                        Total Monthly Interest Burn
                      </span>
                      <span className="font-bold text-rose-600 dark:text-rose-400">
                        -{formatMoney(totalMonthlyInterestBurn, currency)}/mo ({formatMoney(totalMonthlyInterestBurn * 12, currency)}/yr)
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 text-center py-8 font-semibold">
                    Debt-free balance sheet — zero active liabilities!
                  </p>
                )}
              </div>
            )}

            {/* TAB 3: HOME CARRYING P&L (PRIMARY + RENTAL OFFSET) */}
            {balanceSheetTab === 'housing' && (
              <div className="space-y-3 text-xs tabular-nums">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/25 border border-indigo-100 dark:border-indigo-900/50">
                    <span className="text-slate-600 dark:text-slate-300 font-medium block">
                      Mortgage P&amp;I Outflow
                    </span>
                    <span className="text-base font-heading font-bold text-slate-900 dark:text-white mt-0.5 block">
                      {formatMoney(homeCarrying.mortgagePI, currency)}/mo
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Int {formatMoney(homeCarrying.interestCostMonthly, currency)} · Prin +{formatMoney(homeCarrying.principalBuiltMonthly, currency)}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/25 border border-amber-100 dark:border-amber-900/50">
                    <span className="text-slate-600 dark:text-slate-300 font-medium block">
                      Tax, Insurance &amp; HOA
                    </span>
                    <span className="text-base font-heading font-bold text-slate-900 dark:text-white mt-0.5 block">
                      {formatMoney(homeCarrying.otherHomeExpensesMonthly, currency)}/mo
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Tax {formatMoney(homeCarrying.propertyTaxMonthly, currency)} · Ins/HOA {formatMoney(homeCarrying.insuranceMonthly + homeCarrying.hoaMonthly, currency)}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-100 dark:border-emerald-900/50">
                    <span className="text-slate-600 dark:text-slate-300 font-medium block">
                      Rental Income Offset
                    </span>
                    <span className="text-base font-heading font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 block">
                      +{formatMoney(homeCarrying.rentalIncomeMonthly, currency)}/mo
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {homeCarrying.rentalStreams.length} stream{homeCarrying.rentalStreams.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F4F6F9] dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                    <span className="text-slate-600 dark:text-slate-300 font-medium block">
                      Net Carrying Cost
                    </span>
                    <span className="text-base font-heading font-bold text-slate-900 dark:text-white mt-0.5 block">
                      {homeCarrying.netCarryingCostMonthly <= 0 ? '+' : ''}
                      {formatMoney(Math.abs(homeCarrying.netCarryingCostMonthly), currency)}/mo
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      After equity: {formatMoney(homeCarrying.economicCostMonthly, currency)}/mo
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-slate-600 dark:text-slate-300">
                    Primary ({homeCarrying.primary.count}): <strong>{formatMoney(homeCarrying.primary.grossCostMonthly, currency)}/mo</strong>
                  </span>
                  <span
                    className={`font-bold ${
                      homeCarrying.rental.netCashFlowMonthly >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    Rental Net: {homeCarrying.rental.netCashFlowMonthly >= 0 ? '+' : ''}
                    {formatMoney(homeCarrying.rental.netCashFlowMonthly, currency)}/mo
                  </span>
                </div>
              </div>
            )}
          </div>
        </Card>

        {/* Right: Monthly Cash-Flow Structure (50/30/20) & Budget Guardrails */}
        <Card
          title="Monthly Cash-Flow Allocation & Budget Watch"
          subtitle={`${formatMonthKeyLabel(selectedMonthKey)} · Share of ${formatMoney(monthlyIncome, currency)} ${preferences.useNetIncome ? 'net' : 'gross'} income`}
          className="lg:col-span-6"
          headerAction={
            <button
              type="button"
              onClick={() => onNavigate?.('budget')}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
            >
              Manage Budget <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          }
        >
          <div className="space-y-4">
            {/* 50 / 30 / 20 Needs vs Wants vs Savings Benchmark Bar */}
            <div className="p-3.5 rounded-2xl bg-[#F4F6F9] dark:bg-slate-800/60 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Needs <strong>{essentialPct.toFixed(0)}%</strong>{' '}
                  <span className="text-[10px] text-slate-400">(50%)</span>
                </span>
                <span className="font-semibold text-amber-700 dark:text-amber-300">
                  Wants <strong>{discretionaryPct.toFixed(0)}%</strong>{' '}
                  <span className="text-[10px] text-slate-400">(30%)</span>
                </span>
                <span
                  className={`font-semibold ${
                    cashFlow.isDeficit
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {cashFlow.isDeficit
                    ? `Deficit -${((cashFlow.monthlyDeficitAmount / incomeBase) * 100).toFixed(0)}%`
                    : `Saved ${savedPct.toFixed(0)}%`}{' '}
                  <span className="text-[10px] text-slate-400">(20%)</span>
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
                <div
                  className="h-full bg-indigo-600"
                  style={{ width: `${Math.min(100, essentialPct)}%` }}
                  title={`Essential Needs: ${formatMoney(cashFlow.essentialMonthly, currency)}`}
                />
                <div
                  className="h-full bg-amber-500"
                  style={{ width: `${Math.min(100 - Math.min(100, essentialPct), discretionaryPct)}%` }}
                  title={`Discretionary Wants: ${formatMoney(cashFlow.discretionaryMonthly, currency)}`}
                />
                {savedPct > 0 && (
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: `${Math.max(0, 100 - essentialPct - discretionaryPct)}%` }}
                    title={`Monthly Surplus: ${formatMoney(monthlySurplus, currency)}`}
                  />
                )}
              </div>
            </div>

            {/* 4 Outflow Pillars */}
            <div className="grid grid-cols-2 gap-2.5">
              {outflowPillars.map((pillar) => (
                <button
                  key={pillar.label}
                  type="button"
                  onClick={() => onNavigate?.(pillar.page)}
                  className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 text-left transition-colors tabular-nums"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate flex items-center gap-1.5">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${pillar.dotColor}`} />
                      {pillar.label}
                    </span>
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      {pillar.pctOfIncome.toFixed(0)}%
                    </span>
                  </div>
                  <p className="text-base font-heading font-bold text-slate-900 dark:text-white mt-1">
                    {formatMoney(pillar.amount, currency)}
                    <span className="text-[11px] font-normal text-slate-400">/mo</span>
                  </p>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 mt-2 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${pillar.barColor}`}
                      style={{ width: `${Math.min(100, pillar.pctOfIncome)}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>

            {/* Top Budget Guardrails Watchlist */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  Category Budget Guardrails
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {overBudgetItems.length > 0 ? (
                    <span className="text-rose-600 dark:text-rose-400 font-semibold">
                      {overBudgetItems.length} over limit
                    </span>
                  ) : (
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> All within limits
                    </span>
                  )}
                </span>
              </div>
              {budgetVariances.slice(0, 3).map((b) => (
                <div key={b.category} className="space-y-1 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{b.category}</span>
                    <span
                      className={`font-semibold ${
                        b.isOver
                          ? 'text-rose-600 dark:text-rose-400'
                          : b.pct >= 85
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {formatMoney(b.spent, currency)} / {formatMoney(b.limit, currency)} ({b.pct.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        b.isOver ? 'bg-rose-500' : b.pct >= 85 ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.min(100, b.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {/* ZONE 6: 30-Day Cash Commitments & Household Goal Velocity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card
          title="30-Day Liquidity & Renewal Calendar"
          subtitle="Near-term recurring bill obligations & upcoming mortgage maturities"
          className="lg:col-span-6"
          headerAction={
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 tabular-nums">
                30d Due: {formatMoney(upcoming30dCashNeeded, currency)}
              </span>
              <button
                type="button"
                onClick={() => onNavigate?.('budget')}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                All Bills
              </button>
            </div>
          }
        >
          <div className="space-y-2.5">
            {upcomingRenewals
              .filter((r) => r.daysToRenewal <= 365)
              .map((ren) => (
                <button
                  key={`ren-${ren.mortgage.id}`}
                  type="button"
                  onClick={() => onNavigate?.('mortgage')}
                  className="w-full p-3 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-900/60 flex items-center justify-between gap-3 text-left hover:bg-indigo-100/70 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {ren.mortgage.name} Renewal
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {ren.renewalLabel} · Est. bal {formatMoney(ren.balanceAtRenewal, currency)}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shrink-0 tabular-nums">
                    {ren.daysToRenewal <= 0 ? 'Due' : `In ${ren.monthsToRenewal} mo`}
                  </span>
                </button>
              ))}

            {allUpcomingBills.slice(0, 5).map((item) => (
              <div
                key={item.bill.id}
                className="p-3 rounded-2xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                    <CalendarClock className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {item.bill.name}
                      </p>
                      <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400">
                        {item.bill.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Due {item.nextDueLabel} (Day {item.dueDay})
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {formatMoney(parseFloat(item.bill.amount) || 0, currency)}
                  </p>
                  <p
                    className={`text-[10px] font-semibold ${
                      item.daysUntilDue <= 5
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {item.daysUntilDue === 0
                      ? 'Due today'
                      : item.daysUntilDue === 1
                      ? 'Tomorrow'
                      : `In ${item.daysUntilDue} days`}
                  </p>
                </div>
              </div>
            ))}

            {allUpcomingBills.length === 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                No recurring bills scheduled yet. Add bills with due days in Budget &amp; Bills.
              </p>
            )}
          </div>
        </Card>

        {/* Right: Household Financial Goals with Gap & Completion Velocity */}
        <Card
          title="Household Financial Goals & Velocity"
          subtitle="Milestones linked to live savings/investments with estimated time-to-target"
          className="lg:col-span-6"
          headerAction={
            <button
              type="button"
              onClick={() => {
                setEditingGoalId(null);
                setNewGoal({
                  name: '',
                  target: '',
                  current: '',
                  color: '#4F46E5',
                  linkedType: 'custom',
                });
                setShowAddGoal(true);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white hover:opacity-95 transition-opacity"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Add Goal
            </button>
          }
        >
          <div className="space-y-3.5">
            {goals.map((goal) => {
              const currentAmount =
                goal.linkedType === 'savings'
                  ? liquidSavings
                  : goal.linkedType === 'investments'
                  ? investedAssets
                  : parseFloat(goal.current) || 0;
              const targetAmount = Math.max(1, parseFloat(goal.target) || 1);
              const remaining = Math.max(0, targetAmount - currentAmount);
              const progress = Math.min(100, (currentAmount / targetAmount) * 100);
              const perGoalMonthlyPace = monthlySurplus > 0 ? monthlySurplus / Math.max(1, goals.length) : 0;
              const estMonths =
                remaining <= 0
                  ? 0
                  : perGoalMonthlyPace > 0
                  ? Math.ceil(remaining / perGoalMonthlyPace)
                  : null;

              return (
                <div
                  key={goal.id}
                  className="p-3.5 rounded-2xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Target className="w-4 h-4 shrink-0" style={{ color: goal.color }} aria-hidden="true" />
                      <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {goal.name}
                      </span>
                      {goal.linkedType && goal.linkedType !== 'custom' && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0">
                          Auto-{goal.linkedType}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGoalId(goal.id);
                          setNewGoal({
                            name: goal.name,
                            target: goal.target,
                            current: currentAmount.toString(),
                            color: goal.color,
                            linkedType: goal.linkedType || 'custom',
                          });
                          setShowAddGoal(true);
                        }}
                        className="p-1 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 rounded transition-colors"
                        aria-label={`Edit ${goal.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeGoal(goal.id)}
                        className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors"
                        aria-label={`Remove ${goal.name}`}
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <span className="text-xs font-bold tabular-nums text-slate-900 dark:text-white shrink-0">
                      {progress.toFixed(0)}%
                    </span>
                  </div>
                  <div className="w-full bg-white dark:bg-slate-900 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${progress}%`, backgroundColor: goal.color }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>
                      {formatMoney(currentAmount, currency)} of {formatMoney(targetAmount, currency)}
                    </span>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {remaining <= 0
                        ? 'Goal achieved!'
                        : estMonths !== null && estMonths <= 240
                        ? `${formatMoney(remaining, currency)} left · ~${
                            estMonths >= 24 ? `${(estMonths / 12).toFixed(1)} yrs` : `${estMonths} mo`
                          } at current surplus`
                        : `${formatMoney(remaining, currency)} remaining`}
                    </span>
                  </div>
                </div>
              );
            })}
            {goals.length === 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                No financial goals yet. Click &ldquo;Add Goal&rdquo; to set a household target.
              </p>
            )}
          </div>
        </Card>
      </div>

      {/* Quick Log Expense Modal */}
      <Modal
        isOpen={showQuickExpense}
        onClose={() => setShowQuickExpense(false)}
        title="Quick Log Household Expense"
        subtitle="Immediately updates variable spending, budget guardrails & monthly cash flow"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowQuickExpense(false)}
              className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleQuickExpenseSubmit()}
              className="px-5 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-xl hover:bg-indigo-700 transition-colors"
            >
              Save Expense
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Merchant / Description *
            </label>
            <input
              type="text"
              autoFocus
              placeholder="e.g., Costco Wholesale, Shell Gas, Shoppers Drug Mart"
              value={quickTx.description}
              onChange={(e) => {
                const desc = e.target.value;
                const inferred = categorizeStatementDescription(desc);
                setQuickTx((prev) => ({
                  ...prev,
                  description: desc,
                  category:
                    !prev.categoryTouched && desc.trim().length >= 3 ? inferred : prev.category,
                }));
              }}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Amount ({currency}) *
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder="85.50"
                value={quickTx.amount}
                onChange={(e) => setQuickTx({ ...quickTx, amount: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Category
              </label>
              <select
                value={quickTx.category}
                onChange={(e) =>
                  setQuickTx({ ...quickTx, category: e.target.value, categoryTouched: true })
                }
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Date
              </label>
              <input
                type="date"
                value={quickTx.date}
                onChange={(e) => setQuickTx({ ...quickTx, date: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              />
            </div>
          </div>
        </div>
      </Modal>

      {/* Add / Edit Goal Modal (preserves linkedType & color selection) */}
      <Modal
        isOpen={showAddGoal}
        onClose={() => {
          setShowAddGoal(false);
          setEditingGoalId(null);
        }}
        title={editingGoalId ? 'Edit Household Goal' : 'Add Household Goal'}
        subtitle="Link automatically to live savings/investments or track a custom amount"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setShowAddGoal(false);
                setEditingGoalId(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!newGoal.name || !newGoal.target) return;
                const payload = {
                  name: newGoal.name,
                  target: String(Math.max(1, parseFloat(newGoal.target) || 1)),
                  current: String(Math.max(0, parseFloat(newGoal.current) || 0)),
                  color: newGoal.color,
                  linkedType: newGoal.linkedType,
                };
                if (editingGoalId) {
                  await updateGoal(editingGoalId, payload);
                } else {
                  await addGoal(payload);
                }
                setEditingGoalId(null);
                setShowAddGoal(false);
              }}
              className="px-5 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-xl hover:bg-indigo-700 transition-colors"
            >
              {editingGoalId ? 'Save Changes' : 'Save Goal'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Goal Name
            </label>
            <input
              type="text"
              placeholder="e.g., Emergency Reserve or Kids RESP"
              value={newGoal.name}
              onChange={(e) => setNewGoal({ ...newGoal, name: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Progress Source
            </label>
            <select
              value={newGoal.linkedType}
              onChange={(e) =>
                setNewGoal({
                  ...newGoal,
                  linkedType: e.target.value as 'savings' | 'investments' | 'custom',
                })
              }
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            >
              <option value="custom">Custom Manual Amount</option>
              <option value="savings">Auto-Linked to Liquid Savings ({formatMoney(liquidSavings, currency)})</option>
              <option value="investments">Auto-Linked to Investments ({formatMoney(investedAssets, currency)})</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Current Saved
              </label>
              <input
                type="number"
                min={0}
                disabled={newGoal.linkedType !== 'custom'}
                value={
                  newGoal.linkedType === 'savings'
                    ? liquidSavings
                    : newGoal.linkedType === 'investments'
                    ? investedAssets
                    : newGoal.current
                }
                onChange={(e) => setNewGoal({ ...newGoal, current: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-60 rounded-xl outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Target Amount
              </label>
              <input
                type="number"
                min={1}
                placeholder="50000"
                value={newGoal.target}
                onChange={(e) => setNewGoal({ ...newGoal, target: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Accent Color
            </label>
            <div className="flex items-center gap-2">
              {['#4F46E5', '#10B981', '#0EA5E9', '#F59E0B', '#EC4899'].map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setNewGoal({ ...newGoal, color: swatch })}
                  aria-label={`Select color ${swatch}`}
                  className={`w-7 h-7 rounded-full transition-transform ${
                    newGoal.color === swatch
                      ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default Dashboard;
