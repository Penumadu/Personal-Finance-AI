import React, { useState, useRef, useEffect } from 'react';
import { MessageSquare, X, Send, Sparkles, ArrowRight } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { Page } from './AIInsights';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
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
  const { investments, income, creditCards, debts, mortgages, transactions, budgets } = useFinance();
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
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
  }, [messages, isOpen]);

  const buildReply = (question: string): Omit<ChatMessage, 'id' | 'role'> => {
    const q = question.toLowerCase();

    const totalInvestments = investments.reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
    const totalPropValue = mortgages.reduce((s, m) => s + (parseFloat(m.propertyValue) || 0), 0);
    const totalAssets = totalInvestments + totalPropValue;

    const ccDebt = creditCards.reduce((s, c) => s + (parseFloat(c.balance) || 0), 0);
    const loanDebt = debts.reduce((s, d) => s + (parseFloat(d.balance) || 0), 0);
    const mortDebt = mortgages.reduce((s, m) => s + (parseFloat(m.currentBalance) || 0), 0);
    const totalDebts = ccDebt + loanDebt + mortDebt;
    const netWorth = totalAssets - totalDebts;

    const monthlyIncome = income.reduce((sum, inc) => {
      const amt = parseFloat(inc.amount) || 0;
      if (inc.frequency === 'weekly') return sum + amt * 4.33;
      if (inc.frequency === 'biweekly') return sum + amt * 2.17;
      if (inc.frequency === 'yearly') return sum + amt / 12;
      if (inc.frequency === 'quarterly') return sum + amt * 0.33;
      return sum + amt;
    }, 0);

    if (q.includes('net worth') || q.includes('asset') || q.includes('wealth')) {
      return {
        text: `Your current Net Worth is $${Math.round(netWorth).toLocaleString()} ($${Math.round(totalAssets).toLocaleString()} in assets minus $${Math.round(totalDebts).toLocaleString()} in liabilities). Investments make up $${Math.round(totalInvestments).toLocaleString()} and real estate is $${Math.round(totalPropValue).toLocaleString()}.`,
        actionLabel: 'View Dashboard',
        actionPage: 'dashboard',
      };
    }

    if (q.includes('mortgage') || q.includes('refinance') || q.includes('house') || q.includes('rate')) {
      if (mortgages.length === 0) {
        return {
          text: "You don't have any mortgages tracked yet. Add a property in the Mortgage Analyzer to get refinance and amortization insights.",
          actionLabel: 'Open Mortgage Analyzer',
          actionPage: 'mortgage',
        };
      }
      const highest = [...mortgages].sort((a, b) => parseFloat(b.interestRate) - parseFloat(a.interestRate))[0];
      const rate = parseFloat(highest.interestRate) || 0;
      const bal = parseFloat(highest.currentBalance) || 0;
      const market = 4.85;
      if (rate > market + 0.5) {
        const monthlySave = Math.round(((bal * (rate - market)) / 100) / 12);
        return {
          text: `Your ${highest.name} mortgage is at ${rate}% ($${bal.toLocaleString()} balance). Compared to a ~${market}% market rate, refinancing could save you roughly $${monthlySave.toLocaleString()}/month—check your renewal date (${highest.renewalDate}) to weigh any prepayment penalty.`,
          actionLabel: 'Analyze Mortgage',
          actionPage: 'mortgage',
        };
      }
      return {
        text: `Your highest mortgage rate is ${rate}% on ${highest.name}, which is fairly competitive against ~${market}% market rates. Keep an eye on your renewal date (${highest.renewalDate}) and consider accelerated bi-weekly payments.`,
        actionLabel: 'Open Mortgage Analyzer',
        actionPage: 'mortgage',
      };
    }

    if (q.includes('debt') || q.includes('payoff') || q.includes('avalanche') || q.includes('snowball') || q.includes('card')) {
      const nonMortDebt = ccDebt + loanDebt;
      if (nonMortDebt === 0) {
        return {
          text: 'Great news—you currently have $0 in credit card and loan debt! Focus on maximizing your TFSA/RRSP investments.',
          actionLabel: 'Track Investments',
          actionPage: 'investments',
        };
      }
      const highestAprCard = [...creditCards].sort((a, b) => parseFloat(b.apr) - parseFloat(a.apr))[0];
      const tip = highestAprCard && parseFloat(highestAprCard.balance) > 0
        ? `Your highest-APR card is ${highestAprCard.card_name} at ${highestAprCard.apr}% ($${parseFloat(highestAprCard.balance).toLocaleString()}).`
        : '';
      return {
        text: `You have $${Math.round(nonMortDebt).toLocaleString()} in non-mortgage debt ($${Math.round(ccDebt).toLocaleString()} credit cards + $${Math.round(loanDebt).toLocaleString()} loans). ${tip} Using the Avalanche method (highest APR first) will minimize total interest paid.`,
        actionLabel: 'Open Debt Payoff Planner',
        actionPage: 'debt',
      };
    }

    if (q.includes('emergency') || q.includes('saving') || q.includes('invest') || q.includes('tfsa') || q.includes('rrsp')) {
      const liquidSavings = investments
        .filter((i) => i.type === 'savings')
        .reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
      const monthlyBudget = budgets.reduce((s, b) => s + (parseFloat(b.limit) || 0), 0) || 3000;
      const target = monthlyBudget * 3;
      const monthsCovered = monthlyBudget > 0 ? (liquidSavings / monthlyBudget).toFixed(1) : '0';
      return {
        text: `You have $${Math.round(liquidSavings).toLocaleString()} in liquid savings, covering ~${monthsCovered} months of your $${Math.round(monthlyBudget).toLocaleString()}/mo budget. Recommended 3-month target is $${Math.round(target).toLocaleString()}. Total investments stand at $${Math.round(totalInvestments).toLocaleString()}.`,
        actionLabel: 'Manage Investments',
        actionPage: 'investments',
      };
    }

    if (q.includes('budget') || q.includes('spend') || q.includes('income') || q.includes('cash')) {
      const totalTx = transactions.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
      return {
        text: `Your estimated monthly income is $${Math.round(monthlyIncome).toLocaleString()}. You have ${transactions.length} logged transactions totaling $${totalTx.toFixed(2)}. Check Budget Analyzer for category-by-category limits.`,
        actionLabel: 'Open Budget Analyzer',
        actionPage: 'budget',
      };
    }

    return {
      text: `Here's a quick snapshot: Net Worth is $${Math.round(netWorth).toLocaleString()}, Monthly Income is $${Math.round(monthlyIncome).toLocaleString()}, and Total Debt is $${Math.round(totalDebts).toLocaleString()}. Ask me about your mortgage, debt payoff, emergency fund, or budget for tailored advice!`,
      actionLabel: 'View AI Insights',
      actionPage: 'insights',
    };
  };

  const handleSend = (textToSend?: string) => {
    const text = (textToSend ?? input).trim();
    if (!text) return;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text };
    const reply = buildReply(text);
    const botMsg: ChatMessage = { id: `a-${Date.now() + 1}`, role: 'assistant', ...reply };

    setMessages((prev) => [...prev, userMsg, botMsg]);
    if (!textToSend) setInput('');
  };

  return (
    <>
      {/* Floating Toggle Button */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-20 lg:bottom-6 right-5 z-50 flex items-center gap-2 px-4 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-full shadow-xl shadow-blue-600/30 hover:shadow-blue-600/50 hover:scale-105 transition-all"
          aria-label="Open AI Financial Advisor"
        >
          <Sparkles className="w-5 h-5" />
          <span className="text-sm font-semibold hidden sm:inline">Ask AI Advisor</span>
        </button>
      )}

      {/* Chat Drawer */}
      {isOpen && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 w-[calc(100vw-2rem)] sm:w-96 h-[500px] max-h-[75vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          <div className="px-4 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5" />
              <div>
                <h3 className="text-sm font-bold leading-tight">FinanceAI Advisor</h3>
                <p className="text-[11px] text-blue-100">Context-aware portfolio assistant</p>
              </div>
            </div>
            <button onClick={() => setIsOpen(false)} className="p-1 hover:bg-white/20 rounded-lg transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50 dark:bg-slate-950">
            {messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-blue-600 text-white rounded-br-sm'
                      : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700 rounded-bl-sm shadow-sm'
                  }`}
                >
                  {m.text}
                </div>
                {m.actionLabel && m.actionPage && (
                  <button
                    onClick={() => {
                      onNavigate(m.actionPage!);
                      setIsOpen(false);
                    }}
                    className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {m.actionLabel}
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
            <div ref={endRef} />
          </div>

          {/* Quick Prompts */}
          <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex gap-1.5 overflow-x-auto no-scrollbar">
            {QUICK_PROMPTS.map((p) => (
              <button
                key={p}
                onClick={() => handleSend(p)}
                className="shrink-0 text-[11px] px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-blue-50 hover:text-blue-700 transition-colors"
              >
                {p}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your finances..."
              className="flex-1 text-sm px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            <button
              type="submit"
              className="p-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors"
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
