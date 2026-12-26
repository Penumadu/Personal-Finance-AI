import React, { useState } from 'react';
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { PieChart as PieChartIcon, Tag, AlertTriangle, Plus, X, FileUp, Loader2, Check, Search, Download, Pencil } from 'lucide-react';
import Card from './ui/Card';
import { PageHeader, SegmentedTabs } from './ui/PageHeader';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import { useFinance, TransactionItem } from '../context/FinanceContext';
import { getMonthlyIncome, getPropertyMonthlyExpenses } from '../lib/financeMath';

type Transaction = TransactionItem;

const CATEGORIES = [
  'Housing', 'Transportation', 'Food', 'Healthcare', 'Entertainment', 'Shopping', 'Utilities', 'Other'
];

const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#06B6D4', '#6B7280'];

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  Housing: ['rent', 'mortgage', 'lease', 'home depot', 'lowes', 'ikea', 'apartments', 'storage'],
  Transportation: ['uber', 'lyft', 'gas', 'shell', 'exxon', 'chevron', 'parking', 'transit', 'train', 'bus', 'airline', 'esso', 'petro'],
  Food: ['restaurant', 'cafe', 'grocery', 'whole foods', 'starbucks', 'mcdonald', 'subway', 'doordash', 'ubereats', 'costco', 'walmart', 'tim hortons', 'loblaws', 'metro', 'pizza'],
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
    budgets,
    mortgages,
    income,
    addTransaction,
    updateTransaction,
    addTransactionsBulk,
    removeTransaction: removeTransactionFromStore,
    updateBudgetLimit,
  } = useFinance();
  const [activeTab, setActiveTab] = useState<'overview' | 'transactions' | 'budgets'>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');

  const [showAddTx, setShowAddTx] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [newTx, setNewTx] = useState<Partial<Transaction>>({
    date: new Date().toISOString().split('T')[0],
    description: '',
    amount: '',
    category: 'Food'
  });

  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [editLimitValue, setEditLimitValue] = useState<string>('');

  // Import State
  const [showImportModal, setShowImportModal] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [importedTransactions, setImportedTransactions] = useState<Transaction[]>([]);
  const [importStep, setImportStep] = useState<'upload' | 'review'>('upload');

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

  const handleAddTransaction = async () => {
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
      setNewTx({ date: new Date().toISOString().split('T')[0], description: '', amount: '', category: 'Food' });
    } catch (error) {
      console.error("Error saving transaction: ", error);
      alert("Failed to save transaction.");
    }
  };

  const removeTransaction = async (id: string) => {
    if (!confirm('Are you sure you want to delete this transaction?')) return;
    try {
      await removeTransactionFromStore(id);
    } catch (error) {
      console.error("Error removing transaction: ", error);
    }
  };

  const saveLimit = async (category: string) => {
    setEditingCategory(null);
    try {
      await updateBudgetLimit(category, editLimitValue);
    } catch (error) {
      console.error('Error saving budget:', error);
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
      // Graceful client-side CSV fallback when backend is not running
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
      await addTransactionsBulk(
        importedTransactions.map(({ id: _id, ...rest }) => rest)
      );
      setShowImportModal(false);
      setImportedTransactions([]);
      setImportStep('upload');
    } catch (error) {
      console.error('Error importing:', error);
      alert('Failed to import transactions.');
    }
  };

  const totalMortgagePayment = mortgages.reduce((sum, m) => sum + getPropertyMonthlyExpenses(m).totalMonthly, 0);
  const totalSpent = transactions.reduce((sum, tx) => sum + parseFloat(tx.amount), 0) + totalMortgagePayment;
  const totalBudget = budgets.reduce((sum, b) => sum + parseFloat(b.limit), 0);

  const spendingByCategory = CATEGORIES.map(category => {
    let spent = transactions
      .filter(tx => tx.category === category)
      .reduce((sum, tx) => sum + parseFloat(tx.amount), 0);
    
    if (category === 'Housing') {
      spent += totalMortgagePayment;
    }

    const limit = parseFloat(budgets.find(b => b.category === category)?.limit || '0');
    return { category, spent, limit, remaining: limit - spent };
  }).filter(item => item.spent > 0 || item.limit > 0);

  const pieData = spendingByCategory.map(item => ({
    name: item.category,
    value: item.spent
  })).filter(item => item.value > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Budget Analyzer"
        subtitle="Track spending, 50/30/20 allocation, and statement imports"
        icon={PieChartIcon}
        accent="emerald"
        actions={
          <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => setShowImportModal(true)}
              className="w-full sm:w-auto px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm rounded-xl font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-2"
            >
              <FileUp className="w-4 h-4" />
              Import CSV
            </button>
            <button
              onClick={openAddTx}
              className="w-full sm:w-auto px-4 py-2.5 bg-emerald-600 text-white text-sm rounded-xl font-semibold hover:bg-emerald-700 transition-colors shadow-sm flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Add Expense
            </button>
          </div>
        }
      />

      <SegmentedTabs
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'transactions', label: 'Transactions' },
          { id: 'budgets', label: 'Budget Limits' },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card className="bg-gradient-to-br from-emerald-50 to-emerald-100 p-4">
                <p className="text-sm text-emerald-600 font-medium">Total Spent</p>
                <p className="text-2xl font-bold text-emerald-900 mt-1">${totalSpent.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              </Card>
              <Card className="bg-gradient-to-br from-blue-50 to-blue-100 p-4">
                <p className="text-sm text-blue-600 font-medium">Total Budget</p>
                <p className="text-2xl font-bold text-blue-900 mt-1">${totalBudget.toLocaleString()}</p>
              </Card>
              <Card className={`bg-gradient-to-br p-4 ${totalBudget - totalSpent < 0 ? 'from-red-50 to-red-100' : 'from-indigo-50 to-indigo-100'}`}>
                <p className={`text-sm font-medium ${totalBudget - totalSpent < 0 ? 'text-red-600' : 'text-indigo-600'}`}>Remaining</p>
                <p className={`text-2xl font-bold mt-1 ${totalBudget - totalSpent < 0 ? 'text-red-900' : 'text-indigo-900'}`}>
                  ${Math.abs(totalBudget - totalSpent).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  {totalBudget - totalSpent < 0 && ' (Over)'}
                </p>
              </Card>
            </div>

            <Card title="Budget vs Spending">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={spendingByCategory}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="category" fontSize={12} tickMargin={10} />
                    <YAxis fontSize={12} tickFormatter={(v) => `$${v}`} />
                    <Tooltip content={<ChartTooltip />} />
                    <Legend />
                    <Bar dataKey="limit" name="Budget Limit" fill="#E5E7EB" radius={[4, 4, 0, 0]} />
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
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={2} dataKey="value">
                      {pieData.map((_, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-4 space-y-2">
                {pieData.sort((a, b) => b.value - a.value).map((item, index) => (
                  <div key={index} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
                      <span className="text-gray-600">{item.name}</span>
                    </div>
                    <span className="font-semibold">${item.value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="bg-amber-50 border-amber-200">
              <h3 className="font-semibold text-amber-900 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5" /> Insights
              </h3>
              <div className="mt-3 space-y-2">
                {spendingByCategory.filter(c => c.spent > c.limit).length > 0 ? (
                  spendingByCategory.filter(c => c.spent > c.limit).map(c => (
                    <p key={c.category} className="text-sm text-amber-800">
                      You are over budget in <strong>{c.category}</strong> by ${(c.spent - c.limit).toLocaleString()}.
                    </p>
                  ))
                ) : (
                  <p className="text-sm text-emerald-700">You are within budget for all active categories. Great job!</p>
                )}
              </div>
            </Card>

            {/* 50/30/20 Rule Analysis */}
            {(() => {
              const monthlyInc = getMonthlyIncome(income);
              const needsCats = ['Housing', 'Food', 'Transportation', 'Utilities', 'Healthcare'];
              const wantsCats = ['Entertainment', 'Shopping', 'Other'];
              const needsSpent = spendingByCategory.filter(c => needsCats.includes(c.category)).reduce((s, c) => s + c.spent, 0);
              const wantsSpent = spendingByCategory.filter(c => wantsCats.includes(c.category)).reduce((s, c) => s + c.spent, 0);
              const savingsAmt = Math.max(0, monthlyInc - totalSpent);
              const base = monthlyInc > 0 ? monthlyInc : Math.max(1, totalSpent);
              const rows = [
                { label: 'Needs (Target 50%)', pct: (needsSpent / base) * 100, amt: needsSpent, target: 50, color: 'bg-blue-500' },
                { label: 'Wants (Target 30%)', pct: (wantsSpent / base) * 100, amt: wantsSpent, target: 30, color: 'bg-purple-500' },
                { label: 'Savings (Target 20%)', pct: (savingsAmt / base) * 100, amt: savingsAmt, target: 20, color: 'bg-emerald-500' },
              ];
              return (
                <Card title="50 / 30 / 20 Rule" subtitle="Needs vs Wants vs Savings">
                  <div className="space-y-3">
                    {rows.map((r) => (
                      <div key={r.label} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-gray-700">{r.label}</span>
                          <span className="font-bold text-gray-900">{r.pct.toFixed(0)}% (${Math.round(r.amt).toLocaleString()})</span>
                        </div>
                        <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                          <div className={`h-2 ${r.color} rounded-full`} style={{ width: `${Math.min(100, r.pct)}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              );
            })()}
          </div>
        </div>
      )}

      {activeTab === 'transactions' && (() => {
        const filteredTransactions = transactions.filter((tx) => {
          const matchesSearch = !searchQuery || tx.description.toLowerCase().includes(searchQuery.toLowerCase());
          const matchesCat = filterCategory === 'ALL' || tx.category === filterCategory;
          return matchesSearch && matchesCat;
        });

        const exportCsv = () => {
          const rows = [['Date', 'Description', 'Category', 'Amount'], ...filteredTransactions.map((t) => [t.date, `"${t.description.replace(/"/g, '""')}"`, t.category, t.amount])];
          const csv = rows.map((r) => r.join(',')).join('\n');
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `transactions_${new Date().toISOString().split('T')[0]}.csv`;
          a.click();
          URL.revokeObjectURL(url);
        };

        return (
        <Card title="Recent Transactions">
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search merchant or description..."
                className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg focus:ring-2 focus:ring-emerald-500/20 outline-none"
              />
            </div>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
            >
              <option value="ALL">All Categories</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            <button
              onClick={exportCsv}
              className="inline-flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
            >
              <Download className="w-4 h-4" /> Export CSV
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="py-3 px-4 font-semibold text-sm text-gray-600">Date</th>
                  <th className="py-3 px-4 font-semibold text-sm text-gray-600">Description</th>
                  <th className="py-3 px-4 font-semibold text-sm text-gray-600">Category</th>
                  <th className="py-3 px-4 font-semibold text-sm text-gray-600 text-right">Amount</th>
                  <th className="py-3 px-4 font-semibold text-sm text-gray-600 text-center">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredTransactions.map(tx => (
                  <tr key={tx.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                    <td className="py-3 px-4 text-sm text-gray-500">{new Date(tx.date).toLocaleDateString()}</td>
                    <td className="py-3 px-4 text-sm font-medium text-gray-900">{tx.description}</td>
                    <td className="py-3 px-4 text-sm">
                      <span className="px-2 py-1 bg-gray-100 text-gray-600 rounded text-xs font-medium">
                        {tx.category}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-sm font-bold text-gray-900 text-right">${parseFloat(tx.amount).toFixed(2)}</td>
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
                    <td colSpan={5} className="py-8 text-center text-gray-500">No matching transactions found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
        );
      })()}

      {activeTab === 'budgets' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {budgets.map(budget => {
            const txSpent = transactions.filter(tx => tx.category === budget.category).reduce((sum, tx) => sum + (parseFloat(tx.amount) || 0), 0);
            const spent = budget.category === 'Housing' ? txSpent + totalMortgagePayment : txSpent;
            const limit = parseFloat(budget.limit) || 0;
            const percent = limit > 0 ? Math.min(100, (spent / limit) * 100) : 0;
            const isOver = spent > limit;
            
            return (
              <Card key={budget.category} className={isOver ? 'border-red-200' : ''}>
                <div className="flex justify-between items-start mb-2">
                  <div className="flex items-center gap-2">
                    <Tag className={`w-4 h-4 ${isOver ? 'text-red-500' : 'text-gray-400'}`} />
                    <h3 className="font-semibold text-gray-900">{budget.category}</h3>
                  </div>
                  {editingCategory === budget.category ? (
                    <div className="flex items-center gap-2">
                      <input 
                        type="number" 
                        value={editLimitValue} 
                        onChange={e => setEditLimitValue(e.target.value)}
                        className="w-20 px-2 py-1 text-sm border border-gray-300 rounded"
                        autoFocus
                      />
                      <button onClick={() => saveLimit(budget.category)} className="text-emerald-600 text-sm font-medium hover:underline">Save</button>
                    </div>
                  ) : (
                    <button onClick={() => { setEditingCategory(budget.category); setEditLimitValue(budget.limit); }} className="text-xs font-medium text-gray-500 hover:text-blue-600">
                      Limit: ${limit.toLocaleString()}
                    </button>
                  )}
                </div>
                <div className="flex items-end gap-1 mb-2">
                  <span className={`text-2xl font-bold ${isOver ? 'text-red-600' : 'text-gray-900'}`}>${spent.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  <span className="text-sm text-gray-500 mb-1">spent</span>
                </div>
                <div className="w-full bg-gray-100 rounded-full h-2">
                  <div 
                    className={`h-2 rounded-full ${isOver ? 'bg-red-500' : percent > 80 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                    style={{ width: `${percent}%` }}
                  />
                </div>
                <p className="text-xs text-gray-500 mt-2 text-right">
                  {budget.category === 'Housing' && totalMortgagePayment > 0
                    ? `Includes $${Math.round(totalMortgagePayment).toLocaleString()}/mo mortgage, tax, insurance & HOA · `
                    : ''}
                  {percent.toFixed(0)}% used
                </p>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={showAddTx}
        onClose={() => { setShowAddTx(false); setEditingTxId(null); }}
        title={editingTxId ? 'Edit Expense' : 'Add Expense'}
        subtitle="Log or update a transaction in your budget tracking"
        footer={
          <>
            <button onClick={() => { setShowAddTx(false); setEditingTxId(null); }} className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl">Cancel</button>
            <button onClick={handleAddTransaction} className="px-5 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-xl hover:bg-emerald-700">{editingTxId ? 'Save Changes' : 'Save Expense'}</button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Date</label>
            <input type="date" value={newTx.date} onChange={(e) => setNewTx({...newTx, date: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Description / Merchant</label>
            <input type="text" placeholder="e.g. Whole Foods" value={newTx.description} onChange={(e) => setNewTx({...newTx, description: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Amount ($)</label>
            <input type="number" step="0.01" value={newTx.amount} onChange={(e) => setNewTx({...newTx, amount: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Category</label>
            <select value={newTx.category} onChange={(e) => setNewTx({...newTx, category: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none">
              {CATEGORIES.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
        </div>
      </Modal>
      {showImportModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-6 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold text-gray-900">Import Credit Card Statements</h3>
                <p className="text-sm text-gray-500">Upload CSV files to automatically categorize transactions</p>
              </div>
              <button onClick={() => setShowImportModal(false)} className="text-gray-400 hover:text-gray-600 p-2">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {importStep === 'upload' ? (
                <div className="flex flex-col items-center justify-center py-12 border-2 border-dashed border-gray-300 rounded-2xl bg-gray-50">
                  <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mb-4">
                    {isUploading ? (
                      <Loader2 className="w-8 h-8 text-emerald-600 animate-spin" />
                    ) : (
                      <FileUp className="w-8 h-8 text-emerald-600" />
                    )}
                  </div>
                  <h4 className="text-lg font-semibold text-gray-900 mb-2">
                    {isUploading ? 'Parsing your statements...' : 'Select CSV Files'}
                  </h4>
                  <p className="text-sm text-gray-500 mb-6 text-center max-w-xs">
                    Supported formats: Typical bank CSV exports with Date, Description, and Amount columns.
                  </p>
                  <label className={`px-6 py-3 rounded-lg font-bold transition-all cursor-pointer ${isUploading ? 'bg-gray-200 text-gray-500 cursor-not-allowed' : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-lg hover:shadow-emerald-200'}`}>
                    {isUploading ? 'Please wait...' : 'Choose Files'}
                    <input 
                      type="file" 
                      multiple 
                      accept=".csv" 
                      className="hidden" 
                      onChange={handleFileUpload}
                      disabled={isUploading}
                    />
                  </label>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="bg-emerald-50 border border-emerald-100 p-4 rounded-lg flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <Check className="w-5 h-5 text-emerald-600" />
                      <p className="text-sm text-emerald-800">
                        Found <strong>{importedTransactions.length}</strong> transactions.
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-emerald-600 font-medium uppercase tracking-wider">Total Amount</p>
                      <p className="text-xl font-bold text-emerald-900">
                        ${importedTransactions.reduce((sum, tx) => sum + parseFloat(tx.amount.toString()), 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                  </div>

                  {/* Summary Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {CATEGORIES.map(cat => {
                      const catTotal = importedTransactions
                        .filter(tx => tx.category === cat)
                        .reduce((sum, tx) => sum + parseFloat(tx.amount.toString()), 0);
                      if (catTotal === 0) return null;
                      return (
                        <div key={cat} className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                          <p className="text-[10px] text-gray-500 uppercase font-bold">{cat}</p>
                          <p className="text-sm font-bold text-gray-900">${catTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="border border-gray-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="py-3 px-4 font-semibold text-xs text-gray-600 uppercase">Date</th>
                          <th className="py-3 px-4 font-semibold text-xs text-gray-600 uppercase">Description</th>
                          <th className="py-3 px-4 font-semibold text-xs text-gray-600 uppercase">Category</th>
                          <th className="py-3 px-4 font-semibold text-xs text-gray-600 uppercase text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importedTransactions.map((tx, idx) => (
                          <tr key={tx.id} className="border-t border-gray-100 hover:bg-gray-50">
                            <td className="py-3 px-4 text-sm text-gray-600">{tx.date}</td>
                            <td className="py-3 px-4 text-sm font-medium text-gray-900 truncate max-w-[200px]">{tx.description}</td>
                            <td className="py-3 px-4 text-sm">
                              <select 
                                value={tx.category} 
                                onChange={(e) => {
                                  const updated = [...importedTransactions];
                                  updated[idx].category = e.target.value;
                                  setImportedTransactions(updated);
                                }}
                                className="bg-gray-50 border border-gray-200 rounded px-2 py-1 text-xs"
                              >
                                {CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                              </select>
                            </td>
                            <td className="py-3 px-4 text-sm font-bold text-gray-900 text-right">${parseFloat(tx.amount).toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="p-6 border-t border-gray-100 flex justify-between gap-4">
              <button 
                onClick={() => {
                  setImportStep('upload');
                  setImportedTransactions([]);
                }} 
                className="px-4 py-2 text-gray-600 hover:text-gray-900 font-medium"
              >
                {importStep === 'review' ? 'Back' : 'Cancel'}
              </button>
              {importStep === 'review' && (
                <button 
                  onClick={confirmImport} 
                  className="px-6 py-2 bg-emerald-600 text-white rounded-lg font-bold hover:bg-emerald-700 transition-all shadow-lg hover:shadow-emerald-200"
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
