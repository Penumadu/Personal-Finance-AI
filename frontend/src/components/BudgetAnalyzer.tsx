import React, { useState, useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  Cell,
} from 'recharts';
import {
  PieChart as PieChartIcon,
  Tag,
  Plus,
  X,
  FileUp,
  Loader2,
  Check,
  Search,
  Download,
  Pencil,
  Repeat,
  GripVertical,
  RotateCcw,
} from 'lucide-react';
import Card from './ui/Card';
import { PageHeader, SegmentedTabs } from './ui/PageHeader';
import {
  BentoKpiStrip,
  BentoFunnelCard,
  BentoFolderStatusRow,
  BentoFolderStatus,
  BentoDotSliderRow,
  BentoChannelBarsCard,
} from './ui/BentoPrimitives';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import { useAuth } from '../context/AuthContext';
import { useFinance, TransactionItem, RecurringBillItem } from '../context/FinanceContext';
import { useConfirm } from '../context/ConfirmContext';
import { useCardOrder } from '../lib/useCardOrder';
import {
  calculateFamilyCashFlow,
  getRecurringBillMonthlyAmount,
  getYearMonthKey,
  formatMonthKeyLabel,
  formatMoney,
  formatDateSafe,
  parseCsvRecords,
} from '../lib/financeMath';

type Transaction = TransactionItem;

const CATEGORIES = [
  'Housing',
  'Food',
  'Utilities',
  'Transportation',
  'Childcare & Family',
  'Insurance',
  'Healthcare',
  'Entertainment',
  'Shopping',
  'Other',
];

const FAMILY_BILL_PRESETS: Omit<RecurringBillItem, 'id'>[] = [
  { name: 'Groceries', category: 'Food', amount: '850', frequency: 'monthly', essential: true, dueDay: '1' },
  { name: 'Hydro / Electricity', category: 'Utilities', amount: '160', frequency: 'monthly', essential: true, dueDay: '15' },
  { name: 'Internet & Mobile', category: 'Utilities', amount: '150', frequency: 'monthly', essential: true, dueDay: '20' },
  { name: 'Auto Insurance', category: 'Insurance', amount: '220', frequency: 'monthly', essential: true, dueDay: '5' },
  { name: 'Childcare / School', category: 'Childcare & Family', amount: '450', frequency: 'monthly', essential: true, dueDay: '1' },
  { name: 'Streaming Bundle', category: 'Entertainment', amount: '55', frequency: 'monthly', essential: false, dueDay: '12' },
];

