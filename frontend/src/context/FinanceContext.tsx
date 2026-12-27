import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { collection, query, where, onSnapshot, addDoc, deleteDoc, doc, setDoc, updateDoc, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from './AuthContext';
import {
  BocRatesSnapshot,
  fetchCanadaRates,
  getFallbackBocRates,
  getStoredRatesApiKey,
  setStoredRatesApiKey,
} from '../lib/bocRates';
import {
  SAMPLE_INVESTMENTS,
  SAMPLE_INCOME,
  SAMPLE_CREDIT_CARDS,
  SAMPLE_DEBTS,
  SAMPLE_MORTGAGES,
  SAMPLE_TRANSACTIONS,
  SAMPLE_BUDGETS,
  SAMPLE_RECURRING_BILLS,
} from '../lib/sampleData';

export interface StockHolding {
  id: string;
  symbol: string;
  name?: string;
  shares: number;
  avgCost?: number;
  lastPrice?: number;
  previousClose?: number;
  dayChangePercent?: number;
  currency?: string;
  fxToPortfolio?: number;
  lastSyncedAt?: string;
}

export interface InvestmentItem {
  id: string;
  name: string;
  type: 'tfsa' | 'rrsp' | 'non_registered' | 'resp' | 'corp' | 'rental' | 'stocks' | 'bonds' | 'gics' | 'savings';
  value: string;
  return_rate: string;
  ytd_return: string;
  provider: string;
  risk_level: 'low' | 'medium' | 'high';
  last_updated: string;
  holdings?: StockHolding[];
  cash_balance?: string;
}

export interface IncomeItem {
  id: string;
  source_type: string;
  source_name: string;
  amount: string;
  frequency: string;
  earner?: string;
  taxType?: 'after_tax' | 'pre_tax';
  taxRate?: string;
}

export interface CreditCardItem {
  id: string;
  card_name: string;
  balance: string;
  apr: string;
  credit_limit: string;
}

export interface DebtItem {
  id: string;
  name: string;
  balance: string;
  interest_rate: string;
  minimum_payment: string;
  loan_type?: 'car' | 'loc' | 'heloc' | 'student' | 'personal' | 'other';
  credit_limit?: string;
}

export interface MortgageItem {
  id: string;
  name: string;
  address: string;
  propertyValue: string;
  currentBalance: string;
  interestRate: string;
  monthlyPayment: string;
  propertyTaxAnnual?: string;
  homeInsuranceMonthly?: string;
  hoaMonthly?: string;
  originalAmount: string;
  startDate: string;
  termMonths: string;
  loanType: 'fixed' | 'variable' | 'heloc';
  renewalDate: string;
  paymentFrequency: 'monthly' | 'biweekly' | 'accelerated';
  balanceAsOfDate?: string;
  primeSpread?: string;
  variablePaymentType?: 'adjustable' | 'static';
  propertyUse?: 'primary' | 'rental';
}

export interface RecurringBillItem {
  id: string;
  name: string;
  category: string;
  amount: string;
  frequency: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';
  essential: boolean;
  dueDay?: string;
}

export interface TransactionItem {
  id: string;
  date: string;
  description: string;
  amount: string;
  category: string;
}

export interface BudgetLimitItem {
  category: string;
  limit: string;
}

export interface FinancialGoalItem {
  id: string;
  name: string;
  target: string;
  current: string;
  color: string;
  linkedType?: 'savings' | 'investments' | 'custom';
}

export interface UserPreferences {
  fullName: string;
  householdName: string;
  currency: 'CAD' | 'USD' | 'EUR' | 'GBP';
  effectiveTaxRate: number;
  useNetIncome: boolean;
  darkMode: boolean;
  notifications: {
    rateAlerts: boolean;
    budgetAlerts: boolean;
    weeklyDigest: boolean;
  };
  registeredLimits?: {
    tfsaRoom?: string;
    rrspRoom?: string;
    respRoom?: string;
  };
}

const DEFAULT_PREFS: UserPreferences = {
  fullName: 'Srini Finance',
  householdName: 'The Finance Family',
  currency: 'CAD',
  effectiveTaxRate: 25,
  useNetIncome: true,
  darkMode: false,
  notifications: {
    rateAlerts: true,
    budgetAlerts: true,
    weeklyDigest: false,
  },
};

const STORAGE_KEYS = {
  investments: 'guest_investments',
  income: 'guest_income',
  creditCards: 'guest_credit_cards',
  debts: 'guest_debts',
  mortgages: 'guest_mortgages',
  transactions: 'guest_transactions',
  recurringBills: 'guest_recurring_bills',
  budgets: 'guest_budgets',
  goals: 'guest_goals',
  preferences: 'financeai_preferences',
};

const DEFAULT_GOALS: FinancialGoalItem[] = [
  { id: 'goal-emergency', name: 'Emergency Fund (6 Months)', target: '30000', current: '15000', color: '#3B82F6', linkedType: 'savings' },
  { id: 'goal-invest', name: 'Long-Term Investment Portfolio', target: '250000', current: '135000', color: '#10B981', linkedType: 'investments' },
];

function loadGuestItem<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

interface FinanceContextType {
  investments: InvestmentItem[];
  income: IncomeItem[];
  creditCards: CreditCardItem[];
  debts: DebtItem[];
  mortgages: MortgageItem[];
  transactions: TransactionItem[];
  recurringBills: RecurringBillItem[];
  budgets: BudgetLimitItem[];
  goals: FinancialGoalItem[];
  preferences: UserPreferences;
  loading: boolean;
  canadaRates: BocRatesSnapshot;
  canadaRatesLoading: boolean;
  rateShockBps: number;
  setRateShockBps: (bps: number) => void;
  refreshCanadaRates: (forceRefresh?: boolean, customApiKey?: string) => Promise<void>;
  ratesApiKey: string;
  setRatesApiKey: (key: string) => void;
  // CRUD helpers
  addInvestment: (item: Omit<InvestmentItem, 'id'>) => Promise<void>;
  updateInvestment: (id: string, item: Omit<InvestmentItem, 'id'>) => Promise<void>;
  removeInvestment: (id: string) => Promise<void>;
  addIncome: (item: Omit<IncomeItem, 'id'>) => Promise<void>;
  updateIncome: (id: string, item: Omit<IncomeItem, 'id'>) => Promise<void>;
  removeIncome: (id: string) => Promise<void>;
  addCreditCard: (item: Omit<CreditCardItem, 'id'>) => Promise<void>;
  updateCreditCard: (id: string, item: Omit<CreditCardItem, 'id'>) => Promise<void>;
  removeCreditCard: (id: string) => Promise<void>;
  addDebt: (item: Omit<DebtItem, 'id'>) => Promise<void>;
  updateDebt: (id: string, item: Omit<DebtItem, 'id'>) => Promise<void>;
  removeDebt: (id: string) => Promise<void>;
  addMortgage: (item: Omit<MortgageItem, 'id'>) => Promise<MortgageItem>;
  updateMortgage: (id: string, item: Omit<MortgageItem, 'id'>) => Promise<void>;
  removeMortgage: (id: string) => Promise<void>;
  addTransaction: (item: Omit<TransactionItem, 'id'>) => Promise<void>;
  updateTransaction: (id: string, item: Omit<TransactionItem, 'id'>) => Promise<void>;
  addTransactionsBulk: (items: Omit<TransactionItem, 'id'>[]) => Promise<void>;
  removeTransaction: (id: string) => Promise<void>;
  addRecurringBill: (item: Omit<RecurringBillItem, 'id'>) => Promise<void>;
  updateRecurringBill: (id: string, item: Omit<RecurringBillItem, 'id'>) => Promise<void>;
  removeRecurringBill: (id: string) => Promise<void>;
  updateBudgetLimit: (category: string, limit: string) => Promise<void>;
  addBudgetCategory: (category: string, limit: string) => Promise<void>;
  removeBudgetCategory: (category: string) => Promise<void>;
  addGoal: (goal: Omit<FinancialGoalItem, 'id'>) => Promise<void>;
  updateGoal: (id: string, goal: Omit<FinancialGoalItem, 'id'>) => Promise<void>;
  removeGoal: (id: string) => Promise<void>;
  updatePreferences: (prefs: Partial<UserPreferences>) => void;
  resetGuestData: () => void;
  exportBackupData: () => string;
  importBackupData: (jsonText: string) => Promise<{ itemCount: number }>;
}

const FinanceContext = createContext<FinanceContextType | undefined>(undefined);

export const FinanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [investments, setInvestments] = useState<InvestmentItem[]>([]);
  const [income, setIncome] = useState<IncomeItem[]>([]);
  const [creditCards, setCreditCards] = useState<CreditCardItem[]>([]);
  const [debts, setDebts] = useState<DebtItem[]>([]);
  const [mortgages, setMortgages] = useState<MortgageItem[]>([]);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [recurringBills, setRecurringBills] = useState<RecurringBillItem[]>([]);
  const [budgets, setBudgets] = useState<BudgetLimitItem[]>(SAMPLE_BUDGETS);
  const [goals, setGoals] = useState<FinancialGoalItem[]>(DEFAULT_GOALS);
  const [canadaRates, setCanadaRates] = useState<BocRatesSnapshot>(() => getFallbackBocRates());
  const [canadaRatesLoading, setCanadaRatesLoading] = useState<boolean>(false);
  const [rateShockBps, setRateShockBps] = useState<number>(0);
  const [ratesApiKey, setRatesApiKeyState] = useState<string>(() => getStoredRatesApiKey());
  const [preferences, setPreferences] = useState<UserPreferences>(() => {
    const loaded = loadGuestItem<Partial<UserPreferences>>(STORAGE_KEYS.preferences, DEFAULT_PREFS);
    return {
      ...DEFAULT_PREFS,
      ...loaded,
      notifications: {
        ...DEFAULT_PREFS.notifications,
        ...(loaded?.notifications || {}),
      },
    };
  });

  const setRatesApiKey = useCallback((key: string) => {
    setStoredRatesApiKey(key);
    setRatesApiKeyState(key.trim());
  }, []);

  const refreshCanadaRates = useCallback(
    async (forceRefresh = false, customApiKey?: string) => {
      setCanadaRatesLoading(true);
      try {
        const snap = await fetchCanadaRates(forceRefresh, customApiKey ?? ratesApiKey);
        setCanadaRates(snap);
      } finally {
        setCanadaRatesLoading(false);
      }
    },
    [ratesApiKey]
  );

  // Fetch live Bank of Canada rates on startup
  useEffect(() => {
    void refreshCanadaRates(false);
  }, [refreshCanadaRates]);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [preferences.darkMode]);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    if (user.isAnonymous || !db) {
      setInvestments(loadGuestItem(STORAGE_KEYS.investments, SAMPLE_INVESTMENTS as InvestmentItem[]));
      setIncome(loadGuestItem(STORAGE_KEYS.income, SAMPLE_INCOME));
      setCreditCards(loadGuestItem(STORAGE_KEYS.creditCards, SAMPLE_CREDIT_CARDS));
      setDebts(loadGuestItem(STORAGE_KEYS.debts, SAMPLE_DEBTS));
      setMortgages(loadGuestItem(STORAGE_KEYS.mortgages, SAMPLE_MORTGAGES as MortgageItem[]));
      setTransactions(loadGuestItem(STORAGE_KEYS.transactions, SAMPLE_TRANSACTIONS));
      setRecurringBills(loadGuestItem(STORAGE_KEYS.recurringBills, SAMPLE_RECURRING_BILLS as RecurringBillItem[]));
      setBudgets(loadGuestItem(STORAGE_KEYS.budgets, SAMPLE_BUDGETS));
      setGoals(loadGuestItem(STORAGE_KEYS.goals, DEFAULT_GOALS));
      setLoading(false);
      return;
    }

    const firestore = db;
    const unsubscribes: (() => void)[] = [];

    const handleSnapshotError = (label: string) => (err: unknown) => {
      console.warn(`[Firestore] Listener warning on "${label}":`, err);
    };

    const subscribeCol = <T,>(colName: string, setter: React.Dispatch<React.SetStateAction<T[]>>, sortByDate = false) => {
      const q = query(collection(firestore, colName), where('userId', '==', user.uid));
      const unsub = onSnapshot(
        q,
        (snapshot) => {
          const docs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() })) as any[];
          if (sortByDate) {
            docs.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
          }
          setter(docs as T[]);
        },
        handleSnapshotError(colName)
      );
      unsubscribes.push(unsub);
    };

    subscribeCol<InvestmentItem>('investments', setInvestments);
    subscribeCol<IncomeItem>('income_sources', setIncome);
    subscribeCol<CreditCardItem>('credit_cards', setCreditCards);
    subscribeCol<DebtItem>('debts', setDebts);
    subscribeCol<MortgageItem>('mortgages', setMortgages);
    subscribeCol<TransactionItem>('transactions', setTransactions, true);
    subscribeCol<RecurringBillItem>('recurring_bills', setRecurringBills);

    const unsubBudgets = onSnapshot(
      doc(firestore, 'budgets', user.uid),
      (docSnap) => {
        if (docSnap.exists() && docSnap.data().limits) {
          setBudgets(docSnap.data().limits);
        } else {
          setBudgets(SAMPLE_BUDGETS);
        }
      },
      handleSnapshotError('budgets')
    );
    unsubscribes.push(unsubBudgets);

    const unsubGoals = onSnapshot(
      doc(firestore, 'goals', user.uid),
      (docSnap) => {
        if (docSnap.exists() && docSnap.data().items) {
          setGoals(docSnap.data().items);
        } else {
          setGoals(DEFAULT_GOALS);
        }
      },
      handleSnapshotError('goals')
    );
    unsubscribes.push(unsubGoals);

    const unsubPrefs = onSnapshot(
      doc(firestore, 'user_preferences', user.uid),
      (docSnap) => {
        if (docSnap.exists()) {
          const remote = docSnap.data() as Partial<UserPreferences>;
          setPreferences((prev) => ({
            ...DEFAULT_PREFS,
            ...prev,
            ...remote,
            notifications: {
              ...DEFAULT_PREFS.notifications,
              ...(remote?.notifications || prev.notifications),
            },
          }));
        }
      },
      handleSnapshotError('user_preferences')
    );
    unsubscribes.push(unsubPrefs);

    setLoading(false);
    return () => unsubscribes.forEach((u) => u());
  }, [user]);

  const isGuest = !user || user.isAnonymous || !db;

  const genId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const addInvestment = useCallback(async (item: Omit<InvestmentItem, 'id'>) => {
    if (isGuest) {
      setInvestments((prev) => {
        const next = [...prev, { ...item, id: genId() }];
        localStorage.setItem(STORAGE_KEYS.investments, JSON.stringify(next));
        return next;
      });
      return;
    }
    await addDoc(collection(db!, 'investments'), { ...item, userId: user!.uid, createdAt: new Date().toISOString() });
  }, [isGuest, user]);

  const updateInvestment = useCallback(async (id: string, item: Omit<InvestmentItem, 'id'>) => {
    if (isGuest) {
      setInvestments((prev) => {
        const next = prev.map((i) => (i.id === id ? { ...item, id } : i));
        localStorage.setItem(STORAGE_KEYS.investments, JSON.stringify(next));
        return next;
      });
      return;
    }
    await updateDoc(doc(db!, 'investments', id), { ...item });
  }, [isGuest]);

  const removeInvestment = useCallback(async (id: string) => {
    if (isGuest) {
      setInvestments((prev) => {
        const next = prev.filter((i) => i.id !== id);
        localStorage.setItem(STORAGE_KEYS.investments, JSON.stringify(next));
        return next;
      });
      return;
    }
    await deleteDoc(doc(db!, 'investments', id));
  }, [isGuest]);

  const addIncome = useCallback(async (item: Omit<IncomeItem, 'id'>) => {
    if (isGuest) {
      setIncome((prev) => {
        const next = [...prev, { ...item, id: genId() }];
        localStorage.setItem(STORAGE_KEYS.income, JSON.stringify(next));
        return next;
      });
      return;
    }
    await addDoc(collection(db!, 'income_sources'), { ...item, userId: user!.uid, createdAt: new Date().toISOString() });
  }, [isGuest, user]);

  const updateIncome = useCallback(async (id: string, item: Omit<IncomeItem, 'id'>) => {
    if (isGuest) {
      setIncome((prev) => {
        const next = prev.map((i) => (i.id === id ? { ...item, id } : i));
        localStorage.setItem(STORAGE_KEYS.income, JSON.stringify(next));
        return next;
      });
      return;
    }
    await updateDoc(doc(db!, 'income_sources', id), { ...item });
  }, [isGuest]);

  const removeIncome = useCallback(async (id: string) => {
    if (isGuest) {
      setIncome((prev) => {
        const next = prev.filter((i) => i.id !== id);
        localStorage.setItem(STORAGE_KEYS.income, JSON.stringify(next));
        return next;
      });
      return;
    }
    await deleteDoc(doc(db!, 'income_sources', id));
  }, [isGuest]);

  const addCreditCard = useCallback(async (item: Omit<CreditCardItem, 'id'>) => {
    if (isGuest) {
      setCreditCards((prev) => {
        const next = [...prev, { ...item, id: genId() }];
        localStorage.setItem(STORAGE_KEYS.creditCards, JSON.stringify(next));
        return next;
      });
      return;
    }
    await addDoc(collection(db!, 'credit_cards'), { ...item, userId: user!.uid, createdAt: new Date().toISOString() });
  }, [isGuest, user]);

  const updateCreditCard = useCallback(async (id: string, item: Omit<CreditCardItem, 'id'>) => {
    if (isGuest) {
      setCreditCards((prev) => {
        const next = prev.map((i) => (i.id === id ? { ...item, id } : i));
        localStorage.setItem(STORAGE_KEYS.creditCards, JSON.stringify(next));
        return next;
      });
      return;
    }
    await updateDoc(doc(db!, 'credit_cards', id), { ...item });
  }, [isGuest]);

  const removeCreditCard = useCallback(async (id: string) => {
    if (isGuest) {
      setCreditCards((prev) => {
        const next = prev.filter((i) => i.id !== id);
        localStorage.setItem(STORAGE_KEYS.creditCards, JSON.stringify(next));
        return next;
      });
      return;
    }
    await deleteDoc(doc(db!, 'credit_cards', id));
  }, [isGuest]);

  const addDebt = useCallback(async (item: Omit<DebtItem, 'id'>) => {
    if (isGuest) {
      setDebts((prev) => {
        const next = [...prev, { ...item, id: genId() }];
        localStorage.setItem(STORAGE_KEYS.debts, JSON.stringify(next));
        return next;
      });
      return;
    }
    await addDoc(collection(db!, 'debts'), { ...item, userId: user!.uid, createdAt: new Date().toISOString() });
  }, [isGuest, user]);

  const updateDebt = useCallback(async (id: string, item: Omit<DebtItem, 'id'>) => {
    if (isGuest) {
      setDebts((prev) => {
        const next = prev.map((i) => (i.id === id ? { ...item, id } : i));
        localStorage.setItem(STORAGE_KEYS.debts, JSON.stringify(next));
        return next;
      });
      return;
    }
    await updateDoc(doc(db!, 'debts', id), { ...item });
  }, [isGuest]);

  const removeDebt = useCallback(async (id: string) => {
    if (isGuest) {
      setDebts((prev) => {
        const next = prev.filter((i) => i.id !== id);
        localStorage.setItem(STORAGE_KEYS.debts, JSON.stringify(next));
        return next;
      });
      return;
    }
    await deleteDoc(doc(db!, 'debts', id));
  }, [isGuest]);

  const addMortgage = useCallback(async (item: Omit<MortgageItem, 'id'>): Promise<MortgageItem> => {
    if (isGuest) {
      const created: MortgageItem = { ...item, id: genId() };
      setMortgages((prev) => {
        const next = [...prev, created];
        localStorage.setItem(STORAGE_KEYS.mortgages, JSON.stringify(next));
        return next;
      });
      return created;
    }
    const ref = await addDoc(collection(db!, 'mortgages'), { ...item, userId: user!.uid, createdAt: new Date().toISOString() });
    return { ...item, id: ref.id };
  }, [isGuest, user]);

  const updateMortgage = useCallback(async (id: string, item: Omit<MortgageItem, 'id'>) => {
    if (isGuest) {
      setMortgages((prev) => {
        const next = prev.map((i) => (i.id === id ? { ...item, id } : i));
        localStorage.setItem(STORAGE_KEYS.mortgages, JSON.stringify(next));
        return next;
      });
      return;
    }
    await updateDoc(doc(db!, 'mortgages', id), { ...item });
  }, [isGuest]);

  const removeMortgage = useCallback(async (id: string) => {
    if (isGuest) {
      setMortgages((prev) => {
        const next = prev.filter((i) => i.id !== id);
        localStorage.setItem(STORAGE_KEYS.mortgages, JSON.stringify(next));
        return next;
      });
      return;
    }
    await deleteDoc(doc(db!, 'mortgages', id));
  }, [isGuest]);

  const addTransaction = useCallback(async (item: Omit<TransactionItem, 'id'>) => {
    if (isGuest) {
      setTransactions((prev) => {
        const next = [{ ...item, id: genId() }, ...prev];
        localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(next));
        return next;
      });
      return;
    }
    await addDoc(collection(db!, 'transactions'), { ...item, userId: user!.uid, createdAt: new Date().toISOString() });
  }, [isGuest, user]);

  const updateTransaction = useCallback(async (id: string, item: Omit<TransactionItem, 'id'>) => {
    if (isGuest) {
      setTransactions((prev) => {
        const next = prev.map((i) => (i.id === id ? { ...item, id } : i));
        localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(next));
        return next;
      });
      return;
    }
    await updateDoc(doc(db!, 'transactions', id), { ...item });
  }, [isGuest]);

  const addTransactionsBulk = useCallback(async (items: Omit<TransactionItem, 'id'>[]) => {
    if (isGuest) {
      setTransactions((prev) => {
        const created = items.map((item) => ({ ...item, id: genId() }));
        const next = [...created, ...prev];
        localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(next));
        return next;
      });
      return;
    }
    await Promise.all(
      items.map((tx) =>
        addDoc(collection(db!, 'transactions'), {
          ...tx,
          amount: tx.amount.toString(),
          userId: user!.uid,
          createdAt: new Date().toISOString(),
        })
      )
    );
  }, [isGuest, user]);

  const removeTransaction = useCallback(async (id: string) => {
    if (isGuest) {
      setTransactions((prev) => {
        const next = prev.filter((i) => i.id !== id);
        localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(next));
        return next;
      });
      return;
    }
    await deleteDoc(doc(db!, 'transactions', id));
  }, [isGuest]);

  const addRecurringBill = useCallback(async (item: Omit<RecurringBillItem, 'id'>) => {
    if (isGuest) {
      setRecurringBills((prev) => {
        const next = [...prev, { ...item, id: genId() }];
        localStorage.setItem(STORAGE_KEYS.recurringBills, JSON.stringify(next));
        return next;
      });
      return;
    }
    await addDoc(collection(db!, 'recurring_bills'), { ...item, userId: user!.uid, createdAt: new Date().toISOString() });
  }, [isGuest, user]);

  const updateRecurringBill = useCallback(async (id: string, item: Omit<RecurringBillItem, 'id'>) => {
    if (isGuest) {
      setRecurringBills((prev) => {
        const next = prev.map((i) => (i.id === id ? { ...item, id } : i));
        localStorage.setItem(STORAGE_KEYS.recurringBills, JSON.stringify(next));
        return next;
      });
      return;
    }
    await updateDoc(doc(db!, 'recurring_bills', id), { ...item });
  }, [isGuest]);

  const removeRecurringBill = useCallback(async (id: string) => {
    if (isGuest) {
      setRecurringBills((prev) => {
        const next = prev.filter((i) => i.id !== id);
        localStorage.setItem(STORAGE_KEYS.recurringBills, JSON.stringify(next));
        return next;
      });
      return;
    }
    await deleteDoc(doc(db!, 'recurring_bills', id));
  }, [isGuest]);

  const updateBudgetLimit = useCallback(async (category: string, limit: string) => {
    const exists = budgets.some((b) => b.category === category);
    const next = exists
      ? budgets.map((b) => (b.category === category ? { ...b, limit } : b))
      : [...budgets, { category, limit }];
    setBudgets(next);
    if (isGuest) {
      localStorage.setItem(STORAGE_KEYS.budgets, JSON.stringify(next));
    } else {
      await setDoc(doc(db!, 'budgets', user!.uid), { limits: next }, { merge: true });
    }
  }, [budgets, isGuest, user]);

  const addBudgetCategory = useCallback(async (category: string, limit: string) => {
    const trimmed = category.trim();
    if (!trimmed) return;
    await updateBudgetLimit(trimmed, limit);
  }, [updateBudgetLimit]);

  const removeBudgetCategory = useCallback(async (category: string) => {
    const next = budgets.filter((b) => b.category !== category);
    setBudgets(next);
    if (isGuest) {
      localStorage.setItem(STORAGE_KEYS.budgets, JSON.stringify(next));
    } else {
      await setDoc(doc(db!, 'budgets', user!.uid), { limits: next }, { merge: true });
    }
  }, [budgets, isGuest, user]);

  const addGoal = useCallback(async (goal: Omit<FinancialGoalItem, 'id'>) => {
    const next = [...goals, { ...goal, id: genId() }];
    setGoals(next);
    if (isGuest) {
      localStorage.setItem(STORAGE_KEYS.goals, JSON.stringify(next));
    } else {
      await setDoc(doc(db!, 'goals', user!.uid), { items: next }, { merge: true });
    }
  }, [goals, isGuest, user]);

  const updateGoal = useCallback(async (id: string, goal: Omit<FinancialGoalItem, 'id'>) => {
    const next = goals.map((g) => (g.id === id ? { ...goal, id } : g));
    setGoals(next);
    if (isGuest) {
      localStorage.setItem(STORAGE_KEYS.goals, JSON.stringify(next));
    } else {
      await setDoc(doc(db!, 'goals', user!.uid), { items: next }, { merge: true });
    }
  }, [goals, isGuest, user]);

  const removeGoal = useCallback(async (id: string) => {
    const next = goals.filter((g) => g.id !== id);
    setGoals(next);
    if (isGuest) {
      localStorage.setItem(STORAGE_KEYS.goals, JSON.stringify(next));
    } else {
      await setDoc(doc(db!, 'goals', user!.uid), { items: next }, { merge: true });
    }
  }, [goals, isGuest, user]);

  const updatePreferences = useCallback((partial: Partial<UserPreferences>) => {
    setPreferences((prev) => {
      const next = {
        ...prev,
        ...partial,
        notifications: {
          ...prev.notifications,
          ...(partial.notifications || {}),
        },
      };
      localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(next));
      if (!isGuest && db && user) {
        void setDoc(doc(db, 'user_preferences', user.uid), next, { merge: true });
      }
      return next;
    });
  }, [isGuest, user]);

  const resetGuestData = useCallback(() => {
    Object.values(STORAGE_KEYS).forEach((k) => {
      if (k !== STORAGE_KEYS.preferences) localStorage.removeItem(k);
    });
    setRateShockBps(0);
    setInvestments(SAMPLE_INVESTMENTS as InvestmentItem[]);
    setIncome(SAMPLE_INCOME);
    setCreditCards(SAMPLE_CREDIT_CARDS);
    setDebts(SAMPLE_DEBTS);
    setMortgages(SAMPLE_MORTGAGES as MortgageItem[]);
    setTransactions(SAMPLE_TRANSACTIONS);
    setRecurringBills(SAMPLE_RECURRING_BILLS as RecurringBillItem[]);
    setBudgets(SAMPLE_BUDGETS);
    setGoals(DEFAULT_GOALS);
  }, []);

  const exportBackupData = useCallback((): string => {
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      householdName: preferences.householdName,
      currency: preferences.currency,
      preferences,
      income,
      mortgages,
      recurringBills,
      transactions,
      debts,
      creditCards,
      investments,
      budgets,
      goals,
    };
    return JSON.stringify(payload, null, 2);
  }, [preferences, income, mortgages, recurringBills, transactions, debts, creditCards, investments, budgets, goals]);

  const importBackupData = useCallback(
    async (jsonText: string): Promise<{ itemCount: number }> => {
      const parsed = JSON.parse(jsonText);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid backup JSON file.');
      }

      const withIds = <T extends { id?: string }>(arr: unknown, fallback: T[]): (T & { id: string })[] => {
        if (!Array.isArray(arr)) return fallback.map((x) => ({ ...x, id: x.id || genId() }));
        return arr.map((item: any) => ({ ...item, id: String(item?.id || genId()) }));
      };

      const nextPrefs: UserPreferences = {
        ...DEFAULT_PREFS,
        ...(parsed.preferences || {}),
        householdName: parsed.preferences?.householdName || parsed.householdName || preferences.householdName,
        currency: parsed.preferences?.currency || parsed.currency || preferences.currency,
        notifications: {
          ...DEFAULT_PREFS.notifications,
          ...(parsed.preferences?.notifications || {}),
        },
      };

      const nextIncome = withIds<IncomeItem>(parsed.income, income);
      const nextMortgages = withIds<MortgageItem>(parsed.mortgages, mortgages);
      const nextBills = withIds<RecurringBillItem>(parsed.recurringBills, recurringBills);
      const nextTx = withIds<TransactionItem>(parsed.transactions, transactions);
      const nextDebts = withIds<DebtItem>(parsed.debts, debts);
      const nextCards = withIds<CreditCardItem>(parsed.creditCards, creditCards);
      const nextInv = withIds<InvestmentItem>(parsed.investments, investments);
      const nextBudgets: BudgetLimitItem[] = Array.isArray(parsed.budgets) ? parsed.budgets : budgets;
      const nextGoals = withIds<FinancialGoalItem>(parsed.goals, goals);

      setPreferences(nextPrefs);
      localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(nextPrefs));

      if (isGuest) {
        setIncome(nextIncome);
        setMortgages(nextMortgages);
        setRecurringBills(nextBills);
        setTransactions(nextTx);
        setDebts(nextDebts);
        setCreditCards(nextCards);
        setInvestments(nextInv);
        setBudgets(nextBudgets);
        setGoals(nextGoals);

        localStorage.setItem(STORAGE_KEYS.income, JSON.stringify(nextIncome));
        localStorage.setItem(STORAGE_KEYS.mortgages, JSON.stringify(nextMortgages));
        localStorage.setItem(STORAGE_KEYS.recurringBills, JSON.stringify(nextBills));
        localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(nextTx));
        localStorage.setItem(STORAGE_KEYS.debts, JSON.stringify(nextDebts));
        localStorage.setItem(STORAGE_KEYS.creditCards, JSON.stringify(nextCards));
        localStorage.setItem(STORAGE_KEYS.investments, JSON.stringify(nextInv));
        localStorage.setItem(STORAGE_KEYS.budgets, JSON.stringify(nextBudgets));
        localStorage.setItem(STORAGE_KEYS.goals, JSON.stringify(nextGoals));
      } else if (db && user) {
        const replaceCol = async (colName: string, items: any[]) => {
          const existing = await getDocs(query(collection(db!, colName), where('userId', '==', user.uid)));
          await Promise.all(existing.docs.map((d) => deleteDoc(doc(db!, colName, d.id))));
          await Promise.all(
            items.map(({ id: _id, liveBalanceToday: _lb, equityToday: _eq, ...rest }) =>
              addDoc(collection(db!, colName), {
                ...rest,
                userId: user.uid,
                createdAt: new Date().toISOString(),
              })
            )
          );
        };

        await Promise.all([
          replaceCol('income_sources', nextIncome),
          replaceCol('mortgages', nextMortgages),
          replaceCol('recurring_bills', nextBills),
          replaceCol('transactions', nextTx),
          replaceCol('debts', nextDebts),
          replaceCol('credit_cards', nextCards),
          replaceCol('investments', nextInv),
          setDoc(doc(db, 'budgets', user.uid), { limits: nextBudgets }, { merge: true }),
          setDoc(doc(db, 'goals', user.uid), { items: nextGoals }, { merge: true }),
          setDoc(doc(db, 'user_preferences', user.uid), nextPrefs, { merge: true }),
        ]);
      }

      const itemCount =
        nextIncome.length +
        nextMortgages.length +
        nextBills.length +
        nextTx.length +
        nextDebts.length +
        nextCards.length +
        nextInv.length;
      return { itemCount };
    },
    [
      isGuest,
      user,
      preferences,
      income,
      mortgages,
      recurringBills,
      transactions,
      debts,
      creditCards,
      investments,
      budgets,
      goals,
    ]
  );

  return (
    <FinanceContext.Provider
      value={{
        investments,
        income,
        creditCards,
        debts,
        mortgages,
        transactions,
        recurringBills,
        budgets,
        goals,
        preferences,
        loading,
        canadaRates,
        canadaRatesLoading,
        rateShockBps,
        setRateShockBps,
        refreshCanadaRates,
        ratesApiKey,
        setRatesApiKey,
        addInvestment,
        updateInvestment,
        removeInvestment,
        addIncome,
        updateIncome,
        removeIncome,
        addCreditCard,
        updateCreditCard,
        removeCreditCard,
        addDebt,
        updateDebt,
        removeDebt,
        addMortgage,
        updateMortgage,
        removeMortgage,
        addTransaction,
        updateTransaction,
        addTransactionsBulk,
        removeTransaction,
        addRecurringBill,
        updateRecurringBill,
        removeRecurringBill,
        updateBudgetLimit,
        addBudgetCategory,
        removeBudgetCategory,
        addGoal,
        updateGoal,
        removeGoal,
        updatePreferences,
        resetGuestData,
        exportBackupData,
        importBackupData,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
};

export const useFinance = () => {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used within a FinanceProvider');
  return ctx;
};
