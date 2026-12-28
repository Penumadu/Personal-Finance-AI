import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  deleteDoc,
  doc,
  setDoc,
  updateDoc,
  getDocs,
  writeBatch,
  deleteField,
} from 'firebase/firestore';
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
  type:
    | 'tfsa'
    | 'rrsp'
    | 'fhsa'
    | 'non_registered'
    | 'resp'
    | 'corp'
    | 'rental'
    | 'stocks'
    | 'bonds'
    | 'gics'
    | 'savings';
  value: string;
  return_rate: string;
  ytd_return: string;
  provider: string;
  risk_level: 'low' | 'medium' | 'high';
  last_updated: string;
  holdings?: StockHolding[];
  cash_balance?: string;
  contributedAmount?: string;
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

export interface NetWorthSnapshotItem {
  monthKey: string; // YYYY-MM
  dateISO: string; // YYYY-MM-DD
  netWorth: number;
  totalAssets: number;
  totalLiabilities: number;
  liquidAssets: number;
  propertyEquity: number;
  note?: string;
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
    fhsaRoom?: string;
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
  netWorthSnapshots: 'guest_net_worth_snapshots',
  preferences: 'financeai_preferences',
};

const DEFAULT_GOALS: FinancialGoalItem[] = [
  { id: 'goal-emergency', name: 'Emergency Fund (6 Months)', target: '30000', current: '15000', color: '#3B82F6', linkedType: 'savings' },
  { id: 'goal-invest', name: 'Long-Term Investment Portfolio', target: '250000', current: '135000', color: '#10B981', linkedType: 'investments' },
];

const VALID_INVESTMENT_TYPES = new Set([
  'tfsa',
  'rrsp',
  'fhsa',
  'non_registered',
  'resp',
  'corp',
  'rental',
  'stocks',
  'bonds',
  'gics',
  'savings',
]);
const VALID_RISK_LEVELS = new Set(['low', 'medium', 'high']);
const VALID_LOAN_TYPES = new Set(['car', 'loc', 'heloc', 'student', 'personal', 'other']);
const VALID_MORTGAGE_TYPES = new Set(['fixed', 'variable', 'heloc']);
const VALID_PAY_FREQS = new Set(['monthly', 'biweekly', 'accelerated']);
const VALID_BILL_FREQS = new Set(['weekly', 'biweekly', 'monthly', 'quarterly', 'yearly']);
const VALID_CURRENCIES = new Set(['CAD', 'USD', 'EUR', 'GBP']);

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = (val == null ? '' : String(val)).trim();
  return (s || fallback).slice(0, maxLen);
}

