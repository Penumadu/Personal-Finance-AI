import React, { useMemo, useRef } from 'react';
import {
  FileText,
  Printer,
  Download,
  Upload,
  ArrowRight,
  Home,
  CreditCard,
  Target,
  ShieldCheck,
  AlertTriangle,
  Repeat,
  ShoppingBag,
} from 'lucide-react';
import Card from './ui/Card';
import { PageHeader } from './ui/PageHeader';
import {
  BentoKpiStrip,
  BentoFunnelCard,
  BentoChannelBarsCard,
  BentoDotSliderRow,
} from './ui/BentoPrimitives';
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
    const refiBenchmark = Math.max(3.75, Number((canadaRates.policyRate + 1.6).toFixed(2)));
    mortgageSnapshots.forEach(({ mortgage, snap }) => {
      const rate = snap.effectiveInterestRate;
      if (rate > refiBenchmark + 0.5 && snap.liveBalance > 0) {
        const monthlySave = Math.round((snap.liveBalance * (rate - refiBenchmark) / 100) / 12);
        if (monthlySave > 0) {
          actions.push({
            title: `Review ${mortgage.name} Rate (${rate.toFixed(2)}%)`,
            detail: `Refinancing or shopping renewal near ~${refiBenchmark.toFixed(2)}% on ${formatMoney(snap.liveBalance, currency)} live balance.`,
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
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-2xl border border-white/90 dark:border-slate-800 bg-white dark:bg-[#131722] text-[#111827] dark:text-slate-200 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Download className="w-4 h-4 text-[#7C4DFF]" /> Backup JSON
            </button>
            <button
              type="button"
              onClick={() => restoreFileRef.current?.click()}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-2xl border border-white/90 dark:border-slate-800 bg-white dark:bg-[#131722] text-[#111827] dark:text-slate-200 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Upload className="w-4 h-4 text-[#1D9BF0]" /> Restore JSON
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-2xl bg-[#111827] dark:bg-[#7C4DFF] text-white hover:opacity-95 transition-opacity shadow-sm"
            >
              <Printer className="w-4 h-4" /> Print / PDF
            </button>
          </div>
        }
      />

      {/* Editorial Split Multi-Metric Bento KPI Strip */}
      <BentoKpiStrip
        items={[
          {
            label: 'Family Net Worth',
            value: formatMoney(netWorth, currency),
            badge: `${totalAssets > 0 ? Math.max(0, ((totalAssets - totalLiabilities) / totalAssets) * 100).toFixed(1) : '0.0'}%`,
            badgeTone: netWorth >= 0 ? 'up' : 'down',
            caption: 'equity ratio',
            info: 'Total household Assets (Properties + Investments & Cash) minus Total Liabilities (Live Mortgages, Loans & Credit Cards).',
          },
          {
            label: cashFlow.isDeficit ? 'Monthly Deficit' : 'Monthly Surplus',
            value: `${cashFlow.monthlyNetCashFlow > 0 ? '+' : ''}${formatMoney(cashFlow.monthlyNetCashFlow, currency)}`,
            badge: `${Math.abs(cashFlow.savingsRate).toFixed(1)}%`,
            badgeTone: cashFlow.isDeficit ? 'down' : 'up',
            caption: `${formatMoney(cashFlow.annualNetCashFlow, currency)}/yr`,
            info: 'Monthly income minus all housing, debt minimums, recurring bills, and current-month spending.',
          },
          {
            label: 'Total Assets',
            value: formatMoney(totalAssets, currency),
            badge: `${mortgages.length + investments.length} accts`,
            badgeTone: 'purple',
            caption: `Homes + Portfolio`,
            info: 'Combined estimated market value of all tracked properties, registered/non-registered investments, and cash savings.',
          },
          {
            label: 'Total Liabilities',
            value: formatMoney(totalLiabilities, currency),
            badge: `${totalAssets > 0 ? ((totalLiabilities / totalAssets) * 100).toFixed(1) : '0.0'}%`,
            badgeTone: totalLiabilities / Math.max(1, totalAssets) <= 0.6 ? 'neutral' : 'down',
            caption: 'debt-to-asset',
            info: 'Combined live amortized mortgage balances, personal/car/student loans, LOCs, and credit card balances.',
          },
        ]}
      />

      {/* Bento Funnel + Multi-Color Channel Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <BentoFunnelCard
          className="lg:col-span-7"
          title="Balance Sheet Equity Breakdown"
          info="Steps down from Total Assets through Mortgages, Loans/LOCs, and Credit Cards to show your Net Worth."
          onExpand={() => onNavigate?.('mortgage')}
          insightNote={
            <>
              Live amortized mortgage debt is <strong>{formatMoney(totalLiveMortgageDebt, currency)}</strong>,
              leaving <strong>{formatMoney(netWorth, currency)}</strong> in net family equity.
            </>
          }
          stages={(() => {
            const base = Math.max(1, totalAssets);
            const postMort = Math.max(0, totalAssets - totalLiveMortgageDebt);
            const postLoans = Math.max(0, postMort - totalLoans);
            return [
              {
                id: 'assets',
                label: 'Total Assets',
                valueFormatted: formatMoney(totalAssets, currency),
                heightPct: 100,
                isBaseline: true,
              },
              {
                id: 'post-mort',
                label: 'After Mortgages',
                valueFormatted: formatMoney(postMort, currency),
                heightPct: Math.max(26, Math.min(88, (postMort / base) * 100)),
                dropLabel: `${((totalLiveMortgageDebt / base) * 100).toFixed(1)}%`,
              },
              {
                id: 'post-loans',
                label: 'After Loans/LOC',
                valueFormatted: formatMoney(postLoans, currency),
                heightPct: Math.max(22, Math.min(78, (postLoans / base) * 100)),
                dropLabel: `${(postMort > 0 ? (totalLoans / postMort) * 100 : 0).toFixed(1)}%`,
              },
              {
                id: 'net-worth',
                label: 'Net Worth',
                valueFormatted: formatMoney(netWorth, currency),
                heightPct: Math.max(20, Math.min(70, (Math.max(0, netWorth) / base) * 100)),
                dropLabel: `${(postLoans > 0 ? (totalCreditCards / postLoans) * 100 : 0).toFixed(1)}%`,
                isAdverse: netWorth < 0,
              },
            ];
          })()}
        />

        <BentoChannelBarsCard
          className="lg:col-span-5"
          title="Outflow by Channel"
          info="Breaks down your monthly household outflows across Housing, Recurring Bills, Debt Minimums, and Variable Spending."
          currency={currency}
          onExpand={() => onNavigate?.('budget')}
          rows={[
            {
              id: 'housing',
              label: 'Housing (PITI)',
              value: cashFlow.housingMonthly,
              badge: `${((cashFlow.housingMonthly / Math.max(1, cashFlow.totalMonthlyExpenses)) * 100).toFixed(1)}%`,
              icon: Home,
              iconTone: 'text-[#1D9BF0] bg-sky-50 dark:bg-sky-950/60',
              onClick: () => onNavigate?.('mortgage'),
            },
            {
              id: 'bills',
              label: 'Recurring Bills',
              value: cashFlow.recurringBillsMonthly,
              badge: `${((cashFlow.recurringBillsMonthly / Math.max(1, cashFlow.totalMonthlyExpenses)) * 100).toFixed(1)}%`,
              icon: Repeat,
              iconTone: 'text-[#16A34A] bg-emerald-50 dark:bg-emerald-950/60',
              onClick: () => onNavigate?.('budget'),
            },
            {
              id: 'debt',
              label: 'Debt Minimums',
              value: cashFlow.debtPaymentsMonthly,
              badge: `${((cashFlow.debtPaymentsMonthly / Math.max(1, cashFlow.totalMonthlyExpenses)) * 100).toFixed(1)}%`,
              icon: CreditCard,
              iconTone: 'text-[#FF4A22] bg-orange-50 dark:bg-orange-950/60',
              onClick: () => onNavigate?.('debt'),
            },
            {
              id: 'var',
              label: 'Variable Spend',
              value: cashFlow.variableSpendingMonthly,
              badge: `${((cashFlow.variableSpendingMonthly / Math.max(1, cashFlow.totalMonthlyExpenses)) * 100).toFixed(1)}%`,
              icon: ShoppingBag,
              iconTone: 'text-[#7C4DFF] bg-violet-50 dark:bg-violet-950/60',
              onClick: () => onNavigate?.('budget'),
            },
          ]}
        />
      </div>

      {/* Section 1: Monthly Cash Flow Breakdown & Deficit Levers */}
      <Card
        title="1. Monthly Cash Flow Verdict (Income vs. Outflows)"
        subtitle={
          preferences.useNetIncome
            ? `Calculated on After-Tax (Net) household income (${preferences.effectiveTaxRate}% tax rate)`
            : 'Calculated on Pre-Tax (Gross) household income'
        }
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Gross Income', val: formatMoney(cashFlow.grossMonthlyIncome, currency), cls: '' },
            {
              label: `Est. Taxes (${preferences.useNetIncome ? `${preferences.effectiveTaxRate}%` : '0%'})`,
              val: `-${formatMoney(cashFlow.estimatedMonthlyTax, currency)}`,
              cls: 'text-[#FF4A22]',
            },
            {
              label: 'Take-Home Pay',
              val: formatMoney(cashFlow.effectiveIncomeUsed, currency),
              cls: 'text-[#1D9BF0]',
            },
            { label: 'Housing (PITI)', val: formatMoney(cashFlow.housingMonthly, currency), cls: '' },
            { label: 'Recurring Bills', val: formatMoney(cashFlow.recurringBillsMonthly, currency), cls: '' },
            {
              label: 'Variable + Debt',
              val: formatMoney(cashFlow.variableSpendingMonthly + cashFlow.debtPaymentsMonthly, currency),
              cls: '',
            },
          ].map((item) => (
            <div
              key={item.label}
              className="p-3.5 rounded-2xl bg-[#F8F9FB] dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800"
            >
              <p className="text-[11px] text-slate-400">{item.label}</p>
              <p className={`text-base font-medium tabular-nums mt-1 ${item.cls || 'text-[#111827] dark:text-white'}`}>
                {item.val}
              </p>
            </div>
          ))}
        </div>

        {/* If Deficit: Runway + Action Plan */}
        {cashFlow.isDeficit && (
          <div className="mt-4 p-4 rounded-2xl bg-[#FEECE9]/60 dark:bg-rose-950/30 border border-[#FBC9BE] dark:border-rose-900/60 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-[#FF4A22] shrink-0 mt-0.5" />
              <div>
                <h4 className="font-semibold text-sm text-[#111827] dark:text-white">
                  Outflows exceed monthly income by {formatMoney(cashFlow.monthlyDeficitAmount, currency)}/mo.
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Liquid savings ({formatMoney(liquidSavings, currency)}) cover approximately{' '}
                  <strong>{cashFlow.deficitRunwayMonths !== null ? `${cashFlow.deficitRunwayMonths.toFixed(1)} months` : '0 months'}</strong>.
                </p>
              </div>
            </div>
            {deficitActions.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                {deficitActions.map((act) => (
                  <button
                    key={act.title}
                    type="button"
                    onClick={() => onNavigate?.(act.page)}
                    className="p-3.5 rounded-2xl bg-white dark:bg-[#131722] border border-white/90 dark:border-slate-800 text-left hover:shadow-sm transition-all"
                  >
                    <p className="text-xs font-semibold text-[#111827] dark:text-white">{act.title}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{act.detail}</p>
                    <p className="text-xs font-semibold text-[#16A34A] mt-2 flex items-center justify-between">
                      <span>▲ +{formatMoney(act.estMonthlyImpact, currency)}/mo</span>
                      <ArrowRight className="w-3.5 h-3.5 no-print" />
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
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
          <div className="space-y-5">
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
                <BentoDotSliderRow
                  key={goal.id}
                  item={{
                    id: goal.id,
                    title: goal.name,
                    currentFormatted: formatMoney(current, currency),
                    targetFormatted: formatMoney(target, currency),
                    progressPct: pct,
                    status: pct >= 60 ? 'on_track' : pct >= 25 ? 'at_risk' : 'off_track',
                    accentColor: goal.color || '#1D9BF0',
                  }}
                />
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
