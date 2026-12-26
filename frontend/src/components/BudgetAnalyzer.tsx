import React, { useState, useMemo } from 'react';
import {
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  PieChart as PieChartIcon,
  Tag,
  AlertTriangle,
  Plus,
  X,
  FileUp,
  Loader2,
  Check,
  Search,
  Download,
  Pencil,
  Repeat,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import Card from './ui/Card';
import { PageHeader, SegmentedTabs } from './ui/PageHeader';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import { useFinance, TransactionItem, RecurringBillItem } from '../context/FinanceContext';
import {
  calculateFamilyCashFlow,
  getRecurringBillMonthlyAmount,
  getYearMonthKey,
  formatMonthKeyLabel,
  formatMoney,
  formatDateSafe,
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

const COLORS = [
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#EC4899',
  '#06B6D4',
  '#14B8A6',
  '#F97316',
  '#6B7280',
];

const FAMILY_BILL_PRESETS: Omit<RecurringBillItem, 'id'>[] = [
  { name: 'Groceries', category: 'Food', amount: '850', frequency: 'monthly', essential: true, dueDay: '1' },
  { name: 'Hydro / Electricity', category: 'Utilities', amount: '160', frequency: 'monthly', essential: true, dueDay: '15' },
  { name: 'Internet & Mobile', category: 'Utilities', amount: '150', frequency: 'monthly', essential: true, dueDay: '20' },
  { name: 'Auto Insurance', category: 'Insurance', amount: '220', frequency: 'monthly', essential: true, dueDay: '5' },
  { name: 'Childcare / School', category: 'Childcare & Family', amount: '450', frequency: 'monthly', essential: true, dueDay: '1' },
  { name: 'Streaming Bundle', category: 'Entertainment', amount: '55', frequency: 'monthly', essential: false, dueDay: '12' },
];

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  Housing: ['rent', 'mortgage', 'lease', 'home depot', 'lowes', 'ikea', 'apartments', 'storage'],
  Transportation: ['uber', 'lyft', 'gas', 'shell', 'exxon', 'chevron', 'parking', 'transit', 'train', 'bus', 'airline', 'esso', 'petro'],
  Food: ['restaurant', 'cafe', 'grocery', 'whole foods', 'starbucks', 'mcdonald', 'subway', 'doordash', 'ubereats', 'costco', 'walmart', 'tim hortons', 'loblaws', 'metro', 'pizza'],
  'Childcare & Family': ['daycare', 'childcare', 'school', 'tuition', 'kids', 'baby', 'toy', 'camp'],
  Insurance: ['insurance', 'geico', 'intact', 'aviva', 'allstate', 'manulife', 'sun life'],
  Healthcare: ['pharmacy', 'cvs', 'walgreens', 'shoppers drug', 'doctor', 'hospital', 'medical', 'dental', 'clinic', 'gym'],
  Entertainment: ['netflix', 'spotify', 'cinema', 'movie', 'game', 'hulu', 'disney', 'steam', 'concert', 'theater'],
  Shopping: ['amazon', 'target', 'best buy', 'nike', 'apple', 'ebay', 'etsy', 'zara', 'sephora', 'indigo'],
  Utilities: ['electric', 'water', 'internet', 'verizon', 'rogers', 'bell', 'telus', 'comcast', 'at&t', 'hydro', 'utility'],
};

function categorizeLocal(description: string): string {
  const desc = description.toLowerCase();
  for (const [cat, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (keywords.some((k) => desc.includes(k))) return cat;
  }
  return 'Other';
}

function parseCsvLocally(text: string): Transaction[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ''));
  const dateIdx = Math.max(0, headers.findIndex((h) => h.includes('date') || h.includes('day')));
  const descIdx = Math.max(1, headers.findIndex((h) => h.includes('desc') || h.includes('merchant') || h.includes('payee')));
  const amtIdx = headers.findIndex((h) => h.includes('amount') || h.includes('debit') || h.includes('price') || h.includes('total'));
  const resolvedAmtIdx = amtIdx >= 0 ? amtIdx : headers.length - 1;

  const txs: Transaction[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length <= Math.max(dateIdx, descIdx, resolvedAmtIdx)) continue;
    const rawAmt = cols[resolvedAmtIdx].replace(/[^\d.-]/g, '');
    const amt = parseFloat(rawAmt);
    if (isNaN(amt)) continue;
    const desc = cols[descIdx] || 'Transaction';
    const descLower = desc.toLowerCase();
    if (['payment', 'thank you', 'autopay'].some((k) => descLower.includes(k)) && !descLower.includes('rent')) continue;
    txs.push({
      id: `local-${Date.now()}-${i}`,
      date: cols[dateIdx] || new Date().toISOString().split('T')[0],
      description: desc,
      amount: Math.abs(amt).toFixed(2),
      category: categorizeLocal(desc),
    });
  }
  return txs;
}

