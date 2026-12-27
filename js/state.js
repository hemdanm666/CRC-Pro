/* ============================================================================
   CRC Pro - State Manager (100% Compatible with original CRC JSON Backups)
   ============================================================================ */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'crc_pro_state_v1';
  const DEFAULT_EXPENSE_CATS = ['مشتريات نقدية', 'وقود ومواصلات', 'ضيافة ومأكولات', 'صيانة وتشغيل', 'قرطاسية ومكتبية', 'شحن وتوصيل', 'اتصالات وإنترنت', 'مصروفات متنوعة'];
  const DEFAULT_INCOME_CATS = ['تغذية عهدة', 'استرداد مصروف', 'تحويل بنكي', 'إيرادات أخرى'];

  function createDefaultState() {
    const U = global.CrcUtils;
    return {
      meta: { version: 4, edition: 'CRC-Pro', updatedAt: Date.now() },
      company: {
        name: '',
        activity: '',
        vatNo: '',
        crNo: '',
        phone: '',
        email: '',
        address: '',
        currency: 'ر.س',
        footerNote: 'تقرير رسمي صادر عن النظام المالي المتكامل المطور (CRC Pro)',
        logo: '',
        printStyle: 'gold' // gold | navy | mono
      },
      sales: {
        inactiveDays: 60,
        invoices: [],
        quotations: [],
        repAliases: {},
        clientAliases: {},
        mergeHistory: []
      },
      suppliers: {
        operations: []
      },
      custody: {
        settings: { vatEnabled: false, vatRate: 15 },
        categories: { expense: [...DEFAULT_EXPENSE_CATS], income: [...DEFAULT_INCOME_CATS] },
        custodians: [{ id: 'cust_default', name: 'العهدة الرئيسية', role: 'أمين العهدة', openingBalance: 0, openingDate: U.todayISO(), phone: '', department: '' }],
        activeCustodianId: 'cust_default',
        transactions: []
      }
    };
  }

  // Safely normalizes either a CRC Pro state OR an exported backup from original CRC!
  function normalizeState(raw) {
    const def = createDefaultState();
    if (!raw || typeof raw !== 'object') return def;

    const merged = {
      meta: { ...def.meta, ...(raw.meta || {}), edition: 'CRC-Pro' },
      company: { ...def.company, ...(raw.company || {}) },
      sales: {
        inactiveDays: Number(raw.sales?.inactiveDays) || 60,
        invoices: Array.isArray(raw.sales?.invoices) ? raw.sales.invoices : [],
        quotations: Array.isArray(raw.sales?.quotations) ? raw.sales.quotations : [],
        repAliases: (raw.sales?.repAliases && typeof raw.sales.repAliases === 'object') ? { ...raw.sales.repAliases } : {},
        clientAliases: (raw.sales?.clientAliases && typeof raw.sales.clientAliases === 'object') ? { ...raw.sales.clientAliases } : {},
        mergeHistory: Array.isArray(raw.sales?.mergeHistory) ? raw.sales.mergeHistory : []
      },
      suppliers: {
        operations: Array.isArray(raw.suppliers?.operations) ? raw.suppliers.operations : []
      },
      custody: {
        settings: { ...def.custody.settings, ...(raw.custody?.settings || {}) },
        categories: {
          expense: Array.isArray(raw.custody?.categories?.expense) && raw.custody.categories.expense.length ? raw.custody.categories.expense : [...DEFAULT_EXPENSE_CATS],
          income: Array.isArray(raw.custody?.categories?.income) && raw.custody.categories.income.length ? raw.custody.categories.income : [...DEFAULT_INCOME_CATS]
        },
        custodians: Array.isArray(raw.custody?.custodians) && raw.custody.custodians.length ? raw.custody.custodians : def.custody.custodians,
        activeCustodianId: raw.custody?.activeCustodianId || (raw.custody?.custodians?.[0]?.id) || 'cust_default',
        transactions: Array.isArray(raw.custody?.transactions) ? raw.custody.transactions : []
      }
    };

    // Ensure every invoice/quote has an id and numeric fields
    const U = global.CrcUtils;
    merged.sales.invoices = merged.sales.invoices.map(i => ({
      id: i.id || U.uid('inv'),
      invoiceNo: String(i.invoiceNo || '').trim() || 'INV',
      date: i.date || U.todayISO(),
      client: U.cleanDisplay(i.client) || 'غير محدد',
      rep: U.cleanDisplay(i.rep) || 'غير محدد',
      total: U.round2(i.total || 0),
      paid: U.round2(i.paid || 0),
      remaining: U.round2(i.remaining !== undefined ? i.remaining : ((Number(i.total) || 0) - (Number(i.paid) || 0))),
      notes: String(i.notes || ''),
      payments: Array.isArray(i.payments) ? i.payments : []
    }));
    merged.sales.quotations = merged.sales.quotations.map(q => ({
      id: q.id || U.uid('qt'),
      quoteNo: String(q.quoteNo || '').trim() || 'QT',
      date: q.date || U.todayISO(),
      client: U.cleanDisplay(q.client) || 'غير محدد',
      rep: U.cleanDisplay(q.rep) || 'غير محدد',
      total: U.round2(q.total || 0),
      statusRaw: String(q.statusRaw || ''),
      notes: String(q.notes || '')
    }));

    return merged;
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        return normalizeState(JSON.parse(raw));
      }
    } catch (e) {
      console.warn('CRC Pro load fallback:', e);
    }
    return global.CrcDemo.createDemoState();
  }

  function save(state) {
    try {
      state.meta.updatedAt = Date.now();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  function storageUsageKB() {
    const raw = localStorage.getItem(STORAGE_KEY) || '';
    return (new Blob([raw]).size / 1024).toFixed(1);
  }

  global.CrcState = {
    STORAGE_KEY,
    DEFAULT_EXPENSE_CATS,
    DEFAULT_INCOME_CATS,
    createDefaultState,
    normalizeState,
    load,
    save,
    storageUsageKB
  };
})(window);
