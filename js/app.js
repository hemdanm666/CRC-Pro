/* ============================================================================
   CRC Pro - Main Application Controller (SPA, Zero Build Step)
   ============================================================================ */

(function () {
  'use strict';

  const U = window.CrcUtils;
  const R = window.CrcRepEngine;
  const SUI = window.CrcSalesUI;
  const OUI = window.CrcOtherUI;

  const VIEW_META = {
    overview: { title: 'لوحة التحكم الشاملة', sub: 'نظرة موحدة على المبيعات، العروض، الموردين، والعهد النقدية' },
    'sales-dash': { title: 'لوحة المبيعات والتحصيل', sub: 'تحليلات دقيقة بالحساب الصحيح (هلالات/قروش) وكشف التكرار' },
    'sales-reps': { title: 'تقرير أداء مسؤولي المبيعات', sub: 'مقارنة شاملة مع زر طباعة فردي باسم المندوب مزينًا في منتصف الصفحة' },
    'sales-merge': { title: 'مركز دمج وتوحيد أسماء المناديب', sub: 'كشف تلقائي ذكي + قواعد دائمة تُطبق على الاستيراد + تراجع (Undo)' },
    'sales-quotes': { title: 'عروض الأسعار ومعدل التحويل', sub: 'فصل التحويل المباشر عن التنفيذ عبر مندوب آخر وقياس القيمة' },
    'sales-balances': { title: 'أرصدة العملاء وأعمار الديون', sub: 'تحليل المديونيات (0-30 / 31-60 / 61-90 / +90 يوم)' },
    'sales-invoices': { title: 'سجل فواتير المبيعات', sub: 'إدارة الفواتير وتسجيل الدفعات الجزئية وكشف المرتجعات' },
    'sales-import': { title: 'استيراد CSV الذكي', sub: 'يدعم العربية تلقائيًا ويطبّق قواعد دمج المناديب عند الاستيراد' },
    'sales-audit': { title: 'مدقق دقة وجودة البيانات', sub: 'كشف الأرقام المكررة وفروق المدفوع/المتبقي والأسماء المتشابهة' },
    suppliers: { title: 'الموردون والمديونيات', sub: 'أرصدة الموردين وسجل الفواتير والدفعات والتقارير' },
    custody: { title: 'العهد النقدية', sub: 'إدارة العهد المتعددة والحركات وكشوفات الطباعة' },
    settings: { title: 'الإعدادات والنسخ الاحتياطي', sub: 'بيانات الشركة، تنسيق تزيين الطباعة، واستيراد نسخ CRC الأصلية' }
  };

  let appState = null;
  const ui = {
    view: 'sales-dash',
    fuzzyThreshold: 0.76,
    invSearch: '',
    invStatusFilter: 'all',
    pendingCsv: null,
    salesFilters: {
      periodMode: 'all',
      day: '',
      month: '',
      year: '',
      from: '',
      to: '',
      reps: []
    }
  };

  function toast(msg, type = 'info') {
    const root = document.getElementById('toast-root');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 240ms ease'; setTimeout(() => el.remove(), 250); }, 3400);
  }

  function openModal({ title, bodyHtml, footerHtml = '', size = '', onMount = null }) {
    closeModal();
    const bd = document.createElement('div');
    bd.className = 'modal-backdrop';
    bd.innerHTML = `<div class="modal ${size}" role="dialog" aria-modal="true">
      <div class="modal-header"><div class="modal-title">${U.esc(title)}</div><button type="button" class="btn btn-ghost btn-xs" data-close-modal>✕</button></div>
      <div class="modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
    </div>`;
    document.getElementById('modal-root').appendChild(bd);
    bd.querySelectorAll('[data-close-modal]').forEach(b => b.addEventListener('click', closeModal));
    bd.addEventListener('click', e => { if (e.target === bd) closeModal(); });
    if (onMount) onMount(bd);
  }
  function closeModal() { document.getElementById('modal-root').innerHTML = ''; }

  const ctx = {
    getState: () => appState,
    setState: (s) => { appState = s; },
    save: () => { if (!window.CrcState.save(appState)) toast('تعذر الحفظ المحلي — يُنصح بتحميل نسخة احتياطية JSON', 'error'); },
    ui,
    toast,
    openModal,
    closeModal,
    navigate,
    render
  };

  function navigate(view) {
    ui.view = view;
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-overlay').classList.remove('open');
    render();
  }

  function updateSalesFilterBar() {
    const bar = document.getElementById('sales-filter-bar');
    const isSales = ui.view.startsWith('sales-') && ui.view !== 'sales-import' && ui.view !== 'sales-merge' && ui.view !== 'sales-audit';
    bar.classList.toggle('hidden', !isSales);
    if (!isSales) return;

    const allReps = R.getCombinedReps(appState.sales);
    const repPicker = document.getElementById('rep-picker');
    const sel = ui.salesFilters.reps;
    repPicker.classList.toggle('has-selection', sel.length > 0);
    document.getElementById('rep-picker-label').textContent = !sel.length
      ? `جميع المناديب (${allReps.length})`
      : sel.length === 1 ? `مندوب: ${sel[0]}` : `تم تحديد ${sel.length} مناديب`;

    const activePill = document.getElementById('active-rep-pill');
    if (sel.length > 0) {
      activePill.classList.remove('hidden');
      document.getElementById('active-rep-pill-text').textContent = sel.length === 1
        ? `✦ عند الطباعة سيظهر اسم: ${sel[0]}`
        : `✦ عند الطباعة سيظهر: ${sel.length} مناديب`;
    } else {
      activePill.classList.add('hidden');
    }

    const q = U.normalizeArabic(document.getElementById('rep-picker-search').value || '');
    const listEl = document.getElementById('rep-picker-list');
    const selKeys = new Set(sel.map(x => U.repExactKey(x)));
    const filteredReps = allReps.filter(r => !q || U.normalizeArabic(r.name).includes(q));
    listEl.innerHTML = filteredReps.length === 0
      ? '<div class="empty-state" style="padding:14px;">لا توجد أسماء مطابقة</div>'
      : filteredReps.map(r => `
        <label class="rep-picker-item">
          <input type="checkbox" value="${U.esc(r.name)}" ${selKeys.has(r.key) ? 'checked' : ''} />
          <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;">${U.esc(r.name)}</span>
          <span class="fs-xs text-muted">${r.invCount}/${r.quoteCount}</span>
        </label>
      `).join('');

    listEl.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      cb.addEventListener('change', () => {
        const k = U.repExactKey(cb.value);
        if (cb.checked) {
          if (!ui.salesFilters.reps.some(x => U.repExactKey(x) === k)) ui.salesFilters.reps.push(cb.value);
        } else {
          ui.salesFilters.reps = ui.salesFilters.reps.filter(x => U.repExactKey(x) !== k);
        }
        render();
      });
    });

    const m = ui.salesFilters.periodMode;
    document.getElementById('sf-period').value = m;
    document.getElementById('sf-wrap-day').classList.toggle('hidden', m !== 'day');
    document.getElementById('sf-wrap-month').classList.toggle('hidden', m !== 'month');
    document.getElementById('sf-wrap-year').classList.toggle('hidden', m !== 'year');
    document.getElementById('sf-wrap-from').classList.toggle('hidden', m !== 'custom');
    document.getElementById('sf-wrap-to').classList.toggle('hidden', m !== 'custom');
    const years = Array.from(new Set([...appState.sales.invoices, ...appState.sales.quotations].map(x => (x.date || '').slice(0, 4)).filter(Boolean))).sort().reverse();
    if (!years.length) years.push(String(new Date().getFullYear()));
    const ySel = document.getElementById('sf-year');
    ySel.innerHTML = years.map(y => `<option value="${y}" ${ui.salesFilters.year === y ? 'selected' : ''}>${y}</option>`).join('');
  }

  function updateChrome() {
    const meta = VIEW_META[ui.view] || VIEW_META['sales-dash'];
    document.getElementById('page-title').textContent = meta.title;
    document.getElementById('page-subtitle').textContent = meta.sub;
    document.getElementById('brand-company-name').textContent = appState.company.name || 'نظام CRC المطور';

    const logoBox = document.getElementById('brand-logo-box');
    if (appState.company.logo) {
      logoBox.innerHTML = `<img src="${U.esc(appState.company.logo)}" alt="شعار" />`;
    } else {
      logoBox.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 21h18"/><path d="M5 21V7l7-4v18"/><path d="M19 21V11l-7-4"/></svg>`;
    }

    document.querySelectorAll('.nav-btn[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === ui.view));

    // Live Merge & Audit Badges in Sidebar
    const audit = R.auditSalesData(appState.sales);
    const mergeBadge = document.getElementById('badge-merge-count');
    if (audit.dupReps.totalSuggestions > 0) {
      mergeBadge.textContent = String(audit.dupReps.totalSuggestions);
      mergeBadge.classList.remove('hidden');
    } else mergeBadge.classList.add('hidden');

    const auditBadge = document.getElementById('badge-audit-count');
    if (audit.issuesCount > 0) {
      auditBadge.textContent = String(audit.issuesCount);
      auditBadge.classList.remove('hidden');
    } else auditBadge.classList.add('hidden');

    updateSalesFilterBar();
  }

  function render() {
    updateChrome();
    const container = document.getElementById('app-content');
    switch (ui.view) {
      case 'overview': OUI.renderOverview(container, ctx); break;
      case 'sales-dash': SUI.renderSalesDash(container, ctx); break;
      case 'sales-reps': SUI.renderSalesReps(container, ctx); break;
      case 'sales-merge': SUI.renderSalesMerge(container, ctx); break;
      case 'sales-quotes': SUI.renderSalesQuotes(container, ctx); break;
      case 'sales-balances': SUI.renderSalesBalances(container, ctx); break;
      case 'sales-invoices': SUI.renderSalesInvoices(container, ctx); break;
      case 'sales-import': SUI.renderSalesImport(container, ctx); break;
      case 'sales-audit': SUI.renderSalesAudit(container, ctx); break;
      case 'suppliers': OUI.renderSuppliers(container, ctx); break;
      case 'custody': OUI.renderCustody(container, ctx); break;
      case 'settings': OUI.renderSettings(container, ctx); break;
      default: SUI.renderSalesDash(container, ctx);
    }
  }

  function bindGlobal() {
    document.querySelectorAll('.nav-btn[data-view]').forEach(b => b.addEventListener('click', () => navigate(b.dataset.view)));

    document.getElementById('mobile-menu-btn').addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('open');
      document.getElementById('sidebar-overlay').classList.toggle('open');
    });
    document.getElementById('sidebar-overlay').addEventListener('click', () => {
      document.getElementById('sidebar').classList.remove('open');
      document.getElementById('sidebar-overlay').classList.remove('open');
    });

    // Global Topbar Print Button (automatically uses selected rep banner!)
    document.getElementById('global-print-btn').addEventListener('click', () => {
      if (ui.view.startsWith('sales-')) {
        SUI.openSalesPrint(ctx, null, ui.view === 'sales-dash' ? 'sales-invoices' : ui.view);
      } else {
        navigate('sales-reps');
        SUI.openSalesPrint(ctx, null, 'sales-reps');
      }
    });

    // Rep Multi-Select Dropdown
    const rpBtn = document.getElementById('rep-picker-btn');
    const rpMenu = document.getElementById('rep-picker-menu');
    rpBtn.addEventListener('click', e => { e.stopPropagation(); rpMenu.classList.toggle('open'); });
    document.addEventListener('click', e => { if (!document.getElementById('rep-picker').contains(e.target)) rpMenu.classList.remove('open'); });
    document.getElementById('rep-picker-search').addEventListener('input', () => updateSalesFilterBar());
    document.getElementById('rep-picker-clear').addEventListener('click', () => { ui.salesFilters.reps = []; render(); });
    document.getElementById('active-rep-clear-btn').addEventListener('click', () => { ui.salesFilters.reps = []; render(); });

    // Period filters
    document.getElementById('sf-period').addEventListener('change', e => { ui.salesFilters.periodMode = e.target.value; render(); });
    document.getElementById('sf-day').addEventListener('change', e => { ui.salesFilters.day = e.target.value; render(); });
    document.getElementById('sf-month').addEventListener('change', e => { ui.salesFilters.month = e.target.value; render(); });
    document.getElementById('sf-year').addEventListener('change', e => { ui.salesFilters.year = e.target.value; render(); });
    document.getElementById('sf-from').addEventListener('change', e => { ui.salesFilters.from = e.target.value; render(); });
    document.getElementById('sf-to').addEventListener('change', e => { ui.salesFilters.to = e.target.value; render(); });

    document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModal(); rpMenu.classList.remove('open'); } });
  }

  function init() {
    appState = window.CrcState.load();
    bindGlobal();
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