function clampReqStr(val: unknown, maxLen: number, fallback: string): string {
  const s = (val == null ? '' : String(val)).trim();
  return (s.length > 0 ? s : fallback).slice(0, maxLen);
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeHoldings(holdings?: StockHolding[]): StockHolding[] | undefined {
  if (!Array.isArray(holdings)) return undefined;
  return holdings.slice(0, 200).map((h) => {
    const clean: StockHolding = {
      id: clampReqStr(h.id, 80, `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
      symbol: clampReqStr(h.symbol, 24, 'STOCK').toUpperCase(),
      shares: Number.isFinite(Number(h.shares)) ? Number(h.shares) : 0,
    };
    if (h.name !== undefined && String(h.name).trim()) clean.name = String(h.name).trim().slice(0, 120);
    if (h.avgCost !== undefined && Number.isFinite(Number(h.avgCost))) clean.avgCost = Number(h.avgCost);
    if (h.lastPrice !== undefined && Number.isFinite(Number(h.lastPrice))) clean.lastPrice = Number(h.lastPrice);
    if (h.previousClose !== undefined && Number.isFinite(Number(h.previousClose))) clean.previousClose = Number(h.previousClose);
    if (h.dayChangePercent !== undefined && Number.isFinite(Number(h.dayChangePercent))) clean.dayChangePercent = Number(h.dayChangePercent);
    if (h.currency !== undefined && String(h.currency).trim()) clean.currency = String(h.currency).trim().toUpperCase().slice(0, 8);
    if (h.fxToPortfolio !== undefined && Number.isFinite(Number(h.fxToPortfolio))) clean.fxToPortfolio = Number(h.fxToPortfolio);
    if (h.lastSyncedAt !== undefined && String(h.lastSyncedAt).trim()) clean.lastSyncedAt = String(h.lastSyncedAt).trim().slice(0, 40);
    return clean;
  });
}

function sanitizeInvestmentPayload(item: Partial<InvestmentItem>, isUpdate = false): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: clampReqStr(item.name, 150, 'Investment Account'),
    type: VALID_INVESTMENT_TYPES.has(String(item.type)) ? item.type : 'non_registered',
    value: clampReqStr(item.value, 30, '0'),
    return_rate: clampStr(item.return_rate, 30, '0'),
    ytd_return: clampStr(item.ytd_return, 30, '0'),
    provider: clampStr(item.provider, 100, ''),
    risk_level: VALID_RISK_LEVELS.has(String(item.risk_level)) ? item.risk_level : 'medium',
    last_updated: clampStr(item.last_updated, 40, new Date().toISOString().split('T')[0]),
  };
  if (item.holdings !== undefined) {
    payload.holdings = sanitizeHoldings(item.holdings) ?? [];
  } else if (isUpdate) {
    payload.holdings = deleteField();
  }
  if (item.cash_balance !== undefined && String(item.cash_balance).trim() !== '') {
    payload.cash_balance = clampStr(item.cash_balance, 30, '0');
  } else if (isUpdate) {
    payload.cash_balance = deleteField();
  }
  if (item.contributedAmount !== undefined && String(item.contributedAmount).trim() !== '') {
    payload.contributedAmount = clampStr(item.contributedAmount, 30, '0');
  } else if (isUpdate) {
    payload.contributedAmount = deleteField();
  }
  return payload;
}

function sanitizeIncomePayload(item: Partial<IncomeItem>, isUpdate = false): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    source_type: clampReqStr(item.source_type, 50, 'salary'),
    source_name: clampReqStr(item.source_name, 150, 'Income Source'),
    amount: clampReqStr(item.amount, 30, '0'),
    frequency: clampReqStr(item.frequency, 30, 'monthly'),
  };
  if (item.earner !== undefined && String(item.earner).trim() !== '') {
    payload.earner = clampStr(item.earner, 100);
  } else if (isUpdate) {
    payload.earner = deleteField();
  }
  if (item.taxType === 'after_tax' || item.taxType === 'pre_tax') {
    payload.taxType = item.taxType;
  } else if (isUpdate) {
    payload.taxType = deleteField();
  }
  if (item.taxRate !== undefined && String(item.taxRate).trim() !== '') {
    payload.taxRate = clampStr(item.taxRate, 20);
  } else if (isUpdate) {
    payload.taxRate = deleteField();
  }
  return payload;
}

function sanitizeCreditCardPayload(item: Partial<CreditCardItem>): Record<string, unknown> {
  return {
    card_name: clampReqStr(item.card_name, 150, 'Credit Card'),
    balance: clampReqStr(item.balance, 30, '0'),
    apr: clampReqStr(item.apr, 20, '0'),
    credit_limit: clampReqStr(item.credit_limit, 30, '1000'),
  };
}

function sanitizeDebtPayload(item: Partial<DebtItem>, isUpdate = false): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: clampReqStr(item.name, 150, 'Debt Account'),
    balance: clampReqStr(item.balance, 30, '0'),
    interest_rate: clampReqStr(item.interest_rate, 20, '0'),
    minimum_payment: clampReqStr(item.minimum_payment, 30, '0'),
  };
  if (item.loan_type && VALID_LOAN_TYPES.has(item.loan_type)) {
    payload.loan_type = item.loan_type;
  } else if (isUpdate) {
    payload.loan_type = deleteField();
  }
  if (item.credit_limit !== undefined && String(item.credit_limit).trim() !== '') {
    payload.credit_limit = clampStr(item.credit_limit, 30);
  } else if (isUpdate) {
    payload.credit_limit = deleteField();
  }
  return payload;
}

function sanitizeMortgagePayload(item: Partial<MortgageItem>, isUpdate = false): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: clampReqStr(item.name, 150, 'Property'),
    address: clampStr(item.address, 250, ''),
    propertyValue: clampReqStr(item.propertyValue, 30, '0'),
    currentBalance: clampReqStr(item.currentBalance, 30, '0'),
    interestRate: clampReqStr(item.interestRate, 20, '0'),
    monthlyPayment: clampReqStr(item.monthlyPayment, 30, '0'),
    originalAmount: clampReqStr(item.originalAmount, 30, '0'),
    startDate: clampStr(item.startDate, 40, new Date().toISOString().split('T')[0]),
    termMonths: clampReqStr(item.termMonths, 10, '300'),
    loanType: VALID_MORTGAGE_TYPES.has(String(item.loanType)) ? item.loanType : 'fixed',
    renewalDate: clampStr(item.renewalDate, 40, ''),
    paymentFrequency: VALID_PAY_FREQS.has(String(item.paymentFrequency)) ? item.paymentFrequency : 'monthly',
  };

  const optStrFields: Array<keyof MortgageItem> = [
    'propertyTaxAnnual',
    'homeInsuranceMonthly',
    'hoaMonthly',
    'balanceAsOfDate',
    'primeSpread',
  ];
  for (const field of optStrFields) {
    const val = item[field];
    if (val !== undefined && String(val).trim() !== '') {
      payload[field] = clampStr(val, field === 'balanceAsOfDate' ? 40 : 30);
    } else if (isUpdate) {
      payload[field] = deleteField();
    }
  }

  if (item.variablePaymentType === 'adjustable' || item.variablePaymentType === 'static') {
    payload.variablePaymentType = item.variablePaymentType;
  } else if (isUpdate) {
    payload.variablePaymentType = deleteField();
  }
  if (item.propertyUse === 'primary' || item.propertyUse === 'rental') {
    payload.propertyUse = item.propertyUse;
  } else if (isUpdate) {
    payload.propertyUse = deleteField();
  }
  return payload;
}

function sanitizeTransactionPayload(item: Partial<TransactionItem>): Record<string, unknown> {
  return {
    date: clampReqStr(item.date, 40, new Date().toISOString().split('T')[0]),
    description: clampReqStr(item.description, 300, 'Transaction'),
    amount: clampReqStr(item.amount, 30, '0'),
    category: clampReqStr(item.category, 100, 'Other'),
  };
}

function sanitizeRecurringBillPayload(item: Partial<RecurringBillItem>, isUpdate = false): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: clampReqStr(item.name, 150, 'Recurring Bill'),
    category: clampReqStr(item.category, 100, 'Other'),
    amount: clampReqStr(item.amount, 30, '0'),
    frequency: VALID_BILL_FREQS.has(String(item.frequency)) ? item.frequency : 'monthly',
    essential: Boolean(item.essential),
  };
  if (item.dueDay !== undefined && String(item.dueDay).trim() !== '') {
    payload.dueDay = clampStr(item.dueDay, 10);
  } else if (isUpdate) {
    payload.dueDay = deleteField();
  }
  return payload;
}

function sanitizePreferencesPayload(prefs: Partial<UserPreferences>): UserPreferences {
  const rawTax = Number(prefs.effectiveTaxRate);
  const safeTax = Number.isFinite(rawTax) ? Math.min(100, Math.max(0, rawTax)) : DEFAULT_PREFS.effectiveTaxRate;
  const currency = VALID_CURRENCIES.has(String(prefs.currency))
    ? (prefs.currency as UserPreferences['currency'])
    : DEFAULT_PREFS.currency;

  const clean: UserPreferences = {
    fullName: clampStr(prefs.fullName, 100, DEFAULT_PREFS.fullName),
    householdName: clampStr(prefs.householdName, 100, DEFAULT_PREFS.householdName),
    currency,
    effectiveTaxRate: safeTax,
    useNetIncome: typeof prefs.useNetIncome === 'boolean' ? prefs.useNetIncome : DEFAULT_PREFS.useNetIncome,
    darkMode: typeof prefs.darkMode === 'boolean' ? prefs.darkMode : DEFAULT_PREFS.darkMode,
    notifications: {
      rateAlerts: Boolean(prefs.notifications?.rateAlerts ?? DEFAULT_PREFS.notifications.rateAlerts),
      budgetAlerts: Boolean(prefs.notifications?.budgetAlerts ?? DEFAULT_PREFS.notifications.budgetAlerts),
      weeklyDigest: Boolean(prefs.notifications?.weeklyDigest ?? DEFAULT_PREFS.notifications.weeklyDigest),
    },
  };

  if (prefs.registeredLimits && typeof prefs.registeredLimits === 'object') {
    const rl: NonNullable<UserPreferences['registeredLimits']> = {};
    if (prefs.registeredLimits.tfsaRoom !== undefined) rl.tfsaRoom = clampStr(prefs.registeredLimits.tfsaRoom, 30);
    if (prefs.registeredLimits.rrspRoom !== undefined) rl.rrspRoom = clampStr(prefs.registeredLimits.rrspRoom, 30);
    if (prefs.registeredLimits.respRoom !== undefined) rl.respRoom = clampStr(prefs.registeredLimits.respRoom, 30);
    if (prefs.registeredLimits.fhsaRoom !== undefined) rl.fhsaRoom = clampStr(prefs.registeredLimits.fhsaRoom, 30);
    if (Object.keys(rl).length > 0) {
      clean.registeredLimits = rl;
    }
  }

  return clean;
}

function loadGuestItem<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function hasStoredGuestWorkspace(): boolean {
  try {
    return Boolean(
      localStorage.getItem(STORAGE_KEYS.investments) ||
        localStorage.getItem(STORAGE_KEYS.income) ||
        localStorage.getItem(STORAGE_KEYS.mortgages) ||
        localStorage.getItem(STORAGE_KEYS.debts) ||
        localStorage.getItem(STORAGE_KEYS.creditCards) ||
        localStorage.getItem(STORAGE_KEYS.transactions) ||
        localStorage.getItem(STORAGE_KEYS.recurringBills)
    );
  } catch {
    return false;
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
  netWorthSnapshots: NetWorthSnapshotItem[];
  preferences: UserPreferences;
  loading: boolean;
  canadaRates: BocRatesSnapshot;
  canadaRatesLoading: boolean;
  rateShockBps: number;
  setRateShockBps: (bps: number) => void;
  refreshCanadaRates: (forceRefresh?: boolean, customApiKey?: string) => Promise<void>;
  ratesApiKey: string;
  setRatesApiKey: (key: string) => void;
  hasGuestDataToMigrate: boolean;
  migrateGuestDataToCloud: () => Promise<{ itemCount: number }>;
  dismissGuestMigration: () => void;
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
  saveNetWorthSnapshot: (snap: NetWorthSnapshotItem) => Promise<void>;
  removeNetWorthSnapshot: (monthKey: string) => Promise<void>;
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
  const [netWorthSnapshots, setNetWorthSnapshots] = useState<NetWorthSnapshotItem[]>([]);
  const [canadaRates, setCanadaRates] = useState<BocRatesSnapshot>(() => getFallbackBocRates());
  const [canadaRatesLoading, setCanadaRatesLoading] = useState<boolean>(false);
  const [rateShockBps, setRateShockBps] = useState<number>(0);
  const [ratesApiKey, setRatesApiKeyState] = useState<string>(() => getStoredRatesApiKey());
  const [guestMigrationDismissed, setGuestMigrationDismissed] = useState<boolean>(false);
  const [preferences, setPreferences] = useState<UserPreferences>(() => {
    const loaded = loadGuestItem<Partial<UserPreferences>>(STORAGE_KEYS.preferences, DEFAULT_PREFS);
    return sanitizePreferencesPayload(loaded);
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
      setNetWorthSnapshots(loadGuestItem(STORAGE_KEYS.netWorthSnapshots, []));
      setPreferences(
        sanitizePreferencesPayload(
          loadGuestItem<Partial<UserPreferences>>(STORAGE_KEYS.preferences, DEFAULT_PREFS)
        )
      );
      setLoading(false);
      return;
    }

    const firestore = db;
    const unsubscribes: (() => void)[] = [];
    setGuestMigrationDismissed(false);

    const handleSnapshotError = (label: string) => (err: unknown) => {
      console.warn(`[Firestore] Listener warning on "${label}":`, err);
    };

    const subscribeCol = <T,>(
      colName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      sortByDate = false
    ) => {
      const q = query(collection(firestore, colName), where('userId', '==', user.uid));
      const unsub = onSnapshot(
        q,
        (snapshot) => {
          const docs = snapshot.docs.map((d) => ({ ...d.data(), id: d.id })) as any[];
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
        if (docSnap.exists() && Array.isArray(docSnap.data().limits)) {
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
        if (docSnap.exists() && Array.isArray(docSnap.data().items)) {
          setGoals(docSnap.data().items);
        } else {
          setGoals(DEFAULT_GOALS);
        }
      },
      handleSnapshotError('goals')
    );
    unsubscribes.push(unsubGoals);

    const unsubSnapshots = onSnapshot(
      doc(firestore, 'net_worth_snapshots', user.uid),
      (docSnap) => {
        if (docSnap.exists() && Array.isArray(docSnap.data().items)) {
          setNetWorthSnapshots(docSnap.data().items);
        } else {
          setNetWorthSnapshots([]);
        }
      },
      handleSnapshotError('net_worth_snapshots')
    );
    unsubscribes.push(unsubSnapshots);

    const unsubPrefs = onSnapshot(
      doc(firestore, 'user_preferences', user.uid),
      (docSnap) => {
        if (docSnap.exists()) {
          const remote = docSnap.data() as Partial<UserPreferences>;
          setPreferences(sanitizePreferencesPayload(remote));
        } else {
          // Avoid leaking previous guest/user localStorage prefs into a new cloud account
          setPreferences(
            sanitizePreferencesPayload({
              ...DEFAULT_PREFS,
              fullName: user.displayName || DEFAULT_PREFS.fullName,
            })
          );
        }
      },
      handleSnapshotError('user_preferences')
    );
    unsubscribes.push(unsubPrefs);

    setLoading(false);
    return () => unsubscribes.forEach((u) => u());
  }, [user]);

  const isGuest = !user || user.isAnonymous || !db;

  const hasGuestDataToMigrate = useMemo(() => {
    if (isGuest || guestMigrationDismissed) return false;
    return hasStoredGuestWorkspace();
  }, [isGuest, guestMigrationDismissed]);

  const dismissGuestMigration = useCallback(() => {
    setGuestMigrationDismissed(true);
  }, []);

  const genId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const addInvestment = useCallback(
    async (item: Omit<InvestmentItem, 'id'>) => {
      const cleanLocal = stripUndefinedDeep(item);
      if (isGuest) {
        setInvestments((prev) => {
          const next = [...prev, { ...cleanLocal, id: genId() }];
          localStorage.setItem(STORAGE_KEYS.investments, JSON.stringify(next));
          return next;
        });
        return;
      }
      await addDoc(collection(db!, 'investments'), {
        ...sanitizeInvestmentPayload(item, false),
        userId: user!.uid,
        createdAt: new Date().toISOString(),
      });
    },
    [isGuest, user]
  );

  const updateInvestment = useCallback(
    async (id: string, item: Omit<InvestmentItem, 'id'>) => {
      const cleanLocal = stripUndefinedDeep(item);
      if (isGuest) {
        setInvestments((prev) => {
          const next = prev.map((i) => (i.id === id ? { ...cleanLocal, id } : i));
          localStorage.setItem(STORAGE_KEYS.investments, JSON.stringify(next));
          return next;
        });
        return;
      }
      await updateDoc(doc(db!, 'investments', id), {
        ...sanitizeInvestmentPayload(item, true),
        id: deleteField(),
      });
    },
    [isGuest]
  );

  const removeInvestment = useCallback(
    async (id: string) => {
      if (isGuest) {
        setInvestments((prev) => {
          const next = prev.filter((i) => i.id !== id);
          localStorage.setItem(STORAGE_KEYS.investments, JSON.stringify(next));
          return next;
        });
        return;
      }
      if (!id) throw new Error('Missing investment ID.');
      await deleteDoc(doc(db!, 'investments', id));
    },
    [isGuest]
  );

  const addIncome = useCallback(
    async (item: Omit<IncomeItem, 'id'>) => {
      if (isGuest) {
        setIncome((prev) => {
          const next = [...prev, { ...stripUndefinedDeep(item), id: genId() }];
          localStorage.setItem(STORAGE_KEYS.income, JSON.stringify(next));
          return next;
        });
        return;
      }
      await addDoc(collection(db!, 'income_sources'), {
        ...sanitizeIncomePayload(item, false),
        userId: user!.uid,
        createdAt: new Date().toISOString(),
      });
    },
    [isGuest, user]
  );

  const updateIncome = useCallback(
    async (id: string, item: Omit<IncomeItem, 'id'>) => {
      if (isGuest) {
        setIncome((prev) => {
          const next = prev.map((i) => (i.id === id ? { ...stripUndefinedDeep(item), id } : i));
          localStorage.setItem(STORAGE_KEYS.income, JSON.stringify(next));
          return next;
        });
        return;
      }
      await updateDoc(doc(db!, 'income_sources', id), {
        ...sanitizeIncomePayload(item, true),
        id: deleteField(),
      });
    },
    [isGuest]
  );

  const removeIncome = useCallback(
    async (id: string) => {
      if (isGuest) {
        setIncome((prev) => {
          const next = prev.filter((i) => i.id !== id);
          localStorage.setItem(STORAGE_KEYS.income, JSON.stringify(next));
          return next;
        });
        return;
      }
      if (!id) throw new Error('Missing income source ID.');
      await deleteDoc(doc(db!, 'income_sources', id));
    },
    [isGuest]
  );

  const addCreditCard = useCallback(
    async (item: Omit<CreditCardItem, 'id'>) => {
      if (isGuest) {
        setCreditCards((prev) => {
          const next = [...prev, { ...stripUndefinedDeep(item), id: genId() }];
          localStorage.setItem(STORAGE_KEYS.creditCards, JSON.stringify(next));
          return next;
        });
        return;
      }
      await addDoc(collection(db!, 'credit_cards'), {
        ...sanitizeCreditCardPayload(item),
        userId: user!.uid,
        createdAt: new Date().toISOString(),
      });
    },
    [isGuest, user]
  );

  const updateCreditCard = useCallback(
    async (id: string, item: Omit<CreditCardItem, 'id'>) => {
      if (isGuest) {
        setCreditCards((prev) => {
          const next = prev.map((i) => (i.id === id ? { ...stripUndefinedDeep(item), id } : i));
          localStorage.setItem(STORAGE_KEYS.creditCards, JSON.stringify(next));
          return next;
        });
        return;
      }
      await updateDoc(doc(db!, 'credit_cards', id), {
        ...sanitizeCreditCardPayload(item),
        id: deleteField(),
      });
    },
    [isGuest]
  );

  const removeCreditCard = useCallback(
    async (id: string) => {
      if (isGuest) {
        setCreditCards((prev) => {
          const next = prev.filter((i) => i.id !== id);
          localStorage.setItem(STORAGE_KEYS.creditCards, JSON.stringify(next));
          return next;
        });
        return;
      }
      if (!id) throw new Error('Missing credit card ID.');
      await deleteDoc(doc(db!, 'credit_cards', id));
    },
    [isGuest]
  );

  const addDebt = useCallback(
    async (item: Omit<DebtItem, 'id'>) => {
      if (isGuest) {
        setDebts((prev) => {
          const next = [...prev, { ...stripUndefinedDeep(item), id: genId() }];
          localStorage.setItem(STORAGE_KEYS.debts, JSON.stringify(next));
          return next;
        });
        return;
      }
      await addDoc(collection(db!, 'debts'), {
        ...sanitizeDebtPayload(item, false),
        userId: user!.uid,
        createdAt: new Date().toISOString(),
      });
    },
    [isGuest, user]
  );

  const updateDebt = useCallback(
    async (id: string, item: Omit<DebtItem, 'id'>) => {
      if (isGuest) {
        setDebts((prev) => {
          const next = prev.map((i) => (i.id === id ? { ...stripUndefinedDeep(item), id } : i));
          localStorage.setItem(STORAGE_KEYS.debts, JSON.stringify(next));
          return next;
        });
        return;
      }
      await updateDoc(doc(db!, 'debts', id), {
        ...sanitizeDebtPayload(item, true),
        id: deleteField(),
      });
    },
    [isGuest]
  );

  const removeDebt = useCallback(
    async (id: string) => {
      if (isGuest) {
        setDebts((prev) => {
          const next = prev.filter((i) => i.id !== id);
          localStorage.setItem(STORAGE_KEYS.debts, JSON.stringify(next));
          return next;
        });
        return;
      }
      if (!id) throw new Error('Missing debt ID.');
      await deleteDoc(doc(db!, 'debts', id));
    },
    [isGuest]
  );

  const addMortgage = useCallback(
    async (item: Omit<MortgageItem, 'id'>): Promise<MortgageItem> => {
      if (isGuest) {
        const created: MortgageItem = { ...stripUndefinedDeep(item), id: genId() };
        setMortgages((prev) => {
          const next = [...prev, created];
          localStorage.setItem(STORAGE_KEYS.mortgages, JSON.stringify(next));
          return next;
        });
        return created;
      }
      const ref = await addDoc(collection(db!, 'mortgages'), {
        ...sanitizeMortgagePayload(item, false),
        userId: user!.uid,
        createdAt: new Date().toISOString(),
      });
      return { ...item, id: ref.id };
    },
    [isGuest, user]
  );

  const updateMortgage = useCallback(
    async (id: string, item: Omit<MortgageItem, 'id'>) => {
      if (isGuest) {
        setMortgages((prev) => {
          const next = prev.map((i) => (i.id === id ? { ...stripUndefinedDeep(item), id } : i));
          localStorage.setItem(STORAGE_KEYS.mortgages, JSON.stringify(next));
          return next;
        });
        return;
      }
      await updateDoc(doc(db!, 'mortgages', id), {
        ...sanitizeMortgagePayload(item, true),
        id: deleteField(),
      });
    },
    [isGuest]
  );

  const removeMortgage = useCallback(
    async (id: string) => {
      if (isGuest) {
        setMortgages((prev) => {
          const next = prev.filter((i) => i.id !== id);
          localStorage.setItem(STORAGE_KEYS.mortgages, JSON.stringify(next));
          return next;
        });
        return;
      }
      if (!id) throw new Error('Missing mortgage ID.');
      await deleteDoc(doc(db!, 'mortgages', id));
    },
    [isGuest]
  );

  const addTransaction = useCallback(
    async (item: Omit<TransactionItem, 'id'>) => {
      const clean = sanitizeTransactionPayload(item) as Omit<TransactionItem, 'id'>;
      if (isGuest) {
        setTransactions((prev) => {
          const next = [{ ...clean, id: genId() }, ...prev];
          localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(next));
          return next;
        });
        return;
      }
      await addDoc(collection(db!, 'transactions'), {
        ...clean,
        userId: user!.uid,
        createdAt: new Date().toISOString(),
      });
    },
    [isGuest, user]
  );

  const updateTransaction = useCallback(
    async (id: string, item: Omit<TransactionItem, 'id'>) => {
      const clean = sanitizeTransactionPayload(item) as Omit<TransactionItem, 'id'>;
      if (isGuest) {
        setTransactions((prev) => {
          const next = prev.map((i) => (i.id === id ? { ...clean, id } : i));
          localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(next));
          return next;
        });
        return;
      }
      await updateDoc(doc(db!, 'transactions', id), {
        ...clean,
        id: deleteField(),
      });
    },
    [isGuest]
  );

  const addTransactionsBulk = useCallback(
    async (items: Omit<TransactionItem, 'id'>[]) => {
      if (!items.length) return;
      const sanitized = items.map((tx) => sanitizeTransactionPayload(tx) as Omit<TransactionItem, 'id'>);
      if (isGuest) {
        setTransactions((prev) => {
          const created = sanitized.map((item) => ({ ...item, id: genId() }));
          const next = [...created, ...prev];
          localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(next));
          return next;
        });
        return;
      }
      const nowIso = new Date().toISOString();
      const CHUNK_SIZE = 450;
      for (let i = 0; i < sanitized.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db!);
        for (const tx of sanitized.slice(i, i + CHUNK_SIZE)) {
          const ref = doc(collection(db!, 'transactions'));
          batch.set(ref, {
            ...tx,
            userId: user!.uid,
            createdAt: nowIso,
          });
        }
        await batch.commit();
      }
    },
    [isGuest, user]
  );

  const removeTransaction = useCallback(
    async (id: string) => {
      if (isGuest) {
        setTransactions((prev) => {
          const next = prev.filter((i) => i.id !== id);
          localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(next));
          return next;
        });
        return;
      }
      if (!id) throw new Error('Missing transaction ID.');
      await deleteDoc(doc(db!, 'transactions', id));
    },
    [isGuest]
  );

  const addRecurringBill = useCallback(
    async (item: Omit<RecurringBillItem, 'id'>) => {
      if (isGuest) {
        setRecurringBills((prev) => {
          const next = [...prev, { ...stripUndefinedDeep(item), id: genId() }];
          localStorage.setItem(STORAGE_KEYS.recurringBills, JSON.stringify(next));
          return next;
        });
        return;
      }
      await addDoc(collection(db!, 'recurring_bills'), {
        ...sanitizeRecurringBillPayload(item, false),
        userId: user!.uid,
        createdAt: new Date().toISOString(),
      });
    },
    [isGuest, user]
  );

  const updateRecurringBill = useCallback(
    async (id: string, item: Omit<RecurringBillItem, 'id'>) => {
      if (isGuest) {
        setRecurringBills((prev) => {
          const next = prev.map((i) => (i.id === id ? { ...stripUndefinedDeep(item), id } : i));
          localStorage.setItem(STORAGE_KEYS.recurringBills, JSON.stringify(next));
          return next;
        });
        return;
      }
      await updateDoc(doc(db!, 'recurring_bills', id), {
        ...sanitizeRecurringBillPayload(item, true),
        id: deleteField(),
      });
    },
    [isGuest]
  );

  const removeRecurringBill = useCallback(
    async (id: string) => {
      if (isGuest) {
        setRecurringBills((prev) => {
          const next = prev.filter((i) => i.id !== id);
          localStorage.setItem(STORAGE_KEYS.recurringBills, JSON.stringify(next));
          return next;
        });
        return;
      }
      if (!id) throw new Error('Missing recurring bill ID.');
      await deleteDoc(doc(db!, 'recurring_bills', id));
    },
    [isGuest]
  );

  const updateBudgetLimit = useCallback(
    async (category: string, limit: string) => {
      const cleanCat = clampReqStr(category, 100, 'Other');
      const cleanLimit = clampReqStr(limit, 30, '0');
      const exists = budgets.some((b) => b.category === cleanCat);
      const next = exists
        ? budgets.map((b) => (b.category === cleanCat ? { ...b, limit: cleanLimit } : b))
        : [...budgets, { category: cleanCat, limit: cleanLimit }];
      setBudgets(next);
      if (isGuest) {
        localStorage.setItem(STORAGE_KEYS.budgets, JSON.stringify(next));
      } else {
        await setDoc(doc(db!, 'budgets', user!.uid), { limits: next.slice(0, 200) });
      }
    },
    [budgets, isGuest, user]
  );

  const addBudgetCategory = useCallback(
    async (category: string, limit: string) => {
      const trimmed = category.trim();
      if (!trimmed) return;
      await updateBudgetLimit(trimmed, limit);
    },
    [updateBudgetLimit]
  );

  const removeBudgetCategory = useCallback(
    async (category: string) => {
      const next = budgets.filter((b) => b.category !== category);
      setBudgets(next);
      if (isGuest) {
        localStorage.setItem(STORAGE_KEYS.budgets, JSON.stringify(next));
      } else {
        await setDoc(doc(db!, 'budgets', user!.uid), { limits: next.slice(0, 200) });
      }
    },
    [budgets, isGuest, user]
  );

  const addGoal = useCallback(
    async (goal: Omit<FinancialGoalItem, 'id'>) => {
      const next = [...goals, { ...stripUndefinedDeep(goal), id: genId() }].slice(0, 100);
      setGoals(next);
      if (isGuest) {
        localStorage.setItem(STORAGE_KEYS.goals, JSON.stringify(next));
      } else {
        await setDoc(doc(db!, 'goals', user!.uid), { items: next });
      }
    },
    [goals, isGuest, user]
  );

  const updateGoal = useCallback(
    async (id: string, goal: Omit<FinancialGoalItem, 'id'>) => {
      const next = goals.map((g) => (g.id === id ? { ...stripUndefinedDeep(goal), id } : g)).slice(0, 100);
      setGoals(next);
      if (isGuest) {
        localStorage.setItem(STORAGE_KEYS.goals, JSON.stringify(next));
      } else {
        await setDoc(doc(db!, 'goals', user!.uid), { items: next });
      }
    },
    [goals, isGuest, user]
  );

  const removeGoal = useCallback(
    async (id: string) => {
      const next = goals.filter((g) => g.id !== id);
      setGoals(next);
      if (isGuest) {
        localStorage.setItem(STORAGE_KEYS.goals, JSON.stringify(next));
      } else {
        await setDoc(doc(db!, 'goals', user!.uid), { items: next });
      }
    },
    [goals, isGuest, user]
  );

  const saveNetWorthSnapshot = useCallback(
    async (snap: NetWorthSnapshotItem) => {
      const cleanSnap = stripUndefinedDeep(snap);
      const filtered = netWorthSnapshots.filter((s) => s.monthKey !== cleanSnap.monthKey);
      const next = [...filtered, cleanSnap]
        .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
        .slice(-240);
      setNetWorthSnapshots(next);
      if (isGuest) {
        localStorage.setItem(STORAGE_KEYS.netWorthSnapshots, JSON.stringify(next));
      } else {
        await setDoc(doc(db!, 'net_worth_snapshots', user!.uid), { items: next });
      }
    },
    [netWorthSnapshots, isGuest, user]
  );

  const removeNetWorthSnapshot = useCallback(
    async (monthKey: string) => {
      const next = netWorthSnapshots.filter((s) => s.monthKey !== monthKey);
      setNetWorthSnapshots(next);
      if (isGuest) {
        localStorage.setItem(STORAGE_KEYS.netWorthSnapshots, JSON.stringify(next));
      } else {
        await setDoc(doc(db!, 'net_worth_snapshots', user!.uid), { items: next });
      }
    },
    [netWorthSnapshots, isGuest, user]
  );

  const updatePreferences = useCallback(
    (partial: Partial<UserPreferences>) => {
      setPreferences((prev) => {
        const merged = sanitizePreferencesPayload({
          ...prev,
          ...partial,
          notifications: {
            ...prev.notifications,
            ...(partial.notifications || {}),
          },
          registeredLimits: partial.registeredLimits
            ? { ...(prev.registeredLimits || {}), ...partial.registeredLimits }
            : prev.registeredLimits,
        });
        if (isGuest) {
          localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(merged));
        } else if (db && user) {
          void setDoc(doc(db, 'user_preferences', user.uid), merged).catch((err) => {
            console.warn('[Firestore] Failed to save user_preferences:', err);
          });
        }
        return merged;
      });
    },
    [isGuest, user]
  );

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
    setNetWorthSnapshots([]);
  }, []);

  const exportBackupData = useCallback((): string => {
    const payload = {
      version: 3,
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
      netWorthSnapshots,
    };
    return JSON.stringify(payload, null, 2);
  }, [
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
    netWorthSnapshots,
  ]);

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

      const nextPrefs = sanitizePreferencesPayload({
        ...DEFAULT_PREFS,
        ...(parsed.preferences || {}),
        householdName: parsed.preferences?.householdName || parsed.householdName || preferences.householdName,
        currency: parsed.preferences?.currency || parsed.currency || preferences.currency,
        notifications: {
          ...DEFAULT_PREFS.notifications,
          ...(parsed.preferences?.notifications || {}),
        },
      });

      const nextIncome = withIds<IncomeItem>(parsed.income, income);
      const nextMortgages = withIds<MortgageItem>(parsed.mortgages, mortgages);
      const nextBills = withIds<RecurringBillItem>(parsed.recurringBills, recurringBills);
      const nextTx = withIds<TransactionItem>(parsed.transactions, transactions);
      const nextDebts = withIds<DebtItem>(parsed.debts, debts);
      const nextCards = withIds<CreditCardItem>(parsed.creditCards, creditCards);
      const nextInv = withIds<InvestmentItem>(parsed.investments, investments);
      const nextBudgets: BudgetLimitItem[] = Array.isArray(parsed.budgets)
        ? parsed.budgets.slice(0, 200)
        : budgets;
      const nextGoals = withIds<FinancialGoalItem>(parsed.goals, goals).slice(0, 100);
      const nextSnapshots: NetWorthSnapshotItem[] = Array.isArray(parsed.netWorthSnapshots)
        ? parsed.netWorthSnapshots.slice(-240)
        : netWorthSnapshots;

      if (isGuest) {
        setPreferences(nextPrefs);
        localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(nextPrefs));
        setIncome(nextIncome);
        setMortgages(nextMortgages);
        setRecurringBills(nextBills);
        setTransactions(nextTx);
        setDebts(nextDebts);
        setCreditCards(nextCards);
        setInvestments(nextInv);
        setBudgets(nextBudgets);
        setGoals(nextGoals);
        setNetWorthSnapshots(nextSnapshots);

        localStorage.setItem(STORAGE_KEYS.income, JSON.stringify(nextIncome));
        localStorage.setItem(STORAGE_KEYS.mortgages, JSON.stringify(nextMortgages));
        localStorage.setItem(STORAGE_KEYS.recurringBills, JSON.stringify(nextBills));
        localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(nextTx));
        localStorage.setItem(STORAGE_KEYS.debts, JSON.stringify(nextDebts));
        localStorage.setItem(STORAGE_KEYS.creditCards, JSON.stringify(nextCards));
        localStorage.setItem(STORAGE_KEYS.investments, JSON.stringify(nextInv));
        localStorage.setItem(STORAGE_KEYS.budgets, JSON.stringify(nextBudgets));
        localStorage.setItem(STORAGE_KEYS.goals, JSON.stringify(nextGoals));
        localStorage.setItem(STORAGE_KEYS.netWorthSnapshots, JSON.stringify(nextSnapshots));
      } else if (db && user) {
        const nowIso = new Date().toISOString();

        // Safe non-destructive cloud replacement:
        // 1. Read existing doc IDs
        // 2. Write sanitized new docs in chunked batches FIRST
        // 3. Delete old doc IDs only AFTER all new writes succeed
        const replaceColSafely = async (
          colName: string,
          items: any[],
          sanitizer: (raw: any) => Record<string, unknown>
        ) => {
          const existing = await getDocs(query(collection(db!, colName), where('userId', '==', user.uid)));
          const oldDocRefs = existing.docs.map((d) => doc(db!, colName, d.id));
          const sanitizedItems = items.map((item) => ({
            ...sanitizer(item),
            userId: user.uid,
            createdAt: nowIso,
          }));

          const CHUNK = 400;
          for (let i = 0; i < sanitizedItems.length; i += CHUNK) {
            const batch = writeBatch(db!);
            for (const payload of sanitizedItems.slice(i, i + CHUNK)) {
              batch.set(doc(collection(db!, colName)), payload);
            }
            await batch.commit();
          }

          for (let i = 0; i < oldDocRefs.length; i += CHUNK) {
            const batch = writeBatch(db!);
            for (const oldRef of oldDocRefs.slice(i, i + CHUNK)) {
              batch.delete(oldRef);
            }
            await batch.commit();
          }
        };

        await Promise.all([
          replaceColSafely('income_sources', nextIncome, (x) => sanitizeIncomePayload(x, false)),
          replaceColSafely('mortgages', nextMortgages, (x) => sanitizeMortgagePayload(x, false)),
          replaceColSafely('recurring_bills', nextBills, (x) => sanitizeRecurringBillPayload(x, false)),
          replaceColSafely('transactions', nextTx, (x) => sanitizeTransactionPayload(x)),
          replaceColSafely('debts', nextDebts, (x) => sanitizeDebtPayload(x, false)),
          replaceColSafely('credit_cards', nextCards, (x) => sanitizeCreditCardPayload(x)),
          replaceColSafely('investments', nextInv, (x) => sanitizeInvestmentPayload(x, false)),
          setDoc(doc(db, 'budgets', user.uid), { limits: nextBudgets }),
          setDoc(doc(db, 'goals', user.uid), { items: nextGoals }),
          setDoc(doc(db, 'net_worth_snapshots', user.uid), { items: nextSnapshots }),
          setDoc(doc(db, 'user_preferences', user.uid), nextPrefs),
        ]);
        setPreferences(nextPrefs);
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
      netWorthSnapshots,
    ]
  );

  const migrateGuestDataToCloud = useCallback(async (): Promise<{ itemCount: number }> => {
    if (isGuest || !db || !user) {
      throw new Error('Sign in with a cloud account before migrating guest data.');
    }
    const guestPayload = {
      version: 3,
      preferences: loadGuestItem<Partial<UserPreferences>>(STORAGE_KEYS.preferences, DEFAULT_PREFS),
      income: loadGuestItem<IncomeItem[]>(STORAGE_KEYS.income, SAMPLE_INCOME),
      mortgages: loadGuestItem<MortgageItem[]>(STORAGE_KEYS.mortgages, SAMPLE_MORTGAGES as MortgageItem[]),
      recurringBills: loadGuestItem<RecurringBillItem[]>(STORAGE_KEYS.recurringBills, SAMPLE_RECURRING_BILLS as RecurringBillItem[]),
      transactions: loadGuestItem<TransactionItem[]>(STORAGE_KEYS.transactions, SAMPLE_TRANSACTIONS),
      debts: loadGuestItem<DebtItem[]>(STORAGE_KEYS.debts, SAMPLE_DEBTS),
      creditCards: loadGuestItem<CreditCardItem[]>(STORAGE_KEYS.creditCards, SAMPLE_CREDIT_CARDS),
      investments: loadGuestItem<InvestmentItem[]>(STORAGE_KEYS.investments, SAMPLE_INVESTMENTS as InvestmentItem[]),
      budgets: loadGuestItem<BudgetLimitItem[]>(STORAGE_KEYS.budgets, SAMPLE_BUDGETS),
      goals: loadGuestItem<FinancialGoalItem[]>(STORAGE_KEYS.goals, DEFAULT_GOALS),
      netWorthSnapshots: loadGuestItem<NetWorthSnapshotItem[]>(STORAGE_KEYS.netWorthSnapshots, []),
    };
    const res = await importBackupData(JSON.stringify(guestPayload));
    // Clear guest localStorage copies after successful cloud upload
    Object.values(STORAGE_KEYS).forEach((k) => {
      if (k !== STORAGE_KEYS.preferences) localStorage.removeItem(k);
    });
    setGuestMigrationDismissed(true);
    return res;
  }, [isGuest, user, importBackupData]);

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
        netWorthSnapshots,
        preferences,
        loading,
        canadaRates,
        canadaRatesLoading,
        rateShockBps,
        setRateShockBps,
        refreshCanadaRates,
        ratesApiKey,
        setRatesApiKey,
        hasGuestDataToMigrate,
        migrateGuestDataToCloud,
        dismissGuestMigration,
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
        saveNetWorthSnapshot,
        removeNetWorthSnapshot,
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
