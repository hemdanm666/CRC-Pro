/* ============================================================================
   CRC Pro - Upgraded Sales, Reps, Quotes, Smart Merge Hub, Audit & CSV Import
   ============================================================================ */

(function (global) {
  'use strict';

  const U = () => global.CrcUtils;
  const R = () => global.CrcRepEngine;
  const C = () => global.CrcCharts;
  const P = () => global.CrcPrint;

  function statusBadge(st) {
    if (st === 'paid') return '<span class="badge badge-success">مدفوعة</span>';
    if (st === 'overpaid') return '<span class="badge badge-info">دفع زائد</span>';
    if (st === 'return') return '<span class="badge badge-muted">مرتجع / دائن</span>';
    if (st === 'partial') return '<span class="badge badge-warning">جزئية</span>';
    return '<span class="badge badge-danger">غير مدفوعة</span>';
  }

  function normalizeStatusArr(val) {
    if (Array.isArray(val)) return val.filter(Boolean);
    if (typeof val === 'string' && val && val !== 'all') return [val];
    return [];
  }

  function formatStatusSelectionLabel(selected, options, allLabel) {
    const sel = normalizeStatusArr(selected);
    if (sel.length === 0 || sel.length === options.length) return allLabel;
    const labels = options.filter(o => sel.includes(o.value)).map(o => o.shortLabel || o.label);
    return labels.join(' + ');
  }

  function renderStatusPickerHtml(id, selected, options, allLabel, isOpen) {
    const sel = normalizeStatusArr(selected);
    const hasSel = sel.length > 0 && sel.length < options.length;
    const labelText = hasSel ? formatStatusSelectionLabel(sel, options, allLabel) : allLabel;
    return `
      <div class="status-picker ${hasSel ? 'has-selection' : ''}" id="${id}">
        <button type="button" class="status-picker-btn" id="${id}-btn" aria-haspopup="true" aria-expanded="${isOpen ? 'true' : 'false'}">
          <span class="sp-label">${U().esc(labelText)}</span>
          <span style="font-size:0.7rem;opacity:0.7;">▾</span>
        </button>
        <div class="status-picker-menu ${isOpen ? 'open' : ''}" id="${id}-menu">
          <div class="status-picker-list">
            ${options.map(opt => {
              const checked = sel.includes(opt.value);
              return `<label class="status-picker-item">
                <input type="checkbox" class="${id}-chk" value="${U().esc(opt.value)}" ${checked ? 'checked' : ''} />
                <span>${U().esc(opt.label)}</span>
              </label>`;
            }).join('')}
          </div>
          <div class="status-picker-foot">
            <div class="flex gap-4">
              <button type="button" class="btn btn-ghost btn-xs" id="${id}-all">إظهار الكل</button>
              <button type="button" class="btn btn-ghost btn-xs" id="${id}-clear">مسح</button>
            </div>
            <button type="button" class="btn btn-primary btn-xs" id="${id}-done">تم</button>
          </div>
        </div>
      </div>
    `;
  }

  function bindStatusPicker(container, id, ctx, selected, options, onChange) {
    const root = container.querySelector(`#${id}`);
    if (!root) return;
    const btn = root.querySelector(`#${id}-btn`);
    const menu = root.querySelector(`#${id}-menu`);
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const willOpen = !menu.classList.contains('open');
      document.querySelectorAll('.status-picker-menu.open').forEach(m => m.classList.remove('open'));
      ctx.ui.openStatusPicker = willOpen ? id : null;
      if (willOpen) menu.classList.add('open');
    });
    menu.addEventListener('click', e => e.stopPropagation());
    root.querySelectorAll(`.${id}-chk`).forEach(cb => {
      cb.addEventListener('change', () => {
        const cur = new Set(normalizeStatusArr(selected));
        if (cb.checked) cur.add(cb.value);
        else cur.delete(cb.value);
        const next = options.map(o => o.value).filter(v => cur.has(v));
        ctx.ui.openStatusPicker = id;
        onChange(next.length === options.length ? [] : next);
      });
    });
    root.querySelector(`#${id}-all`).addEventListener('click', () => {
      ctx.ui.openStatusPicker = id;
      onChange([]);
    });
    root.querySelector(`#${id}-clear`).addEventListener('click', () => {
      ctx.ui.openStatusPicker = id;
      onChange([]);
    });
    root.querySelector(`#${id}-done`).addEventListener('click', () => {
      ctx.ui.openStatusPicker = null;
      menu.classList.remove('open');
    });
  }

  const BAL_STATUS_OPTIONS = [
    { value: 'paid', label: 'مدفوع بالكامل', shortLabel: 'مدفوع' },
    { value: 'partial', label: 'مدفوع جزئي', shortLabel: 'مدفوع جزئي' },
    { value: 'unpaid', label: 'غير مدفوع', shortLabel: 'غير مدفوع' }
  ];

  const INV_STATUS_OPTIONS = [
    { value: 'paid', label: 'مدفوعة', shortLabel: 'مدفوعة' },
    { value: 'partial', label: 'مدفوعة جزئيًا', shortLabel: 'جزئية' },
    { value: 'unpaid', label: 'غير مدفوعة', shortLabel: 'غير مدفوعة' },
    { value: 'return', label: 'مرتجع / دائن', shortLabel: 'مرتجع' }
  ];

  function execBadge(q) {
    if (q.execCode === 'direct_same_rep') {
      return `<span class="badge badge-success">✓ مباشر (نفس المندوب)</span>${q.daysToConvert !== null ? `<div class="fs-xs text-muted">${q.daysToConvert} يوم</div>` : ''}`;
    }
    if (q.execCode === 'cross_rep_executed') {
      return `<span class="badge badge-warning">⇄ نفذ عبر مندوب آخر</span><div class="fs-xs text-muted">${U().esc(q.execReps.join('، '))}</div>`;
    }
    if (q.execCode === 'existing_client') return '<span class="badge badge-info">عميل سابق</span>';
    if (q.execCode === 'csv_converted') return '<span class="badge badge-teal">✓ محول (CSV)</span>';
    return '<span class="badge badge-muted">غير منفذ</span>';
  }

  function matchesPeriod(item, f) {
    if (f.periodMode === 'all') return true;
    const d = item.date || '';
    if (!d) return false;
    if (f.periodMode === 'day') return !f.day || d === f.day;
    if (f.periodMode === 'month') return !f.month || d.startsWith(f.month);
    if (f.periodMode === 'year') return !f.year || d.startsWith(f.year);
    if (f.periodMode === 'custom') {
      if (f.from && d < f.from) return false;
      if (f.to && d > f.to) return false;
      return true;
    }
    return true;
  }

  function matchesReps(rawRep, selectedReps) {
    if (!selectedReps || !selectedReps.length) return true;
    const selKeys = new Set(selectedReps.map(r => U().repExactKey(r)));
    return selKeys.has(U().repExactKey(rawRep));
  }

  function getFiltered(state, ui) {
    const f = ui.salesFilters;
    const invs = state.sales.invoices.filter(i => matchesPeriod(i, f) && matchesReps(i.rep, f.reps));
    const qts = state.sales.quotations.filter(q => matchesPeriod(q, f) && matchesReps(q.rep, f.reps));
    return { invs, qts };
  }

  function getPeriodLabel(f) {
    if (f.periodMode === 'all') return 'كل الفترات';
    if (f.periodMode === 'day') return `يوم ${f.day || '-'}`;
    if (f.periodMode === 'month') return `شهر ${f.month || '-'}`;
    if (f.periodMode === 'year') return `سنة ${f.year || '-'}`;
    if (f.periodMode === 'custom') return `${f.from || '...'} إلى ${f.to || '...'}`;
    return 'كل الفترات';
  }

  // ---------- Build Printable Sales Sheet (called from Topbar Print OR Per-Rep Print!) ----------
  function openSalesPrint(ctx, overrideReps = null, forcedView = null) {
    const state = ctx.getState();
    const ui = ctx.ui;
    const cur = state.company.currency || 'ر.س';
    const selectedReps = overrideReps !== null ? overrideReps : [...(ui.salesFilters.reps || [])];
    const f = ui.salesFilters;
    const invs = state.sales.invoices.filter(i => matchesPeriod(i, f) && matchesReps(i.rep, selectedReps));
    const qts = state.sales.quotations.filter(q => matchesPeriod(q, f) && matchesReps(q.rep, selectedReps));
    const an = R().computeFullAnalytics(state.sales, invs, qts);
    const sm = an.summary;
    const view = forcedView || ui.view;
    const periodLabel = getPeriodLabel(f);

    let reportTitle = 'تقرير المبيعات التفصيلي';
    let bodyHtml = '';
    let defaultOrientation = 'portrait';

    const kpis = [
      { label: 'صافي المبيعات', value: U().fmtMoney(sm.netSales, cur), color: '#0B253C' },
      { label: 'إجمالي المحصل', value: U().fmtMoney(sm.totalPaid, cur), color: '#0B7A4D' },
      { label: 'المتبقي (الذمم)', value: U().fmtMoney(sm.totalRemaining, cur), color: '#B83232' },
      { label: 'نسبة التحصيل', value: U().fmtPct(sm.collectionRate) },
      { label: 'عدد الفواتير', value: U().fmtInt(sm.invoiceCount) }
    ];

    if (view === 'sales-reps') {
      reportTitle = 'تقرير أداء مسؤولي المبيعات';
      defaultOrientation = 'landscape';
      bodyHtml = `<table>
        <thead><tr><th>المندوب</th><th class="num">الفواتير</th><th class="num">إجمالي البيع</th><th class="num">المرتجعات</th><th class="num">صافي المبيعات</th><th class="num">المحصل</th><th class="num">المتبقي</th><th class="num">التحصيل%</th><th class="num">العملاء</th><th class="num">العروض</th><th class="num">تحويل العروض%</th></tr></thead>
        <tbody>${an.reps.map(r => `<tr>
          <td class="fw-700">${U().esc(r.name)}</td>
          <td class="num">${r.invCount}</td>
          <td class="num">${U().fmtNum(r.grossSales)}</td>
          <td class="num">${r.returns ? U().fmtNum(r.returns) : '-'}</td>
          <td class="num fw-700">${U().fmtNum(r.netSales)}</td>
          <td class="num">${U().fmtNum(r.totalPaid)}</td>
          <td class="num">${U().fmtNum(r.totalRemaining)}</td>
          <td class="num">${r.collectionRate}%</td>
          <td class="num">${r.uniqueClients}</td>
          <td class="num">${r.quoteCount}</td>
          <td class="num">${r.quoteConvPct}%</td>
        </tr>`).join('')}</tbody>
        <tfoot><tr>
          <td>الإجمالي</td><td class="num">${sm.invoiceCount}</td><td class="num">${U().fmtNum(sm.grossSales)}</td>
          <td class="num">${U().fmtNum(sm.returnsTotal)}</td><td class="num">${U().fmtNum(sm.netSales)}</td>
          <td class="num">${U().fmtNum(sm.totalPaid)}</td><td class="num">${U().fmtNum(sm.totalRemaining)}</td>
          <td class="num">${sm.collectionRate}%</td><td class="num">${sm.uniqueClients}</td>
          <td class="num">${sm.quoteCount}</td><td class="num">${sm.qtDirectConvRate}%</td>
        </tr></tfoot>
      </table>`;
    } else if (view === 'sales-quotes') {
      reportTitle = 'تقرير عروض الأسعار ومعدل التحويل';
      defaultOrientation = 'landscape';
      kpis.splice(0, kpis.length,
        { label: 'عدد العروض', value: U().fmtInt(sm.quoteCount) },
        { label: 'إجمالي قيمة العروض', value: U().fmtMoney(sm.quoteValue, cur) },
        { label: 'تحويل مباشر (نفس المندوب)', value: `${sm.qtSameRepCount} (${U().fmtPct(sm.qtDirectConvRate)})`, color: '#0B7A4D' },
        { label: 'عبر مندوب آخر', value: U().fmtInt(sm.qtCrossRepCount), color: '#B26A0E' },
        { label: 'تحويل بالقيمة %', value: U().fmtPct(sm.qtValueConvRate), color: '#0C7C74' }
      );
      bodyHtml = `<table>
        <thead><tr><th>رقم العرض</th><th>التاريخ</th><th>العميل</th><th>المندوب</th><th class="num">القيمة</th><th>حالة التنفيذ</th></tr></thead>
        <tbody>${an.evaluatedQuotes.map(q => `<tr>
          <td>${U().esc(q.quoteNo)}</td><td class="num" style="text-align:right;">${U().esc(q.date)}</td>
          <td>${U().esc(q.client)}</td><td>${U().esc(q.rep)}</td>
          <td class="num">${U().fmtNum(q.total)}</td>
          <td>${q.execCode === 'direct_same_rep' ? 'مباشر (نفس المندوب)' : q.execCode === 'cross_rep_executed' ? `عبر ${q.execReps.join('، ')}` : q.execCode === 'existing_client' ? 'عميل سابق' : q.execCode === 'csv_converted' ? 'محول (CSV)' : 'غير منفذ'}</td>
        </tr>`).join('')}</tbody>
      </table>`;
    } else if (view === 'sales-balances') {
      const balQ = U().normalizeArabic(ui.balSearch || '');
      const balStArr = normalizeStatusArr(ui.balStatusFilter);
      const includesPaid = balStArr.includes('paid');
      const hasStatusPick = balStArr.length > 0 && balStArr.length < BAL_STATUS_OPTIONS.length;
      const dueOnly = includesPaid ? false : (hasStatusPick ? true : (ui.balancesDueOnly !== false));
      const clientPayStatus = (c) => {
        if (c.remaining <= 0.01) return 'paid';
        if (c.paid > 0.01) return 'partial';
        return 'unpaid';
      };
      const rows = an.clients
        .filter(c => !balQ || U().normalizeArabic(c.client).includes(balQ) || U().normalizeArabic(c.rep).includes(balQ))
        .filter(c => !hasStatusPick || balStArr.includes(clientPayStatus(c)))
        .filter(c => !dueOnly || c.remaining > 0.01);
      const dueTotalM = rows.filter(c => c.remaining > 0.01).reduce((s, c) => s + U().toMinor(c.remaining), 0);
      const b0M = rows.reduce((s, c) => s + U().toMinor(c.b0), 0);
      const b30M = rows.reduce((s, c) => s + U().toMinor(c.b30), 0);
      const b60M = rows.reduce((s, c) => s + U().toMinor(c.b60), 0);
      const b90M = rows.reduce((s, c) => s + U().toMinor(c.b90), 0);
      const netM = rows.reduce((s, c) => s + U().toMinor(c.netSales), 0);
      const stLbl = hasStatusPick
        ? formatStatusSelectionLabel(balStArr, BAL_STATUS_OPTIONS, 'الكل')
        : (dueOnly ? 'المستحق عليهم فقط' : 'الكل');
      reportTitle = `تقرير أرصدة وأعمار العملاء (${stLbl})`;
      defaultOrientation = 'landscape';
      kpis.splice(0, kpis.length,
        { label: 'عدد العملاء المعروضين', value: U().fmtInt(rows.length) },
        { label: 'إجمالي المستحق فقط', value: U().fmtMoney(U().fromMinor(dueTotalM), cur), color: '#B83232' },
        { label: 'جاري (0-30 يوم)', value: U().fmtMoney(U().fromMinor(b0M), cur), color: '#0B7A4D' },
        { label: '31 - 60 يوم', value: U().fmtMoney(U().fromMinor(b30M), cur), color: '#B26A0E' },
        { label: 'أكثر من 60 يوم', value: U().fmtMoney(U().fromMinor(b60M + b90M), cur), color: '#B83232' }
      );
      bodyHtml = `<table>
        <thead><tr><th>العميل</th><th>المندوب</th><th class="num">الفواتير</th><th class="num">صافي البيع</th><th class="num">المستحق فقط</th><th class="num">0-30</th><th class="num">31-60</th><th class="num">61-90</th><th class="num">+90</th></tr></thead>
        <tbody>${rows.length === 0 ? '<tr><td colspan="9" style="text-align:center;padding:16px;">لا توجد بيانات مطابقة للفلتر.</td></tr>' : rows.map(c => `<tr>
          <td class="fw-700">${U().esc(c.client)}</td><td>${U().esc(c.rep)}</td><td class="num">${c.invCount}</td>
          <td class="num">${U().fmtNum(c.netSales)}</td><td class="num fw-700">${U().fmtNum(c.remaining > 0 ? c.remaining : 0)}</td>
          <td class="num">${U().fmtNum(c.b0)}</td><td class="num">${U().fmtNum(c.b30)}</td><td class="num">${U().fmtNum(c.b60)}</td><td class="num">${U().fmtNum(c.b90)}</td>
        </tr>`).join('')}</tbody>
        <tfoot><tr>
          <td colspan="3">الإجمالي (${U().esc(stLbl)})</td><td class="num">${U().fmtNum(U().fromMinor(netM))}</td>
          <td class="num">${U().fmtMoney(U().fromMinor(dueTotalM), cur)}</td><td class="num">${U().fmtNum(U().fromMinor(b0M))}</td>
          <td class="num">${U().fmtNum(U().fromMinor(b30M))}</td><td class="num">${U().fmtNum(U().fromMinor(b60M))}</td><td class="num">${U().fmtNum(U().fromMinor(b90M))}</td>
        </tr></tfoot>
      </table>`;
    } else {
      // Detailed Invoices table — strictly respects active search & multi-select status filters!
      const invQ = U().normalizeArabic(ui.invSearch || '');
      const invStArr = normalizeStatusArr(ui.invStatusFilter);
      const hasInvStPick = view === 'sales-invoices' && invStArr.length > 0 && invStArr.length < INV_STATUS_OPTIONS.length;
      const filteredInvs = view === 'sales-invoices'
        ? invs.filter(i => !hasInvStPick || invStArr.includes(R().invoiceStatus(i)))
              .filter(i => !invQ || U().normalizeArabic(i.invoiceNo).includes(invQ) || U().normalizeArabic(i.client).includes(invQ) || U().normalizeArabic(i.rep).includes(invQ))
        : invs;
      const fNetM = filteredInvs.reduce((s, i) => s + U().toMinor(i.total), 0);
      const fPaidM = filteredInvs.reduce((s, i) => s + U().toMinor(i.paid), 0);
      const fRemM = filteredInvs.reduce((s, i) => s + U().toMinor(i.remaining), 0);
      const fRate = fNetM > 0 ? U().round2((fPaidM / fNetM) * 100) : 0;

      kpis.splice(0, kpis.length,
        { label: 'صافي المبيعات', value: U().fmtMoney(U().fromMinor(fNetM), cur), color: '#0B253C' },
        { label: 'إجمالي المحصل', value: U().fmtMoney(U().fromMinor(fPaidM), cur), color: '#0B7A4D' },
        { label: 'المتبقي (الذمم)', value: U().fmtMoney(U().fromMinor(fRemM), cur), color: '#B83232' },
        { label: 'نسبة التحصيل', value: U().fmtPct(fRate) },
        { label: 'عدد الفواتير', value: U().fmtInt(filteredInvs.length) }
      );
      const invStLbl = hasInvStPick ? ` (${formatStatusSelectionLabel(invStArr, INV_STATUS_OPTIONS, 'الكل')})` : '';
      reportTitle = (selectedReps.length === 1 ? 'كشف مبيعات وتحصيلات المندوب' : 'كشف فواتير المبيعات التفصيلي') + invStLbl;
      bodyHtml = `<table>
        <thead><tr><th>رقم الفاتورة</th><th>التاريخ</th><th>العميل</th>${selectedReps.length !== 1 ? '<th>المندوب</th>' : ''}<th class="num">الإجمالي</th><th class="num">المحصل</th><th class="num">المتبقي</th><th class="num">مدة التأخير</th></tr></thead>
        <tbody>${filteredInvs.length === 0 ? `<tr><td colspan="${selectedReps.length !== 1 ? 8 : 7}" style="text-align:center;padding:18px;">لا توجد فواتير مطابقة للفلتر المحدد.</td></tr>` :
          [...filteredInvs].sort((a, b) => a.date.localeCompare(b.date)).map(i => {
            const delayDays = U().daysBetweenToday(i.date);
            const delayText = i.total < 0 ? 'مرتجع' : i.remaining <= 0.01 ? 'مسددة' : `${delayDays} يوم`;
            const delayColor = i.total < 0 ? '#64748B' : i.remaining <= 0.01 ? '#0B7A4D' : (delayDays > 60 ? '#B83232' : delayDays > 30 ? '#B26A0E' : '#0B253C');
            return `<tr>
              <td>${U().esc(i.invoiceNo)}</td>
              <td class="num" style="text-align:right;">${U().esc(i.date)}</td>
              <td>${U().esc(i.client)}</td>
              ${selectedReps.length !== 1 ? `<td>${U().esc(i.rep)}</td>` : ''}
              <td class="num">${U().fmtNum(i.total)}</td>
              <td class="num">${U().fmtNum(i.paid)}</td>
              <td class="num fw-700">${U().fmtNum(i.remaining)}</td>
              <td class="num fw-700" style="color:${delayColor};">${delayText}</td>
            </tr>`;
          }).join('')}</tbody>
        <tfoot><tr>
          <td colspan="${selectedReps.length !== 1 ? 4 : 3}">الإجمالي (${filteredInvs.length} فاتورة)</td>
          <td class="num">${U().fmtNum(U().fromMinor(fNetM))}</td>
          <td class="num">${U().fmtNum(U().fromMinor(fPaidM))}</td>
          <td class="num">${U().fmtNum(U().fromMinor(fRemM))}</td>
          <td>${U().fmtPct(fRate)}</td>
        </tr></tfoot>
      </table>`;
    }

    P().openPrintPreview({
      state,
      reportTitle,
      periodLabel,
      selectedReps,
      kpis,
      bodyHtml,
      defaultOrientation,
      onStyleChange: () => ctx.save(),
      openModalFn: ctx.openModal,
      closeModalFn: ctx.closeModal
    });
  }

  // ---------- 1. SALES DASHBOARD ----------
  function renderSalesDash(container, ctx) {
    const state = ctx.getState();
    const cur = state.company.currency || 'ر.س';
    const { invs, qts } = getFiltered(state, ctx.ui);
    const an = R().computeFullAnalytics(state.sales, invs, qts);
    const sm = an.summary;
    const audit = R().auditSalesData(state.sales);

    container.innerHTML = `
      ${audit.dupReps.totalSuggestions > 0 ? `
        <div class="alert alert-warning flex-between flex-wrap gap-8">
          <div>
            <strong>✦ تم اكتشاف ${audit.dupReps.totalSuggestions} مجموعات أسماء مناديب مكررة أو متشابهة!</strong>
            (${audit.dupReps.exactClusters.length} تطابق إملائي مؤكد • ${audit.dupReps.fuzzyClusters.length} تشابه تقريبي).
            دمجها يضمن دقة 100% في تقارير المناديب والطباعة.
          </div>
          <button type="button" class="btn btn-gold btn-sm" data-goto="sales-merge">فتح مركز دمج الأسماء الذكي ←</button>
        </div>
      ` : ''}

      <div class="kpi-grid">
        <div class="kpi-card accent-navy">
          <div class="kpi-label">صافي المبيعات</div>
          <div class="kpi-value">${U().fmtMoney(sm.netSales, cur)}</div>
          <div class="kpi-sub"><span>إجمالي: ${U().fmtNum(sm.grossSales)}</span><span class="text-danger">مرتجع: ${U().fmtNum(sm.returnsTotal)}</span></div>
        </div>
        <div class="kpi-card accent-emerald">
          <div class="kpi-label">إجمالي المحصل</div>
          <div class="kpi-value text-success">${U().fmtMoney(sm.totalPaid, cur)}</div>
          <div class="kpi-sub"><span>نسبة التحصيل</span><span class="num fw-700">${U().fmtPct(sm.collectionRate)}</span></div>
        </div>
        <div class="kpi-card accent-crimson">
          <div class="kpi-label">المتبقي (الذمم المدينة)</div>
          <div class="kpi-value text-danger">${U().fmtMoney(sm.totalRemaining, cur)}</div>
          <div class="kpi-sub"><span>متأخر (+30 يوم):</span><span class="num">${U().fmtNum(sm.overdueAmount)}</span></div>
        </div>
        <div class="kpi-card accent-teal">
          <div class="kpi-label">الفواتير والعملاء</div>
          <div class="kpi-value">${U().fmtInt(sm.invoiceCount)} <span class="fs-xs text-muted">فاتورة</span></div>
          <div class="kpi-sub"><span>${sm.uniqueClients} عميل</span><span>متوسط: ${U().fmtNum(sm.avgInvoice)}</span></div>
        </div>
        <div class="kpi-card accent-gold">
          <div class="kpi-label">تحويل عروض الأسعار</div>
          <div class="kpi-value">${U().fmtPct(sm.qtDirectConvRate)}</div>
          <div class="kpi-sub"><span>${sm.quoteCount} عرض</span><span>بالقيمة: ${U().fmtPct(sm.qtValueConvRate)}</span></div>
        </div>
      </div>

      <div class="grid-main-side">
        <div class="card">
          <div class="card-header">
            <div><div class="card-title">تطور المبيعات والتحصيل وعروض الأسعار شهريًا</div><div class="card-subtitle">آخر 12 شهرًا من الفواتير والعروض المفلترة</div></div>
          </div>
          <div class="card-body">${C().renderMonthlyChart(an.monthlyTrend)}</div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-title">توزيع التحصيل وأعمار المديونيات</div></div>
          <div class="card-body">
            ${C().renderDonut([
              { label: 'المحصل', value: Math.max(0, sm.totalPaid), color: '#0C7C74' },
              { label: 'جاري (0-30 يوم)', value: sm.aging.b0, color: '#D4AE5F' },
              { label: 'متأخر (31-60)', value: sm.aging.b30, color: '#D97706' },
              { label: 'متأخر (+60 يوم)', value: sm.aging.b60 + sm.aging.b90, color: '#B83232' }
            ], 'المبيعات')}
          </div>
        </div>
      </div>

      <div class="grid-main-side">
        <div class="card">
          <div class="card-header">
            <div class="card-title">أداء أعلى مسؤولي المبيعات</div>
            <button type="button" class="btn btn-secondary btn-sm" data-goto="sales-reps">عرض التقرير الكامل ←</button>
          </div>
          <div class="card-body">${C().renderRepBars(an.reps, cur)}</div>
        </div>
        <div class="card">
          <div class="card-header">
            <div class="card-title">ملخص دقة البيانات والعمليات</div>
            <button type="button" class="btn btn-secondary btn-sm" data-goto="sales-audit">فتح المدقق</button>
          </div>
          <div class="card-body fs-sm">
            <div class="flex-between mb-12"><span>فواتير مدفوعة بالكامل</span><span class="badge badge-success">${sm.paidCount}</span></div>
            <div class="flex-between mb-12"><span>فواتير مدفوعة جزئيًا</span><span class="badge badge-warning">${sm.partialCount}</span></div>
            <div class="flex-between mb-12"><span>فواتير غير مدفوعة</span><span class="badge badge-danger">${sm.unpaidCount}</span></div>
            <div class="flex-between mb-12"><span>فواتير متأخرة (+30 يوم)</span><span class="badge badge-danger">${sm.overdueCount}</span></div>
            <div class="flex-between mb-12"><span>إشعارات دائنة / مرتجعات</span><span class="badge badge-muted">${sm.returnCount}</span></div>
            <div class="flex-between"><span>ملاحظات جودة البيانات</span><span class="badge ${audit.isClean ? 'badge-success' : 'badge-warning'}">${audit.isClean ? '✓ نظيفة 100%' : `${audit.issuesCount} ملاحظة`}</span></div>
          </div>
        </div>
      </div>
    `;
    container.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => ctx.navigate(b.dataset.goto)));
  }

  // ---------- 2. SALES REPS ANALYTICS ----------
  function renderSalesReps(container, ctx) {
    const state = ctx.getState();
    const cur = state.company.currency || 'ر.س';
    const { invs, qts } = getFiltered(state, ctx.ui);
    const an = R().computeFullAnalytics(state.sales, invs, qts);
    const sm = an.summary;

    container.innerHTML = `
      <div class="toolbar">
        <div class="toolbar-group">
          <span class="form-hint">اضغط زر <strong>طباعة</strong> بجانب أي مندوب لطباعة تقريره باسمه كبيرًا ومزيّنًا في منتصف أعلى الصفحة!</span>
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-gold btn-sm" data-goto="sales-merge">✦ دمج أسماء المناديب</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-reps-csv">تصدير Excel (CSV)</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-reps-print">طباعة / PDF</button>
        </div>
      </div>

      <div class="card">
        <div class="card-body p-0">
          <div class="table-wrap">
            <table class="data-table" style="font-size:0.81rem;">
              <thead>
                <tr>
                  <th>مسؤول المبيعات</th>
                  <th class="num">فواتير</th>
                  <th class="num">صافي البيع</th>
                  <th class="num">المحصل</th>
                  <th class="num">المتبقي</th>
                  <th class="num">تحصيل %</th>
                  <th class="num">عملاء (نشط)</th>
                  <th class="num">عروض (تحويل)</th>
                  <th class="center">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                ${an.reps.length === 0 ? '<tr><td colspan="9" class="empty-state">لا توجد بيانات مناديب في الفترة المحددة.</td></tr>' :
                  an.reps.map(r => `
                    <tr>
                      <td class="fw-700 text-navy">${U().esc(r.name)}<div class="fs-xs text-muted">متوسط: ${U().fmtNum(r.avgInvoice)}</div></td>
                      <td class="num">${r.invCount}${r.returnCount ? `<div class="fs-xs text-muted">${r.returnCount} مرتجع</div>` : ''}</td>
                      <td class="num fw-700">${U().fmtNum(r.netSales)}</td>
                      <td class="num text-success">${U().fmtNum(r.totalPaid)}</td>
                      <td class="num ${r.totalRemaining > 0 ? 'text-danger fw-600' : 'text-muted'}">${U().fmtNum(r.totalRemaining)}${r.overdueAmount > 0 ? `<div class="fs-xs text-danger">متأخر: ${U().fmtNum(r.overdueAmount)}</div>` : ''}</td>
                      <td class="num fw-600">${U().fmtPct(r.collectionRate)}${r.isOverpaid ? ' ⚠' : ''}</td>
                      <td class="num">${r.uniqueClients} <span class="fs-xs text-success">(${r.activeClientsRep})</span></td>
                      <td class="num">${r.quoteCount} <span class="fs-xs text-teal">(${U().fmtPct(r.quoteConvPct, 0)})</span></td>
                      <td class="center">
                        <div class="action-btns">
                          <button type="button" class="btn btn-primary btn-xs" data-print-one-rep="${U().esc(r.name)}" title="طباعة تقرير هذا المندوب باسمه مزينًا">طباعة</button>
                          <button type="button" class="btn btn-secondary btn-xs" data-filter-one-rep="${U().esc(r.name)}" title="فلترة كل النظام على هذا المندوب">فلترة</button>
                        </div>
                      </td>
                    </tr>
                  `).join('')}
              </tbody>
              ${an.reps.length ? `
                <tfoot>
                  <tr>
                    <td>الإجمالي (${an.reps.length})</td>
                    <td class="num">${sm.invoiceCount}</td>
                    <td class="num">${U().fmtMoney(sm.netSales, cur)}</td>
                    <td class="num text-success">${U().fmtNum(sm.totalPaid)}</td>
                    <td class="num text-danger">${U().fmtNum(sm.totalRemaining)}</td>
                    <td class="num">${U().fmtPct(sm.collectionRate)}</td>
                    <td class="num">${sm.uniqueClients}</td>
                    <td class="num">${sm.quoteCount} (${U().fmtPct(sm.qtDirectConvRate, 0)})</td>
                    <td></td>
                  </tr>
                </tfoot>
              ` : ''}
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => ctx.navigate(b.dataset.goto)));
    container.querySelector('#btn-reps-print').addEventListener('click', () => openSalesPrint(ctx, null, 'sales-reps'));
    container.querySelector('#btn-reps-csv').addEventListener('click', () => {
      U().exportCSV(`reps-report-${U().todayISO()}.csv`,
        ['المندوب', 'الفواتير', 'إجمالي البيع', 'المرتجعات', 'صافي المبيعات', 'المحصل', 'المتبقي', 'متأخر +30', 'نسبة التحصيل %', 'متوسط الفاتورة', 'العملاء', 'نشط مع المندوب', 'العروض', 'تحويل مباشر %', 'تحويل بالقيمة %'],
        an.reps.map(r => [r.name, r.invCount, r.grossSales, r.returns, r.netSales, r.totalPaid, r.totalRemaining, r.overdueAmount, r.collectionRate, r.avgInvoice, r.uniqueClients, r.activeClientsRep, r.quoteCount, r.quoteConvPct, r.quoteValueConvPct])
      );
      ctx.toast('تم تصدير تقرير المناديب بصيغة CSV المتوافقة مع Excel', 'success');
    });
    container.querySelectorAll('[data-print-one-rep]').forEach(b => b.addEventListener('click', () => {
      openSalesPrint(ctx, [b.dataset.printOneRep], 'sales-invoices');
    }));
    container.querySelectorAll('[data-filter-one-rep]').forEach(b => b.addEventListener('click', () => {
      ctx.ui.salesFilters.reps = [b.dataset.filterOneRep];
      ctx.toast(`تمت فلترة التقارير على: ${b.dataset.filterOneRep}`, 'success');
      ctx.render();
    }));
  }

  // ---------- 3. SMART SALES REP MERGE HUB (THE STAR FEATURE!) ----------
  function renderSalesMerge(container, ctx) {
    const state = ctx.getState();
    const threshold = ctx.ui.fuzzyThreshold || 0.76;
    const clusters = R().detectDuplicateClusters(state.sales, threshold);
    const variants = R().getRawRepVariants(state.sales);
    const aliases = Object.entries(state.sales.repAliases || {});
    const history = state.sales.mergeHistory || [];

    const renderCluster = (cl) => `
      <div class="merge-cluster ${cl.kind}" data-cluster-id="${U().esc(cl.id)}">
        <div class="flex-between flex-wrap gap-8">
          <div class="flex-center flex-wrap gap-6">
            <span class="badge ${cl.kind === 'exact' ? 'badge-success' : 'badge-gold'}">
              ${cl.kind === 'exact' ? '✓ تطابق إملائي مؤكد 100%' : `≈ تشابه ذكي ${cl.similarity}%`}
            </span>
            <span class="fs-xs text-muted">${cl.members.length} أسماء • إجمالي ${cl.totalRecords} سجل</span>
          </div>
        </div>
        <div class="merge-variants">
          ${cl.members.map(m => `
            <button type="button" class="variant-chip ${m.name === cl.suggestedTarget ? 'chosen' : ''}" data-pick-target="${U().esc(cl.id)}" data-val="${U().esc(m.name)}">
              <span>${U().esc(m.name)}</span>
              <small>(${m.invCount} ف / ${m.quoteCount} ع)</small>
            </button>
          `).join('')}
        </div>
        <div class="flex-center flex-wrap gap-8">
          <input type="text" class="form-control input-sm cl-target-inp" data-cl="${U().esc(cl.id)}" value="${U().esc(cl.suggestedTarget)}" placeholder="الاسم الموحد..." style="max-width:260px;" />
          <button type="button" class="btn btn-primary btn-sm" data-merge-cluster="${U().esc(cl.id)}">دمج وحفظ القاعدة</button>
        </div>
      </div>
    `;

    container.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card accent-navy"><div class="kpi-label">الأسماء المكتوبة حاليًا (خام)</div><div class="kpi-value">${variants.length}</div><div class="kpi-sub"><span>قبل التوحيد</span></div></div>
        <div class="kpi-card accent-emerald"><div class="kpi-label">تطابقات إملائية مؤكدة</div><div class="kpi-value text-success">${clusters.exactClusters.length}</div><div class="kpi-sub"><span>همزات/تاء مربوطة/مسافات</span></div></div>
        <div class="kpi-card accent-gold"><div class="kpi-label">تشابهات ذكية مقترحة</div><div class="kpi-value">${clusters.fuzzyClusters.length}</div><div class="kpi-sub"><span>حساسية: ${Math.round(threshold * 100)}%</span></div></div>
        <div class="kpi-card accent-teal"><div class="kpi-label">قواعد دمج دائمة (Aliases)</div><div class="kpi-value text-teal">${aliases.length}</div><div class="kpi-sub"><span>تُطبق تلقائيًا عند الاستيراد</span></div></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">✦ الاكتشاف التلقائي للأسماء المكررة والمتشابهة</div>
            <div class="card-subtitle">يعالج تلقائيًا اختلاف الهمزات (أ/إ/آ/ا)، التاء المربوطة (ة/ه)، الألف المقصورة (ى/ي)، التشكيل، الكشيدة (ـ)، الألقاب (م./أ.)، والأخطاء الإملائية البسيطة</div>
          </div>
          <div class="toolbar-group">
            <label class="fs-xs text-secondary">حساسية التشابه:</label>
            <select id="fuzzy-threshold-sel" class="form-control input-sm" style="width:92px;">
              <option value="0.68" ${threshold === 0.68 ? 'selected' : ''}>68%</option>
              <option value="0.76" ${threshold === 0.76 ? 'selected' : ''}>76%</option>
              <option value="0.82" ${threshold === 0.82 ? 'selected' : ''}>82%</option>
              <option value="0.90" ${threshold === 0.90 ? 'selected' : ''}>90%</option>
            </select>
            ${clusters.exactClusters.length ? `<button type="button" class="btn btn-primary btn-sm" id="btn-merge-all-exact">دمج كل التطابقات المؤكدة (${clusters.exactClusters.length})</button>` : ''}
          </div>
        </div>
        <div class="card-body">
          ${clusters.exactClusters.length === 0 && clusters.fuzzyClusters.length === 0
            ? '<div class="alert alert-success" style="margin:0;"><span>✓</span><div><strong>ممتاز!</strong> لا توجد أسماء مناديب مكررة أو متشابهة عند هذه الحساسية. جميع التقارير موحدة بدقة.</div></div>'
            : `${clusters.exactClusters.map(renderCluster).join('')}${clusters.fuzzyClusters.map(renderCluster).join('')}`}
        </div>
      </div>

      <div class="grid-main-side">
        <div class="card">
          <div class="card-header"><div class="card-title">دمج يدوي مخصص (اختر أي أسماء لدمجها)</div></div>
          <div class="card-body">
            <input type="search" id="mm-search" class="form-control input-sm mb-12" placeholder="ابحث في أسماء المناديب..." />
            <div id="mm-list" style="max-height:240px;overflow-y:auto;border:1px solid var(--border);border-radius:8px;padding:8px;background:var(--bg-muted);display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:6px;">
              ${variants.map(v => `
                <label style="display:flex;align-items:center;gap:6px;padding:6px 8px;background:#fff;border:1px solid var(--border);border-radius:6px;cursor:pointer;font-size:0.82rem;">
                  <input type="checkbox" class="mm-chk" value="${U().esc(v.name)}" style="accent-color:var(--teal);" />
                  <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;">${U().esc(v.name)}</span>
                  <span class="fs-xs text-muted">${v.invCount}/${v.quoteCount}</span>
                </label>
              `).join('')}
            </div>
            <div class="flex-center flex-wrap gap-8 mt-12">
              <input type="text" id="mm-target" class="form-control input-sm" style="flex:1;min-width:200px;" placeholder="الاسم الموحد الجديد..." />
              <button type="button" class="btn btn-navy btn-sm" id="mm-btn-do">تأكيد الدمج وحفظ القاعدة</button>
            </div>
            <div class="form-hint mt-12" id="mm-summary">اختر الأسماء المراد دمجها لمعاينة عدد الفواتير والعروض المتأثرة.</div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><div class="card-title">سجل عمليات الدمج والتراجع (Undo)</div></div>
          <div class="card-body p-0">
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>التفاصيل</th><th class="num">التأثير</th><th class="center">تراجع</th></tr></thead>
                <tbody>
                  ${history.length === 0 ? '<tr><td colspan="3" style="text-align:center;padding:22px;color:var(--text-muted);">لا توجد عمليات دمج سابقة بعد.</td></tr>' :
                    history.slice(0, 10).map(h => `
                      <tr>
                        <td>
                          <div class="fw-700 text-navy">← ${U().esc(h.targetName)}</div>
                          <div class="fs-xs text-muted">${U().esc(h.sources.join('، '))}</div>
                        </td>
                        <td class="num fs-xs">${h.invUpdated} ف / ${h.qtUpdated} ع</td>
                        <td class="center"><button type="button" class="btn btn-danger-soft btn-xs" data-undo-merge="${U().esc(h.id)}">تراجع</button></td>
                      </tr>
                    `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div><div class="card-title">قواعد التوحيد الدائمة المحفوظة (Auto-Alias Rules)</div><div class="card-subtitle">تُطبّق تلقائيًا عند استيراد أي ملف CSV مستقبلي لمنع عودة التكرار</div></div>
        </div>
        <div class="card-body p-0">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>المفتاح الموحّد (بعد التنظيف)</th><th>يتحول تلقائيًا إلى</th><th class="center">حذف</th></tr></thead>
              <tbody>
                ${aliases.length === 0 ? '<tr><td colspan="3" style="text-align:center;padding:18px;color:var(--text-muted);">لا توجد قواعد محفوظة بعد — يتم حفظها تلقائيًا عند تنفيذ أي دمج.</td></tr>' :
                  aliases.map(([k, target]) => `
                    <tr>
                      <td><span class="code-chip">${U().esc(k)}</span></td>
                      <td class="fw-700 text-teal">${U().esc(target)}</td>
                      <td class="center"><button type="button" class="btn btn-ghost btn-xs" data-del-alias="${U().esc(k)}">حذف</button></td>
                    </tr>
                  `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    // Bindings
    container.querySelector('#fuzzy-threshold-sel').addEventListener('change', e => {
      ctx.ui.fuzzyThreshold = Number(e.target.value);
      ctx.render();
    });

    const allClusters = [...clusters.exactClusters, ...clusters.fuzzyClusters];
    const clusterById = new Map(allClusters.map(c => [c.id, c]));

    container.querySelectorAll('[data-pick-target]').forEach(btn => btn.addEventListener('click', () => {
      const cid = btn.dataset.pickTarget;
      const inp = container.querySelector(`.cl-target-inp[data-cl="${CSS.escape(cid)}"]`);
      if (inp) inp.value = btn.dataset.val;
      container.querySelectorAll(`[data-pick-target="${CSS.escape(cid)}"]`).forEach(x => x.classList.toggle('chosen', x === btn));
    }));

    container.querySelectorAll('[data-merge-cluster]').forEach(btn => btn.addEventListener('click', () => {
      const cl = clusterById.get(btn.dataset.mergeCluster);
      if (!cl) return;
      const inp = container.querySelector(`.cl-target-inp[data-cl="${CSS.escape(cl.id)}"]`);
      const target = inp ? inp.value.trim() : cl.suggestedTarget;
      try {
        const log = R().mergeReps(state.sales, cl.members.map(m => m.name), target, { saveAlias: true, reason: cl.kind });
        ctx.save();
        ctx.toast(`تم الدمج إلى «${log.targetName}» (تحديث ${log.invUpdated} فاتورة و${log.qtUpdated} عرض سعر + حفظ القاعدة الدائمة)`, 'success');
        ctx.render();
      } catch (err) { ctx.toast(err.message, 'error'); }
    }));

    const mergeAllBtn = container.querySelector('#btn-merge-all-exact');
    if (mergeAllBtn) mergeAllBtn.addEventListener('click', () => {
      const res = R().mergeAllExactDuplicates(state.sales);
      ctx.save();
      ctx.toast(`تم دمج ${res.mergedGroups} مجموعات إملائية مؤكدة (${res.totalInv} فاتورة / ${res.totalQt} عرض)`, 'success');
      ctx.render();
    });

    // Manual merge preview
    const mmSearch = container.querySelector('#mm-search');
    const mmTarget = container.querySelector('#mm-target');
    const mmSummary = container.querySelector('#mm-summary');
    const updateMm = () => {
      const checked = Array.from(container.querySelectorAll('.mm-chk:checked')).map(x => x.value);
      if (!checked.length) { mmSummary.textContent = 'اختر الأسماء المراد دمجها لمعاينة عدد الفواتير والعروض المتأثرة.'; return; }
      if (!mmTarget.value.trim()) mmTarget.value = checked[0];
      const set = new Set(checked);
      const totInv = variants.filter(v => set.has(v.name)).reduce((s, v) => s + v.invCount, 0);
      const totQt = variants.filter(v => set.has(v.name)).reduce((s, v) => s + v.quoteCount, 0);
      mmSummary.innerHTML = `سيتم دمج <strong>${checked.length} أسماء</strong> بإجمالي <strong>${totInv} فاتورة</strong> و <strong>${totQt} عرض سعر</strong>.`;
    };
    mmSearch.addEventListener('input', () => {
      const q = U().normalizeArabic(mmSearch.value);
      container.querySelectorAll('#mm-list label').forEach(lbl => {
        lbl.style.display = !q || U().normalizeArabic(lbl.textContent).includes(q) ? 'flex' : 'none';
      });
    });
    container.querySelectorAll('.mm-chk').forEach(cb => cb.addEventListener('change', updateMm));
    container.querySelector('#mm-btn-do').addEventListener('click', () => {
      const checked = Array.from(container.querySelectorAll('.mm-chk:checked')).map(x => x.value);
      try {
        const log = R().mergeReps(state.sales, checked, mmTarget.value, { saveAlias: true, reason: 'manual' });
        ctx.save();
        ctx.toast(`تم الدمج إلى «${log.targetName}» (${log.invUpdated} فاتورة / ${log.qtUpdated} عرض)`, 'success');
        ctx.render();
      } catch (err) { ctx.toast(err.message, 'error'); }
    });

    container.querySelectorAll('[data-undo-merge]').forEach(b => b.addEventListener('click', () => {
      try {
        const log = R().undoMerge(state.sales, b.dataset.undoMerge);
        ctx.save();
        ctx.toast(`تم التراجع عن دمج «${log.targetName}» واستعادة الأسماء الأصلية`, 'info');
        ctx.render();
      } catch (err) { ctx.toast(err.message, 'error'); }
    }));

    container.querySelectorAll('[data-del-alias]').forEach(b => b.addEventListener('click', () => {
      delete state.sales.repAliases[b.dataset.delAlias];
      ctx.save();
      ctx.toast('تم حذف القاعدة الدائمة', 'info');
      ctx.render();
    }));
  }

  // ---------- 4. QUOTATIONS & CONVERSION TRACKER ----------
  function renderSalesQuotes(container, ctx) {
    const state = ctx.getState();
    const cur = state.company.currency || 'ر.س';
    const { invs, qts } = getFiltered(state, ctx.ui);
    const an = R().computeFullAnalytics(state.sales, invs, qts);
    const sm = an.summary;

    container.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card accent-navy"><div class="kpi-label">إجمالي العروض</div><div class="kpi-value">${sm.quoteCount}</div><div class="kpi-sub"><span>القيمة: ${U().fmtMoney(sm.quoteValue, cur)}</span></div></div>
        <div class="kpi-card accent-emerald"><div class="kpi-label">تحويل مباشر (نفس المندوب)</div><div class="kpi-value text-success">${sm.qtSameRepCount}</div><div class="kpi-sub"><span>${U().fmtPct(sm.qtDirectConvRate)} من العروض</span></div></div>
        <div class="kpi-card accent-amber"><div class="kpi-label">نفذ عبر مندوب آخر</div><div class="kpi-value text-warning">${sm.qtCrossRepCount}</div><div class="kpi-sub"><span>تحويل متقاطع</span></div></div>
        <div class="kpi-card accent-teal"><div class="kpi-label">معدل التحويل بالقيمة</div><div class="kpi-value text-teal">${U().fmtPct(sm.qtValueConvRate)}</div><div class="kpi-sub"><span>${U().fmtNum(sm.quoteExecValue)} منفّذ</span></div></div>
      </div>

      <div class="toolbar">
        <div class="toolbar-group"><span class="form-hint">يميز بدقة بين العروض التي نفذها نفس المندوب وتلك التي نفذها مندوب آخر لنفس العميل.</span></div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-qt-csv">تصدير CSV</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-qt-print">طباعة / PDF</button>
          <button type="button" class="btn btn-danger-soft btn-sm" id="btn-qt-clear-all" title="مسح جميع عروض الأسعار فقط">مسح عروض الأسعار</button>
          <button type="button" class="btn btn-navy btn-sm" id="btn-qt-add">+ عرض سعر جديد</button>
        </div>
      </div>

      <div class="card">
        <div class="card-body p-0">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>رقم العرض</th><th>التاريخ</th><th>العميل</th><th>المندوب</th><th class="num">القيمة</th><th>حالة CSV</th><th>التقييم الفعلي الدقيق</th><th class="center">حذف</th></tr></thead>
              <tbody>
                ${an.evaluatedQuotes.length === 0 ? '<tr><td colspan="8" class="empty-state">لا توجد عروض أسعار مطابقة.</td></tr>' :
                  an.evaluatedQuotes.map(q => `
                    <tr>
                      <td><span class="code-chip">${U().esc(q.quoteNo)}</span></td>
                      <td class="num" style="text-align:right;">${U().esc(q.date)}</td>
                      <td class="fw-600">${U().esc(q.client)}</td>
                      <td>${U().esc(q.rep)}</td>
                      <td class="num fw-700">${U().fmtMoney(q.total, cur)}</td>
                      <td><span class="badge badge-muted">${U().esc(q.statusRaw || '-')}</span></td>
                      <td>${execBadge(q)}</td>
                      <td class="center"><button type="button" class="btn btn-ghost btn-xs" data-del-qt="${U().esc(q.id)}">✕</button></td>
                    </tr>
                  `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    container.querySelector('#btn-qt-print').addEventListener('click', () => openSalesPrint(ctx, null, 'sales-quotes'));
    container.querySelector('#btn-qt-csv').addEventListener('click', () => {
      U().exportCSV(`quotations-${U().todayISO()}.csv`, ['رقم العرض', 'التاريخ', 'العميل', 'المندوب', 'القيمة', 'الحالة النصية', 'التقييم الفعلي', 'أيام التحويل'],
        an.evaluatedQuotes.map(q => [q.quoteNo, q.date, q.client, q.rep, q.total, q.statusRaw, q.execCode, q.daysToConvert ?? '']));
      ctx.toast('تم تصدير عروض الأسعار', 'success');
    });
    container.querySelector('#btn-qt-clear-all').addEventListener('click', () => {
      const cnt = (state.sales.quotations || []).length;
      if (!cnt) return ctx.toast('عروض الأسعار فارغة بالفعل.', 'info');
      if (!confirm(`تحذير: سيتم مسح جميع عروض الأسعار (${cnt} عرض سعر) نهائيًا دون المساس بالفواتير أو العهد أو الموردين.\nهل أنت متأكد؟`)) return;
      state.sales.quotations = [];
      ctx.save();
      ctx.toast('تم مسح جميع عروض الأسعار بنجاح', 'success');
      ctx.render();
    });
    container.querySelector('#btn-qt-add').addEventListener('click', () => openAddQuoteModal(ctx));
    container.querySelectorAll('[data-del-qt]').forEach(b => b.addEventListener('click', () => {
      if (!confirm('هل تريد حذف عرض السعر هذا؟')) return;
      state.sales.quotations = state.sales.quotations.filter(q => q.id !== b.dataset.delQt);
      ctx.save(); ctx.render();
    }));
  }

  // ---------- 5. CLIENT BALANCES & AGING (Search + Paid/Partial/Unpaid + Due-Only Total!) ----------
  function renderSalesBalances(container, ctx) {
    const state = ctx.getState();
    const cur = state.company.currency || 'ر.س';
    const { invs, qts } = getFiltered(state, ctx.ui);
    const an = R().computeFullAnalytics(state.sales, invs, qts);
    const balQ = U().normalizeArabic(ctx.ui.balSearch || '');
    const balStArr = normalizeStatusArr(ctx.ui.balStatusFilter);
    const includesPaid = balStArr.includes('paid');
    const hasStatusPick = balStArr.length > 0 && balStArr.length < BAL_STATUS_OPTIONS.length;
    const dueOnly = includesPaid ? false : (hasStatusPick ? true : (ctx.ui.balancesDueOnly !== false));

    const clientPayStatus = (c) => {
      if (c.remaining <= 0.01) return 'paid';
      if (c.paid > 0.01) return 'partial';
      return 'unpaid';
    };

    const payBadge = (c) => {
      const st = clientPayStatus(c);
      if (st === 'paid') return '<span class="badge badge-success">مدفوع</span>';
      if (st === 'partial') return '<span class="badge badge-warning">مدفوع جزئي</span>';
      return '<span class="badge badge-danger">غير مدفوع</span>';
    };

    const baseRows = an.clients
      .filter(c => !balQ || U().normalizeArabic(c.client).includes(balQ) || U().normalizeArabic(c.rep).includes(balQ))
      .filter(c => !hasStatusPick || balStArr.includes(clientPayStatus(c)));

    const dueClientsCount = an.clients.filter(c => c.remaining > 0.01).length;
    const displayRows = dueOnly ? baseRows.filter(c => c.remaining > 0.01) : baseRows;

    const dueRows = displayRows.filter(c => c.remaining > 0.01);
    const dueTotalM = dueRows.reduce((s, c) => s + U().toMinor(c.remaining), 0);
    const paidSumM = displayRows.reduce((s, c) => s + U().toMinor(c.paid), 0);
    const maxDelay = dueRows.length ? Math.max(...dueRows.map(c => Number(c.maxOverdueDays) || 0)) : 0;
    const avgDelay = dueRows.length ? Math.round(dueRows.reduce((s, c) => s + (Number(c.maxOverdueDays) || 0), 0) / dueRows.length) : 0;

    const delayBadge = (c) => {
      if (c.remaining <= 0.01) return '<span class="badge badge-success">مسددة</span>';
      const d = Number(c.maxOverdueDays) || 0;
      const cls = d > 60 ? 'badge-danger' : d > 30 ? 'badge-warning' : 'badge-info';
      return `<span class="badge ${cls}" style="font-size:0.84rem;padding:4px 10px;">${d} يوم</span>${c.oldestDueDate ? `<div class="fs-xs text-muted" style="margin-top:2px;">من ${U().esc(c.oldestDueDate)}</div>` : ''}`;
    };

    container.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card accent-crimson"><div class="kpi-label">إجمالي المستحق عليهم فقط</div><div class="kpi-value text-danger">${U().fmtMoney(U().fromMinor(dueTotalM), cur)}</div><div class="kpi-sub"><span>${dueRows.length} عميل مستحق</span></div></div>
        <div class="kpi-card accent-navy"><div class="kpi-label">عدد العملاء المعروضين</div><div class="kpi-value">${displayRows.length}</div></div>
        <div class="kpi-card ${maxDelay > 60 ? 'accent-crimson' : maxDelay > 30 ? 'accent-amber' : 'accent-emerald'}"><div class="kpi-label">أطول مدة تأخير عن السداد</div><div class="kpi-value ${maxDelay > 60 ? 'text-danger' : maxDelay > 30 ? 'text-warning' : 'text-success'}">${maxDelay} يوم</div></div>
        <div class="kpi-card accent-teal"><div class="kpi-label">متوسط مدة التأخير</div><div class="kpi-value text-teal">${avgDelay} يوم</div></div>
      </div>
      <div class="toolbar">
        <div class="toolbar-group">
          <input type="search" id="bal-q" class="form-control input-sm" style="min-width:210px;" placeholder="بحث باسم العميل أو المندوب..." value="${U().esc(ctx.ui.balSearch || '')}" autocomplete="off" />
          ${renderStatusPickerHtml('bal-status-picker', balStArr, BAL_STATUS_OPTIONS, 'كل حالات الدفع', ctx.ui.openStatusPicker === 'bal-status-picker')}
          <label style="display:inline-flex;align-items:center;gap:6px;background:#fff;border:1px solid var(--border-strong);border-radius:6px;padding:5px 9px;cursor:pointer;font-size:0.81rem;font-weight:600;${includesPaid ? 'opacity:0.55;' : ''}">
            <input type="checkbox" id="chk-bal-due-only" ${dueOnly ? 'checked' : ''} ${includesPaid ? 'disabled' : ''} style="accent-color:var(--teal);width:14px;height:14px;" />
            <span>المستحق عليهم فقط (${dueClientsCount})</span>
          </label>
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-bal-csv">تصدير Excel (CSV)</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-bal-print">طباعة / PDF</button>
        </div>
      </div>
      <div class="card">
        <div class="card-body p-0">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>العميل / الشركة</th><th>المندوب</th><th class="num">الفواتير</th><th class="num">المحصل</th><th class="num">المستحق عليهم</th><th class="center">مدة التأخير (أيام)</th><th>حالة الدفع</th><th>النشاط</th></tr></thead>
              <tbody>
                ${displayRows.length === 0 ? '<tr><td colspan="8" class="empty-state">لا توجد نتائج مطابقة للبحث أو الفلتر المحدد.</td></tr>' :
                  displayRows.map(c => `<tr>
                    <td class="fw-700">${U().esc(c.client)}</td>
                    <td>${U().esc(c.rep)}</td>
                    <td class="num">${c.invCount}</td>
                    <td class="num text-success">${U().fmtNum(c.paid)}</td>
                    <td class="num fw-700 ${c.remaining > 0.01 ? 'text-danger' : 'text-success'}">${c.remaining > 0.01 ? U().fmtNum(c.remaining) : '0.00'}</td>
                    <td class="center">${delayBadge(c)}</td>
                    <td>${payBadge(c)}</td>
                    <td>${c.isActive ? '<span class="badge badge-success">نشط</span>' : `<span class="badge badge-warning">خامل (${c.daysInactive}ي)</span>`}</td>
                  </tr>`).join('')}
              </tbody>
              ${displayRows.length ? `
                <tfoot>
                  <tr>
                    <td colspan="3">الإجمالي (${displayRows.length} عميل)</td>
                    <td class="num text-success">${U().fmtNum(U().fromMinor(paidSumM))}</td>
                    <td class="num text-danger">${U().fmtMoney(U().fromMinor(dueTotalM), cur)}</td>
                    <td class="center fs-xs">متوسط: ${dueRows.length ? `${avgDelay} يوم` : '-'}</td>
                    <td colspan="2" class="fs-xs">المستحق فقط</td>
                  </tr>
                </tfoot>
              ` : ''}
            </table>
          </div>
        </div>
      </div>
    `;
    container.querySelector('#bal-q').addEventListener('input', e => { ctx.ui.balSearch = e.target.value; ctx.render(); });
    bindStatusPicker(container, 'bal-status-picker', ctx, balStArr, BAL_STATUS_OPTIONS, (nextArr) => {
      ctx.ui.balStatusFilter = nextArr;
      if (nextArr.includes('paid')) ctx.ui.balancesDueOnly = false;
      else if (nextArr.length > 0) ctx.ui.balancesDueOnly = true;
      ctx.render();
    });
    container.querySelector('#chk-bal-due-only').addEventListener('change', e => { ctx.ui.balancesDueOnly = e.target.checked; ctx.render(); });
    container.querySelector('#btn-bal-print').addEventListener('click', () => openSalesPrint(ctx, null, 'sales-balances'));
    container.querySelector('#btn-bal-csv').addEventListener('click', () => {
      U().exportCSV(`client-overdue-${U().todayISO()}.csv`, ['العميل', 'المندوب', 'الفواتير', 'المستحق فقط', 'تاريخ أقدم فاتورة غير مسددة', 'مدة التأخير (أيام)', 'حالة الدفع', 'آخر فاتورة'],
        [...displayRows.map(c => [c.client, c.rep, c.invCount, c.remaining > 0 ? c.remaining : 0, c.remaining > 0.01 ? c.oldestDueDate : '', c.remaining > 0.01 ? c.maxOverdueDays : 0, clientPayStatus(c), c.lastDate]),
         ['الإجمالي (المستحق فقط)', '', '', U().fromMinor(dueTotalM), '', dueRows.length ? avgDelay : 0, '', '']]);
      ctx.toast('تم تصدير تقرير أرصدة ومدة المديونية', 'success');
    });
  }

  // ---------- 6. INVOICES LEDGER ----------
  function renderSalesInvoices(container, ctx) {
    const state = ctx.getState();
    const cur = state.company.currency || 'ر.س';
    const { invs } = getFiltered(state, ctx.ui);
    const q = U().normalizeArabic(ctx.ui.invSearch || '');
    const invStArr = normalizeStatusArr(ctx.ui.invStatusFilter);
    const hasInvStPick = invStArr.length > 0 && invStArr.length < INV_STATUS_OPTIONS.length;

    const list = invs
      .filter(i => !hasInvStPick || invStArr.includes(R().invoiceStatus(i)))
      .filter(i => !q || U().normalizeArabic(i.invoiceNo).includes(q) || U().normalizeArabic(i.client).includes(q) || U().normalizeArabic(i.rep).includes(q))
      .sort((a, b) => b.date.localeCompare(a.date) || b.invoiceNo.localeCompare(a.invoiceNo));

    const totM = list.reduce((s, i) => s + U().toMinor(i.total), 0);
    const paidM = list.reduce((s, i) => s + U().toMinor(i.paid), 0);
    const remM = list.reduce((s, i) => s + U().toMinor(i.remaining), 0);

    container.innerHTML = `
      <div class="toolbar">
        <div class="toolbar-group">
          <input type="search" id="inv-q" class="form-control input-sm" style="min-width:220px;" placeholder="بحث برقم الفاتورة أو العميل..." value="${U().esc(ctx.ui.invSearch || '')}" />
          ${renderStatusPickerHtml('inv-status-picker', invStArr, INV_STATUS_OPTIONS, 'كل الحالات', ctx.ui.openStatusPicker === 'inv-status-picker')}
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-inv-csv">تصدير CSV</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-inv-print">طباعة / PDF</button>
          <button type="button" class="btn btn-danger-soft btn-sm" id="btn-inv-clear-all" title="مسح جميع فواتير المبيعات فقط">مسح الفواتير</button>
          <button type="button" class="btn btn-navy btn-sm" id="btn-inv-add">+ فاتورة جديدة</button>
        </div>
      </div>

      <div class="card">
        <div class="card-body p-0">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>رقم الفاتورة</th><th>التاريخ</th><th>العميل</th><th>المندوب</th><th class="num">الإجمالي</th><th class="num">المحصل</th><th class="num">المتبقي</th><th class="center">مدة التأخير</th><th class="center">إجراءات</th></tr></thead>
              <tbody>
                ${list.length === 0 ? '<tr><td colspan="9" class="empty-state">لا توجد فواتير مطابقة.</td></tr>' :
                  list.map(i => {
                    const delayDays = U().daysBetweenToday(i.date);
                    const delayBadgeHtml = i.total < 0
                      ? '<span class="badge badge-muted">مرتجع</span>'
                      : i.remaining <= 0.01
                        ? '<span class="badge badge-success">مسددة</span>'
                        : `<span class="badge ${delayDays > 60 ? 'badge-danger' : delayDays > 30 ? 'badge-warning' : 'badge-info'}">${delayDays} يوم</span>`;
                    const mismatch = i.total >= 0 && Math.abs((U().toMinor(i.paid) + U().toMinor(i.remaining)) - U().toMinor(i.total)) > 1;
                    return `<tr>
                      <td><span class="code-chip">${U().esc(i.invoiceNo)}</span>${mismatch ? ' <span title="فرق حسابي بين الإجمالي والمدفوع والمتبقي">⚠</span>' : ''}</td>
                      <td class="num" style="text-align:right;">${U().esc(i.date)}</td>
                      <td class="fw-600">${U().esc(i.client)}</td>
                      <td>${U().esc(i.rep)}</td>
                      <td class="num fw-700">${U().fmtNum(i.total)}</td>
                      <td class="num text-success">${U().fmtNum(i.paid)}</td>
                      <td class="num ${i.remaining > 0 ? 'text-danger fw-600' : 'text-muted'}">${U().fmtNum(i.remaining)}</td>
                      <td class="center">${delayBadgeHtml}</td>
                      <td class="center">
                        <div class="action-btns">
                          ${i.remaining > 0.01 ? `<button type="button" class="btn btn-success-soft btn-xs" data-pay-inv="${U().esc(i.id)}">تحصيل</button>` : ''}
                          <button type="button" class="btn btn-ghost btn-xs" data-del-inv="${U().esc(i.id)}">✕</button>
                        </div>
                      </td>
                    </tr>`;
                  }).join('')}
              </tbody>
              ${list.length ? `<tfoot><tr><td colspan="4">الإجمالي (${list.length} فاتورة)</td><td class="num">${U().fmtMoney(U().fromMinor(totM), cur)}</td><td class="num text-success">${U().fmtNum(U().fromMinor(paidM))}</td><td class="num text-danger">${U().fmtNum(U().fromMinor(remM))}</td><td colspan="2"></td></tr></tfoot>` : ''}
            </table>
          </div>
        </div>
      </div>
    `;
    container.querySelector('#inv-q').addEventListener('input', e => { ctx.ui.invSearch = e.target.value; ctx.render(); });
    bindStatusPicker(container, 'inv-status-picker', ctx, invStArr, INV_STATUS_OPTIONS, (nextArr) => {
      ctx.ui.invStatusFilter = nextArr;
      ctx.render();
    });
    container.querySelector('#btn-inv-print').addEventListener('click', () => openSalesPrint(ctx, null, 'sales-invoices'));
    container.querySelector('#btn-inv-clear-all').addEventListener('click', () => {
      const cnt = (state.sales.invoices || []).length;
      if (!cnt) return ctx.toast('سجل الفواتير فارغ بالفعل.', 'info');
      if (!confirm(`تحذير: سيتم مسح جميع فواتير المبيعات (${cnt} فاتورة) نهائيًا دون المساس بعروض الأسعار أو العهد أو الموردين.\nهل أنت متأكد؟`)) return;
      state.sales.invoices = [];
      ctx.save();
      ctx.toast('تم مسح جميع فواتير المبيعات بنجاح', 'success');
      ctx.render();
    });
    container.querySelector('#btn-inv-add').addEventListener('click', () => openAddInvoiceModal(ctx));
    container.querySelector('#btn-inv-csv').addEventListener('click', () => {
      U().exportCSV(`invoices-${U().todayISO()}.csv`, ['رقم الفاتورة', 'التاريخ', 'العميل', 'المندوب', 'الإجمالي', 'المحصل', 'المتبقي', 'مدة التأخير (أيام)', 'ملاحظات'],
        list.map(i => [i.invoiceNo, i.date, i.client, i.rep, i.total, i.paid, i.remaining, (i.total < 0 || i.remaining <= 0.01) ? 0 : U().daysBetweenToday(i.date), i.notes]));
      ctx.toast('تم تصدير الفواتير إلى CSV', 'success');
    });
    container.querySelectorAll('[data-pay-inv]').forEach(b => b.addEventListener('click', () => openPaymentModal(ctx, b.dataset.payInv)));
    container.querySelectorAll('[data-del-inv]').forEach(b => b.addEventListener('click', () => {
      if (!confirm('حذف هذه الفاتورة نهائيًا؟')) return;
      state.sales.invoices = state.sales.invoices.filter(x => x.id !== b.dataset.delInv);
      ctx.save(); ctx.render();
    }));
  }

  // ---------- 7. SMART CSV IMPORT ----------
  function renderSalesImport(container, ctx) {
    const state = ctx.getState();
    const pending = ctx.ui.pendingCsv;
    const aliasCount = Object.keys(state.sales.repAliases || {}).length;
    let allCsvRepKeys = [];

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">استيراد ملفات CSV (فواتير المبيعات أو عروض الأسعار)</div>
            <div class="card-subtitle">يكتشف ترميز العربية (UTF-8 / Windows-1256) والفاصل تلقائيًا، ويتجاهل صفوف الإجماليات، ويطبّق قواعد دمج المناديب الدائمة (${aliasCount} قاعدة مفعّلة)</div>
          </div>
        </div>
        <div class="card-body">
          <div class="form-grid-3 mb-12">
            <div class="form-group">
              <label class="form-label">نوع البيانات</label>
              <select id="imp-kind" class="form-control">
                <option value="invoices" ${pending?.kind === 'invoices' ? 'selected' : ''}>فواتير المبيعات</option>
                <option value="quotations" ${pending?.kind === 'quotations' ? 'selected' : ''}>عروض الأسعار</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">وضع الاستيراد</label>
              <select id="imp-mode" class="form-control">
                <option value="upsert">إضافة الجديد وتحديث المكرر</option>
                <option value="skip">إضافة الجديد فقط (تجاهل المكرر)</option>
                <option value="replace">استبدال البيانات الحالية بالكامل</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">اختر ملف CSV</label>
              <input type="file" id="imp-file" accept=".csv,.txt" class="form-control" />
            </div>
          </div>

          ${pending ? (() => {
            const repColIdx = pending.mapping.rep;
            const csvRepMap = new Map();
            if (repColIdx >= 0) {
              pending.rows.forEach(r => {
                const raw = U().cleanDisplay(r[repColIdx] || '') || 'غير محدد';
                const resolved = R().resolveRepName(state.sales, raw);
                const k = U().repExactKey(resolved);
                if (!csvRepMap.has(k)) csvRepMap.set(k, { key: k, name: resolved, count: 0 });
                csvRepMap.get(k).count++;
              });
            }
            const csvReps = Array.from(csvRepMap.values()).sort((a, b) => b.count - a.count);
            allCsvRepKeys = csvReps.map(r => r.key);
            if (!Array.isArray(pending.selectedRepKeys)) pending.selectedRepKeys = null; // null = all
            const selSet = pending.selectedRepKeys ? new Set(pending.selectedRepKeys) : null;
            const qRep = U().normalizeArabic(pending.repSearch || '');
            const shownCsvReps = csvReps.filter(r => !qRep || U().normalizeArabic(r.name).includes(qRep));
            return `
            <div class="alert alert-info">تمت قراءة <strong>${U().esc(pending.fileName)}</strong> (${pending.encoding}) — ${pending.rows.length} صف. تحقق من ربط الأعمدة:</div>
            <div class="form-grid-4 mb-12">
              ${pending.fields.map(fl => `
                <div class="form-group">
                  <label class="form-label">${U().esc(fl.label)}</label>
                  <select class="form-control input-sm imp-map" data-field="${fl.key}">
                    <option value="-1">-- تجاهل --</option>
                    ${pending.headers.map((h, i) => `<option value="${i}" ${pending.mapping[fl.key] === i ? 'selected' : ''}>${U().esc(h)}</option>`).join('')}
                  </select>
                </div>
              `).join('')}
            </div>

            ${csvReps.length ? `
              <div class="card mb-12" style="background:var(--bg-muted);border:1px solid var(--border-strong);">
                <div class="card-body" style="padding:12px;">
                  <div class="flex-between flex-wrap gap-8 mb-12">
                    <div>
                      <div class="fw-700 text-navy fs-sm">تحديد المناديب المطلوب استيرادهم من الملف (${selSet ? selSet.size : csvReps.length} من ${csvReps.length})</div>
                      <div class="fs-xs text-muted">اختر مندوبًا واحدًا أو أكثر (مناسب خصوصًا لملفات عروض الأسعار CSV)</div>
                    </div>
                    <div class="flex gap-6 flex-wrap">
                      <input type="search" id="imp-rep-search" class="form-control input-sm" style="width:170px;" placeholder="بحث في المناديب..." value="${U().esc(pending.repSearch || '')}" autocomplete="off" />
                      <button type="button" class="btn btn-secondary btn-xs" id="imp-rep-all">تحديد الكل</button>
                      <button type="button" class="btn btn-ghost btn-xs" id="imp-rep-none">إلغاء الكل</button>
                    </div>
                  </div>
                  <div style="max-height:190px;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:6px;">
                    ${shownCsvReps.map(r => {
                      const checked = !selSet || selSet.has(r.key);
                      return `<label style="display:flex;align-items:center;gap:6px;padding:5px 8px;background:#fff;border:1px solid ${checked ? 'var(--teal)' : 'var(--border)'};border-radius:6px;cursor:pointer;font-size:0.82rem;">
                        <input type="checkbox" class="imp-rep-chk" value="${U().esc(r.key)}" ${checked ? 'checked' : ''} style="accent-color:var(--teal);" />
                        <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;">${U().esc(r.name)}</span>
                        <span class="badge badge-muted">${r.count}</span>
                      </label>`;
                    }).join('')}
                  </div>
                </div>
              </div>
            ` : ''}

            <div class="flex-between flex-wrap gap-8">
              <label style="display:flex;align-items:center;gap:6px;font-size:0.84rem;">
                <input type="checkbox" id="imp-auto-alias" checked style="accent-color:var(--teal);" />
                <span>تطبيق قواعد دمج أسماء المناديب الدائمة تلقائيًا أثناء الاستيراد</span>
              </label>
              <button type="button" class="btn btn-primary" id="imp-confirm">تأكيد الاستيراد الآن</button>
            </div>
            `;
          })() : '<div class="empty-state">ارفع ملف CSV من نظامك المحاسبي أو Excel للبدء (يمكنك أيضًا استعادة نسخة JSON من نظام CRC الأصلي من صفحة الإعدادات).</div>'}
        </div>
      </div>
    `;

    const guessMap = (headers, kind) => {
      const fields = kind === 'quotations'
        ? [
            { key: 'quoteNo', label: 'رقم العرض', re: /رقم|quote|no|ref/i },
            { key: 'date', label: 'التاريخ', re: /تاريخ|date/i },
            { key: 'client', label: 'العميل', re: /عميل|زبون|client|customer/i },
            { key: 'rep', label: 'المندوب', re: /مندوب|مسؤول|مسئول|بائع|rep|sales/i },
            { key: 'total', label: 'القيمة', re: /اجمالي|مبلغ|قيمه|total|amount/i },
            { key: 'status', label: 'الحالة', re: /حاله|status/i }
          ]
        : [
            { key: 'invoiceNo', label: 'رقم الفاتورة', re: /رقم|inv|no|ref/i },
            { key: 'date', label: 'التاريخ', re: /تاريخ|date/i },
            { key: 'client', label: 'العميل', re: /عميل|زبون|client|customer/i },
            { key: 'rep', label: 'المندوب', re: /مندوب|مسؤول|مسئول|بائع|rep|sales/i },
            { key: 'total', label: 'الإجمالي', re: /اجمالي|مبلغ|قيمه|total|amount/i },
            { key: 'paid', label: 'المدفوع', re: /مدفوع|محصل|مسدد|paid/i },
            { key: 'remaining', label: 'المتبقي', re: /متبقي|باقي|رصيد|remaining|due/i }
          ];
      const mapping = {};
      fields.forEach(fl => {
        const idx = headers.findIndex(h => fl.re.test(U().normalizeArabic(h)));
        mapping[fl.key] = idx;
      });
      return { fields, mapping };
    };

    container.querySelector('#imp-file').addEventListener('change', async e => {
      const file = e.target.files[0];
      if (!file) return;
      const buf = await file.arrayBuffer();
      const { text, encoding } = U().decodeCsvBuffer(buf);
      const parsed = U().parseCsv(text);
      const kind = container.querySelector('#imp-kind').value;
      const { fields, mapping } = guessMap(parsed.headers, kind);
      ctx.ui.pendingCsv = { fileName: file.name, encoding, kind, headers: parsed.headers, rows: parsed.rows, fields, mapping, selectedRepKeys: null, repSearch: '' };
      ctx.render();
    });

    container.querySelector('#imp-kind').addEventListener('change', e => {
      if (!ctx.ui.pendingCsv) return;
      const kind = e.target.value;
      const { fields, mapping } = guessMap(ctx.ui.pendingCsv.headers, kind);
      ctx.ui.pendingCsv.kind = kind;
      ctx.ui.pendingCsv.fields = fields;
      ctx.ui.pendingCsv.mapping = mapping;
      ctx.ui.pendingCsv.selectedRepKeys = null;
      ctx.render();
    });

    container.querySelectorAll('.imp-map').forEach(sel => sel.addEventListener('change', () => {
      if (ctx.ui.pendingCsv) {
        ctx.ui.pendingCsv.mapping[sel.dataset.field] = Number(sel.value);
        if (sel.dataset.field === 'rep') { ctx.ui.pendingCsv.selectedRepKeys = null; ctx.render(); }
      }
    }));

    const impRepSearch = container.querySelector('#imp-rep-search');
    if (impRepSearch && pending) {
      impRepSearch.addEventListener('input', () => { pending.repSearch = impRepSearch.value; ctx.render(); });
    }
    const impRepAll = container.querySelector('#imp-rep-all');
    if (impRepAll && pending) {
      impRepAll.addEventListener('click', () => { pending.selectedRepKeys = null; ctx.render(); });
    }
    const impRepNone = container.querySelector('#imp-rep-none');
    if (impRepNone && pending) {
      impRepNone.addEventListener('click', () => { pending.selectedRepKeys = []; ctx.render(); });
    }
    container.querySelectorAll('.imp-rep-chk').forEach(cb => cb.addEventListener('change', () => {
      let current = pending.selectedRepKeys === null ? new Set(allCsvRepKeys) : new Set(pending.selectedRepKeys);
      if (cb.checked) current.add(cb.value);
      else current.delete(cb.value);
      pending.selectedRepKeys = (allCsvRepKeys.length && current.size === allCsvRepKeys.length) ? null : Array.from(current);
      ctx.render();
    }));

    const confirmBtn = container.querySelector('#imp-confirm');
    if (confirmBtn && pending) confirmBtn.addEventListener('click', () => {
      const m = pending.mapping;
      const useAlias = container.querySelector('#imp-auto-alias').checked;
      const mode = container.querySelector('#imp-mode').value;
      const isQt = pending.kind === 'quotations';
      const summaryRe = /^(الاجمالي|المجموع|total|sum|grand total|صف الاجمالي)$/i;
      const allowedRepKeys = Array.isArray(pending.selectedRepKeys) ? new Set(pending.selectedRepKeys) : null;

      let skipped = 0, added = 0, updated = 0, aliasApplied = 0, excludedByRep = 0;
      const items = [];
      pending.rows.forEach((r, idx) => {
        const g = k => (m[k] >= 0 && m[k] < r.length) ? U().cleanDisplay(r[m[k]]) : '';
        const no = g(isQt ? 'quoteNo' : 'invoiceNo');
        const client = g('client');
        const date = U().parseDateISO(g('date'));
        if (summaryRe.test(U().normalizeArabic(no)) || summaryRe.test(U().normalizeArabic(client))) { skipped++; return; }
        if (!no && !client) { skipped++; return; }
        const rawRep = g('rep') || 'غير محدد';
        const resolvedRep = useAlias ? R().resolveRepName(state.sales, rawRep) : rawRep;
        if (allowedRepKeys && !allowedRepKeys.has(U().repExactKey(resolvedRep))) { excludedByRep++; return; }
        if (useAlias && resolvedRep !== rawRep) aliasApplied++;

        if (isQt) {
          items.push({ id: U().uid('qt'), quoteNo: no || `QT-${idx + 1}`, date: date || U().todayISO(), client: client || 'غير محدد', rep: resolvedRep, total: U().round2(U().parseCleanNumber(g('total')) || 0), statusRaw: g('status'), notes: '' });
        } else {
          let total = m.total >= 0 ? (U().parseCleanNumber(g('total')) ?? 0) : 0;
          let paid = m.paid >= 0 ? U().parseCleanNumber(g('paid')) : null;
          let rem = m.remaining >= 0 ? U().parseCleanNumber(g('remaining')) : null;
          if (paid === null && rem !== null) paid = total - rem;
          else if (rem === null && paid !== null) rem = total - paid;
          else if (paid === null && rem === null) { paid = 0; rem = total; }
          items.push({ id: U().uid('inv'), invoiceNo: no || `INV-${idx + 1}`, date: date || U().todayISO(), client: client || 'غير محدد', rep: resolvedRep, total: U().round2(total), paid: U().round2(paid), remaining: U().round2(rem), notes: '', payments: [] });
        }
      });

      if (!items.length) return ctx.toast('لا توجد سجلات مطابقة للمناديب المحددين.', 'warning');

      const arr = isQt ? state.sales.quotations : state.sales.invoices;
      const noField = isQt ? 'quoteNo' : 'invoiceNo';
      if (mode === 'replace') {
        if (isQt) state.sales.quotations = items; else state.sales.invoices = items;
        added = items.length;
      } else {
        const idxMap = new Map(arr.map((it, i) => [U().normalizeArabic(it[noField]), i]));
        items.forEach(it => {
          const k = U().normalizeArabic(it[noField]);
          if (idxMap.has(k)) {
            if (mode === 'upsert') { arr[idxMap.get(k)] = { ...it, id: arr[idxMap.get(k)].id }; updated++; }
          } else {
            idxMap.set(k, arr.length); arr.push(it); added++;
          }
        });
      }

      ctx.ui.pendingCsv = null;
      ctx.save();
      ctx.toast(`تم الاستيراد: +${added} جديد • ${updated} محدّث • ${skipped} مستبعد • ${excludedByRep} خارج التحديد • ${aliasApplied} اسم موحّد`, 'success');
      ctx.navigate(isQt ? 'sales-quotes' : 'sales-dash');
    });
  }

  // ---------- 8. DATA QUALITY AUDITOR ----------
  function renderSalesAudit(container, ctx) {
    const state = ctx.getState();
    const audit = R().auditSalesData(state.sales);

    container.innerHTML = `
      <div class="alert ${audit.isClean ? 'alert-success' : 'alert-warning'}">
        <span>${audit.isClean ? '✓' : '⚠'}</span>
        <div>
          <strong>${audit.isClean ? 'تهانينا! جميع بيانات المبيعات نظيفة ومتوازنة 100%.' : `تم رصد ${audit.issuesCount} ملاحظة جودة بيانات يُنصح بمراجعتها لرفع دقة التقارير.`}</strong>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card accent-crimson"><div class="kpi-label">فواتير بأرقام مكررة</div><div class="kpi-value">${audit.duplicateInvoices.length}</div></div>
        <div class="kpi-card accent-amber"><div class="kpi-label">اختلاف (مدفوع+متبقي ≠ إجمالي)</div><div class="kpi-value">${audit.mismatchedInvoices.length}</div></div>
        <div class="kpi-card accent-gold"><div class="kpi-label">مجموعات أسماء مناديب مكررة</div><div class="kpi-value">${audit.dupReps.totalSuggestions}</div></div>
        <div class="kpi-card accent-teal"><div class="kpi-label">فواتير بدون اسم مندوب</div><div class="kpi-value">${audit.unassignedInvoices.length}</div></div>
      </div>

      ${audit.mismatchedInvoices.length ? `
        <div class="card">
          <div class="card-header">
            <div class="card-title">فواتير بها فرق حسابي (المدفوع + المتبقي ≠ الإجمالي)</div>
            <button type="button" class="btn btn-primary btn-sm" id="btn-fix-mismatches">تصحيح المتبقي تلقائيًا</button>
          </div>
          <div class="card-body p-0">
            <table class="data-table">
              <thead><tr><th>الفاتورة</th><th>العميل</th><th class="num">الإجمالي</th><th class="num">المدفوع</th><th class="num">المتبقي المسجل</th><th class="num">الفرق</th></tr></thead>
              <tbody>${audit.mismatchedInvoices.map(m => `<tr><td><span class="code-chip">${U().esc(m.invoiceNo)}</span></td><td>${U().esc(m.client)}</td><td class="num">${U().fmtNum(m.total)}</td><td class="num">${U().fmtNum(m.paid)}</td><td class="num">${U().fmtNum(m.remaining)}</td><td class="num text-danger fw-700">${U().fmtNum(m.diff)}</td></tr>`).join('')}</tbody>
            </table>
          </div>
        </div>
      ` : ''}

      ${audit.dupReps.totalSuggestions ? `
        <div class="card">
          <div class="card-header">
            <div class="card-title">أسماء مناديب بحاجة للدمج والتوحيد</div>
            <button type="button" class="btn btn-gold btn-sm" data-goto="sales-merge">فتح مركز دمج الأسماء ←</button>
          </div>
          <div class="card-body fs-sm">
            ${[...audit.dupReps.exactClusters, ...audit.dupReps.fuzzyClusters].map(cl => `<div style="padding:5px 0;border-bottom:1px solid var(--border);">${cl.members.map(m => U().esc(m.name)).join(' ↔ ')} <span class="badge ${cl.kind === 'exact' ? 'badge-success' : 'badge-gold'}">${cl.similarity}%</span></div>`).join('')}
          </div>
        </div>
      ` : ''}

      ${audit.duplicateInvoices.length ? `
        <div class="card">
          <div class="card-header"><div class="card-title">أرقام فواتير مكررة</div></div>
          <div class="card-body fs-sm">
            ${audit.duplicateInvoices.map(g => `<div style="padding:5px 0;border-bottom:1px solid var(--border);">رقم الفاتورة: <span class="code-chip">${U().esc(g[0].invoiceNo)}</span> (${g.length} نسخ)</div>`).join('')}
          </div>
        </div>
      ` : ''}
    `;

    container.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => ctx.navigate(b.dataset.goto)));
    const fixBtn = container.querySelector('#btn-fix-mismatches');
    if (fixBtn) fixBtn.addEventListener('click', () => {
      audit.mismatchedInvoices.forEach(m => {
        const inv = state.sales.invoices.find(i => i.id === m.id);
        if (inv) inv.remaining = U().fromMinor(U().toMinor(inv.total) - U().toMinor(inv.paid));
      });
      ctx.save(); ctx.toast('تم تصحيح قيم المتبقي حسابيًا بنجاح', 'success'); ctx.render();
    });
  }

  // ---------- Modals: Add Invoice / Record Payment / Add Quote ----------
  function openAddInvoiceModal(ctx) {
    const state = ctx.getState();
    const reps = R().getCombinedReps(state.sales).map(r => r.name);
    ctx.openModal({
      title: 'إضافة فاتورة مبيعات جديدة',
      bodyHtml: `
        <div class="form-grid">
          <div class="form-group"><label class="form-label">رقم الفاتورة *</label><input type="text" id="mi-no" class="form-control" value="INV-${state.sales.invoices.length + 1001}" /></div>
          <div class="form-group"><label class="form-label">التاريخ *</label><input type="date" id="mi-date" class="form-control" value="${U().todayISO()}" /></div>
          <div class="form-group"><label class="form-label">اسم العميل *</label><input type="text" id="mi-client" class="form-control" /></div>
          <div class="form-group"><label class="form-label">مسؤول المبيعات *</label><input type="text" id="mi-rep" list="mi-reps-dl" class="form-control" placeholder="يُوحّد تلقائيًا..." /><datalist id="mi-reps-dl">${reps.map(r => `<option value="${U().esc(r)}">`).join('')}</datalist></div>
          <div class="form-group"><label class="form-label">إجمالي الفاتورة *</label><input type="number" step="0.01" id="mi-total" class="form-control num" /></div>
          <div class="form-group"><label class="form-label">المبلغ المحصل</label><input type="number" step="0.01" id="mi-paid" class="form-control num" value="0" /></div>
          <div class="form-group span-2"><label class="form-label">ملاحظات</label><input type="text" id="mi-notes" class="form-control" /></div>
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>إلغاء</button><button type="button" class="btn btn-primary" id="mi-save">حفظ الفاتورة</button>`,
      onMount: (modal) => {
        modal.querySelector('#mi-save').addEventListener('click', () => {
          const total = U().round2(Number(modal.querySelector('#mi-total').value) || 0);
          const paid = U().round2(Number(modal.querySelector('#mi-paid').value) || 0);
          const rem = U().fromMinor(U().toMinor(total) - U().toMinor(paid));
          const rep = R().resolveRepName(state.sales, modal.querySelector('#mi-rep').value);
          state.sales.invoices.push({
            id: U().uid('inv'),
            invoiceNo: modal.querySelector('#mi-no').value.trim() || 'INV',
            date: modal.querySelector('#mi-date').value || U().todayISO(),
            client: U().cleanDisplay(modal.querySelector('#mi-client').value) || 'غير محدد',
            rep, total, paid, remaining: rem,
            notes: modal.querySelector('#mi-notes').value.trim(),
            payments: []
          });
          ctx.save(); ctx.closeModal(); ctx.toast('تمت إضافة الفاتورة بنجاح', 'success'); ctx.render();
        });
      }
    });
  }

  function openPaymentModal(ctx, invId) {
    const state = ctx.getState();
    const inv = state.sales.invoices.find(i => i.id === invId);
    if (!inv) return;
    ctx.openModal({
      title: `تسجيل دفعة للفاتورة ${inv.invoiceNo}`,
      size: 'modal-sm',
      bodyHtml: `
        <div class="alert alert-info">العميل: <strong>${U().esc(inv.client)}</strong><br/>المتبقي الحالي: <strong>${U().fmtMoney(inv.remaining, state.company.currency)}</strong></div>
        <div class="form-group mb-12"><label class="form-label">مبلغ الدفعة</label><input type="number" step="0.01" id="mp-amt" class="form-control num" value="${inv.remaining}" /></div>
        <div class="form-group"><label class="form-label">تاريخ التحصيل</label><input type="date" id="mp-date" class="form-control" value="${U().todayISO()}" /></div>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>إلغاء</button><button type="button" class="btn btn-primary" id="mp-save">تسجيل الدفعة</button>`,
      onMount: (modal) => {
        modal.querySelector('#mp-save').addEventListener('click', () => {
          const amtM = U().toMinor(modal.querySelector('#mp-amt').value);
          if (amtM <= 0) return ctx.toast('أدخل مبلغًا صحيحًا', 'error');
          inv.paid = U().fromMinor(U().toMinor(inv.paid) + amtM);
          inv.remaining = U().fromMinor(Math.max(0, U().toMinor(inv.total) - U().toMinor(inv.paid)));
          inv.payments = inv.payments || [];
          inv.payments.push({ date: modal.querySelector('#mp-date').value, amount: U().fromMinor(amtM) });
          ctx.save(); ctx.closeModal(); ctx.toast('تم تسجيل الدفعة وتحديث الرصيد', 'success'); ctx.render();
        });
      }
    });
  }

  function openAddQuoteModal(ctx) {
    const state = ctx.getState();
    ctx.openModal({
      title: 'إضافة عرض سعر جديد',
      bodyHtml: `
        <div class="form-grid">
          <div class="form-group"><label class="form-label">رقم العرض</label><input type="text" id="mq-no" class="form-control" value="QT-${state.sales.quotations.length + 501}" /></div>
          <div class="form-group"><label class="form-label">التاريخ</label><input type="date" id="mq-date" class="form-control" value="${U().todayISO()}" /></div>
          <div class="form-group"><label class="form-label">العميل</label><input type="text" id="mq-client" class="form-control" /></div>
          <div class="form-group"><label class="form-label">مسؤول المبيعات</label><input type="text" id="mq-rep" class="form-control" /></div>
          <div class="form-group"><label class="form-label">قيمة العرض</label><input type="number" step="0.01" id="mq-total" class="form-control num" /></div>
          <div class="form-group"><label class="form-label">الحالة</label><input type="text" id="mq-st" class="form-control" value="مرسل" /></div>
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>إلغاء</button><button type="button" class="btn btn-primary" id="mq-save">حفظ العرض</button>`,
      onMount: (modal) => {
        modal.querySelector('#mq-save').addEventListener('click', () => {
          state.sales.quotations.push({
            id: U().uid('qt'),
            quoteNo: modal.querySelector('#mq-no').value.trim() || 'QT',
            date: modal.querySelector('#mq-date').value || U().todayISO(),
            client: U().cleanDisplay(modal.querySelector('#mq-client').value) || 'غير محدد',
            rep: R().resolveRepName(state.sales, modal.querySelector('#mq-rep').value),
            total: U().round2(Number(modal.querySelector('#mq-total').value) || 0),
            statusRaw: modal.querySelector('#mq-st').value.trim(),
            notes: ''
          });
          ctx.save(); ctx.closeModal(); ctx.toast('تمت إضافة عرض السعر بنجاح', 'success'); ctx.render();
        });
      }
    });
  }

  // ---------- 9. SMART SEARCH BY SALES REP OR COMPANY NAME ----------
  function renderSalesSearch(container, ctx) {
    const state = ctx.getState();
    const cur = state.company.currency || 'ر.س';
    const rawQ = ctx.ui.smartSearchQuery || '';
    const q = U().normalizeArabic(rawQ);
    const statusFilter = ctx.ui.smartSearchFilter || 'all'; // all | active | inactive | due
    const threshold = Number(state.sales.inactiveDays) || 60;

    // Build full analytics across all sales (independent of sidebar filter so search finds EVERYTHING)
    const fullAn = R().computeFullAnalytics(state.sales, state.sales.invoices, state.sales.quotations);

    // Group clients by rep key
    const clientsByRep = new Map();
    fullAn.clients.forEach(c => {
      const rk = U().repExactKey(c.rep);
      if (!clientsByRep.has(rk)) clientsByRep.set(rk, []);
      clientsByRep.get(rk).push(c);
    });

    // Matched Reps (search by rep name!)
    const matchedReps = fullAn.reps.filter(r => !q || U().normalizeArabic(r.name).includes(q));

    // Matched Companies across ALL reps (search by company name!)
    const matchedCompanies = fullAn.clients
      .filter(c => !q || U().normalizeArabic(c.client).includes(q) || U().clientKey(c.client).includes(U().clientKey(rawQ)))
      .filter(c => statusFilter === 'all' ? true : statusFilter === 'active' ? c.isActive : statusFilter === 'inactive' ? !c.isActive : c.remaining > 0.01);

    const filterClientRow = (c) => statusFilter === 'all' ? true : statusFilter === 'active' ? c.isActive : statusFilter === 'inactive' ? !c.isActive : c.remaining > 0.01;

    container.innerHTML = `
      <div class="search-hero-box">
        <div class="flex-between flex-wrap gap-8 mb-12">
          <div>
            <h2 style="font-size:1.18rem;font-weight:700;margin-bottom:2px;">🔍 البحث الذكي باسم المندوب أو اسم الشركة</h2>
            <div style="font-size:0.82rem;color:#CFE7F0;">
              ابحث باسم <strong>المندوب</strong> ليظهر لك كل الشركات المتعامل معها مع عدد النشطة وغير النشطة — أو ابحث باسم <strong>الشركة</strong> لإظهار كل الشركات بنفس الاسم ومن يتابعها.
            </div>
          </div>
          <span class="badge" style="background:rgba(255,255,255,0.16);color:#fff;">حد الخمول: ${threshold} يوم</span>
        </div>
        <div class="flex flex-wrap gap-8" style="align-items:center;">
          <input type="search" id="smart-search-inp" class="form-control" style="flex:1;min-width:240px;" placeholder="اكتب اسم المندوب (مثل: أحمد محمد) أو اسم الشركة (مثل: النور)..." value="${U().esc(rawQ)}" />
          <select id="smart-search-filter" class="form-control" style="width:170px;color:var(--text);">
            <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>كل الشركات</option>
            <option value="active" ${statusFilter === 'active' ? 'selected' : ''}>النشطة فقط</option>
            <option value="inactive" ${statusFilter === 'inactive' ? 'selected' : ''}>غير النشطة فقط</option>
            <option value="due" ${statusFilter === 'due' ? 'selected' : ''}>عليها مستحق فقط</option>
          </select>
          ${rawQ ? '<button type="button" class="btn btn-secondary btn-sm" id="smart-search-clear">مسح البحث</button>' : ''}
        </div>
      </div>

      ${!q ? `
        <div class="kpi-grid">
          <div class="kpi-card accent-navy"><div class="kpi-label">إجمالي مسؤولي المبيعات</div><div class="kpi-value">${fullAn.reps.length}</div></div>
          <div class="kpi-card accent-teal"><div class="kpi-label">إجمالي الشركات / العملاء</div><div class="kpi-value">${fullAn.clients.length}</div></div>
          <div class="kpi-card accent-emerald"><div class="kpi-label">الشركات النشطة</div><div class="kpi-value text-success">${fullAn.clients.filter(c => c.isActive).length}</div></div>
          <div class="kpi-card accent-amber"><div class="kpi-label">الشركات غير النشطة (خاملة)</div><div class="kpi-value text-warning">${fullAn.clients.filter(c => !c.isActive).length}</div></div>
        </div>
      ` : ''}

      <div class="card">
          <div class="card-header">
            <div class="card-title">نتائج مسؤولي المبيعات (${matchedReps.length})</div>
            <div class="toolbar-group">
              <span class="form-hint">يُظهر كل الشركات النشطة وغير النشطة لكل مندوب</span>
              <button type="button" class="btn btn-primary btn-xs" id="sr-print-current">طباعة النتائج المحددة</button>
            </div>
          </div>
        <div class="card-body">
          ${matchedReps.length === 0 ? '<div class="empty-state" style="padding:18px;">لا يوجد مندوب مطابق للبحث.</div>' :
            matchedReps.map(r => {
              const allC = clientsByRep.get(r.key) || [];
              const activeCnt = allC.filter(c => c.isActive).length;
              const inactiveCnt = allC.filter(c => !c.isActive).length;
              const shownC = allC.filter(filterClientRow);
              const dueOnlyM = allC.filter(c => c.remaining > 0.01).reduce((s, c) => s + U().toMinor(c.remaining), 0);
              return `
                <div class="search-rep-card">
                  <div class="search-rep-head">
                    <div>
                      <div style="font-size:1.05rem;font-weight:700;color:var(--navy);">${U().esc(r.name)}</div>
                      <div class="flex flex-wrap gap-6" style="margin-top:5px;">
                        <span class="badge badge-info">إجمالي الشركات: ${allC.length}</span>
                        <span class="badge badge-success">✓ نشطة: ${activeCnt}</span>
                        <span class="badge badge-warning">⚠ غير نشطة: ${inactiveCnt}</span>
                        <span class="badge badge-muted">صافي البيع: ${U().fmtMoney(r.netSales, cur)}</span>
                        <span class="badge badge-danger">المستحق فقط: ${U().fmtMoney(U().fromMinor(dueOnlyM), cur)}</span>
                      </div>
                    </div>
                    <button type="button" class="btn btn-primary btn-sm" data-sr-print-rep="${U().esc(r.name)}">طباعة باسم المندوب</button>
                  </div>
                  <div class="table-wrap">
                    <table class="data-table">
                      <thead><tr><th>اسم الشركة / العميل</th><th class="num">الفواتير</th><th class="num">صافي البيع</th><th class="num">المحصل</th><th class="num">المستحق</th><th>آخر فاتورة</th><th>الحالة</th></tr></thead>
                      <tbody>
                        ${shownC.length === 0 ? '<tr><td colspan="7" style="text-align:center;padding:14px;color:var(--text-muted);">لا توجد شركات مطابقة لهذا الفلتر.</td></tr>' :
                          shownC.map(c => `<tr>
                            <td class="fw-600">${U().esc(c.client)}</td>
                            <td class="num">${c.invCount}</td>
                            <td class="num">${U().fmtNum(c.netSales)}</td>
                            <td class="num text-success">${U().fmtNum(c.paid)}</td>
                            <td class="num fw-700 ${c.remaining > 0.01 ? 'text-danger' : 'text-success'}">${c.remaining > 0.01 ? U().fmtNum(c.remaining) : '0.00'}</td>
                            <td class="num" style="text-align:right;">${U().esc(c.lastDate || '-')}</td>
                            <td>${c.isActive ? '<span class="badge badge-success">نشطة</span>' : `<span class="badge badge-warning">غير نشطة (${c.daysInactive}ي)</span>`}</td>
                          </tr>`).join('')}
                      </tbody>
                    </table>
                  </div>
                </div>
              `;
            }).join('')}
        </div>
      </div>

      ${q ? `
        <div class="card">
          <div class="card-header">
            <div class="card-title">نتائج البحث باسم الشركة / العميل (${matchedCompanies.length})</div>
            <div class="form-hint">يعرض جميع الشركات المطابقة للاسم (ولو تكرر بنفس الاسم مع أكثر من مندوب)</div>
          </div>
          <div class="card-body p-0">
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>اسم الشركة / العميل</th><th>مسؤول المبيعات</th><th class="num">الفواتير</th><th class="num">صافي البيع</th><th class="num">المحصل</th><th class="num">المستحق</th><th>آخر فاتورة</th><th>الحالة</th></tr></thead>
                <tbody>
                  ${matchedCompanies.length === 0 ? '<tr><td colspan="8" style="text-align:center;padding:20px;color:var(--text-muted);">لا توجد شركات مطابقة للاسم.</td></tr>' :
                    matchedCompanies.map(c => `<tr>
                      <td class="fw-700 text-navy">${U().esc(c.client)}</td>
                      <td>${U().esc(c.rep)}</td>
                      <td class="num">${c.invCount}</td>
                      <td class="num">${U().fmtNum(c.netSales)}</td>
                      <td class="num text-success">${U().fmtNum(c.paid)}</td>
                      <td class="num fw-700 ${c.remaining > 0.01 ? 'text-danger' : 'text-success'}">${c.remaining > 0.01 ? U().fmtNum(c.remaining) : '0.00'}</td>
                      <td class="num" style="text-align:right;">${U().esc(c.lastDate || '-')}</td>
                      <td>${c.isActive ? '<span class="badge badge-success">نشطة</span>' : `<span class="badge badge-warning">غير نشطة (${c.daysInactive}ي)</span>`}</td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ` : ''}
    `;

    const inp = container.querySelector('#smart-search-inp');
    inp.addEventListener('input', () => { ctx.ui.smartSearchQuery = inp.value; ctx.render(); });
    container.querySelector('#smart-search-filter').addEventListener('change', e => { ctx.ui.smartSearchFilter = e.target.value; ctx.render(); });
    const clr = container.querySelector('#smart-search-clear');
    if (clr) clr.addEventListener('click', () => { ctx.ui.smartSearchQuery = ''; ctx.render(); });
    const srPrintBtn = container.querySelector('#sr-print-current');
    if (srPrintBtn) srPrintBtn.addEventListener('click', () => {
      if (matchedReps.length >= 1) {
        const printRows = matchedReps.flatMap(r => (clientsByRep.get(r.key) || []).filter(filterClientRow));
        const activeCount = printRows.filter(c => c.isActive).length;
        const inactiveCount = printRows.filter(c => !c.isActive).length;
        const dueM = printRows.filter(c => c.remaining > 0.01).reduce((s, c) => s + U().toMinor(c.remaining), 0);
        const bodyHtml = `<table><thead><tr><th>الشركة / العميل</th>${matchedReps.length > 1 ? '<th>المندوب</th>' : ''}<th class="num">الفواتير</th><th class="num">صافي البيع</th><th class="num">المحصل</th><th class="num">المستحق</th><th>آخر فاتورة</th><th>الحالة</th></tr></thead><tbody>${printRows.map(c => `<tr><td class="fw-700">${U().esc(c.client)}</td>${matchedReps.length > 1 ? `<td>${U().esc(c.rep)}</td>` : ''}<td class="num">${c.invCount}</td><td class="num">${U().fmtNum(c.netSales)}</td><td class="num">${U().fmtNum(c.paid)}</td><td class="num fw-700">${U().fmtNum(c.remaining > 0 ? c.remaining : 0)}</td><td class="num" style="text-align:right;">${U().esc(c.lastDate || '-')}</td><td>${c.isActive ? 'نشطة' : `غير نشطة (${c.daysInactive}ي)`}</td></tr>`).join('')}</tbody></table>`;
        P().openPrintPreview({
          state,
          reportTitle: 'كشف الشركات المتعامل معها (نشطة وغير نشطة)',
          periodLabel: 'كل الفترات',
          selectedReps: matchedReps.length <= 3 ? matchedReps.map(r => r.name) : [],
          kpis: [
            { label: 'إجمالي الشركات', value: U().fmtInt(printRows.length) },
            { label: 'الشركات النشطة', value: U().fmtInt(activeCount), color: '#0B7A4D' },
            { label: 'الشركات غير النشطة', value: U().fmtInt(inactiveCount), color: '#B26A0E' },
            { label: 'المستحق فقط', value: U().fmtMoney(U().fromMinor(dueM), cur), color: '#B83232' }
          ],
          bodyHtml, openModalFn: ctx.openModal, closeModalFn: ctx.closeModal
        });
      } else {
        const bodyHtml = `<table><thead><tr><th>الشركة</th><th>المندوب</th><th class="num">الفواتير</th><th class="num">صافي البيع</th><th class="num">المحصل</th><th class="num">المستحق</th><th>الحالة</th></tr></thead><tbody>${matchedCompanies.map(c => `<tr><td class="fw-700">${U().esc(c.client)}</td><td>${U().esc(c.rep)}</td><td class="num">${c.invCount}</td><td class="num">${U().fmtNum(c.netSales)}</td><td class="num">${U().fmtNum(c.paid)}</td><td class="num">${U().fmtNum(c.remaining > 0 ? c.remaining : 0)}</td><td>${c.isActive ? 'نشطة' : 'غير نشطة'}</td></tr>`).join('')}</tbody></table>`;
        P().openPrintPreview({ state, reportTitle: `نتائج البحث عن: ${rawQ}`, periodLabel: 'كل الفترات', selectedReps: matchedCompanies.length === 1 ? [matchedCompanies[0].client] : [], eyebrowLabel: matchedCompanies.length === 1 ? 'الشركة / العميل' : '', bodyHtml, openModalFn: ctx.openModal, closeModalFn: ctx.closeModal });
      }
    });
    container.querySelectorAll('[data-sr-print-rep]').forEach(b => b.addEventListener('click', () => {
      openSalesPrint(ctx, [b.dataset.srPrintRep], 'sales-invoices');
    }));
  }

  global.CrcSalesUI = {
    renderSalesDash,
    renderSalesSearch,
    renderSalesReps,
    renderSalesMerge,
    renderSalesQuotes,
    renderSalesBalances,
    renderSalesInvoices,
    renderSalesImport,
    renderSalesAudit,
    openSalesPrint,
    getPeriodLabel
  };
})(window);
