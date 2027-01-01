import React, { useState, useMemo } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Target,
  DollarSign,
  TrendingUp,
  Plus,
  Trophy,
  X,
  Pencil,
  CreditCard,
  AlertTriangle,
  ArrowRightLeft,
  Gift,
  CheckCircle2,
  GripVertical,
  RotateCcw,
} from 'lucide-react';
import Card from './ui/Card';
import { PageHeader, SegmentedTabs } from './ui/PageHeader';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import {
  BentoKpiStrip,
  BentoChannelBarsCard,
} from './ui/BentoPrimitives';
import { useAuth } from '../context/AuthContext';
import { useFinance, DebtItem, CreditCardItem } from '../context/FinanceContext';
import { useConfirm } from '../context/ConfirmContext';
import { useCardOrder } from '../lib/useCardOrder';
import { calculateFamilyCashFlow, formatMoney } from '../lib/financeMath';

type Debt = DebtItem;
export type DebtHubTab = 'payoff' | 'loans' | 'cards' | 'transfer' | 'rewards';

type LoanCategory = NonNullable<DebtItem['loan_type']>;

const LOAN_TYPE_META: Record<
  LoanCategory,
  { label: string; shortLabel: string; badgeClass: string; placeholder: string }
> = {
  car: {
    label: 'Car / Auto Loan',
    shortLabel: 'Car Loan',
    badgeClass: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
    placeholder: 'e.g., Honda CR-V Auto Loan',
  },
  heloc: {
    label: 'HELOC (Home Equity Line)',
    shortLabel: 'HELOC',
    badgeClass: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
    placeholder: 'e.g., TD Home Equity Line of Credit',
  },
  loc: {
    label: 'Line of Credit (LOC)',
    shortLabel: 'LOC',
    badgeClass: 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
    placeholder: 'e.g., Unsecured Personal LOC',
  },
  student: {
    label: 'Student Loan',
    shortLabel: 'Student',
    badgeClass: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    placeholder: 'e.g., NSLSC Student Loan',
  },
  personal: {
    label: 'Personal / Term Loan',
    shortLabel: 'Personal',
    badgeClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
    placeholder: 'e.g., Renovation Term Loan',
  },
  other: {
    label: 'Other Loan',
    shortLabel: 'Other',
    badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    placeholder: 'e.g., Family or Equipment Loan',
  },
};

function inferLoanType(debt: DebtItem): LoanCategory {
  if (debt.loan_type && LOAN_TYPE_META[debt.loan_type]) return debt.loan_type;
  const n = debt.name.toLowerCase();
  if (n.includes('heloc') || n.includes('home equity')) return 'heloc';
  if (n.includes('loc') || n.includes('line of credit')) return 'loc';
  if (n.includes('car') || n.includes('auto') || n.includes('vehicle')) return 'car';
  if (n.includes('student') || n.includes('osap') || n.includes('nslsc')) return 'student';
  if (n.includes('personal')) return 'personal';
  return 'other';
}

interface DebtPayoffPlannerProps {
  initialTab?: DebtHubTab;
}

const CARD_COLORS = ['#4F46E5', '#EC4899', '#F59E0B', '#10B981', '#0EA5E9', '#8B5CF6'];

function simulatePayoff(
  debts: (Debt & { isCard?: boolean })[],
  monthlyBudget: number,
  strategy: 'avalanche' | 'snowball'
) {
  const sortedDebts = [...debts].sort((a, b) => {
    if (strategy === 'avalanche') {
      return (parseFloat(b.interest_rate) || 0) - (parseFloat(a.interest_rate) || 0);
    }
    return (parseFloat(a.balance) || 0) - (parseFloat(b.balance) || 0);
  });

  const balances = sortedDebts.map((d) => Math.max(0, parseFloat(d.balance) || 0));
  const rates = sortedDebts.map((d) => Math.max(0, parseFloat(d.interest_rate) || 0) / 100 / 12);
  const minPayments = sortedDebts.map((d) => Math.max(0, parseFloat(d.minimum_payment) || 0));
  const totalMin = minPayments.reduce((s, p) => s + p, 0);
  const effectiveBudget = Math.max(monthlyBudget, totalMin);
  const firstMonthInterest = balances.reduce((s, b, idx) => s + b * rates[idx], 0);
  const cannotAmortize = effectiveBudget <= firstMonthInterest && balances.some((b) => b > 0);

  let month = 0;
  let totalInterest = 0;
  const paidOffFlags = sortedDebts.map((d) => (parseFloat(d.balance) || 0) <= 0.01);
  const projections: { month: number; total: number }[] = [
    { month: 0, total: Math.round(balances.reduce((a, b) => a + b, 0)) },
  ];
  const milestones: { month: number; celebration: string }[] = [];

  while (balances.some((b) => b > 0.01) && month < 360) {
    month++;
    for (let i = 0; i < balances.length; i++) {
      if (balances[i] <= 0) continue;
      const interest = balances[i] * rates[i];
      totalInterest += interest;
      balances[i] += interest;
    }

    let remainingBudget = effectiveBudget;
    for (let i = 0; i < balances.length; i++) {
      if (balances[i] <= 0) continue;
      const pay = Math.min(minPayments[i], balances[i], remainingBudget);
      balances[i] -= pay;
      remainingBudget -= pay;
      if (balances[i] <= 0.01 && !paidOffFlags[i]) {
        balances[i] = 0;
        paidOffFlags[i] = true;
        milestones.push({ month, celebration: `${sortedDebts[i].name} paid off` });
      }
    }

    for (let i = 0; i < balances.length && remainingBudget > 0.01; i++) {
      if (balances[i] <= 0) continue;
      const extraPay = Math.min(balances[i], remainingBudget);
      balances[i] -= extraPay;
      remainingBudget -= extraPay;
      if (balances[i] <= 0.01 && !paidOffFlags[i]) {
        balances[i] = 0;
        paidOffFlags[i] = true;
        milestones.push({ month, celebration: `${sortedDebts[i].name} paid off` });
      }
    }

    if (month % 2 === 0 || balances.every((b) => b <= 0.01)) {
      projections.push({ month, total: Math.round(balances.reduce((a, b) => a + b, 0)) });
    }
  }

  const remainingUnpaid = Math.round(balances.reduce((a, b) => a + b, 0));
  const payoffDate = new Date();
  payoffDate.setMonth(payoffDate.getMonth() + month);

  return {
    strategy,
    effectiveBudget,
    totalMin,
    cannotAmortize: cannotAmortize || remainingUnpaid > 0,
    remainingUnpaid,
    months_to_payoff: month,
    total_interest: Math.round(totalInterest),
    payoff_date:
      remainingUnpaid > 0
        ? 'Exceeds 30 Years'
        : payoffDate.toLocaleDateString('en-US', { year: 'numeric', month: 'short' }),
    order: sortedDebts,
    milestones,
    projections,
  };
}

