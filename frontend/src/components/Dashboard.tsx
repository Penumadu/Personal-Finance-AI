import React, { useState, useMemo } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  ArrowUpRight,
  ShieldCheck,
  Plus,
  X,
  Pencil,
  FileText,
  Building2,
  CalendarClock,
  Sparkles,
  PieChart as PieChartIcon,
  Check,
  CheckCircle2,
  Receipt,
  Landmark,
  RotateCcw,
  Home,
  CreditCard,
  ShoppingBag,
  PiggyBank,
  Repeat,
  Wallet,
  GripVertical,
} from 'lucide-react';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import { InfoTooltip } from './ui/InfoTooltip';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { useConfirm } from '../context/ConfirmContext';
import { useCardOrder } from '../lib/useCardOrder';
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

type FunnelMode = 'cashflow' | 'balancesheet';
type ChannelViewMode = 'outflows' | 'assets' | 'liabilities';
type TrackerStatus = 'on_track' | 'at_risk' | 'off_track';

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

interface GoalTrackerItem {
  id: string;
  title: string;
  currentValue: number;
  targetValue: number;
  currentLabel: string;
  targetLabel: string;
  progressPct: number;
  status: TrackerStatus;
  accentColor: string;
  isUserGoal?: boolean;
  rawGoalId?: string;
  onClick?: () => void;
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

/** Subtle AI Note + Sparkle micro-icon matching Outcrowd's card header action */
const NoteSparkleIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M4.5 3.5h8a2 2 0 0 1 2 2v5.5a2 2 0 0 1-2 2H8l-3.5 2.5V5.5a2 2 0 0 1 2-2Z" />
    <path d="M7 7h5M7 9.8h3" />
    <path d="M15.8 12.2l.5 1.4 1.4.5-1.4.5-.5 1.4-.5-1.4-1.4-.5 1.4-.5.5-1.4Z" />
  </svg>
);

const DASHBOARD_FUNNEL_COLORS = [
  { bar: 'bg-[#6366F1]', badge: 'text-[#4F46E5] dark:text-indigo-300' },
  { bar: 'bg-[#0EA5E9]', badge: 'text-[#0284C7] dark:text-sky-300' },
  { bar: 'bg-[#10B981]', badge: 'text-[#059669] dark:text-emerald-300' },
  { bar: 'bg-[#F59E0B]', badge: 'text-[#D97706] dark:text-amber-300' },
];

const DASHBOARD_CHANNEL_PALETTE = [
  '#7C4DFF',
  '#1D9BF0',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#06B6D4',
];

const DEFAULT_DASHBOARD_WIDGETS = [
  'wealth-trend',
  'funnel',
  'kpi-strip',
  'goals',
  'channels',
  'priority-brief',
] as const;

type DashboardWidgetId = (typeof DEFAULT_DASHBOARD_WIDGETS)[number];

const extractFirstName = (raw?: string | null): string | null => {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const token = cleaned.split(/[\s._-]+/).find(Boolean);
  if (!token) return null;
  return token.charAt(0).toUpperCase() + token.slice(1);
};

const Dashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const confirm = useConfirm();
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
    netWorthSnapshots,
    saveNetWorthSnapshot,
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

  const [snapshotSavedMsg, setSnapshotSavedMsg] = useState<string | null>(null);
  const allExpenseCategories = useMemo(
    () => Array.from(new Set([...EXPENSE_CATEGORIES, ...budgets.map((b) => b.category)])),
    [budgets]
  );

  const currency = preferences.currency;
  const currentMonthKey = getYearMonthKey();

  const firstName = useMemo(() => {
    const customFullName =
      preferences.fullName?.trim() && preferences.fullName.trim() !== 'Srini Finance'
        ? preferences.fullName.trim()
        : null;

    if (user?.isAnonymous) {
      return extractFirstName(preferences.fullName || user.displayName);
    }

    return extractFirstName(
      customFullName || user?.displayName || user?.email?.split('@')[0]
    );
  }, [user, preferences.fullName]);

  const snapshotHeading = firstName
    ? `${firstName}${firstName.toLowerCase().endsWith('s') ? "'" : "'s"} Financial Snapshot`
    : 'Your Financial Snapshot';

  const defaultWidgetList = useMemo<DashboardWidgetId[]>(
    () => [...DEFAULT_DASHBOARD_WIDGETS],
    []
  );
  const {
    orderedItems: orderedWidgets,
    isCustomOrder: isLayoutCustom,
    resetOrder: resetDashboardLayout,
    getDragProps: getWidgetDragProps,
    getDragClassName: getWidgetDragClassName,
  } = useCardOrder('dashboard_widgets', defaultWidgetList, (id) => id, user?.uid);

  const widgetOrderIndex = useMemo(() => {
    const map: Record<string, number> = {};
    orderedWidgets.forEach((id, idx) => {
      map[id] = idx;
    });
    return map;
  }, [orderedWidgets]);

  // Interactive Bento Widget States
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(currentMonthKey);
  const [showExpectedSeries, setShowExpectedSeries] = useState<boolean>(true);
  const [showBaselineSeries, setShowBaselineSeries] = useState<boolean>(true);
  const [funnelMode, setFunnelMode] = useState<FunnelMode>('cashflow');
  const [channelMode, setChannelMode] = useState<ChannelViewMode>('outflows');
  const [hoveredChannelIdx, setHoveredChannelIdx] = useState<number | null>(null);
  const [trackerFilter, setTrackerFilter] = useState<'all' | TrackerStatus>('all');
  const [showAllTrackers, setShowAllTrackers] = useState<boolean>(false);
  const [openInsightCard, setOpenInsightCard] = useState<Record<string, boolean>>({});

  // Goal Modal State
  const [showAddGoal, setShowAddGoal] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [newGoal, setNewGoal] = useState<{
    name: string;
    target: string;
    current: string;
    color: string;
    linkedType: 'savings' | 'investments' | 'custom';
  }>({ name: '', target: '', current: '', color: '#1D9BF0', linkedType: 'custom' });

  // Quick Log Expense Modal State
  const [showQuickExpense, setShowQuickExpense] = useState(false);
  const [quickTx, setQuickTx] = useState({
    description: '',
    amount: '',
    category: 'Food',
    categoryTouched: false,
    date: new Date().toISOString().split('T')[0],
  });

  const toggleCardInsight = (key: string) => {
    setOpenInsightCard((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const rateOptions = useMemo(
    () => ({ bocRates: canadaRates, rateShockBps }),
    [canadaRates, rateShockBps]
  );

  // Available months from transaction history + current month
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

  // Live amortized mortgage snapshots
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

  // Live Stock & ETF Holdings Pulse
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
    return { count: flat.length, totalValue, dayMove, dayMovePct };
  }, [investments, currency]);

  const weightedPortfolioReturn = useMemo(() => {
    if (totalInvestmentsValue <= 0) return 0;
    return (
      investments.reduce(
        (s, inv) => s + (parseFloat(inv.value) || 0) * (parseFloat(inv.return_rate) || 0),
        0
      ) / totalInvestmentsValue
    );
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

  // Core Balance Sheet: Liabilities & APR Cost
  const totalCreditBalance = creditCards.reduce((sum, cc) => sum + (parseFloat(cc.balance) || 0), 0);
  const totalCreditLimit = creditCards.reduce((sum, cc) => sum + (parseFloat(cc.credit_limit) || 0), 0);
  const totalLoansBalance = debts.reduce((sum, d) => sum + (parseFloat(d.balance) || 0), 0);
  const nonMortgageDebt = totalCreditBalance + totalLoansBalance;

  const totalAssets = totalInvestmentsValue + totalPropertyValue;
  const totalDebts = nonMortgageDebt + totalLiveMortgageBalance;
  const netWorth = totalAssets - totalDebts;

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
    return rankedLiabilities.reduce((s, item) => s + item.balance * item.apr, 0) / totalDebts;
  }, [rankedLiabilities, totalDebts]);

  const highestAprDebt = rankedLiabilities[0] || null;
  const highCostDebts = rankedLiabilities.filter((d) => d.category !== 'Mortgage' && d.apr >= 7.5);
  const annualHighCostInterest = highCostDebts.reduce((s, d) => s + d.monthlyInterest * 12, 0);

  // Family Cash Flow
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

  // Institutional Solvency Ratios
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

  const totalMonthlyInterestBurn =
    homeCarrying.interestCostMonthly +
    rankedLiabilities
      .filter((l) => l.category !== 'Mortgage')
      .reduce((s, l) => s + l.monthlyInterest, 0);

  // Registered Room (respects contributedAmount cost basis when provided, plus FHSA)
  const registeredRoom = useMemo(() => {
    const getContrib = (i: typeof investments[number]) =>
      parseFloat(i.contributedAmount || i.value) || 0;
    const tfsaUsed = investments
      .filter((i) => i.type === 'tfsa')
      .reduce((s, i) => s + getContrib(i), 0);
    const rrspUsed = investments
      .filter((i) => i.type === 'rrsp')
      .reduce((s, i) => s + getContrib(i), 0);
    const fhsaUsed = investments
      .filter((i) => i.type === 'fhsa')
      .reduce((s, i) => s + getContrib(i), 0);
    const tfsaLimit = parseFloat(preferences.registeredLimits?.tfsaRoom || '95000') || 95000;
    const defaultRrsp = Math.min(32490, Math.round(grossMonthlyIncome * 12 * 0.18));
    const rrspLimit =
      parseFloat(preferences.registeredLimits?.rrspRoom || String(Math.max(defaultRrsp, 1))) ||
      defaultRrsp;
    const fhsaLimit = parseFloat(preferences.registeredLimits?.fhsaRoom || '40000') || 40000;
    return {
      tfsaUsed,
      tfsaLimit,
      tfsaRemaining: Math.max(0, tfsaLimit - tfsaUsed),
      rrspUsed,
      rrspLimit,
      rrspRemaining: Math.max(0, rrspLimit - rrspUsed),
      fhsaUsed,
      fhsaLimit,
      fhsaRemaining: Math.max(0, fhsaLimit - fhsaUsed),
    };
  }, [investments, preferences.registeredLimits, grossMonthlyIncome]);

  // Budget Guardrail Variances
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

  // WIDGET 1 DATA: 12-Month Stepped Wealth Trajectory (Blue Expected vs Purple Conservative Baseline)
  const baseProjection = useMemo(
    () =>
      buildTwelveMonthProjection(
        netWorth,
        cashFlow.monthlyNetCashFlow,
        mortgages,
        rateOptions,
        new Date(),
        debts,
        creditCards
      ),
    [netWorth, cashFlow.monthlyNetCashFlow, mortgages, rateOptions, debts, creditCards]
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
        baseline: pt.netWorth,
        expected: pt.netWorth + compoundGain,
        investmentGain: compoundGain,
      };
    });
  }, [baseProjection, weightedInvestedOnlyReturn, investedAssets]);

  const finalPoint = enrichedProjection[enrichedProjection.length - 1];
  const projected12MoDelta =
    enrichedProjection.length > 1
      ? (showExpectedSeries ? finalPoint.expected : finalPoint.baseline) -
        enrichedProjection[0].baseline
      : 0;

  // WIDGET 2 DATA: 4-Stage Funnel Conversion Breakdown (Outcrowd Hatched Vermilion Funnel)
  const funnelStages = useMemo(() => {
    if (funnelMode === 'balancesheet') {
      const base = Math.max(1, totalAssets);
      const afterMortgages = Math.max(0, totalAssets - totalLiveMortgageBalance);
      const afterLoans = Math.max(0, afterMortgages - totalLoansBalance);
      const finalNetWorth = netWorth;

      const mortDrop = (totalLiveMortgageBalance / base) * 100;
      const loanDrop = afterMortgages > 0 ? (totalLoansBalance / afterMortgages) * 100 : 0;
      const ccDrop = afterLoans > 0 ? (totalCreditBalance / afterLoans) * 100 : 0;

      return [
        {
          id: 'assets',
          label: 'Total Assets',
          amount: totalAssets,
          heightPct: 100,
          dropPct: null as number | null,
          isBaseline: true,
          isNegative: false,
        },
        {
          id: 'post-mort',
          label: 'After Mortgages',
          amount: afterMortgages,
          heightPct: Math.max(24, Math.min(88, (afterMortgages / base) * 100)),
          dropPct: mortDrop,
          isBaseline: false,
          isNegative: false,
        },
        {
          id: 'post-loans',
          label: 'After Loans/LOC',
          amount: afterLoans,
          heightPct: Math.max(20, Math.min(76, (afterLoans / base) * 100)),
          dropPct: loanDrop,
          isBaseline: false,
          isNegative: false,
        },
        {
          id: 'net-worth',
          label: 'Net Worth',
          amount: finalNetWorth,
          heightPct: Math.max(18, Math.min(68, (Math.max(0, finalNetWorth) / base) * 100)),
          dropPct: ccDrop,
          isBaseline: false,
          isNegative: finalNetWorth < 0,
        },
      ];
    }

    // Default: Monthly Income -> After-Tax -> Post-Housing & Debt -> Net Retained Surplus
    const gross = Math.max(1, cashFlow.grossMonthlyIncome);
    const netPay = Math.max(0, cashFlow.netMonthlyIncome);
    const fixedDebtAndHousing = cashFlow.housingMonthly + cashFlow.debtPaymentsMonthly;
    const afterFixed = netPay - fixedDebtAndHousing;
    const livingBillsAndSpend = cashFlow.recurringBillsMonthly + cashFlow.variableSpendingMonthly;
    const retained = cashFlow.monthlyNetCashFlow;

    const taxDropPct = (cashFlow.estimatedMonthlyTax / gross) * 100;
    const fixedDropPct = netPay > 0 ? (fixedDebtAndHousing / netPay) * 100 : 0;
    const livingDropPct =
      Math.max(1, Math.abs(afterFixed)) > 0
        ? (livingBillsAndSpend / Math.max(1, netPay)) * 100
        : 0;

    return [
      {
        id: 'gross',
        label: 'Gross Income',
        amount: cashFlow.grossMonthlyIncome,
        heightPct: 100,
        dropPct: null as number | null,
        isBaseline: true,
        isNegative: false,
      },
      {
        id: 'net-pay',
        label: 'After-Tax Pay',
        amount: netPay,
        heightPct: Math.max(46, Math.min(86, (netPay / gross) * 100)),
        dropPct: taxDropPct,
        isBaseline: false,
        isNegative: false,
      },
      {
        id: 'post-housing',
        label: 'Post-Housing & Debt',
        amount: afterFixed,
        heightPct: Math.max(30, Math.min(68, (Math.max(0, afterFixed) / gross) * 100)),
        dropPct: Math.min(99.9, fixedDropPct),
        isBaseline: false,
        isNegative: afterFixed < 0,
      },
      {
        id: 'retained',
        label: retained >= 0 ? 'Net Retained' : 'Monthly Deficit',
        amount: retained,
        heightPct:
          retained > 0
            ? Math.max(20, Math.min(52, (retained / gross) * 100))
            : 22,
        dropPct: Math.min(99.9, livingDropPct),
        isBaseline: false,
        isNegative: retained < 0,
      },
    ];
  }, [
    funnelMode,
    totalAssets,
    totalLiveMortgageBalance,
    totalLoansBalance,
    totalCreditBalance,
    netWorth,
    cashFlow,
  ]);

  // WIDGET 3 DATA: Goal & Solvency Folder Tracking (On Track / At Risk / Off Track + Blue Dot Sliders)
  const allTrackers = useMemo<GoalTrackerItem[]>(() => {
    const items: GoalTrackerItem[] = [];

    // 1. User Household Financial Goals
    goals.forEach((g) => {
      const currentAmount =
        g.linkedType === 'savings'
          ? liquidSavings
          : g.linkedType === 'investments'
          ? investedAssets
          : parseFloat(g.current) || 0;
      const targetAmount = Math.max(1, parseFloat(g.target) || 1);
      const pct = Math.min(100, (currentAmount / targetAmount) * 100);
      const status: TrackerStatus =
        pct >= 60 ? 'on_track' : pct >= 25 ? 'at_risk' : 'off_track';

      items.push({
        id: `goal-${g.id}`,
        rawGoalId: g.id,
        isUserGoal: true,
        title: `${g.name} — Goal Target`,
        currentValue: currentAmount,
        targetValue: targetAmount,
        currentLabel: formatMoney(currentAmount, currency),
        targetLabel: formatMoney(targetAmount, currency),
        progressPct: pct,
        status,
        accentColor: g.color || '#1D9BF0',
      });
    });

    // 2. Institutional Underwriting & Reserve Targets
    items.push({
      id: 'ratio-tds',
      title: 'TDS Debt Service — Lender Cap',
      currentValue: tdsRatio,
      targetValue: 40,
      currentLabel: `${tdsRatio.toFixed(1)}%`,
      targetLabel: '40.0% max',
      progressPct: Math.min(100, (tdsRatio / 44) * 100),
      status: tdsRatio <= 36 ? 'on_track' : tdsRatio <= 42 ? 'at_risk' : 'off_track',
      accentColor: '#4F46E5',
      onClick: () => onNavigate?.('debt'),
    });

    items.push({
      id: 'ratio-emergency',
      title: 'Emergency Liquidity — Reserve Goal',
      currentValue: essentialRunwayMonths,
      targetValue: 6,
      currentLabel: `${essentialRunwayMonths.toFixed(1)} mo`,
      targetLabel: '6.0 mo',
      progressPct: Math.min(100, (essentialRunwayMonths / 6) * 100),
      status:
        essentialRunwayMonths >= 4.5
          ? 'on_track'
          : essentialRunwayMonths >= 2
          ? 'at_risk'
          : 'off_track',
      accentColor: '#10B981',
      onClick: () => onNavigate?.('investments'),
    });

    items.push({
      id: 'ratio-utilization',
      title: 'Credit Utilization — Score Guardrail',
      currentValue: creditUtilization,
      targetValue: 30,
      currentLabel: `${creditUtilization.toFixed(1)}%`,
      targetLabel: '30.0% cap',
      progressPct: Math.min(100, (creditUtilization / 50) * 100),
      status:
        creditUtilization <= 20
          ? 'on_track'
          : creditUtilization <= 35
          ? 'at_risk'
          : 'off_track',
      accentColor: '#F59E0B',
      onClick: () => onNavigate?.('credit-card'),
    });

    items.push({
      id: 'ratio-tfsa',
      title: 'TFSA Tax-Shelter — Contribution Room',
      currentValue: registeredRoom.tfsaUsed,
      targetValue: registeredRoom.tfsaLimit,
      currentLabel: formatMoney(registeredRoom.tfsaUsed, currency),
      targetLabel: formatMoney(registeredRoom.tfsaLimit, currency),
      progressPct: Math.min(
        100,
        (registeredRoom.tfsaUsed / Math.max(1, registeredRoom.tfsaLimit)) * 100
      ),
      status:
        registeredRoom.tfsaUsed / Math.max(1, registeredRoom.tfsaLimit) >= 0.45
          ? 'on_track'
          : 'at_risk',
      accentColor: '#10B981',
      onClick: () => onNavigate?.('investments'),
    });

    // 3. Top Budget Category Guardrails
    budgetVariances.slice(0, 3).forEach((b) => {
      items.push({
        id: `budget-${b.category}`,
        title: `${b.category} — Monthly Budget`,
        currentValue: b.spent,
        targetValue: b.limit,
        currentLabel: formatMoney(b.spent, currency),
        targetLabel: formatMoney(b.limit, currency),
        progressPct: Math.min(100, b.pct),
        status: b.isOver ? 'off_track' : b.pct >= 82 ? 'at_risk' : 'on_track',
        accentColor: b.isOver ? '#FF4A22' : '#1D9BF0',
        onClick: () => onNavigate?.('budget'),
      });
    });

    return items;
  }, [
    goals,
    liquidSavings,
    investedAssets,
    currency,
    tdsRatio,
    essentialRunwayMonths,
    creditUtilization,
    registeredRoom,
    budgetVariances,
    onNavigate,
  ]);

  const folderDistribution = useMemo(() => {
    const total = Math.max(1, allTrackers.length);
    const onCount = allTrackers.filter((t) => t.status === 'on_track').length;
    const riskCount = allTrackers.filter((t) => t.status === 'at_risk').length;
    const offCount = allTrackers.filter((t) => t.status === 'off_track').length;

    const onPct = Math.round((onCount / total) * 100);
    const riskPct = Math.round((riskCount / total) * 100);
    const offPct = Math.max(0, 100 - onPct - riskPct);
    return { onPct, riskPct, offPct, onCount, riskCount, offCount };
  }, [allTrackers]);

  const visibleTrackers = useMemo(() => {
    const filtered =
      trackerFilter === 'all'
        ? allTrackers
        : allTrackers.filter((t) => t.status === trackerFilter);
    return showAllTrackers ? filtered : filtered.slice(0, 3);
  }, [allTrackers, trackerFilter, showAllTrackers]);

  // WIDGET 5 DATA: Horizontal "Allocation by Channel" Bars (Lavender + Striped Purple Winner + Black Badge)
  const channelBars = useMemo(() => {
    if (channelMode === 'assets') {
      const rows = [
        {
          id: 're',
          label: 'Real Estate',
          value: totalPropertyValue,
          icon: Home,
          iconTone: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/70 dark:text-indigo-300',
          badge: `${totalAssets > 0 ? ((totalPropertyValue / totalAssets) * 100).toFixed(1) : '0.0'}%`,
          page: 'mortgage' as Page,
        },
        {
          id: 'reg',
          label: 'TFSA / RRSP',
          value: registeredTotal,
          icon: ShieldCheck,
          iconTone: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/70 dark:text-emerald-300',
          badge: `${totalAssets > 0 ? ((registeredTotal / totalAssets) * 100).toFixed(1) : '0.0'}%`,
          page: 'investments' as Page,
        },
        {
          id: 'nonreg',
          label: 'Stocks & ETFs',
          value: nonRegAndOtherInvested,
          icon: PieChartIcon,
          iconTone: 'text-violet-600 bg-violet-50 dark:bg-violet-950/70 dark:text-violet-300',
          badge: `${totalAssets > 0 ? ((nonRegAndOtherInvested / totalAssets) * 100).toFixed(1) : '0.0'}%`,
          page: 'investments' as Page,
        },
        {
          id: 'cash',
          label: 'Liquid Cash',
          value: liquidSavings,
          icon: PiggyBank,
          iconTone: 'text-sky-600 bg-sky-50 dark:bg-sky-950/70 dark:text-sky-300',
          badge: `${totalAssets > 0 ? ((liquidSavings / totalAssets) * 100).toFixed(1) : '0.0'}%`,
          page: 'investments' as Page,
        },
      ];
      return rows;
    }

    if (channelMode === 'liabilities') {
      const topDebts = rankedLiabilities.slice(0, 5).map((d) => ({
        id: d.id,
        label: d.name,
        value: d.monthlyInterest,
        icon: d.category === 'Mortgage' ? Building2 : d.category === 'Credit Card' ? CreditCard : Wallet,
        iconTone:
          d.apr >= 15
            ? 'text-rose-600 bg-rose-50 dark:bg-rose-950/70 dark:text-rose-300'
            : 'text-amber-600 bg-amber-50 dark:bg-amber-950/70 dark:text-amber-300',
        badge: `${d.apr.toFixed(1)}% APR`,
        page: d.page,
      }));
      return topDebts;
    }

    // Default: Monthly Outflow & Savings Channels
    const base = Math.max(1, monthlyIncome, totalMonthlyOutflow);
    return [
      {
        id: 'ch-housing',
        label: 'Housing (PITI)',
        value: cashFlow.housingMonthly,
        icon: Home,
        iconTone: 'text-blue-600 bg-blue-50 dark:bg-blue-950/70 dark:text-blue-300',
        badge: `${((cashFlow.housingMonthly / base) * 100).toFixed(1)}%`,
        page: 'mortgage' as Page,
      },
      {
        id: 'ch-bills',
        label: 'Recurring Bills',
        value: cashFlow.recurringBillsMonthly,
        icon: Repeat,
        iconTone: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/70 dark:text-emerald-300',
        badge: `${((cashFlow.recurringBillsMonthly / base) * 100).toFixed(1)}%`,
        page: 'budget' as Page,
      },
      {
        id: 'ch-debt',
        label: 'Debt Minimums',
        value: cashFlow.debtPaymentsMonthly,
        icon: CreditCard,
        iconTone: 'text-rose-600 bg-rose-50 dark:bg-rose-950/70 dark:text-rose-300',
        badge: `${((cashFlow.debtPaymentsMonthly / base) * 100).toFixed(1)}%`,
        page: 'debt' as Page,
      },
      {
        id: 'ch-variable',
        label: 'Variable Spend',
        value: cashFlow.variableSpendingMonthly,
        icon: ShoppingBag,
        iconTone: 'text-amber-600 bg-amber-50 dark:bg-amber-950/70 dark:text-amber-300',
        badge: `${((cashFlow.variableSpendingMonthly / base) * 100).toFixed(1)}%`,
        page: 'budget' as Page,
      },
      {
        id: 'ch-saved',
        label: 'Net Retained',
        value: Math.max(0, monthlySurplus),
        icon: PiggyBank,
        iconTone: 'text-violet-600 bg-violet-50 dark:bg-violet-950/70 dark:text-violet-300',
        badge: `${monthlySurplus >= 0 ? '+' : ''}${savingsRate.toFixed(1)}%`,
        page: 'investments' as Page,
      },
    ];
  }, [
    channelMode,
    totalPropertyValue,
    registeredTotal,
    nonRegAndOtherInvested,
    liquidSavings,
    totalAssets,
    rankedLiabilities,
    monthlyIncome,
    totalMonthlyOutflow,
    cashFlow,
    monthlySurplus,
    savingsRate,
  ]);

  const maxChannelVal = useMemo(
    () => Math.max(1, ...channelBars.map((c) => c.value)),
    [channelBars]
  );

  const featuredChannelIdx = useMemo(() => {
    if (hoveredChannelIdx !== null && hoveredChannelIdx < channelBars.length) {
      return hoveredChannelIdx;
    }
    let bestIdx = 0;
    let bestVal = -1;
    channelBars.forEach((c, idx) => {
      if (c.value > bestVal) {
        bestVal = c.value;
        bestIdx = idx;
      }
    });
    return bestIdx;
  }, [channelBars, hoveredChannelIdx]);

  // 30-Day Upcoming Bills & Mortgage Renewals
  const allUpcomingBills = useMemo(
    () => getUpcomingRecurringBills(recurringBills),
    [recurringBills]
  );
  const upcoming30dCashNeeded = useMemo(
    () =>
      allUpcomingBills
        .filter((b) => b.daysUntilDue <= 30)
        .reduce((s, b) => s + (parseFloat(b.bill.amount) || 0), 0),
    [allUpcomingBills]
  );
  const upcomingRenewals = useMemo(
    () => getUpcomingMortgageRenewals(mortgages, rateOptions),
    [mortgages, rateOptions]
  );

  // CFO Priority Recommendations
  const advisoryActions = useMemo<AdvisoryAction[]>(() => {
    const list: AdvisoryAction[] = [];

    if (cashFlow.isDeficit) {
      list.push({
        id: 'deficit-alert',
        priority: 'critical',
        badge: 'Cash-Flow Deficit',
        title: `Close -${formatMoney(cashFlow.monthlyDeficitAmount, currency)}/mo negative cash flow`,
        detail:
          cashFlow.deficitRunwayMonths !== null
            ? `Liquid savings cover ~${cashFlow.deficitRunwayMonths.toFixed(1)} mo of deficit burn.`
            : `Outflows exceed income by ${formatMoney(Math.abs(cashFlow.annualNetCashFlow), currency)}/yr.`,
        impactLabel: `+${formatMoney(cashFlow.monthlyDeficitAmount * 12, currency)}/yr`,
        ctaLabel: 'Simulate Fixes',
        targetPage: 'insights',
      });
    }

    if (highCostDebts.length > 0 && annualHighCostInterest > 100) {
      const top = highCostDebts[0];
      list.push({
        id: 'high-apr-debt',
        priority: 'critical',
        badge: `${top.apr.toFixed(1)}% APR Drag`,
        title: `Pay down ${top.name}${highCostDebts.length > 1 ? ` (+${highCostDebts.length - 1})` : ''}`,
        detail: `Eliminates ${formatMoney(annualHighCostInterest / 12, currency)}/mo in non-deductible interest.`,
        impactLabel: `Save ${formatMoney(annualHighCostInterest, currency)}/yr`,
        ctaLabel: 'Payoff Plan',
        targetPage: top.page,
      });
    }

    if (overBudgetItems.length > 0) {
      const worst = overBudgetItems[0];
      list.push({
        id: 'budget-overrun',
        priority: 'high',
        badge: 'Over Guardrail',
        title: `${worst.category} at ${worst.pct.toFixed(0)}% of monthly limit`,
        detail: `${formatMoney(worst.spent, currency)} spent vs ${formatMoney(worst.limit, currency)} cap.`,
        impactLabel: `-${formatMoney(Math.abs(worst.variance), currency)}/mo`,
        ctaLabel: 'Review Budget',
        targetPage: 'budget',
      });
    }

    if (
      !cashFlow.isDeficit &&
      monthlySurplus > 200 &&
      (registeredRoom.tfsaRemaining > 0 || registeredRoom.rrspRemaining > 0)
    ) {
      const rrspContrib = Math.min(monthlySurplus * 12, registeredRoom.rrspRemaining);
      const estTaxRefund = rrspContrib * (preferences.effectiveTaxRate / 100);
      list.push({
        id: 'tax-shelter-room',
        priority: 'opportunity',
        badge: 'Tax Alpha',
        title: 'Deploy surplus into unused TFSA / RRSP room',
        detail: `${formatMoney(registeredRoom.tfsaRemaining, currency)} TFSA · ${formatMoney(registeredRoom.rrspRemaining, currency)} RRSP room open.`,
        impactLabel:
          estTaxRefund > 250
            ? `~${formatMoney(estTaxRefund, currency)} tax refund`
            : `${formatMoney(monthlySurplus * 12, currency)}/yr`,
        ctaLabel: 'Invest Surplus',
        targetPage: 'investments',
      });
    }

    return list;
  }, [
    cashFlow,
    currency,
    highCostDebts,
    annualHighCostInterest,
    overBudgetItems,
    monthlySurplus,
    registeredRoom,
    preferences.effectiveTaxRate,
  ]);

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
      {/* Personalized Financial Snapshot Banner */}
      <section className="saas-card px-5 py-4 sm:px-6 sm:py-5 relative overflow-hidden">
        <div
          className="pointer-events-none absolute -right-12 -top-12 w-48 h-48 rounded-full bg-gradient-to-br from-[#7C4DFF]/10 via-[#1D9BF0]/10 to-[#FF4A22]/10 dark:from-[#7C4DFF]/20 dark:via-[#1D9BF0]/15 dark:to-transparent blur-2xl"
          aria-hidden="true"
        />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className="w-11 h-11 rounded-2xl bg-[#111827] dark:bg-[#7C4DFF] text-white shadow-[0_6px_18px_-6px_rgba(15,23,42,0.28)] flex items-center justify-center shrink-0 relative font-heading font-bold text-base"
              aria-hidden="true"
            >
              {firstName ? firstName.charAt(0).toUpperCase() : 'F'}
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#FF4A22] ring-2 ring-white dark:ring-[#131722]" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-heading font-semibold text-[#111827] dark:text-white tracking-[-0.025em] truncate">
                  {snapshotHeading}
                </h1>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#F3EEFF] dark:bg-violet-950/70 text-[#7C4DFF] dark:text-violet-300">
                  {formatMonthKeyLabel(selectedMonthKey)}
                </span>
              </div>
              <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {preferences.householdName} · {preferences.useNetIncome ? 'After-Tax' : 'Pre-Tax'} cash flow, net worth &amp; balance sheet overview
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
            <div className="px-3.5 py-2 rounded-2xl bg-[#F8F9FB] dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Net Worth</p>
              <p className="text-sm sm:text-base font-heading font-semibold text-[#111827] dark:text-white tabular-nums leading-tight mt-0.5">
                {formatMoney(netWorth, currency)}
              </p>
            </div>
            <div className="px-3.5 py-2 rounded-2xl bg-[#F8F9FB] dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Monthly Surplus</p>
              <p
                className={`text-sm sm:text-base font-heading font-semibold tabular-nums leading-tight mt-0.5 ${
                  monthlySurplus >= 0
                    ? 'text-[#16A34A] dark:text-emerald-400'
                    : 'text-[#FF4A22] dark:text-rose-400'
                }`}
              >
                {monthlySurplus >= 0 ? '+' : ''}
                {formatMoney(monthlySurplus, currency)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Sleek Minimal Outcrowd Top Control Ribbon */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Period Pill */}
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white dark:bg-[#131722] border border-white/90 dark:border-slate-800 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)]">
            <span className="text-[11px] font-medium text-slate-400">Period</span>
            <select
              aria-label="Select cash-flow month"
              value={selectedMonthKey}
              onChange={(e) => setSelectedMonthKey(e.target.value)}
              className="bg-transparent text-xs font-semibold text-[#111827] dark:text-white outline-none tabular-nums"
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

          {/* Net vs Gross Basis Pill */}
          <div
            role="group"
            aria-label="Income tax basis"
            className="inline-flex p-1 rounded-2xl bg-white dark:bg-[#131722] border border-white/90 dark:border-slate-800 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] text-xs"
          >
            <button
              type="button"
              onClick={() => updatePreferences({ useNetIncome: true })}
              className={`px-3 py-1 rounded-xl font-semibold transition-colors ${
                preferences.useNetIncome
                  ? 'bg-[#111827] dark:bg-violet-600 text-white'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              After-Tax
            </button>
            <button
              type="button"
              onClick={() => updatePreferences({ useNetIncome: false })}
              className={`px-3 py-1 rounded-xl font-semibold transition-colors ${
                !preferences.useNetIncome
                  ? 'bg-[#111827] dark:bg-violet-600 text-white'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Pre-Tax
            </button>
          </div>

          {/* BoC Rate Stress Pill */}
          <div className="inline-flex items-center gap-1 p-1 pl-3 rounded-2xl bg-white dark:bg-[#131722] border border-white/90 dark:border-slate-800 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] text-xs tabular-nums">
            <Landmark className="w-3.5 h-3.5 text-[#7C4DFF] mr-1" aria-hidden="true" />
            <span className="text-slate-500 dark:text-slate-400 mr-1">
              Prime <strong className="text-[#111827] dark:text-white">{(canadaRates.primeRate + rateShockBps / 100).toFixed(2)}%</strong>
            </span>
            {[
              { bps: -50, label: '-50' },
              { bps: 0, label: 'Base' },
              { bps: 50, label: '+50' },
              { bps: 100, label: '+100' },
            ].map((opt) => (
              <button
                key={opt.bps}
                type="button"
                onClick={() => setRateShockBps(opt.bps)}
                className={`px-2 py-1 rounded-xl text-[11px] font-semibold transition-colors ${
                  rateShockBps === opt.bps
                    ? opt.bps > 0
                      ? 'bg-[#FF4A22] text-white'
                      : opt.bps < 0
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#F4F5F7] dark:bg-slate-800 text-[#111827] dark:text-white'
                    : 'text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
            {rateShockBps !== 0 && (
              <button
                type="button"
                onClick={() => setRateShockBps(0)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Reset rate stress"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Right Quick Action Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              const todayISO = new Date().toISOString().split('T')[0];
              await saveNetWorthSnapshot({
                monthKey: currentMonthKey,
                dateISO: todayISO,
                netWorth: Math.round(netWorth),
                totalAssets: Math.round(totalAssets),
                totalLiabilities: Math.round(totalDebts),
                liquidAssets: Math.round(liquidSavings),
                propertyEquity: Math.round(Math.max(0, totalPropertyValue - totalLiveMortgageBalance)),
              });
              setSnapshotSavedMsg(`Saved ${currentMonthKey}`);
              setTimeout(() => setSnapshotSavedMsg(null), 3000);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl bg-white dark:bg-[#131722] border border-white/90 dark:border-slate-800 text-[#111827] dark:text-slate-100 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors"
            title="Save a monthly Net Worth checkpoint to track historical progress"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
            <span>
              {snapshotSavedMsg
                ? snapshotSavedMsg
                : netWorthSnapshots.length > 0
                ? `Log Snapshot (${netWorthSnapshots.length})`
                : 'Log Snapshot'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowQuickExpense(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl bg-white dark:bg-[#131722] border border-white/90 dark:border-slate-800 text-[#111827] dark:text-slate-100 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors"
          >
            <Receipt className="w-3.5 h-3.5 text-[#1D9BF0]" aria-hidden="true" />
            <span>+ Log Expense</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate?.('insights')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl bg-white dark:bg-[#131722] border border-white/90 dark:border-slate-800 text-[#111827] dark:text-slate-100 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#7C4DFF]" aria-hidden="true" />
            <span>What-If Lab</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate?.('summary')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-2xl bg-[#111827] dark:bg-[#7C4DFF] text-white shadow-sm hover:opacity-95 transition-opacity"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Family Report</span>
          </button>
          {isLayoutCustom && (
            <button
              type="button"
              onClick={resetDashboardLayout}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-2xl bg-white dark:bg-[#131722] border border-white/90 dark:border-slate-800 text-slate-600 dark:text-slate-300 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors"
              title="Reset dashboard box order to default"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              <span>Reset Layout</span>
            </button>
          )}
        </div>
      </div>

      {/* UNIFIED DRAG-AND-DROP BENTO GRID (Drag any box to organize) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* CARD 1: Stepped Staircase Chart ("Traffic Trend" motif from Dribbble shot) */}
        <section
          {...getWidgetDragProps('wealth-trend')}
          style={{ order: widgetOrderIndex['wealth-trend'] ?? 0 }}
          className={`saas-card p-6 lg:col-span-4 flex flex-col justify-between cursor-grab active:cursor-grabbing ${getWidgetDragClassName('wealth-trend')}`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <GripVertical className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" aria-hidden="true" />
                <h3 className="text-[17px] font-heading font-semibold text-[#111827] dark:text-white tracking-[-0.015em] truncate">
                  Wealth Trajectory
                </h3>
                <InfoTooltip
                  title="Wealth Trajectory"
                  text="12-month projected net worth path comparing your Expected growth (including portfolio returns and equity build) against your Baseline savings path."
                  align="left"
                  side="bottom"
                />
              </div>
              <div className="flex items-center gap-1.5 text-slate-400">
                <button
                  type="button"
                  onClick={() => toggleCardInsight('trend')}
                  className={`p-1.5 rounded-lg transition-colors ${
                    openInsightCard.trend
                      ? 'bg-violet-50 text-[#7C4DFF] dark:bg-violet-950/60'
                      : 'hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                  title="Toggle analyst note"
                  aria-label="Toggle wealth trajectory insight"
                >
                  <NoteSparkleIcon className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate?.('summary')}
                  className="p-1.5 rounded-lg hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  title="Open full financial report"
                  aria-label="Open full financial report"
                >
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Interactive Colored Checkboxes ([✓] Expected Blue · [✓] Baseline Purple) */}
            <div className="flex flex-wrap items-center gap-4 mt-3.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  if (showExpectedSeries && !showBaselineSeries) return;
                  setShowExpectedSeries((v) => !v);
                }}
                className="inline-flex items-center gap-2 font-medium text-slate-600 dark:text-slate-300"
              >
                <span
                  className={`w-4 h-4 rounded-[5px] flex items-center justify-center transition-colors ${
                    showExpectedSeries
                      ? 'bg-[#1D9BF0] text-white'
                      : 'border border-slate-300 dark:border-slate-600 bg-transparent'
                  }`}
                >
                  {showExpectedSeries && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                <span>Expected ({weightedInvestedOnlyReturn.toFixed(1)}%)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (showBaselineSeries && !showExpectedSeries) return;
                  setShowBaselineSeries((v) => !v);
                }}
                className="inline-flex items-center gap-2 font-medium text-slate-600 dark:text-slate-300"
              >
                <span
                  className={`w-4 h-4 rounded-[5px] flex items-center justify-center transition-colors ${
                    showBaselineSeries
                      ? 'bg-[#7C4DFF] text-white'
                      : 'border border-slate-300 dark:border-slate-600 bg-transparent'
                  }`}
                >
                  {showBaselineSeries && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                <span>Cash + Principal</span>
              </button>
            </div>

            {openInsightCard.trend && (
              <div className="mt-3 p-2.5 rounded-xl bg-[#F4F5F8] dark:bg-slate-800/70 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums leading-relaxed">
                12-month projection adds{' '}
                <strong className="text-[#111827] dark:text-white">
                  {projected12MoDelta >= 0 ? '+' : ''}
                  {formatMoney(projected12MoDelta, currency)}
                </strong>{' '}
                ({formatMoney(finalPoint?.principalPaid || 0, currency)} mortgage principal +{' '}
                {formatMoney(finalPoint?.cashDelta || 0, currency)} cash flow
                {showExpectedSeries
                  ? ` + ${formatMoney(finalPoint?.investmentGain || 0, currency)} compounding`
                  : ''}
                ).
              </div>
            )}
          </div>

          {/* Stepped Staircase Chart */}
          <div className="h-[205px] mt-4 -mx-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={enrichedProjection} margin={{ top: 10, right: 12, left: 12, bottom: 0 }}>
                <defs>
                  <linearGradient id="stepBlueFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1D9BF0" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#1D9BF0" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="stepPurpleFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#7C4DFF" stopOpacity={0.18} />
                    <stop offset="100%" stopColor="#7C4DFF" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="month"
                  stroke="#9CA3AF"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  interval={4}
                />
                <YAxis hide domain={['auto', 'auto']} />
                <Tooltip
                  content={
                    <ChartTooltip
                      currency={currency}
                      formatter={(v) => formatMoney(v, currency)}
                    />
                  }
                />
                {showExpectedSeries && (
                  <Area
                    type="stepAfter"
                    dataKey="expected"
                    stroke="#1D9BF0"
                    strokeWidth={2}
                    fill="url(#stepBlueFill)"
                    name="Expected Net Worth"
                  />
                )}
                {showBaselineSeries && (
                  <Area
                    type="stepAfter"
                    dataKey="baseline"
                    stroke="#7C4DFF"
                    strokeWidth={2}
                    fill="url(#stepPurpleFill)"
                    name="Conservative Baseline"
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* CARD 2: 4-Stage Hatched Coral-Vermilion Funnel ("Funnel Conversion Breakdown" centerpiece) */}
        <section
          {...getWidgetDragProps('funnel')}
          style={{ order: widgetOrderIndex['funnel'] ?? 1 }}
          className={`saas-card p-6 lg:col-span-8 flex flex-col justify-between cursor-grab active:cursor-grabbing ${getWidgetDragClassName('funnel')}`}
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <GripVertical className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" aria-hidden="true" />
                <h3 className="text-[17px] font-heading font-semibold text-[#111827] dark:text-white tracking-[-0.015em]">
                  {funnelMode === 'cashflow'
                    ? 'Cash-Flow Conversion Breakdown'
                    : 'Balance Sheet Equity Breakdown'}
                </h3>
                <InfoTooltip
                  title={funnelMode === 'cashflow' ? 'Cash-Flow Conversion' : 'Balance Sheet Equity'}
                  text={
                    funnelMode === 'cashflow'
                      ? 'Shows how gross monthly income steps down through estimated tax, housing & debt, and living costs into retained monthly surplus.'
                      : 'Shows how Total Assets step down through Mortgage Debt and Non-Mortgage Debt into your Net Worth.'
                  }
                  align="left"
                  side="bottom"
                />
                <div className="inline-flex p-0.5 rounded-xl bg-[#F4F5F8] dark:bg-slate-800 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setFunnelMode('cashflow')}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                      funnelMode === 'cashflow'
                        ? 'bg-white dark:bg-slate-900 text-[#111827] dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Monthly Funnel
                  </button>
                  <button
                    type="button"
                    onClick={() => setFunnelMode('balancesheet')}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                      funnelMode === 'balancesheet'
                        ? 'bg-white dark:bg-slate-900 text-[#111827] dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Assets → Equity
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-slate-400">
                <button
                  type="button"
                  onClick={() => toggleCardInsight('funnel')}
                  className={`p-1.5 rounded-lg transition-colors ${
                    openInsightCard.funnel
                      ? 'bg-orange-50 text-[#FF4A22] dark:bg-orange-950/60'
                      : 'hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                  title="Toggle funnel leak analysis"
                  aria-label="Toggle funnel leak analysis"
                >
                  <NoteSparkleIcon className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate?.(funnelMode === 'cashflow' ? 'budget' : 'summary')}
                  className="p-1.5 rounded-lg hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  title="Drill into breakdown"
                  aria-label="Drill into breakdown"
                >
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {openInsightCard.funnel && (
              <div className="mt-3 p-2.5 rounded-xl bg-[#FCEEE9]/70 dark:bg-slate-800/70 text-[11px] text-slate-700 dark:text-slate-300 tabular-nums">
                {funnelMode === 'cashflow' ? (
                  <>
                    GDS is <strong>{gdsRatio.toFixed(1)}%</strong> (target &le;32%) and TDS is{' '}
                    <strong>{tdsRatio.toFixed(1)}%</strong> (target &le;40%). Net home carrying cost after{' '}
                    {formatMoney(homeCarrying.rentalIncomeMonthly, currency)}/mo rent is{' '}
                    <strong>{formatMoney(homeCarrying.netCarryingCostMonthly, currency)}/mo</strong>.
                  </>
                ) : (
                  <>
                    Total household equity stands at <strong>{equityRatio.toFixed(1)}%</strong> of assets,
                    with <strong>{formatMoney(totalMonthlyInterestBurn, currency)}/mo</strong> in total interest cost
                    across {rankedLiabilities.length} active liabilities.
                  </>
                )}
              </div>
            )}
          </div>

          {/* 4-Stage Multi-Color Funnel Columns */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 mt-5">
            {funnelStages.map((stage, idx) => {
              const palette = DASHBOARD_FUNNEL_COLORS[Math.max(0, idx - 1) % DASHBOARD_FUNNEL_COLORS.length];
              const barClass = stage.isNegative ? 'bg-rose-600' : palette.bar;
              const badgeTextClass = stage.isNegative
                ? 'text-rose-600 dark:text-rose-300'
                : palette.badge;
              return (
                <div key={stage.id} className="flex flex-col items-center">
                  {stage.isBaseline ? (
                    /* Stage 1: Soft Indigo Baseline Full Column */
                    <div className="w-full h-[212px] rounded-[18px] bg-[#EEF2FF] dark:bg-indigo-950/50 border border-[#DCE4FF] dark:border-indigo-900/60 flex flex-col justify-end items-center pb-4 px-2">
                      <span className="text-[15px] sm:text-base font-medium text-[#1E1B4B] dark:text-indigo-100 tabular-nums">
                        {formatMoney(stage.amount, currency)}
                      </span>
                    </div>
                  ) : (
                    /* Stages 2-4: Diagonal Hatched Upper Leak Zone + Distinct Color Block + Floating Drop Pill */
                    <div className="w-full h-[212px] rounded-[18px] hatch-funnel flex flex-col justify-end relative overflow-visible">
                      <div
                        className={`w-full rounded-[16px] relative flex flex-col justify-end items-center pb-4 px-2 transition-all duration-300 ${barClass}`}
                        style={{ height: `${stage.heightPct}%` }}
                      >
                        {stage.dropPct !== null && (
                          <span
                            className={`absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-0.5 rounded-lg bg-white dark:bg-[#1A202E] ${badgeTextClass} text-[11px] font-semibold shadow-[0_4px_12px_rgba(15,23,42,0.10)] border border-slate-100 dark:border-slate-700/80 tabular-nums`}
                          >
                            ▼ {stage.dropPct.toFixed(1)}%
                          </span>
                        )}
                        <span className="text-[15px] sm:text-base font-medium text-white tabular-nums">
                          {stage.amount < 0 ? '-' : ''}
                          {formatMoney(Math.abs(stage.amount), currency)}
                        </span>
                      </div>
                    </div>
                  )}
                  <span className="text-xs text-slate-400 dark:text-slate-400 mt-2.5 font-medium text-center truncate w-full">
                    {stage.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* CARD 3: "Goal & Solvency Tracking" (3 Layered Folder-Tab Cards + Blue Dot Sliders) */}
        <section
          {...getWidgetDragProps('goals')}
          style={{ order: widgetOrderIndex['goals'] ?? 3 }}
          className={`saas-card p-6 lg:col-span-4 flex flex-col justify-between cursor-grab active:cursor-grabbing ${getWidgetDragClassName('goals')}`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <GripVertical className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" aria-hidden="true" />
                <h3 className="text-[17px] font-heading font-semibold text-[#111827] dark:text-white tracking-[-0.015em] truncate">
                  Goal &amp; Solvency Tracking
                </h3>
                <InfoTooltip
                  title="Goal & Solvency Tracking"
                  text="Tracks your household savings/investment goals alongside key solvency guardrails (Emergency Runway, GDS, TDS, and Credit Utilization). Click any folder tab to filter."
                  align="left"
                  side="bottom"
                />
              </div>
              <div className="flex items-center gap-1 text-slate-400">
                <button
                  type="button"
                  onClick={() => {
                    setEditingGoalId(null);
                    setNewGoal({
                      name: '',
                      target: '',
                      current: '',
                      color: '#1D9BF0',
                      linkedType: 'custom',
                    });
                    setShowAddGoal(true);
                  }}
                  className="p-1.5 rounded-lg hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  title="Add household financial goal"
                  aria-label="Add household financial goal"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate?.('insights')}
                  className="p-1.5 rounded-lg hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  title="Open optimization lab"
                  aria-label="Open optimization lab"
                >
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 3 Signature Layered Folder-Tab Mini Cards (On Track · At Risk · Off Track) */}
            <div className="grid grid-cols-3 gap-3 mt-5">
              {/* Green Folder: On Track */}
              <button
                type="button"
                onClick={() =>
                  setTrackerFilter((prev) => (prev === 'on_track' ? 'all' : 'on_track'))
                }
                className={`text-left group focus:outline-none ${
                  trackerFilter === 'on_track' ? 'ring-2 ring-[#16A34A] rounded-2xl' : ''
                }`}
              >
                <div className="relative pt-2.5">
                  {/* Folder Tab Ear + Back Sheet */}
                  <div
                    className="absolute top-0 left-0 w-11 h-4 rounded-t-xl bg-[#CBEFD8] dark:bg-emerald-900/60"
                    aria-hidden="true"
                  />
                  <div
                    className="absolute top-1.5 inset-x-1 h-4 rounded-t-xl bg-[#E9F9EF] dark:bg-emerald-900/40 border border-white/70 dark:border-emerald-800/40"
                    aria-hidden="true"
                  />
                  {/* Front Folder Pocket */}
                  <div className="relative rounded-2xl bg-[#D8F3E2] dark:bg-emerald-950/90 border border-[#C2EAD1]/70 dark:border-emerald-800/60 px-3.5 pt-6 pb-3.5 transition-transform group-hover:-translate-y-0.5">
                    <span className="text-[11px] font-medium text-[#15803D] dark:text-emerald-300 block">
                      On Track
                    </span>
                    <span className="text-2xl font-medium text-[#15803D] dark:text-emerald-200 tabular-nums tracking-tight mt-0.5 block">
                      {folderDistribution.onPct}%
                    </span>
                  </div>
                </div>
              </button>

              {/* Sky-Blue Folder: At Risk */}
              <button
                type="button"
                onClick={() =>
                  setTrackerFilter((prev) => (prev === 'at_risk' ? 'all' : 'at_risk'))
                }
                className={`text-left group focus:outline-none ${
                  trackerFilter === 'at_risk' ? 'ring-2 ring-[#1D9BF0] rounded-2xl' : ''
                }`}
              >
                <div className="relative pt-2.5">
                  <div
                    className="absolute top-0 left-0 w-11 h-4 rounded-t-xl bg-[#C2E2FB] dark:bg-sky-900/60"
                    aria-hidden="true"
                  />
                  <div
                    className="absolute top-1.5 inset-x-1 h-4 rounded-t-xl bg-[#EAF5FE] dark:bg-sky-900/40 border border-white/70 dark:border-sky-800/40"
                    aria-hidden="true"
                  />
                  <div className="relative rounded-2xl bg-[#D5ECFC] dark:bg-sky-950/90 border border-[#BFE0FA]/70 dark:border-sky-800/60 px-3.5 pt-6 pb-3.5 transition-transform group-hover:-translate-y-0.5">
                    <span className="text-[11px] font-medium text-[#1A66B8] dark:text-sky-300 block">
                      At Risk
                    </span>
                    <span className="text-2xl font-medium text-[#1A66B8] dark:text-sky-200 tabular-nums tracking-tight mt-0.5 block">
                      {folderDistribution.riskPct}%
                    </span>
                  </div>
                </div>
              </button>

              {/* Vibrant Vermilion Folder: Off Track */}
              <button
                type="button"
                onClick={() =>
                  setTrackerFilter((prev) => (prev === 'off_track' ? 'all' : 'off_track'))
                }
                className={`text-left group focus:outline-none ${
                  trackerFilter === 'off_track' ? 'ring-2 ring-[#FF4A22] ring-offset-2 rounded-2xl' : ''
                }`}
              >
                <div className="relative pt-2.5">
                  <div
                    className="absolute top-0 left-0 w-11 h-4 rounded-t-xl bg-[#FF937A] dark:bg-orange-800/70"
                    aria-hidden="true"
                  />
                  <div
                    className="absolute top-1.5 inset-x-1 h-4 rounded-t-xl bg-[#FFC5B7] dark:bg-orange-700/50 border border-white/60 dark:border-orange-700/40"
                    aria-hidden="true"
                  />
                  <div className="relative rounded-2xl bg-[#FF4A22] px-3.5 pt-6 pb-3.5 transition-transform group-hover:-translate-y-0.5 shadow-[0_6px_16px_-6px_rgba(255,74,34,0.45)]">
                    <span className="text-[11px] font-medium text-white/90 block">
                      Off Track
                    </span>
                    <span className="text-2xl font-medium text-white tabular-nums tracking-tight mt-0.5 block">
                      {folderDistribution.offPct}%
                    </span>
                  </div>
                </div>
              </button>
            </div>

            {/* Dot-Slider Target Trackers (Outcrowd Current ———•—— Target pattern) */}
            <div className="mt-6 space-y-5">
              {visibleTrackers.map((item) => {
                const clampedPct = Math.max(2, Math.min(98, item.progressPct));
                const rawGoal = item.rawGoalId
                  ? goals.find((g) => g.id === item.rawGoalId)
                  : undefined;

                return (
                  <div key={item.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => item.onClick?.()}
                        className="flex items-center gap-2 min-w-0 text-left"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: item.accentColor }}
                          aria-hidden="true"
                        />
                        <span className="text-[13px] font-medium text-[#111827] dark:text-slate-100 truncate">
                          {item.title}
                        </span>
                      </button>

                      {item.isUserGoal && rawGoal && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingGoalId(rawGoal.id);
                              setNewGoal({
                                name: rawGoal.name,
                                target: rawGoal.target,
                                current: String(item.currentValue),
                                color: rawGoal.color || '#1D9BF0',
                                linkedType: rawGoal.linkedType || 'custom',
                              });
                              setShowAddGoal(true);
                            }}
                            className="p-1 text-slate-400 hover:text-[#1D9BF0] rounded"
                            aria-label={`Edit ${rawGoal.name}`}
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await confirm({
                                title: 'Delete Goal',
                                message: `Are you sure you want to delete "${rawGoal.name}"?`,
                                confirmLabel: 'Delete',
                                tone: 'danger',
                              });
                              if (!ok) return;
                              try {
                                await removeGoal(rawGoal.id);
                              } catch (error) {
                                console.error('Error deleting goal:', error);
                                alert('Failed to delete goal. Please try again.');
                              }
                            }}
                            className="p-1 text-slate-400 hover:text-rose-500 rounded"
                            aria-label={`Delete ${rawGoal.name}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Current</span>
                      <span>Target</span>
                    </div>

                    {/* Sleek Blue Progress Line with Circular Ringed Thumb Dot */}
                    <div className="relative h-2 flex items-center">
                      <div className="w-full h-[3px] rounded-full bg-[#E5E9F0] dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${item.progressPct}%`,
                            backgroundColor:
                              item.status === 'off_track' ? '#FF4A22' : '#1D9BF0',
                          }}
                        />
                      </div>
                      <span
                        className="absolute w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-[#131722] shadow-sm -translate-x-1/2 transition-all duration-300"
                        style={{
                          left: `${clampedPct}%`,
                          backgroundColor:
                            item.status === 'off_track' ? '#FF4A22' : '#1D9BF0',
                        }}
                        aria-hidden="true"
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs font-medium text-[#111827] dark:text-slate-200 tabular-nums">
                      <span>{item.currentLabel}</span>
                      <span>{item.targetLabel}</span>
                    </div>
                  </div>
                );
              })}

              {visibleTrackers.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-4">
                  No trackers in this status bucket.{' '}
                  <button
                    type="button"
                    onClick={() => setTrackerFilter('all')}
                    className="text-[#1D9BF0] font-semibold hover:underline"
                  >
                    Show all
                  </button>
                </p>
              )}
            </div>
          </div>

          {/* Full-Width Soft Pill "View all" Footer Button */}
          <div className="mt-6 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAllTrackers((v) => !v)}
              className="flex-1 py-2.5 px-4 rounded-xl bg-[#F4F5F7] dark:bg-slate-800/80 hover:bg-[#EAECEF] dark:hover:bg-slate-800 text-xs font-semibold text-[#111827] dark:text-slate-100 transition-colors"
            >
              {showAllTrackers ? 'Show top 3' : `View all (${allTrackers.length})`}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingGoalId(null);
                setNewGoal({
                  name: '',
                  target: '',
                  current: '',
                  color: '#1D9BF0',
                  linkedType: 'custom',
                });
                setShowAddGoal(true);
              }}
              className="py-2.5 px-3.5 rounded-xl bg-[#F4F5F7] dark:bg-slate-800/80 hover:bg-[#EAECEF] dark:hover:bg-slate-800 text-xs font-semibold text-[#1D9BF0] transition-colors"
            >
              + Goal
            </button>
          </div>
        </section>

        {/* CARD 4: Editorial Split Multi-Metric KPI Card ("Conversions 9,842 | Avg. Cost $13.05" motif) */}
        <section
          {...getWidgetDragProps('kpi-strip')}
          style={{ order: widgetOrderIndex['kpi-strip'] ?? 2 }}
          className={`saas-card p-6 lg:col-span-12 relative cursor-grab active:cursor-grabbing ${getWidgetDragClassName('kpi-strip')}`}
        >
          <span
            className="absolute top-3 right-3 text-slate-300 dark:text-slate-600 pointer-events-none"
            aria-hidden="true"
          >
            <GripVertical className="w-4 h-4" />
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800/90 gap-5 sm:gap-0">
              {/* Cell 1: Net Worth */}
              <button
                type="button"
                onClick={() => onNavigate?.('summary')}
                className="text-left sm:pr-6 group"
              >
                <span className="text-[13px] font-medium text-slate-500 dark:text-slate-400 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <span>Household Net Worth</span>
                    <InfoTooltip
                      title="Household Net Worth"
                      text="Total Assets (Investments + Property Value) minus Total Liabilities (Live Mortgages, Loans, and Credit Cards)."
                      align="left"
                      side="bottom"
                    />
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-slate-400" />
                </span>
                <p className="text-[30px] xl:text-[34px] font-normal tracking-[-0.03em] text-[#111827] dark:text-white tabular-nums leading-tight mt-2">
                  {formatMoney(netWorth, currency)}
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EAFBF0] dark:bg-emerald-950/70 text-[#16A34A] dark:text-emerald-300 text-[11px] font-semibold tabular-nums">
                    ▲ {equityRatio.toFixed(1)}%
                  </span>
                  <span className="text-[11px] text-slate-400">equity ratio</span>
                </div>
              </button>

              {/* Cell 2: Monthly Free Cash Flow */}
              <button
                type="button"
                onClick={() => onNavigate?.('budget')}
                className="text-left pt-4 sm:pt-0 sm:px-6 group"
              >
                <span className="text-[13px] font-medium text-slate-500 dark:text-slate-400 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <span>{cashFlow.isDeficit ? 'Monthly Deficit' : 'Monthly Surplus'}</span>
                    <InfoTooltip
                      title={cashFlow.isDeficit ? 'Monthly Deficit' : 'Monthly Surplus'}
                      text="Monthly income (After-Tax or Pre-Tax per your toggle) minus housing, debt minimums, recurring bills, and variable spending for the selected month."
                      align="center"
                      side="bottom"
                    />
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-slate-400" />
                </span>
                <p className="text-[30px] xl:text-[34px] font-normal tracking-[-0.03em] text-[#111827] dark:text-white tabular-nums leading-tight mt-2">
                  {monthlySurplus > 0 ? '+' : ''}
                  {formatMoney(monthlySurplus, currency)}
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
                      cashFlow.isDeficit
                        ? 'bg-[#FEECE9] dark:bg-rose-950/70 text-[#FF4A22] dark:text-rose-300'
                        : 'bg-[#EAFBF0] dark:bg-emerald-950/70 text-[#16A34A] dark:text-emerald-300'
                    }`}
                  >
                    {cashFlow.isDeficit ? '▼' : '▲'} {Math.abs(savingsRate).toFixed(1)}%
                  </span>
                  <span className="text-[11px] text-slate-400">save rate</span>
                </div>
              </button>

              {/* Cell 3: Liquid & Stock Portfolio */}
              <button
                type="button"
                onClick={() => onNavigate?.('investments')}
                className="text-left pt-4 sm:pt-0 sm:pl-6 sm:pr-5 group"
              >
                <span className="text-[13px] font-medium text-slate-500 dark:text-slate-400 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <span>Portfolio &amp; Stocks</span>
                    <InfoTooltip
                      title="Portfolio & Stocks"
                      text="Total value of all investment and cash savings accounts, plus today’s live stock/ETF move or weighted annual return."
                      align="right"
                      side="bottom"
                    />
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-slate-400" />
                </span>
                <p className="text-[30px] xl:text-[34px] font-normal tracking-[-0.03em] text-[#111827] dark:text-white tabular-nums leading-tight mt-2">
                  {formatMoney(totalInvestmentsValue, currency)}
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
                      stockHoldingsSummary.count > 0 && stockHoldingsSummary.dayMove < 0
                        ? 'bg-[#FEECE9] dark:bg-rose-950/70 text-[#FF4A22] dark:text-rose-300'
                        : 'bg-[#EAFBF0] dark:bg-emerald-950/70 text-[#16A34A] dark:text-emerald-300'
                    }`}
                  >
                    {stockHoldingsSummary.count > 0 && stockHoldingsSummary.dayMove < 0 ? '▼' : '▲'}{' '}
                    {stockHoldingsSummary.count > 0
                      ? `${Math.abs(stockHoldingsSummary.dayMovePct).toFixed(2)}%`
                      : `${weightedPortfolioReturn.toFixed(1)}%`}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {stockHoldingsSummary.count > 0 ? 'today move' : 'avg yield'}
                  </span>
                </div>
              </button>
            </div>
          </section>

        {/* CARD 5: Signature Striped-Purple Horizontal Channel Chart ("Spend by Channel" motif) */}
        <section
          {...getWidgetDragProps('channels')}
          style={{ order: widgetOrderIndex['channels'] ?? 4 }}
          className={`saas-card p-6 lg:col-span-4 flex flex-col cursor-grab active:cursor-grabbing ${getWidgetDragClassName('channels')}`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <GripVertical className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" aria-hidden="true" />
                <h3 className="text-[17px] font-heading font-semibold text-[#111827] dark:text-white tracking-[-0.015em] truncate">
                  {channelMode === 'outflows'
                    ? 'Allocation by Channel'
                    : channelMode === 'assets'
                    ? 'Assets by Class'
                    : 'Interest by Liability'}
                </h3>
                <InfoTooltip
                  title="Allocation by Channel"
                  text="Switch between Monthly Outflows, Asset Classes, and Monthly Interest Cost by Liability. Click any bar to jump directly to that module."
                  align="left"
                  side="bottom"
                />
              </div>
                  <div className="flex items-center gap-1 text-slate-400">
                    <button
                      type="button"
                      onClick={() => toggleCardInsight('channel')}
                      className={`p-1.5 rounded-lg transition-colors ${
                        openInsightCard.channel
                          ? 'bg-violet-50 text-[#7C4DFF] dark:bg-violet-950/60'
                          : 'hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                      title="Toggle allocation insight"
                      aria-label="Toggle allocation insight"
                    >
                      <NoteSparkleIcon className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate?.(
                          channelMode === 'outflows'
                            ? 'budget'
                            : channelMode === 'assets'
                            ? 'investments'
                            : 'debt'
                        )
                      }
                      className="p-1.5 rounded-lg hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      aria-label="Expand channel details"
                    >
                      <ArrowUpRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Compact Mode Switcher */}
                <div className="inline-flex p-0.5 mt-3 rounded-xl bg-[#F4F5F8] dark:bg-slate-800 text-[11px]">
                  {(
                    [
                      { id: 'outflows', label: 'Outflows' },
                      { id: 'assets', label: 'Assets' },
                      { id: 'liabilities', label: 'Debt Cost' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setChannelMode(tab.id);
                        setHoveredChannelIdx(null);
                      }}
                      className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                        channelMode === tab.id
                          ? 'bg-white dark:bg-slate-900 text-[#111827] dark:text-white shadow-sm'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {openInsightCard.channel && (
                  <div className="mt-3 p-2.5 rounded-xl bg-[#F4F5F8] dark:bg-slate-800/70 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                    {highestAprDebt && highestAprDebt.apr > weightedPortfolioReturn ? (
                      <>
                        Next-dollar signal: paying <strong>{highestAprDebt.name}</strong> (
                        {highestAprDebt.apr.toFixed(1)}% APR) beats expected portfolio yield (
                        {weightedPortfolioReturn.toFixed(1)}%) by{' '}
                        <strong>+{(highestAprDebt.apr - weightedPortfolioReturn).toFixed(1)}%</strong>.
                      </>
                    ) : (
                      <>
                        Portfolio expected return (<strong>{weightedPortfolioReturn.toFixed(1)}%</strong>)
                        exceeds weighted debt APR (<strong>{weightedDebtApr.toFixed(1)}%</strong>).
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Horizontal Bars with Left Icon Tiles, Vertical Gridlines, Striped Winner & Floating Black Pill */}
              <div className="mt-5 flex-1 flex flex-col justify-between">
                <div className="relative space-y-4 pt-5">
                  {/* Subtle Vertical Gridlines behind bar area only */}
                  <div
                    className="absolute inset-y-0 left-[124px] sm:left-[136px] right-0 grid grid-cols-4 pointer-events-none"
                    aria-hidden="true"
                  >
                    <div className="border-l border-slate-200/70 dark:border-slate-800" />
                    <div className="border-l border-slate-100 dark:border-slate-800/70" />
                    <div className="border-l border-slate-100 dark:border-slate-800/70" />
                    <div className="border-l border-r border-slate-100 dark:border-slate-800/70" />
                  </div>

                  {channelBars.map((row, idx) => {
                    const Icon = row.icon;
                    const widthPct = Math.max(5, Math.min(100, (row.value / maxChannelVal) * 100));
                    const isFeatured = idx === featuredChannelIdx;

                    return (
                      <button
                        key={row.id}
                        type="button"
                        onMouseEnter={() => setHoveredChannelIdx(idx)}
                        onFocus={() => setHoveredChannelIdx(idx)}
                        onClick={() => onNavigate?.(row.page)}
                        className="relative w-full flex items-center gap-2.5 text-left group"
                        title={`${row.label}: ${formatMoney(row.value, currency)} (${row.badge})`}
                      >
                        {/* Left Icon Tile + Compact Channel Label (left of Y-axis) */}
                        <div className="w-[114px] sm:w-[126px] shrink-0 flex items-center gap-2 pr-1">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border border-slate-100 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${row.iconTone}`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <span
                              className={`block text-[11px] truncate leading-tight ${
                                isFeatured
                                  ? 'text-[#111827] dark:text-white font-semibold'
                                  : 'text-slate-500 dark:text-slate-400 font-medium'
                              }`}
                            >
                              {row.label}
                            </span>
                            <span className="block text-[10px] text-slate-400 tabular-nums leading-tight">
                              {formatMoney(row.value, currency)}
                            </span>
                          </div>
                        </div>

                        {/* Pure Open Bar Canvas with distinct color per channel */}
                        <div className="flex-1 relative h-7 flex items-center">
                          <div
                            className="h-3.5 rounded-r-[5px] transition-all duration-300"
                            style={{
                              width: `${widthPct}%`,
                              backgroundColor:
                                DASHBOARD_CHANNEL_PALETTE[idx % DASHBOARD_CHANNEL_PALETTE.length],
                              opacity: isFeatured ? 1 : 0.65,
                              boxShadow: isFeatured
                                ? `0 4px 12px -2px ${
                                    DASHBOARD_CHANNEL_PALETTE[idx % DASHBOARD_CHANNEL_PALETTE.length]
                                  }66`
                                : undefined,
                            }}
                          />

                          {/* Floating Jet-Black Pill Callout perched cleanly in open whitespace above the bar */}
                          {isFeatured && (
                            <span
                              className="absolute -top-6 px-2.5 py-0.5 rounded-full bg-[#111827] dark:bg-white text-white dark:text-[#111827] text-[11px] font-semibold shadow-md whitespace-nowrap tabular-nums pointer-events-none transition-all duration-200 z-10"
                              style={{
                                left: `${Math.min(76, Math.max(4, widthPct - 12))}%`,
                              }}
                            >
                              {row.badge}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}

                  {channelBars.length === 0 && (
                    <p className="text-xs text-slate-400 text-center py-6">
                      No active liabilities on the balance sheet.
                    </p>
                  )}
                </div>

                {/* Bottom Numeric Scale aligned to Y-axis */}
                <div className="pl-[124px] sm:pl-[136px] pt-3 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                  <span>0</span>
                  <span>{formatMoney(Math.round(maxChannelVal * 0.25), currency)}</span>
                  <span>{formatMoney(Math.round(maxChannelVal * 0.5), currency)}</span>
                  <span>{formatMoney(Math.round(maxChannelVal * 0.75), currency)}</span>
                  <span>{formatMoney(Math.round(maxChannelVal), currency)}</span>
                </div>
              </div>
            </section>

        {/* CARD 6: CFO Advisory & 30-Day Commitments Card */}
        <section
          {...getWidgetDragProps('priority-brief')}
          style={{ order: widgetOrderIndex['priority-brief'] ?? 5 }}
          className={`saas-card p-5 sm:p-6 lg:col-span-4 flex flex-col justify-between gap-4 cursor-grab active:cursor-grabbing ${getWidgetDragClassName('priority-brief')}`}
        >
          {/* Top: Priority Action */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <GripVertical className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" aria-hidden="true" />
                <h3 className="text-[15px] sm:text-[16px] font-heading font-semibold text-[#111827] dark:text-white tracking-[-0.015em] whitespace-nowrap truncate">
                  CFO Priority Brief
                </h3>
                <InfoTooltip
                  title="CFO Priority Brief"
                  text="Highest-ROI financial actions ranked by urgency, plus upcoming mortgage renewals and recurring bills due in the next 30 days."
                  align="right"
                  side="bottom"
                />
              </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#F4F5F8] dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap shrink-0">
                    -{formatMoney(totalMonthlyInterestBurn, currency)}/mo int
                  </span>
                </div>

                {advisoryActions.length > 0 ? (
                  <div className="space-y-2.5">
                    {advisoryActions.slice(0, 2).map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => onNavigate?.(act.targetPage)}
                        className="w-full p-3 rounded-2xl bg-[#F6F7FA] dark:bg-slate-800/60 hover:bg-[#ECEEF3] dark:hover:bg-slate-800 text-left transition-colors space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap ${
                              act.priority === 'critical'
                                ? 'bg-[#FEECE9] text-[#FF4A22] dark:bg-rose-950/70 dark:text-rose-300'
                                : act.priority === 'high'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                : 'bg-[#EAFBF0] text-[#16A34A] dark:bg-emerald-950/70 dark:text-emerald-300'
                            }`}
                          >
                            {act.badge}
                          </span>
                          <span className="text-[11px] font-bold text-[#111827] dark:text-white tabular-nums whitespace-nowrap shrink-0">
                            {act.impactLabel}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-[#111827] dark:text-slate-100 leading-snug">
                          {act.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                          {act.detail}
                        </p>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="p-3 rounded-2xl bg-[#EAFBF0] dark:bg-emerald-950/40 text-xs text-[#15803D] dark:text-emerald-300 font-medium">
                    All solvency ratios, budgets &amp; liquidity buffers are on track.
                  </div>
                )}
              </div>

              {/* Bottom: 30-Day Due Calendar */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#111827] dark:text-white flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 text-[#7C4DFF]" />
                    Next 30-Day Due
                  </span>
                  <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                    {formatMoney(upcoming30dCashNeeded, currency)}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {upcomingRenewals
                    .filter((r) => r.daysToRenewal <= 365)
                    .slice(0, 1)
                    .map((ren) => (
                      <button
                        key={ren.mortgage.id}
                        type="button"
                        onClick={() => onNavigate?.('mortgage')}
                        className="w-full px-2.5 py-2 rounded-xl bg-violet-50/80 dark:bg-violet-950/40 flex items-center justify-between gap-2 text-[11px] text-left"
                      >
                        <span className="font-semibold text-[#7C4DFF] dark:text-violet-300 truncate">
                          {ren.mortgage.name} Renewal
                        </span>
                        <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                          {ren.daysToRenewal <= 0 ? 'Due' : `${ren.monthsToRenewal} mo`}
                        </span>
                      </button>
                    ))}

                  {allUpcomingBills.slice(0, 3).map((item) => (
                    <button
                      key={item.bill.id}
                      type="button"
                      onClick={() => onNavigate?.('budget')}
                      className="w-full px-2.5 py-1.5 rounded-xl hover:bg-[#F4F5F8] dark:hover:bg-slate-800/60 flex items-center justify-between gap-2 text-xs transition-colors tabular-nums"
                    >
                      <span className="text-slate-700 dark:text-slate-300 truncate">
                        {item.bill.name}
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] text-slate-400">
                          {item.daysUntilDue === 0
                            ? 'Today'
                            : item.daysUntilDue === 1
                            ? '1d'
                            : `${item.daysUntilDue}d`}
                        </span>
                        <span className="font-semibold text-[#111827] dark:text-white">
                          {formatMoney(parseFloat(item.bill.amount) || 0, currency)}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </section>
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
              className="px-5 py-2 bg-[#111827] dark:bg-[#7C4DFF] text-white text-sm font-semibold rounded-xl hover:opacity-95 transition-opacity"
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
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none focus:ring-2 focus:ring-violet-500/20"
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
                {allExpenseCategories.map((cat) => (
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

      {/* Add / Edit Goal Modal */}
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
              className="px-5 py-2 bg-[#111827] dark:bg-[#7C4DFF] text-white text-sm font-semibold rounded-xl hover:opacity-95 transition-opacity"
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
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none focus:ring-2 focus:ring-violet-500/20"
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
              {['#1D9BF0', '#7C4DFF', '#16A34A', '#FF4A22', '#F59E0B'].map((swatch) => (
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
