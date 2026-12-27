import React, { useMemo, useRef } from 'react';
import {
  FileText,
  Printer,
  Download,
  Upload,
  TrendingDown,
  TrendingUp,
  ArrowRight,
  Home,
  CreditCard,
  Target,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import Card from './ui/Card';
import { PageHeader } from './ui/PageHeader';
import { useFinance } from '../context/FinanceContext';
import {
  calculateFamilyCashFlow,
  getMortgageSnapshotAsOf,
  getPropertyMonthlyExpenses,
  getHouseholdHomeCarryingCost,
  getPropertyUse,
  formatMoney,
  formatDateSafe,
} from '../lib/financeMath';
import type { Page } from '../types';

interface FamilySummaryProps {
  onNavigate?: (page: Page) => void;
}

const FamilySummary: React.FC<FamilySummaryProps> = ({ onNavigate }) => {
  const {
    income,
    mortgages,
    recurringBills,
    transactions,
    debts,
    creditCards,
    investments,
    goals,
    preferences,
    canadaRates,
    rateShockBps,
    exportBackupData,
    importBackupData,
  } = useFinance();

  const restoreFileRef = useRef<HTMLInputElement>(null);

  const rateOptions = useMemo(() => ({ bocRates: canadaRates, rateShockBps }), [canadaRates, rateShockBps]);

  const currency = preferences.currency;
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
        rateOptions,
      }),
    [income, mortgages, recurringBills, transactions, debts, creditCards, preferences.effectiveTaxRate, preferences.useNetIncome, liquidSavings, rateOptions]
  );

  const mortgageSnapshots = useMemo(
    () => mortgages.map((m) => ({ mortgage: m, snap: getMortgageSnapshotAsOf(m, new Date(), rateOptions), expenses: getPropertyMonthlyExpenses(m, rateOptions) })),
    [mortgages, rateOptions]
  );

  const totalInvestments = investments.reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
  const totalPropertyValue = mortgageSnapshots.reduce((s, ms) => s + ms.snap.propertyValue, 0);
  const totalLiveMortgageDebt = mortgageSnapshots.reduce((s, ms) => s + ms.snap.liveBalance, 0);
  const totalLoans = debts.reduce((s, d) => s + (parseFloat(d.balance) || 0), 0);
  const totalCreditCards = creditCards.reduce((s, c) => s + (parseFloat(c.balance) || 0), 0);
  const totalCreditLimit = creditCards.reduce((s, c) => s + (parseFloat(c.credit_limit) || 0), 0);
  const creditUtil = totalCreditLimit > 0 ? (totalCreditCards / totalCreditLimit) * 100 : 0;

  const totalAssets = totalInvestments + totalPropertyValue;
  const totalLiabilities = totalLiveMortgageDebt + totalLoans + totalCreditCards;
  const netWorth = totalAssets - totalLiabilities;

  const emergencyMonths = cashFlow.totalMonthlyExpenses > 0 ? liquidSavings / cashFlow.totalMonthlyExpenses : 0;

  // Deficit-closing levers
  const deficitActions = useMemo(() => {
    const actions: { title: string; detail: string; estMonthlyImpact: number; page: Page }[] = [];
    if (cashFlow.discretionaryMonthly > 0) {
      const cut = Math.round(cashFlow.discretionaryMonthly * 0.25);
      if (cut > 0) {
        actions.push({
          title: 'Trim Discretionary Spending by 25%',
          detail: `Your discretionary bills & variable spend total ${formatMoney(cashFlow.discretionaryMonthly, currency)}/mo.`,
          estMonthlyImpact: cut,
          page: 'budget',
        });
      }
    }
    mortgageSnapshots.forEach(({ mortgage, snap }) => {
      const rate = parseFloat(mortgage.interestRate) || 0;
      if (rate > 5.2 && snap.liveBalance > 0) {
        const monthlySave = Math.round((snap.liveBalance * (rate - 4.85) / 100) / 12);
        if (monthlySave > 0) {
          actions.push({
            title: `Review ${mortgage.name} Rate (${rate}%)`,
            detail: `Refinancing or shopping renewal near ~4.85% on ${formatMoney(snap.liveBalance, currency)} live balance.`,
            estMonthlyImpact: monthlySave,
            page: 'mortgage',
          });
        }
      }
    });
    const highAprCards = creditCards.filter((c) => (parseFloat(c.apr) || 0) > 15 && (parseFloat(c.balance) || 0) > 0);
    if (highAprCards.length > 0) {
      const cardBal = highAprCards.reduce((s, c) => s + (parseFloat(c.balance) || 0), 0);
      const avgApr = highAprCards.reduce((s, c) => s + (parseFloat(c.apr) || 0) * (parseFloat(c.balance) || 0), 0) / cardBal;
      const interestSave = Math.round(((cardBal * avgApr) / 100) / 12);
      actions.push({
        title: 'Consolidate / Transfer High-APR Cards',
        detail: `${formatMoney(cardBal, currency)} across ${highAprCards.length} card(s) costing ~${formatMoney(interestSave, currency)}/mo in interest.`,
        estMonthlyImpact: interestSave,
        page: 'credit-card',
      });
    }
    return actions.sort((a, b) => b.estMonthlyImpact - a.estMonthlyImpact).slice(0, 3);
  }, [cashFlow.discretionaryMonthly, mortgageSnapshots, creditCards, currency]);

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

  const exportJsonBackup = () => {
    const json = exportBackupData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `financeai_backup_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { itemCount } = await importBackupData(text);
      alert(`Restored ${itemCount} household records from backup.`);
    } catch (err: any) {
      alert(err?.message || 'Invalid backup JSON file.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${preferences.householdName} — Full Summary`}
        subtitle={`Complete household financial report as of ${new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })}`}
        icon={FileText}
        accent="indigo"
        actions={
          <div className="flex flex-wrap items-center gap-2 no-print w-full sm:w-auto">
            <input
              ref={restoreFileRef}
              type="file"
              accept=".json,application/json"
              onChange={handleRestoreFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={exportJsonBackup}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Download className="w-4 h-4" /> Backup JSON
            </button>
            <button
              type="button"
              onClick={() => restoreFileRef.current?.click()}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Upload className="w-4 h-4" /> Restore JSON
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-sm"
            >
              <Printer className="w-4 h-4" /> Print / PDF
            </button>
          </div>
        }
      />

      {/* Section 1: Verdict — Surplus or Deficit */}
      <Card
        className={
          cashFlow.isDeficit
            ? 'border-red-300 dark:border-red-900/80 bg-red-50/40 dark:bg-red-950/20'
            : 'border-emerald-300 dark:border-emerald-900/80 bg-emerald-50/40 dark:bg-emerald-950/20'
        }
        title="1. Monthly Cash Flow Verdict (Income vs. Expenses)"
        subtitle={
          preferences.useNetIncome
            ? `Calculated using estimated After-Tax (Net) household income (${preferences.effectiveTaxRate}% tax rate)`
            : 'Calculated using Gross household income'
        }
      >
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-center mb-6">
          <div
            className={`p-5 rounded-2xl text-white ${
              cashFlow.isDeficit
                ? 'bg-gradient-to-br from-red-600 to-rose-700'
                : 'bg-gradient-to-br from-emerald-600 to-teal-700'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider opacity-90">
              {cashFlow.isDeficit ? <TrendingDown className="w-4 h-4" /> : <TrendingUp className="w-4 h-4" />}
              {cashFlow.isDeficit ? 'Monthly Deficit (Shortfall)' : 'Monthly Surplus (Left Over)'}
            </div>
            <p className="text-3xl font-heading font-bold tabular-nums mt-1.5">
              {cashFlow.isDeficit
                ? `-${formatMoney(cashFlow.monthlyDeficitAmount, currency)}/mo`
                : `+${formatMoney(cashFlow.monthlySurplusAmount, currency)}/mo`}
            </p>
            <p className="text-xs opacity-90 mt-1 tabular-nums">
              Annual impact: {cashFlow.isDeficit ? '-' : '+'}
              {formatMoney(Math.abs(cashFlow.annualNetCashFlow), currency)}/year
            </p>
          </div>

          <div className="lg:col-span-2 grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[
              { label: 'Gross Monthly Income', val: formatMoney(cashFlow.grossMonthlyIncome, currency), cls: '' },
              {
                label: `Est. Taxes (${preferences.useNetIncome ? `${preferences.effectiveTaxRate}%` : '0%'})`,
                val: `-${formatMoney(cashFlow.estimatedMonthlyTax, currency)}`,
                cls: 'text-amber-600 dark:text-amber-400',
              },
              {
                label: 'Take-Home (Net)',
                val: formatMoney(cashFlow.effectiveIncomeUsed, currency),
                cls: 'text-blue-600 dark:text-blue-400',
              },
              { label: 'All-in Housing (PITI+HOA)', val: formatMoney(cashFlow.housingMonthly, currency), cls: '' },
              { label: 'Recurring Family Bills', val: formatMoney(cashFlow.recurringBillsMonthly, currency), cls: '' },
              {
                label: 'Variable + Debt Mins',
                val: formatMoney(cashFlow.variableSpendingMonthly + cashFlow.debtPaymentsMonthly, currency),
                cls: '',
              },
            ].map((item) => (
              <div
                key={item.label}
                className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800"
              >
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.label}</p>
                <p className={`text-base font-bold tabular-nums mt-0.5 ${item.cls || 'text-slate-900 dark:text-white'}`}>
                  {item.val}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* If Deficit: Runway + Action Plan */}
        {cashFlow.isDeficit && (
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-sm text-red-900 dark:text-red-200">
                  Your family spends {formatMoney(cashFlow.monthlyDeficitAmount, currency)} more than take-home income each month.
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  At this rate, your liquid savings ({formatMoney(liquidSavings, currency)}) would cover approximately{' '}
                  <strong>{cashFlow.deficitRunwayMonths !== null ? `${cashFlow.deficitRunwayMonths.toFixed(1)} months` : '0 months'}</strong>.
                </p>
              </div>
            </div>
            {deficitActions.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
                {deficitActions.map((act) => (
                  <button
                    key={act.title}
                    onClick={() => onNavigate?.(act.page)}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-left hover:border-blue-400 transition-colors"
                  >
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{act.title}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{act.detail}</p>
                    <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 mt-2 flex items-center justify-between">
                      <span>Est. +{formatMoney(act.estMonthlyImpact, currency)}/mo</span>
                      <ArrowRight className="w-3.5 h-3.5 no-print" />
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Section 2: Balance Sheet */}
      <Card title="2. Family Balance Sheet (Net Worth)" subtitle="Live amortized balances deducted automatically through today">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
          <div className="p-4 rounded-xl bg-slate-900 dark:bg-slate-800 text-white">
            <p className="text-xs text-slate-300 uppercase tracking-wider">Total Family Net Worth</p>
            <p className="text-3xl font-heading font-bold tabular-nums mt-1">{formatMoney(netWorth, currency)}</p>
          </div>
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-100 dark:border-emerald-900/50">
            <p className="text-xs text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Total Assets</p>
            <p className="text-2xl font-heading font-bold tabular-nums text-emerald-900 dark:text-emerald-100 mt-1">
              {formatMoney(totalAssets, currency)}
            </p>
            <p className="text-xs text-emerald-700/80 dark:text-emerald-300/80 mt-0.5 tabular-nums">
              Homes {formatMoney(totalPropertyValue, currency)} · Investments {formatMoney(totalInvestments, currency)}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-100 dark:border-red-900/50">
            <p className="text-xs text-red-700 dark:text-red-400 uppercase tracking-wider">Total Liabilities</p>
            <p className="text-2xl font-heading font-bold tabular-nums text-red-900 dark:text-red-100 mt-1">
              {formatMoney(totalLiabilities, currency)}
            </p>
            <p className="text-xs text-red-700/80 dark:text-red-300/80 mt-0.5 tabular-nums">
              Mortgages {formatMoney(totalLiveMortgageDebt, currency)} · Loans/Cards {formatMoney(totalLoans + totalCreditCards, currency)}
            </p>
          </div>
        </div>
      </Card>

      {/* Section 3: Live Mortgages Table */}
      <Card
        title="3. Mortgages & All-In Home Carrying Costs"
        subtitle="Exact remaining balances deducted month-on-month to today"
        headerAction={
          <button
            onClick={() => onNavigate?.('mortgage')}
            className="no-print inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            <Home className="w-3.5 h-3.5" /> Open Mortgage Analyzer
          </button>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700">
                <th className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-300">Property</th>
                <th className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-300 text-right">Live Balance</th>
                <th className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-300 text-right">Home Equity</th>
                <th className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-300 text-right">Mortgage P&amp;I</th>
                <th className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-300 text-right">Tax + Ins + HOA</th>
                <th className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-300 text-right">All-in / Mo</th>
                <th className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-300 text-right">Renewal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
              {mortgageSnapshots.map(({ mortgage, snap, expenses }) => (
                <tr key={mortgage.id}>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="font-semibold text-slate-900 dark:text-white">{mortgage.name}</p>
                      <span
                        className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full ${
                          getPropertyUse(mortgage) === 'rental'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {getPropertyUse(mortgage)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {snap.effectiveInterestRate.toFixed(2)}% {mortgage.loanType} · {snap.monthsElapsed} mo paid
                    </p>
                  </td>
                  <td className="py-3 px-3 text-right font-semibold text-red-600 dark:text-red-400">
                    {formatMoney(snap.liveBalance, currency)}
                  </td>
                  <td className="py-3 px-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatMoney(snap.equityToday, currency)}
                  </td>
                  <td className="py-3 px-3 text-right text-slate-700 dark:text-slate-300">
                    {formatMoney(expenses.mortgage, currency)}
                  </td>
                  <td className="py-3 px-3 text-right text-slate-700 dark:text-slate-300">
                    {formatMoney(expenses.propertyTax + expenses.insurance + expenses.hoa, currency)}
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-slate-900 dark:text-white">
                    {formatMoney(expenses.totalMonthly, currency)}
                  </td>
                  <td className="py-3 px-3 text-right text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {formatDateSafe(mortgage.renewalDate, 'en-CA', { year: 'numeric', month: 'short' })}
                  </td>
                </tr>
              ))}
              {mortgageSnapshots.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    No mortgages added.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
            <span className="text-slate-500 dark:text-slate-400 block">Primary Homes ({homeCarrying.primary.count})</span>
            <span className="font-bold text-slate-900 dark:text-white">
              {formatMoney(homeCarrying.primary.grossCostMonthly, currency)}/mo carrying cost
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
            <span className="text-slate-500 dark:text-slate-400 block">Rental Homes ({homeCarrying.rental.count})</span>
            <span
              className={`font-bold ${
                homeCarrying.rental.netCashFlowMonthly >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {homeCarrying.rental.netCashFlowMonthly >= 0 ? '+' : ''}
              {formatMoney(homeCarrying.rental.netCashFlowMonthly, currency)}/mo net (Rent +{formatMoney(homeCarrying.rentalIncomeMonthly, currency)})
            </span>
          </div>
          <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30">
            <span className="text-indigo-700 dark:text-indigo-300 block">Net Monthly Home Cost Basis</span>
            <span className="font-bold text-slate-900 dark:text-white">
              {formatMoney(homeCarrying.netCarryingCostMonthly, currency)}/mo ({formatMoney(homeCarrying.economicCostMonthly, currency)} after equity)
            </span>
          </div>
        </div>
      </Card>

      {/* Section 4: Debt, Credit & Goals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card
          title="4. Debt & Credit Health"
          headerAction={
            <button
              onClick={() => onNavigate?.('debt')}
              className="no-print inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              <Target className="w-3.5 h-3.5" /> Payoff Planner
            </button>
          }
        >
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <CreditCard className="w-3.5 h-3.5" /> Credit Utilization
              </div>
              <p className={`text-xl font-bold tabular-nums mt-1 ${creditUtil <= 30 ? 'text-emerald-600' : 'text-red-600'}`}>
                {creditUtil.toFixed(0)}%
              </p>
              <p className="text-[11px] text-slate-400">
                {formatMoney(totalCreditCards, currency)} / {formatMoney(totalCreditLimit, currency)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5" /> Emergency Runway
              </div>
              <p className={`text-xl font-bold tabular-nums mt-1 ${emergencyMonths >= 3 ? 'text-emerald-600' : 'text-amber-600'}`}>
                {emergencyMonths.toFixed(1)} mo
              </p>
              <p className="text-[11px] text-slate-400">{formatMoney(liquidSavings, currency)} liquid cash</p>
            </div>
          </div>
          <div className="mt-4 space-y-2">
            {cashFlow.categoryTotals.slice(0, 5).map((cat) => (
              <div key={cat.category} className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300">{cat.category}</span>
                <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatMoney(cat.amount, currency)}/mo ({cat.share.toFixed(0)}%)
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card title="5. Family Financial Goals">
          <div className="space-y-4">
            {goals.map((goal) => {
              const current =
                goal.linkedType === 'savings'
                  ? liquidSavings
                  : goal.linkedType === 'investments'
                  ? investments.reduce((s, i) => (i.type !== 'savings' ? s + (parseFloat(i.value) || 0) : s), 0)
                  : parseFloat(goal.current) || 0;
              const target = parseFloat(goal.target) || 1;
              const pct = Math.min(100, (current / target) * 100);
              return (
                <div key={goal.id} className="space-y-1.5">
                  <div className="flex justify-between text-xs sm:text-sm">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{goal.name}</span>
                    <span className="tabular-nums text-slate-500 dark:text-slate-400">
                      {formatMoney(current, currency)} / {formatMoney(target, currency)} ({pct.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-2.5 rounded-full" style={{ width: `${pct}%`, backgroundColor: goal.color }} />
                  </div>
                </div>
              );
            })}
            {goals.length === 0 && (
              <p className="text-sm text-slate-400 text-center py-6">No family goals configured yet.</p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
};

export default FamilySummary;