/**
 * Simulates declining-balance interest paid over `months` given APR and fixed monthly payment.
 */
function simulateDecliningInterest(
  startingBalance: number,
  annualAprPercent: number,
  monthlyPayment: number,
  months: number
): { interestPaid: number; endingBalance: number } {
  let bal = Math.max(0, startingBalance);
  const r = Math.max(0, annualAprPercent) / 100 / 12;
  const pmt = Math.max(0, monthlyPayment);
  let interestPaid = 0;
  for (let m = 0; m < months && bal > 0.01; m++) {
    const interest = bal * r;
    interestPaid += interest;
    bal = Math.max(0, bal + interest - pmt);
  }
  return { interestPaid, endingBalance: bal };
}

const DebtPayoffPlanner: React.FC<DebtPayoffPlannerProps> = ({ initialTab = 'payoff' }) => {
  const { user } = useAuth();
  const confirm = useConfirm();
  const {
    debts,
    creditCards,
    income,
    mortgages,
    recurringBills,
    transactions,
    investments,
    canadaRates,
    rateShockBps,
    addDebt: addDebtToStore,
    updateDebt: updateDebtInStore,
    removeDebt: removeDebtFromStore,
    addCreditCard,
    updateCreditCard,
    removeCreditCard,
    preferences,
  } = useFinance();

  const currency = preferences.currency;
  const {
    orderedItems: orderedDebts,
    isCustomOrder: isDebtOrderCustom,
    resetOrder: resetDebtOrder,
    getDragProps: getDebtDragProps,
    getDragClassName: getDebtDragClassName,
  } = useCardOrder('debts', debts, (d) => d.id, user?.uid);
  const {
    orderedItems: orderedCards,
    isCustomOrder: isCardOrderCustom,
    resetOrder: resetCardOrder,
    getDragProps: getCardDragProps,
    getDragClassName: getCardDragClassName,
  } = useCardOrder('credit_cards', creditCards, (c) => c.id, user?.uid);
  const [activeTab, setActiveTab] = useState<DebtHubTab>(initialTab);
  const [includeCreditCards, setIncludeCreditCards] = useState(true);
  const [monthlyBudget, setMonthlyBudget] = useState('1400');
  const [strategy, setStrategy] = useState<'avalanche' | 'snowball'>('avalanche');

  // Loan modal state
  const [showDebtModal, setShowDebtModal] = useState(false);
  const [editingDebtId, setEditingDebtId] = useState<string | null>(null);
  const [newDebt, setNewDebt] = useState<Debt>({
    id: '',
    name: '',
    balance: '',
    interest_rate: '',
    minimum_payment: '',
    loan_type: 'car',
    credit_limit: '',
  });

  // Credit Card modal state
  const [showCardModal, setShowCardModal] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [newCard, setNewCard] = useState<Omit<CreditCardItem, 'id'>>({
    card_name: '',
    balance: '',
    apr: '',
    credit_limit: '',
  });

  // Balance Transfer calculator state (declining-balance)
  const [transferForm, setTransferForm] = useState({
    current_balance: '4200',
    current_apr: '20.99',
    monthly_payment: '300',
    promo_apr: '0',
    promo_months: '12',
    transfer_fee: '3',
  });

  // Rewards vs Annual Fee state
  const [rewardsForm, setRewardsForm] = useState({
    monthly_spending: '2500',
    rewards_rate: '2.0',
    annual_fee: '120',
  });

  // Live household cash-flow context for budget guardrails
  const liquidSavings = investments
    .filter((i) => i.type === 'savings')
    .reduce((s, i) => s + (parseFloat(i.value) || 0), 0);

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
        rateOptions: { bocRates: canadaRates, rateShockBps },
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
    ]
  );

  // Portfolio summaries
  const totalLoanDebt = debts.reduce((s, d) => s + (parseFloat(d.balance) || 0), 0);
  const totalCardDebt = creditCards.reduce((s, c) => s + (parseFloat(c.balance) || 0), 0);
  const totalCardLimit = creditCards.reduce((s, c) => s + (parseFloat(c.credit_limit) || 0), 0);
  const overallUtilization = totalCardLimit > 0 ? (totalCardDebt / totalCardLimit) * 100 : 0;
  const weightedCardApr =
    totalCardDebt > 0
      ? creditCards.reduce(
          (s, c) => s + (parseFloat(c.apr) || 0) * (parseFloat(c.balance) || 0),
          0
        ) / totalCardDebt
      : 0;

  const combinedDebts = useMemo<(Debt & { isCard?: boolean })[]>(
    () => [
      ...debts.filter((d) => (parseFloat(d.balance) || 0) > 0),
      ...(includeCreditCards
        ? creditCards
            .filter((cc) => (parseFloat(cc.balance) || 0) > 0)
            .map((cc) => ({
              id: `cc-${cc.id}`,
              name: cc.card_name,
              balance: cc.balance,
              interest_rate: cc.apr,
              minimum_payment: String(
                Math.round(Math.max(25, (parseFloat(cc.balance) || 0) * 0.03))
              ),
              isCard: true,
            }))
        : []),
    ],
    [debts, creditCards, includeCreditCards]
  );

  // Live reactive payoff simulation (auto-updates whenever debts, cards, budget, or strategy change)
  const payoffAnalysis = useMemo(() => {
    if (combinedDebts.length === 0) return null;
    const budgetNum = Math.max(0, parseFloat(monthlyBudget) || 0);
    const primary = simulatePayoff(combinedDebts, budgetNum, strategy);
    const otherStrategy = strategy === 'avalanche' ? 'snowball' : 'avalanche';
    const other = simulatePayoff(combinedDebts, budgetNum, otherStrategy);
    return {
      ...primary,
      otherStrategy,
      interestDiffVsOther: other.total_interest - primary.total_interest,
      monthsDiffVsOther: other.months_to_payoff - primary.months_to_payoff,
    };
  }, [combinedDebts, monthlyBudget, strategy]);

  // Max sustainable debt budget = current debt minimums (already in outflows) + monthly surplus
  const maxAffordableDebtBudget = Math.max(
    0,
    cashFlow.debtPaymentsMonthly + cashFlow.monthlyNetCashFlow
  );
  const enteredBudgetNum = parseFloat(monthlyBudget) || 0;
  const exceedsHouseholdCashFlow = enteredBudgetNum > maxAffordableDebtBudget + 1;

  // CRUD handlers — Loans
  const openAddDebt = (loanType: LoanCategory = 'car') => {
    setEditingDebtId(null);
    setNewDebt({
      id: '',
      name: '',
      balance: '',
      interest_rate: '',
      minimum_payment: '',
      loan_type: loanType,
      credit_limit: '',
    });
    setShowDebtModal(true);
  };

  const openEditDebt = (debt: Debt) => {
    setEditingDebtId(debt.id);
    setNewDebt({
      ...debt,
      loan_type: inferLoanType(debt),
      credit_limit: debt.credit_limit || '',
    });
    setShowDebtModal(true);
  };

  const handleSaveDebt = async () => {
    if (!newDebt.name || !newDebt.balance) return;
    const bal = Math.max(0, parseFloat(newDebt.balance) || 0);
    const apr = Math.max(0, parseFloat(newDebt.interest_rate) || 0);
    const minPmt = Math.max(1, parseFloat(newDebt.minimum_payment) || 50);
    const limitNum = parseFloat(newDebt.credit_limit || '0') || 0;
    const payload: Omit<DebtItem, 'id'> = {
      name: newDebt.name.trim(),
      balance: String(bal),
      interest_rate: String(apr),
      minimum_payment: String(minPmt),
      loan_type: newDebt.loan_type || 'other',
      ...(limitNum > 0 ? { credit_limit: String(limitNum) } : {}),
    };
    if (editingDebtId) {
      await updateDebtInStore(editingDebtId, payload);
    } else {
      await addDebtToStore(payload);
    }
    setEditingDebtId(null);
    setShowDebtModal(false);
  };

  const handleRemoveDebt = async (id: string) => {
    const ok = await confirm({
      title: 'Delete Loan',
      message: 'Are you sure you want to delete this loan?',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await removeDebtFromStore(id);
    } catch (error) {
      console.error('Error deleting loan:', error);
      alert('Failed to delete loan. Please try again.');
    }
  };

  // CRUD handlers — Credit Cards
  const openAddCard = () => {
    setEditingCardId(null);
    setNewCard({ card_name: '', balance: '', apr: '19.99', credit_limit: '10000' });
    setShowCardModal(true);
  };

  const openEditCard = (card: CreditCardItem) => {
    setEditingCardId(card.id);
    setNewCard({
      card_name: card.card_name,
      balance: card.balance,
      apr: card.apr,
      credit_limit: card.credit_limit,
    });
    setShowCardModal(true);
  };

  const handleSaveCard = async () => {
    if (!newCard.card_name) return;
    const payload = {
      card_name: newCard.card_name.trim(),
      balance: String(Math.max(0, parseFloat(newCard.balance) || 0)),
      apr: String(Math.max(0, parseFloat(newCard.apr) || 19.99)),
      credit_limit: String(Math.max(0, parseFloat(newCard.credit_limit) || 5000)),
    };
    if (editingCardId) {
      await updateCreditCard(editingCardId, payload);
    } else {
      await addCreditCard(payload);
    }
    setEditingCardId(null);
    setShowCardModal(false);
  };

  const handleRemoveCard = async (id: string) => {
    const ok = await confirm({
      title: 'Delete Credit Card',
      message: 'Are you sure you want to delete this credit card?',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await removeCreditCard(id);
    } catch (error) {
      console.error('Error deleting credit card:', error);
      alert('Failed to delete credit card. Please try again.');
    }
  };

  // Live Declining-Balance Transfer Analysis
  const transferAnalysis = useMemo(() => {
    const balance = Math.max(0, parseFloat(transferForm.current_balance) || 0);
    const currentApr = Math.max(0, parseFloat(transferForm.current_apr) || 0);
    const promoApr = Math.max(0, parseFloat(transferForm.promo_apr) || 0);
    const promoMonths = Math.max(1, Math.min(60, parseInt(transferForm.promo_months, 10) || 12));
    const feePct = Math.max(0, parseFloat(transferForm.transfer_fee) || 0);
    const monthlyPmt = Math.max(
      25,
      parseFloat(transferForm.monthly_payment) || Math.max(25, balance * 0.05)
    );

    const feeAmount = balance * (feePct / 100);
    const staySim = simulateDecliningInterest(balance, currentApr, monthlyPmt, promoMonths);
    const promoSim = simulateDecliningInterest(
      balance + feeAmount,
      promoApr,
      monthlyPmt,
      promoMonths
    );

    const netSavings = staySim.interestPaid - (promoSim.interestPaid + feeAmount);
    const paydownNeededForZero = promoMonths > 0 ? (balance + feeAmount) / promoMonths : 0;

    return {
      balance,
      feeAmount,
      promoMonths,
      stayInterest: staySim.interestPaid,
      promoInterest: promoSim.interestPaid,
      stayEndingBalance: staySim.endingBalance,
      promoEndingBalance: promoSim.endingBalance,
      netSavings,
      paydownNeededForZero,
    };
  }, [transferForm]);

  const cardPieData = creditCards
    .map((c) => ({ name: c.card_name, value: parseFloat(c.balance) || 0 }))
    .filter((x) => x.value > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Debt & Credit Hub"
        subtitle="Unified loan & credit-card payoff simulator, utilization tracker, and transfer calculators"
        icon={CreditCard}
        accent="indigo"
        actions={
          <>
            <button
              type="button"
              onClick={openAddCard}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-2xl bg-white dark:bg-[#131722] border border-white/90 dark:border-slate-800 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] text-[#111827] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Plus className="w-4 h-4 text-[#7C4DFF]" aria-hidden="true" /> Add Card
            </button>
            <button
              type="button"
              onClick={() => openAddDebt('car')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-2xl bg-[#111827] dark:bg-[#7C4DFF] text-white hover:opacity-95 transition-opacity shadow-sm"
            >
              <Plus className="w-4 h-4" aria-hidden="true" /> Add Loan / LOC
            </button>
          </>
        }
      />

      {/* Outcrowd Editorial Split Multi-Metric KPI Strip */}
      <BentoKpiStrip
        items={[
          {
            label: 'Non-Mortgage Debt',
            value: formatMoney(totalLoanDebt + totalCardDebt, currency),
            badge: `${combinedDebts.length} acct${combinedDebts.length === 1 ? '' : 's'}`,
            badgeTone: 'purple',
            caption: `Loans ${formatMoney(totalLoanDebt, currency)} · Cards ${formatMoney(totalCardDebt, currency)}`,
            info: 'Total combined balance across all credit cards, car loans, student loans, personal loans, LOCs, and HELOCs.',
          },
          {
            label: 'Credit Utilization',
            value: `${overallUtilization.toFixed(1)}%`,
            badge: overallUtilization <= 30 ? 'Healthy' : 'High',
            badgeTone: overallUtilization <= 30 ? 'up' : 'down',
            caption: `limit ${formatMoney(totalCardLimit, currency)}`,
            info: 'Total revolving credit card balances divided by combined credit limits. Keeping utilization under 30% helps protect your credit score.',
          },
          {
            label: 'Weighted Card APR',
            value: `${weightedCardApr.toFixed(2)}%`,
            badge: `${formatMoney((totalCardDebt * weightedCardApr) / 100 / 12, currency)}/mo`,
            badgeTone: weightedCardApr > 15 ? 'down' : 'neutral',
            caption: 'interest burn',
            info: 'Balance-weighted average annual interest rate across your credit cards and the estimated monthly interest cost.',
          },
          {
            label: 'Required Minimums',
            value: `${formatMoney(cashFlow.debtPaymentsMonthly, currency)}/mo`,
            badge: `Max ${formatMoney(maxAffordableDebtBudget, currency)}`,
            badgeTone: 'neutral',
            caption: 'sustainable budget',
            info: 'Minimum monthly payments required across all non-mortgage loans and credit cards.',
          },
        ]}
      />

      {/* Outcrowd Striped Purple Debt-by-Balance Channel Chart */}
      {combinedDebts.length > 0 && (
        <BentoChannelBarsCard
          title="Non-Mortgage Balances Ranked by APR"
          info="Lists active loans and credit cards sorted from highest APR to lowest — paying down the top bars first (Avalanche) saves the most interest."
          currency={currency}
          insightNote={
            <>
              Directing extra payments to the highest-APR balance first (<strong>Avalanche</strong>) eliminates your{' '}
              <strong>
                {Math.max(...combinedDebts.map((d) => parseFloat(d.interest_rate) || 0)).toFixed(1)}%
              </strong>{' '}
              interest drag fastest.
            </>
          }
          rows={[...combinedDebts]
            .sort((a, b) => (parseFloat(b.interest_rate) || 0) - (parseFloat(a.interest_rate) || 0))
            .slice(0, 5)
            .map((d) => {
              const rateNum = parseFloat(d.interest_rate) || 0;
              const balNum = parseFloat(d.balance) || 0;
              return {
                id: d.id,
                label: d.name,
                value: Math.round(balNum),
                badge: `${rateNum.toFixed(1)}% APR`,
                icon: d.isCard ? CreditCard : DollarSign,
                iconTone:
                  rateNum >= 15
                    ? 'text-[#FF4A22] bg-orange-50 dark:bg-orange-950/60'
                    : 'text-[#7C4DFF] bg-violet-50 dark:bg-violet-950/60',
                onClick: () => setActiveTab(d.isCard ? 'cards' : 'loans'),
              };
            })}
        />
      )}

      <SegmentedTabs
        tabs={[
          { id: 'payoff', label: `Payoff Simulator (${combinedDebts.length})` },
          { id: 'loans', label: `Other Loans & LOCs (${debts.length})` },
          { id: 'cards', label: `Credit Cards (${creditCards.length})` },
          { id: 'transfer', label: 'Balance Transfer' },
          { id: 'rewards', label: 'Rewards vs. Fee' },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      {/* TAB: OTHER LOANS, CAR LOANS, LOC & HELOCs */}
      {activeTab === 'loans' && (() => {
        const totalCar = debts
          .filter((d) => inferLoanType(d) === 'car')
          .reduce((s, d) => s + (parseFloat(d.balance) || 0), 0);
        const totalLocHeloc = debts
          .filter((d) => {
            const t = inferLoanType(d);
            return t === 'loc' || t === 'heloc';
          })
          .reduce((s, d) => s + (parseFloat(d.balance) || 0), 0);
        const totalStudentPersonal = debts
          .filter((d) => {
            const t = inferLoanType(d);
            return t === 'student' || t === 'personal' || t === 'other';
          })
          .reduce((s, d) => s + (parseFloat(d.balance) || 0), 0);
        const totalMinLoans = debts.reduce((s, d) => s + (parseFloat(d.minimum_payment) || 0), 0);

        return (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="saas-card p-4">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Car / Auto Loans</p>
                <p className="text-xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                  {formatMoney(totalCar, currency)}
                </p>
              </div>
              <div className="saas-card p-4">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">LOC &amp; HELOCs</p>
                <p className="text-xl font-heading font-bold tabular-nums text-indigo-600 dark:text-indigo-400 mt-1">
                  {formatMoney(totalLocHeloc, currency)}
                </p>
              </div>
              <div className="saas-card p-4">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Student &amp; Personal</p>
                <p className="text-xl font-heading font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                  {formatMoney(totalStudentPersonal, currency)}
                </p>
              </div>
              <div className="saas-card p-4">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Other Loans</p>
                <p className="text-xl font-heading font-bold tabular-nums text-rose-600 dark:text-rose-400 mt-1">
                  {formatMoney(totalLoanDebt, currency)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {formatMoney(totalMinLoans, currency)}/mo min payments
                </p>
              </div>
            </div>

            <Card
              title="All Other Loans, Lines of Credit & HELOCs"
              subtitle="Drag boxes to organize · Track car loans, HELOCs, personal LOCs, student loans, and installment debts"
              headerAction={
                <div className="flex flex-wrap items-center gap-1.5">
                  {isDebtOrderCustom && (
                    <button
                      type="button"
                      onClick={resetDebtOrder}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      Reset Order
                    </button>
                  )}
                  {(['car', 'heloc', 'loc', 'student', 'personal'] as LoanCategory[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => openAddDebt(t)}
                      className="px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                    >
                      + {LOAN_TYPE_META[t].shortLabel}
                    </button>
                  ))}
                </div>
              }
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                {orderedDebts.map((debt) => {
                  const cat = inferLoanType(debt);
                  const meta = LOAN_TYPE_META[cat];
                  const bal = parseFloat(debt.balance) || 0;
                  const apr = parseFloat(debt.interest_rate) || 0;
                  const minPmt = parseFloat(debt.minimum_payment) || 0;
                  const limit = parseFloat(debt.credit_limit || '0') || 0;
                  const util = limit > 0 ? Math.min(100, (bal / limit) * 100) : 0;

                  return (
                    <div
                      key={debt.id}
                      {...getDebtDragProps(debt.id)}
                      className={`p-4 rounded-2xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 space-y-3 group flex flex-col justify-between ${
                        debts.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''
                      } ${getDebtDragClassName(debt.id)}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex items-start gap-2">
                          {debts.length > 1 && (
                            <GripVertical
                              className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-slate-400 shrink-0 mt-0.5 cursor-grab"
                              aria-hidden="true"
                            />
                          )}
                          <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-sm text-slate-900 dark:text-white truncate">
                              {debt.name}
                            </p>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${meta.badgeClass}`}>
                              {meta.shortLabel}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                            {apr.toFixed(2)}% APR · Min {formatMoney(minPmt, currency)}/mo
                          </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditDebt(debt)}
                            className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg"
                            aria-label={`Edit ${debt.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveDebt(debt.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                            aria-label={`Delete ${debt.name}`}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-baseline justify-between tabular-nums">
                        <span className="text-xl font-heading font-bold text-slate-900 dark:text-white">
                          {formatMoney(bal, currency)}
                        </span>
                        {limit > 0 && (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            of {formatMoney(limit, currency)} limit ({util.toFixed(0)}%)
                          </span>
                        )}
                      </div>

                      {limit > 0 && (
                        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              util > 50 ? 'bg-amber-500' : 'bg-indigo-600'
                            }`}
                            style={{ width: `${util}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
                {debts.length === 0 && (
                  <p className="md:col-span-2 text-sm text-slate-500 dark:text-slate-400 text-center py-8">
                    No other loans tracked yet. Use the quick-add buttons above to add a Car Loan, HELOC, Line of Credit, or Student Loan.
                  </p>
                )}
              </div>
            </Card>

            <Card
              title={`Credit Cards (${creditCards.length})`}
              subtitle="Drag boxes to organize · Edit or delete tracked credit cards — totals sync automatically"
              headerAction={
                <div className="flex items-center gap-1.5">
                  {isCardOrderCustom && (
                    <button
                      type="button"
                      onClick={resetCardOrder}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      Reset Order
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openAddCard}
                    className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Add Credit Card
                  </button>
                </div>
              }
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                {orderedCards.map((card) => {
                  const limit = Math.max(0, parseFloat(card.credit_limit) || 0);
                  const bal = Math.max(0, parseFloat(card.balance) || 0);
                  const util = limit > 0 ? (bal / limit) * 100 : 0;
                  return (
                    <div
                      key={card.id}
                      {...getCardDragProps(card.id)}
                      className={`p-4 rounded-2xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 space-y-2.5 group flex flex-col justify-between ${
                        creditCards.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''
                      } ${getCardDragClassName(card.id)}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex items-start gap-2">
                          {creditCards.length > 1 && (
                            <GripVertical
                              className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-slate-400 shrink-0 mt-0.5 cursor-grab"
                              aria-hidden="true"
                            />
                          )}
                          <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-sm text-slate-900 dark:text-white truncate">
                              {card.card_name}
                            </p>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                              Credit Card
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                            {card.apr}% APR · Limit {formatMoney(limit, currency)} ({util.toFixed(0)}% used)
                          </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditCard(card)}
                            className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg"
                            aria-label={`Edit ${card.card_name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRemoveCard(card.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                            aria-label={`Delete ${card.card_name}`}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xl font-heading font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatMoney(bal, currency)}
                      </p>
                    </div>
                  );
                })}
                {creditCards.length === 0 && (
                  <p className="md:col-span-2 text-sm text-slate-500 dark:text-slate-400 text-center py-6">
                    No credit cards added yet.
                  </p>
                )}
              </div>
            </Card>
          </div>
        );
      })()}

      {/* TAB 1: REACTIVE PAYOFF SIMULATOR */}
      {activeTab === 'payoff' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card
            title="Active Debts & Strategy"
            subtitle="Cascading rollover automatically shifts paid-off minimums to the next priority debt"
            className="lg:col-span-6"
            headerAction={
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCreditCards}
                  onChange={(e) => setIncludeCreditCards(e.target.checked)}
                  className="h-4 w-4 accent-indigo-600"
                />
                <span>Include Cards</span>
              </label>
            }
          >
            <div className="space-y-4">
              {/* Strategy Selector */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setStrategy('avalanche')}
                  className={`p-3.5 rounded-2xl border text-left transition-all ${
                    strategy === 'avalanche'
                      ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-white">
                    <TrendingUp className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span>Avalanche</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Highest APR first — minimizes total interest
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setStrategy('snowball')}
                  className={`p-3.5 rounded-2xl border text-left transition-all ${
                    strategy === 'snowball'
                      ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-white">
                    <Target className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Snowball</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Lowest balance first — fastest early wins
                  </p>
                </button>
              </div>

              {/* Monthly Debt Budget + Surplus Guardrail */}
              <div className="p-4 rounded-2xl bg-[#F4F6F9] dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="monthly-debt-budget"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300"
                  >
                    Monthly Payoff Budget
                  </label>
                  {maxAffordableDebtBudget > 0 && (
                    <button
                      type="button"
                      onClick={() => setMonthlyBudget(String(Math.round(maxAffordableDebtBudget)))}
                      className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      Use Max Affordable ({formatMoney(maxAffordableDebtBudget, currency)})
                    </button>
                  )}
                </div>
                <div className="relative">
                  <DollarSign className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    id="monthly-debt-budget"
                    type="number"
                    min={0}
                    step={25}
                    value={monthlyBudget}
                    onChange={(e) => setMonthlyBudget(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 text-base font-bold tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                {exceedsHouseholdCashFlow && (
                  <p className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Exceeds your current take-home capacity ({formatMoney(maxAffordableDebtBudget, currency)}/mo) by{' '}
                      {formatMoney(enteredBudgetNum - maxAffordableDebtBudget, currency)}/mo.
                    </span>
                  </p>
                )}
                {payoffAnalysis && enteredBudgetNum < payoffAnalysis.totalMin && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Floored automatically to required minimums ({formatMoney(payoffAnalysis.totalMin, currency)}/mo).
                  </p>
                )}
              </div>

              {/* Ordered Debt Cards */}
              <div className="space-y-2.5 max-h-[400px] overflow-y-auto pr-1">
                {(payoffAnalysis?.order || combinedDebts).map((debt, index) => (
                  <div
                    key={debt.id}
                    className="p-3.5 rounded-2xl bg-[#F4F6F9]/70 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 h-7 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                            {debt.name}
                          </h4>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                              debt.isCard
                                ? 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300'
                                : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                            }`}
                          >
                            {debt.isCard ? 'Card' : 'Loan'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          {debt.interest_rate}% APR · Min {formatMoney(parseFloat(debt.minimum_payment) || 0, currency)}/mo
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold text-sm tabular-nums text-slate-900 dark:text-white">
                        {formatMoney(parseFloat(debt.balance) || 0, currency)}
                      </span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (debt.isCard) {
                              const rawId = debt.id.replace(/^cc-/, '');
                              const card = creditCards.find((c) => c.id === rawId);
                              if (card) openEditCard(card);
                            } else {
                              openEditDebt(debt);
                            }
                          }}
                          className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg"
                          aria-label={`Edit ${debt.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (debt.isCard) {
                              const rawId = debt.id.replace(/^cc-/, '');
                              void handleRemoveCard(rawId);
                            } else {
                              void handleRemoveDebt(debt.id);
                            }
                          }}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                          aria-label={`Delete ${debt.name}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {combinedDebts.length === 0 && (
                  <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-8">
                    No active debts! Add a loan or toggle &ldquo;Include Cards&rdquo; to model a payoff plan.
                  </p>
                )}
              </div>
            </div>
          </Card>

          <div className="lg:col-span-6 space-y-5">
            {payoffAnalysis ? (
              <>
                {payoffAnalysis.cannotAmortize && (
                  <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/70 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                    <div className="text-xs sm:text-sm text-red-900 dark:text-red-200">
                      <strong>Budget Too Low to Amortize:</strong> Monthly interest exceeds or nearly matches the monthly payment, leaving{' '}
                      {formatMoney(payoffAnalysis.remainingUnpaid, currency)} unpaid after 30 years. Increase your monthly payoff budget.
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div className="saas-card p-5">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Debt-Free Date</p>
                    <p className="text-xl sm:text-2xl font-heading font-bold text-indigo-600 dark:text-indigo-400 mt-1">
                      {payoffAnalysis.payoff_date}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      {payoffAnalysis.months_to_payoff} months at{' '}
                      {formatMoney(payoffAnalysis.effectiveBudget, currency)}/mo
                    </p>
                  </div>
                  <div className="saas-card p-5">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Interest Cost</p>
                    <p className="text-xl sm:text-2xl font-heading font-bold tabular-nums text-rose-600 dark:text-rose-400 mt-1">
                      {formatMoney(payoffAnalysis.total_interest, currency)}
                    </p>
                    <p className="text-xs font-semibold mt-1 tabular-nums text-emerald-600 dark:text-emerald-400">
                      {payoffAnalysis.interestDiffVsOther > 0
                        ? `Saves ${formatMoney(payoffAnalysis.interestDiffVsOther, currency)} vs ${payoffAnalysis.otherStrategy}`
                        : payoffAnalysis.interestDiffVsOther < 0
                        ? `+${formatMoney(Math.abs(payoffAnalysis.interestDiffVsOther), currency)} vs ${payoffAnalysis.otherStrategy}`
                        : 'Identical interest to ' + payoffAnalysis.otherStrategy}
                    </p>
                  </div>
                </div>

                <Card title="Balance Paydown Curve" subtitle="Projected remaining principal across all included debts">
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={payoffAnalysis.projections}>
                        <defs>
                          <linearGradient id="debtCurveFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.22} />
                            <stop offset="95%" stopColor="#4F46E5" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} vertical={false} />
                        <XAxis
                          dataKey="month"
                          stroke="#64748B"
                          fontSize={11}
                          tickLine={false}
                          axisLine={false}
                          tickFormatter={(m) => `M${m}`}
                        />
                        <YAxis
                          stroke="#64748B"
                          fontSize={11}
                          tickLine={false}
                          axisLine={false}
                          tickFormatter={(v) => `${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                        />
                        <Tooltip
                          content={
                            <ChartTooltip
                              currency={currency}
                              formatter={(v) => formatMoney(v, currency)}
                            />
                          }
                        />
                        <Area
                          type="monotone"
                          dataKey="total"
                          stroke="#4F46E5"
                          fill="url(#debtCurveFill)"
                          strokeWidth={2.5}
                          name="Remaining Debt"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                <Card title="Payoff Milestones" subtitle="Exact month each account reaches $0">
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {payoffAnalysis.milestones.map((ms, idx) => (
                      <div
                        key={`${ms.celebration}-${idx}`}
                        className="flex items-center justify-between p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/50"
                      >
                        <div className="flex items-center gap-2.5">
                          <Trophy className="w-4 h-4 text-amber-500 shrink-0" />
                          <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                            {ms.celebration}
                          </span>
                        </div>
                        <span className="text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                          Month {ms.month}
                        </span>
                      </div>
                    ))}
                  </div>
                </Card>
              </>
            ) : (
              <Card className="h-80 flex items-center justify-center">
                <div className="text-center text-slate-500 dark:text-slate-400">
                  <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                  <p className="font-semibold text-slate-900 dark:text-white">Debt-Free!</p>
                  <p className="text-xs mt-1">Add a loan or credit card balance to simulate payoff strategies.</p>
                </div>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: CREDIT CARDS & UTILIZATION */}
      {activeTab === 'cards' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card
            title="Tracked Credit Cards"
            subtitle="Keep per-card and total utilization below 30% for optimal credit health"
            className="lg:col-span-8"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {creditCards.map((card) => {
                const limit = Math.max(0, parseFloat(card.credit_limit) || 0);
                const bal = Math.max(0, parseFloat(card.balance) || 0);
                const util = limit > 0 ? (bal / limit) * 100 : 0;
                const monthlyInt = (bal * (parseFloat(card.apr) || 0)) / 100 / 12;
                return (
                  <div
                    key={card.id}
                    className="p-4 rounded-2xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/75 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-semibold text-sm text-slate-900 dark:text-white">
                          {card.card_name}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          {card.apr}% APR · Est. interest {formatMoney(monthlyInt, currency)}/mo
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditCard(card)}
                          className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg"
                          aria-label={`Edit ${card.card_name}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveCard(card.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                          aria-label={`Delete ${card.card_name}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-baseline justify-between tabular-nums">
                      <span className="text-xl font-heading font-bold text-slate-900 dark:text-white">
                        {formatMoney(bal, currency)}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        of {formatMoney(limit, currency)} ({util.toFixed(0)}%)
                      </span>
                    </div>

                    <div className="w-full h-2 rounded-full bg-white dark:bg-slate-900 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          util > 50 ? 'bg-red-500' : util > 30 ? 'bg-amber-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${Math.min(100, util)}%` }}
                      />
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={openAddCard}
                className="p-4 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-500 text-slate-500 dark:text-slate-400 hover:text-indigo-600 flex flex-col items-center justify-center min-h-[148px] transition-colors"
              >
                <Plus className="w-6 h-6 mb-1.5" />
                <span className="text-xs font-semibold">Add Credit Card</span>
              </button>
            </div>
          </Card>

          <Card title="Balance Share by Card" className="lg:col-span-4">
            {cardPieData.length > 0 ? (
              <>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={cardPieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={44}
                        outerRadius={70}
                        paddingAngle={3}
                        dataKey="value"
                      >
                        {cardPieData.map((_, idx) => (
                          <Cell key={`cc-pie-${idx}`} fill={CARD_COLORS[idx % CARD_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip content={<ChartTooltip currency={currency} />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2 mt-2">
                  {cardPieData.map((item, idx) => (
                    <div key={item.name} className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300 truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: CARD_COLORS[idx % CARD_COLORS.length] }}
                        />
                        {item.name}
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatMoney(item.value, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-12">
                All tracked credit cards currently have a {formatMoney(0, currency)} balance.
              </p>
            )}
          </Card>
        </div>
      )}

      {/* TAB 3: DECLINING-BALANCE TRANSFER CALCULATOR */}
      {activeTab === 'transfer' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card
            title="Balance Transfer Simulator"
            subtitle="Accurate declining-balance interest comparison over the promotional window"
          >
            <div className="space-y-4">
              {creditCards.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Auto-Fill from Tracked Card
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const picked = creditCards.find((c) => c.id === e.target.value);
                      if (picked) {
                        const bal = parseFloat(picked.balance) || 0;
                        setTransferForm((prev) => ({
                          ...prev,
                          current_balance: picked.balance,
                          current_apr: picked.apr,
                          monthly_payment: String(Math.max(100, Math.round(bal / 12))),
                        }));
                      }
                    }}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                  >
                    <option value="">Select a card...</option>
                    {creditCards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.card_name} — {formatMoney(parseFloat(c.balance) || 0, currency)} @ {c.apr}%
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Transfer Balance
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={transferForm.current_balance}
                    onChange={(e) =>
                      setTransferForm({ ...transferForm, current_balance: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Current APR (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={transferForm.current_apr}
                    onChange={(e) =>
                      setTransferForm({ ...transferForm, current_apr: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Promo APR (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={transferForm.promo_apr}
                    onChange={(e) =>
                      setTransferForm({ ...transferForm, promo_apr: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Promo Months
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={36}
                    value={transferForm.promo_months}
                    onChange={(e) =>
                      setTransferForm({ ...transferForm, promo_months: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Upfront Fee (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.1"
                    value={transferForm.transfer_fee}
                    onChange={(e) =>
                      setTransferForm({ ...transferForm, transfer_fee: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Planned Monthly Payment During Promo
                </label>
                <input
                  type="number"
                  min={25}
                  step={25}
                  value={transferForm.monthly_payment}
                  onChange={(e) =>
                    setTransferForm({ ...transferForm, monthly_payment: e.target.value })
                  }
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                />
              </div>
            </div>
          </Card>

          <Card title="Net Transfer Verdict" subtitle={`Over ${transferAnalysis.promoMonths}-month promotional period`}>
            <div className="space-y-4">
              <div
                className={`p-5 rounded-2xl border ${
                  transferAnalysis.netSavings > 0
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900/60'
                    : 'bg-amber-50/80 dark:bg-amber-950/35 border-amber-200 dark:border-amber-900/60'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  <ArrowRightLeft className="w-4 h-4" />
                  <span>Net Interest Saved (After Transfer Fee)</span>
                </div>
                <p
                  className={`text-3xl font-heading font-bold tabular-nums mt-1.5 ${
                    transferAnalysis.netSavings > 0
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {transferAnalysis.netSavings >= 0 ? '+' : ''}
                  {formatMoney(transferAnalysis.netSavings, currency, 2)}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Pay <strong>{formatMoney(transferAnalysis.paydownNeededForZero, currency)}/mo</strong> to eliminate the entire transferred balance before promo expiry.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs tabular-nums">
                <div className="p-3.5 rounded-xl bg-[#F4F6F9] dark:bg-slate-800/60">
                  <p className="text-slate-500 dark:text-slate-400">Interest If You Stay</p>
                  <p className="text-base font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                    {formatMoney(transferAnalysis.stayInterest, currency, 2)}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F4F6F9] dark:bg-slate-800/60">
                  <p className="text-slate-500 dark:text-slate-400">Transfer Fee + Promo Int.</p>
                  <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                    {formatMoney(transferAnalysis.feeAmount + transferAnalysis.promoInterest, currency, 2)}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F4F6F9] dark:bg-slate-800/60">
                  <p className="text-slate-500 dark:text-slate-400">Balance Left (Current Card)</p>
                  <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                    {formatMoney(transferAnalysis.stayEndingBalance, currency)}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F4F6F9] dark:bg-slate-800/60">
                  <p className="text-slate-500 dark:text-slate-400">Balance Left (Promo Card)</p>
                  <p className="text-base font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">
                    {formatMoney(transferAnalysis.promoEndingBalance, currency)}
                  </p>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 4: REWARDS VS ANNUAL FEE */}
      {activeTab === 'rewards' && (() => {
        const monthlySpend = Math.max(0, parseFloat(rewardsForm.monthly_spending) || 0);
        const rate = Math.max(0, parseFloat(rewardsForm.rewards_rate) || 0);
        const fee = Math.max(0, parseFloat(rewardsForm.annual_fee) || 0);
        const annualSpend = monthlySpend * 12;
        const grossRewards = annualSpend * (rate / 100);
        const netRewards = grossRewards - fee;
        const breakEvenMonthly = rate > 0 ? fee / (rate / 100) / 12 : 0;

        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card title="Rewards & Annual Fee Inputs" subtitle="Check whether a fee card beats a $0-fee cashback card">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Monthly Card Spending
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={rewardsForm.monthly_spending}
                    onChange={(e) =>
                      setRewardsForm({ ...rewardsForm, monthly_spending: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Blended Earn Rate (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.1"
                      value={rewardsForm.rewards_rate}
                      onChange={(e) =>
                        setRewardsForm({ ...rewardsForm, rewards_rate: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Annual Card Fee
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={rewardsForm.annual_fee}
                      onChange={(e) =>
                        setRewardsForm({ ...rewardsForm, annual_fee: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                    />
                  </div>
                </div>
              </div>
            </Card>

            <Card title="Annual Net Value">
              <div className="space-y-4 tabular-nums">
                <div className="grid grid-cols-2 gap-3.5">
                  <div className="p-4 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/40">
                    <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                      Gross Annual Rewards
                    </p>
                    <p className="text-2xl font-heading font-bold text-slate-900 dark:text-white mt-1">
                      {formatMoney(grossRewards, currency)}
                    </p>
                  </div>
                  <div
                    className={`p-4 rounded-2xl ${
                      netRewards >= 0
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/40'
                        : 'bg-red-50/80 dark:bg-red-950/40'
                    }`}
                  >
                    <p
                      className={`text-xs font-semibold ${
                        netRewards >= 0
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-red-700 dark:text-red-300'
                      }`}
                    >
                      Net Value After Fee
                    </p>
                    <p className="text-2xl font-heading font-bold text-slate-900 dark:text-white mt-1">
                      {formatMoney(netRewards, currency)}
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-[#F4F6F9] dark:bg-slate-800/60 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Gift className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                      Break-even monthly spend to justify fee
                    </span>
                  </div>
                  <span className="font-bold text-sm text-slate-900 dark:text-white">
                    {formatMoney(breakEvenMonthly, currency)}/mo
                  </span>
                </div>
              </div>
            </Card>
          </div>
        );
      })()}

      {/* Loan Add/Edit Modal */}
      <Modal
        isOpen={showDebtModal}
        onClose={() => {
          setShowDebtModal(false);
          setEditingDebtId(null);
        }}
        title={editingDebtId ? 'Edit Loan / Line of Credit' : 'Add Loan / Line of Credit'}
        subtitle="Included automatically in Avalanche & Snowball payoff plans"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setShowDebtModal(false);
                setEditingDebtId(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveDebt}
              className="px-5 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-xl hover:bg-indigo-700"
            >
              {editingDebtId ? 'Save Changes' : 'Add Loan'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Loan Category
            </label>
            <select
              value={newDebt.loan_type || 'car'}
              onChange={(e) => setNewDebt({ ...newDebt, loan_type: e.target.value as LoanCategory })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            >
              {(Object.keys(LOAN_TYPE_META) as LoanCategory[]).map((key) => (
                <option key={key} value={key}>
                  {LOAN_TYPE_META[key].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Account Name
            </label>
            <input
              type="text"
              value={newDebt.name}
              onChange={(e) => setNewDebt({ ...newDebt, name: e.target.value })}
              placeholder={LOAN_TYPE_META[newDebt.loan_type || 'car'].placeholder}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Current Balance
              </label>
              <input
                type="number"
                min={0}
                value={newDebt.balance}
                onChange={(e) => setNewDebt({ ...newDebt, balance: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              />
            </div>
            {(newDebt.loan_type === 'loc' || newDebt.loan_type === 'heloc') && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Credit Limit (Optional)
                </label>
                <input
                  type="number"
                  min={0}
                  placeholder="e.g., 50000"
                  value={newDebt.credit_limit || ''}
                  onChange={(e) => setNewDebt({ ...newDebt, credit_limit: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                />
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                APR (%)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={newDebt.interest_rate}
                onChange={(e) => setNewDebt({ ...newDebt, interest_rate: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Minimum Payment / Mo
              </label>
              <input
                type="number"
                min={0}
                value={newDebt.minimum_payment}
                onChange={(e) => setNewDebt({ ...newDebt, minimum_payment: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              />
            </div>
          </div>
        </div>
      </Modal>

      {/* Credit Card Add/Edit Modal */}
      <Modal
        isOpen={showCardModal}
        onClose={() => {
          setShowCardModal(false);
          setEditingCardId(null);
        }}
        title={editingCardId ? 'Edit Credit Card' : 'Add Credit Card'}
        subtitle="Track balance, APR, and utilization impact"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setShowCardModal(false);
                setEditingCardId(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveCard}
              className="px-5 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-xl hover:bg-indigo-700"
            >
              {editingCardId ? 'Save Changes' : 'Save Card'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Card Name
            </label>
            <input
              type="text"
              placeholder="e.g., TD Cash Back Visa"
              value={newCard.card_name}
              onChange={(e) => setNewCard({ ...newCard, card_name: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Statement Balance
              </label>
              <input
                type="number"
                min={0}
                value={newCard.balance}
                onChange={(e) => setNewCard({ ...newCard, balance: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Purchase APR (%)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={newCard.apr}
                onChange={(e) => setNewCard({ ...newCard, apr: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Credit Limit
            </label>
            <input
              type="number"
              min={0}
              value={newCard.credit_limit}
              onChange={(e) => setNewCard({ ...newCard, credit_limit: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default DebtPayoffPlanner;