const BudgetAnalyzer: React.FC = () => {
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

  const [newBudgetCat, setNewBudgetCat] = useState('');
  const [newBudgetLimit, setNewBudgetLimit] = useState('');

  const currency = preferences.currency;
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
      }),
    [income, mortgages, recurringBills, transactions, debts, creditCards, preferences.effectiveTaxRate, preferences.useNetIncome, liquidSavings, selectedMonth]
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
    if (!confirm('Are you sure you want to delete this transaction?')) return;
    try {
      await removeTransactionFromStore(id);
    } catch (error) {
      console.error('Error removing transaction:', error);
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
    if (!confirm('Remove this recurring family bill?')) return;
    await removeRecurringBill(id);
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
    if (!confirm(`Delete budget limit for "${category}"?`)) return;
    if (editingCategory === category) setEditingCategory(null);
    try {
      await removeBudgetCategory(category);
    } catch (error) {
      console.error('Error deleting budget:', error);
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
          allLocal.push(...parseCsvLocally(text));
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
    }
  };

  const confirmImport = async () => {
    if (importedTransactions.length === 0) return;
    try {
      await addTransactionsBulk(importedTransactions.map(({ id: _id, ...rest }) => rest));
      setShowImportModal(false);
      setImportedTransactions([]);
      setImportStep('upload');
    } catch (error) {
      console.error('Error importing:', error);
      alert('Failed to import transactions.');
    }
  };

  const spendingByCategory = CATEGORIES.map((category) => {
    const txSpent = monthTransactions
      .filter((tx) => tx.category === category)
      .reduce((sum, tx) => sum + (parseFloat(tx.amount) || 0), 0);
    const billsSpent = recurringBills
      .filter((b) => b.category === category)
      .reduce((sum, b) => sum + getRecurringBillMonthlyAmount(b), 0);
    const housingAdd = category === 'Housing' ? cashFlow.housingMonthly : 0;
    const spent = txSpent + billsSpent + housingAdd;

    const limit = parseFloat(budgets.find((b) => b.category === category)?.limit || '0') || 0;
    return { category, spent, limit, remaining: limit - spent };
  }).filter((item) => item.spent > 0 || item.limit > 0);

  const totalBudget = budgets.reduce((sum, b) => sum + (parseFloat(b.limit) || 0), 0);
  const pieData = spendingByCategory
    .map((item) => ({ name: item.category, value: Math.round(item.spent) }))
    .filter((item) => item.value > 0);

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
              className="px-3 py-2 text-sm font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg outline-none"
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
              className="px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm rounded-lg font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-2"
            >
              <FileUp className="w-4 h-4" aria-hidden="true" />
              <span>Import CSV</span>
            </button>
            <button
              type="button"
              onClick={openAddTx}
              className="px-4 py-2 bg-slate-900 dark:bg-emerald-600 text-white text-sm rounded-lg font-semibold hover:bg-slate-800 dark:hover:bg-emerald-700 transition-colors flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add Expense</span>
            </button>
          </div>
        }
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
        <div className="space-y-6">
          {/* Family Monthly Cash Flow & Deficit/Surplus Verdict Banner */}
          <div
            role="status"
            className={`p-5 rounded-xl border ${
              cashFlow.isDeficit
                ? 'bg-red-50/90 dark:bg-red-950/35 border-red-200 dark:border-red-900/70'
                : 'bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/70'
            }`}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div
                  className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                    cashFlow.isDeficit ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white'
                  }`}
                  aria-hidden="true"
                >
                  {cashFlow.isDeficit ? <TrendingDown className="w-5 h-5" /> : <TrendingUp className="w-5 h-5" />}
                </div>
                <div>
                  <p
                    className={`text-xs font-bold uppercase tracking-wider ${
                      cashFlow.isDeficit ? 'text-red-700 dark:text-red-300' : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {formatMonthKeyLabel(selectedMonth)} — {cashFlow.isDeficit ? 'Monthly Family Deficit' : 'Monthly Family Surplus'}
                  </p>
                  <p
                    className={`text-2xl sm:text-3xl font-heading font-bold tabular-nums mt-0.5 ${
                      cashFlow.isDeficit ? 'text-red-900 dark:text-red-100' : 'text-emerald-900 dark:text-emerald-100'
                    }`}
                  >
                    {cashFlow.isDeficit
                      ? `-${formatMoney(cashFlow.monthlyDeficitAmount, currency)}/mo`
                      : `+${formatMoney(cashFlow.monthlySurplusAmount, currency)}/mo`}
                    <span className="text-sm font-medium opacity-80 ml-2">
                      ({cashFlow.isDeficit ? '-' : '+'}
                      {formatMoney(Math.abs(cashFlow.annualNetCashFlow), currency)}/yr)
                    </span>
                  </p>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                    {preferences.useNetIncome ? 'After-tax net income' : 'Gross income'}:{' '}
                    <strong className="tabular-nums">{formatMoney(cashFlow.effectiveIncomeUsed, currency)}</strong> − Total family outflows:{' '}
                    <strong className="tabular-nums">{formatMoney(cashFlow.totalMonthlyExpenses, currency)}</strong>
                    {cashFlow.isDeficit && cashFlow.deficitRunwayMonths !== null
                      ? ` · Savings runway: ~${cashFlow.deficitRunwayMonths.toFixed(1)} months`
                      : ` · Savings rate: ${cashFlow.savingsRate.toFixed(1)}%`}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0 text-xs">
                {[
                  { label: 'Housing (All-in)', val: cashFlow.housingMonthly },
                  { label: 'Recurring Bills', val: cashFlow.recurringBillsMonthly },
                  { label: 'Variable Spend', val: cashFlow.variableSpendingMonthly },
                  { label: 'Debt Minimums', val: cashFlow.debtPaymentsMonthly },
                ].map((b) => (
                  <div
                    key={b.label}
                    className="px-3 py-2 rounded-xl bg-white/80 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-700/60"
                  >
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold">{b.label}</p>
                    <p className="font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">{formatMoney(b.val, currency)}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card>
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Total Outflows</p>
                  <p className="text-2xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                    {formatMoney(cashFlow.totalMonthlyExpenses, currency)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Total Budget</p>
                  <p className="text-2xl font-heading font-bold tabular-nums text-blue-600 dark:text-blue-400 mt-1">
                    {formatMoney(totalBudget, currency)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {totalBudget - cashFlow.totalMonthlyExpenses < 0 ? 'Over Budget' : 'Budget Remaining'}
                  </p>
                  <p
                    className={`text-2xl font-heading font-bold tabular-nums mt-1 ${
                      totalBudget - cashFlow.totalMonthlyExpenses < 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {formatMoney(Math.abs(totalBudget - cashFlow.totalMonthlyExpenses), currency)}
                  </p>
                </Card>
              </div>

              <Card title="Budget vs. Actual Family Spending" subtitle="Includes housing PITI+HOA, recurring bills & variable expenses">
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={spendingByCategory}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94A3B822" vertical={false} />
                      <XAxis dataKey="category" fontSize={11} stroke="#64748B" tickMargin={8} />
                      <YAxis fontSize={11} stroke="#64748B" tickFormatter={(v) => `$${v}`} />
                      <Tooltip content={<ChartTooltip formatter={(v) => formatMoney(v, currency)} />} />
                      <Legend />
                      <Bar dataKey="limit" name="Budget Limit" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="spent" name="Actual Spent" radius={[4, 4, 0, 0]}>
                        {spendingByCategory.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.spent > entry.limit ? '#EF4444' : '#10B981'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>

            <div className="space-y-6">
              <Card title="Spending Breakdown">
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={pieData} cx="50%" cy="50%" innerRadius={52} outerRadius={78} paddingAngle={2} dataKey="value">
                        {pieData.map((_, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip content={<ChartTooltip formatter={(v) => formatMoney(v, currency)} />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 space-y-2 max-h-48 overflow-y-auto">
                  {[...pieData]
                    .sort((a, b) => b.value - a.value)
                    .map((item, index) => (
                      <div key={item.name} className="flex items-center justify-between text-xs sm:text-sm">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
                          <span className="text-slate-600 dark:text-slate-300">{item.name}</span>
                        </div>
                        <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                          {formatMoney(item.value, currency)}
                        </span>
                      </div>
                    ))}
                </div>
              </Card>

              {/* Essential vs Discretionary (50/30/20) */}
              <Card title="50 / 30 / 20 Family Rule" subtitle="Based on net take-home pay">
                {(() => {
                  const base = cashFlow.effectiveIncomeUsed > 0 ? cashFlow.effectiveIncomeUsed : Math.max(1, cashFlow.totalMonthlyExpenses);
                  const needsPct = (cashFlow.essentialMonthly / base) * 100;
                  const wantsPct = (cashFlow.discretionaryMonthly / base) * 100;
                  const savingsPct = Math.max(0, (cashFlow.monthlyNetCashFlow / base) * 100);
                  const rows = [
                    { label: 'Essential Needs (Target 50%)', pct: needsPct, amt: cashFlow.essentialMonthly, color: 'bg-blue-500' },
                    { label: 'Wants / Variable (Target 30%)', pct: wantsPct, amt: cashFlow.discretionaryMonthly, color: 'bg-purple-500' },
                    { label: 'Savings / Surplus (Target 20%)', pct: savingsPct, amt: cashFlow.monthlySurplusAmount, color: 'bg-emerald-500' },
                  ];
                  return (
                    <div className="space-y-3">
                      {rows.map((r) => (
                        <div key={r.label} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-medium text-slate-700 dark:text-slate-300">{r.label}</span>
                            <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                              {r.pct.toFixed(0)}% ({formatMoney(r.amt, currency)})
                            </span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div className={`h-2 ${r.color} rounded-full`} style={{ width: `${Math.min(100, r.pct)}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </Card>

              <Card title="Category Alerts">
                <div className="space-y-2">
                  {spendingByCategory.filter((c) => c.limit > 0 && c.spent > c.limit).length > 0 ? (
                    spendingByCategory
                      .filter((c) => c.limit > 0 && c.spent > c.limit)
                      .map((c) => (
                        <div key={c.category} className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 p-2.5 rounded-lg">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>
                            Over budget in <strong>{c.category}</strong> by {formatMoney(c.spent - c.limit, currency)}.
                          </span>
                        </div>
                      ))
                  ) : (
                    <p className="text-sm text-emerald-600 dark:text-emerald-400">
                      All categories are within your monthly budget limits.
                    </p>
                  )}
                </div>
              </Card>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'bills' && (
        <div className="space-y-6">
          <Card
            title="Recurring Family Bills"
            subtitle={`Total: ${formatMoney(cashFlow.recurringBillsMonthly, currency)}/mo (${formatMoney(cashFlow.recurringBillsMonthly * 12, currency)}/yr)`}
            headerAction={
              <button
                onClick={() => openAddBill()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-xl hover:bg-emerald-700 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" /> Add Bill
              </button>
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

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {recurringBills.map((bill) => {
                const monthly = getRecurringBillMonthlyAmount(bill);
                return (
                  <div
                    key={bill.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 relative group"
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
                        <button onClick={() => openEditBill(bill)} className="p-1 text-slate-400 hover:text-blue-600 rounded" title="Edit bill">
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => handleDeleteBill(bill.id)} className="p-1 text-slate-400 hover:text-red-600 rounded" title="Delete bill">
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
          const rows = [
            ['Date', 'Description', 'Category', 'Amount'],
            ...filteredTransactions.map((t) => [t.date, `"${t.description.replace(/"/g, '""')}"`, t.category, t.amount]),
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
                {CATEGORIES.map((cat) => (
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
                          <button onClick={() => openEditTx(tx)} className="text-slate-400 hover:text-blue-600 p-1 rounded" title="Edit transaction">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => removeTransaction(tx.id)} className="text-slate-400 hover:text-red-600 p-1 rounded" title="Delete transaction">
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
              {CATEGORIES.map((cat) => (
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
                {CATEGORIES.map((cat) => (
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
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">Import Credit Card Statements</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">Upload CSV files to automatically categorize transactions</p>
              </div>
              <button onClick={() => setShowImportModal(false)} className="text-slate-400 hover:text-slate-600 p-2">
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
                                {CATEGORIES.map((cat) => (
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
                  setImportStep('upload');
                  setImportedTransactions([]);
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
