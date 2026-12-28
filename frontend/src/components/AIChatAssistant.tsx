import React, { useState, useRef, useEffect } from 'react';
import { MessageSquare, X, Send, Sparkles, ArrowRight, Loader2, RotateCcw } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import {
  calculateFamilyCashFlow,
  getMortgageSnapshotAsOf,
  getHouseholdHomeCarryingCost,
  getPropertyUse,
  formatMoney,
} from '../lib/financeMath';
import type { Page } from '../types';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: 'gemini' | 'local';
  model?: string;
  actionLabel?: string;
  actionPage?: Page;
}

interface AIChatAssistantProps {
  onNavigate: (page: Page) => void;
}

const QUICK_PROMPTS = [
  'What is my net worth?',
  'Should I refinance my mortgage?',
  'How can I pay off debt faster?',
  'How is my emergency fund?',
];

const AIChatAssistant: React.FC<AIChatAssistantProps> = ({ onNavigate }) => {
  const {
    investments,
    income,
    creditCards,
    debts,
    mortgages,
    recurringBills,
    transactions,
    preferences,
    canadaRates,
    rateShockBps,
  } = useFinance();
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [activeEngine, setActiveEngine] = useState<'gemini' | 'local'>('gemini');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: "Hi! I'm your FinanceAI Advisor. Ask me anything about your net worth, mortgage, credit cards, debt payoff, or budget.",
    },
  ]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen, isThinking]);

  const inferAction = (question: string): { actionLabel?: string; actionPage?: Page } => {
    const q = question.toLowerCase();
    if (q.includes('summary') || q.includes('deficit') || q.includes('shortfall') || q.includes('surplus') || q.includes('family')) {
      return { actionLabel: 'Open Full Family Summary', actionPage: 'summary' };
    }
    if (q.includes('mortgage') || q.includes('refinance') || q.includes('house')) {
      return { actionLabel: 'Open Mortgage Analyzer', actionPage: 'mortgage' };
    }
    if (q.includes('credit') || q.includes('card') || q.includes('utilization')) {
      return { actionLabel: 'Open Credit Card Optimizer', actionPage: 'credit-card' };
    }
    if (q.includes('debt') || q.includes('payoff') || q.includes('avalanche') || q.includes('snowball')) {
      return { actionLabel: 'Open Debt Payoff Planner', actionPage: 'debt' };
    }
    if (q.includes('emergency') || q.includes('saving') || q.includes('invest') || q.includes('tfsa') || q.includes('rrsp')) {
      return { actionLabel: 'Manage Investments', actionPage: 'investments' };
    }
    if (q.includes('budget') || q.includes('spend')) {
      return { actionLabel: 'Open Budget Analyzer', actionPage: 'budget' };
    }
    if (q.includes('income') || q.includes('salary') || q.includes('tax')) {
      return { actionLabel: 'Open Income Tracker', actionPage: 'income' };
    }
    if (q.includes('net worth') || q.includes('asset') || q.includes('wealth')) {
      return { actionLabel: 'View Dashboard', actionPage: 'dashboard' };
    }
    return { actionLabel: 'View AI Insights', actionPage: 'insights' };
  };

  const buildPortfolioSnapshot = () => {
    const rateOptions = { bocRates: canadaRates, rateShockBps };
    const totalInvestments = investments.reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
    const mortgageSnaps = mortgages.map((m) => ({
      m,
      snap: getMortgageSnapshotAsOf(m, new Date(), rateOptions),
    }));
    const totalPropValue = mortgageSnaps.reduce((s, x) => s + x.snap.propertyValue, 0);
    const totalAssets = totalInvestments + totalPropValue;
    const ccDebt = creditCards.reduce((s, c) => s + (parseFloat(c.balance) || 0), 0);
    const loanDebt = debts.reduce((s, d) => s + (parseFloat(d.balance) || 0), 0);
    const mortDebt = mortgageSnaps.reduce((s, x) => s + x.snap.liveBalance, 0);
    const totalDebts = ccDebt + loanDebt + mortDebt;
    const liquidSavings = investments.filter((i) => i.type === 'savings').reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
    const cf = calculateFamilyCashFlow({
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
    });
    const homeCarrying = getHouseholdHomeCarryingCost(
      mortgages,
      income,
      preferences.effectiveTaxRate,
      preferences.useNetIncome,
      rateOptions
    );

    return {
      currency: preferences.currency,
      household_name: preferences.householdName,
      boc_policy_rate: canadaRates.policyRate,
      canada_prime_rate: canadaRates.primeRate,
      net_worth: Math.round(totalAssets - totalDebts),
      total_assets: Math.round(totalAssets),
      total_liabilities: Math.round(totalDebts),
      monthly_gross_income: Math.round(cf.grossMonthlyIncome),
      monthly_net_income: Math.round(cf.netMonthlyIncome),
      effective_tax_rate_percent: preferences.effectiveTaxRate,
      housing_all_in_monthly: Math.round(cf.housingMonthly),
      home_carrying_cost_basis: {
        gross_monthly: Math.round(homeCarrying.grossCarryingCostMonthly),
        rental_income_monthly: Math.round(homeCarrying.rentalIncomeMonthly),
        net_cost_basis_monthly: Math.round(homeCarrying.netCarryingCostMonthly),
        primary_gross_monthly: Math.round(homeCarrying.primary.grossCostMonthly),
        rental_net_cash_flow_monthly: Math.round(homeCarrying.rental.netCashFlowMonthly),
      },
      recurring_bills_monthly: Math.round(cf.recurringBillsMonthly),
      total_monthly_expenses: Math.round(cf.totalMonthlyExpenses),
      monthly_surplus_or_deficit: Math.round(cf.monthlyNetCashFlow),
      is_deficit: cf.isDeficit,
      deficit_runway_months: cf.deficitRunwayMonths !== null ? Number(cf.deficitRunwayMonths.toFixed(1)) : null,
      mortgages: mortgageSnaps.map(({ m, snap }) => ({
        name: m.name,
        property_use: getPropertyUse(m),
        live_balance_today: Math.round(snap.liveBalance),
        equity_today: Math.round(snap.equityToday),
        rate_percent: snap.effectiveInterestRate,
        loan_type: m.loanType,
        renewal_date: m.renewalDate,
        monthly_payment: Math.round(snap.currentMonthPayment),
      })),
      credit_cards: creditCards.map((c) => ({
        name: c.card_name,
        balance: c.balance,
        apr_percent: c.apr,
        limit: c.credit_limit,
      })),
      debts: debts.map((d) => ({
        name: d.name,
        loan_type: d.loan_type || 'other',
        balance: d.balance,
        apr_percent: d.interest_rate,
        min_payment: d.minimum_payment,
      })),
      investments: investments.map((i) => ({
        name: i.name,
        type: i.type,
        value: i.value,
        return_rate_percent: i.return_rate,
        holdings: (i.holdings || []).map((h) => ({
          symbol: h.symbol,
          shares: h.shares,
          last_price: h.lastPrice,
          currency: h.currency,
        })),
      })),
    };
  };

  const buildLocalReply = (question: string): Omit<ChatMessage, 'id' | 'role'> => {
    const q = question.toLowerCase();
    const rateOptions = { bocRates: canadaRates, rateShockBps };
    const currency = preferences.currency;

    const totalInvestments = investments.reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
    const mortgageSnaps = mortgages.map((m) => ({
      m,
      snap: getMortgageSnapshotAsOf(m, new Date(), rateOptions),
    }));
    const totalPropValue = mortgageSnaps.reduce((s, x) => s + x.snap.propertyValue, 0);
    const totalAssets = totalInvestments + totalPropValue;

    const ccDebt = creditCards.reduce((s, c) => s + (parseFloat(c.balance) || 0), 0);
    const loanDebt = debts.reduce((s, d) => s + (parseFloat(d.balance) || 0), 0);
    const mortDebt = mortgageSnaps.reduce((s, x) => s + x.snap.liveBalance, 0);
    const totalDebts = ccDebt + loanDebt + mortDebt;
    const netWorth = totalAssets - totalDebts;
    const liquidSavingsAmt = investments
      .filter((i) => i.type === 'savings')
      .reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
    const cf = calculateFamilyCashFlow({
      income,
      mortgages,
      recurringBills,
      transactions,
      debts,
      creditCards,
      effectiveTaxRate: preferences.effectiveTaxRate,
      useNetIncome: preferences.useNetIncome,
      liquidSavings: liquidSavingsAmt,
      rateOptions,
    });
    const homeCarrying = getHouseholdHomeCarryingCost(
      mortgages,
      income,
      preferences.effectiveTaxRate,
      preferences.useNetIncome,
      rateOptions
    );
    const monthlyIncome = cf.effectiveIncomeUsed;

    if (q.includes('rent') || q.includes('carrying')) {
      return {
        text: `Your gross monthly home carrying cost is ${formatMoney(
          homeCarrying.grossCarryingCostMonthly,
          currency
        )}/mo (Mortgage P&I ${formatMoney(homeCarrying.mortgagePI, currency)} + Tax/Ins/HOA ${formatMoney(
          homeCarrying.otherHomeExpensesMonthly,
          currency
        )}), offset by +${formatMoney(homeCarrying.rentalIncomeMonthly, currency)}/mo in rental income for a net cost basis of ${formatMoney(
          homeCarrying.netCarryingCostMonthly,
          currency
        )}/mo.`,
        source: 'local',
        actionLabel: 'Open Mortgage Analyzer',
        actionPage: 'mortgage',
      };
    }

    if (q.includes('deficit') || q.includes('surplus') || q.includes('shortfall') || q.includes('summary') || q.includes('left over')) {
      return {
        text: cf.isDeficit
          ? `Your household is currently running a monthly deficit of -${formatMoney(cf.monthlyDeficitAmount, currency)}/mo (-${formatMoney(cf.monthlyDeficitAmount * 12, currency)}/yr). Net income is ${formatMoney(cf.effectiveIncomeUsed, currency)} vs. ${formatMoney(cf.totalMonthlyExpenses, currency)} in total outflows.`
          : `Your household has a monthly surplus of +${formatMoney(cf.monthlySurplusAmount, currency)}/mo (+${formatMoney(cf.monthlySurplusAmount * 12, currency)}/yr), a ${cf.savingsRate.toFixed(1)}% savings rate.`,
        source: 'local',
        actionLabel: 'Open Full Family Summary',
        actionPage: 'summary',
      };
    }

    if (q.includes('net worth') || q.includes('asset') || q.includes('wealth')) {
      return {
        text: `Your current Net Worth is ${formatMoney(netWorth, currency)} (${formatMoney(totalAssets, currency)} in assets minus ${formatMoney(totalDebts, currency)} in liabilities). Investments total ${formatMoney(totalInvestments, currency)} and real estate is ${formatMoney(totalPropValue, currency)}.`,
        source: 'local',
        ...inferAction(question),
      };
    }

    if (q.includes('mortgage') || q.includes('refinance') || q.includes('house') || q.includes('rate')) {
      if (mortgageSnaps.length === 0) {
        return {
          text: "You don't have any mortgages tracked yet. Add a property in the Mortgage Analyzer to get refinance and amortization insights.",
          source: 'local',
          ...inferAction(question),
        };
      }
      const highest = [...mortgageSnaps].sort(
        (a, b) => b.snap.effectiveInterestRate - a.snap.effectiveInterestRate
      )[0];
      const rate = highest.snap.effectiveInterestRate;
      const bal = highest.snap.liveBalance;
      const market = Math.max(3.75, Number((canadaRates.policyRate + 1.6).toFixed(2)));
      if (rate > market + 0.5) {
        const monthlySave = Math.round(((bal * (rate - market)) / 100) / 12);
        return {
          text: `Your ${highest.m.name} mortgage is at ${rate.toFixed(2)}% (${formatMoney(bal, currency)} live balance). Compared to a ~${market.toFixed(2)}% market rate, refinancing could save roughly ${formatMoney(monthlySave, currency)}/month—check your renewal date (${highest.m.renewalDate}) to weigh any prepayment penalty.`,
          source: 'local',
          ...inferAction(question),
        };
      }
      return {
        text: `Your highest mortgage rate is ${rate.toFixed(2)}% on ${highest.m.name} (${formatMoney(bal, currency)} live balance), which is competitive against ~${market.toFixed(2)}% market rates. Total mortgage debt is ${formatMoney(mortDebt, currency)}.`,
        source: 'local',
        ...inferAction(question),
      };
    }

    if (q.includes('debt') || q.includes('payoff') || q.includes('avalanche') || q.includes('snowball') || q.includes('card') || q.includes('loan')) {
      const nonMortDebt = ccDebt + loanDebt;
      if (nonMortDebt === 0) {
        return {
          text: `Great news—you currently have ${formatMoney(0, currency)} in credit card and non-mortgage loan debt! Focus on maximizing your TFSA/RRSP investments.`,
          source: 'local',
          actionLabel: 'Track Investments',
          actionPage: 'investments',
        };
      }
      const highestAprCard = [...creditCards].sort((a, b) => (parseFloat(b.apr) || 0) - (parseFloat(a.apr) || 0))[0];
      const tip =
        highestAprCard && (parseFloat(highestAprCard.balance) || 0) > 0
          ? `Your highest-APR card is ${highestAprCard.card_name} at ${highestAprCard.apr}% (${formatMoney(parseFloat(highestAprCard.balance) || 0, currency)}).`
          : '';
      return {
        text: `You have ${formatMoney(nonMortDebt, currency)} in non-mortgage debt (${formatMoney(ccDebt, currency)} credit cards + ${formatMoney(loanDebt, currency)} other loans). ${tip} Using the Avalanche method (highest APR first) minimizes total interest paid.`,
        source: 'local',
        ...inferAction(question),
      };
    }

    if (q.includes('emergency') || q.includes('saving') || q.includes('invest') || q.includes('tfsa') || q.includes('rrsp') || q.includes('stock')) {
      const monthlyOutflows = cf.totalMonthlyExpenses || 3000;
      const target = monthlyOutflows * 3;
      const monthsCovered = monthlyOutflows > 0 ? (liquidSavingsAmt / monthlyOutflows).toFixed(1) : '0';
      return {
        text: `You have ${formatMoney(liquidSavingsAmt, currency)} in liquid savings, covering ~${monthsCovered} months of your ${formatMoney(monthlyOutflows, currency)}/mo outflows (3-month target: ${formatMoney(target, currency)}). Total investments stand at ${formatMoney(totalInvestments, currency)}.`,
        source: 'local',
        ...inferAction(question),
      };
    }

    if (q.includes('budget') || q.includes('spend') || q.includes('income') || q.includes('cash')) {
      return {
        text: `Your monthly take-home income is ${formatMoney(monthlyIncome, currency)} against ${formatMoney(cf.totalMonthlyExpenses, currency)} in total monthly outflows (${cf.isDeficit ? `-${formatMoney(cf.monthlyDeficitAmount, currency)} deficit` : `+${formatMoney(cf.monthlySurplusAmount, currency)} surplus`}).`,
        source: 'local',
        ...inferAction(question),
      };
    }

    return {
      text: `Quick snapshot: Net Worth is ${formatMoney(netWorth, currency)}, Monthly Income is ${formatMoney(monthlyIncome, currency)}, and Total Debt is ${formatMoney(totalDebts, currency)}. Ask me about your home carrying cost, mortgages, loans, stocks, or budget!`,
      source: 'local',
      ...inferAction(question),
    };
  };

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend ?? input).trim();
    if (!text || isThinking) return;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textToSend) setInput('');
    setIsThinking(true);

    const apiBase = import.meta.env.VITE_API_URL || '';
    try {
      const res = await fetch(`${apiBase}/api/v1/chat/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: nextHistory.slice(-6).map((m) => ({ role: m.role, text: m.text })),
          portfolio_context: buildPortfolioSnapshot(),
        }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setActiveEngine('gemini');
      const botMsg: ChatMessage = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        text: data.reply,
        source: 'gemini',
        model: data.model,
        ...inferAction(text),
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch {
      // Automatic fallback to local portfolio analyzer if backend or GOOGLE_API_KEY is unavailable
      setActiveEngine('local');
      const reply = buildLocalReply(text);
      const botMsg: ChatMessage = { id: `a-${Date.now() + 1}`, role: 'assistant', ...reply };
      setMessages((prev) => [...prev, botMsg]);
    } finally {
      setIsThinking(false);
    }
  };

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="fixed bottom-20 lg:bottom-6 right-5 z-40 flex items-center gap-2 px-4 py-3 bg-[#111827] dark:bg-[#7C4DFF] text-white rounded-full shadow-[0_14px_30px_-8px_rgba(17,24,39,0.38)] hover:opacity-95 transition-opacity"
          aria-label="Open AI Financial Advisor"
        >
          <Sparkles className="w-4 h-4 text-[#FF4A22] dark:text-white" />
          <span className="text-xs sm:text-sm font-semibold hidden sm:inline">Ask AI Advisor</span>
        </button>
      )}

      {isOpen && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-40 w-[calc(100vw-2rem)] sm:w-96 h-[510px] max-h-[76vh] bg-white dark:bg-[#131722] border border-white/90 dark:border-slate-800 rounded-[24px] shadow-[0_24px_60px_-15px_rgba(15,23,42,0.24)] flex flex-col overflow-hidden">
          <div className="px-5 py-4 bg-white dark:bg-[#131722] border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#111827] dark:bg-[#7C4DFF] text-white flex items-center justify-center relative">
                <MessageSquare className="w-4 h-4" />
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#FF4A22]" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[#111827] dark:text-white leading-tight">
                    FinanceAI Advisor
                  </h3>
                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-[#EAFBF0] text-[#16A34A] dark:bg-emerald-950/70 dark:text-emerald-300 font-semibold">
                    {activeEngine === 'gemini' ? 'Gemini AI' : 'Local Engine'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">Live portfolio &amp; solvency assistant</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {messages.length > 1 && (
                <button
                  type="button"
                  onClick={() => setMessages(messages.slice(0, 1))}
                  className="p-1.5 bg-[#F4F5F8] dark:bg-slate-800 text-slate-500 hover:text-[#111827] dark:hover:text-white rounded-xl transition-colors"
                  aria-label="Reset conversation"
                  title="Clear conversation"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 bg-[#F4F5F8] dark:bg-slate-800 text-slate-500 hover:text-[#111827] dark:hover:text-white rounded-xl transition-colors"
                aria-label="Close AI Advisor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8F9FB] dark:bg-[#0B0E14]">
            {messages.map((m) => {
              const renderFormattedText = (raw: string) =>
                raw.split('\n').map((line, lineIdx) => {
                  const trimmed = line.replace(/^#{1,4}\s+/, '').replace(/^\*\s+/, '• ').replace(/^-\s+/, '• ');
                  const parts = trimmed.split(/(\*\*[^*]+\*\*)/g);
                  return (
                    <span key={lineIdx} className="block">
                      {parts.map((part, pIdx) =>
                        part.startsWith('**') && part.endsWith('**') ? (
                          <strong key={pIdx} className="font-semibold">
                            {part.slice(2, -2)}
                          </strong>
                        ) : (
                          <React.Fragment key={pIdx}>{part}</React.Fragment>
                        )
                      )}
                    </span>
                  );
                });
              return (
                <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed space-y-0.5 ${
                      m.role === 'user'
                        ? 'bg-[#111827] dark:bg-[#7C4DFF] text-white rounded-br-sm'
                        : 'bg-white dark:bg-[#131722] text-[#111827] dark:text-slate-100 border border-slate-200/70 dark:border-slate-800 rounded-bl-sm shadow-sm'
                    }`}
                  >
                    {renderFormattedText(m.text)}
                  </div>
                  {m.actionLabel && m.actionPage && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(m.actionPage!);
                        setIsOpen(false);
                      }}
                      className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[#7C4DFF] hover:underline"
                    >
                      {m.actionLabel}
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
            {isThinking && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7C4DFF]" />
                <span>Analyzing your balance sheet...</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-[#131722] flex gap-1.5 overflow-x-auto no-scrollbar">
            {QUICK_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handleSend(p)}
                disabled={isThinking}
                className="shrink-0 text-[11px] px-2.5 py-1 rounded-xl bg-[#F4F5F8] dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-violet-50 hover:text-[#7C4DFF] transition-colors disabled:opacity-50"
              >
                {p}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-[#131722] flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your finances..."
              disabled={isThinking}
              className="flex-1 text-xs sm:text-sm px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 text-[#111827] dark:text-slate-100 outline-none focus:border-[#7C4DFF] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isThinking}
              className="p-2.5 bg-[#111827] dark:bg-[#7C4DFF] hover:opacity-95 text-white rounded-xl transition-opacity disabled:opacity-50"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};

export default AIChatAssistant;