const BudgetAnalyzer: React.FC = () => {
  const { user } = useAuth();
  const confirm = useConfirm();
  const {
    transactions,
    recurringBills,
    budgets,
    mortgages,
    income,
    debts,
    creditCards,
    investments,
    preferences,
    canadaRates,
    rateShockBps,
    addTransaction,
    updateTransaction,
    addTransactionsBulk,
    removeTransaction: removeTransactionFromStore,
    addRecurringBill,
    updateRecurringBill,
    removeRecurringBill,
    updateBudgetLimit,
    addBudgetCategory,
    removeBudgetCategory,
  } = useFinance();

  const allCategories = useMemo(
    () => Array.from(new Set([...CATEGORIES, ...budgets.map((b) => b.category)])),
    [budgets]
  );

  const [newBudgetCat, setNewBudgetCat] = useState('');
  const [newBudgetLimit, setNewBudgetLimit] = useState('');

  const currency = preferences.currency;
  const {
    orderedItems: orderedBills,
    isCustomOrder: isBillOrderCustom,
    resetOrder: resetBillOrder,
    getDragProps: getBillDragProps,
    getDragClassName: getBillDragClassName,
  } = useCardOrder('recurring_bills', recurringBills, (b) => b.id, user?.uid);
  const currentMonthKey = getYearMonthKey();
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [activeTab, setActiveTab] = useState<'overview' | 'bills' | 'transactions' | 'budgets'>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');

  // Variable Expense Modal
  const [showAddTx, setShowAddTx] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [newTx, setNewTx] = useState<Partial<Transaction>>({
    date: new Date().toISOString().split('T')[0],
    description: '',
    amount: '',
    category: 'Food',
  });

  // Recurring Bill Modal
  const [showBillModal, setShowBillModal] = useState(false);
  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [newBill, setNewBill] = useState<Omit<RecurringBillItem, 'id'>>({
    name: '',
    category: 'Utilities',
    amount: '',
    frequency: 'monthly',
    essential: true,
    dueDay: '1',
  });

  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [editLimitValue, setEditLimitValue] = useState<string>('');
  const [budgetFolderFilter, setBudgetFolderFilter] = useState<'all' | BentoFolderStatus>('all');
  const [showAllBudgetSliders, setShowAllBudgetSliders] = useState(false);

  // Import State
  const [showImportModal, setShowImportModal] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [importedTransactions, setImportedTransactions] = useState<Transaction[]>([]);
  const [importStep, setImportStep] = useState<'upload' | 'review'>('upload');

  const availableMonths = useMemo(() => {
    const keys = new Set<string>([currentMonthKey]);
    transactions.forEach((tx) => {
      const k = (tx.date || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(k)) keys.add(k);
    });
    return Array.from(keys).sort().reverse();
  }, [transactions, currentMonthKey]);

  const monthTransactions = useMemo(() => {
    if (selectedMonth === 'ALL') return transactions;
    return transactions.filter((tx) => (tx.date || '').slice(0, 7) === selectedMonth);
  }, [transactions, selectedMonth]);

  const liquidSavings = useMemo(
    () => investments.filter((i) => i.type === 'savings').reduce((s, i) => s + (parseFloat(i.value) || 0), 0),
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
        monthKey: selectedMonth,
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
      selectedMonth,
      canadaRates,
      rateShockBps,
    ]
  );

  // CRUD handlers for variable transactions
  const openAddTx = () => {
    setEditingTxId(null);
    setNewTx({ date: new Date().toISOString().split('T')[0], description: '', amount: '', category: 'Food' });
    setShowAddTx(true);
  };

  const openEditTx = (tx: Transaction) => {
    setEditingTxId(tx.id);
    setNewTx({ ...tx });
    setShowAddTx(true);
  };

  const handleSaveTransaction = async () => {
    if (!newTx.description || !newTx.amount) return;
    try {
      const payload = {
        date: newTx.date || new Date().toISOString().split('T')[0],
        description: newTx.description,
        amount: newTx.amount,
        category: newTx.category || 'Food',
      };
      if (editingTxId) {
        await updateTransaction(editingTxId, payload);
      } else {
        await addTransaction(payload);
      }
      setEditingTxId(null);
      setShowAddTx(false);
    } catch (error) {
      console.error('Error saving transaction:', error);
      alert('Failed to save transaction.');
    }
  };

  const removeTransaction = async (id: string) => {
    const ok = await confirm({
      title: 'Delete Transaction',
      message: 'Are you sure you want to delete this transaction?',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await removeTransactionFromStore(id);
    } catch (error) {
      console.error('Error removing transaction:', error);
      alert('Failed to delete transaction. Please try again.');
    }
  };

  // CRUD handlers for recurring family bills
  const openAddBill = (preset?: Omit<RecurringBillItem, 'id'>) => {
    setEditingBillId(null);
    setNewBill(
      preset || {
        name: '',
        category: 'Utilities',
        amount: '',
        frequency: 'monthly',
        essential: true,
        dueDay: '1',
      }
    );
    setShowBillModal(true);
  };

  const openEditBill = (bill: RecurringBillItem) => {
    setEditingBillId(bill.id);
    const { id: _id, ...rest } = bill;
    setNewBill(rest);
    setShowBillModal(true);
  };

  const handleSaveBill = async () => {
    if (!newBill.name || !newBill.amount) return;
    try {
      if (editingBillId) {
        await updateRecurringBill(editingBillId, newBill);
      } else {
        await addRecurringBill(newBill);
      }
      setEditingBillId(null);
      setShowBillModal(false);
    } catch (error) {
      console.error('Error saving recurring bill:', error);
      alert('Failed to save recurring bill.');
    }
  };

  const handleDeleteBill = async (id: string) => {
    const ok = await confirm({
      title: 'Remove Recurring Bill',
      message: 'Are you sure you want to remove this recurring family bill?',
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await removeRecurringBill(id);
    } catch (error) {
      console.error('Error removing recurring bill:', error);
      alert('Failed to remove recurring bill. Please try again.');
    }
  };

  const saveLimit = async (category: string) => {
    setEditingCategory(null);
    try {
      await updateBudgetLimit(category, editLimitValue || '0');
    } catch (error) {
      console.error('Error saving budget:', error);
    }
  };

  const handleDeleteBudgetCategory = async (category: string) => {
    const ok = await confirm({
      title: 'Delete Budget Limit',
      message: `Are you sure you want to delete the budget limit for "${category}"?`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    if (editingCategory === category) setEditingCategory(null);
    try {
      await removeBudgetCategory(category);
    } catch (error) {
      console.error('Error deleting budget:', error);
      alert('Failed to delete budget category. Please try again.');
    }
  };

  const handleAddBudgetCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBudgetCat.trim()) return;
    try {
      await addBudgetCategory(newBudgetCat.trim(), newBudgetLimit || '500');
      setNewBudgetCat('');
      setNewBudgetLimit('');
    } catch (error) {
      console.error('Error adding budget category:', error);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    const formData = new FormData();
    for (let i = 0; i < files.length; i++) {
      formData.append('files', files[i]);
    }

    const apiBase = import.meta.env.VITE_API_URL || '';
    try {
      const response = await fetch(`${apiBase}/api/v1/cards/upload-statement`, {
        method: 'POST',
        body: formData,
      });
      if (!response.ok) throw new Error('Backend upload failed');
      const data = await response.json();
      setImportedTransactions(
        (data.transactions || []).map((tx: any) => ({ ...tx, amount: tx.amount.toString() }))
      );
      setImportStep('review');
    } catch {
      try {
        const allLocal: Transaction[] = [];
        for (let i = 0; i < files.length; i++) {
          const text = await files[i].text();
          allLocal.push(...parseCsvRecords(text));
        }
        if (allLocal.length === 0) {
          alert('No valid transactions found in the CSV file. Ensure it has Date, Description, and Amount columns.');
        } else {
          setImportedTransactions(allLocal);
          setImportStep('review');
        }
      } catch (fallbackErr) {
        console.error('Error parsing CSV locally:', fallbackErr);
        alert('Failed to parse CSV statement.');
      }
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const confirmImport = async () => {
    if (importedTransactions.length === 0) return;
    try {
      const existingKeys = new Set(
        transactions.map(
          (t) =>
            `${(t.date || '').slice(0, 10)}|${(t.description || '').trim().toLowerCase()}|${(parseFloat(t.amount) || 0).toFixed(2)}`
        )
      );
      const uniqueRows = importedTransactions.filter((tx) => {
        const key = `${(tx.date || '').slice(0, 10)}|${(tx.description || '').trim().toLowerCase()}|${(parseFloat(tx.amount) || 0).toFixed(2)}`;
        if (existingKeys.has(key)) return false;
        existingKeys.add(key);
        return true;
      });
      const skipped = importedTransactions.length - uniqueRows.length;
      if (uniqueRows.length > 0) {
        await addTransactionsBulk(uniqueRows.map(({ id: _id, ...rest }) => rest));
      }
      if (skipped > 0) {
        alert(
          uniqueRows.length > 0
            ? `Imported ${uniqueRows.length} new transaction(s) and skipped ${skipped} duplicate(s).`
            : `All ${skipped} transaction(s) were already imported — no duplicates added.`
        );
      }
      setShowImportModal(false);
      setImportedTransactions([]);
      setImportStep('upload');
    } catch (error) {
      console.error('Error importing:', error);
      alert('Failed to import transactions.');
    }
  };

  const monthDivisor = useMemo(() => {
    if (selectedMonth !== 'ALL') return 1;
    const distinctMonths = new Set(
      transactions
        .map((t) => (t.date || '').slice(0, 7))
        .filter((k) => /^\d{4}-\d{2}$/.test(k))
    ).size;
    return Math.max(1, distinctMonths);
  }, [selectedMonth, transactions]);

  const spendingByCategory = allCategories.map((category) => {
    const txSpent =
      monthTransactions
        .filter((tx) => tx.category === category)
        .reduce((sum, tx) => sum + (parseFloat(tx.amount) || 0), 0) / monthDivisor;
    const billsSpent = recurringBills
      .filter((b) => b.category === category)
      .reduce((sum, b) => sum + getRecurringBillMonthlyAmount(b), 0);
    const housingAdd = category === 'Housing' ? cashFlow.housingMonthly : 0;
    const spent = txSpent + billsSpent + housingAdd;

    const limit = parseFloat(budgets.find((b) => b.category === category)?.limit || '0') || 0;
    return { category, spent, limit, remaining: limit - spent };
  }).filter((item) => item.spent > 0 || item.limit > 0);

  const totalBudget = budgets.reduce((sum, b) => sum + (parseFloat(b.limit) || 0), 0);
  const budgetedOutflows = cashFlow.totalMonthlyExpenses - cashFlow.debtPaymentsMonthly;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Family Budget & Expenses"
        subtitle="Track monthly bills, variable spending, and see your exact surplus or deficit"
        icon={PieChartIcon}
        accent="emerald"
        actions={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              aria-label="Filter expenses by month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3.5 py-2 text-xs sm:text-sm font-semibold bg-white dark:bg-[#131722] border border-white/90 dark:border-slate-800 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] text-[#111827] dark:text-slate-100 rounded-2xl outline-none"
            >
              {availableMonths.map((mk) => (
                <option key={mk} value={mk}>
                  {formatMonthKeyLabel(mk)}
                </option>
              ))}
              <option value="ALL">All Months</option>
            </select>
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="px-3.5 py-2 bg-white dark:bg-[#131722] border border-white/90 dark:border-slate-800 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] text-[#111827] dark:text-slate-200 text-xs sm:text-sm rounded-2xl font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-2"
            >
              <FileUp className="w-4 h-4 text-[#7C4DFF]" aria-hidden="true" />
              <span>Import CSV</span>
            </button>
            <button
              type="button"
              onClick={openAddTx}
              className="px-4 py-2 bg-[#111827] dark:bg-[#7C4DFF] text-white text-xs sm:text-sm rounded-2xl font-semibold hover:opacity-95 transition-opacity shadow-sm flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add Expense</span>
            </button>
          </div>
        }
      />

      {/* Outcrowd Editorial Split Multi-Metric KPI Strip */}
      <BentoKpiStrip
        items={[
          {
            label: cashFlow.isDeficit ? 'Monthly Deficit' : 'Monthly Surplus',
            value: `${cashFlow.monthlyNetCashFlow > 0 ? '+' : ''}${formatMoney(cashFlow.monthlyNetCashFlow, currency)}`,
            badge: `${Math.abs(cashFlow.savingsRate).toFixed(1)}%`,
            badgeTone: cashFlow.isDeficit ? 'down' : 'up',
            caption: `${formatMonthKeyLabel(selectedMonth)}`,
            info: 'Remaining monthly cash flow after housing, debt minimums, recurring bills, and logged variable transactions for the selected month.',
          },
          {
            label: 'Total Monthly Outflows',
            value: formatMoney(cashFlow.totalMonthlyExpenses, currency),
            badge: `${cashFlow.effectiveIncomeUsed > 0 ? ((cashFlow.totalMonthlyExpenses / cashFlow.effectiveIncomeUsed) * 100).toFixed(0) : '0'}%`,
            badgeTone: 'neutral',
            caption: 'of monthly income',
            info: 'Sum of monthly housing carrying costs, debt minimum payments, recurring family bills, and variable transactions.',
          },
          {
            label: 'Total Budget Cap',
            value: formatMoney(totalBudget, currency),
            badge: `${budgets.length} guardrails`,
            badgeTone: 'purple',
            caption: 'monthly limits',
            info: 'Combined monthly spending ceiling across all your configured budget categories.',
          },
          {
            label: totalBudget - budgetedOutflows < 0 ? 'Over Budget' : 'Budget Headroom',
            value: formatMoney(Math.abs(totalBudget - budgetedOutflows), currency),
            badge: totalBudget > 0 ? `${((budgetedOutflows / totalBudget) * 100).toFixed(0)}% used` : '0%',
            badgeTone: totalBudget - budgetedOutflows < 0 ? 'down' : 'up',
            caption: totalBudget - budgetedOutflows < 0 ? 'exceeded cap' : 'remaining room',
            info: 'Difference between your total monthly budget cap and actual spending across budgeted categories this month.',
          },
        ]}
      />

      <SegmentedTabs
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'bills', label: `Recurring Bills (${recurringBills.length})` },
          { id: 'transactions', label: `Transactions (${monthTransactions.length})` },
          { id: 'budgets', label: 'Budget Limits' },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* Row 1: Monthly Income-to-Surplus Funnel + Category Goal Tracking Folders */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <BentoFunnelCard
              className="lg:col-span-7"
              title="Monthly Income-to-Surplus Funnel"
              info="Visualizes how your monthly income steps down through essential fixed costs and discretionary spending into net surplus or deficit."
              onExpand={() => setActiveTab('bills')}
              insightNote={
                <>
                  Essential needs consume{' '}
                  <strong>
                    {((cashFlow.essentialMonthly / Math.max(1, cashFlow.effectiveIncomeUsed)) * 100).toFixed(0)}%
                  </strong>{' '}
                  ({formatMoney(cashFlow.essentialMonthly, currency)}) while discretionary wants take{' '}
                  <strong>
                    {((cashFlow.discretionaryMonthly / Math.max(1, cashFlow.effectiveIncomeUsed)) * 100).toFixed(0)}%
                  </strong>{' '}
                  ({formatMoney(cashFlow.discretionaryMonthly, currency)}).
                </>
              }
              stages={(() => {
                const inc = Math.max(1, cashFlow.effectiveIncomeUsed);
                const postHouse = cashFlow.effectiveIncomeUsed - cashFlow.housingMonthly;
                const postBills = postHouse - cashFlow.recurringBillsMonthly;
                const varAndDebt = cashFlow.variableSpendingMonthly + cashFlow.debtPaymentsMonthly;
                return [
                  {
                    id: 'inc',
                    label: preferences.useNetIncome ? 'Net Income' : 'Gross Income',
                    valueFormatted: formatMoney(cashFlow.effectiveIncomeUsed, currency),
                    heightPct: 100,
                    isBaseline: true,
                  },
                  {
                    id: 'post-house',
                    label: 'Post-Housing',
                    valueFormatted: `${postHouse < 0 ? '-' : ''}${formatMoney(Math.abs(postHouse), currency)}`,
                    heightPct: Math.max(38, Math.min(86, (Math.max(0, postHouse) / inc) * 100)),
                    dropLabel: `${((cashFlow.housingMonthly / inc) * 100).toFixed(1)}%`,
                    isAdverse: postHouse < 0,
                  },
                  {
                    id: 'post-bills',
                    label: 'Post-Bills',
                    valueFormatted: `${postBills < 0 ? '-' : ''}${formatMoney(Math.abs(postBills), currency)}`,
                    heightPct: Math.max(26, Math.min(72, (Math.max(0, postBills) / inc) * 100)),
                    dropLabel: `${((cashFlow.recurringBillsMonthly / inc) * 100).toFixed(1)}%`,
                    isAdverse: postBills < 0,
                  },
                  {
                    id: 'net-cf',
                    label: cashFlow.isDeficit ? 'Deficit' : 'Net Retained',
                    valueFormatted: `${cashFlow.isDeficit ? '-' : ''}${formatMoney(Math.abs(cashFlow.monthlyNetCashFlow), currency)}`,
                    heightPct:
                      cashFlow.monthlyNetCashFlow > 0
                        ? Math.max(20, Math.min(54, (cashFlow.monthlyNetCashFlow / inc) * 100))
                        : 22,
                    dropLabel: `${((varAndDebt / inc) * 100).toFixed(1)}%`,
                    isAdverse: cashFlow.isDeficit,
                  },
                ];
              })()}
            />

            {/* Outcrowd Folder-Tab Category Goal Tracking Card */}
            <Card
              className="lg:col-span-5"
              title="Category Guardrail Tracking"
              onExpand={() => setActiveTab('budgets')}
            >
              {(() => {
                const tracked = spendingByCategory.filter((c) => c.limit > 0);
                const tot = Math.max(1, tracked.length);
                const withStatus = tracked.map((c) => {
                  const pct = (c.spent / Math.max(1, c.limit)) * 100;
                  const status: BentoFolderStatus =
                    c.spent > c.limit ? 'off_track' : pct >= 80 ? 'at_risk' : 'on_track';
                  return { ...c, pct, status };
                });
                const onPct = Math.round(
                  (withStatus.filter((c) => c.status === 'on_track').length / tot) * 100
                );
                const riskPct = Math.round(
                  (withStatus.filter((c) => c.status === 'at_risk').length / tot) * 100
                );
                const offPct = Math.max(0, 100 - onPct - riskPct);
                const filtered =
                  budgetFolderFilter === 'all'
                    ? withStatus
                    : withStatus.filter((c) => c.status === budgetFolderFilter);
                const visible = showAllBudgetSliders ? filtered : filtered.slice(0, 3);

                return (
                  <div className="space-y-5">
                    <BentoFolderStatusRow
                      onTrackPct={onPct}
                      atRiskPct={riskPct}
                      offTrackPct={offPct}
                      activeFilter={budgetFolderFilter}
                      onSelectFilter={setBudgetFolderFilter}
                    />
                    <div className="space-y-4">
                      {visible.map((c) => (
                        <BentoDotSliderRow
                          key={c.category}
                          item={{
                            id: c.category,
                            title: `${c.category} — Monthly Limit`,
                            currentFormatted: formatMoney(c.spent, currency),
                            targetFormatted: formatMoney(c.limit, currency),
                            progressPct: Math.min(100, c.pct),
                            status: c.status,
                            onClick: () => setActiveTab('budgets'),
                          }}
                        />
                      ))}
                      {visible.length === 0 && (
                        <p className="text-xs text-slate-400 text-center py-4">
                          No categories in this status bucket.
                        </p>
                      )}
                    </div>
                    {filtered.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setShowAllBudgetSliders((v) => !v)}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#F4F5F7] dark:bg-slate-800 hover:bg-[#EAECEF] text-xs font-semibold text-[#111827] dark:text-white transition-colors"
                      >
                        {showAllBudgetSliders ? 'Show top 3' : `View all (${filtered.length})`}
                      </button>
                    )}
                  </div>
                );
              })()}
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7">
              <Card title="Budget vs. Actual Family Spending" subtitle="Includes housing PITI+HOA, recurring bills & variable expenses">
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={spendingByCategory}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94A3B822" vertical={false} />
                      <XAxis dataKey="category" fontSize={11} stroke="#64748B" tickMargin={8} />
                      <YAxis
                        fontSize={11}
                        stroke="#64748B"
                        tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v))}
                      />
                      <Tooltip content={<ChartTooltip currency={currency} formatter={(v) => formatMoney(v, currency)} />} />
                      <Legend />
                      <Bar dataKey="limit" name="Budget Limit" fill="#E5DFFE" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="spent" name="Actual Spent" radius={[6, 6, 0, 0]}>
                        {spendingByCategory.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.spent > entry.limit ? '#FF4A22' : '#7C4DFF'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>

            <div className="lg:col-span-5">
              <BentoChannelBarsCard
                title="Spend by Category"
                info="Ranks your top spending categories for the selected month (combining housing, recurring bills, and logged transactions). Click a bar to filter transactions."
                currency={currency}
                onExpand={() => setActiveTab('transactions')}
                emptyText="No expenses recorded for this period."
                rows={[...spendingByCategory]
                  .filter((c) => c.spent > 0)
                  .sort((a, b) => b.spent - a.spent)
                  .slice(0, 5)
                  .map((c) => ({
                    id: c.category,
                    label: c.category,
                    value: Math.round(c.spent),
                    badge: `${((c.spent / Math.max(1, cashFlow.totalMonthlyExpenses)) * 100).toFixed(1)}%`,
                    icon: Tag,
                    iconTone: 'text-[#7C4DFF] bg-violet-50 dark:bg-violet-950/70 dark:text-violet-300',
                    onClick: () => {
                      setFilterCategory(c.category);
                      setActiveTab('transactions');
                    },
                  }))}
              />
            </div>
          </div>
        </div>
      )}

      {activeTab === 'bills' && (
        <div className="space-y-6">
          <Card
            title="Recurring Family Bills"
            subtitle={`Drag boxes to organize · Total: ${formatMoney(cashFlow.recurringBillsMonthly, currency)}/mo (${formatMoney(cashFlow.recurringBillsMonthly * 12, currency)}/yr)`}
            headerAction={
              <div className="flex items-center gap-2">
                {isBillOrderCustom && (
                  <button
                    type="button"
                    onClick={resetBillOrder}
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" /> Reset Order
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openAddBill()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-xl hover:bg-emerald-700 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Bill
                </button>
              </div>
            }
          >
            {/* Quick-Add Presets */}
            <div className="flex flex-wrap gap-2 mb-5 pb-4 border-b border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400 self-center mr-1">Quick add:</span>
              {FAMILY_BILL_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  onClick={() => openAddBill(preset)}
                  className="text-xs px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:text-emerald-700 transition-colors"
                >
                  + {preset.name}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
              {orderedBills.map((bill) => {
                const monthly = getRecurringBillMonthlyAmount(bill);
                return (
                  <div
                    key={bill.id}
                    {...getBillDragProps(bill.id)}
                    className={`p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 relative group flex flex-col justify-between ${
                      recurringBills.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''
                    } ${getBillDragClassName(bill.id)}`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                          <Repeat className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="font-semibold text-sm text-slate-900 dark:text-white">{bill.name}</h4>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {bill.category} · <span className="capitalize">{bill.frequency}</span>
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {recurringBills.length > 1 && (
                          <span
                            className="p-1 text-slate-300 dark:text-slate-600 group-hover:text-slate-400 cursor-grab"
                            title="Drag to reorder"
                            aria-hidden="true"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                        )}
                        <button type="button" onClick={() => openEditBill(bill)} className="p-1 text-slate-400 hover:text-blue-600 rounded" title="Edit bill">
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => void handleDeleteBill(bill.id)} className="p-1 text-slate-400 hover:text-red-600 rounded" title="Delete bill">
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          bill.essential
                            ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                            : 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300'
                        }`}
                      >
                        {bill.essential ? 'Essential' : 'Discretionary'}
                      </span>
                      <div className="text-right tabular-nums">
                        <span className="font-bold text-slate-900 dark:text-white">{formatMoney(monthly, currency, 2)}/mo</span>
                      </div>
                    </div>
                  </div>
                );
              })}
              {recurringBills.length === 0 && (
                <p className="col-span-full text-sm text-slate-400 text-center py-8">
                  No recurring bills yet. Use the presets above or click "Add Bill".
                </p>
              )}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'transactions' && (() => {
        const filteredTransactions = monthTransactions.filter((tx) => {
          const matchesSearch = !searchQuery || tx.description.toLowerCase().includes(searchQuery.toLowerCase());
          const matchesCat = filterCategory === 'ALL' || tx.category === filterCategory;
          return matchesSearch && matchesCat;
        });

        const exportCsv = () => {
          const csvCell = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
          const rows = [
            ['Date', 'Description', 'Category', 'Amount'],
            ...filteredTransactions.map((t) => [csvCell(t.date), csvCell(t.description), csvCell(t.category), csvCell(t.amount)]),
          ];
          const csv = rows.map((r) => r.join(',')).join('\n');
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `transactions_${selectedMonth}.csv`;
          a.click();
          URL.revokeObjectURL(url);
        };

        return (
          <Card title={`Transactions — ${formatMonthKeyLabel(selectedMonth)}`}>
            <div className="flex flex-col sm:flex-row gap-3 mb-4">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search merchant or description..."
                  className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                />
              </div>
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl"
              >
                <option value="ALL">All Categories</option>
                {allCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <button
                onClick={exportCsv}
                className="inline-flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Download className="w-4 h-4" /> Export CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700">
                    <th className="py-3 px-4 font-semibold text-xs uppercase text-slate-500 dark:text-slate-400">Date</th>
                    <th className="py-3 px-4 font-semibold text-xs uppercase text-slate-500 dark:text-slate-400">Description</th>
                    <th className="py-3 px-4 font-semibold text-xs uppercase text-slate-500 dark:text-slate-400">Category</th>
                    <th className="py-3 px-4 font-semibold text-xs uppercase text-slate-500 dark:text-slate-400 text-right">Amount</th>
                    <th className="py-3 px-4 font-semibold text-xs uppercase text-slate-500 dark:text-slate-400 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4 text-sm text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatDateSafe(tx.date)}
                      </td>
                      <td className="py-3 px-4 text-sm font-medium text-slate-900 dark:text-white">{tx.description}</td>
                      <td className="py-3 px-4 text-sm">
                        <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-full text-xs font-medium">
                          {tx.category}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-sm font-bold tabular-nums text-slate-900 dark:text-white text-right">
                        {formatMoney(parseFloat(tx.amount) || 0, currency, 2)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => openEditTx(tx)} className="text-slate-400 hover:text-blue-600 p-1 rounded" title="Edit transaction">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => void removeTransaction(tx.id)} className="text-slate-400 hover:text-red-600 p-1 rounded" title="Delete transaction">
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredTransactions.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        No matching transactions for {formatMonthKeyLabel(selectedMonth)}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        );
      })()}

      {activeTab === 'budgets' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddBudgetCategory}
            className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
          >
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Category Name
              </label>
              <input
                type="text"
                placeholder="e.g., Dining Out or Travel"
                value={newBudgetCat}
                onChange={(e) => setNewBudgetCat(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              />
            </div>
            <div className="w-full sm:w-44">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Monthly Limit
              </label>
              <input
                type="number"
                min={0}
                placeholder="500"
                value={newBudgetLimit}
                onChange={(e) => setNewBudgetLimit(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-slate-900 dark:bg-emerald-600 text-white text-sm font-semibold rounded-xl hover:opacity-95 transition-opacity inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" /> Add Limit
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {budgets.map((budget) => {
            const txSpent = monthTransactions
              .filter((tx) => tx.category === budget.category)
              .reduce((sum, tx) => sum + (parseFloat(tx.amount) || 0), 0);
            const billsSpent = recurringBills
              .filter((b) => b.category === budget.category)
              .reduce((sum, b) => sum + getRecurringBillMonthlyAmount(b), 0);
            const spent = txSpent + billsSpent + (budget.category === 'Housing' ? cashFlow.housingMonthly : 0);
            const limit = parseFloat(budget.limit) || 0;
            const percent = limit > 0 ? Math.min(100, (spent / limit) * 100) : 0;
            const isOver = limit > 0 && spent > limit;

            return (
              <Card key={budget.category} className={isOver ? 'border-red-300 dark:border-red-800' : ''}>
                <div className="flex justify-between items-start gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Tag className={`w-4 h-4 shrink-0 ${isOver ? 'text-red-500' : 'text-slate-400'}`} />
                    <h3 className="font-semibold text-slate-900 dark:text-white truncate">{budget.category}</h3>
                  </div>
                  {editingCategory === budget.category ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min={0}
                        value={editLimitValue}
                        onChange={(e) => setEditLimitValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void saveLimit(budget.category);
                          if (e.key === 'Escape') setEditingCategory(null);
                        }}
                        className="w-20 px-2 py-1 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg outline-none"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => void saveLimit(budget.category)}
                        className="text-emerald-600 dark:text-emerald-400 text-xs font-semibold hover:underline"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCategory(null)}
                        className="text-slate-400 hover:text-slate-600 text-xs font-semibold"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCategory(budget.category);
                          setEditLimitValue(budget.limit);
                        }}
                        className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-blue-600 tabular-nums mr-1"
                      >
                        Limit: {formatMoney(limit, currency)}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCategory(budget.category);
                          setEditLimitValue(budget.limit);
                        }}
                        className="p-1 text-slate-400 hover:text-blue-600 rounded"
                        aria-label={`Edit ${budget.category} limit`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteBudgetCategory(budget.category)}
                        className="p-1 text-slate-400 hover:text-red-600 rounded"
                        aria-label={`Delete ${budget.category} limit`}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex items-end gap-1.5 mb-2">
                  <span className={`text-2xl font-bold tabular-nums ${isOver ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white'}`}>
                    {formatMoney(spent, currency, 2)}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 mb-1">spent</span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2">
                  <div
                    className={`h-2 rounded-full ${isOver ? 'bg-red-500' : percent > 80 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                    style={{ width: `${percent}%` }}
                  />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 text-right">
                  {budget.category === 'Housing' && cashFlow.housingMonthly > 0
                    ? `Includes ${formatMoney(cashFlow.housingMonthly, currency)}/mo PITI+HOA · `
                    : billsSpent > 0
                    ? `Includes ${formatMoney(billsSpent, currency)}/mo bills · `
                    : ''}
                  {percent.toFixed(0)}% used
                </p>
              </Card>
            );
          })}
          </div>
        </div>
      )}

      {/* Add/Edit Variable Expense Modal */}
      <Modal
        isOpen={showAddTx}
        onClose={() => {
          setShowAddTx(false);
          setEditingTxId(null);
        }}
        title={editingTxId ? 'Edit Expense' : 'Add Expense'}
        subtitle="Log or update a variable transaction"
        footer={
          <>
            <button
              onClick={() => {
                setShowAddTx(false);
                setEditingTxId(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
            >
              Cancel
            </button>
            <button
              onClick={handleSaveTransaction}
              className="px-5 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-xl hover:bg-emerald-700"
            >
              {editingTxId ? 'Save Changes' : 'Save Expense'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Date</label>
            <input
              type="date"
              value={newTx.date}
              onChange={(e) => setNewTx({ ...newTx, date: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Description / Merchant</label>
            <input
              type="text"
              placeholder="e.g. Whole Foods"
              value={newTx.description}
              onChange={(e) => setNewTx({ ...newTx, description: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Amount</label>
            <input
              type="number"
              step="0.01"
              value={newTx.amount}
              onChange={(e) => setNewTx({ ...newTx, amount: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Category</label>
            <select
              value={newTx.category}
              onChange={(e) => setNewTx({ ...newTx, category: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            >
              {allCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Modal>

      {/* Add/Edit Recurring Family Bill Modal */}
      <Modal
        isOpen={showBillModal}
        onClose={() => {
          setShowBillModal(false);
          setEditingBillId(null);
        }}
        title={editingBillId ? 'Edit Recurring Bill' : 'Add Recurring Family Bill'}
        subtitle="Fixed or predictable household costs factored into monthly deficit/surplus"
        footer={
          <>
            <button
              onClick={() => {
                setShowBillModal(false);
                setEditingBillId(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
            >
              Cancel
            </button>
            <button
              onClick={handleSaveBill}
              className="px-5 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-xl hover:bg-emerald-700"
            >
              {editingBillId ? 'Save Changes' : 'Save Bill'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Bill Name</label>
            <input
              type="text"
              placeholder="e.g. Groceries, Childcare, Auto Insurance"
              value={newBill.name}
              onChange={(e) => setNewBill({ ...newBill, name: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Category</label>
              <select
                value={newBill.category}
                onChange={(e) => setNewBill({ ...newBill, category: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              >
                {allCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Frequency</label>
              <select
                value={newBill.frequency}
                onChange={(e) => setNewBill({ ...newBill, frequency: e.target.value as RecurringBillItem['frequency'] })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              >
                <option value="weekly">Weekly</option>
                <option value="biweekly">Bi-weekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Amount</label>
              <input
                type="number"
                step="0.01"
                value={newBill.amount}
                onChange={(e) => setNewBill({ ...newBill, amount: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Due Day (Optional)</label>
              <input
                type="number"
                min={1}
                max={31}
                value={newBill.dueDay || ''}
                onChange={(e) => setNewBill({ ...newBill, dueDay: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              />
            </div>
          </div>
          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={newBill.essential}
              onChange={(e) => setNewBill({ ...newBill, essential: e.target.checked })}
              className="h-4 w-4 accent-emerald-600"
            />
            <span>Essential family need (uncheck for discretionary wants)</span>
          </label>
        </div>
      </Modal>

      {/* CSV Statement Import Modal */}
      {showImportModal && (
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center z-[60] p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowImportModal(false);
              setImportStep('upload');
              setImportedTransactions([]);
            }
          }}
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">Import Credit Card Statements</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">Upload CSV files to automatically categorize transactions</p>
              </div>
              <button
                onClick={() => {
                  setShowImportModal(false);
                  setImportStep('upload');
                  setImportedTransactions([]);
                }}
                className="text-slate-400 hover:text-slate-600 p-2"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {importStep === 'upload' ? (
                <div className="flex flex-col items-center justify-center py-12 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl bg-slate-50 dark:bg-slate-800/40">
                  <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-950/60 rounded-full flex items-center justify-center mb-4">
                    {isUploading ? (
                      <Loader2 className="w-8 h-8 text-emerald-600 animate-spin" />
                    ) : (
                      <FileUp className="w-8 h-8 text-emerald-600" />
                    )}
                  </div>
                  <h4 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
                    {isUploading ? 'Parsing your statements...' : 'Select CSV Files'}
                  </h4>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 text-center max-w-xs">
                    Supported formats: Typical bank CSV exports with Date, Description, and Amount columns.
                  </p>
                  <label
                    className={`px-6 py-3 rounded-xl font-bold transition-all cursor-pointer ${
                      isUploading ? 'bg-slate-200 text-slate-500 cursor-not-allowed' : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-lg'
                    }`}
                  >
                    {isUploading ? 'Please wait...' : 'Choose Files'}
                    <input type="file" multiple accept=".csv" className="hidden" onChange={handleFileUpload} disabled={isUploading} />
                  </label>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/50 p-4 rounded-xl flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <Check className="w-5 h-5 text-emerald-600" />
                      <p className="text-sm text-emerald-800 dark:text-emerald-200">
                        Found <strong>{importedTransactions.length}</strong> transactions.
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium uppercase">Total Amount</p>
                      <p className="text-xl font-bold tabular-nums text-emerald-900 dark:text-emerald-100">
                        {formatMoney(
                          importedTransactions.reduce((sum, tx) => sum + (parseFloat(tx.amount.toString()) || 0), 0),
                          currency,
                          2
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-50 dark:bg-slate-800">
                        <tr>
                          <th className="py-3 px-4 font-semibold text-xs text-slate-600 dark:text-slate-300 uppercase">Date</th>
                          <th className="py-3 px-4 font-semibold text-xs text-slate-600 dark:text-slate-300 uppercase">Description</th>
                          <th className="py-3 px-4 font-semibold text-xs text-slate-600 dark:text-slate-300 uppercase">Category</th>
                          <th className="py-3 px-4 font-semibold text-xs text-slate-600 dark:text-slate-300 uppercase text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {importedTransactions.map((tx, idx) => (
                          <tr key={tx.id}>
                            <td className="py-3 px-4 text-sm text-slate-600 dark:text-slate-400">{tx.date}</td>
                            <td className="py-3 px-4 text-sm font-medium text-slate-900 dark:text-white truncate max-w-[200px]">{tx.description}</td>
                            <td className="py-3 px-4 text-sm">
                              <select
                                value={tx.category}
                                onChange={(e) => {
                                  const updated = [...importedTransactions];
                                  updated[idx].category = e.target.value;
                                  setImportedTransactions(updated);
                                }}
                                className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-xs"
                              >
                                {allCategories.map((cat) => (
                                  <option key={cat} value={cat}>
                                    {cat}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-3 px-4 text-sm font-bold tabular-nums text-slate-900 dark:text-white text-right">
                              {formatMoney(parseFloat(tx.amount) || 0, currency, 2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="p-6 border-t border-slate-100 dark:border-slate-800 flex justify-between gap-4">
              <button
                onClick={() => {
                  if (importStep === 'review') {
                    setImportStep('upload');
                    setImportedTransactions([]);
                  } else {
                    setShowImportModal(false);
                    setImportStep('upload');
                    setImportedTransactions([]);
                  }
                }}
                className="px-4 py-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 font-medium"
              >
                {importStep === 'review' ? 'Back' : 'Cancel'}
              </button>
              {importStep === 'review' && (
                <button
                  onClick={confirmImport}
                  className="px-6 py-2 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 transition-all shadow-lg"
                >
                  Import {importedTransactions.length} Transactions
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BudgetAnalyzer;
