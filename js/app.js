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
    'sales-search': { title: 'بحث المندوب والشركات', sub: 'اعرض كل الشركات لكل مندوب مع عدد النشطة وغير النشطة، أو ابحث باسم الشركة' },
    'sales-reps': { title: 'تقرير أداء مسؤولي المبيعات', sub: 'مقارنة شاملة مع زر طباعة فردي باسم المندوب مزينًا في منتصف الصفحة' },
    'sales-merge': { title: 'مركز دمج وتوحيد أسماء المناديب', sub: 'كشف تلقائي ذكي + قواعد دائمة تُطبق على الاستيراد + تراجع (Undo)' },
    'sales-quotes': { title: 'عروض الأسعار ومعدل التحويل', sub: 'فصل التحويل المباشر عن التنفيذ عبر مندوب آخر وقياس القيمة' },
    'sales-balances': { title: 'أرصدة العملاء ومدة المديونية', sub: 'إجمالي المستحق فقط وعدد أيام التأخير عن السداد من تاريخ الفاتورة' },
    'sales-invoices': { title: 'سجل فواتير المبيعات', sub: 'إدارة الفواتير وتسجيل الدفعات الجزئية وكشف المرتجعات' },
    'sales-import': { title: 'استيراد CSV الذكي', sub: 'يدعم العربية تلقائيًا ويطبّق قواعد دمج المناديب عند الاستيراد' },
    'sales-audit': { title: 'مدقق دقة وجودة البيانات', sub: 'كشف الأرقام المكررة وفروق المدفوع/المتبقي والأسماء المتشابهة' },
    suppliers: { title: 'الموردون وتقاريرهم', sub: 'أرصدة الموردين، استيراد ملفات CSV، تعديل/حذف العمليات، وطباعة التقرير' },
    custody: { title: 'العهد النقدية والبنود', sub: 'إضافة وتعديل وحذف كامل للحركات والبنود والتصنيفات وأمناء العهد' },
    team: { title: 'الأعضاء والصلاحيات', sub: 'تفعيل الأعضاء الجدد وتعيين صلاحية الأدمن بشكل سحابي آمن' },
    settings: { title: 'الإعدادات والنسخ الاحتياطي', sub: 'بيانات الشركة، المزامنة السحابية، تنسيق تزيين الطباعة، واستيراد نسخ CRC' }
  };

  let appState = null;
  let deferredInstallPrompt = null;
  const ui = {
    view: 'sales-dash',
    fuzzyThreshold: 0.76,
    invSearch: '',
    invStatusFilter: [],
    balSearch: '',
    balStatusFilter: [],
    openStatusPicker: null,
    balancesDueOnly: true,
    smartSearchQuery: '',
    smartSearchFilter: 'all',
    pendingCsv: null,
    pendingSupCsv: null,
    unlockedCustodians: {}, // in-memory session unlock map for PIN-protected custodians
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
    save: () => {
      if (!window.CrcState.save(appState)) toast('تعذر الحفظ المحلي — يُنصح بتحميل نسخة احتياطية JSON', 'error');
      if (window.MaCloud && window.MaCloud.isActive()) window.MaCloud.scheduleSync(appState);
    },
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

  function getFilteredDropdownReps() {
    const allReps = R.getCombinedReps(appState.sales);
    const q = U.normalizeArabic(document.getElementById('rep-picker-search').value || '');
    return { allReps, filteredReps: allReps.filter(r => !q || U.normalizeArabic(r.name).includes(q)) };
  }

  function updateSalesFilterBar() {
    const bar = document.getElementById('sales-filter-bar');
    const isSales = ui.view.startsWith('sales-') && ui.view !== 'sales-import' && ui.view !== 'sales-merge' && ui.view !== 'sales-audit' && ui.view !== 'sales-search';
    bar.classList.toggle('hidden', !isSales);
    if (!isSales) return;

    const { allReps, filteredReps } = getFilteredDropdownReps();
    const repPicker = document.getElementById('rep-picker');
    const sel = ui.salesFilters.reps;
    repPicker.classList.toggle('has-selection', sel.length > 0);
    document.getElementById('rep-picker-label').textContent = !sel.length
      ? `جميع المناديب (${allReps.length})`
      : sel.length === 1 ? `مندوب: ${sel[0]}` : `تم تحديد ${sel.length} مناديب`;

    const countLbl = document.getElementById('rep-picker-count-label');
    if (countLbl) {
      countLbl.textContent = sel.length ? `محدد: ${sel.length} من ${allReps.length}` : `المعروض: ${filteredReps.length} / ${allReps.length}`;
    }

    const activePill = document.getElementById('active-rep-pill');
    if (sel.length > 0) {
      activePill.classList.remove('hidden');
      document.getElementById('active-rep-pill-text').textContent = sel.length === 1
        ? `✦ عند الطباعة سيظهر اسم: ${sel[0]}`
        : `✦ عند الطباعة سيظهر: ${sel.length} مناديب`;
    } else {
      activePill.classList.add('hidden');
    }

    const listEl = document.getElementById('rep-picker-list');
    const selKeys = new Set(sel.map(x => U.repExactKey(x)));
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
    document.getElementById('brand-company-name').textContent = appState.company.name || 'MA PRO';

    const logoBox = document.getElementById('brand-logo-box');
    const desiredLogo = appState.company.logo || 'icons/icon-192.png';
    if (logoBox.dataset.logoSrc !== desiredLogo) {
      logoBox.dataset.logoSrc = desiredLogo;
      logoBox.innerHTML = `<img src="${U.esc(desiredLogo)}" alt="MA" />`;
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
    // Capture focused search/text input so users can type full names without losing focus!
    const active = document.activeElement;
    const savedFocus = (active && active.id && (active.tagName === 'INPUT') && ['search', 'text'].includes(active.type))
      ? { id: active.id, start: active.selectionStart, end: active.selectionEnd }
      : null;

    updateChrome();
    const container = document.getElementById('app-content');
    switch (ui.view) {
      case 'overview': OUI.renderOverview(container, ctx); break;
      case 'sales-dash': SUI.renderSalesDash(container, ctx); break;
      case 'sales-search': SUI.renderSalesSearch(container, ctx); break;
      case 'sales-reps': SUI.renderSalesReps(container, ctx); break;
      case 'sales-merge': SUI.renderSalesMerge(container, ctx); break;
      case 'sales-quotes': SUI.renderSalesQuotes(container, ctx); break;
      case 'sales-balances': SUI.renderSalesBalances(container, ctx); break;
      case 'sales-invoices': SUI.renderSalesInvoices(container, ctx); break;
      case 'sales-import': SUI.renderSalesImport(container, ctx); break;
      case 'sales-audit': SUI.renderSalesAudit(container, ctx); break;
      case 'suppliers': OUI.renderSuppliers(container, ctx); break;
      case 'custody': OUI.renderCustody(container, ctx); break;
      case 'team': OUI.renderTeam(container, ctx); break;
      case 'settings': OUI.renderSettings(container, ctx); break;
      default: SUI.renderSalesDash(container, ctx);
    }

    // Restore focus & caret position seamlessly
    if (savedFocus) {
      const nextEl = document.getElementById(savedFocus.id);
      if (nextEl && typeof nextEl.focus === 'function') {
        nextEl.focus();
        try {
          const len = nextEl.value.length;
          const s = savedFocus.start !== null ? Math.min(savedFocus.start, len) : len;
          const e = savedFocus.end !== null ? Math.min(savedFocus.end, len) : len;
          nextEl.setSelectionRange(s, e);
        } catch {}
      }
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

    // Global Topbar Print Button (prints ONLY the currently filtered/selected data for ANY page!)
    document.getElementById('global-print-btn').addEventListener('click', () => {
      if (ui.view === 'suppliers') {
        const b = document.getElementById('sup-print');
        if (b) return b.click();
      }
      if (ui.view === 'custody') {
        const b = document.getElementById('cus-print');
        if (b) return b.click();
      }
      if (ui.view === 'sales-search') {
        const b = document.getElementById('sr-print-current');
        if (b) return b.click();
      }
      if (ui.view.startsWith('sales-')) {
        SUI.openSalesPrint(ctx, null, ui.view === 'sales-dash' ? 'sales-invoices' : ui.view);
      } else {
        SUI.openSalesPrint(ctx, null, 'sales-reps');
      }
    });

    // Rep Multi-Select Dropdown (Select All Visible / Clear / Apply)
    const rpBtn = document.getElementById('rep-picker-btn');
    const rpMenu = document.getElementById('rep-picker-menu');
    rpBtn.addEventListener('click', e => { e.stopPropagation(); rpMenu.classList.toggle('open'); });
    document.addEventListener('click', e => {
      if (!document.getElementById('rep-picker').contains(e.target)) rpMenu.classList.remove('open');
      if (ui.openStatusPicker && !e.target.closest('.status-picker')) {
        ui.openStatusPicker = null;
        document.querySelectorAll('.status-picker-menu.open').forEach(m => m.classList.remove('open'));
      }
    });
    document.getElementById('rep-picker-search').addEventListener('input', () => updateSalesFilterBar());
    document.getElementById('rep-picker-select-all').addEventListener('click', () => {
      const { filteredReps } = getFilteredDropdownReps();
      const existing = new Set(ui.salesFilters.reps.map(x => U.repExactKey(x)));
      filteredReps.forEach(r => { if (!existing.has(r.key)) ui.salesFilters.reps.push(r.name); });
      render();
    });
    document.getElementById('rep-picker-clear').addEventListener('click', () => { ui.salesFilters.reps = []; render(); });
    document.getElementById('rep-picker-apply').addEventListener('click', () => { rpMenu.classList.remove('open'); render(); });
    document.getElementById('active-rep-clear-btn').addEventListener('click', () => { ui.salesFilters.reps = []; render(); });

    // Period filters
    document.getElementById('sf-period').addEventListener('change', e => { ui.salesFilters.periodMode = e.target.value; render(); });
    document.getElementById('sf-day').addEventListener('change', e => { ui.salesFilters.day = e.target.value; render(); });
    document.getElementById('sf-month').addEventListener('change', e => { ui.salesFilters.month = e.target.value; render(); });
    document.getElementById('sf-year').addEventListener('change', e => { ui.salesFilters.year = e.target.value; render(); });
    document.getElementById('sf-from').addEventListener('change', e => { ui.salesFilters.from = e.target.value; render(); });
    document.getElementById('sf-to').addEventListener('change', e => { ui.salesFilters.to = e.target.value; render(); });

    // PWA Install App Button (MA PRO)
    const installBtn = document.getElementById('btn-install-app');
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (isStandalone && installBtn) installBtn.classList.add('hidden');

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (installBtn) installBtn.classList.remove('hidden');
    });
    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (installBtn) installBtn.classList.add('hidden');
      toast('تم تثبيت تطبيق MA PRO بنجاح!', 'success');
    });

    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (deferredInstallPrompt) {
          deferredInstallPrompt.prompt();
          const { outcome } = await deferredInstallPrompt.userChoice;
          if (outcome === 'accepted') deferredInstallPrompt = null;
        } else {
          openModal({
            title: 'تثبيت تطبيق MA PRO على الهاتف أو اللابتوب',
            size: 'modal-sm',
            bodyHtml: `
              <div style="text-align:center;margin-bottom:14px;">
                <img src="icons/icon-192.png" alt="MA PRO" style="width:78px;height:78px;border-radius:18px;box-shadow:0 6px 20px rgba(11,37,60,0.22);" />
                <div class="fw-700 text-navy" style="font-size:1.12rem;margin-top:8px;">MA PRO</div>
              </div>
              <div class="fs-sm" style="line-height:1.8;">
                <div class="mb-12"><strong>• على أندرويد (Chrome):</strong> اضغط قائمة النقاط الثلاث <code>⋮</code> ثم اختر <strong>تثبيت التطبيق / إضافة إلى الشاشة الرئيسية</strong>.</div>
                <div class="mb-12"><strong>• على آيفون / آيباد (Safari):</strong> اضغط زر المشاركة <code>⎋</code> ثم اختر <strong>إضافة إلى الصفحة الرئيسية (Add to Home Screen)</strong>.</div>
                <div><strong>• على الكمبيوتر / اللابتوب (Chrome / Edge):</strong> اضغط أيقونة التثبيت الموجودة في شريط العنوان أو من القائمة اختر <strong>Install MA PRO</strong>.</div>
              </div>
            `,
            footerHtml: `<button type="button" class="btn btn-primary" data-close-modal>تم</button>`
          });
        }
      });
    }

    // PWA In-App Update Button (updates version cleanly without reinstalling or losing localStorage data!)
    const APP_VERSION = 'v10';
    window.MA_PRO_VERSION = APP_VERSION;
    let updateToastShown = false;

    const extractSwVersion = (code) => {
      const m = /const\s+APP_VERSION\s*=\s*['"]([^'"]+)['"]/.exec(code || '');
      if (m) return m[1];
      const m2 = /crc-pro-pwa-(v\d+)/.exec(code || '');
      return m2 ? m2[1] : null;
    };

    const setUpdateBtnState = (mode, remoteVer) => {
      const btn = document.getElementById('btn-update-app');
      if (!btn) return;
      const lbl = btn.querySelector('.upd-label');
      btn.classList.remove('is-updating', 'has-update');
      btn.disabled = false;
      if (mode === 'checking') {
        btn.classList.add('is-updating');
        btn.disabled = true;
        if (lbl) lbl.textContent = 'جاري التحديث...';
      } else if (mode === 'available') {
        btn.classList.add('has-update');
        if (lbl) lbl.textContent = `تحديث (${remoteVer})`;
        btn.title = `يتوفر إصدار جديد (${remoteVer}) — اضغط للتحديث فورًا بدون حذف التطبيق أو البيانات`;
      } else {
        if (lbl) lbl.textContent = 'تحديث';
        btn.title = `تحديث التطبيق لآخر نسخة (الحالي: ${APP_VERSION}) بدون حذف التطبيق أو البيانات`;
      }
    };

    const checkRemoteVersion = async (silent = true) => {
      if (!location.protocol.startsWith('http')) return null;
      try {
        const res = await fetch(`./sw.js?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return null;
        const code = await res.text();
        const remoteVer = extractSwVersion(code);
        if (remoteVer && remoteVer !== APP_VERSION) {
          setUpdateBtnState('available', remoteVer);
          if (silent && !updateToastShown) {
            updateToastShown = true;
            toast(`يتوفر تحديث جديد (${remoteVer}) — اضغط زر «تحديث» بالأعلى للتثبيت الفوري`, 'info');
          }
          return remoteVer;
        }
        return APP_VERSION;
      } catch (_) {
        return null;
      }
    };

    const updateAppNow = async () => {
      setUpdateBtnState('checking');
      try {
        if (!location.protocol.startsWith('http')) {
          setUpdateBtnState('idle');
          return toast('التحديث المباشر يعمل عند فتح التطبيق من رابط GitHub أو خادم ويب.', 'info');
        }
        const remoteVer = await checkRemoteVersion(false);
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map(r => r.update().catch(() => null)));
          regs.forEach(r => {
            if (r.waiting) r.waiting.postMessage({ type: 'SKIP_WAITING' });
          });
          if (navigator.serviceWorker.controller) {
            navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_ALL_CACHES' });
          }
        }
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map(k => caches.delete(k)));
        }
        const msg = remoteVer && remoteVer !== APP_VERSION
          ? `جاري تحميل الإصدار الجديد (${remoteVer})...`
          : `جاري تحديث التطبيق وجلب أحدث ملفات (${APP_VERSION})...`;
        toast(msg, 'success');
        setTimeout(() => {
          const u = new URL(location.href);
          u.searchParams.set('ma_refresh', String(Date.now()));
          location.replace(u.toString());
        }, 550);
      } catch (err) {
        setUpdateBtnState('idle');
        toast('تعذر الاتصال بالإنترنت للتحقق من التحديث — تأكد من الشبكة وحاول مرة أخرى.', 'error');
      }
    };

    window.maProCheckAndUpdate = updateAppNow;
    window.maProCheckRemoteVersion = checkRemoteVersion;

    const updBtn = document.getElementById('btn-update-app');
    if (updBtn) updBtn.addEventListener('click', () => updateAppNow());

    // Topbar sign out button
    const topSignOut = document.getElementById('topbar-signout-btn');
    if (topSignOut) topSignOut.addEventListener('click', async () => {
      if (window.MaCloud) await window.MaCloud.signOut();
    });

    // Auth Screen Bindings
    let authMode = 'login';
    const showAuthAlert = (type, msg) => {
      const errEl = document.getElementById('auth-error');
      const okEl = document.getElementById('auth-success');
      if (!errEl || !okEl) return;
      errEl.classList.add('hidden');
      okEl.classList.add('hidden');
      if (!msg) return;
      const target = type === 'error' ? errEl : okEl;
      target.textContent = msg;
      target.classList.remove('hidden');
    };

    const setAuthMode = (mode) => {
      authMode = mode;
      document.querySelectorAll('[data-auth-mode]').forEach(b => b.classList.toggle('active', b.dataset.authMode === mode));
      const nameWrap = document.getElementById('auth-name-wrap');
      const forgotWrap = document.getElementById('auth-forgot-wrap');
      const submitBtn = document.getElementById('auth-submit-btn');
      const pwInput = document.getElementById('auth-password');
      if (nameWrap) nameWrap.classList.toggle('hidden', mode !== 'signup');
      if (forgotWrap) forgotWrap.classList.toggle('hidden', mode !== 'login');
      if (submitBtn) submitBtn.textContent = mode === 'signup' ? 'إنشاء حساب جديد' : 'دخول إلى البرنامج';
      if (pwInput) pwInput.autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
      showAuthAlert('', '');
    };
    document.querySelectorAll('[data-auth-mode]').forEach(b => b.addEventListener('click', () => setAuthMode(b.dataset.authMode)));

    const authForm = document.getElementById('auth-form');
    if (authForm) authForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!window.MaCloud) return showAuthAlert('error', 'جاري تحميل النظام السحابي — لحظة وحاول مرة أخرى.');
      const email = document.getElementById('auth-email').value.trim();
      const pw = document.getElementById('auth-password').value;
      const name = document.getElementById('auth-name').value.trim();
      const submitBtn = document.getElementById('auth-submit-btn');
      showAuthAlert('', '');
      submitBtn.disabled = true;
      submitBtn.textContent = 'جاري المعالجة...';
      try {
        if (authMode === 'signup') {
          if (!name) throw new Error('يرجى كتابة الاسم الكامل.');
          await window.MaCloud.signUpWithEmail(name, email, pw);
          showAuthAlert('success', 'تم إنشاء الحساب بنجاح! جاري تجهيز الجلسة...');
        } else {
          await window.MaCloud.signInWithEmail(email, pw);
        }
      } catch (err) {
        showAuthAlert('error', err?.message || 'حدث خطأ أثناء تسجيل الدخول.');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = authMode === 'signup' ? 'إنشاء حساب جديد' : 'دخول إلى البرنامج';
      }
    });

    const forgotBtn = document.getElementById('auth-forgot-btn');
    if (forgotBtn) forgotBtn.addEventListener('click', async () => {
      const email = document.getElementById('auth-email').value.trim();
      if (!email) return showAuthAlert('error', 'اكتب بريدك الإلكتروني أولاً ثم اضغط «نسيت كلمة المرور؟».');
      try {
        await window.MaCloud.resetPassword(email);
        showAuthAlert('success', 'تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.');
      } catch (err) {
        showAuthAlert('error', err?.message || 'تعذر إرسال رابط الاستعادة.');
      }
    });

    const googleBtn = document.getElementById('auth-google-btn');
    if (googleBtn) googleBtn.addEventListener('click', async () => {
      if (!window.MaCloud) return showAuthAlert('error', 'جاري تحميل النظام السحابي — لحظة وحاول مرة أخرى.');
      showAuthAlert('', '');
      googleBtn.disabled = true;
      const openBox = document.getElementById('auth-open-browser');
      const extLink = document.getElementById('auth-external-link');
      if (extLink) extLink.href = window.location.href;
      try {
        await window.MaCloud.signInWithGoogle();
      } catch (err) {
        showAuthAlert('error', err?.message || 'تعذر تسجيل الدخول بحساب Google.');
        if (err?.needsExternalBrowser && openBox) openBox.classList.remove('hidden');
      } finally {
        googleBtn.disabled = false;
      }
    });

    // Show external browser link proactively inside embedded webviews
    if (window.self !== window.top) {
      const openBox = document.getElementById('auth-open-browser');
      const extLink = document.getElementById('auth-external-link');
      if (extLink) extLink.href = window.location.href;
      if (openBox) openBox.classList.remove('hidden');
    }

    const pendRef = document.getElementById('pending-refresh-btn');
    if (pendRef) pendRef.addEventListener('click', async () => {
      if (!window.MaCloud) return;
      pendRef.disabled = true;
      try {
        const s = await window.MaCloud.refreshProfile();
        if (s.active) toast('تم تفعيل حسابك بنجاح — أهلاً بك!', 'success');
        else toast('لا يزال حسابك بانتظار موافقة الأدمن.', 'info');
      } finally { pendRef.disabled = false; }
    });

    const pendOut = document.getElementById('pending-signout-btn');
    if (pendOut) pendOut.addEventListener('click', async () => {
      if (window.MaCloud) await window.MaCloud.signOut();
    });

    const pendResend = document.getElementById('pending-resend-btn');
    if (pendResend) pendResend.addEventListener('click', async () => {
      if (!window.MaCloud) return;
      pendResend.disabled = true;
      try {
        await window.MaCloud.resendVerificationEmail();
        toast('تم إرسال رابط تأكيد البريد الإلكتروني بنجاح', 'success');
      } catch (err) {
        toast(err?.message || 'تعذر إرسال الرابط الآن', 'error');
      } finally { pendResend.disabled = false; }
    });

    document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModal(); rpMenu.classList.remove('open'); } });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkRemoteVersion(true);
    });
  }

  let migrationOffered = false;

  function applyCloudBucket(bucket, meta) {
    if (meta && meta.isEmpty) {
      // Cloud workspace is completely empty — offer 1-click migration of existing local data!
      if (meta.isFirstLoad && !migrationOffered) {
        migrationOffered = true;
        const hasLocal = (appState.sales?.invoices?.length || 0) + (appState.sales?.quotations?.length || 0) + (appState.suppliers?.operations?.length || 0) + (appState.custody?.transactions?.length || 0) > 0;
        if (hasLocal) {
          openModal({
            title: 'مرحبًا بك في MA PRO السحابي',
            size: 'modal-sm',
            bodyHtml: `
              <p class="fs-sm mb-12">قاعدة البيانات السحابية جديدة وفارغة حاليًا، ولديك بيانات محفوظة محليًا على هذا الجهاز.</p>
              <div class="alert alert-info">
                <strong>الفواتير:</strong> ${appState.sales.invoices.length} ·
                <strong>العروض:</strong> ${appState.sales.quotations.length} ·
                <strong>الموردون:</strong> ${appState.suppliers.operations.length} ·
                <strong>العهد:</strong> ${appState.custody.transactions.length}
              </div>
              <p class="fs-xs text-muted">هل تريد رفع هذه البيانات إلى السحابة الآن لتتم مزامنتها تلقائيًا على جميع أجهزتك؟</p>
            `,
            footerHtml: `
              <button type="button" class="btn btn-secondary" data-close-modal>لاحقًا</button>
              <button type="button" class="btn btn-primary" id="btn-migrate-now">☁ رفع البيانات للسحابة الآن</button>
            `,
            onMount: (modal) => {
              modal.querySelector('#btn-migrate-now').addEventListener('click', async (ev) => {
                ev.target.disabled = true;
                ev.target.textContent = 'جاري الرفع...';
                try {
                  const n = await window.MaCloud.uploadAllState(appState);
                  closeModal();
                  toast(`تم ترحيل ${n} سجل إلى السحابة بنجاح!`, 'success');
                } catch (err) {
                  toast('فشل الترحيل: ' + (err?.message || err), 'error');
                  ev.target.disabled = false;
                  ev.target.textContent = '☁ رفع البيانات للسحابة الآن';
                }
              });
            }
          });
        }
      }
      return;
    }

    const base = window.CrcState.createDefaultState();
    const sDoc = bucket.settings;
    const cmDoc = bucket.custodyMeta;
    const next = {
      meta: { ...base.meta, updatedAt: Date.now() },
      company: sDoc?.company ? { ...base.company, ...sDoc.company } : { ...appState.company },
      sales: {
        inactiveDays: Number(sDoc?.inactiveDays) || 60,
        invoices: Array.isArray(bucket.invoices) ? bucket.invoices : [],
        quotations: Array.isArray(bucket.quotations) ? bucket.quotations : [],
        repAliases: (sDoc?.repAliases && typeof sDoc.repAliases === 'object') ? { ...sDoc.repAliases } : {},
        clientAliases: (sDoc?.clientAliases && typeof sDoc.clientAliases === 'object') ? { ...sDoc.clientAliases } : {},
        mergeHistory: Array.isArray(sDoc?.mergeHistory) ? sDoc.mergeHistory : []
      },
      suppliers: {
        operations: Array.isArray(bucket.suppliersOps) ? bucket.suppliersOps : []
      },
      custody: {
        settings: cmDoc?.settings ? { ...base.custody.settings, ...cmDoc.settings } : base.custody.settings,
        categories: cmDoc?.categories ? cmDoc.categories : base.custody.categories,
        custodians: (Array.isArray(cmDoc?.custodians) && cmDoc.custodians.length) ? cmDoc.custodians : base.custody.custodians,
        activeCustodianId: cmDoc?.activeCustodianId || (cmDoc?.custodians?.[0]?.id) || 'cust_default',
        transactions: Array.isArray(bucket.custodyTx) ? bucket.custodyTx : []
      }
    };

    appState = window.CrcState.normalizeState(next);
    window.CrcState.save(appState); // update fast offline mirror
    render();
  }

  function updateAuthUI(summary) {
    const authScreen = document.getElementById('auth-screen');
    const loadBox = document.getElementById('auth-loading-box');
    const formBox = document.getElementById('auth-form-box');
    const pendBox = document.getElementById('auth-pending-box');
    const navTeam = document.getElementById('nav-team');
    const userChip = document.getElementById('topbar-user-chip');

    if (loadBox) loadBox.classList.add('hidden');

    if (!summary || !summary.signedIn) {
      if (authScreen) authScreen.classList.remove('hidden');
      if (formBox) formBox.classList.remove('hidden');
      if (pendBox) pendBox.classList.add('hidden');
      if (userChip) userChip.classList.add('hidden');
      if (navTeam) navTeam.classList.add('hidden');
      return;
    }

    if (!summary.active) {
      if (authScreen) authScreen.classList.remove('hidden');
      if (formBox) formBox.classList.add('hidden');
      if (pendBox) pendBox.classList.remove('hidden');
      const pe = document.getElementById('pending-email-pill');
      if (pe) pe.textContent = summary.email || summary.displayName;
      const pv = document.getElementById('pending-verify-note');
      if (pv) pv.classList.toggle('hidden', Boolean(summary.emailVerified));
      if (userChip) userChip.classList.add('hidden');
      if (navTeam) navTeam.classList.add('hidden');
      return;
    }

    // Active approved user — enter the app!
    if (authScreen) authScreen.classList.add('hidden');
    if (userChip) {
      userChip.classList.remove('hidden');
      const av = document.getElementById('topbar-user-avatar');
      const nm = document.getElementById('topbar-user-name');
      const rl = document.getElementById('topbar-user-role');
      if (av) av.src = (summary.photoURL && /^https?:\/\//i.test(summary.photoURL)) ? summary.photoURL : 'icons/icon-192.png';
      if (nm) nm.textContent = summary.displayName || summary.email.split('@')[0];
      if (rl) {
        if (summary.role === 'admin') {
          rl.textContent = 'أدمن';
          rl.className = 'badge badge-teal btn-hide-xs';
        } else if (summary.role === 'editor') {
          rl.textContent = 'إضافة بيانات';
          rl.className = 'badge badge-success btn-hide-xs';
        } else {
          rl.textContent = 'مشاهدة فقط';
          rl.className = 'badge badge-warning btn-hide-xs';
        }
      }
    }
    document.body.classList.toggle('viewer-mode', summary.role === 'viewer');
    if (navTeam) navTeam.classList.toggle('hidden', summary.role !== 'admin');
    if (ui.view === 'team' && summary.role !== 'admin') ui.view = 'sales-dash';
    render();
  }

  function updateSyncPill(status, detail) {
    const pill = document.getElementById('cloud-sync-pill');
    if (!pill) return;
    pill.className = `cloud-sync-pill ${status}`;
    pill.textContent = status === 'saved' ? '● محفوظ سحابيًا'
      : status === 'saving' ? '↻ جاري الحفظ...'
      : status === 'syncing' ? '↻ اتصال سحابي...'
      : status === 'error' ? '⚠ خطأ مزامنة'
      : '● سحابي';
    if (detail) pill.title = detail;
  }

  function bootCloud(retries = 0) {
    if (window.MaCloud) {
      window.MaCloud.init({
        onAuthState: updateAuthUI,
        onAuthError: (msg) => {
          const errEl = document.getElementById('auth-error');
          if (errEl) { errEl.textContent = msg; errEl.classList.remove('hidden'); }
        },
        onConfigError: () => {
          const loadBox = document.getElementById('auth-loading-box');
          const formBox = document.getElementById('auth-form-box');
          if (loadBox) loadBox.classList.add('hidden');
          if (formBox) formBox.classList.remove('hidden');
          const errEl = document.getElementById('auth-error');
          if (errEl) { errEl.textContent = 'تعذر تحميل إعدادات السحابة (firebase-applet-config.json).'; errEl.classList.remove('hidden'); }
        },
        onSyncStatus: updateSyncPill,
        onRemoteData: applyCloudBucket,
        onPendingMembersCount: (cnt) => {
          const b = document.getElementById('badge-team-pending');
          if (!b) return;
          b.textContent = cnt;
          b.classList.toggle('hidden', cnt === 0);
        }
      });
      return;
    }
    if (retries < 50) {
      setTimeout(() => bootCloud(retries + 1), 100);
    } else {
      const loadBox = document.getElementById('auth-loading-box');
      const formBox = document.getElementById('auth-form-box');
      if (loadBox) loadBox.classList.add('hidden');
      if (formBox) formBox.classList.remove('hidden');
      const errEl = document.getElementById('auth-error');
      if (errEl) { errEl.textContent = 'تعذر تحميل مكتبة Firebase — تأكد من اتصال الإنترنت.'; errEl.classList.remove('hidden'); }
    }
  }

  function init() {
    if (location.search.includes('ma_refresh=')) {
      const cleanUrl = new URL(location.href);
      cleanUrl.searchParams.delete('ma_refresh');
      history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
      setTimeout(() => toast(`تم تحديث تطبيق MA PRO بنجاح — الإصدار الحالي (${window.MA_PRO_VERSION || 'v10'})`, 'success'), 300);
    }

    appState = window.CrcState.load();
    bindGlobal();
    render();
    bootCloud();
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
        reg.update().catch(() => {});
      }).catch(() => {});
      if (window.maProCheckRemoteVersion) setTimeout(() => window.maProCheckRemoteVersion(true), 1200);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
